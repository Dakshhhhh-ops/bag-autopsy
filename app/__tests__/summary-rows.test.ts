import { expect, test } from '@jest/globals'
import { basisTag, canAddToSelection, reserveLine, shareText, SITE_URL } from '@/lib/summary'
import { Position, PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'

const data = sample as PositionsResponse
const row = (over: Partial<Position>): Position => ({ ...data.positions[0], ...over })

test('basis tag names where the cost came from', () => {
  expect(basisTag(row({ basis_source: 'coingecko_wallet_pnl' }))).toBe('avg buy cost (est.)')
  const air = basisTag(
    row({ basis_source: 'airdrop_value_at_receipt', basis_received_at: '2026-03-05T12:00:00+00:00' }),
  )
  expect(air).toMatch(/^value when received .*2026/)
  expect(basisTag(row({ basis_source: 'airdrop_value_at_receipt', basis_received_at: null }))).toBe(
    'value when received',
  )
  expect(basisTag(row({ basis_source: 'airdrop_value_at_receipt', basis_received_at: 'junk' }))).toBe(
    'value when received',
  )
  expect(basisTag(row({ basis_source: 'unknown' }))).toBe('cost unknown')
  expect(basisTag(row({ basis_source: null }))).toBe('cost unknown')
})

test('reserve line only when the value was capped', () => {
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: 50, reserve_usd: 20 }))).toBe(
    'Pool reserve $20.00 · uncapped $50.00',
  )
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: 10 }))).toBeNull()
  expect(reserveLine(row({ value_usd: null, value_uncapped_usd: 10 }))).toBeNull()
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: null }))).toBeNull()
})

test('share text has the numbers and disclaimer, never the full wallet', () => {
  const wallet = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
  const t = shareText({ ...data, wallet }, data.positions, true)
  expect(t).not.toContain(wallet)
  expect(t).toContain('My Solana bag autopsy (7xKX..gAsU)')
  expect(t).toContain('Estimated unrealised loss (bags with known cost): -$')
  expect(t).toMatch(/Bags: \d+/)
  expect(t).toContain(`Rent reclaimable: ${data.summary.rent_reclaimable_sol.toFixed(4)} SOL`)
  expect(t).toContain('Estimate from CoinGecko data, not tax or financial advice.')
  expect(t).toContain(SITE_URL)
  const none = data.positions.map((p) => ({ ...p, unrealized_pnl_usd: null }))
  expect(shareText({ ...data, wallet }, none, true)).toContain('(bags with known cost): unknown')
  expect(shareText({ ...data, wallet }, data.positions, false)).toMatch(/^Solana bag autopsy/)
})

test('share text uses the rows on screen and names unknown cost', () => {
  const held = (over: Partial<Position>) => row({ raw_amount: '5', mint: `M${Math.random()}`, ...over })
  const shown = [
    held({ unrealized_pnl_usd: -40, cost_basis_usd: 50 }),
    held({ unrealized_pnl_usd: null, cost_basis_usd: null }),
    held({ unrealized_pnl_usd: null, cost_basis_usd: null }),
  ]
  // a closed bag still in data.positions must not count
  const t = shareText({ ...data, positions: [...shown, held({ unrealized_pnl_usd: -999 })] }, shown, true)
  expect(t).toContain('(bags with known cost): -$40.00')
  expect(t).toContain('Bags: 3, 2 of 3 with unknown cost')
})

test('selection cap counts only rows still on screen and burnable', () => {
  const rows = Array.from({ length: 34 }, (_, i) =>
    row({
      token_account: `acc${i}`,
      mint: `mint${i}`,
      is_native: false,
      verdict: 'BURN',
      frozen: false,
      close_blocked_reason: null,
    }),
  )
  const ids = (n: number) => new Set(rows.slice(0, n).map((p) => p.token_account))
  expect(canAddToSelection(ids(31), rows)).toBe(true)
  expect(canAddToSelection(ids(32), rows)).toBe(false)
  // one selected row was hidden after a close, another turned KEEP
  expect(canAddToSelection(ids(32), rows.slice(1))).toBe(true)
  const kept = rows.map((p, i) => (i === 0 ? { ...p, verdict: 'KEEP' as const } : p))
  expect(canAddToSelection(ids(32), kept)).toBe(true)
})
