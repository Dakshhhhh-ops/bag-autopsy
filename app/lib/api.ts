import { Network, PositionsResponse } from './types'

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '')

export function assertShape(x: unknown): PositionsResponse {
  const r = x as PositionsResponse
  if (!r || typeof r !== 'object' || !Array.isArray(r.positions) || !r.summary || typeof r.wallet !== 'string') {
    throw new Error('Backend returned an unexpected response')
  }
  // Tokens GeckoTerminal has not indexed come back with null symbol/name.
  r.positions = r.positions.map((p) => ({
    ...p,
    symbol: p.symbol ?? p.mint.slice(0, 4).toUpperCase(),
    name: p.name ?? `Token ${p.mint.slice(0, 6)}`,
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

export function fetchDemo() {
  return getJson('/demo')
}
