import { NATIVE_MINT, isMajorMint } from './majors'
import { Position } from './types'

/**
 * Sum of negative unrealized PnL across rows (a negative number, or 0).
 * null when no row has a known PnL: "unknown" must never show as "$0.00".
 */
export function deadBagLoss(positions: Position[]): number | null {
  if (!positions.some((p) => Number.isFinite(p.unrealized_pnl_usd))) return null
  return positions.reduce(
    (sum, p) => (p.unrealized_pnl_usd != null && p.unrealized_pnl_usd < 0 ? sum + p.unrealized_pnl_usd : sum),
    0,
  )
}

/** Held tokens (non-zero balance, not majors) and how many of them have no known cost. */
export function costCoverage(positions: Position[]): { held: number; unknown: number } {
  const held = positions.filter((p) => p.raw_amount !== '0' && !isMajorMint(p.mint))
  return { held: held.length, unknown: held.filter((p) => p.cost_basis_usd == null).length }
}

/**
 * Rows the burn & close action may touch. Frozen accounts cannot be burned or closed, and majors are
 * only selectable when empty (wrapped SOL is fine: closing it unwraps, nothing is burned).
 */
export function isBurnable(p: Position): boolean {
  const native = p.is_native || p.mint === NATIVE_MINT
  const heldMajor = isMajorMint(p.mint) && !native && Number(p.raw_amount) !== 0
  return (p.verdict === 'BURN' || p.verdict === 'REVIEW') && !p.frozen && !p.close_blocked_reason && !heldMajor
}

/** Anything but a BURN verdict, or any market value at all, needs an explicit per-row confirm. */
export function needsValueConfirm(p: Position): boolean {
  return p.verdict !== 'BURN' || (p.value_usd ?? 0) > 0 || (p.value_uncapped_usd ?? 0) > 0
}

export function valueConfirmTitle(p: Position): string {
  if ((p.value_usd ?? 0) > 0) return `${p.symbol} is still worth ${formatUsd(p.value_usd)}`
  if ((p.value_uncapped_usd ?? 0) > 0) return `${p.symbol} may be worth up to ${formatUsd(p.value_uncapped_usd)}`
  return `${p.symbol} is ${p.verdict}, its value is unknown`
}

/** Text for the batch confirm: which tokens, and what the screen says they are worth. */
export function burnBatchText(rows: Position[]): string {
  const total = rows.reduce((s, p) => s + (p.value_usd ?? 0), 0)
  const unpriced = rows.filter((p) => p.value_usd == null).length
  return (
    `${rows.map((p) => p.symbol).join(', ')}
` + `Shown value: ${formatUsd(total)}${unpriced ? ` (+${unpriced} with no price)` : ''}.`
  )
}

export function formatUsd(n: number | null | undefined): string {
  if (n == null) return 'n/a'
  const abs = Math.abs(n)
  const s =
    abs >= 1000
      ? abs.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : abs < 0.01 && abs > 0
        ? abs.toPrecision(2)
        : abs.toFixed(2)
  return `${n < 0 ? '-' : ''}$${s}`
}

/** Summary for rows built in-app (chain fallback), matching the backend's fields. */
export function summarize(positions: Position[], rentLamports: number): import('./types').Summary {
  const priced = positions.filter((p) => p.price_usd != null)
  const withBasis = positions.filter((p) => p.cost_basis_usd != null)
  return {
    positions: positions.length,
    indexed: positions.length,
    priced: priced.length,
    value_now_usd: positions.reduce((s, p) => s + (p.value_usd ?? 0), 0),
    cost_basis_usd: withBasis.length ? withBasis.reduce((s, p) => s + (p.cost_basis_usd ?? 0), 0) : null,
    unrealized_pnl_usd: withBasis.length ? withBasis.reduce((s, p) => s + (p.unrealized_pnl_usd ?? 0), 0) : null,
    dead_count: positions.filter((p) => p.verdict === 'BURN').length,
    sell_count: positions.filter((p) => p.verdict === 'SELL').length,
    rent_reclaimable_sol: rentLamports / 1e9,
  }
}
