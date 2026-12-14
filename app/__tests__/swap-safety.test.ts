import { expect, jest, test } from '@jest/globals'
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import {
  AuthorityType,
  createApproveInstruction,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createSetAuthorityInstruction,
  createTransferCheckedInstruction,
  createTransferInstruction,
} from '@solana/spl-token'
import {
  JUPITER_PROGRAM_ID,
  JupQuote,
  USDC_MINT,
  assertRequoteNotWorse,
  assertSwapSafe,
  quoteClock,
  readU64,
} from '@/lib/jupiter'

const key = () => Keypair.generate().publicKey
const owner = key()
const MINT = new PublicKey('B2GeAG8oxuoPVEHb6ZJ77p3zPMgZP2s92Nf8mqqzP9SN')
const inAcct = key()
const outAcct = key()
const quote = {
  inputMint: MINT.toBase58(),
  outputMint: USDC_MINT,
  inAmount: '1000',
  outAmount: '5',
  priceImpactPct: '0.01',
} as JupQuote

const tokenData = (amount: bigint) => {
  const b = Buffer.alloc(165)
  b.writeBigUInt64LE(amount, 64)
  return b
}

// the output account sits in a lookup table, so the guard must resolve it
const table = new AddressLookupTableAccount({
  key: key(),
  state: { deactivationSlot: 2n ** 64n - 1n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: [outAcct] },
})

function conn({ inAfter = 0n, solDrop = 10_000, outBefore = 0n as bigint, outAfter = (outBefore + 5n) as bigint, noOut = false } = {}) {
  const tokenAcct = (amount: bigint) => ({ lamports: 2039280, data: [tokenData(amount).toString('base64'), 'base64'] })
  const simulateTransaction = jest.fn(async (_tx: VersionedTransaction, _cfg: unknown) => ({
    value: {
      err: null,
      accounts: [
        { lamports: LAMPORTS_PER_SOL - solDrop, data: ['', 'base64'] },
        tokenAcct(inAfter),
        tokenAcct(outAfter),
        ...(noOut ? [null] : []), // the ATA under the program the swap does not use stays empty
      ],
    },
  }))
  const c = {
    getAddressLookupTable: async () => ({ value: table }),
    getTokenAccountsByOwner: async (_o: PublicKey, f: { mint: PublicKey }) => ({
      value: noOut && !f.mint.equals(MINT) ? [] : [
        {
          pubkey: f.mint.equals(MINT) ? inAcct : outAcct,
          account: { data: tokenData(f.mint.equals(MINT) ? 1000n : outBefore) },
        },
      ],
    }),
    getBalance: async () => LAMPORTS_PER_SOL,
    simulateTransaction,
  }
  return { c: c as unknown as Connection, simulateTransaction }
}

const jupiterIx = new TransactionInstruction({
  programId: JUPITER_PROGRAM_ID,
  keys: [
    { pubkey: owner, isSigner: true, isWritable: true },
    { pubkey: inAcct, isSigner: false, isWritable: true },
    { pubkey: outAcct, isSigner: false, isWritable: true },
  ],
  data: Buffer.from([1, 2, 3]),
})
const normal = () => [
  ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1000 }),
  createAssociatedTokenAccountIdempotentInstruction(owner, outAcct, owner, new PublicKey(USDC_MINT)),
  jupiterIx,
]
const swapTx = (ixs: TransactionInstruction[]) =>
  new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: key().toBase58(),
      instructions: ixs,
    }).compileToV0Message([table]),
  )

test('a normal Jupiter swap (compute budget, ATA, Jupiter, own transfers, small SOL) passes and is simulated safely', async () => {
  const { c, simulateTransaction } = conn()
  const tx = swapTx([
    ...normal(),
    createTransferInstruction(inAcct, key(), owner, 1n),
    createTransferCheckedInstruction(outAcct, new PublicKey(USDC_MINT), key(), owner, 1n, 6),
    createCloseAccountInstruction(inAcct, owner, owner),
    SystemProgram.transfer({ fromPubkey: owner, toPubkey: key(), lamports: 5000 }),
  ])
  expect(tx.message.addressTableLookups).toHaveLength(1)
  await expect(assertSwapSafe(c, tx, owner, quote)).resolves.toBeUndefined()
  expect(simulateTransaction.mock.calls[0][1]).toEqual({
    sigVerify: false,
    replaceRecentBlockhash: true,
    accounts: { encoding: 'base64', addresses: [owner.toBase58(), inAcct.toBase58(), outAcct.toBase58()] },
  })
})

test.each([
  [
    'a transfer from an account outside this sell',
    () => createTransferInstruction(key(), key(), owner, 1n),
    'not part of this sell',
  ],
  [
    'a transferChecked of another mint',
    () => createTransferCheckedInstruction(inAcct, key(), key(), owner, 1n, 6),
    'other than the one being sold',
  ],
  ['an approve', () => createApproveInstruction(inAcct, key(), owner, 1n), 'token instruction it should not'],
  [
    'a set authority',
    () => createSetAuthorityInstruction(inAcct, owner, AuthorityType.AccountOwner, key()),
    'token instruction it should not',
  ],
  [
    'a close that sends rent elsewhere',
    () => createCloseAccountInstruction(inAcct, key(), owner),
    'sends its SOL elsewhere',
  ],
  [
    'an unknown program',
    () => new TransactionInstruction({ programId: key(), keys: [], data: Buffer.from([0]) }),
    'unknown program',
  ],
  [
    'a SOL transfer over 0.01',
    () => SystemProgram.transfer({ fromPubkey: owner, toPubkey: key(), lamports: 0.011 * LAMPORTS_PER_SOL }),
    'moves SOL',
  ],
  [
    'a system assign',
    () => SystemProgram.assign({ accountPubkey: owner, programId: key() }),
    'system instruction it should not',
  ],
])('rejects %s', async (_what, extra, message) => {
  const { c, simulateTransaction } = conn()
  await expect(assertSwapSafe(c, swapTx([...normal(), extra()]), owner, quote)).rejects.toThrow(message)
  expect(simulateTransaction).not.toHaveBeenCalled()
})

test('rejects when the simulation takes more input tokens than quoted', async () => {
  // 1000 held and all of it leaves, but the quote only sells 999
  const { c } = conn({ inAfter: 0n })
  await expect(assertSwapSafe(c, swapTx(normal()), owner, { ...quote, inAmount: '999' })).rejects.toThrow(
    'more tokens than the quote',
  )
})

test('rejects when the simulation costs more than 0.02 SOL', async () => {
  const { c } = conn({ solDrop: 0.021 * LAMPORTS_PER_SOL })
  await expect(assertSwapSafe(c, swapTx(normal()), owner, quote)).rejects.toThrow('more than 0.02 SOL')
})

test('rejects when the simulation takes tokens out of the account the swap pays into', async () => {
  // the wallet already holds 500 USDC; a top-level transferChecked out of it would pass the per-instruction checks
  const { c } = conn({ outBefore: 500n, outAfter: 10n })
  await expect(assertSwapSafe(c, swapTx(normal()), owner, quote)).rejects.toThrow('out of the account it pays into')
  await expect(
    assertSwapSafe(conn({ outBefore: 500n, outAfter: 505n }).c, swapTx(normal()), owner, quote),
  ).resolves.toBeUndefined()
})

test('a re-quote may not pay less than the confirmed quote minus 1% slippage', () => {
  const shown = { ...quote, outAmount: '10000' }
  expect(() => assertRequoteNotWorse(shown, { ...quote, outAmount: '9900' })).not.toThrow()
  expect(() => assertRequoteNotWorse(shown, { ...quote, outAmount: '12000' })).not.toThrow()
  expect(() => assertRequoteNotWorse(shown, { ...quote, outAmount: '9899' })).toThrow('price moved')
})

test('readU64 reads a token amount at offset 64', () => {
  expect(readU64(tokenData(2n ** 64n - 1n))).toBe(2n ** 64n - 1n)
  expect(readU64(tokenData(1234n))).toBe(1234n)
})

test('quotes go stale after 30 s', () => {
  expect(quoteClock(0)(30_000)).toBe(false)
  expect(quoteClock(0)(30_001)).toBe(true)
  expect(quoteClock()()).toBe(false)
})

test('rejects a swap that does not pay you (transfer to a stranger, no output)', async () => {
  // per-instruction checks pass, but the simulation shows nothing landing in the wallet's own USDC account
  const { c } = conn({ outBefore: 500n, outAfter: 500n })
  await expect(assertSwapSafe(c, swapTx(normal()), owner, quote)).rejects.toThrow('pay you less than the quote')
  await expect(assertSwapSafe(conn({ outAfter: 4n }).c, swapTx(normal()), owner, quote)).rejects.toThrow(
    'pay you less than the quote',
  )
})

test('with no USDC account yet, the guard watches the ATA the swap creates and still requires the payout', async () => {
  await expect(assertSwapSafe(conn({ noOut: true }).c, swapTx(normal()), owner, quote)).resolves.toBeUndefined()
  await expect(
    assertSwapSafe(conn({ noOut: true, outAfter: 0n }).c, swapTx(normal()), owner, quote),
  ).rejects.toThrow('pay you less than the quote')
})
