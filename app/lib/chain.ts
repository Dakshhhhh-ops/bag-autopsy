import { Connection, ParsedAccountData, PublicKey } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { CloseTarget, chunk } from './burn'
import { summarize } from './summary'
import { Network, Position, PositionsResponse } from './types'

type ParsedTokenInfo = {
  mint: string
  owner: string
  state: string
  tokenAmount: { amount: string; decimals: number; uiAmount: number | null }
}

/** Devnet fallback when the backend is unreachable: every token account becomes a BURN row with no market data. */
export async function positionsFromChain(
  connection: Connection,
  owner: PublicKey,
  network: Network,
): Promise<PositionsResponse> {
  const [legacy, t22] = await Promise.all(
    [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((programId) =>
      connection.getParsedTokenAccountsByOwner(owner, { programId }),
    ),
  )
  let rent = 0
  const rows: Position[] = []
  for (const [list, program] of [
    [legacy.value, 'spl-token'],
    [t22.value, 'token-2022'],
  ] as const) {
    for (const { pubkey, account } of list) {
      const info = (account.data as ParsedAccountData).parsed.info as ParsedTokenInfo
      const frozen = info.state === 'frozen'
      if (!frozen) rent += account.lamports
      rows.push({
        mint: info.mint,
        token_program: program,
        token_account: pubkey.toBase58(),
        symbol: info.mint.slice(0, 4).toUpperCase(),
        name: `Token ${info.mint.slice(0, 6)}`,
        image: null,
        amount: info.tokenAmount.uiAmount ?? 0,
        decimals: info.tokenAmount.decimals,
        raw_amount: info.tokenAmount.amount,
        price_usd: null,
        reserve_usd: null,
        value_usd: null,
        value_uncapped_usd: null,
        cost_basis_usd: null,
        basis_source: null,
        unrealized_pnl_usd: null,
        gt_score: null,
        verdict: network === 'devnet' ? 'BURN' : 'REVIEW',
        reasons: [network === 'devnet' ? 'Devnet test token, no market data' : 'No market data (read from chain)'],
        frozen,
        sources: [],
      })
    }
  }
  return {
    wallet: owner.toBase58(),
    network,
    generated_at: new Date().toISOString(),
    summary: summarize(rows, rent),
    positions: rows,
    attribution: { text: 'Read directly from Solana RPC', url: '' },
  }
}

/**
 * Re-reads each selected token account from chain and keeps only ones this wallet owns and can close.
 * Amounts/decimals/program come from chain, never from the backend.
 */
export async function loadCloseTargets(
  connection: Connection,
  owner: PublicKey,
  accounts: PublicKey[],
): Promise<{ targets: CloseTarget[]; skipped: { account: string; reason: string }[] }> {
  const targets: CloseTarget[] = []
  const skipped: { account: string; reason: string }[] = []
  for (const batch of chunk(accounts, 100)) {
    const infos = await connection.getMultipleParsedAccounts(batch)
    infos.value.forEach((acc, i) => {
      const reason = closeBlocker(acc, owner)
      if (reason) return skipped.push({ account: batch[i].toBase58(), reason })
      const info = (acc!.data as ParsedAccountData).parsed.info as ParsedTokenInfo
      targets.push({
        tokenAccount: batch[i],
        mint: new PublicKey(info.mint),
        programId: acc!.owner,
        rawAmount: BigInt(info.tokenAmount.amount),
        decimals: info.tokenAmount.decimals,
      })
    })
  }
  return { targets, skipped }
}

export function closeBlocker(acc: { owner: PublicKey; data: unknown } | null, owner: PublicKey): string | null {
  if (!acc) return 'already closed'
  if (!acc.owner.equals(TOKEN_PROGRAM_ID) && !acc.owner.equals(TOKEN_2022_PROGRAM_ID)) return 'not a token account'
  const data = acc.data as ParsedAccountData
  if (!data?.parsed || data.parsed.type !== 'account') return 'not a token account'
  const info = data.parsed.info as ParsedTokenInfo
  if (info.owner !== owner.toBase58()) return 'not owned by this wallet'
  if (info.state === 'frozen') return 'frozen by issuer'
  return null
}

/** Accounts from the list that no longer exist on chain. */
export async function closedAccounts(connection: Connection, accounts: PublicKey[]): Promise<Set<string>> {
  const closed = new Set<string>()
  for (const batch of chunk(accounts, 100)) {
    const infos = await connection.getMultipleAccountsInfo(batch)
    infos.forEach((acc, i) => !acc && closed.add(batch[i].toBase58()))
  }
  return closed
}
