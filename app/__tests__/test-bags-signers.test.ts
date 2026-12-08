import { expect, test } from '@jest/globals'
import { Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token'
import { MAX_TX_BYTES, packTransactions, txSize } from '@/lib/burn'
import { BAGS_PER_TX, TEST_BAG_COUNT, testBagGroups, testBagInstructions, testBagSeed } from '@/lib/test-bags'

const owner = Keypair.generate().publicKey
const MINT_TO = 7

test('each tx is signed by the wallet alone: no keypair co-signer for the mint', async () => {
  const groups = await testBagGroups(owner, 'run1', 1461600)
  expect(groups.map((g) => g.length)).toEqual([12, 12, 12, 3]) // 3 bags per tx, last tx has the empty bag
  expect(groups).toHaveLength(Math.ceil(TEST_BAG_COUNT / BAGS_PER_TX))
  for (const tx of packTransactions(groups, owner, Keypair.generate().publicKey.toBase58())) {
    const msg = tx.compileMessage()
    expect(msg.header.numRequiredSignatures).toBe(1)
    expect(msg.accountKeys[0].equals(owner)).toBe(true)
    const signerKeys = new Set(
      tx.instructions.flatMap((ix) => ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey.toBase58())),
    )
    expect([...signerKeys]).toEqual([owner.toBase58()])
    expect(txSize(tx)).toBeLessThanOrEqual(MAX_TX_BYTES)
  }
})

test('mint address is the seed-derived address and the ATA belongs to the wallet', async () => {
  const seed = testBagSeed('run1', 3)
  const { mint, ixs } = await testBagInstructions(owner, seed, 5n, 1461600)
  expect(mint.equals(await PublicKey.createWithSeed(owner, seed, TOKEN_PROGRAM_ID))).toBe(true)
  expect(ixs[0].programId.equals(SystemProgram.programId)).toBe(true)
  const ata = getAssociatedTokenAddressSync(mint, owner)
  expect(ixs[3].data[0]).toBe(MINT_TO)
  expect(ixs[3].keys[1].pubkey.equals(ata)).toBe(true)
  expect(ixs[3].data.readBigUInt64LE(1)).toBe(5n)
})

test('amount 0 makes an empty account (no mintTo)', async () => {
  const { ixs } = await testBagInstructions(owner, 'empty', 0n, 1461600)
  expect(ixs).toHaveLength(3)
  expect(ixs.some((ix) => ix.programId.equals(TOKEN_PROGRAM_ID) && ix.data[0] === MINT_TO)).toBe(false)
})

test('a run mints 10 distinct mints; separate runs do not collide', async () => {
  const mintsOf = async (run: string) =>
    Promise.all(
      Array.from({ length: TEST_BAG_COUNT }, (_, i) =>
        PublicKey.createWithSeed(owner, testBagSeed(run, i), TOKEN_PROGRAM_ID).then((k) => k.toBase58()),
      ),
    )
  const a = await mintsOf('mfa1b2c3')
  const b = await mintsOf('mfa1b2c4')
  expect(new Set([...a, ...b]).size).toBe(2 * TEST_BAG_COUNT)
})
