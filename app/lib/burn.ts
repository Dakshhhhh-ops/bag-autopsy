import { PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createBurnCheckedInstruction,
  createCloseAccountInstruction,
} from '@solana/spl-token'
import { isMajorMint } from './majors'
import { TokenProgramName } from './types'

export const PAIRS_PER_TX = 8
export const MAX_TX_BYTES = 1232
// shortcut: one burn selection is capped at 32 accounts (4 transactions to sign), raise it once wallets batch-sign more reliably
export const MAX_BURN_SELECTION = 32

/** A token account to empty and close, with amounts read from chain (not from the backend). */
export type CloseTarget = {
  tokenAccount: PublicKey
  mint: PublicKey
  programId: PublicKey
  rawAmount: bigint
  decimals: number
  /** Lamports held by the account as read from chain (rent, plus the SOL itself for wrapped SOL): returned on close. */
  lamports: number
  /** Wrapped SOL account: burnChecked rejects it, closeAccount alone returns the SOL + rent to the owner. */
  native?: boolean
}

export function programIdFor(name: TokenProgramName): PublicKey {
  return name === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID
}

/**
 * Why this target must not be burned, or null. allowBurn=false (no market data) means close-only:
 * only empty accounts, plus wrapped SOL, whose close returns the SOL rather than destroying it.
 */
export function burnBlocker(t: CloseTarget, allowBurn: boolean): string | null {
  if (t.native || t.rawAmount === 0n) return null
  if (isMajorMint(t.mint.toBase58())) return 'major token with a balance, never burned'
  if (!allowBurn) return 'no market data, only empty accounts can be closed'
  return null
}

/** burnChecked (skipped when the balance is 0 or the account is wrapped SOL) + closeAccount, rent back to the owner. */
export function burnAndCloseInstructions(t: CloseTarget, owner: PublicKey): TransactionInstruction[] {
  const ixs: TransactionInstruction[] = []
  if (t.rawAmount > 0n && !t.native) {
    ixs.push(createBurnCheckedInstruction(t.tokenAccount, t.mint, owner, t.rawAmount, t.decimals, [], t.programId))
  }
  ixs.push(createCloseAccountInstruction(t.tokenAccount, owner, owner, [], t.programId))
  return ixs
}

export const BASE_FEE_LAMPORTS = 5000

/** SOL that came back: lamports of the targets that closed, minus the base fee of each transaction. 0 when none closed. */
export function recoveredLamports(targets: CloseTarget[], closed: Set<string>, txCount: number): number {
  const back = targets.filter((t) => closed.has(t.tokenAccount.toBase58())).reduce((sum, t) => sum + t.lamports, 0)
  return back ? back - BASE_FEE_LAMPORTS * txCount : 0
}

export function chunk<T>(items: T[], size: number): T[][] {
  if (size < 1) throw new Error('chunk size must be >= 1')
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** One legacy transaction per group of instruction-lists; groups never split across transactions. */
export function packTransactions(
  groups: TransactionInstruction[][],
  payer: PublicKey,
  recentBlockhash: string,
): Transaction[] {
  return groups.map((group) => {
    const tx = new Transaction({ feePayer: payer, recentBlockhash })
    tx.add(...group)
    return tx
  })
}

/** Index into batch of the target that owns instruction ixIndex of its transaction. */
export function targetAtInstruction(batch: CloseTarget[], owner: PublicKey, ixIndex: number): number {
  let seen = 0
  for (let i = 0; i < batch.length; i++) {
    seen += burnAndCloseInstructions(batch[i], owner).length
    if (ixIndex < seen) return i
  }
  return -1
}

/** One transaction per batch. planBurn and the send path both build through here, so nothing oversized is signed. */
export function batchTransactions(batches: CloseTarget[][], owner: PublicKey, recentBlockhash: string): Transaction[] {
  const txs = packTransactions(
    batches.map((b) => b.flatMap((t) => burnAndCloseInstructions(t, owner))),
    owner,
    recentBlockhash,
  )
  if (txs.some((tx) => txSize(tx) > MAX_TX_BYTES))
    throw new Error('Burn transaction too large, nothing sent; select fewer accounts')
  return txs
}

/** Wire size of a transaction signed only by its fee payer. */
export function txSize(tx: Transaction): number {
  return tx.serializeMessage().length + 1 + 64 * tx.signatures.length
}
