import { NATIVE_MINT } from './majors'
import { basisTag, formatUsd, isBurnable, needsValueConfirm } from './summary'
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
  return `Paid ~${formatUsd(p.cost_basis_usd)} · ${tag}`
}

/** Reasons worth a line: P&L is already on the value line. */
export function rowReasons(p: Position): string[] {
  return p.reasons.filter((r) => !r.startsWith('At a loss of') && !r.startsWith('In profit by'))
}

/** The separate frozen line, unless a reason already says so. */
export function showFrozenLine(p: Position): boolean {
  return p.frozen && !p.reasons.some((r) => /frozen/i.test(r))
}

/** Under the burn result: says "Receipt saved." only when a confirmed transaction was actually saved as one. */
export function burnResultLine(closed: number, txs: { error: string | null }[]): string {
  const saved = txs.some((t) => !t.error)
  return `${closed} account${closed === 1 ? '' : 's'} closed. ${saved ? 'Receipt saved.' : 'No confirmed signature found, so no receipt was saved.'}`
}

export const LOADING_LINES = [
  'Reading your token accounts…',
  'Pricing every bag…',
  'Looking up what you paid…',
  'Almost there…',
]
