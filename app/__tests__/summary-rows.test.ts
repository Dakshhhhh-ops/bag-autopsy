import { expect, test } from '@jest/globals'
import { basisTag, canAddToSelection, demoBanner, formatSol, keepDots, marketLine, pnlBreakdown, pnlText, reserveLine, shareText, SITE_URL } from '@/lib/summary'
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
  expect(basisTag(row({ basis_source: 'no_buy_on_record', cost_basis_usd: 0 }))).toBe('no buy found by CoinGecko')
  expect(basisTag(row({ basis_source: 'unknown' }))).toBe('cost unknown')
  expect(basisTag(row({ basis_source: null }))).toBe('cost unknown')
})

test('reserve line only when the value was capped', () => {
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: 50, reserve_usd: 20, reasons: ['Up'] }))).toBe(
    'Pool can pay out about $10.00 of this $50.00 bag',
  )
  // said once: never on a dead row, never when a reason already names the pool, never "uncapped"
  const capped = { value_usd: 0.19, value_uncapped_usd: 0.2, reserve_usd: 12.5 }
  expect(reserveLine(row({ ...capped, value_usd: 0.1, verdict: 'BURN', reasons: ['Bag worth $0.20'] }))).toBeNull()
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: 50, reasons: ['Pool reserve $12.50'] }))).toBeNull()
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: 50, reasons: ['Thin exit: a $40 pool'] }))).toBeNull()
  for (const p of data.positions) expect(reserveLine(p) ?? '').not.toMatch(/uncapped/)
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: 10 }))).toBeNull()
  expect(reserveLine(row({ value_usd: null, value_uncapped_usd: 10 }))).toBeNull()
  expect(reserveLine(row({ value_usd: 10, value_uncapped_usd: null }))).toBeNull()
})

test('share text has the numbers and disclaimer, never the full wallet', () => {
  const wallet = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
  const t = shareText({ ...data, wallet }, data.positions, true)
  expect(t).not.toContain(wallet)
  expect(t).toContain('My Solana bag autopsy (7xKX..gAsU)')
  expect(t).toContain(pnlText(pnlBreakdown(data.positions)) as string)
  expect(t).not.toContain('Estimated unrealised loss')
  expect(t).toMatch(/Bags: \d+/)
  expect(t).toContain(`Rent reclaimable: ${formatSol(data.summary.rent_reclaimable_sol)} SOL`)
  expect(t).toContain('Estimate from CoinGecko data, not tax or financial advice.')
  expect(t).toContain(SITE_URL)
  const none = data.positions.map((p) => ({ ...p, unrealized_pnl_usd: null }))
  expect(shareText({ ...data, wallet }, none, true)).toContain('Profit/loss: unknown (no bag with known cost)')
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
  expect(t).toContain('Loss on 1 bag with known cost: -$40.00')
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

test('market line is text and names the impact', () => {
  expect(marketLine(row({ health: 'exit_ok', exit_impact_pct: 1.57 }))).toBe('Market: Exit possible · selling costs ~1.6%')
  expect(marketLine(row({ health: 'thin_exit', exit_impact_pct: 61 }))).toBe('Market: Thin exit · selling costs ~61.0%')
  expect(marketLine(row({ health: 'likely_rug', exit_impact_pct: null }))).toBe('Market: Likely rug')
  expect(marketLine(row({ health: 'unknown' }))).toBeNull()
  expect(marketLine(row({ health: undefined }))).toBeNull()
})

test('reserve line skips the tiny gap from exit math', () => {
  expect(reserveLine(row({ value_usd: 9.99, value_uncapped_usd: 10 }))).toBeNull()
})

test('demo banner is one dated line for a snapshot, and never invents a date', () => {
  const base = { ...data, network: 'mainnet' as const, sample_data: undefined, sample_note: undefined, snapshot: undefined }
  const snap = { ...base, snapshot: true, captured_at: '2026-12-10T09:30:00Z' }
  const t = demoBanner(snap, false)
  expect(t).toMatch(/^Real mainnet wallet · captured .*2026.* · read-only$/)
  expect(t.split('Real mainnet wallet').length).toBe(2)
  expect(t.split('read-only').length).toBe(2)
  expect(t).not.toMatch(/\d{1,2}:\d{2}/) // a local date, no clock time
  expect(t).not.toMatch(/\n/) // one line
  expect(demoBanner(snap, true)).toBe(t) // the bundled snapshot reads the same
  expect(demoBanner({ ...snap, captured_at: undefined }, false)).toBe(
    'Real mainnet wallet · saved copy, capture time unknown · read-only',
  )
  expect(demoBanner({ ...snap, captured_at: 'junk' }, false)).not.toMatch(/captured/)
  expect(demoBanner({ ...base, snapshot: false }, false)).toBe('Real mainnet wallet · live · read-only')
  // the made-up example, live or bundled, is never called real
  const example = { ...base, sample_data: true }
  expect(demoBanner(example, false)).toBe('Example only: made-up rows, not a real wallet · read-only')
  expect(demoBanner(base, true)).toBe('Example only: made-up rows, not a real wallet · read-only')
})

test('keepDots glues every separator so no line ends on a lone dot', () => {
  const t = keepDots('Real mainnet wallet · captured Dec 12, 2026 · read-only')
  expect(t).not.toContain(' · ')
  expect(t).toBe('Real mainnet wallet · captured Dec 12, 2026 · read-only')
})
