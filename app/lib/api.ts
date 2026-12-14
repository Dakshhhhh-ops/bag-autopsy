import sample from '@/fixtures/sample.json'
import { Network, PositionsResponse } from './types'

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '')

// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\u3164\uFEFF]/g

/** Display-safe token text; Array.from so the cap never splits an emoji. */
export function cleanText(s: string | null | undefined, max: number): string {
  return Array.from((s ?? '').replace(UNSAFE_CHARS, '').trim())
    .slice(0, max)
    .join('')
}

export function assertShape(x: unknown): PositionsResponse {
  const r = x as PositionsResponse
  if (!r || typeof r !== 'object' || !Array.isArray(r.positions) || !r.summary || typeof r.wallet !== 'string') {
    throw new Error('Backend returned an unexpected response')
  }
  // Tokens GeckoTerminal has not indexed come back with null symbol/name.
  // Token metadata is attacker-chosen: strip control, zero-width and bidi characters and cap the length.
  r.positions = r.positions.map((p) => ({
    ...p,
    symbol: cleanText(p.symbol, 12) || p.mint.slice(0, 4).toUpperCase(),
    name: cleanText(p.name, 40) || `Token ${p.mint.slice(0, 6)}`,
  }))
  return r
}

async function getJson(path: string, timeoutMs = 25000): Promise<PositionsResponse> {
  if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not set')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: ctrl.signal })
    if (!res.ok) {
      // a 429 says how long to wait; withRetry honours it
      const after = Number(res.headers?.get?.('retry-after'))
      throw Object.assign(new Error(`Backend ${res.status}`), Number.isFinite(after) && after > 0 ? { retryAfter: after } : {})
    }
    return assertShape(await res.json())
  } finally {
    clearTimeout(timer)
  }
}

/** fresh skips the backend's one-minute report cache, for reloads after a sell or burn. */
export function fetchPositions(wallet: string, network: Network, fresh = false) {
  return getJson(`/positions/${encodeURIComponent(wallet)}?network=${network}${fresh ? '&fresh=1' : ''}`, 60_000) // Render free tier wakes in 30-50 s
}

/** The live demo can take longer than a wallet report on a cold backend, so callers may allow more time. */
export function fetchDemo(timeoutMs?: number) {
  return getJson('/demo', timeoutMs)
}

/** Errors a retry cannot fix: a 4xx answer other than 429, a bad body, no backend set, or our own timeout. */
export function isTransient(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e)
  if ((e as { name?: string })?.name === 'AbortError') return false
  return !/^Backend 4(?!29)\d\d$|unexpected response|is not set/.test(msg)
}

/** The server said it is busy (HTTP 429). */
export const isBusy = (e: unknown) => e instanceof Error && e.message === 'Backend 429'

/**
 * Runs fn up to `tries` times, waiting 1s, 2s, ... between tries, for transient failures only. Android kills
 * an app's sockets while the wallet app is in front, so the first call after coming back can fail.
 * A 429 waits its Retry-After (5 s if none), capped at 10 s.
 */
export async function withRetry<T>(fn: () => Promise<T>, tries = 3, baseMs = 1000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i >= tries || !isTransient(e)) throw e
      const wait = isBusy(e)
        ? Math.min(((e as { retryAfter?: number }).retryAfter ?? 5) * 1000, 10_000)
        : baseMs * i
      await new Promise((r) => setTimeout(r, wait))
    }
  }
}

/** The bundled demo report, cleaned like backend data (the snapshot has tokens with null symbol/name). */
export const SAMPLE: PositionsResponse = assertShape(JSON.parse(JSON.stringify(sample)))
