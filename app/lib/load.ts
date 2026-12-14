import { Connection, PublicKey } from '@solana/web3.js'
import { fetchDemo, fetchPositions, isBusy, SAMPLE, withRetry } from './api'
import { positionsFromChain } from './chain'
import { DataSource, Network, PositionsResponse } from './types'

/**
 * api -> chain (wallets only) -> bundled sample, each labelled by source. A wallet fallback carries why:
 * busy = the backend still answered 429 after the retries, offline = anything else.
 */
export async function load(
  wallet: string | null,
  network: Network,
  connection: Connection,
  fresh = false,
): Promise<{ data: PositionsResponse; source: DataSource; reason?: 'busy' | 'offline' }> {
  if (!wallet) {
    try {
      const data = await fetchDemo(60_000)
      return { data, source: data.sample_data ? 'sample' : 'api' }
    } catch {
      return { data: SAMPLE, source: 'sample' }
    }
  }
  try {
    return { data: await withRetry(() => fetchPositions(wallet, network, fresh)), source: 'api' }
  } catch (e) {
    const reason = isBusy(e) ? 'busy' : 'offline'
    try {
      const owner = new PublicKey(wallet)
      return { data: await withRetry(() => positionsFromChain(connection, owner, network)), source: 'chain', reason }
    } catch {
      return { data: SAMPLE, source: 'sample', reason }
    }
  }
}
