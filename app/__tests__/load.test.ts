import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import { Connection, Keypair } from '@solana/web3.js'
import { fetchDemo, fetchPositions, SAMPLE } from '@/lib/api'
import { positionsFromChain } from '@/lib/chain'
import { load } from '@/lib/load'
import { PositionsResponse } from '@/lib/types'

jest.mock('@/lib/api', () => ({
  ...jest.requireActual<typeof import('@/lib/api')>('@/lib/api'),
  fetchDemo: jest.fn(),
  fetchPositions: jest.fn(),
}))
jest.mock('@/lib/chain', () => ({ positionsFromChain: jest.fn() }))

const demo = jest.mocked(fetchDemo)
const api = jest.mocked(fetchPositions)
const chain = jest.mocked(positionsFromChain)
const connection = {} as Connection
const wallet = Keypair.generate().publicKey.toBase58()
const report = (over: Partial<PositionsResponse> = {}) => ({ ...SAMPLE, sample_data: false, ...over })
// a 4xx is not retried, so these tests need no timers
const permanent = () => Promise.reject(new Error('Backend 404'))

afterEach(() => {
  jest.useRealTimers()
})
beforeEach(() => {
  demo.mockReset()
  api.mockReset()
  chain.mockReset()
})

test('API ok -> source api, fresh passed through', async () => {
  const r = report({ wallet })
  api.mockResolvedValue(r)
  await expect(load(wallet, 'mainnet', connection, true)).resolves.toEqual({ data: r, source: 'api' })
  expect(api).toHaveBeenCalledWith(wallet, 'mainnet', true)
  expect(chain).not.toHaveBeenCalled()
})

test('API fails, chain ok -> source chain', async () => {
  const r = report({ wallet })
  api.mockImplementation(permanent)
  chain.mockResolvedValue(r)
  await expect(load(wallet, 'devnet', connection)).resolves.toEqual({ data: r, source: 'chain', reason: 'offline' })
})

test('API and chain both fail -> bundled sample', async () => {
  api.mockImplementation(permanent)
  chain.mockImplementation(permanent)
  await expect(load(wallet, 'mainnet', connection)).resolves.toEqual({
    data: SAMPLE,
    source: 'sample',
    reason: 'offline',
  })
})

test('no wallet -> demo path: live snapshot is api, sample fixture is sample, failure is the bundled copy', async () => {
  demo.mockResolvedValueOnce(report({ snapshot: true }))
  expect((await load(null, 'mainnet', connection)).source).toBe('api')
  demo.mockResolvedValueOnce(report({ sample_data: true }))
  expect((await load(null, 'mainnet', connection)).source).toBe('sample')
  demo.mockImplementationOnce(permanent)
  await expect(load(null, 'mainnet', connection)).resolves.toEqual({ data: SAMPLE, source: 'sample' })
  expect(api).not.toHaveBeenCalled()
})

test('API 429 three times, chain ok -> source chain, reason busy', async () => {
  jest.useFakeTimers()
  const r = report({ wallet })
  api.mockRejectedValue(new Error('Backend 429'))
  chain.mockResolvedValue(r)
  const p = load(wallet, 'mainnet', connection)
  await jest.advanceTimersByTimeAsync(10_000) // two 5 s waits between the three tries
  await expect(p).resolves.toEqual({ data: r, source: 'chain', reason: 'busy' })
  expect(api).toHaveBeenCalledTimes(3)
})
