import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import {
  USDC_MINT,
  assertSellable,
  base64ToBytes,
  outUi,
  quoteSwap,
  swapTransaction,
  usdcOut,
  JupQuote,
} from '@/lib/jupiter'
import { SKR_MINT } from '@/lib/seeker'

// quoteToUsdc was a one-line wrapper with no app caller; the tests keep its shape
const quoteToUsdc = (mint: string, raw: bigint, slippageBps?: number) => quoteSwap(mint, USDC_MINT, raw, slippageBps)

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
  inAmount: '69000000000000',
  outAmount: '1234567',
  otherAmountThreshold: '1222222',
  slippageBps: 100,
  priceImpactPct: '0.0123',
  routePlan: [],
}

test('quote URL: input mint, USDC out, exact u64 amount, 1% slippage by default', async () => {
  fetchMock.mockResolvedValue(reply(200, { ...quote, inAmount: '18446744073709551615' }))
  await quoteToUsdc(MINT, 2n ** 64n - 1n)
  const url = new URL(fetchMock.mock.calls[0][0] as string)
  expect(url.origin + url.pathname).toBe('https://lite-api.jup.ag/swap/v1/quote')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    inputMint: MINT,
    outputMint: USDC_MINT,
    amount: '18446744073709551615',
    slippageBps: '100',
  })
})

test('slippage override is passed through', async () => {
  fetchMock.mockResolvedValue(reply(200, { ...quote, inAmount: '1' }))
  await quoteToUsdc(MINT, 1n, 25)
  expect(new URL(fetchMock.mock.calls[0][0] as string).searchParams.get('slippageBps')).toBe('25')
})

test('quote parsing and USDC out (6 decimals)', async () => {
  fetchMock.mockResolvedValue(reply(200, { ...quote, inAmount: '1' }))
  const q = await quoteToUsdc(MINT, 1n)
  expect(q).toEqual({ ...quote, inAmount: '1' })
  expect(usdcOut(q)).toBeCloseTo(1.234567, 9)
  expect(usdcOut({ ...q, outAmount: '0' })).toBe(0)
})

test.each([
  ['input mint', { inputMint: USDC_MINT }],
  ['output mint', { outputMint: MINT }],
  ['amount', { inAmount: '2' }],
])('a quote for a different %s is refused', async (_what, over) => {
  fetchMock.mockResolvedValue(reply(200, { ...quote, inAmount: '1', ...over }))
  await expect(quoteToUsdc(MINT, 1n)).rejects.toThrow('Jupiter quote does not match the requested sell')
})

test.each([
  [
    400,
    { error: 'Could not find any route', errorCode: 'COULD_NOT_FIND_ANY_ROUTE' },
    'No Jupiter route: Could not find any route',
  ],
  [200, { error: 'Token not tradable' }, 'No Jupiter route: Token not tradable'],
  [429, {}, 'No Jupiter route: 429'],
  [500, {}, 'No Jupiter route: 500'],
])('quote failure %i %j', async (status, body, message) => {
  fetchMock.mockResolvedValue(reply(status, body))
  await expect(quoteToUsdc(MINT, 1n)).rejects.toThrow(message)
})

test('quote with a non-JSON body rejects', async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => JSON.parse('<html>') } as unknown as Response)
  await expect(quoteToUsdc(MINT, 1n)).rejects.toThrow()
})

function signedSwapTx() {
  const payer = Keypair.generate()
  const msg = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: payer.publicKey, lamports: 1 })],
  }).compileToV0Message()
  return { payer, tx: new VersionedTransaction(msg) }
}

test('swap posts the quote unchanged (slippage threshold carried) and deserializes the tx', async () => {
  const { payer, tx } = signedSwapTx()
  fetchMock.mockResolvedValue(
    reply(200, { swapTransaction: Buffer.from(tx.serialize()).toString('base64'), lastValidBlockHeight: 321 }),
  )
  const { tx: out, lastValidBlockHeight } = await swapTransaction(quote, payer.publicKey.toBase58())
  expect(lastValidBlockHeight).toBe(321)
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('https://lite-api.jup.ag/swap/v1/swap')
  expect(init!.method).toBe('POST')
  expect(JSON.parse(init!.body as string)).toEqual({
    quoteResponse: quote,
    userPublicKey: payer.publicKey.toBase58(),
    dynamicComputeUnitLimit: true,
    wrapAndUnwrapSol: true,
    prioritizationFeeLamports: { priorityLevelWithMaxLamports: { priorityLevel: 'high', maxLamports: 200000 } },
  })
  expect(out.message.staticAccountKeys[0].equals(payer.publicKey)).toBe(true)
  expect(Buffer.from(out.serialize())).toEqual(Buffer.from(tx.serialize()))
})

test.each([
  [200, {}, 'Jupiter swap failed: 200'],
  [400, { error: 'Invalid quote' }, 'Jupiter swap failed: Invalid quote'],
  [500, {}, 'Jupiter swap failed: 500'],
])('swap failure %i', async (status, body, message) => {
  fetchMock.mockResolvedValue(reply(status, body))
  await expect(swapTransaction(quote, Keypair.generate().publicKey.toBase58())).rejects.toThrow(message)
})

test('base64ToBytes round-trips every byte value', () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => i)
  expect(base64ToBytes(Buffer.from(bytes).toString('base64'))).toEqual(bytes)
  expect(base64ToBytes('')).toEqual(new Uint8Array())
})

test('quoteSwap asks for SKR out and returns an SKR quote', async () => {
  fetchMock.mockResolvedValue(reply(200, { ...quote, outputMint: SKR_MINT, inAmount: '7', outAmount: '7085401959' }))
  const q = await quoteSwap(MINT, SKR_MINT, 7n)
  expect(new URL(fetchMock.mock.calls[0][0] as string).searchParams.get('outputMint')).toBe(SKR_MINT)
  expect(outUi(q, 'SKR')).toBeCloseTo(7085.401959, 9) // SKR has 6 decimals
})

test('a USDC quote returned for an SKR request is refused', async () => {
  fetchMock.mockResolvedValue(reply(200, { ...quote, inAmount: '1' }))
  await expect(quoteSwap(MINT, SKR_MINT, 1n)).rejects.toThrow('Jupiter quote does not match the requested sell')
})

test('majors are never sold, even if the backend says SELL', () => {
  expect(() => assertSellable(USDC_MINT)).toThrow('never sells')
  expect(() => assertSellable('2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo')).toThrow('never sells') // PYUSD
  expect(() => assertSellable(MINT)).not.toThrow()
})
