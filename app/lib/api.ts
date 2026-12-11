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
    if (!res.ok) throw new Error(`Backend ${res.status}`)
    return assertShape(await res.json())
  } finally {
    clearTimeout(timer)
  }
}

/** fresh skips the backend's one-minute report cache, for reloads after a sell or burn. */
export function fetchPositions(wallet: string, network: Network, fresh = false) {
  return getJson(`/positions/${encodeURIComponent(wallet)}?network=${network}${fresh ? '&fresh=1' : ''}`)
}

/** The live demo can take longer than a wallet report on a cold backend, so callers may allow more time. */
export function fetchDemo(timeoutMs?: number) {
  return getJson('/demo', timeoutMs)
}
