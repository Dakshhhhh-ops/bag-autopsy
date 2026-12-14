import { expect, test } from '@jest/globals'
import { costCoverage, deadBagLoss, formatUsd, isBurnable, needsValueConfirm, summarize } from '@/lib/summary'
import { Receipt, receiptsToCsv, solscanTxUrl } from '@/lib/csv'
import { Position } from '@/lib/types'

const row = (over: Partial<Position> = {}): Position => ({
  mint: 'M',
  token_program: 'spl-token',
  token_account: 'A',
  symbol: 'S',
  name: 'N',
  image: null,
  amount: 1,
  decimals: 6,
  raw_amount: '1000000',
  price_usd: null,
  reserve_usd: null,
  value_usd: null,
  value_uncapped_usd: null,
  cost_basis_usd: null,
  basis_source: null,
  unrealized_pnl_usd: null,
  gt_score: null,
  verdict: 'REVIEW',
  reasons: [],
  frozen: false,
  sources: [],
  ...over,
})

test('deadBagLoss: only finite negatives count; nulls, positives, zero and NaN are ignored', () => {
  const rows = [-10.5, null, 20, 0, -0.25, NaN, -1e-9].map((u) => row({ unrealized_pnl_usd: u }))
  expect(deadBagLoss(rows)).toBeCloseTo(-10.75 - 1e-9, 12)
  expect(deadBagLoss([row()])).toBeNull() // no known PnL: unknown, not $0
  expect(deadBagLoss([row({ unrealized_pnl_usd: 5 })])).toBe(0)
  expect(costCoverage([row(), row({ cost_basis_usd: 3 }), row({ raw_amount: '0' })])).toEqual({ held: 2, unknown: 1 })
})

test('summarize with nulls and negatives', () => {
  const rows = [
    row({ price_usd: 1, value_usd: 5, cost_basis_usd: 20, unrealized_pnl_usd: -15, verdict: 'SELL' }),
    row({ price_usd: 0, value_usd: 0, cost_basis_usd: 3, unrealized_pnl_usd: -3, verdict: 'BURN' }),
    row({ price_usd: 2, value_usd: 10, verdict: 'KEEP' }), // no basis
    row({ verdict: 'BURN' }), // nothing known
  ]
  const s = summarize(rows, 3 * 2039280)
  expect(s.rent_reclaimable_sol).toBeCloseTo(0.00611784, 12)
  expect(s).toEqual({
    positions: 4,
    indexed: 4,
    priced: 3, // price 0 still counts as priced
    value_now_usd: 15,
    cost_basis_usd: 23,
    unrealized_pnl_usd: -18,
    dead_count: 2,
    sell_count: 1,
    rent_reclaimable_sol: s.rent_reclaimable_sol,
  })
})

test('summarize of no rows', () => {
  expect(summarize([], 0)).toMatchObject({
    positions: 0,
    priced: 0,
    value_now_usd: 0,
    cost_basis_usd: null,
    unrealized_pnl_usd: null,
    rent_reclaimable_sol: 0,
  })
})

test('isBurnable / needsValueConfirm per verdict and value', () => {
  expect(isBurnable(row({ verdict: 'BURN' }))).toBe(true)
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: 0 }))).toBe(true)
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: null, value_uncapped_usd: null, raw_amount: '1' }))).toBe(false)
  expect(isBurnable(row({ verdict: 'KEEP' }))).toBe(false)
  expect(isBurnable(row({ verdict: 'SELL' }))).toBe(false)
  expect(isBurnable(row({ verdict: 'BURN', frozen: true }))).toBe(false)
  expect(isBurnable(row({ verdict: 'REVIEW', frozen: true }))).toBe(false)
  const dead = (over: Partial<Position>) => row({ verdict: 'BURN', ...over })
  expect(needsValueConfirm(dead({ value_usd: null }))).toBe(false)
  expect(needsValueConfirm(dead({ value_usd: 0 }))).toBe(false)
  expect(needsValueConfirm(dead({ value_usd: 0.000001 }))).toBe(true)
  expect(needsValueConfirm(dead({ value_usd: -1 }))).toBe(false)
  expect(needsValueConfirm(dead({ value_usd: 0, value_uncapped_usd: 5 }))).toBe(true)
  // anything not judged dead needs a confirm even with no value shown
  expect(needsValueConfirm(row({ verdict: 'REVIEW', value_usd: null }))).toBe(true)
})

test.each([
  [0, '$0.00'],
  [-0, '$0.00'],
  [0.004, '$0.0040'],
  [0.0000005, '<$0.0001'],
  [-0.0000005, '-<$0.0001'],
  [-0.004, '-$0.0040'],
  [0.01, '$0.01'],
  [999.99, '$999.99'],
  [1000, '$1,000'],
  [-1234567.8, '-$1,234,568'],
  [undefined, 'n/a'],
])('formatUsd(%p) = %p', (n, out) => {
  expect(formatUsd(n)).toBe(out)
})

const receipt = (over: Partial<Receipt> = {}): Receipt => ({
  signature: 'sig',
  network: 'mainnet',
  kind: 'burn-close',
  accounts: 8,
  at: '2026-12-09T00:00:00Z',
  ...over,
})

test('solscan URLs per cluster', () => {
  const sig = '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW'
  expect(solscanTxUrl(sig, 'mainnet')).toBe(`https://solscan.io/tx/${sig}`)
  expect(solscanTxUrl(sig, 'devnet')).toBe(`https://solscan.io/tx/${sig}?cluster=devnet`)
})

test('csv: empty list is just the header line', () => {
  expect(receiptsToCsv([])).toBe('time,network,action,accounts,signature,solscan,wallet,sol_change,to\n')
})

test.each([
  ['plain', 'plain'],
  ['a,b', '"a,b"'],
  ['say "hi"', '"say ""hi"""'],
  ['line1\nline2', '"line1\nline2"'],
  ['cr\rhere', '"cr\rhere"'],
  ['crlf\r\nhere', '"crlf\r\nhere"'],
  ['"', '""""'],
  ['₹ 🔥 漢字 ✓', '₹ 🔥 漢字 ✓'], // unicode symbols pass through unquoted
  ['', ''],
])('csv cell %p', (value, cell) => {
  const csv = receiptsToCsv([receipt({ signature: value })])
  const line = csv.slice(csv.indexOf('\n') + 1)
  expect(line.startsWith(`2026-12-09T00:00:00Z,mainnet,burn-close,8,${cell},`)).toBe(true)
})

test('csv rows keep order, one per receipt, cluster link per row', () => {
  const csv = receiptsToCsv([
    receipt({ signature: 'A', network: 'devnet', kind: 'airdrop', accounts: 0 }),
    receipt({ signature: 'B', kind: 'swap', accounts: 1 }),
  ])
  expect(csv).toBe(
    'time,network,action,accounts,signature,solscan,wallet,sol_change,to\n' +
      '2026-12-09T00:00:00Z,devnet,airdrop,0,A,https://solscan.io/tx/A?cluster=devnet,,,\n' +
      '2026-12-09T00:00:00Z,mainnet,swap,1,B,https://solscan.io/tx/B,,,USDC\n',
  )
})
