import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Image } from 'expo-image'
import { SafeAreaView } from 'react-native-safe-area-context'
import Clipboard from '@react-native-clipboard/clipboard'
import { PublicKey } from '@solana/web3.js'
import { useRouter } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles, colors, fonts, radii, space } from '@/constants/app-styles'
import { SeekerBadge } from '@/components/seeker-badge'
import { useNetwork } from '@/features/network/use-network'
import { Btn, Dot, StatusLine, useAction } from '@/components/ui'
import { ToeTag } from '@/components/toe-tag'
import { ellipsify } from '@/utils/ellipsify'
import { PositionsResponse } from '@/lib/types'
import { API_URL } from '@/lib/api'
import sample from '@/fixtures/sample.json'

// "real" only when the bundled demo is a dated snapshot; the made-up example says so
const REAL_DEMO = !!(sample as PositionsResponse).snapshot

export default function HomeScreen() {
  const router = useRouter()
  const { account, connect, disconnect } = useMobileWallet()
  const { network, networks, selectedNetwork, setSelectedNetwork } = useNetwork()
  const [address, setAddress] = useState('')
  const [addressError, setAddressError] = useState('')
  // An address has no whitespace; pasted text often carries newlines or spaces around it.
  const setAddressText = (t: string) => {
    setAddress(t.replace(/\s+/g, ''))
    setAddressError('')
  }
  const { busy, status, run } = useAction(network)
  // Render's free tier sleeps; this wakes it while the user reads the home screen. /health is not rate limited.
  useEffect(() => {
    if (API_URL) fetch(`${API_URL}/health`).catch(() => {})
  }, [])

  function xray() {
    const a = address.trim()
    try {
      new PublicKey(a)
    } catch {
      return setAddressError('That is not a valid Solana address.')
    }
    router.push({ pathname: '/positions', params: { mode: 'xray', address: a } })
  }

  // one lamp-white button per view: the demo until a wallet is connected, then the wallet's own autopsy
  const demoKind = account ? 'ghost' : 'primary'

  return (
    <SafeAreaView style={appStyles.screen}>
      <ScrollView contentContainerStyle={[appStyles.scroll, { gap: space.xxl }]} keyboardShouldPersistTaps="handled">
        <View style={[appStyles.row, { justifyContent: 'space-between', paddingTop: space.xs }]}>
          <View style={[appStyles.row, { gap: space.xs, flexShrink: 1 }]}>
            <Image
              source={require('@/assets/images/icon.png')}
              style={{ width: 32, height: 32, borderRadius: radii.s }}
              accessibilityIgnoresInvertColors
            />
            <Text style={[appStyles.label, { color: colors.text, flexShrink: 1 }]} accessibilityRole="header">
              Bag Autopsy
            </Text>
          </View>
          <Text style={appStyles.label}>{network}</Text>
        </View>

        <View style={[appStyles.hero, { gap: space.m, paddingBottom: space.xl }]}>
          <Text style={styles.headline}>
            What your bags cost you. <Text style={{ color: colors.lamp }}>What you can still get back.</Text>
          </Text>
          <Text style={appStyles.text}>
            We price every token against what you paid, show which losses the pool can actually take, and close the dead
            ones for rent. You approve every transaction.
          </Text>
          <View style={appStyles.divider} />
          <ToeTag text={REAL_DEMO ? 'Real mainnet wallet' : 'Example data'} ring={colors.lamp} />
          <View style={{ gap: space.xxs }}>
            <Text style={appStyles.h2}>{REAL_DEMO ? 'See a real autopsy' : 'See an example autopsy'}</Text>
            <Text style={appStyles.muted}>
              {REAL_DEMO
                ? 'A real mainnet wallet, read-only. No wallet needed.'
                : 'Example rows, read-only. No wallet needed.'}
            </Text>
          </View>
          <Btn
            title="Open demo autopsy"
            kind={demoKind}
            onPress={() => router.push({ pathname: '/positions', params: { mode: 'demo' } })}
          />
        </View>

        <View style={appStyles.stack}>
          <SectionLabel n="01" title="Your wallet" />
          <View style={[appStyles.card, { gap: space.s }]}>
            {account ? (
              <>
                <View style={[appStyles.row, { gap: space.xs }]}>
                  <Dot color={colors.success} />
                  <Text style={[appStyles.num, { flexShrink: 1 }]}>
                    Connected: {ellipsify(account.publicKey.toBase58(), 6)}
                  </Text>
                </View>
                <SeekerBadge address={account.publicKey.toBase58()} network={network} />
                <Btn
                  title="Autopsy my wallet"
                  onPress={() => router.push({ pathname: '/positions', params: { mode: 'wallet' } })}
                />
                <Btn
                  title="Disconnect"
                  kind="ghost"
                  label="Disconnect wallet"
                  busy={busy === 'Disconnect'}
                  onPress={() => void run('Disconnect', disconnect)}
                />
              </>
            ) : (
              <>
                <Btn
                  title="Connect wallet"
                  kind="ghost"
                  busy={busy === 'Connect'}
                  onPress={() =>
                    void run('Connect', async () => {
                      await connect()
                      router.push({ pathname: '/positions', params: { mode: 'wallet' } })
                    })
                  }
                />
                {network === 'devnet' ? (
                  <View style={[appStyles.row, { alignItems: 'flex-start', gap: space.xs }]}>
                    <View style={{ paddingTop: 6 }}>
                      <Dot color={colors.warn} size={6} />
                    </View>
                    <Text style={[appStyles.muted, { color: colors.steel, flex: 1 }]}>
                      Using a real wallet on mainnet? Switch Network to Mainnet below first.
                    </Text>
                  </View>
                ) : null}
              </>
            )}
            <View style={[appStyles.divider, { marginVertical: space.xxs }]} />
            <Text style={appStyles.muted}>
              You approve every transaction in your wallet. Bag Autopsy never holds your keys.
            </Text>
            <Text style={appStyles.muted}>
              On Devnet, your report has a test kit: a free airdrop and 10 test bags to burn and close.
            </Text>
          </View>
        </View>

        <View style={appStyles.stack}>
          <SectionLabel n="02" title="X-ray any address" />
          <View style={[appStyles.card, { gap: space.s }]}>
            <Text style={appStyles.muted}>Read-only. Paste a {network} wallet address.</Text>
            <View style={[appStyles.row, { gap: space.xs }]}>
              <TextInput
                accessibilityLabel="Wallet address"
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Wallet address"
                placeholderTextColor={colors.muted}
                style={[appStyles.input, { flex: 1 }]}
                multiline={false}
                value={address}
                onChangeText={setAddressText}
              />
              <Btn
                title="Paste"
                kind="ghost"
                label="Paste wallet address"
                busy={busy === 'Paste'}
                onPress={() => void run('Paste', async () => setAddressText(await Clipboard.getString()))}
              />
            </View>
            {addressError ? (
              <Text style={[appStyles.text, appStyles.textDanger]} accessibilityLiveRegion="polite">
                {addressError}
              </Text>
            ) : null}
            <Btn title="X-ray" kind="ghost" label="X-ray this address" disabled={!address.trim()} onPress={xray} />
          </View>
        </View>

        <View style={appStyles.stack}>
          <SectionLabel n="03" title="Network (advanced)" />
          <View style={[appStyles.card, { gap: space.s }]}>
            <View style={styles.segment}>
              {networks.map((n) => (
                <View key={n.id} style={{ flex: 1 }}>
                  <Btn
                    title={n.label}
                    label={`Use ${n.label} network`}
                    kind="ghost"
                    selected={n.id === selectedNetwork.id}
                    onPress={() => setSelectedNetwork(n)}
                  />
                </View>
              ))}
            </View>
            <Text style={appStyles.muted}>
              {network === 'mainnet'
                ? 'Mainnet: live prices; cost basis where CoinGecko has it.'
                : 'Devnet: test the connect, burn and close flow with test tokens.'}
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Your receipts"
          onPress={() => router.push('/receipts')}
          style={({ pressed }) => [
            appStyles.card,
            styles.receiptsRow,
            pressed && { backgroundColor: colors.raised },
          ]}
        >
          <View style={styles.tagEdge} />
          <Text style={[appStyles.h2, { flex: 1 }]}>Your receipts</Text>
          <Text style={[appStyles.label, { fontSize: 15 }]}>{'\u2192'}</Text>
        </Pressable>

        <StatusLine status={status} />
      </ScrollView>
    </SafeAreaView>
  )
}

/** Mono evidence-number label over each home section. */
function SectionLabel({ n, title }: { n: string; title: string }) {
  return (
    <View style={[appStyles.row, { gap: space.xs, paddingHorizontal: space.xxs }]}>
      <View style={{ width: 6, height: 6, backgroundColor: colors.steel }} />
      <Text style={[appStyles.label, { flexShrink: 1 }]} accessibilityRole="header">
        <Text style={{ color: colors.muted }}>{n} </Text>
        {title}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  headline: { color: colors.text, fontFamily: fonts.sansSemi, fontSize: 36, lineHeight: 40, letterSpacing: -1.2 },
  segment: { flexDirection: 'row', gap: space.xs },
  receiptsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 56,
    paddingVertical: space.m,
    overflow: 'hidden',
  },
  tagEdge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.tag },
})
