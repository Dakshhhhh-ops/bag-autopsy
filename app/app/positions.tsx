import { ComponentRef, ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Image } from 'expo-image'
import Clipboard from '@react-native-clipboard/clipboard'
import * as Haptics from 'expo-haptics'
import * as Sharing from 'expo-sharing'
import { captureRef } from 'react-native-view-shot'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import { MINT_SIZE } from '@solana/spl-token'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { appStyles, colors, elevation, fonts, radii, space, type, verdictColor } from '@/constants/app-styles'
import { useNetwork } from '@/features/network/use-network'
import { Attribution, Banner, Btn, Chip, Dot, Link, StatusLine, useAction } from '@/components/ui'
import { SAMPLE } from '@/lib/api'
import { load } from '@/lib/load'
import {
  closedAccounts,
  confirmSignatures,
  landedBurnSignatures,
  loadCloseTargets,
  planBurn,
  TxResult,
} from '@/lib/chain'
import { MAX_BURN_SELECTION, batchTransactions, packTransactions, recoveredLamports } from '@/lib/burn'
import { testBagGroups } from '@/lib/test-bags'
import {
  SELL_TARGETS,
  SellTarget,
  assertPriceImpact,
  assertRequoteNotWorse,
  assertSellable,
  assertSwapSafe,
  assertSwapTx,
  quoteClock,
  outUi,
  quoteSwap,
  swapTransaction,
} from '@/lib/jupiter'
import { markSeekerAssets } from '@/lib/seeker'
import { SeekerBadge, useSgtMints } from '@/components/seeker-badge'
import { ToeTagCard } from '@/components/toe-tag-card'
import { addReceipts } from '@/lib/receipts'
import { Receipt, solscanTxUrl } from '@/lib/csv'
import { walletErrorMessage } from '@/lib/wallet-errors'
import { formatError } from '@/utils/format-error'
import {
  airdropLedger,
  accountsText,
  airdropLedgerText,
  autopsyMessage,
  burnBatchText,
  canAddToSelection,
  chipVerdict,
  costCoverage,
  demoBanner,
  keepDots,
  exitCostLine,
  formatSol,
  formatUsd,
  isBurnable,
  isStuck,
  needsValueConfirm,
  pnlBreakdown,
  pnlHero,
  rentHeroLine,
  signatureFrom,
  signatureText,
  signedShareText,
  sinceLanded,
  valueConfirmTitle,
} from '@/lib/summary'
import { LOADING_LINES, burnResultLine, deadBagsToSelect, deadRentLamports, rentLamports, rowLines } from '@/lib/ui'
import { Network, Position } from '@/lib/types'
import { ellipsify } from '@/utils/ellipsify'

const sol = (lamports: number) => formatSol(lamports / LAMPORTS_PER_SOL)
type BurnResult = { lamports: number; closed: number; txs: TxResult[]; network: Network }

export default function PositionsScreen() {
  const { mode, address } = useLocalSearchParams<{ mode: 'wallet' | 'xray' | 'demo'; address?: string }>()
  const { account, connection, signAndSendTransactions, signMessages } = useMobileWallet()
  const { network } = useNetwork()
  const wallet =
    mode === 'demo' ? null : mode === 'wallet' ? (account?.publicKey.toBase58() ?? null) : (address ?? null)

  const queryKey = ['positions', mode, wallet, network]
  // fresh=1 skips the backend cache and costs more rate limit: only a pull or the reload after a sell, burn or mint
  // sets it; automatic retries never do
  const freshNext = useRef(false)
  const q = useQuery({
    queryKey,
    queryFn: () => {
      const fresh = freshNext.current
      freshNext.current = false
      return load(wallet, network, connection, fresh)
    },
    // the demo shows its bundled copy at once, then swaps in /demo when it answers
    placeholderData: mode === 'demo' ? { data: SAMPLE, source: 'sample' as const } : undefined,
    // a wallet or X-ray report never loads the demo just because no address is known yet
    enabled: mode === 'demo' || !!wallet,
  })
  const refetchFresh = () => {
    freshNext.current = true
    return q.refetch()
  }
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const { busy, status, setStatus, run } = useAction(network)
  const [burnResult, setBurnResult] = useState<BurnResult | null>(null)
  // toe tag: the share card, optionally signed by the connected wallet
  const [tagOpen, setTagOpen] = useState(false)
  const [signed, setSigned] = useState<{ by: string; sig: string } | null>(null)
  const [cardWidth, setCardWidth] = useState(0)
  const cardRef = useRef<ComponentRef<typeof View>>(null)
  const router = useRouter()
  const insets = useSafeAreaInsets()
  // loading copy moves on every 4s and stops on the last line
  const [loadStep, setLoadStep] = useState(0)
  useEffect(() => {
    if (!q.isLoading) return
    const id = setInterval(() => setLoadStep((s) => Math.min(s + 1, LOADING_LINES.length - 1)), 4000)
    return () => {
      clearInterval(id)
      setLoadStep(0)
    }
  }, [q.isLoading])

  const data = q.data?.data
  const source = q.data?.source
  const busy429 = q.data?.reason === 'busy'
  // A wallet report that fell back to the demo (network down right after the wallet app): try again by
  // itself once the app is in front, and once after a few seconds. Pull to refresh still works.
  const fellBack = mode !== 'demo' && !!wallet && (source === 'sample' || source === 'chain')
  useEffect(() => {
    if (!fellBack) return
    const retry = () => void q.refetch()
    const timer = setTimeout(retry, 4000)
    const sub = AppState.addEventListener('change', (s) => s === 'active' && retry())
    return () => {
      clearTimeout(timer)
      sub.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fellBack])
  // First tap on a big wallet: airdrop values that timed out are filled in by the backend's background lookups,
  // so reload once (not fresh) after 6 s. At most once per wallet and network on this screen.
  const refilled = useRef<string | null>(null)
  const timedOut = source === 'api' && !!data?.positions.some((p) => p.basis_note === 'timed_out')
  useEffect(() => {
    const key = `${wallet}:${network}`
    if (!timedOut || refilled.current === key) return
    refilled.current = key
    const timer = setTimeout(() => void q.refetch(), 6000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timedOut, wallet, network])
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
  const hero = pnlHero(pnlBreakdown(rows))
  const coverage = costCoverage(rows)
  const ledger = airdropLedger(rows)

  // base lets selectDead chain several toggles in one render; returns the set it committed (or the unchanged one)
  function toggle(p: Position, base: Set<string> = selected): Set<string> {
    const next = new Set(base)
    if (next.has(p.token_account)) {
      next.delete(p.token_account)
      setSelected(next)
      return next
    }
    if (!canAddToSelection(next, rows)) {
      Alert.alert(`${MAX_BURN_SELECTION} accounts max`, 'Burn & close these first, then select more.')
      return next
    }
    const added = new Set(next).add(p.token_account)
    const add = () => setSelected(added)
    if (!needsValueConfirm(p)) {
      add()
      return added
    }
    Alert.alert(valueConfirmTitle(p), 'Burning destroys it for good. Select it anyway?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes, select', style: 'destructive', onPress: add },
    ])
    return next
  }

  function selectDead() {
    let cur = selected
    for (const p of deadBagsToSelect(rows, selected)) {
      if (!canAddToSelection(cur, rows)) break
      cur = toggle(p, cur)
    }
  }

  async function saveReceipts(
    kind: Receipt['kind'],
    results: TxResult[],
    sizes: number[],
    extra: Partial<Receipt>[] = [],
  ) {
    const at = new Date().toISOString()
    // only transactions that confirmed without error become receipts
    await addReceipts(
      results.flatMap((r, i) =>
        r.error ? [] : [{ signature: r.signature, network, kind, accounts: sizes[i] ?? 0, at, ...extra[i] }],
      ),
    )
    return results.filter((r) => r.error)
  }

  async function afterSend(
    kind: Receipt['kind'],
    sigs: string[],
    sizes: number[],
    blockhash: { blockhash: string; lastValidBlockHeight: number },
    extra: Partial<Receipt>[] = [],
  ) {
    return saveReceipts(kind, await confirmSignatures(connection, sigs, blockhash), sizes, extra)
  }

  // no market data on mainnet: close empty accounts only, never burn a balance
  const closeOnly = source === 'chain' && network === 'mainnet'

  function burnSelected() {
    const picked = selectedRows
    Alert.alert(
      `Burn & close ${accountsText(picked.length)}?`,
      `${burnBatchText(picked, closeOnly)}\nMints: ${picked.map((p) => ellipsify(p.mint, 4, '…')).join(', ')}\n\nTokens are destroyed and the rent SOL comes back to you. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Burn & close', style: 'destructive', onPress: () => void run('Burn & close', () => doBurn(picked)) },
      ],
    )
  }

  async function doBurn(picked: Position[]) {
    if (!owner) throw new Error('Connect a wallet first')
    const allowBurn = !closeOnly
    // planBurn simulates with replaceRecentBlockhash, so any well-formed hash does; the real one is fetched just before signing
    const { batches, skipped } = await planBurn(connection, owner, picked, allowBurn, PublicKey.default.toBase58())
    const targets = batches.flat()
    if (!targets.length) throw new Error(`Nothing closable (${[...new Set(skipped.map((s) => s.reason))].join(', ')})`)
    const accounts = targets.map((t) => t.tokenAccount)
    const { context, value: bh } = await connection.getLatestBlockhashAndContext()
    let sigs: string[] = []
    let sendError: unknown = null
    setStatus({ ok: true, text: `Approve ${batches.length} transaction(s) in your wallet` })
    try {
      sigs = await signAndSendTransactions(batchTransactions(batches, owner, bh.blockhash), context.slot)
    } catch (e) {
      sendError = e // never auto-retry; whatever landed is read back from chain below
    }
    setStatus({ ok: true, text: 'Confirming…' })
    let results: TxResult[]
    let closed: Set<string>
    let sizes: number[]
    let lamports: number[]
    if (!sendError) {
      // confirm first, so the read-back sees the closes
      results = await confirmSignatures(connection, sigs, bh)
      closed = await closedAccounts(connection, accounts)
      sizes = batches.map((b) => b.length)
      lamports = batches.map((b) => recoveredLamports(b, closed, 1))
    } else {
      // anything approved may still be landing: re-read every 2s (up to ~20s) until the closed set stops changing
      closed = await closedAccounts(connection, accounts)
      for (let i = 0; i < 10 && closed.size < accounts.length; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        const next = await closedAccounts(connection, accounts)
        if (next.size === closed.size) break
        closed = next
      }
      const landed = await landedBurnSignatures(connection, batches, closed)
      results = await confirmSignatures(
        connection,
        landed.map((l) => l.signature),
        bh,
      )
      sizes = landed.map((l) => l.accounts)
      lamports = landed.map((l) => l.lamports)
    }
    const wallet = owner.toBase58()
    const failed = await saveReceipts(
      'burn-close',
      results,
      sizes,
      lamports.map((l) => ({ lamports: l, wallet })),
    )
    setHidden((h) => new Set([...h, ...closed]))
    setSelected(new Set())
    void refetchFresh()
    const back = recoveredLamports(targets, closed, results.length)
    if (closed.size) {
      setBurnResult({ lamports: back, closed: closed.size, txs: results, network })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    }
    // a plain decline with nothing landed: let useAction turn the wallet error into its plain message
    if (sendError && !closed.size && !results.length) throw sendError
    const parts = [`Closed ${accountsText(closed.size)} · +${sol(back)} SOL back.`]
    if (closed.size < targets.length) parts.push(`${targets.length - closed.size} still open.`)
    if (skipped.length)
      parts.push(`Skipped ${skipped.length}: ${[...new Set(skipped.map((s) => s.reason))].join(', ')}.`)
    if (failed.length) parts.push(`${failed.length} transaction(s) failed: ${failed.map((f) => f.error).join('; ')}.`)
    if (sendError)
      parts.push(
        `Wallet reported: ${walletErrorMessage(sendError, network) ?? formatError(sendError)} Review before trying again.`,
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
    let quote = await quoteSwap(t.mint.toBase58(), SELL_TARGETS[to].mint, t.rawAmount)
    const isStale = quoteClock()
    assertPriceImpact(quote)
    const out = outUi(quote, to)
    const shown =
      to === 'USDC'
        ? formatUsd(out)
        : `${out.toLocaleString('en-US', { maximumFractionDigits: 2 })}${p.value_usd != null ? ` (~${formatUsd(p.value_usd)})` : ''}`
    const ok = await new Promise<boolean>((resolve) =>
      Alert.alert(
        `Sell ${p.symbol} for ~${shown} ${to}?`,
        `Mint ${ellipsify(t.mint.toBase58(), 4, '…')}. Route by Jupiter, price impact ${(Number(quote.priceImpactPct) * 100).toFixed(2)}%, max slippage 1%.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Sell', onPress: () => resolve(true) },
        ],
      ),
    )
    if (!ok) return
    // the user sat on the dialog: price may have moved, so quote and check impact again
    if (isStale()) {
      const fresh = await quoteSwap(t.mint.toBase58(), SELL_TARGETS[to].mint, t.rawAmount)
      assertPriceImpact(fresh)
      assertRequoteNotWorse(quote, fresh)
      quote = fresh
    }
    const { tx, lastValidBlockHeight } = await swapTransaction(quote, owner.toBase58())
    assertSwapTx(tx, owner, network)
    await assertSwapSafe(connection, tx, owner, quote)
    const { context } = await connection.getLatestBlockhashAndContext()
    const [sig] = await signAndSendTransactions([tx], context.slot)
    // Jupiter set the blockhash, so confirm against its expiry, not a fresh one
    const [failed] = await afterSend(
      'swap',
      [sig],
      [1],
      { blockhash: tx.message.recentBlockhash, lastValidBlockHeight },
      [{ to, wallet: owner.toBase58() }],
    )
    void refetchFresh()
    if (failed) throw new Error(`Swap did not go through (${failed.error}). Signature ${ellipsify(sig, 6)}`)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    const left = await connection
      .getTokenAccountBalance(t.tokenAccount)
      .then((r) => r.value.amount)
      .catch(() => null)
    if (left === '0')
      // the close goes through doBurn, so every burn guard (re-read, planBurn simulation) still applies
      Alert.alert('Close the empty account and get ~0.002 SOL back?', `${p.symbol} is now empty.`, [
        { text: 'Not now', style: 'cancel' },
        { text: 'Close it', onPress: () => void run('Burn & close', () => doBurn([{ ...p, raw_amount: '0' }])) },
      ])
    return `Sold ${p.symbol} for ${to}. Signature ${ellipsify(sig, 6)}`
  }

  function openTag() {
    setSigned(null) // a signature belongs to the report it was made for
    setTagOpen(true)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
  }

  async function signTag() {
    if (!data) return
    const bytes = new TextEncoder().encode(autopsyMessage(data, rows))
    let signed: Uint8Array
    try {
      signed = await signMessages(bytes)
    } catch {
      setStatus({ ok: false, text: 'Not signed. You can still share it unsigned.', action: 'Sign' })
      return
    }
    const sig = signatureFrom(signed, bytes.length)
    setSigned({ by: data.wallet, sig: signatureText(sig) })
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    return 'Signed by your wallet. Nothing was sent and no SOL was spent.'
  }

  async function shareTag() {
    if (!data) return
    const text = () => Share.share({ message: signedShareText(data, rows, mode === 'wallet', signed) })
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' })
      if (await Sharing.isAvailableAsync())
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your bag autopsy' })
      else await text()
    } catch {
      await text() // no image (capture or share sheet failed): the text version still goes out
    }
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
    freshNext.current = true
    await q.refetch()
    if (failed.length)
      throw new Error(`${failed.length} of ${sigs.length} mint transactions failed. Refresh and check.`)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    return `Minted 10 test bags in ${sigs.length} transactions. Select them above and burn & close.`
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
    } catch {
      // Copy first so the address is on the clipboard when the browser opens.
      Clipboard.setString(owner.toBase58())
      void Linking.openURL('https://faucet.solana.com')
      // The RPC faucet's raw JSON error means nothing to a user; the web faucet is the fix either way.
      throw new Error(
        'Devnet faucet is busy. Your address is copied: paste it on faucet.solana.com, then come back and pull to refresh.',
      )
    }
  }

  const isDemo = mode === 'demo' || source === 'sample'
  // only the connected wallet's own report can be signed (the demo and an X-ray are not yours)
  const ownReport = mode === 'wallet' && !isDemo && !!data && account?.publicKey.toBase58() === data.wallet
  const deadToSelect = deadBagsToSelect(rows, selected)
  const byVerdict = (v: Position['verdict']) => rows.filter((p) => p.verdict === v)
  const rowProps = (p: Position) => ({
    p,
    network: mode === 'demo' && data ? data.network : network,
    canAct,
    selected: selected.has(p.token_account),
    onToggle: () => void toggle(p),
    onSell: () => chooseSell(p),
    selling: busy === 'Sell',
  })
  const burnSol = sol(rentLamports(selectedRows, closeOnly))
  const heroButton = isDemo ? (
    <Btn title="Demo view: actions are off." disabled onPress={() => {}} />
  ) : !canAct ? (
    <Btn title="Connect this wallet to clean it" onPress={() => router.back()} />
  ) : deadToSelect.length ? (
    <Btn title={`Select ${deadToSelect.length} dead bag${deadToSelect.length === 1 ? '' : 's'}`} onPress={selectDead} />
  ) : null
  // devnet kit results show next to the kit buttons, where the user is looking when they come back
  const kitStatus = status?.action === 'Airdrop' || status?.action === 'Mint test bags'

  return (
    <View style={appStyles.screen}>
      <ScrollView
        contentContainerStyle={[appStyles.scroll, { paddingBottom: 140 + insets.bottom }]}
        refreshControl={
          <RefreshControl
            refreshing={q.isFetching}
            onRefresh={() => void refetchFresh()}
            tintColor={colors.lamp}
            colors={[colors.tagInk]}
            progressBackgroundColor={colors.lamp}
          />
        }
      >
        {data && isDemo ? (
          <Banner>
            {mode === 'demo'
              ? ''
              : busy429
                ? 'Server busy. Showing the demo report instead: '
                : 'Could not read this wallet. Showing the demo report instead: '}
            {keepDots(demoBanner(data, source === 'sample'))}
          </Banner>
        ) : null}
        {source === 'chain' ? (
          <Banner>
            {busy429
              ? 'Server busy, showing on-chain data only. Pull to try again.'
              : 'Backend unreachable: read straight from chain, no market data.'}
          </Banner>
        ) : null}
        {mode === 'wallet' && !account ? (
          <Banner tone="danger">Wallet not connected. Go back and connect.</Banner>
        ) : null}
        {burnResult ? (
          <View style={appStyles.hero}>
            <Text
              style={[appStyles.big, { color: colors.success }]}
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              +{sol(burnResult.lamports)} SOL back
            </Text>
            <Text style={appStyles.text}>{burnResultLine(burnResult.closed, burnResult.txs)}</Text>
            <View style={[appStyles.divider, { marginVertical: space.xxs }]} />
            {burnResult.txs.map((r) => (
              <View key={r.signature} style={[appStyles.row, { minHeight: 44 }]}>
                <Dot color={r.error ? colors.danger : colors.success} />
                <Link url={solscanTxUrl(r.signature, burnResult.network)}>
                  {ellipsify(r.signature, 6)} · {r.error ? 'failed' : 'confirmed'}
                </Link>
              </View>
            ))}
            <Btn
              title="Share"
              kind="ghost"
              onPress={() => {
                const tx = burnResult.txs.find((r) => !r.error)
                void Share.share({
                  message:
                    `Bag Autopsy reclaimed ${sol(burnResult.lamports)} SOL from ${burnResult.closed} dead bag${burnResult.closed === 1 ? '' : 's'} on Solana. ${
                      tx ? solscanTxUrl(tx.signature, burnResult.network) : ''
                    }`.trim(),
                })
              }}
            />
          </View>
        ) : null}

        {q.isLoading ? (
          <>
            <View style={[appStyles.hero, { height: 220 }]}>
              <View style={{ width: '62%', height: 48, borderRadius: radii.s, backgroundColor: colors.raised }} />
              <View style={{ width: '80%', height: 14, borderRadius: 4, backgroundColor: colors.raised }} />
              <View style={{ width: '50%', height: 14, borderRadius: 4, backgroundColor: colors.raised }} />
            </View>
            <View style={appStyles.sheet}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={[styles.row, i ? styles.rowDivider : null, { height: 80 }]}>
                  <View style={appStyles.row}>
                    <View style={[styles.logo, { backgroundColor: colors.raised }]} />
                    <View style={{ width: '40%', height: 14, borderRadius: 4, backgroundColor: colors.raised }} />
                  </View>
                </View>
              ))}
            </View>
            <Text style={appStyles.label} accessibilityLiveRegion="polite">
              {LOADING_LINES[loadStep]}
            </Text>
          </>
        ) : null}
        {q.error ? (
          <View style={[appStyles.card, { borderLeftWidth: 3, borderLeftColor: colors.danger, gap: space.s }]}>
            <Text style={appStyles.h2} accessibilityRole="header">
              Could not read this wallet.
            </Text>
            <Text style={appStyles.numSmall}>{String(q.error)}</Text>
            <Btn title="Try again" onPress={() => void q.refetch()} />
          </View>
        ) : null}

        {data ? (
          <>
            <View style={appStyles.hero}>
              {hero ? (
                <>
                  <Text
                    style={[
                      appStyles.big,
                      {
                        color:
                          hero.tone === 'loss' ? colors.danger : hero.tone === 'profit' ? colors.success : colors.lamp,
                      },
                    ]}
                    accessibilityRole="header"
                    accessibilityLabel={hero.a11y}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {hero.big}
                  </Text>
                  <Text style={appStyles.text}>{hero.label}</Text>
                  {exitCostLine(data.summary) ? (
                    <Text style={appStyles.muted}>{exitCostLine(data.summary)}</Text>
                  ) : null}
                  {ledger ? <Text style={appStyles.muted}>{airdropLedgerText(ledger)}</Text> : null}
                  <View style={[appStyles.divider, { marginVertical: space.xs }]} />
                  <Text style={[appStyles.text, { fontFamily: fonts.sansSemi }]}>{rentHeroLine(data.summary)}</Text>
                  {heroButton}
                </>
              ) : (
                <>
                  <Text style={appStyles.label}>
                    {data.summary.rent_reclaimable_sol > 0 ? 'You can get back' : 'Nothing to reclaim'}
                  </Text>
                  <Text
                    style={[appStyles.big, { color: colors.success }]}
                    accessibilityRole="header"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {data.summary.rent_reclaimable_sol > 0
                      ? `${formatSol(data.summary.rent_reclaimable_sol)} SOL`
                      : 'Wallet is clean'}
                  </Text>
                  {data.summary.rent_reclaimable_sol > 0 ? (
                    <Text style={appStyles.text}>
                      from {data.summary.dead_count} dead account{data.summary.dead_count === 1 ? '' : 's'}
                    </Text>
                  ) : null}
                  {heroButton}
                  <View style={[appStyles.divider, { marginVertical: space.xs }]} />
                  {coverage.unknown ? (
                    <Text style={appStyles.text}>
                      Cost unknown for {coverage.unknown} of {coverage.held} bags with a balance
                    </Text>
                  ) : null}
                  {ledger ? <Text style={appStyles.muted}>{airdropLedgerText(ledger)}</Text> : null}
                </>
              )}
              <Text style={appStyles.muted}>
                Estimate from data provided by <Link url="https://www.coingecko.com/en/api">CoinGecko API</Link> and{' '}
                <Link url="https://www.geckoterminal.com">GeckoTerminal</Link>. Not tax or financial advice.
              </Text>
              <SeekerBadge address={wallet} network={network} />
              <Text style={appStyles.numSmall}>
                {keepDots(
                  `${ellipsify(data.wallet, 6)} on ${data.network} · worth ${formatUsd(data.summary.value_now_usd)} now` +
                    (data.summary.cost_basis_usd != null ? ` · cost ${formatUsd(data.summary.cost_basis_usd)}` : ''),
                )}
              </Text>
              {data.summary.hidden_positions ? (
                <Text style={appStyles.muted}>
                  Showing {data.summary.positions} of {data.summary.positions + data.summary.hidden_positions} token
                  accounts; the other {data.summary.hidden_positions} are not shown or counted.
                </Text>
              ) : null}
              {(data.warnings ?? []).map((w) => (
                <Text key={w} style={appStyles.muted}>
                  {w}
                </Text>
              ))}
            </View>

            <StatusLine status={kitStatus ? null : status} />

            {rows.length ? (
              <>
                <Section
                  title="Dead: close for rent"
                  verdict="BURN"
                  meta={(n) => `${n} · ~${sol(deadRentLamports(rows, closeOnly))} SOL`}
                  rows={byVerdict('BURN')}
                  render={(p) => <PositionRow key={p.token_account} {...rowProps(p)} />}
                />
                <Section
                  title="Losers you can sell"
                  verdict="SELL"
                  rows={byVerdict('SELL')}
                  render={(p) => <PositionRow key={p.token_account} {...rowProps(p)} />}
                />
                <Section
                  title="Stuck: thin or quiet pool"
                  verdict="REVIEW"
                  collapsedHint="At a loss, in a pool too thin or too quiet to sell into safely. Tap to see them."
                  rows={byVerdict('REVIEW').filter(isStuck)}
                  render={(p) => <PositionRow key={p.token_account} {...rowProps(p)} />}
                />
                <Section
                  title="Needs a look"
                  verdict="REVIEW"
                  collapsedHint="Some data is missing, so we will not guess. Tap to see them."
                  rows={byVerdict('REVIEW').filter((p) => !isStuck(p))}
                  render={(p) => <PositionRow key={p.token_account} {...rowProps(p)} />}
                />
                <Section
                  title="Keep"
                  verdict="KEEP"
                  collapsedHint="Worth holding. Tap to see them."
                  rows={byVerdict('KEEP')}
                  render={(p) => <PositionRow key={p.token_account} {...rowProps(p)} />}
                />
              </>
            ) : (
              <View style={[appStyles.card, { alignItems: 'center', paddingVertical: space.xxl, gap: space.s }]}>
                <Text style={[appStyles.title, { color: colors.success }]} accessibilityRole="header">
                  Clean wallet
                </Text>
                <Text style={[appStyles.muted, { textAlign: 'center' }]}>
                  No token accounts left. Every bit of rent is back with you.
                </Text>
              </View>
            )}

            {canAct && network === 'devnet' ? (
              <View style={[appStyles.card, { gap: space.s }]}>
                <Text style={appStyles.label} accessibilityRole="header">
                  Devnet test kit
                </Text>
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
                {kitStatus ? <StatusLine status={status} /> : null}
              </View>
            ) : null}
            <Btn
              title="Toe tag"
              label="Toe tag: share this autopsy as an image card"
              kind="ghost"
              onPress={openTag}
            />
            {source === 'api' || data.snapshot ? <Attribution /> : null}
          </>
        ) : null}
      </ScrollView>

      {data ? (
        <Modal animationType="slide" transparent={false} visible={tagOpen} onRequestClose={() => setTagOpen(false)}>
          <ScrollView
            style={appStyles.screen}
            contentContainerStyle={[
              appStyles.scroll,
              { paddingTop: space.m + insets.top, paddingBottom: space.xl + insets.bottom, gap: space.s },
            ]}
          >
            <Text style={appStyles.label} accessibilityRole="header">
              Toe tag
            </Text>
            <View onLayout={(e) => setCardWidth(e.nativeEvent.layout.width)}>
              {cardWidth ? (
                <ToeTagCard
                  ref={cardRef}
                  data={data}
                  rows={rows}
                  width={cardWidth}
                  label={demoBanner(data, source === 'sample')}
                  signed={signed}
                />
              ) : null}
            </View>
            {status?.action === 'Sign' || status?.action === 'Share' ? <StatusLine status={status} /> : null}
            {signed ? (
              <Btn
                title="Copy signature"
                label="Copy the full wallet signature to the clipboard"
                kind="ghost"
                onPress={() => {
                  Clipboard.setString(signed.sig)
                  setStatus({ ok: true, text: 'Signature copied. Nothing was sent and no SOL was spent.', action: 'Sign' })
                }}
              />
            ) : null}
            {ownReport && !signed ? (
              <Btn
                title="Sign with your wallet (free)"
                label="Sign this autopsy with your wallet. Free, not a transaction."
                kind="ghost"
                busy={busy === 'Sign'}
                onPress={() => void run('Sign', signTag)}
              />
            ) : null}
            <Btn title="Share" label="Share the toe tag image" busy={busy === 'Share'} onPress={() => void run('Share', shareTag)} />
            <Btn title="Close" kind="ghost" onPress={() => setTagOpen(false)} />
          </ScrollView>
        </Modal>
      ) : null}
      {canAct && selectedRows.length ? (
        <View style={[styles.dock, { paddingBottom: space.xl + insets.bottom }]}>
          <Btn
            kind="danger"
            title={`Burn & close ${selectedRows.length} · get ~${burnSol} SOL`}
            busy={busy === 'Burn & close'}
            onPress={burnSelected}
          />
        </View>
      ) : null}
    </View>
  )
}

function Section({
  title,
  verdict,
  rows,
  render,
  meta,
  collapsedHint,
}: {
  title: string
  verdict: Position['verdict']
  rows: Position[]
  render: (p: Position) => ReactNode
  meta?: (n: number) => string
  /** set = collapsed by default */
  collapsedHint?: string
}) {
  const [open, setOpen] = useState(!collapsedHint)
  if (!rows.length) return null
  const c = verdictColor[verdict]
  const heading = (
    <View style={[appStyles.row, { flexWrap: 'wrap', columnGap: space.xs, rowGap: 2 }]}>
      <View style={{ width: 6, height: 6, backgroundColor: c }} />
      {collapsedHint ? (
        <>
          <Text style={[appStyles.label, { color: colors.text }]}>{title}</Text>
          <Text style={[appStyles.label, { color: c }]}>{rows.length}</Text>
        </>
      ) : (
        <Text style={[appStyles.label, { color: colors.text }]}>
          {title}
          {meta ? <Text style={{ color: c }}>{keepDots(` · ${meta(rows.length)}`)}</Text> : null}
        </Text>
      )}
    </View>
  )
  return (
    <View style={{ gap: space.s }}>
      {collapsedHint ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${title}, ${rows.length}${open ? '' : `. ${collapsedHint}`}`}
          onPress={() => setOpen(!open)}
          style={({ pressed }) => [
            styles.collapsed,
            open && { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 0 },
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={[appStyles.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>{heading}</View>
            <Text style={[appStyles.label, { fontSize: 16 }]}>{open ? '−' : '+'}</Text>
          </View>
          {!open ? <Text style={appStyles.muted}>{collapsedHint}</Text> : null}
        </Pressable>
      ) : (
        <View accessibilityRole="header" accessibilityLabel={`${title}${meta ? `, ${meta(rows.length)}` : ''}`}>
          {heading}
        </View>
      )}
      {open ? (
        <View style={appStyles.sheet}>
          {rows.map((p, i) => (
            <View key={p.token_account} style={i ? styles.rowDivider : undefined}>
              {render(p)}
            </View>
          ))}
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
  // a dead logo URL falls back to the initials circle underneath
  const [logoFailed, setLogoFailed] = useState(false)
  const pnl = p.unrealized_pnl_usd
  const { detail, more } = rowLines(p)
  const [open, setOpen] = useState(false)
  return (
    <Pressable
      accessibilityRole={selectable ? 'checkbox' : undefined}
      accessibilityState={selectable ? { checked: selected } : undefined}
      accessibilityLabel={`${p.symbol}, ${chipVerdict(p)}, worth ${formatUsd(p.value_usd)}${sinceLanded(p) ? `, ${sinceLanded(p)}` : ''}${
        selectable ? (selected ? ', selected' : ', not selected') : ''
      }`}
      disabled={!selectable}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.row,
        selected && styles.rowSelected,
        pressed && selectable && { backgroundColor: colors.raised },
      ]}
    >
      <View style={appStyles.row}>
        {p.image && !logoFailed ? (
          <Image
            source={p.image}
            style={styles.logo}
            accessibilityIgnoresInvertColors
            onError={() => setLogoFailed(true)}
          />
        ) : (
          <View style={styles.logo}>
            <Text style={[appStyles.numSmall, { color: colors.steel }]}>{p.symbol.slice(0, 2)}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={appStyles.h2}>{p.symbol}</Text>
          {p.name && p.name !== p.symbol ? (
            <Text style={appStyles.muted} numberOfLines={1}>
              {p.name}
            </Text>
          ) : null}
        </View>
        <Chip verdict={chipVerdict(p)} />
        {selectable ? (
          <View style={[styles.check, selected && { borderColor: colors.danger, backgroundColor: colors.danger }]}>
            {selected ? <Text style={[type.button, { color: colors.tagInk, lineHeight: 18 }]}>✓</Text> : null}
          </View>
        ) : null}
      </View>
      <View style={[appStyles.row, { flexWrap: 'wrap', alignItems: 'baseline', paddingLeft: 48 }]}>
        <Text style={[appStyles.num, { flex: 1, minWidth: 140 }]}>
          Worth {formatUsd(p.value_usd)}
          {sinceLanded(p) ? ` · ${sinceLanded(p)}` : ''}
        </Text>
        {pnl != null ? (
          <Text style={[appStyles.num, pnl < 0 ? appStyles.textDanger : appStyles.textSuccess]}>
            {pnl > 0 ? '+' : ''}
            {formatUsd(pnl)}
          </Text>
        ) : null}
      </View>
      {detail ? <Text style={[appStyles.muted, { paddingLeft: 48 }]}>{detail}</Text> : null}
      {more.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${open ? 'Less' : 'More'} about ${p.symbol}`}
          onPress={() => setOpen(!open)}
          hitSlop={4}
          style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginLeft: 48 }}
        >
          <Text style={appStyles.label}>{open ? 'Less ▴' : 'More ▾'}</Text>
        </Pressable>
      ) : null}
      {open ? (
        <View style={styles.detail}>
          {more.map((l) => (
            <Text key={l} style={appStyles.numSmall}>
              {l}
            </Text>
          ))}
        </View>
      ) : null}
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

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.m, paddingVertical: space.m, gap: space.xs, minHeight: 72 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowSelected: {
    backgroundColor: colors.dangerWash,
    borderLeftWidth: 3,
    borderLeftColor: colors.danger,
    paddingLeft: space.m - 3,
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detail: {
    marginLeft: 48,
    backgroundColor: colors.raised,
    borderRadius: radii.s,
    padding: space.s,
    gap: space.xxs,
  },
  collapsed: {
    minHeight: 56,
    justifyContent: 'center',
    gap: space.xxs,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.l,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.m,
    paddingTop: space.s,
    paddingBottom: space.xl,
    backgroundColor: colors.bg,
    ...elevation.bar,
  },
})
