import { describe, expect, test } from '@jest/globals'
import { Keypair, PublicKey } from '@solana/web3.js'
import { NATIVE_MINT, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import {
  MAX_BURN_SELECTION,
  MAX_TX_BYTES,
  PAIRS_PER_TX,
  batchTransactions,
  chunk,
  burnAndCloseInstructions,
  txSize,
  CloseTarget,
} from '@/lib/burn'

// buildBurnCloseTransactions had no app caller; the app path is batchTransactions(chunk(...))
const buildBurnCloseTransactions = (ts: CloseTarget[], o: PublicKey, bh: string, perTx = PAIRS_PER_TX) =>
  batchTransactions(chunk(ts, perTx), o, bh)

const owner = Keypair.generate().publicKey
const blockhash = Keypair.generate().publicKey.toBase58()
const BURN_CHECKED = 15
const CLOSE = 9
const U64_MAX = 2n ** 64n - 1n

const target = (i: number, over: Partial<CloseTarget> = {}): CloseTarget => ({
  tokenAccount: Keypair.generate().publicKey,
  mint: Keypair.generate().publicKey,
  programId: i % 2 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID,
  rawAmount: BigInt(i + 1) * 1000n,
  decimals: 6,
  lamports: 2039280,
  ...over,
})
const targets = (n: number, over: Partial<CloseTarget> = {}) => Array.from({ length: n }, (_, i) => target(i, over))

describe('batching', () => {
  test.each([
    [0, []],
    [1, [2]],
    [8, [16]],
    [9, [16, 2]],
    [25, [16, 16, 16, 2]],
  ])('%i rows -> instruction counts %j', (n, counts) => {
    const txs = buildBurnCloseTransactions(targets(n), owner, blockhash)
    expect(txs.map((t) => t.instructions.length)).toEqual(counts)
    expect(txs).toHaveLength(Math.ceil(n / PAIRS_PER_TX))
    for (const tx of txs) {
      expect(tx.feePayer!.equals(owner)).toBe(true)
      expect(tx.recentBlockhash).toBe(blockhash)
      expect(txSize(tx)).toBeLessThanOrEqual(MAX_TX_BYTES)
    }
  })

  test('every row lands in exactly one tx, in order, and a pair never splits', () => {
    const ts = targets(25)
    const txs = buildBurnCloseTransactions(ts, owner, blockhash)
    const closed = txs.flatMap((tx) =>
      tx.instructions.filter((ix) => ix.data[0] === CLOSE).map((ix) => ix.keys[0].pubkey),
    )
    expect(closed.map((k) => k.toBase58())).toEqual(ts.map((t) => t.tokenAccount.toBase58()))
    for (const tx of txs) {
      // each burn is immediately followed by the close of the same account
      tx.instructions.forEach((ix, i) => {
        if (ix.data[0] === BURN_CHECKED) {
          expect(tx.instructions[i + 1].data[0]).toBe(CLOSE)
          expect(tx.instructions[i + 1].keys[0].pubkey.equals(ix.keys[0].pubkey)).toBe(true)
        }
      })
    }
  })

  test('custom perTx', () => {
    expect(buildBurnCloseTransactions(targets(5), owner, blockhash, 2).map((t) => t.instructions.length)).toEqual([
      4, 4, 2,
    ])
    expect(() => buildBurnCloseTransactions(targets(1), owner, blockhash, 0)).toThrow()
  })
})

test('mixed Token / Token-2022 rows keep their own program per instruction', () => {
  const ts = targets(8)
  const tx = buildBurnCloseTransactions(ts, owner, blockhash)[0]
  ts.forEach((t, i) => {
    expect(tx.instructions[2 * i].programId.equals(t.programId)).toBe(true)
    expect(tx.instructions[2 * i + 1].programId.equals(t.programId)).toBe(true)
  })
})

test('burnChecked encodes the exact chain amount and decimals', () => {
  const [burn] = burnAndCloseInstructions(target(0, { rawAmount: U64_MAX, decimals: 9 }), owner)
  expect(burn.data[0]).toBe(BURN_CHECKED)
  expect(burn.data.readBigUInt64LE(1)).toBe(U64_MAX)
  expect(burn.data[9]).toBe(9)
  // account, mint, owner (signer)
  expect(burn.keys.map((k) => k.isSigner)).toEqual([false, false, true])
  expect(burn.keys[2].pubkey.equals(owner)).toBe(true)
})

test('zero-balance rows are close-only, rent goes to the owner', () => {
  const ts = targets(8, { rawAmount: 0n })
  const tx = buildBurnCloseTransactions(ts, owner, blockhash)[0]
  expect(tx.instructions).toHaveLength(8)
  for (const ix of tx.instructions) {
    expect(ix.data[0]).toBe(CLOSE)
    expect(ix.keys[1].pubkey.equals(owner)).toBe(true) // destination
    expect(ix.keys[2].pubkey.equals(owner)).toBe(true) // authority
  }
})

test('the only signer in a burn tx is the owner', () => {
  const tx = buildBurnCloseTransactions(targets(8), owner, blockhash)[0]
  const msg = tx.compileMessage()
  expect(msg.header.numRequiredSignatures).toBe(1)
  expect(msg.accountKeys[0].equals(owner)).toBe(true)
})

test('worst case: 8 rows, all distinct mints, max amounts, both programs, fits 1232 bytes', () => {
  const ts = targets(PAIRS_PER_TX, { rawAmount: U64_MAX, decimals: 255 }).map((t, i) => ({
    ...t,
    programId: i % 2 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID,
  }))
  const [tx] = buildBurnCloseTransactions(ts, owner, blockhash)
  expect(tx.instructions).toHaveLength(16)
  const size = txSize(tx)
  expect(size).toBeLessThanOrEqual(MAX_TX_BYTES)
  // and the size helper agrees with the real wire format of a single-signer tx
  expect(size).toBe(tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length)
})

test('two token accounts for the same mint both close in one tx', () => {
  const mint = Keypair.generate().publicKey
  const ts = [target(0, { mint }), target(1, { mint, programId: TOKEN_PROGRAM_ID })]
  const [tx] = buildBurnCloseTransactions(ts, owner, blockhash)
  const closes = tx.instructions.filter((ix) => ix.data[0] === CLOSE).map((ix) => ix.keys[0].pubkey.toBase58())
  expect(new Set(closes).size).toBe(2)
  expect(txSize(tx)).toBeLessThanOrEqual(MAX_TX_BYTES)
})

// BUG (lib/burn.ts burnAndCloseInstructions): the SPL Token program rejects Burn on a native (wSOL) account
// with NativeNotSupported, so a wSOL row with a balance makes the whole batch fail. Native accounts can be
// closed with a balance (the wrapped SOL goes to the destination), so wSOL should be close-only.
test.failing('wSOL with a balance is close-only (no burn on the native mint)', () => {
  const ixs = burnAndCloseInstructions(
    target(0, { mint: NATIVE_MINT, programId: TOKEN_PROGRAM_ID, rawAmount: 5n }),
    owner,
  )
  expect(ixs.map((ix) => ix.data[0])).toEqual([CLOSE])
})

test('empty wSOL account is close-only', () => {
  const ixs = burnAndCloseInstructions(
    target(0, { mint: NATIVE_MINT, programId: TOKEN_PROGRAM_ID, rawAmount: 0n }),
    owner,
  )
  expect(ixs.map((ix) => ix.data[0])).toEqual([CLOSE])
})

// Latent (lib/burn.ts buildBurnCloseTransactions / lib/chain.ts loadCloseTargets): neither de-duplicates token
// accounts. The same account twice puts a second burn/close on an already closed account, which fails the
// whole tx. Not reachable from positions.tsx today because selection is a Set of token_account strings.
test.failing('the same token account passed twice is closed once', () => {
  const t = target(0)
  const [tx] = buildBurnCloseTransactions([t, { ...t }], owner, blockhash)
  expect(tx.instructions.filter((ix) => ix.data[0] === CLOSE)).toHaveLength(1)
})

test('worst case selection: 32 Token-2022 accounts with balances, every tx fits 1232 bytes', () => {
  const ts = targets(MAX_BURN_SELECTION, { rawAmount: U64_MAX, decimals: 255, programId: TOKEN_2022_PROGRAM_ID })
  const txs = buildBurnCloseTransactions(ts, owner, blockhash)
  expect(txs).toHaveLength(MAX_BURN_SELECTION / PAIRS_PER_TX)
  for (const tx of txs) {
    expect(tx.instructions).toHaveLength(2 * PAIRS_PER_TX)
    const wire = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length
    expect(wire).toBe(txSize(tx))
    expect(wire).toBeLessThanOrEqual(MAX_TX_BYTES)
  }
})

test('a transaction over 1232 bytes throws before anything is signed', () => {
  const ts = targets(20, { rawAmount: U64_MAX, programId: TOKEN_2022_PROGRAM_ID })
  expect(() => batchTransactions([ts], owner, blockhash)).toThrow(
    'Burn transaction too large, nothing sent; select fewer accounts',
  )
})
