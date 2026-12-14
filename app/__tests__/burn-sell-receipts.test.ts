import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Connection, Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { CloseTarget, recoveredLamports } from '@/lib/burn'
import { loadCloseTargets } from '@/lib/chain'
import { Receipt, receiptLabel, receiptsToCsv } from '@/lib/csv'
import { JupQuote, USDC_MINT, assertSwapSimulates, quoteSwap, swapTransaction } from '@/lib/jupiter'
import { MAX_RECEIPTS, addReceipts, loadReceipts } from '@/lib/receipts'

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
)

const KEY = 'bag-autopsy/receipts/v1'
const key = () => Keypair.generate().publicKey
const target = (lamports: number): CloseTarget => ({
  tokenAccount: key(),
  mint: key(),
  programId: TOKEN_PROGRAM_ID,
  rawAmount: 0n,
  decimals: 6,
  lamports,
})

test('recoveredLamports: rent of closed targets minus 5000 per transaction; none closed is 0', () => {
  const [a, b, c] = [target(2039280), target(2039280), target(1000)]
  const closed = new Set([a.tokenAccount.toBase58(), b.tokenAccount.toBase58()])
  expect(recoveredLamports([a, b, c], closed, 2)).toBe(2 * 2039280 - 10000)
  expect(recoveredLamports([a, b, c], new Set(), 3)).toBe(0)
  expect(recoveredLamports([], new Set(), 0)).toBe(0)
})

test('loadCloseTargets carries the lamports read from chain', async () => {
  const owner = key()
  const acc = key()
  const conn = {
    getMultipleParsedAccounts: async () => ({
      value: [
        {
          owner: TOKEN_PROGRAM_ID,
          lamports: 2039280,
          data: {
            parsed: {
              type: 'account',
              info: {
                mint: key().toBase58(),
                owner: owner.toBase58(),
                state: 'initialized',
                tokenAmount: { amount: '0', decimals: 6, uiAmount: 0 },
              },
            },
          },
        },
      ],
    }),
  } as unknown as Connection
  const { targets } = await loadCloseTargets(conn, owner, [{ token_account: acc.toBase58(), raw_amount: '0' }])
  expect(targets[0].lamports).toBe(2039280)
})

const r = (over: Partial<Receipt> = {}): Receipt => ({
  signature: 'S',
  network: 'mainnet',
  kind: 'burn-close',
  accounts: 8,
  at: '2026-12-09T00:00:00Z',
  ...over,
})

test('CSV has wallet, sol_change and to; old receipts leave them blank (old swaps were USDC)', () => {
  const csv = receiptsToCsv([
    r({ wallet: 'W', lamports: 16304240 }),
    r({ kind: 'swap', accounts: 1, wallet: 'W', to: 'SKR' }),
    r(),
    r({ kind: 'swap', accounts: 1 }),
  ])
  expect(csv.split('\n')).toEqual([
    'time,network,action,accounts,signature,solscan,wallet,sol_change,to',
    '2026-12-09T00:00:00Z,mainnet,burn-close,8,S,https://solscan.io/tx/S,W,0.016304240,',
    '2026-12-09T00:00:00Z,mainnet,swap,1,S,https://solscan.io/tx/S,W,,SKR',
    '2026-12-09T00:00:00Z,mainnet,burn-close,8,S,https://solscan.io/tx/S,,,',
    '2026-12-09T00:00:00Z,mainnet,swap,1,S,https://solscan.io/tx/S,,,USDC',
    '',
  ])
})

test('swap labels name what was bought', () => {
  expect(receiptLabel(r({ kind: 'swap', to: 'SKR' }))).toBe('Sell to SKR')
  expect(receiptLabel(r({ kind: 'swap' }))).toBe('Sell to USDC')
  expect(receiptLabel(r())).toBe('Burn & close')
})

test('corrupt receipts JSON reads as [] and the key is kept; a later add sets the bad copy aside', async () => {
  await AsyncStorage.setItem(KEY, '{not json')
  expect(await loadReceipts()).toEqual([])
  expect(await AsyncStorage.getItem(KEY)).toBe('{not json')
  await addReceipts([r()])
  expect(await AsyncStorage.getItem(`${KEY}/corrupt`)).toBe('{not json')
  expect(await loadReceipts()).toEqual([r()])
})

test('stored receipts are capped, newest first', async () => {
  await AsyncStorage.setItem(
    KEY,
    JSON.stringify(Array.from({ length: MAX_RECEIPTS }, (_, i) => r({ signature: `old${i}` }))),
  )
  await addReceipts([r({ signature: 'new' })])
  const all = await loadReceipts()
  expect(all).toHaveLength(MAX_RECEIPTS)
  expect(all[0].signature).toBe('new')
})

const realFetch = global.fetch
let fetchMock: jest.Mock<typeof fetch>
const reply = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response
beforeEach(() => {
  fetchMock = jest.fn<typeof fetch>()
  global.fetch = fetchMock as unknown as typeof fetch
})
afterEach(() => {
  global.fetch = realFetch
})

const MINT = 'B2GeAG8oxuoPVEHb6ZJ77p3zPMgZP2s92Nf8mqqzP9SN'
const quote: JupQuote = {
  inputMint: MINT,
  outputMint: USDC_MINT,
  inAmount: '1',
  outAmount: '5',
  priceImpactPct: '0.01',
}

test('quote falls back to api.jup.ag on 429 and still checks the quote matches', async () => {
  fetchMock.mockResolvedValueOnce(reply(429, {})).mockResolvedValueOnce(reply(200, quote))
  expect(await quoteSwap(MINT, USDC_MINT, 1n)).toEqual(quote)
  expect(fetchMock.mock.calls.map((c) => new URL(c[0] as string).host)).toEqual(['lite-api.jup.ag', 'api.jup.ag'])
  fetchMock.mockReset()
  fetchMock.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(reply(200, { ...quote, inAmount: '2' }))
  await expect(quoteSwap(MINT, USDC_MINT, 1n)).rejects.toThrow('does not match the requested sell')
})

test('swap falls back on 429, sends a priority fee and returns lastValidBlockHeight', async () => {
  const payer = Keypair.generate()
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: payer.publicKey,
      recentBlockhash: key().toBase58(),
      instructions: [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: payer.publicKey, lamports: 1 })],
    }).compileToV0Message(),
  )
  fetchMock
    .mockResolvedValueOnce(reply(429, {}))
    .mockResolvedValueOnce(
      reply(200, { swapTransaction: Buffer.from(tx.serialize()).toString('base64'), lastValidBlockHeight: 99 }),
    )
  const out = await swapTransaction(quote, payer.publicKey.toBase58())
  expect(out.lastValidBlockHeight).toBe(99)
  expect(fetchMock.mock.calls[1][0]).toBe('https://api.jup.ag/swap/v1/swap')
  expect(JSON.parse(fetchMock.mock.calls[1][1]!.body as string).prioritizationFeeLamports).toEqual({
    priorityLevelWithMaxLamports: { priorityLevel: 'high', maxLamports: 200000 },
  })
})

test('a swap that fails simulation is never sent', async () => {
  const conn = (err: unknown) => ({ simulateTransaction: async () => ({ value: { err } }) }) as unknown as Connection
  const tx = {} as VersionedTransaction
  await expect(assertSwapSimulates(conn({ InstructionError: [2, 'x'] }), tx)).rejects.toThrow(
    'Swap simulation failed, nothing sent',
  )
  await expect(assertSwapSimulates(conn(null), tx)).resolves.toBeUndefined()
})
