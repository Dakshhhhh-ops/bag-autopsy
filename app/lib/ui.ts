import { NATIVE_MINT } from './majors'
import {
  accountsText,
  basisTag,
  formatUsd,
  isBurnable,
  marketLine,
  needsValueConfirm,
  reserveLine,
  stuckNextStep,
} from './summary'
import { Position } from './types'

// rent-exempt minimum of a plain 165-byte token account
const RENT_ESTIMATE_LAMPORTS = 2_039_280
const isNative = (p: Position) => !!p.is_native || p.mint === NATIVE_MINT

/** Dead rows the hero button may pick: BURN, burnable, no value confirm needed, not yet selected. */
export function deadBagsToSelect(rows: Position[], selected: Set<string>): Position[] {
  return rows.filter(
    (p) => p.verdict === 'BURN' && isBurnable(p) && !needsValueConfirm(p) && !selected.has(p.token_account),
  )
}

/**
 * Rent lamports the closes return, for the burn button title. A wrapped SOL account's lamports include its
 * balance, so it gets the estimate. closeOnly: accounts with a balance are skipped and return nothing.
 */
export function rentLamports(rows: Position[], closeOnly = false): number {
  return rows
    .filter((p) => !closeOnly || p.raw_amount === '0' || isNative(p))
    .reduce((s, p) => s + (p.rent_lamports != null && !isNative(p) ? p.rent_lamports : RENT_ESTIMATE_LAMPORTS), 0)
}

/** Rent the dead section offers: closable BURN rows, counted as the burn button counts them (the hero's figure). */
export function deadRentLamports(rows: Position[], closeOnly = false): number {
  return rentLamports(
    rows.filter((p) => p.verdict === 'BURN' && !p.close_blocked_reason),
    closeOnly,
  )
}

/** "Paid ..." line under a row's value. */
export function paidLine(p: Position): string {
  if (p.cost_basis_usd == null) return 'Paid: unknown'
  if (p.basis_source === 'no_buy_on_record') return `Paid: ${basisTag(p)}` // $0 on record is not a real price
  const tag = p.basis_source === 'coingecko_wallet_pnl' ? 'est.' : basisTag(p)
  const part = p.basis_note === 'partly_received' ? ' · cost covers the bought part only' : ''
  return `Paid ~${formatUsd(p.cost_basis_usd)} · ${tag}${part}`
}

/** Reasons worth a line: P&L is already on the value line. */
export function rowReasons(p: Position): string[] {
  return p.reasons.filter((r) => !r.startsWith('At a loss of') && !r.startsWith('In profit by'))
}

/** The separate frozen line, unless a reason already says so. */
export function showFrozenLine(p: Position): boolean {
  return p.frozen && !p.reasons.some((r) => /frozen/i.test(r))
}

/** The Market line, or null when a reason already names the same health (and the exit cost, if known). */
export function marketDetail(p: Position): string | null {
  const line = marketLine(p)
  if (!line) return null
  const label = line.slice('Market: '.length).split(' · ')[0].toLowerCase()
  // an exit_ok row's "Exit ~x% impact" reason already says the exit works
  const said = p.reasons.some((r) => r.toLowerCase().includes(label) || (p.health === 'exit_ok' && r.startsWith('Exit ~')))
  const costSaid = p.exit_impact_pct == null || p.reasons.some((r) => r.includes('%'))
  return said && costSaid ? null : line
}

/**
 * A row's one always-shown detail line, and the rest behind "More". Frozen or blocked rows lead with why
 * they cannot be closed; SELL leads with the next step; BURN and REVIEW with the first reason.
 */
export function rowLines(p: Position): { detail: string | null; more: string[] } {
  // a stuck row says what selling would cost instead of the generic "check again" step
  const step = stuckNextStep(p) ?? p.next_step
  const next = step ? `Next: ${step[0].toUpperCase()}${step.slice(1)}` : null
  const frozen = showFrozenLine(p) ? 'Frozen by issuer: cannot be burned or closed.' : null
  const blocked = p.close_blocked_reason ? `Cannot close yet: ${p.close_blocked_reason}.` : null
  const reasons = rowReasons(p)
  const all = [paidLine(p), reserveLine(p), ...reasons, marketDetail(p), next, frozen, blocked].filter(
    (l): l is string => !!l,
  )
  const detail = frozen ?? blocked ?? (p.verdict === 'SELL' ? (next ?? reasons[0]) : (reasons[0] ?? next)) ?? null
  return { detail, more: all.filter((l) => l !== detail) }
}

/** Under the burn result: says "Receipt saved." only when a confirmed transaction was actually saved as one. */
export function burnResultLine(closed: number, txs: { error: string | null }[]): string {
  const saved = txs.some((t) => !t.error)
  return `${accountsText(closed)} closed. ${saved ? 'Receipt saved.' : 'No confirmed signature found, so no receipt was saved.'}`
}

export const LOADING_LINES = [
  'Reading your token accounts…',
  'Pricing every bag…',
  'Looking up what you paid…',
  'Almost there…',
  'Waking the server, the first load can take up to a minute…',
]
