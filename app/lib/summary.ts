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

/**
 * Losers, their loss, winners and the net over rows with a finite PnL.
 * null when no row has a known PnL: "unknown" must never show as "$0.00".
 */
export function pnlBreakdown(
  positions: Position[],
): { losers: number; loss: number; winners: number; net: number } | null {
  const pnl = positions.map((p) => p.unrealized_pnl_usd).filter((v): v is number => Number.isFinite(v))
  if (!pnl.length) return null
  const losses = pnl.filter((v) => v < 0)
  return {
    losers: losses.length,
    loss: losses.reduce((s, v) => s + v, 0),
    winners: pnl.filter((v) => v > 0).length,
    net: pnl.reduce((s, v) => s + v, 0),
  }
}

/** One line for the known-cost PnL that names the losses and the net, so it agrees with the airdrop line. */
export function pnlText(b: ReturnType<typeof pnlBreakdown>): string | null {
  if (!b || (Math.abs(b.net) < 1 && b.loss > -1)) return null
  const bags = (n: number) => `${n} bag${n === 1 ? '' : 's'}`
  if (!b.winners) return `Loss on ${bags(b.losers)} with known cost: ${formatUsd(b.loss)}`
  if (!b.losers) return `Up ${formatUsd(b.net)} on ${bags(b.winners)} with known cost`
  return `${bags(b.losers)} at a loss: ${formatUsd(b.loss)} · net ${formatUsd(b.net)} with ${b.winners} in profit`
}

/**
 * The report hero leads with net P&L when any cost is known, else with rent (null = keep the rent hero).
 * label is the pnlText wording without the net, since the big number already is the net.
 */
export function pnlHero(
  b: ReturnType<typeof pnlBreakdown>,
): { big: string; label: string; a11y: string; tone: 'loss' | 'profit' | 'flat' } | null {
  if (!b) return null
  const bags = (n: number) => `${n} bag${n === 1 ? '' : 's'}`
  const label =
    b.losers && b.winners
      ? `${bags(b.losers)} at a loss: ${formatUsd(b.loss)} · ${b.winners} in profit`
      : b.losers
        ? `Loss on ${bags(b.losers)} with known cost`
        : b.winners
          ? `Up on ${bags(b.winners)} with known cost`
          : 'No gain or loss on bags with known cost'
  const big = formatUsd(b.net)
  const tone = b.net < 0 ? 'loss' : b.net > 0 ? 'profit' : 'flat'
  return { big, label, tone, a11y: `Net ${tone === 'loss' ? 'loss' : 'profit and loss'} ${big}. ${label}` }
}

/** Hero line naming how much of the loss is the cost of selling into thin pools; null when not sent or under $1. */
export function exitCostLine(s: { exit_cost_usd?: number | null }): string | null {
  return s.exit_cost_usd != null && s.exit_cost_usd > 1
    ? `Includes ~${formatUsd(s.exit_cost_usd)} lost to selling into thin pools`
    : null
}

/** Rent line under the P&L hero. */
export function rentHeroLine(s: { rent_reclaimable_sol: number; dead_count: number }): string {
  if (!(s.rent_reclaimable_sol > 0)) return 'Nothing to reclaim'
  return `Get back ~${formatSol(s.rent_reclaimable_sol)} SOL from ${s.dead_count} dead account${s.dead_count === 1 ? '' : 's'}`
}

/** Held tokens (non-zero balance, not majors) and how many of them have no known cost. */
export function costCoverage(positions: Position[]): { held: number; unknown: number } {
  const held = positions.filter((p) => p.raw_amount !== '0' && !isMajorMint(p.mint))
  return { held: held.length, unknown: held.filter((p) => p.cost_basis_usd == null).length }
}

/**
 * Rows the burn & close action may touch. Frozen accounts cannot be burned or closed, and majors are
 * only selectable when empty (wrapped SOL is fine: closing it unwraps, nothing is burned).
 * A REVIEW row worth $1 or more (spot or exit), or holding tokens of unknown value, is never burnable:
 * only the backend's BURN verdict may destroy value.
 */
export function isBurnable(p: Position): boolean {
  const heldMajor = isMajorMint(p.mint) && !isNative(p) && Number(p.raw_amount) !== 0
  const valuableReview = p.verdict === 'REVIEW' && ((p.value_usd ?? 0) >= 1 || (p.value_uncapped_usd ?? 0) >= 1)
  // Unknown value is not "worthless": an unpriced NFT may be an LP position, and an outage leaves real tokens unpriced.
  const unknownReview =
    p.verdict === 'REVIEW' && p.value_usd == null && p.value_uncapped_usd == null && Number(p.raw_amount) !== 0
  return (
    (p.verdict === 'BURN' || p.verdict === 'REVIEW') &&
    !p.frozen &&
    !p.close_blocked_reason &&
    !heldMajor &&
    !valuableReview &&
    !unknownReview
  )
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

/** SOL amount for display: 5 decimals under 0.01 SOL so small rent totals are not rounded away, else 4. */
export function formatSol(sol: number): string {
  return sol.toFixed(sol > 0 && sol < 0.01 ? 5 : 4)
}

export const accountsText = (n: number) => `${n} account${n === 1 ? '' : 's'}`

const toSol = (lamports: number) => lamports / LAMPORTS_PER_SOL
// per-account rent with just enough decimals that n x per rounds to the total shown next to it
function perSol(lamports: number, n: number, total: string): string {
  for (let d = 5; d < 9; d++) {
    const per = Number(toSol(lamports).toFixed(d))
    if (formatSol(per * n) === total) return String(per)
  }
  return String(toSol(lamports))
}

/**
 * Rent SOL the closes return: exact lamports where the row carries them, else the plain-account estimate.
 * A wrapped SOL account's lamports include the wrapped balance, which is not rent, so it gets the estimate.
 */
export function rentBackText(rows: Position[]): string {
  const known = rows.filter((p) => p.rent_lamports != null && !isNative(p)).map((p) => p.rent_lamports as number)
  const guessed = rows.length - known.length
  const about = guessed ? 'about ' : ''
  const total = formatSol(toSol(known.reduce((s, l) => s + l, 0) + guessed * RENT_ESTIMATE_LAMPORTS))
  if (!rows.length) return 'Rent back: none.'
  if (rows.length === 1) return `Rent back: 1 account, ${about}${total} SOL.`
  const parts = []
  if (known.length)
    parts.push(
      known.every((l) => l === known[0])
        ? `${accountsText(known.length)} × ${perSol(known[0], known.length, formatSol(toSol(known[0] * known.length)))} SOL`
        : `${accountsText(known.length)} at their exact rent`,
    )
  if (guessed) parts.push(`${accountsText(guessed)} × about ${toSol(RENT_ESTIMATE_LAMPORTS).toFixed(5)} SOL each`)
  return `Rent back: ${parts.join(' + ')} = ${about}${total} SOL.`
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
 * no date shown. offline = the copy bundled in the app, not a backend response (never "live").
 */
export function demoBanner(data: PositionsResponse, offline: boolean): string {
  const at = data.captured_at ? new Date(data.captured_at) : null
  if (data.snapshot) {
    const when =
      at && !isNaN(at.getTime())
        ? `captured ${at.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : 'saved copy, capture time unknown'
    return `Real ${data.network} wallet · ${when} · read-only`
  }
  if (!offline && !data.sample_data) return `Real ${data.network} wallet · live · read-only`
  return 'Example only: made-up rows, not a real wallet · read-only'
}

/**
 * Text for the share sheet, from the rows on screen. own=false (an X-rayed address) is not "My".
 * Only a shortened wallet address leaves the app here; signedShareText adds the full one after the user signs.
 */
export function shareText(data: PositionsResponse, rows: Position[], own: boolean): string {
  const pnl = pnlText(pnlBreakdown(rows))
  const { held, unknown } = costCoverage(rows)
  const ledger = airdropLedger(rows)
  return [
    `${own ? 'My Solana bag autopsy' : 'Solana bag autopsy'} (${ellipsify(data.wallet, 4)})`,
    pnl ?? 'Profit/loss: unknown (no bag with known cost)',
    ...(ledger ? [airdropLedgerText(ledger)] : []),
    `Bags: ${held}${unknown ? `, ${unknown} of ${held} with unknown cost` : ''}`,
    `Rent reclaimable: ${formatSol(data.summary.rent_reclaimable_sol)} SOL`,
    'Estimate from CoinGecko data, not tax or financial advice.',
    SITE_URL,
  ].join('\n')
}

const isLoser = (p: Position) =>
  Number.isFinite(p.cost_basis_usd) &&
  (p.cost_basis_usd as number) > 0 &&
  p.value_usd != null &&
  p.value_usd < (p.cost_basis_usd as number) &&
  p.raw_amount !== '0'

/** Held bags worth less than they cost, and how many of those the backend marks SELL. */
export function exitReality(rows: Position[]): { losers: number; sellable: number } {
  const losers = rows.filter(isLoser)
  return { losers: losers.length, sellable: losers.filter((p) => p.verdict === 'SELL').length }
}

/** A REVIEW bag at a known loss whose pool is too thin (or drained) to sell into. Unknown-cost spam is not "stuck". */
export function isStuck(p: Position): boolean {
  return p.verdict === 'REVIEW' && (p.health === 'thin_exit' || p.health === 'likely_rug') && isLoser(p)
}

const TAG_ORDER = [
  ['SELL', (p: Position) => p.verdict === 'SELL'],
  ['STUCK', isStuck],
  ['BURN', (p: Position) => p.verdict === 'BURN'],
  ['KEEP', (p: Position) => p.verdict === 'KEEP'],
  ['LOOK', (p: Position) => p.verdict === 'REVIEW' && !isStuck(p)],
] as const

/** The verdict chip a row shows: STUCK for a stuck bag (display only, the verdict itself stays REVIEW). */
export function chipVerdict(p: Position): Position['verdict'] | 'STUCK' {
  return isStuck(p) ? 'STUCK' : p.verdict
}

/** "Selling now would cost about 99% to the pool" for a stuck row; null when not stuck or the cost is unknown. */
export function stuckNextStep(p: Position): string | null {
  const pct = p.exit_impact_pct
  if (!isStuck(p) || pct == null || !Number.isFinite(pct)) return null
  const n = Math.round(pct)
  // never round a real cost to "100%" or "0%"
  const about = n >= 100 && pct < 100 ? 'over 99%' : n < 1 ? 'under 1%' : `about ${n}%`
  return `Selling now would cost ${about} to the pool`
}

/** The card's one-line red/green hero and the net/profit detail under it (null when the hero says it all). */
export function toeTagHero(b: ReturnType<typeof pnlBreakdown>): { hero: string; detail: string | null } {
  if (!pnlText(b) || !b) return { hero: 'Profit/loss: unknown', detail: null }
  const bags = (n: number) => `${n} bag${n === 1 ? '' : 's'}`
  if (!b.losers) return { hero: `Up ${formatUsd(b.net)} on ${bags(b.winners)}`, detail: null }
  return {
    hero: `${formatUsd(b.loss)} on ${bags(b.losers)}`,
    detail: b.winners ? `Net ${formatUsd(b.net)} with ${b.winners} in profit` : null,
  }
}

/** What the toe-tag card says, from the rows on screen. */
export function toeTagLines(
  data: PositionsResponse,
  rows: Position[],
): { hero: string; lines: string[]; chips: { verdict: string; n: number }[] } {
  const { losers, sellable } = exitReality(rows)
  const ledger = airdropLedger(rows)
  const dead = data.summary.dead_count
  const { hero, detail } = toeTagHero(pnlBreakdown(rows))
  const lines = [
    ...(detail ? [detail] : []),
    ...(losers ? [`${sellable} of ${losers} worth selling`] : []),
    ...(ledger ? [airdropLedgerText(ledger)] : []),
    ...(dead > 0
      ? [`${dead} dead account${dead === 1 ? '' : 's'} · ~${formatSol(data.summary.rent_reclaimable_sol)} SOL rent back`]
      : []),
  ]
  const chips = TAG_ORDER.map(([verdict, match]) => ({ verdict, n: rows.filter(match).length })).filter((c) => c.n)
  return { hero, lines, chips }
}

/** The card's screen-reader label: hero, lines, chip counts and the footer, joined with ". " and no double periods. */
export function toeTagA11y(t: ReturnType<typeof toeTagLines>, footer: string): string {
  const chips = t.chips.map((c) => `${c.verdict} ${c.n}`).join(', ')
  return [t.hero, ...t.lines, chips, footer]
    .map((s) => s.trim().replace(/[.\s]+$/, ''))
    .filter(Boolean)
    .join('. ')
}

/** The plain text the wallet signs: readable in the wallet, the same every time for the same report. */
export function autopsyMessage(data: PositionsResponse, rows: Position[]): string {
  const losers = rows.filter(isLoser)
  const loss = losers.reduce((s, p) => s + ((p.value_usd as number) - (p.cost_basis_usd as number)), 0)
  return [
    'Bag Autopsy report',
    `Wallet: ${data.wallet}`,
    `Network: ${data.network}`,
    `Report time: ${data.generated_at}`,
    `Bags at a loss: ${losers.length} (${formatUsd(loss)})`,
    `Can be sold: ${exitReality(rows).sellable}`,
    `Dead accounts: ${data.summary.dead_count}`,
    'Signing this is free. It is not a transaction and moves no funds.',
  ].join('\n')
}

/** The 64-byte ed25519 signature from what MWA signMessages returned (message + signature, or the signature). */
export function signatureFrom(signed: Uint8Array, messageLength: number): Uint8Array {
  if (signed.length === messageLength + 64) return signed.slice(messageLength)
  if (signed.length === 64) return signed
  throw new Error('Unexpected signature length')
}

/** A signature as base64 (no extra dependency; wallets and verifiers accept the raw bytes either way). */
export function signatureText(sig: Uint8Array): string {
  return btoa(String.fromCharCode(...sig))
}

export const signedByLine = (wallet: string) => `Signed by ${wallet}`

/**
 * Share text for a signed toe tag: the report text plus everything needed to verify the claim
 * (full signer address, the exact signed message, the signature). Signing already names the full address.
 */
export function signedShareText(
  data: PositionsResponse,
  rows: Position[],
  own: boolean,
  signed: { by: string; sig: string } | null,
): string {
  const text = shareText(data, rows, own)
  if (!signed) return text
  return [
    text,
    '',
    signedByLine(signed.by),
    'Signed message:',
    autopsyMessage(data, rows),
    `Signature (ed25519, base64): ${signed.sig}`,
    'Nothing was sent and no SOL was spent.',
  ].join('\n')
}

/** For display only: glue each " · " to its neighbours so a wrapped line never ends on a lone dot. */
export const keepDots = (s: string) => s.replace(/ · /g, ' · ')
