import { expect, test } from '@jest/globals'
import { deadBagLoss, formatUsd, isBurnable, needsValueConfirm, summarize } from '@/lib/summary'
import { receiptsToCsv, solscanTxUrl } from '@/lib/csv'
import { PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'

const data = sample as PositionsResponse

test('dead bag loss sums only negative PnL', () => {
  expect(deadBagLoss(data.positions)).toBeCloseTo(-33823.529411764706, 6) // RUG only: MOON is up, the rest have no PnL
  expect(deadBagLoss([])).toBeNull()
})

test('fixture summary agrees with its rows', () => {
  const s = summarize(data.positions, 0)
  expect(s.value_now_usd).toBeCloseTo(data.summary.value_now_usd, 6)
  expect(s.cost_basis_usd).toBeCloseTo(data.summary.cost_basis_usd!, 6)
  expect(s.unrealized_pnl_usd).toBeCloseTo(data.summary.unrealized_pnl_usd!, 6)
  expect(s.dead_count).toBe(data.summary.dead_count)
  expect(s.sell_count).toBe(data.summary.sell_count)
})

test('summarize with no cost basis gives nulls', () => {
  const rows = data.positions.map((p) => ({ ...p, cost_basis_usd: null, unrealized_pnl_usd: null }))
  const s = summarize(rows, 2039280 * 2)
  expect(s.cost_basis_usd).toBeNull()
  expect(s.unrealized_pnl_usd).toBeNull()
  expect(s.rent_reclaimable_sol).toBeCloseTo(0.00407856, 9)
})

test('only unfrozen BURN/REVIEW rows are burnable; valued rows need confirm', () => {
  const byVerdict = Object.fromEntries(data.positions.map((p) => [p.symbol, p]))
  expect(isBurnable(byVerdict.RUG)).toBe(true)
  expect(isBurnable(byVerdict.DEAD)).toBe(true)
  expect(isBurnable(byVerdict.Bonk)).toBe(false)
  expect(isBurnable(byVerdict['2PGZ'])).toBe(false) // frozen REVIEW
  expect(isBurnable({ ...byVerdict.RUG, verdict: 'SELL' })).toBe(false)
  expect(isBurnable({ ...byVerdict.RUG, frozen: true })).toBe(false)
  expect(needsValueConfirm(byVerdict.RUG)).toBe(true)
  expect(needsValueConfirm(byVerdict.ARSX)).toBe(false)
  expect(needsValueConfirm(byVerdict.DEAD)).toBe(true) // worth $0.19
})

test('formatUsd', () => {
  expect(formatUsd(-571.18)).toBe('-$571.18')
  expect(formatUsd(1234.5)).toBe('$1,235')
  expect(formatUsd(null)).toBe('n/a')
  expect(formatUsd(0.0042)).toBe('$0.0042')
})

test('csv escapes and links per cluster', () => {
  expect(solscanTxUrl('abc', 'devnet')).toBe('https://solscan.io/tx/abc?cluster=devnet')
  expect(solscanTxUrl('abc', 'mainnet')).toBe('https://solscan.io/tx/abc')
  const csv = receiptsToCsv([
    { signature: 'si,g"x', network: 'devnet', kind: 'burn-close', accounts: 8, at: '2026-12-09T00:00:00Z' },
  ])
  const lines = csv.trim().split('\n')
  expect(lines[0]).toBe('time,network,action,accounts,signature,solscan,wallet,sol_change,to')
  expect(lines[1]).toBe(
    '2026-12-09T00:00:00Z,devnet,burn-close,8,"si,g""x","https://solscan.io/tx/si,g""x?cluster=devnet",,,',
  )
})
