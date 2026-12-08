import { Position } from './types'

/** Sum of negative unrealized PnL across rows (a negative number, or 0). */
export function deadBagLoss(positions: Position[]): number {
  return positions.reduce(
    (sum, p) => (p.unrealized_pnl_usd != null && p.unrealized_pnl_usd < 0 ? sum + p.unrealized_pnl_usd : sum),
    0,
  )
}

/** Rows the burn & close action may touch. Frozen accounts cannot be burned or closed. */
export function isBurnable(p: Position): boolean {
  return (p.verdict === 'BURN' || p.verdict === 'REVIEW') && !p.frozen
}

/** A row with any market value needs an explicit per-row confirm before it can be selected for burn. */
export function needsValueConfirm(p: Position): boolean {
  return (p.value_usd ?? 0) > 0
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
