import { LAMPORTS_PER_SOL } from '@solana/web3.js'
import { NATIVE_MINT, isMajorMint } from './majors'
import { MAX_BURN_SELECTION } from './burn'
import { Position, PositionsResponse } from './types'
import { ellipsify } from '@/utils/ellipsify'

export const SITE_URL = 'https://dakshhhhh-ops.github.io/bag-autopsy'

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
  const heldMajor = isMajorMint(p.mint) && !isNative(p) && Number(p.raw_amount) !== 0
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

/**
 * Text for the batch confirm: which tokens, and what the screen says they are worth.
 * closeOnly (chain rows on mainnet): accounts with a balance are skipped, so they return no rent.
 */
export function burnBatchText(rows: Position[], closeOnly = false): string {
  const total = rows.reduce((s, p) => s + (p.value_usd ?? 0), 0)
  const unpriced = rows.filter((p) => p.value_usd == null).length
  const closable = closeOnly ? rows.filter((p) => p.raw_amount === '0' || isNative(p)) : rows
  const skipped = rows.length - closable.length
  return (
    `${rows.map((p) => p.symbol).join(', ')}\n` +
    `Shown value: ${formatUsd(total)}${unpriced ? ` (+${unpriced} with no price)` : ''}.\n` +
    rentBackText(closable) +
    (skipped ? `\n${skipped} with a balance will be skipped: no market data, only empty accounts close.` : '')
  )
}

// rent-exempt minimum of a plain 165-byte token account; Token-2022 accounts with extensions hold a bit more
const RENT_ESTIMATE_LAMPORTS = 2_039_280

const isNative = (p: Position) => !!p.is_native || p.mint === NATIVE_MINT
const sol = (lamports: number) => (lamports / LAMPORTS_PER_SOL).toFixed(4)
// per-account rent at 5 decimals, so count x per rounds to the 4-decimal total shown next to it
const perSol = (lamports: number) => String(Number((lamports / LAMPORTS_PER_SOL).toFixed(5)))

/**
 * Rent SOL the closes return: exact lamports where the row carries them, else the plain-account estimate.
 * A wrapped SOL account's lamports include the wrapped balance, which is not rent, so it gets the estimate.
 */
export function rentBackText(rows: Position[]): string {
  const known = rows.filter((p) => p.rent_lamports != null && !isNative(p)).map((p) => p.rent_lamports as number)
  const guessed = rows.length - known.length
  const knownSum = known.reduce((s, l) => s + l, 0)
  const parts = []
  if (known.length)
    parts.push(
      known.every((l) => l === known[0])
        ? `${known.length} accounts x ${perSol(known[0])} SOL`
        : `${known.length} accounts at their exact rent`,
    )
  if (guessed) parts.push(`${guessed} accounts x about 0.0020 SOL each`)
  if (!parts.length) return 'Rent back: none.'
  return `Rent back: ${parts.join(' + ')} = ${guessed ? 'about ' : ''}${sol(knownSum + guessed * RENT_ESTIMATE_LAMPORTS)} SOL.`
}

/**
 * Whether one more account may be selected for burn & close. Counts only selections still on screen and
 * still burnable, so rows hidden after a close or turned KEEP do not use up the cap.
 */
export function canAddToSelection(selected: Set<string>, rows: Position[]): boolean {
  return rows.filter((p) => selected.has(p.token_account) && isBurnable(p)).length < MAX_BURN_SELECTION
}

export function formatUsd(n: number | null | undefined): string {
  if (n == null) return 'n/a'
  const abs = Math.abs(n)
  // toPrecision turns dust into "5.0e-7"; nobody reads that as money.
  if (abs > 0 && abs < 0.0001) return n < 0 ? '-<$0.0001' : '<$0.0001'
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

/** Where a row's cost figure comes from, in words. */
export function basisTag(p: Position): string {
  if (p.basis_source === 'coingecko_wallet_pnl') return 'avg buy cost (est.)'
  if (p.basis_source === 'no_buy_on_record') return 'no buy found by CoinGecko'
  if (p.basis_source === 'airdrop_value_at_receipt') {
    const d = p.basis_received_at ? new Date(p.basis_received_at) : null
    return d && !isNaN(d.getTime())
      ? `value when received ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : 'value when received'
  }
  return 'cost unknown'
}

const isAirdrop = (p: Position) =>
  p.basis_source === 'airdrop_value_at_receipt' && p.raw_amount !== '0' && Number.isFinite(p.cost_basis_usd)

/**
 * Airdrops held now, what they were worth the minute they landed, and what they are worth now (exit value).
 * null when no row is priced at receipt, so the line never shows "$0.00" for nothing.
 */
export function airdropLedger(positions: Position[]): { count: number; atReceipt: number; now: number } | null {
  // cost 0 would read as "worth $0.00 the day they landed"; that is no price at receipt, not a value
  const rows = positions.filter((p) => isAirdrop(p) && (p.cost_basis_usd as number) > 0)
  if (!rows.length) return null
  return {
    count: rows.length,
    atReceipt: rows.reduce((s, p) => s + (p.cost_basis_usd as number), 0),
    now: rows.reduce((s, p) => s + (p.value_usd ?? 0), 0),
  }
}

/** The ledger sentence for the report and the share text. */
export function airdropLedgerText(l: { count: number; atReceipt: number; now: number }): string {
  return `${l.count} ${l.count === 1 ? 'airdrop was' : 'airdrops were'} worth ${formatUsd(l.atReceipt)} the day ${l.count === 1 ? 'it' : 'they'} landed. Now ${formatUsd(l.now)}.`
}

/** "-87% since it landed" for an airdrop row with a receipt value and a value now; else null. */
export function sinceLanded(p: Position): string | null {
  if (!isAirdrop(p) || !((p.cost_basis_usd as number) > 0) || p.value_usd == null) return null
  const pct = Math.round((p.value_usd / (p.cost_basis_usd as number) - 1) * 100)
  return `${pct > 0 ? '+' : ''}${pct}% since it landed`
}

/** Shown when the value was capped to what the pool could pay out. */
export function reserveLine(p: Position): string | null {
  // value_usd is the exit value, always a little under uncapped; only a real gap is worth a line
  if (p.value_uncapped_usd == null || p.value_usd == null || p.value_uncapped_usd <= p.value_usd * 1.01) return null
  // a dead row, or a reason that already names the pool, says it once
  if (p.verdict === 'BURN' || p.reasons.some((r) => /pool/i.test(r))) return null
  return `Pool can pay out about ${formatUsd(p.value_usd)} of this ${formatUsd(p.value_uncapped_usd)} bag`
}

const HEALTH_TEXT = { exit_ok: 'Exit possible', thin_exit: 'Thin exit', likely_rug: 'Likely rug' } as const

/** "Market: ..." line; text, not colour, carries the meaning. null when health is unknown or missing. */
export function marketLine(p: Position): string | null {
  const label = p.health && p.health !== 'unknown' ? HEALTH_TEXT[p.health] : null
  if (!label) return null
  return p.exit_impact_pct != null
    ? `Market: ${label} · selling costs ~${p.exit_impact_pct.toFixed(1)}%`
    : `Market: ${label}`
}

/**
 * The one line saying what a demo (or fallback) report is. Never invents a date: no valid captured_at,
 * no date shown. offline = the copy bundled in the app, not a backend response.
 */
export function demoBanner(data: PositionsResponse, offline: boolean): string {
  const at = data.captured_at ? new Date(data.captured_at) : null
  if (data.snapshot) {
    const when =
      at && !isNaN(at.getTime())
        ? `captured ${at.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
        : 'saved copy, capture time unknown'
    return `Real ${data.network} wallet · ${when} · read-only${offline ? ' · offline copy' : ''}`
  }
  if (!offline && !data.sample_data) return `Real ${data.network} wallet · live · read-only`
  return 'Example only: made-up rows, not a real wallet · read-only'
}

/**
 * Text for the share sheet, from the rows on screen. own=false (an X-rayed address) is not "My".
 * Only a shortened wallet address ever leaves the app.
 */
export function shareText(data: PositionsResponse, rows: Position[], own: boolean): string {
  const loss = deadBagLoss(rows)
  const { held, unknown } = costCoverage(rows)
  const ledger = airdropLedger(rows)
  return [
    `${own ? 'My Solana bag autopsy' : 'Solana bag autopsy'} (${ellipsify(data.wallet, 4)})`,
    `Estimated unrealised loss (bags with known cost): ${loss == null ? 'unknown' : formatUsd(loss)}`,
    ...(ledger ? [airdropLedgerText(ledger)] : []),
    `Bags: ${held}${unknown ? `, ${unknown} of ${held} with unknown cost` : ''}`,
    `Rent reclaimable: ${data.summary.rent_reclaimable_sol.toFixed(4)} SOL`,
    'Estimate from CoinGecko data, not tax or financial advice.',
    SITE_URL,
  ].join('\n')
}
