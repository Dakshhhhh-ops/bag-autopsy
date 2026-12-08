import { expect, test } from '@jest/globals'
import { Keypair } from '@solana/web3.js'
import { MAX_TX_BYTES, packTransactions, txSize } from '@/lib/burn'
import { TEST_BAG_COUNT, testBagGroups, testBagSeed } from '@/lib/test-bags'

test('seeds stay within 32 chars and are unique', () => {
  const seeds = Array.from({ length: TEST_BAG_COUNT }, (_, i) => testBagSeed(Date.now().toString(36), i))
  expect(new Set(seeds).size).toBe(TEST_BAG_COUNT)
  seeds.forEach((s) => expect(s.length).toBeLessThanOrEqual(32))
})

test('10 bags, only the wallet signs, each tx fits', async () => {
  const owner = Keypair.generate().publicKey
  const groups = await testBagGroups(owner, 'abc', 1461600)
  const txs = packTransactions(groups, owner, Keypair.generate().publicKey.toBase58())
  // 9 bags get create+init+ata+mintTo, the last one is minted empty (no mintTo)
  expect(groups.flat()).toHaveLength(TEST_BAG_COUNT * 4 - 1)
  for (const tx of txs) {
    const signers = tx.compileMessage().header.numRequiredSignatures
    expect(signers).toBe(1)
    expect(txSize(tx)).toBeLessThanOrEqual(MAX_TX_BYTES)
  }
})
