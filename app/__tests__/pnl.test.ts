import { expect, test } from '@jest/globals'
import { airdropLedger, formatUsd, pnlBreakdown, pnlText } from '@/lib/summary'
import { Position, PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'

const data = sample as PositionsResponse
const rows = (...pnl: (number | null)[]) =>
  pnl.map((v, i) => ({ ...data.positions[0], token_account: `t${i}`, unrealized_pnl_usd: v }) as Position)

test('losses and gains: names the loss and the net', () => {
  const b = pnlBreakdown(rows(-298.5, -285.62, 78.23, 30.16))!
  expect(b.losers).toBe(2)
  expect(b.winners).toBe(2)
  expect(b.loss).toBeCloseTo(-584.12, 9)
  expect(b.net).toBeCloseTo(-475.73, 9)
  expect(pnlText(b)).toBe(`2 bags at a loss: ${formatUsd(b.loss)} · net ${formatUsd(b.net)} with 2 in profit`)
  expect(pnlText(b)).toBe('2 bags at a loss: -$584.12 · net -$475.73 with 2 in profit')
})

test('only losses, only gains, nothing known', () => {
  expect(pnlText(pnlBreakdown(rows(-10, -5)))).toBe('Loss on 2 bags with known cost: -$15.00')
  expect(pnlText(pnlBreakdown(rows(20)))).toBe('Up $20.00 on 1 bag with known cost')
  expect(pnlBreakdown(rows(null, null))).toBeNull()
  expect(pnlText(pnlBreakdown(rows(null)))).toBeNull()
  expect(pnlText(pnlBreakdown(rows(0.2, -0.3)))).toBeNull() // under a dollar either way: no line
})

test('NaN and null rows are ignored', () => {
  expect(pnlBreakdown(rows(-10, NaN, null, 4))).toEqual({ losers: 1, loss: -10, winners: 1, net: -6 })
})

test('demo snapshot: net matches the summary and the airdrop line', () => {
  const b = pnlBreakdown(data.positions)!
  expect(Math.abs(b.net - (data.summary.unrealized_pnl_usd as number))).toBeLessThan(0.01)
  const known = data.positions.filter((p) => Number.isFinite(p.unrealized_pnl_usd))
  const ledger = airdropLedger(data.positions)
  if (ledger && known.every((p) => p.basis_source === 'airdrop_value_at_receipt'))
    expect(Math.abs(b.net - (ledger.now - ledger.atReceipt))).toBeLessThan(1)
  expect(pnlText(b)).toContain(`net ${formatUsd(b.net)}`)
  if (data.snapshot) expect(pnlText(b)).toBe('2 bags at a loss: -$584.13 · net -$475.74 with 2 in profit')
})
