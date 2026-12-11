import { expect, test } from '@jest/globals'
import { burnResultLine, deadBagsToSelect, deadRentLamports, paidLine, rentLamports, rowReasons, showFrozenLine } from '@/lib/ui'
import { NATIVE_MINT } from '@/lib/majors'
import { formatSol } from '@/lib/summary'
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
