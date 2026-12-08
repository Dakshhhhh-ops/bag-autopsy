import { PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createBurnCheckedInstruction,
  createCloseAccountInstruction,
} from '@solana/spl-token'
import { TokenProgramName } from './types'

export const PAIRS_PER_TX = 8
export const MAX_TX_BYTES = 1232

/** A token account to empty and close, with amounts read from chain (not from the backend). */
export type CloseTarget = {
  tokenAccount: PublicKey
  mint: PublicKey
  programId: PublicKey
  rawAmount: bigint
  decimals: number
}

export function programIdFor(name: TokenProgramName): PublicKey {
  return name === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID
}

/** burnChecked (skipped when the balance is already 0) + closeAccount, rent back to the owner. */
export function burnAndCloseInstructions(t: CloseTarget, owner: PublicKey): TransactionInstruction[] {
  const ixs: TransactionInstruction[] = []
  if (t.rawAmount > 0n) {
    ixs.push(createBurnCheckedInstruction(t.tokenAccount, t.mint, owner, t.rawAmount, t.decimals, [], t.programId))
  }
  ixs.push(createCloseAccountInstruction(t.tokenAccount, owner, owner, [], t.programId))
  return ixs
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

export function buildBurnCloseTransactions(
  targets: CloseTarget[],
  owner: PublicKey,
  recentBlockhash: string,
  perTx = PAIRS_PER_TX,
): Transaction[] {
  const groups = chunk(targets, perTx).map((batch) => batch.flatMap((t) => burnAndCloseInstructions(t, owner)))
  return packTransactions(groups, owner, recentBlockhash)
}

/** Wire size of a transaction signed only by its fee payer. */
export function txSize(tx: Transaction): number {
  return tx.serializeMessage().length + 1 + 64 * tx.signatures.length
}
