import { expect, test } from '@jest/globals'
import { Keypair, PublicKey } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenInstruction,
  decodeBurnCheckedInstruction,
  decodeCloseAccountInstruction,
} from '@solana/spl-token'
import {
  MAX_TX_BYTES,
  PAIRS_PER_TX,
  burnAndCloseInstructions,
  chunk,
  programIdFor,
  txSize,
  CloseTarget,
  batchTransactions,
} from '@/lib/burn'

// buildBurnCloseTransactions had no app caller; the app path is batchTransactions(chunk(...))
const buildBurnCloseTransactions = (ts: CloseTarget[], o: PublicKey, bh: string, perTx = PAIRS_PER_TX) =>
  batchTransactions(chunk(ts, perTx), o, bh)

const owner = Keypair.generate().publicKey
const blockhash = Keypair.generate().publicKey.toBase58()
const target = (programId: PublicKey, rawAmount: bigint): CloseTarget => ({
  tokenAccount: Keypair.generate().publicKey,
  mint: Keypair.generate().publicKey,
  programId,
  rawAmount,
  decimals: 6,
  lamports: 2039280,
})

test('program id per row', () => {
  expect(programIdFor('spl-token').equals(TOKEN_PROGRAM_ID)).toBe(true)
  expect(programIdFor('token-2022').equals(TOKEN_2022_PROGRAM_ID)).toBe(true)
})

test('burnChecked + closeAccount, burn skipped at zero balance, right program', () => {
  const full = burnAndCloseInstructions(target(TOKEN_2022_PROGRAM_ID, 5n), owner)
  expect(full).toHaveLength(2)
  expect(full.every((ix) => ix.programId.equals(TOKEN_2022_PROGRAM_ID))).toBe(true)
  expect(full[0].data[0]).toBe(15) // BurnChecked
  expect(full[1].data[0]).toBe(9) // CloseAccount
  // rent goes back to the owner
  expect(full[1].keys[1].pubkey.equals(owner)).toBe(true)

  const empty = burnAndCloseInstructions(target(TOKEN_PROGRAM_ID, 0n), owner)
  expect(empty).toHaveLength(1)
  expect(empty[0].data[0]).toBe(9)
  expect(empty[0].programId.equals(TOKEN_PROGRAM_ID)).toBe(true)
})

test('chunk', () => {
  expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  expect(chunk([], 8)).toEqual([])
  expect(() => chunk([1], 0)).toThrow()
})

test('batches 8 pairs per tx and every tx fits the 1232-byte limit, mixed programs', () => {
  const targets = Array.from({ length: 19 }, (_, i) =>
    target(i % 2 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID, BigInt(i) * 1_000_000_000n),
  )
  const txs = buildBurnCloseTransactions(targets, owner, blockhash)
  expect(txs.map((t) => t.instructions.length)).toEqual([16 - 1, 16, 6]) // first batch has one zero-balance row
  expect(PAIRS_PER_TX).toBe(8)
  for (const tx of txs) {
    expect(tx.feePayer!.equals(owner)).toBe(true)
    expect(txSize(tx)).toBeLessThanOrEqual(MAX_TX_BYTES)
  }
})

test('invariant: random batches only burnChecked/closeAccount, owner is authority, rent destination and fee payer', () => {
  for (let round = 0; round < 20; round++) {
    const targets = Array.from({ length: 1 + Math.floor(Math.random() * 32) }, () => ({
      ...target(
        Math.random() < 0.5 ? TOKEN_PROGRAM_ID : TOKEN_2022_PROGRAM_ID,
        Math.random() < 0.3 ? 0n : BigInt(Math.floor(Math.random() * 1e12)),
      ),
      native: Math.random() < 0.1,
    }))
    const txs = batchTransactions(chunk(targets, PAIRS_PER_TX), owner, blockhash)
    let closes = 0
    for (const tx of txs) {
      expect(tx.feePayer!.equals(owner)).toBe(true)
      for (const ix of tx.instructions) {
        expect([TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((p) => p.equals(ix.programId))).toBe(true)
        // decode* throws for any other instruction or program
        if (ix.data[0] === TokenInstruction.BurnChecked) {
          const d = decodeBurnCheckedInstruction(ix, ix.programId)
          expect(d.keys.owner.pubkey.equals(owner)).toBe(true)
        } else {
          const d = decodeCloseAccountInstruction(ix, ix.programId)
          expect(d.keys.destination.pubkey.equals(owner)).toBe(true)
          expect(d.keys.authority.pubkey.equals(owner)).toBe(true)
          closes++
        }
      }
    }
    expect(closes).toBe(targets.length)
  }
})
