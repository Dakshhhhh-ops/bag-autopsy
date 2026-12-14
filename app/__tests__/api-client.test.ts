import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import sample from '@/fixtures/sample.json'

type Api = typeof import('@/lib/api')
const realFetch = global.fetch
const WALLET = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY'

// API_URL is read once at import, so load a fresh copy of the module per base URL.
function loadApi(url: string | undefined): Api {
  if (url === undefined) delete process.env.EXPO_PUBLIC_API_URL
  else process.env.EXPO_PUBLIC_API_URL = url
  let api!: Api
  jest.isolateModules(() => {
    api = require('@/lib/api')
  })
  return api
}

const json = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response

let fetchMock: jest.Mock<typeof fetch>
beforeEach(() => {
  fetchMock = jest.fn<typeof fetch>()
  global.fetch = fetchMock as unknown as typeof fetch
})
afterEach(() => {
  global.fetch = realFetch
  jest.useRealTimers()
  delete process.env.EXPO_PUBLIC_API_URL
})

test('builds the URL: trailing slashes stripped, wallet encoded, network passed', async () => {
  const api = loadApi('https://api.test///')
  fetchMock.mockResolvedValue(json(200, sample))
  await api.fetchPositions(WALLET, 'devnet')
  await api.fetchPositions('../../admin', 'mainnet')
  await api.fetchPositions(WALLET, 'mainnet', true)
  await api.fetchDemo()
  expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
    `https://api.test/positions/${WALLET}?network=devnet`,
    'https://api.test/positions/..%2F..%2Fadmin?network=mainnet',
    `https://api.test/positions/${WALLET}?network=mainnet&fresh=1`,
    'https://api.test/demo',
  ])
})

test('no API URL configured: fails fast without fetching', async () => {
  const api = loadApi(undefined)
  await expect(api.fetchDemo()).rejects.toThrow('EXPO_PUBLIC_API_URL is not set')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('returns the parsed body on 200', async () => {
  const api = loadApi('https://api.test')
  fetchMock.mockResolvedValue(json(200, sample))
  await expect(api.fetchPositions(WALLET, 'mainnet')).resolves.toEqual(sample)
})

test.each([400, 404, 422, 429, 500, 502, 503])('HTTP %i rejects with the status', async (status) => {
  const api = loadApi('https://api.test')
  fetchMock.mockResolvedValue(json(status, { detail: 'nope' }))
  await expect(api.fetchPositions(WALLET, 'mainnet')).rejects.toThrow(`Backend ${status}`)
})

test('a 429 carries Retry-After as retryAfter (seconds); none when the header is missing', async () => {
  const api = loadApi('https://api.test')
  const withHeader = (h: string | null) =>
    ({ ...json(429, {}), headers: { get: (k: string) => (k.toLowerCase() === 'retry-after' ? h : null) } }) as unknown as Response
  fetchMock.mockResolvedValueOnce(withHeader('7'))
  await expect(api.fetchDemo()).rejects.toMatchObject({ message: 'Backend 429', retryAfter: 7 })
  fetchMock.mockResolvedValueOnce(withHeader(null))
  const e = await api.fetchDemo().catch((x: unknown) => x)
  expect(e).toMatchObject({ message: 'Backend 429' })
  expect((e as { retryAfter?: number }).retryAfter).toBeUndefined()
})

test.each([
  ['null', null],
  ['array', []],
  ['error object', { detail: 'Not a valid Solana wallet address' }],
  ['positions not a list', { ...sample, positions: {} }],
  ['no summary', { ...sample, summary: null }],
  ['wallet not a string', { ...sample, wallet: 42 }],
])('200 with wrong shape (%s) is rejected', async (_name, body) => {
  const api = loadApi('https://api.test')
  fetchMock.mockResolvedValue(json(200, body))
  await expect(api.fetchDemo()).rejects.toThrow('Backend returned an unexpected response')
})

test('200 with malformed JSON rejects', async () => {
  const api = loadApi('https://api.test')
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => JSON.parse('<html>'),
  } as unknown as Response)
  await expect(api.fetchDemo()).rejects.toThrow(SyntaxError)
})

test('network failure rejects', async () => {
  const api = loadApi('https://api.test')
  fetchMock.mockRejectedValue(new TypeError('Network request failed'))
  await expect(api.fetchDemo()).rejects.toThrow('Network request failed')
})

test('aborts after 25s and clears its timer either way', async () => {
  jest.useFakeTimers()
  const api = loadApi('https://api.test')
  fetchMock.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) =>
        init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
      ),
  )
  const pending = api.fetchDemo()
  const settled = expect(pending).rejects.toThrow('Aborted')
  jest.advanceTimersByTime(24_999)
  expect(fetchMock.mock.calls[0][1]!.signal!.aborted).toBe(false)
  jest.advanceTimersByTime(1)
  await settled
  expect(jest.getTimerCount()).toBe(0)

  fetchMock.mockResolvedValue(json(200, sample))
  await api.fetchDemo()
  expect(jest.getTimerCount()).toBe(0)
})
