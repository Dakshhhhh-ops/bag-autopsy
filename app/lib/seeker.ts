import { Connection, ParsedAccountData, PublicKey } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'
import { chunk } from './burn'
import { Network, Position } from './types'

// https://docs.solanamobile.com/solana-mobile-stack/skr (SPL Token, 6 decimals; checked on mainnet 2026-12-09)
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
// https://docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token: group and metadata address of every SGT
export const SGT_GROUP = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'

type Extension = { extension: string; state?: Record<string, unknown> }

/**
 * Same test as Solana Mobile's @solana-mobile/skr-genesis-token: a Token-2022 mint whose TokenGroupMember
 * group and MetadataPointer both point at the SGT group. Takes the RPC's jsonParsed mint info.
 */
export function isSgtMintInfo(info: unknown): boolean {
  const ext = ((info as { extensions?: Extension[] } | null)?.extensions ?? []) as Extension[]
  const state = (name: string) => ext.find((e) => e.extension === name)?.state
  const member = state('tokenGroupMember')
  return (
    !!member &&
    member.group === SGT_GROUP &&
    member.memberNumber != null &&
    state('metadataPointer')?.metadataAddress === SGT_GROUP
  )
}

/** Mints of the Seeker Genesis Tokens `owner` holds now. `connection` must be mainnet. */
export async function getSgtMints(connection: Connection, owner: PublicKey): Promise<string[]> {
  const { value } = await connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID })
  const held = [
    ...new Set(
      value
        .map((a) => (a.account.data as ParsedAccountData).parsed.info)
        // a wallet keeps an empty account after its SGT moves to another account
        .filter((info) => info.tokenAmount.amount !== '0')
        .map((info) => info.mint as string),
    ),
  ]
  const found: string[] = []
  for (const batch of chunk(held, 100)) {
    const { value: mints } = await connection.getMultipleParsedAccounts(batch.map((m) => new PublicKey(m)))
    mints.forEach((acc, i) => {
      if (!acc?.owner.equals(TOKEN_2022_PROGRAM_ID)) return
      const data = acc.data as ParsedAccountData
      if (data.parsed?.type === 'mint' && isSgtMintInfo(data.parsed.info)) found.push(batch[i])
    })
  }
  return found
}

export const SKR_REASON = 'SKR: Solana Mobile ecosystem token (staking, governance). Never auto-sold or burned.'
export const SGT_REASON = 'Seeker Genesis Token: proves this wallet owns a Seeker. Keep it.'

/** SKR and Seeker Genesis Tokens are always KEEP, whatever the market data says. Empty accounts stay closable. */
export function markSeekerAssets(rows: Position[], sgtMints: string[]): Position[] {
  return rows.map((p) => {
    if (p.raw_amount === '0') return p
    if (p.mint === SKR_MINT) return { ...p, verdict: 'KEEP', reasons: [SKR_REASON] }
    if (sgtMints.includes(p.mint))
      return { ...p, symbol: 'SGT', name: 'Seeker Genesis Token', verdict: 'KEEP', reasons: [SGT_REASON] }
    return p
  })
}

/** SGTs only exist on mainnet; look them up only for a real (connected or pasted) wallet there. */
export function sgtLookupEnabled(address: string | null | undefined, network: Network | undefined): boolean {
  return !!address && network === 'mainnet'
}
