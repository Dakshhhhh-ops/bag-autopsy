import { expect, test } from '@jest/globals'
import {
  burnResultLine,
  deadBagsToSelect,
  deadRentLamports,
  marketDetail,
  paidLine,
  rentLamports,
  rowLines,
  rowReasons,
  showFrozenLine,
} from '@/lib/ui'
import { NATIVE_MINT } from '@/lib/majors'
import { exitCostLine, formatSol, stuckNextStep } from '@/lib/summary'
import { Position, PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'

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
  verdict: 'BURN',
  reasons: [],
  frozen: false,
  sources: [],
  ...over,
})

test('deadBagsToSelect skips valued, frozen, non-BURN and already selected rows', () => {
  const rows = [
    row({ token_account: 'ok' }),
    row({ token_account: 'valued', value_usd: 0.5 }),
    row({ token_account: 'frozen', frozen: true }),
    row({ token_account: 'review', verdict: 'REVIEW' }),
    row({ token_account: 'picked' }),
  ]
  expect(deadBagsToSelect(rows, new Set(['picked'])).map((p) => p.token_account)).toEqual(['ok'])
})

test('rentLamports uses exact rent, estimates wrapped SOL and unknowns, skips held rows when closeOnly', () => {
  const rows = [
    row({ rent_lamports: 3_000_000, raw_amount: '0' }),
    row({ mint: NATIVE_MINT, rent_lamports: 9_000_000_000 }),
    row({}),
  ]
  expect(rentLamports(rows)).toBe(3_000_000 + 2 * 2_039_280)
  expect(rentLamports(rows, true)).toBe(3_000_000 + 2_039_280)
})

test('dead section rent matches the burn button and hero, not a flat count x 0.00204', () => {
  // devnet test bags: 12 dead accounts that return 0.00908 SOL in all, not 12 x 0.00204
  const dead = Array.from({ length: 12 }, (_, i) => row({ token_account: `d${i}`, rent_lamports: 757_000 }))
  const rows = [
    ...dead,
    row({ token_account: 'keep', verdict: 'KEEP', rent_lamports: 2_039_280 }),
    row({ token_account: 'blocked', close_blocked_reason: 'withheld fees', rent_lamports: 2_039_280 }),
  ]
  expect(deadRentLamports(rows)).toBe(12 * 757_000)
  expect(deadRentLamports(rows)).toBe(rentLamports(dead)) // what "Select dead bags" then the burn button shows
  expect(formatSol(deadRentLamports(rows) / 1e9)).toBe('0.00908')
  // close-only skips the same held rows the burn button skips
  expect(deadRentLamports([row({ raw_amount: '0', rent_lamports: 5 }), row({ rent_lamports: 7 })], true)).toBe(5)
})

test('paidLine', () => {
  expect(paidLine(row())).toBe('Paid: unknown')
  expect(paidLine(row({ cost_basis_usd: 0, basis_source: 'no_buy_on_record' }))).toBe('Paid: no buy found by CoinGecko')
  expect(paidLine(row({ cost_basis_usd: 12, basis_source: 'coingecko_wallet_pnl' }))).toBe('Paid ~$12.00 · est.')
  expect(paidLine(row({ cost_basis_usd: 0, basis_source: 'airdrop_value_at_receipt' }))).toBe(
    'Paid ~$0.00 · value when received',
  )
})

test('rowReasons drops P&L reasons; frozen line only when no reason says it', () => {
  const p = row({ frozen: true, reasons: ['At a loss of $5', 'In profit by $1', 'No liquidity'] })
  expect(rowReasons(p)).toEqual(['No liquidity'])
  expect(showFrozenLine(p)).toBe(true)
  expect(showFrozenLine(row({ frozen: true, reasons: ['Frozen by issuer'] }))).toBe(false)
  expect(showFrozenLine(row())).toBe(false)
})

test('burnResultLine only claims a receipt when a confirmed transaction was saved', () => {
  expect(burnResultLine(1, [{ error: null }])).toBe('1 account closed. Receipt saved.')
  expect(burnResultLine(3, [])).toBe('3 accounts closed. No confirmed signature found, so no receipt was saved.')
  expect(burnResultLine(2, [{ error: 'not confirmed' }])).toContain('no receipt was saved')
})

test('rowLines: one detail line by verdict, the rest behind More', () => {
  const burn = row({ reasons: ['Pool reserve $1', 'Bag worth $0.01'], next_step: 'Burn it', health: 'likely_rug' })
  const b = rowLines(burn)
  expect(b.detail).toBe('Pool reserve $1')
  expect(b.more).toEqual(['Paid: unknown', 'Bag worth $0.01', 'Market: Likely rug', 'Next: Burn it'])

  const sell = rowLines(row({ verdict: 'SELL', reasons: ['At a loss of $5', 'Thin pool'], next_step: 'Sell it' }))
  expect(sell.detail).toBe('Next: Sell it')
  expect(sell.more).toEqual(['Paid: unknown', 'Thin pool'])

  // a REVIEW row whose only reason is the P&L falls back to the next step
  const review = rowLines(row({ verdict: 'REVIEW', reasons: ['At a loss of $5'], next_step: 'Check again' }))
  expect(review.detail).toBe('Next: Check again')

  // separators never lead a line; the next step reads as a sentence
  const plain = rowLines(row({ verdict: 'SELL', reasons: ['Thin pool'], next_step: 'sell; the pool can take it' }))
  expect(plain.detail).toBe('Next: Sell; the pool can take it')
  expect([plain.detail, ...plain.more].some((l) => l!.startsWith('·'))).toBe(false)

  // frozen or blocked rows lead with why they cannot be closed
  expect(rowLines(row({ frozen: true, reasons: ['x'] })).detail).toBe('Frozen by issuer: cannot be burned or closed.')
  expect(rowLines(row({ close_blocked_reason: 'withheld fees', reasons: ['x'] })).detail).toBe(
    'Cannot close yet: withheld fees.',
  )
})

test('marketDetail folds into a reason that already names the health and the cost', () => {
  const rug = row({
    health: 'likely_rug',
    exit_impact_pct: 98,
    reasons: ['Likely rug: no trade', 'Selling would cost ~98%'],
  })
  expect(marketDetail(rug)).toBeNull()
  expect(rowLines(rug).more.some((l) => l.startsWith('Market:'))).toBe(false)
  // same health, but the exit cost is new: keep the line
  expect(marketDetail(row({ health: 'likely_rug', exit_impact_pct: 50, reasons: ['Likely rug'] }))).toBe(
    'Market: Likely rug · selling costs ~50.0%',
  )
  expect(marketDetail(row({ health: 'thin_exit', reasons: ['Pool reserve $3'] }))).toBe('Market: Thin exit')
  // a SELL row whose reason already gives the exit cost does not repeat it
  expect(
    marketDetail(row({ health: 'exit_ok', exit_impact_pct: 0.2, reasons: ['Exit ~0.2% impact, $30,238 24h volume'] })),
  ).toBeNull()
})

test('rowLines over the demo fixture: every row has at most one detail line and nothing is lost', () => {
  for (const p of (sample as PositionsResponse).positions) {
    const { detail, more } = rowLines(p)
    expect(more).not.toContain(detail)
    expect([detail, ...more]).toContain(paidLine(p))
    for (const r of rowReasons(p)) expect([detail, ...more]).toContain(r)
    // a stuck row's step is what selling costs (v1.0.9); every other row keeps the backend's step
    const step = stuckNextStep(p) ?? p.next_step
    if (step) expect([detail, ...more]).toContain(`Next: ${step[0].toUpperCase()}${step.slice(1)}`)
  }
})

test('partly received cost says it covers the bought part only; exit-cost hero line needs > $1', () => {
  const r = row({ cost_basis_usd: 9656, basis_source: 'coingecko_wallet_pnl' })
  expect(paidLine({ ...r, basis_note: 'partly_received' })).toBe('Paid ~$9,656 · est. · cost covers the bought part only')
  expect(paidLine(r)).toBe('Paid ~$9,656 · est.')
  expect(exitCostLine({ exit_cost_usd: 812.4 })).toBe('Includes ~$812.40 lost to selling into thin pools')
  expect(exitCostLine({ exit_cost_usd: 1 })).toBeNull()
  expect(exitCostLine({ exit_cost_usd: null })).toBeNull()
  expect(exitCostLine({})).toBeNull()
})

test('old payloads without the 03 fields render as before (bundled sample)', () => {
  const data = sample as PositionsResponse
  expect(exitCostLine({ ...data.summary, exit_cost_usd: undefined })).toBeNull()
  // the demo now carries the backend's exit cost (v1.0.9)
  expect(exitCostLine(data.summary)).toBe('Includes ~$12,075 lost to selling into thin pools')
  for (const p of data.positions) expect(paidLine(p)).not.toContain('bought part')
})
