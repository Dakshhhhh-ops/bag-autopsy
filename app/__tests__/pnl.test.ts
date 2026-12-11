import { expect, test } from '@jest/globals'
import { airdropLedger, formatUsd, pnlBreakdown, pnlHero, pnlText, rentHeroLine } from '@/lib/summary'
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
  if (data.snapshot) {
    // exact hero text, recounted from the snapshot's rows and the backend summary (no wallet-specific numbers)
    const pnl = data.positions.map((p) => p.unrealized_pnl_usd).filter((v): v is number => Number.isFinite(v))
    const losses = pnl.filter((v) => v < 0)
    const winners = pnl.filter((v) => v > 0).length
    expect(losses.length > 1 && winners > 0).toBe(true) // the demo shows losers and winners
    expect(pnlText(b)).toBe(
      `${losses.length} bags at a loss: ${formatUsd(losses.reduce((s, v) => s + v, 0))} · ` +
        `net ${formatUsd(data.summary.unrealized_pnl_usd)} with ${winners} in profit`,
    )
  }
})

test('pnlHero: net is the big number, label keeps the pnlText wording without the net', () => {
  const both = pnlHero(pnlBreakdown(rows(-10, -5, 4)))!
  expect(both).toMatchObject({ big: '-$11.00', tone: 'loss', label: '2 bags at a loss: -$15.00 · 1 in profit' })
  expect(both.a11y).toBe('Net loss -$11.00. 2 bags at a loss: -$15.00 · 1 in profit')
  expect(pnlHero(pnlBreakdown(rows(-10)))!.label).toBe('Loss on 1 bag with known cost')
  expect(pnlHero(pnlBreakdown(rows(20, 1)))).toMatchObject({
    big: '$21.00',
    tone: 'profit',
    label: 'Up on 2 bags with known cost',
  })
  expect(pnlHero(pnlBreakdown(rows(0)))!.tone).toBe('flat')
  // cost unknown everywhere: keep the rent hero
  expect(pnlHero(pnlBreakdown(rows(null, null)))).toBeNull()
})

test('pnlHero on the demo fixture agrees with pnlText', () => {
  const b = pnlBreakdown(data.positions)
  const h = pnlHero(b)
  if (!b) return expect(h).toBeNull()
  expect(h!.big).toBe(formatUsd(b.net))
  if (b.losers && b.winners) expect(pnlText(b)).toContain(h!.label.split(' · ')[0])
})

test('rentHeroLine', () => {
  expect(rentHeroLine({ rent_reclaimable_sol: 0.0651, dead_count: 32 })).toBe(
    'Get back ~0.0651 SOL from 32 dead accounts',
  )
  expect(rentHeroLine({ rent_reclaimable_sol: 0.00204, dead_count: 1 })).toBe(
    'Get back ~0.00204 SOL from 1 dead account',
  )
  expect(rentHeroLine({ rent_reclaimable_sol: 0, dead_count: 0 })).toBe('Nothing to reclaim')
})
