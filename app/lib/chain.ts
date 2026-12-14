import { Connection, ParsedAccountData, PublicKey, VersionedTransaction } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import {
  CloseTarget,
  PAIRS_PER_TX,
  batchTransactions,
  burnBlocker,
  chunk,
  recoveredLamports,
  targetAtInstruction,
} from './burn'
import { SGT_REASON, isSgtMintInfo } from './seeker'
import { summarize } from './summary'
import { Network, Position, PositionsResponse } from './types'
import { formatError } from '../utils/format-error'

type ParsedTokenInfo = {
  mint: string
  owner: string
  state: string
  isNative?: boolean
  closeAuthority?: string
  extensions?: { extension: string; state?: Record<string, unknown> }[]
  tokenAmount: { amount: string; decimals: number; uiAmount: number | null }
}

/** A row as the user saw it: the account and the raw balance shown on screen. */
export type Picked = Pick<Position, 'token_account' | 'raw_amount'>
export type Skipped = { account: string; reason: string }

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
      // mainnet chain rows are close-only (no market data), so only empty accounts count toward rent
      if (!frozen && (network === 'devnet' || info.tokenAmount.amount === '0' || info.isNative))
        rent += account.lamports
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
        is_native: !!info.isNative,
        close_blocked_reason: frozen ? null : closeBlocker(account, owner),
        rent_lamports: account.lamports,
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
 * Re-reads each picked token account from chain and keeps only ones this wallet owns and can close,
 * and whose chain balance still equals the balance the user was shown. Program/decimals come from chain.
 * closing=false (sell) skips the close-only checks.
 */
export async function loadCloseTargets(
  connection: Connection,
  owner: PublicKey,
  picked: Picked[],
  closing = true,
): Promise<{ targets: CloseTarget[]; skipped: Skipped[] }> {
  const targets: CloseTarget[] = []
  const skipped: Skipped[] = []
  for (const batch of chunk(picked, 100)) {
    const keys = batch.map((p) => new PublicKey(p.token_account))
    const infos = await connection.getMultipleParsedAccounts(keys)
    infos.value.forEach((acc, i) => {
      const account = batch[i].token_account
      const reason = closeBlocker(acc, owner, closing)
      if (reason) return skipped.push({ account, reason })
      const info = (acc!.data as ParsedAccountData).parsed.info as ParsedTokenInfo
      const shown = toBigInt(batch[i].raw_amount)
      if (shown === null || shown !== BigInt(info.tokenAmount.amount))
        return skipped.push({ account, reason: 'balance changed, refresh' })
      targets.push({
        tokenAccount: keys[i],
        mint: new PublicKey(info.mint),
        programId: acc!.owner,
        rawAmount: shown, // exactly what was shown; burn+close is atomic, so any extra makes the close revert
        decimals: info.tokenAmount.decimals,
        lamports: acc!.lamports,
        native: !!info.isNative,
      })
    })
  }
  return dropGenesisTokens(connection, targets, skipped)
}

/** A Seeker Genesis Token is never burned or sold: it is the wallet's proof of owning a Seeker. */
async function dropGenesisTokens(
  connection: Connection,
  targets: CloseTarget[],
  skipped: Skipped[],
): Promise<{ targets: CloseTarget[]; skipped: Skipped[] }> {
  const t22 = targets.filter((t) => t.rawAmount > 0n && t.programId.equals(TOKEN_2022_PROGRAM_ID))
  const sgt = new Set<string>()
  for (const batch of chunk(t22, 100)) {
    const { value } = await connection.getMultipleParsedAccounts(batch.map((t) => t.mint))
    value.forEach((acc, i) => {
      const data = acc?.data as ParsedAccountData | undefined
      if (data?.parsed?.type === 'mint' && isSgtMintInfo(data.parsed.info)) sgt.add(batch[i].tokenAccount.toBase58())
    })
  }
  if (!sgt.size) return { targets, skipped }
  return {
    targets: targets.filter((t) => !sgt.has(t.tokenAccount.toBase58())),
    skipped: [...skipped, ...[...sgt].map((account) => ({ account, reason: SGT_REASON }))],
  }
}

function toBigInt(s: string): bigint | null {
  try {
    return BigInt(s)
  } catch {
    return null
  }
}

export function closeBlocker(
  acc: { owner: PublicKey; data: unknown } | null,
  owner: PublicKey,
  closing = true,
): string | null {
  if (!acc) return 'already closed'
  if (!acc.owner.equals(TOKEN_PROGRAM_ID) && !acc.owner.equals(TOKEN_2022_PROGRAM_ID)) return 'not a token account'
  const data = acc.data as ParsedAccountData
  if (!data?.parsed || data.parsed.type !== 'account') return 'not a token account'
  const info = data.parsed.info as ParsedTokenInfo
  if (info.owner !== owner.toBase58()) return 'not owned by this wallet'
  if (info.state === 'frozen') return 'frozen by issuer'
  if (!closing) return null
  if (info.closeAuthority && info.closeAuthority !== owner.toBase58())
    return 'another address holds the close authority'
  const ext = (name: string) => info.extensions?.find((e) => e.extension === name)
  if (Number(ext('transferFeeAmount')?.state?.withheldAmount ?? 0) > 0)
    return 'withheld transfer fees must be harvested first'
  if (ext('confidentialTransferAccount')) return 'confidential transfer account, cannot close here'
  return null
}

/**
 * Loads targets, applies the burn rules, then simulates each batch and drops any account whose
 * instruction would fail (paused mint, balance moved, ...), so one bad account cannot sink its batch.
 * Throws if a batch fails for a reason not tied to one account (e.g. no SOL for fees): nothing is sent.
 */
export async function planBurn(
  connection: Connection,
  owner: PublicKey,
  picked: Picked[],
  allowBurn: boolean,
  recentBlockhash: string,
): Promise<{ batches: CloseTarget[][]; skipped: Skipped[] }> {
  const loaded = await loadCloseTargets(connection, owner, picked)
  const skipped = [...loaded.skipped]
  const ok = loaded.targets.filter((t) => {
    const reason = burnBlocker(t, allowBurn)
    if (reason) skipped.push({ account: t.tokenAccount.toBase58(), reason })
    return !reason
  })
  const batches: CloseTarget[][] = []
  for (let batch of chunk(ok, PAIRS_PER_TX)) {
    while (batch.length) {
      const [tx] = batchTransactions([batch], owner, recentBlockhash)
      const { value } = await connection.simulateTransaction(new VersionedTransaction(tx.compileMessage()), {
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: 'confirmed',
      })
      if (!value.err) break
      const ixErr = (value.err as { InstructionError?: [number, unknown] }).InstructionError
      const bad = ixErr ? targetAtInstruction(batch, owner, ixErr[0]) : -1
      const why = JSON.stringify(value.err)
      if (bad < 0 && /AccountNotFound|InsufficientFundsForFee/.test(why))
        throw new Error('Simulation failed, nothing sent: this wallet needs a little SOL (about 0.0001) for network fees.')
      if (bad < 0) throw new Error(`Simulation failed, nothing sent: ${why}`)
      skipped.push({
        account: batch[bad].tokenAccount.toBase58(),
        reason: `would fail on chain (${JSON.stringify(ixErr![1])})`,
      })
      batch = batch.filter((_, i) => i !== bad)
    }
    if (batch.length) batches.push(batch)
  }
  return { batches, skipped }
}

export type TxResult = { signature: string; error: string | null }

/** Confirms each signature and reads its on-chain result; error is null only for a confirmed success. */
export async function confirmSignatures(
  connection: Connection,
  sigs: string[],
  blockhash: { blockhash: string; lastValidBlockHeight: number },
): Promise<TxResult[]> {
  return Promise.all(
    sigs.map(async (signature): Promise<TxResult> => {
      try {
        const { value } = await connection.confirmTransaction({ signature, ...blockhash }, 'confirmed')
        return { signature, error: value.err ? JSON.stringify(value.err) : null }
      } catch (e) {
        const s = await connection
          .getSignatureStatuses([signature], { searchTransactionHistory: true })
          .then((r) => r.value[0])
          .catch(() => null)
        if (s?.err) return { signature, error: JSON.stringify(s.err) }
        if (s && s.confirmationStatus && s.confirmationStatus !== 'processed') return { signature, error: null }
        return { signature, error: `not confirmed (${formatError(e)})` }
      }
    }),
  )
}

/**
 * After the wallet threw mid-send, finds the burn transactions that landed anyway: for each batch whose
 * accounts are now closed, the latest successful signature on its first account is the close.
 */
export async function landedBurnSignatures(
  connection: Connection,
  batches: CloseTarget[][],
  closed: Set<string>,
): Promise<{ signature: string; accounts: number; lamports: number }[]> {
  const out: { signature: string; accounts: number; lamports: number }[] = []
  for (const batch of batches) {
    const first = batch[0].tokenAccount
    if (!closed.has(first.toBase58())) continue
    const [last] = await connection.getSignaturesForAddress(first, { limit: 1 }, 'confirmed').catch(() => [])
    if (last && !last.err)
      out.push({ signature: last.signature, accounts: batch.length, lamports: recoveredLamports(batch, closed, 1) })
  }
  return out
}

/**
 * Accounts from the list that no longer exist on chain. Retries: right after the wallet hands control back,
 * Android may not have restored the app's network yet (seen as "Unable to resolve host" on the first call).
 */
export async function closedAccounts(
  connection: Connection,
  accounts: PublicKey[],
  waitMs = (attempt: number) => 1000 * attempt,
): Promise<Set<string>> {
  const closed = new Set<string>()
  for (const batch of chunk(accounts, 100)) {
    let infos: Awaited<ReturnType<Connection['getMultipleAccountsInfo']>> | undefined
    for (let attempt = 1; !infos; attempt++) {
      try {
        infos = await connection.getMultipleAccountsInfo(batch)
      } catch (e) {
        if (attempt >= 5) throw e
        await new Promise((r) => setTimeout(r, waitMs(attempt)))
      }
    }
    infos.forEach((acc, i) => !acc && closed.add(batch[i].toBase58()))
  }
  return closed
}
