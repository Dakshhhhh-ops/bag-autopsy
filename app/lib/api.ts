import { Network, PositionsResponse } from './types'

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '')

function assertShape(x: unknown): PositionsResponse {
  const r = x as PositionsResponse
  if (!r || typeof r !== 'object' || !Array.isArray(r.positions) || !r.summary || typeof r.wallet !== 'string') {
    throw new Error('Backend returned an unexpected response')
  }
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

export function fetchPositions(wallet: string, network: Network) {
  return getJson(`/positions/${encodeURIComponent(wallet)}?network=${network}`)
}

export function fetchDemo() {
  return getJson('/demo')
}
