import { useMemo, useState } from 'react'
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Share, Text, View } from 'react-native'
import { Image } from 'expo-image'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import { MINT_SIZE } from '@solana/spl-token'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors } from '@/constants/app-styles'
import { useNetwork } from '@/features/network/use-network'
import { Attribution, Btn, Chip, StatusLine, useAction } from '@/components/ui'
import { fetchDemo, fetchPositions } from '@/lib/api'
import {
  closedAccounts,
  confirmSignatures,
  landedBurnSignatures,
  loadCloseTargets,
  planBurn,
  positionsFromChain,
} from '@/lib/chain'
import { MAX_BURN_SELECTION, batchTransactions, packTransactions } from '@/lib/burn'
import { testBagGroups } from '@/lib/test-bags'
import {
  SELL_TARGETS,
  SellTarget,
  assertPriceImpact,
  assertSellable,
  assertSwapTx,
  outUi,
  quoteSwap,
  swapTransaction,
} from '@/lib/jupiter'
import { markSeekerAssets } from '@/lib/seeker'
import { SeekerBadge, useSgtMints } from '@/components/seeker-badge'
import { addReceipts } from '@/lib/receipts'
import { Receipt } from '@/lib/csv'
import {
  basisTag,
  burnBatchText,
  canAddToSelection,
  costCoverage,
  deadBagLoss,
  formatUsd,
  isBurnable,
  needsValueConfirm,
  reserveLine,
  shareText,
  valueConfirmTitle,
} from '@/lib/summary'
import { DataSource, Network, Position, PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'
import { ellipsify } from '@/utils/ellipsify'

const SAMPLE = sample as PositionsResponse

export default function PositionsScreen() {
  const { mode, address } = useLocalSearchParams<{ mode: 'wallet' | 'xray' | 'demo'; address?: string }>()
  const { account, connection, signAndSendTransactions } = useMobileWallet()
  const { network } = useNetwork()
  const wallet = mode === 'demo' ? null : mode === 'wallet' ? (account?.publicKey.toBase58() ?? null) : (address ?? null)

  const qc = useQueryClient()
  const queryKey = ['positions', mode, wallet, network]
  const q = useQuery({
    queryKey,
    // Any reload of a report already on screen (pull, or after a sell or burn) must not get the cached copy.
    queryFn: () => load(wallet, network, connection, qc.getQueryData(queryKey) !== undefined),
  })
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const { busy, status, run } = useAction(network)

  const data = q.data?.data
  const source = q.data?.source
  // SKR and SGTs are KEEP whatever the market data says; SKR is marked even if the SGT lookup fails.
  const sgtMints = useSgtMints(wallet, network).data
  const rows = useMemo(
    () =>
      markSeekerAssets(
        (data?.positions ?? []).filter((p) => !hidden.has(p.token_account)),
        sgtMints ?? [],
      ),
    [data, hidden, sgtMints],
  )
  const owner = account?.publicKey
  // Only the connected wallet's own, real rows can be acted on.
  const canAct = !!owner && source !== 'sample' && wallet === owner.toBase58() && data?.network === network
  // rows that turned KEEP or were hidden after selection do not count
  const selectedRows = rows.filter((p) => selected.has(p.token_account) && isBurnable(p))
  const loss = deadBagLoss(rows)
  const coverage = costCoverage(rows)

  function toggle(p: Position) {
    const next = new Set(selected)
    if (next.has(p.token_account)) {
      next.delete(p.token_account)
      return setSelected(next)
    }
    if (!canAddToSelection(next, rows))
      return Alert.alert(`${MAX_BURN_SELECTION} accounts max`, 'Burn & close these first, then select more.')
    const add = () => setSelected(new Set(next).add(p.token_account))
    if (!needsValueConfirm(p)) return add()
    Alert.alert(valueConfirmTitle(p), 'Burning destroys it for good. Select it anyway?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes, select', style: 'destructive', onPress: add },
    ])
  }

  async function afterSend(
    kind: Receipt['kind'],
    sigs: string[],
    sizes: number[],
    blockhash: { blockhash: string; lastValidBlockHeight: number },
  ) {
    const results = await confirmSignatures(connection, sigs, blockhash)
    const at = new Date().toISOString()
    // only transactions that confirmed without error become receipts
    await addReceipts(
      results.flatMap((r, i) =>
        r.error ? [] : [{ signature: r.signature, network, kind, accounts: sizes[i] ?? 0, at }],
      ),
    )
    return results.filter((r) => r.error)
  }

  // no market data on mainnet: close empty accounts only, never burn a balance
  const closeOnly = source === 'chain' && network === 'mainnet'

  function burnSelected() {
    const picked = selectedRows
    Alert.alert(
      `Burn & close ${picked.length} accounts?`,
      `${burnBatchText(picked, closeOnly)}\n\nTokens are destroyed and the rent SOL comes back to you. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Burn & close', style: 'destructive', onPress: () => void run('Burn & close', () => doBurn(picked)) },
      ],
    )
  }

  async function doBurn(picked: Position[]) {
    if (!owner) throw new Error('Connect a wallet first')
    const { context, value: bh } = await connection.getLatestBlockhashAndContext()
    const allowBurn = !closeOnly
    const { batches, skipped } = await planBurn(connection, owner, picked, allowBurn, bh.blockhash)
    const targets = batches.flat()
    if (!targets.length) throw new Error(`Nothing closable (${[...new Set(skipped.map((s) => s.reason))].join(', ')})`)
    let sigs: string[] = []
    let sizes = batches.map((b) => b.length)
    let sendError: unknown = null
    try {
      sigs = await signAndSendTransactions(batchTransactions(batches, owner, bh.blockhash), context.slot)
    } catch (e) {
      sendError = e // never auto-retry; whatever landed is read back from chain below
    }
    const closed = await closedAccounts(
      connection,
      targets.map((t) => t.tokenAccount),
    )
    if (sendError) {
      const landed = await landedBurnSignatures(connection, batches, closed)
      sigs = landed.map((l) => l.signature)
      sizes = landed.map((l) => l.accounts)
    }
    const failed = await afterSend('burn-close', sigs, sizes, bh)
    setHidden(new Set([...hidden, ...closed]))
    setSelected(new Set())
    void q.refetch()
    if (closed.size) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    const parts = [`Closed ${closed.size} of ${targets.length} accounts on chain.`]
    if (skipped.length)
      parts.push(`Skipped ${skipped.length}: ${[...new Set(skipped.map((s) => s.reason))].join(', ')}.`)
    if (failed.length) parts.push(`${failed.length} transaction(s) failed: ${failed.map((f) => f.error).join('; ')}.`)
    if (sendError)
      parts.push(
        `Wallet reported: ${sendError instanceof Error ? sendError.message : String(sendError)}. Review before trying again.`,
      )
    if (!closed.size && (sendError || failed.length)) throw new Error(parts.join(' '))
    return parts.join(' ')
  }

  function chooseSell(p: Position) {
    // Android puts the last button in the primary slot, so Cancel goes first
    Alert.alert(
      `Sell ${p.symbol}?`,
      'Swap it with Jupiter into:',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'SKR', onPress: () => void run('Sell', () => sell(p, 'SKR')) },
        { text: 'USDC', onPress: () => void run('Sell', () => sell(p, 'USDC')) },
      ],
      { cancelable: true },
    )
  }

  async function sell(p: Position, to: SellTarget) {
    if (!owner) throw new Error('Connect a wallet first')
    if (network !== 'mainnet') throw new Error('Selling is mainnet only')
    const { targets, skipped } = await loadCloseTargets(connection, owner, [p], false)
    if (!targets.length) throw new Error(skipped[0]?.reason ?? 'Account not found')
    const t = targets[0]
    if (t.rawAmount === 0n) throw new Error('Nothing to sell, balance is 0')
    assertSellable(t.mint.toBase58())
    const quote = await quoteSwap(t.mint.toBase58(), SELL_TARGETS[to].mint, t.rawAmount)
    assertPriceImpact(quote)
    const out = outUi(quote, to)
    const shown =
      to === 'USDC'
        ? formatUsd(out)
        : `${out.toLocaleString('en-US', { maximumFractionDigits: 2 })}${p.value_usd != null ? ` (~${formatUsd(p.value_usd)})` : ''}`
    const ok = await new Promise<boolean>((resolve) =>
      Alert.alert(
        `Sell ${p.symbol} for ~${shown} ${to}?`,
        `Route by Jupiter, price impact ${(Number(quote.priceImpactPct) * 100).toFixed(2)}%, max slippage 1%.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Sell', onPress: () => resolve(true) },
        ],
      ),
    )
    if (!ok) return
    const tx = await swapTransaction(quote, owner.toBase58())
    assertSwapTx(tx, owner, network)
    const { context, value: bh } = await connection.getLatestBlockhashAndContext()
    const [sig] = await signAndSendTransactions([tx], context.slot)
    const [failed] = await afterSend('swap', [sig], [1], bh)
    void q.refetch()
    if (failed) throw new Error(`Swap did not go through (${failed.error}). Signature ${ellipsify(sig, 6)}`)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    return `Sold ${p.symbol} for ${to}. Signature ${ellipsify(sig, 6)}`
  }

  async function mintTestBags() {
    if (!owner) throw new Error('Connect a wallet first')
    const balance = await connection.getBalance(owner)
    if (balance < 0.05 * LAMPORTS_PER_SOL)
      throw new Error('Need about 0.05 devnet SOL. Tap "Request devnet airdrop" first.')
    const rent = await connection.getMinimumBalanceForRentExemption(MINT_SIZE)
    const groups = await testBagGroups(owner, Date.now().toString(36), rent)
    const { context, value: bh } = await connection.getLatestBlockhashAndContext()
    const sigs = await signAndSendTransactions(packTransactions(groups, owner, bh.blockhash), context.slot)
    const failed = await afterSend(
      'mint-test-bags',
      sigs,
      groups.map((g) => g.length),
      bh,
    )
    await q.refetch()
    if (failed.length)
      throw new Error(`${failed.length} of ${sigs.length} mint transactions failed. Refresh and check.`)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    return `Minted 10 test bags in ${sigs.length} transactions. Select them below and burn & close.`
  }

  async function airdrop() {
    if (!owner) throw new Error('Connect a wallet first')
    try {
      const sig = await connection.requestAirdrop(owner, LAMPORTS_PER_SOL)
      const bh = await connection.getLatestBlockhash()
      await connection.confirmTransaction({ signature: sig, ...bh }, 'confirmed')
      await addReceipts([
        { signature: sig, network: 'devnet', kind: 'airdrop', accounts: 0, at: new Date().toISOString() },
      ])
      return 'Airdropped 1 devnet SOL.'
    } catch (e) {
      void Linking.openURL('https://faucet.solana.com')
      // The RPC faucet's raw JSON error means nothing to a user; the web faucet is the fix either way.
      throw new Error('The devnet faucet is closed or busy. Opening faucet.solana.com: paste your address there, then come back.')
    }
  }

  return (
    <View style={appStyles.screen}>
      <ScrollView
        contentContainerStyle={appStyles.scroll}
        refreshControl={
          <RefreshControl refreshing={q.isFetching} onRefresh={() => void q.refetch()} tintColor={colors.text} />
        }
      >
        {source === 'sample' ? (
          <View style={appStyles.banner}>
            <Text style={[appStyles.text, { color: colors.warn }]}>
              Sample data, not real results.{' '}
              {data?.sample_note ?? 'The backend could not be reached, so these rows are not a real wallet.'}
            </Text>
          </View>
        ) : null}
        {source === 'chain' ? (
          <View style={appStyles.banner}>
            <Text style={[appStyles.text, { color: colors.warn }]}>
              Backend unreachable: read straight from chain, no market data.
            </Text>
          </View>
        ) : null}
        {mode === 'wallet' && !account ? (
          <Text style={appStyles.textDanger}>Wallet not connected. Go back and connect.</Text>
        ) : null}
        {q.isLoading ? <Text style={appStyles.muted}>Reading wallet...</Text> : null}
        {q.error ? <Text style={appStyles.textDanger}>{String(q.error)}</Text> : null}

        {data ? (
          <>
            <View style={appStyles.card}>
              <Text style={appStyles.muted}>Estimated unrealised loss (bags with known cost)</Text>
              <Text style={[appStyles.big, !loss && { color: colors.text }]} accessibilityRole="header">
                {loss == null ? 'Unknown' : formatUsd(loss)}
              </Text>
              <Text style={appStyles.muted}>
                Estimate from CoinGecko data. Not tax or financial advice.
                {coverage.unknown ? ` ${coverage.unknown} of ${coverage.held} tokens have unknown cost.` : ''}
              </Text>
              <Text style={appStyles.text}>
                Rent you can reclaim:{' '}
                <Text style={{ fontWeight: '800' }}>{data.summary.rent_reclaimable_sol.toFixed(4)} SOL</Text>
              </Text>
              {source !== 'sample' && mode !== 'demo' ? (
                <Btn
                  title={mode === 'wallet' ? 'Share my autopsy' : 'Share this autopsy'}
                  kind="ghost"
                  onPress={() =>
                    void run('Share', async () => {
                      await Share.share({ message: shareText(data, rows, mode === 'wallet') })
                    })
                  }
                />
              ) : null}
              <SeekerBadge address={wallet} network={network} />
              <Text style={appStyles.muted}>
                {ellipsify(data.wallet, 6)} on {data.network} · worth {formatUsd(data.summary.value_now_usd)} now
                {data.summary.cost_basis_usd != null ? ` · cost ${formatUsd(data.summary.cost_basis_usd)}` : ''}
              </Text>
              {data.summary.hidden_positions ? (
                <Text style={appStyles.muted}>
                  Showing the top {data.summary.positions}; {data.summary.hidden_positions} smaller positions are not
                  shown or counted.
                </Text>
              ) : null}
              {(data.warnings ?? []).map((w) => (
                <Text key={w} style={[appStyles.text, { color: colors.warn }]}>
                  {w}
                </Text>
              ))}
            </View>

            {canAct && network === 'devnet' ? (
              <View style={appStyles.card}>
                <Text style={appStyles.h2}>Devnet test kit</Text>
                <Btn
                  title="Request devnet airdrop (1 SOL)"
                  kind="ghost"
                  busy={busy === 'Airdrop'}
                  onPress={() => void run('Airdrop', airdrop)}
                />
                <Btn
                  title="Mint me 10 test bags"
                  busy={busy === 'Mint test bags'}
                  onPress={() => void run('Mint test bags', mintTestBags)}
                />
              </View>
            ) : null}
            {!canAct && data ? (
              <Text style={appStyles.muted}>
                {source === 'sample' || mode === 'demo'
                  ? 'Demo view: actions are off.'
                  : 'Read-only view. Connect this wallet to act on it.'}
              </Text>
            ) : null}
            <StatusLine status={status} />

            {rows.map((p) => (
              <PositionRow
                key={p.token_account}
                p={p}
                network={network}
                canAct={canAct}
                selected={selected.has(p.token_account)}
                onToggle={() => toggle(p)}
                onSell={() => chooseSell(p)}
                selling={busy === 'Sell'}
              />
            ))}
            {!rows.length ? <Text style={appStyles.muted}>No token accounts left. Clean wallet.</Text> : null}
            {source === 'api' ? <Attribution /> : null}
            {source === 'sample' ? <Text style={appStyles.muted}>Sample data, not real results</Text> : null}
          </>
        ) : null}
      </ScrollView>

      {canAct && selectedRows.length ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24 }}>
          <Btn
            kind="danger"
            title={`Burn & close ${selectedRows.length} account${selectedRows.length > 1 ? 's' : ''}`}
            busy={busy === 'Burn & close'}
            onPress={burnSelected}
          />
        </View>
      ) : null}
    </View>
  )
}

function PositionRow({
  p,
  network,
  canAct,
  selected,
  onToggle,
  onSell,
  selling,
}: {
  p: Position
  network: Network
  canAct: boolean
  selected: boolean
  onToggle: () => void
  onSell: () => void
  selling: boolean
}) {
  const selectable = canAct && isBurnable(p)
  return (
    <Pressable
      accessibilityRole={selectable ? 'checkbox' : undefined}
      accessibilityState={selectable ? { checked: selected } : undefined}
      disabled={!selectable}
      onPress={onToggle}
      style={[appStyles.card, selected && { borderColor: colors.danger }]}
    >
      <View style={appStyles.row}>
        {p.image ? (
          <Image
            source={p.image}
            style={{ width: 36, height: 36, borderRadius: 18 }}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: colors.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={appStyles.muted}>{p.symbol.slice(0, 2)}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={appStyles.h2}>{p.symbol}</Text>
          <Text style={appStyles.muted} numberOfLines={1}>
            {p.name}
          </Text>
        </View>
        <Chip verdict={p.verdict} />
        {selectable ? (
          <Text style={{ color: selected ? colors.danger : colors.muted, fontSize: 20 }}>{selected ? '☑' : '☐'}</Text>
        ) : null}
      </View>
      <Text style={appStyles.text}>
        Now {formatUsd(p.value_usd)} · cost {formatUsd(p.cost_basis_usd)}
        {p.cost_basis_usd != null ? ` (${basisTag(p)})` : ''}
        {p.unrealized_pnl_usd != null ? (
          <Text style={p.unrealized_pnl_usd < 0 ? appStyles.textDanger : appStyles.textSuccess}>
            {' '}
            ({formatUsd(p.unrealized_pnl_usd)})
          </Text>
        ) : null}
      </Text>
      {reserveLine(p) ? <Text style={appStyles.muted}>{reserveLine(p)}</Text> : null}
      {p.reasons.map((r) => (
        <Text key={r} style={appStyles.muted}>
          · {r}
        </Text>
      ))}
      {p.frozen ? <Text style={appStyles.muted}>Frozen by issuer: cannot be burned or closed.</Text> : null}
      {p.close_blocked_reason ? <Text style={appStyles.muted}>Cannot close yet: {p.close_blocked_reason}.</Text> : null}
      {p.verdict === 'SELL' && canAct ? (
        network === 'mainnet' ? (
          <Btn title="Sell (Jupiter)" kind="ghost" busy={selling} onPress={onSell} />
        ) : (
          <>
            <Btn title="Sell (Jupiter)" kind="ghost" disabled onPress={() => {}} />
            <Text style={appStyles.muted}>Selling is mainnet only: Jupiter has no devnet liquidity.</Text>
          </>
        )
      ) : null}
    </Pressable>
  )
}

/** api -> chain (wallets only) -> bundled sample, each labelled by source. */
async function load(
  wallet: string | null,
  network: Network,
  connection: import('@solana/web3.js').Connection,
  fresh = false,
): Promise<{ data: PositionsResponse; source: DataSource }> {
  if (!wallet) {
    try {
      const data = await fetchDemo()
      return { data, source: data.sample_data ? 'sample' : 'api' }
    } catch {
      return { data: SAMPLE, source: 'sample' }
    }
  }
  try {
    return { data: await fetchPositions(wallet, network, fresh), source: 'api' }
  } catch {
    try {
      return { data: await positionsFromChain(connection, new PublicKey(wallet), network), source: 'chain' }
    } catch {
      return { data: SAMPLE, source: 'sample' }
    }
  }
}
