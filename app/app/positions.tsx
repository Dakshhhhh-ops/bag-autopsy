import { useMemo, useState } from 'react'
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { Image } from 'expo-image'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import { MINT_SIZE } from '@solana/spl-token'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors } from '@/constants/app-styles'
import { useNetwork } from '@/features/network/use-network'
import { Attribution, Btn, Chip, StatusLine, useAction } from '@/components/ui'
import { fetchDemo, fetchPositions } from '@/lib/api'
import { closedAccounts, loadCloseTargets, positionsFromChain } from '@/lib/chain'
import { PAIRS_PER_TX, buildBurnCloseTransactions, chunk, packTransactions } from '@/lib/burn'
import { testBagGroups } from '@/lib/test-bags'
import { quoteToUsdc, swapTransaction, usdcOut } from '@/lib/jupiter'
import { addReceipts } from '@/lib/receipts'
import { Receipt } from '@/lib/csv'
import { deadBagLoss, formatUsd, isBurnable, needsValueConfirm } from '@/lib/summary'
import { DataSource, Network, Position, PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'
import { ellipsify } from '@/utils/ellipsify'

const SAMPLE = sample as PositionsResponse

export default function PositionsScreen() {
  const { mode, address } = useLocalSearchParams<{ mode: 'wallet' | 'xray' | 'demo'; address?: string }>()
  const { account, connection, signAndSendTransactions } = useMobileWallet()
  const { network } = useNetwork()
  const wallet = mode === 'demo' ? null : mode === 'wallet' ? (account?.address.toBase58() ?? null) : (address ?? null)

  const q = useQuery({
    queryKey: ['positions', mode, wallet, network],
    queryFn: () => load(wallet, network, connection),
  })
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const { busy, status, run } = useAction()

  const data = q.data?.data
  const source = q.data?.source
  const rows = useMemo(() => (data?.positions ?? []).filter((p) => !hidden.has(p.token_account)), [data, hidden])
  const owner = account?.publicKey
  // Only the connected wallet's own, real rows can be acted on.
  const canAct = !!owner && source !== 'sample' && wallet === owner.toBase58() && data?.network === network
  const loss = deadBagLoss(rows)

  function toggle(p: Position) {
    const next = new Set(selected)
    if (next.has(p.token_account)) {
      next.delete(p.token_account)
      return setSelected(next)
    }
    const add = () => setSelected(new Set(next).add(p.token_account))
    if (!needsValueConfirm(p)) return add()
    Alert.alert(
      `${p.symbol} is still worth ${formatUsd(p.value_usd)}`,
      'Burning destroys it for good. Select it anyway?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Yes, select', style: 'destructive', onPress: add },
      ],
    )
  }

  async function afterSend(
    kind: Receipt['kind'],
    sigs: string[],
    sizes: number[],
    blockhash: { blockhash: string; lastValidBlockHeight: number },
  ) {
    await Promise.allSettled(
      sigs.map((signature) => connection.confirmTransaction({ signature, ...blockhash }, 'confirmed')),
    )
    const at = new Date().toISOString()
    await addReceipts(sigs.map((signature, i) => ({ signature, network, kind, accounts: sizes[i] ?? 0, at })))
  }

  function burnSelected() {
    const accounts = rows
      .filter((p) => selected.has(p.token_account) && isBurnable(p))
      .map((p) => new PublicKey(p.token_account))
    Alert.alert(
      `Burn & close ${accounts.length} accounts?`,
      'Tokens are destroyed and the rent SOL comes back to you. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Burn & close', style: 'destructive', onPress: () => void run('Burn & close', () => doBurn(accounts)) },
      ],
    )
  }

  async function doBurn(accounts: PublicKey[]) {
    if (!owner) throw new Error('Connect a wallet first')
    const { targets, skipped } = await loadCloseTargets(connection, owner, accounts)
    if (!targets.length) throw new Error(`Nothing closable (${skipped.map((s) => s.reason).join(', ')})`)
    const { context, value: bh } = await connection.getLatestBlockhashAndContext()
    const txs = buildBurnCloseTransactions(targets, owner, bh.blockhash)
    let sigs: string[] = []
    let sendError: unknown = null
    try {
      sigs = await signAndSendTransactions(txs, context.slot)
    } catch (e) {
      sendError = e // never auto-retry; whatever landed is read back from chain below
    }
    await afterSend(
      'burn-close',
      sigs,
      chunk(targets, PAIRS_PER_TX).map((b) => b.length),
      bh,
    )
    const closed = await closedAccounts(
      connection,
      targets.map((t) => t.tokenAccount),
    )
    setHidden(new Set([...hidden, ...closed]))
    setSelected(new Set())
    void q.refetch()
    if (closed.size) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    const parts = [`Closed ${closed.size} of ${targets.length} accounts on chain.`]
    if (skipped.length)
      parts.push(`Skipped ${skipped.length}: ${[...new Set(skipped.map((s) => s.reason))].join(', ')}.`)
    if (sendError)
      parts.push(
        `Wallet reported: ${sendError instanceof Error ? sendError.message : String(sendError)}. Review before trying again.`,
      )
    if (!closed.size && sendError) throw new Error(parts.join(' '))
    return parts.join(' ')
  }

  async function sell(p: Position) {
    if (!owner) throw new Error('Connect a wallet first')
    const { targets, skipped } = await loadCloseTargets(connection, owner, [new PublicKey(p.token_account)])
    if (!targets.length) throw new Error(skipped[0]?.reason ?? 'Account not found')
    const t = targets[0]
    if (t.rawAmount === 0n) throw new Error('Nothing to sell, balance is 0')
    const quote = await quoteToUsdc(t.mint.toBase58(), t.rawAmount)
    const ok = await new Promise<boolean>((resolve) =>
      Alert.alert(
        `Sell ${p.symbol} for ~${formatUsd(usdcOut(quote))} USDC?`,
        `Route by Jupiter, price impact ${(Number(quote.priceImpactPct) * 100).toFixed(2)}%, max slippage 1%.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Sell', onPress: () => resolve(true) },
        ],
      ),
    )
    if (!ok) return
    const tx = await swapTransaction(quote, owner.toBase58())
    const { context, value: bh } = await connection.getLatestBlockhashAndContext()
    const [sig] = await signAndSendTransactions([tx], context.slot)
    await afterSend('swap', [sig], [1], bh)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    void q.refetch()
    return `Sold ${p.symbol}. Signature ${ellipsify(sig, 6)}`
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
    await afterSend(
      'mint-test-bags',
      sigs,
      groups.map((g) => g.length),
      bh,
    )
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    await q.refetch()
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
      throw new Error(
        `Devnet faucet refused (${e instanceof Error ? e.message : 'rate limited'}). Opened faucet.solana.com instead.`,
      )
    }
  }

  const selectedRows = rows.filter((p) => selected.has(p.token_account))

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
              <Text style={appStyles.muted}>Unrealised loss on dead bags</Text>
              <Text style={[appStyles.big, loss === 0 && { color: colors.text }]} accessibilityRole="header">
                {formatUsd(loss)}
              </Text>
              <Text style={appStyles.text}>
                Rent you can reclaim:{' '}
                <Text style={{ fontWeight: '800' }}>{data.summary.rent_reclaimable_sol.toFixed(4)} SOL</Text>
              </Text>
              <Text style={appStyles.muted}>
                {ellipsify(data.wallet, 6)} on {data.network} · worth {formatUsd(data.summary.value_now_usd)} now
                {data.summary.cost_basis_usd != null ? ` · cost ${formatUsd(data.summary.cost_basis_usd)}` : ''}
              </Text>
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
                onSell={() => void run('Sell', () => sell(p))}
                selling={busy === 'Sell'}
              />
            ))}
            {!rows.length ? <Text style={appStyles.muted}>No token accounts left. Clean wallet.</Text> : null}
            {source !== 'chain' ? <Attribution /> : null}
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
        {p.unrealized_pnl_usd != null ? (
          <Text style={p.unrealized_pnl_usd < 0 ? appStyles.textDanger : appStyles.textSuccess}>
            {' '}
            ({formatUsd(p.unrealized_pnl_usd)})
          </Text>
        ) : null}
      </Text>
      {p.reasons.map((r) => (
        <Text key={r} style={appStyles.muted}>
          · {r}
        </Text>
      ))}
      {p.frozen ? <Text style={appStyles.muted}>Frozen by issuer: cannot be burned or closed.</Text> : null}
      {p.verdict === 'SELL' && canAct ? (
        network === 'mainnet' ? (
          <Btn title="Sell to USDC (Jupiter)" kind="ghost" busy={selling} onPress={onSell} />
        ) : (
          <>
            <Btn title="Sell to USDC (Jupiter)" kind="ghost" disabled onPress={() => {}} />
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
    return { data: await fetchPositions(wallet, network), source: 'api' }
  } catch {
    try {
      return { data: await positionsFromChain(connection, new PublicKey(wallet), network), source: 'chain' }
    } catch {
      return { data: SAMPLE, source: 'sample' }
    }
  }
}
