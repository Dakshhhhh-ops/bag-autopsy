import {
  ComputeBudgetProgram,
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SimulatedTransactionResponse,
  SystemInstruction,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import { USDC_MINT, isMajorMint } from './majors'
import { SKR_MINT } from './seeker'
import { Network } from './types'

// Verified live 2026-12-09: keyless lite-api, GET quote + POST swap returning a base64 versioned tx.
// api.jup.ag is the fallback when lite-api is unreachable, missing (404) or rate-limiting (429).
export const JUP_HOSTS = ['https://lite-api.jup.ag/swap/v1', 'https://api.jup.ag/swap/v1']
export const JUP_TIMEOUT_MS = 10_000

/** fetch against each Jupiter host in turn, 10s each; the last host's answer (or error) is final. */
async function jupFetch(path: string, init?: RequestInit): Promise<Response> {
  let lastError: unknown
  for (const [i, host] of JUP_HOSTS.entries()) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), JUP_TIMEOUT_MS)
    try {
      const res = await fetch(`${host}${path}`, { ...init, signal: ctrl.signal })
      if ((res.status === 404 || res.status === 429) && i < JUP_HOSTS.length - 1) continue
      return res
    } catch (e) {
      lastError = e
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError
}
export { USDC_MINT }
// priceImpactPct is a fraction: checked live 2026-12-10, 1000 SOL->SKR got 13.0% fewer SKR per SOL than 1 SOL and
// reported 0.129; 10000 SOL got 79% fewer and reported 0.791.
export const MAX_PRICE_IMPACT = 0.05 // 5%

export type JupQuote = {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  priceImpactPct: string
  [k: string]: unknown
}

/** Refuses quotes that would lose more than 5% to price impact (or don't say how much). */
/** Majors (stablecoins, LSTs, SKR...) are never sold, whatever verdict the backend sent. */
export function assertSellable(mint: string): void {
  if (isMajorMint(mint)) throw new Error('This is a protected major token, Bag Autopsy never sells it')
}

export function assertPriceImpact(quote: JupQuote): void {
  const raw = quote.priceImpactPct
  // Number('') is 0, so a blank field would read as no impact
  const impact = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN
  if (!Number.isFinite(impact)) throw new Error('Jupiter did not report a price impact, not selling')
  if (impact > MAX_PRICE_IMPACT)
    throw new Error(`Price impact ${(impact * 100).toFixed(1)}% is over 5%, not selling. The pool is too thin.`)
}

/** The swap Jupiter built must be paid for by this wallet, and only on mainnet. */
export function assertSwapTx(tx: VersionedTransaction, owner: PublicKey, network: Network): void {
  if (network !== 'mainnet') throw new Error('Selling is mainnet only')
  if (!tx.message.staticAccountKeys[0]?.equals(owner)) throw new Error('Swap transaction fee payer is not your wallet')
}

export async function quoteSwap(
  inputMint: string,
  outputMint: string,
  rawAmount: bigint,
  slippageBps = 100,
): Promise<JupQuote> {
  const res = await jupFetch(
    `/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${rawAmount}&slippageBps=${slippageBps}`,
  )
  const body = await res.json()
  if (!res.ok || body.error) throw new Error(`No Jupiter route: ${body.error ?? res.status}`)
  if (body.inputMint !== inputMint || body.outputMint !== outputMint || body.inAmount !== rawAmount.toString())
    throw new Error('Jupiter quote does not match the requested sell')
  return body
}

export async function swapTransaction(
  quote: JupQuote,
  userPublicKey: string,
): Promise<{ tx: VersionedTransaction; lastValidBlockHeight: number }> {
  const res = await jupFetch('/swap', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey,
      dynamicComputeUnitLimit: true,
      wrapAndUnwrapSol: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { priorityLevel: 'high', maxLamports: 200000 } },
    }),
  })
  const body = await res.json()
  if (!res.ok || !body.swapTransaction) throw new Error(`Jupiter swap failed: ${body.error ?? res.status}`)
  if (typeof body.lastValidBlockHeight !== 'number') throw new Error('Jupiter swap failed: no lastValidBlockHeight')
  return {
    tx: VersionedTransaction.deserialize(base64ToBytes(body.swapTransaction)),
    lastValidBlockHeight: body.lastValidBlockHeight,
  }
}

/** Extra guard on top of assertSwapTx: the swap must simulate cleanly before the wallet sees it. Returns the post-state of `addresses`. */
export async function assertSwapSimulates(
  connection: Connection,
  tx: VersionedTransaction,
  addresses: string[] = [],
): Promise<SimulatedTransactionResponse['accounts']> {
  const { value } = await connection.simulateTransaction(tx, {
    sigVerify: false,
    replaceRecentBlockhash: true,
    ...(addresses.length ? { accounts: { encoding: 'base64', addresses } } : {}),
  })
  if (value.err) throw new Error(`Swap simulation failed, nothing sent: ${JSON.stringify(value.err)}`)
  return value.accounts
}

export const JUPITER_PROGRAM_ID = new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4')
const SWAP_PROGRAMS = [
  ComputeBudgetProgram.programId,
  SystemProgram.programId,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  JUPITER_PROGRAM_ID,
]
const TOKEN_OPS_ALLOWED = new Set<number>([
  TokenInstruction.InitializeAccount3,
  TokenInstruction.SyncNative,
  TokenInstruction.CloseAccount,
  TokenInstruction.Transfer,
  TokenInstruction.TransferChecked,
])
export const MAX_SWAP_SYSTEM_LAMPORTS = 0.01 * LAMPORTS_PER_SOL
export const MAX_SWAP_SOL_DROP = 0.02 * LAMPORTS_PER_SOL
export const MAX_SLIPPAGE_BPS = 100

/** u64 little-endian at `offset`; a token account's amount sits at 64 in both token programs. */
export function readU64(bytes: ArrayLike<number>, offset = 64): bigint {
  let v = 0n
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(bytes[offset + i] ?? 0)
  return v
}

/**
 * Jupiter's transaction may only touch known programs, may not hand out token authority or move tokens from
 * accounts that are not part of this sell, and when simulated may not take more input tokens than quoted or
 * more than 0.02 SOL. Runs after assertSwapTx, before the wallet sees the transaction.
 */
export async function assertSwapSafe(
  connection: Connection,
  tx: VersionedTransaction,
  owner: PublicKey,
  quote: JupQuote,
): Promise<void> {
  const msg = tx.message
  const tables = await Promise.all(
    msg.addressTableLookups.map(async (l) => {
      const t = (await connection.getAddressLookupTable(l.accountKey)).value
      if (!t) throw new Error('Swap uses an address table that could not be loaded, not selling')
      return t
    }),
  )
  const { instructions } = TransactionMessage.decompile(msg, { addressLookupTableAccounts: tables })
  const [inAccts, outAccts] = await Promise.all(
    [quote.inputMint, quote.outputMint].map((m) =>
      connection.getTokenAccountsByOwner(owner, { mint: new PublicKey(m) }),
    ),
  )
  const ownAccounts = new Set([...inAccts.value, ...outAccts.value].map((a) => a.pubkey.toBase58()))
  const sellMints = new Set([quote.inputMint, quote.outputMint])

  for (const ix of instructions) {
    const { programId } = ix
    if (!SWAP_PROGRAMS.some((p) => p.equals(programId)))
      throw new Error(`Swap calls an unknown program (${programId.toBase58()}), not selling`)
    const ixKeys = ix.keys.map((k) => k.pubkey)
    if (programId.equals(TOKEN_PROGRAM_ID) || programId.equals(TOKEN_2022_PROGRAM_ID)) {
      const op = ix.data[0]
      if (!TOKEN_OPS_ALLOWED.has(op))
        throw new Error(`Swap contains a token instruction it should not (${op}), not selling`)
      if (op === TokenInstruction.Transfer || op === TokenInstruction.TransferChecked) {
        if (!ownAccounts.has(ixKeys[0]?.toBase58()))
          throw new Error('Swap moves tokens from an account that is not part of this sell, not selling')
        if (op === TokenInstruction.TransferChecked && !sellMints.has(ixKeys[1]?.toBase58()))
          throw new Error('Swap moves a token other than the one being sold, not selling')
      }
      if (op === TokenInstruction.CloseAccount && !ixKeys[1]?.equals(owner))
        throw new Error('Swap closes an account and sends its SOL elsewhere, not selling')
    }
    if (programId.equals(SystemProgram.programId)) {
      let from: PublicKey
      let lamports: number | bigint
      try {
        const type = SystemInstruction.decodeInstructionType(ix)
        if (type === 'Create') ({ fromPubkey: from, lamports } = SystemInstruction.decodeCreateAccount(ix))
        else if (type === 'Transfer') ({ fromPubkey: from, lamports } = SystemInstruction.decodeTransfer(ix))
        else if (type === 'CreateWithSeed')
          ({ fromPubkey: from, lamports } = SystemInstruction.decodeCreateWithSeed(ix))
        else throw new Error(type)
      } catch {
        throw new Error('Swap contains a system instruction it should not, not selling')
      }
      if (!from.equals(owner) || BigInt(lamports) > BigInt(MAX_SWAP_SYSTEM_LAMPORTS))
        throw new Error('Swap moves SOL in a way a normal swap does not, not selling')
    }
  }

  const inList = inAccts.value
  // the output token (USDC/SKR) may already sit in the wallet: the swap may only add to it
  const outList = outAccts.value
  if (!inList.length) throw new Error('Could not find your account for the token being sold, not selling')
  // no output account yet: the swap creates the ATA, so watch where it would land under either token program
  const outAddrs = outList.length
    ? outList.map((a) => a.pubkey.toBase58())
    : [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((prog) =>
        getAssociatedTokenAddressSync(new PublicKey(quote.outputMint), owner, true, prog).toBase58(),
      )
  const [solBefore, post] = await Promise.all([
    connection.getBalance(owner),
    assertSwapSimulates(connection, tx, [owner.toBase58(), ...inList.map((a) => a.pubkey.toBase58()), ...outAddrs]),
  ])
  if (!post || post.length !== inList.length + outAddrs.length + 1)
    throw new Error('Swap simulation did not report balances, not selling')
  const sum = (list: typeof post) => list.reduce((s, a) => s + (a ? readU64(base64ToBytes(a.data[0])) : 0n), 0n)
  const inBefore = inList.reduce((s, a) => s + readU64(a.account.data), 0n)
  const inAfter = sum(post.slice(1, 1 + inList.length))
  if (inBefore - inAfter > BigInt(quote.inAmount))
    throw new Error('Swap would take more tokens than the quote says, not selling')
  const outBefore = outList.reduce((s, a) => s + readU64(a.account.data), 0n)
  const outAfter = sum(post.slice(1 + inList.length))
  if (outAfter < outBefore)
    throw new Error('Swap would take tokens out of the account it pays into, not selling')
  // the swap must actually pay you: at least the quote minus max slippage lands in your own account
  if ((outAfter - outBefore) * 10_000n < BigInt(quote.outAmount) * BigInt(10_000 - MAX_SLIPPAGE_BPS))
    throw new Error('Swap would pay you less than the quote, not selling')
  if (solBefore - (post[0]?.lamports ?? 0) > MAX_SWAP_SOL_DROP)
    throw new Error('Swap would cost more than 0.02 SOL in fees and rent, not selling')
}

/**
 * The user confirmed `shown`; a re-quote after a stale dialog may not pay out less than that minus the 1% max
 * slippage, or the swap would go through at a price the user never saw.
 */
export function assertRequoteNotWorse(shown: JupQuote, fresh: JupQuote, slippageBps = 100): void {
  if (BigInt(fresh.outAmount) * 10_000n < BigInt(shown.outAmount) * BigInt(10_000 - slippageBps))
    throw new Error('The price moved since you confirmed, not selling. Try again to see the new price.')
}

/** A quote older than this is fetched again before the swap is built. */
export const QUOTE_MAX_AGE_MS = 30_000
/** Call when the quote arrives; the returned check says whether it has gone stale since. */
export function quoteClock(quotedAt = Date.now()): (now?: number) => boolean {
  return (now = Date.now()) => now - quotedAt > QUOTE_MAX_AGE_MS
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** What a losing bag can be sold into. Both have 6 decimals (SKR checked on mainnet 2026-12-09). */
export const SELL_TARGETS = {
  USDC: { mint: USDC_MINT, decimals: 6 },
  SKR: { mint: SKR_MINT, decimals: 6 },
} as const
export type SellTarget = keyof typeof SELL_TARGETS

/** Quote output in whole tokens of `to`. */
export function outUi(quote: JupQuote, to: SellTarget): number {
  return Number(quote.outAmount) / 10 ** SELL_TARGETS[to].decimals
}

export function usdcOut(quote: JupQuote): number {
  return outUi(quote, 'USDC')
}
