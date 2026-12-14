import { afterEach, expect, jest, test } from '@jest/globals'
import { isTransient, withRetry } from '@/lib/api'

afterEach(() => {
  jest.useRealTimers()
})

test('retries a network failure with 1s then 2s backoff, then succeeds', async () => {
  jest.useFakeTimers()
  const fn = jest
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockRejectedValueOnce(new Error('Unable to resolve host'))
    .mockResolvedValue('ok')
  const p = withRetry(fn)
  await jest.advanceTimersByTimeAsync(999)
  expect(fn).toHaveBeenCalledTimes(1)
  await jest.advanceTimersByTimeAsync(1)
  expect(fn).toHaveBeenCalledTimes(2)
  await jest.advanceTimersByTimeAsync(2000)
  await expect(p).resolves.toBe('ok')
  expect(fn).toHaveBeenCalledTimes(3)
})

test('gives up after 3 tries with the last error', async () => {
  jest.useFakeTimers()
  const fn = jest.fn<() => Promise<string>>().mockRejectedValue(new TypeError('Network request failed'))
  const p = withRetry(fn)
  const done = expect(p).rejects.toThrow('Network request failed')
  await jest.advanceTimersByTimeAsync(3000)
  await done
  expect(fn).toHaveBeenCalledTimes(3)
})

test('does not retry errors a retry cannot fix', async () => {
  for (const e of [new Error('Backend 404'), new Error('Backend returned an unexpected response'), new Error('EXPO_PUBLIC_API_URL is not set')]) {
    const fn = jest.fn<() => Promise<string>>().mockRejectedValue(e)
    await expect(withRetry(fn)).rejects.toBe(e)
    expect(fn).toHaveBeenCalledTimes(1)
  }
  const abort = Object.assign(new Error('Aborted'), { name: 'AbortError' })
  expect(isTransient(abort)).toBe(false)
  expect(isTransient(new Error('Backend 503'))).toBe(true)
  expect(isTransient(new Error('failed to get token accounts: fetch failed'))).toBe(true)
})

const busy = (retryAfter?: number) =>
  Object.assign(new Error('Backend 429'), retryAfter == null ? {} : { retryAfter })

test('a 429 is transient: 429 then 200 resolves', async () => {
  jest.useFakeTimers()
  const fn = jest.fn<() => Promise<string>>().mockRejectedValueOnce(busy(1)).mockResolvedValue('ok')
  const p = withRetry(fn)
  await jest.advanceTimersByTimeAsync(1000)
  await expect(p).resolves.toBe('ok')
  expect(isTransient(busy())).toBe(true)
})

test('a 429 waits its Retry-After (3 s), or 5 s without one, capped at 10 s', async () => {
  jest.useFakeTimers()
  for (const [e, wait] of [
    [busy(3), 3000],
    [busy(), 5000],
    [busy(60), 10_000],
  ] as const) {
    const fn = jest.fn<() => Promise<string>>().mockRejectedValueOnce(e).mockResolvedValue('ok')
    const p = withRetry(fn)
    await jest.advanceTimersByTimeAsync(wait - 1)
    expect(fn).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    await expect(p).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
  }
})

test('a 404 still throws at once', async () => {
  const e = new Error('Backend 404')
  const fn = jest.fn<() => Promise<string>>().mockRejectedValue(e)
  await expect(withRetry(fn)).rejects.toBe(e)
  expect(fn).toHaveBeenCalledTimes(1)
})
