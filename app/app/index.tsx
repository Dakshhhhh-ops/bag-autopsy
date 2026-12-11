import { useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Clipboard from '@react-native-clipboard/clipboard'
import { PublicKey } from '@solana/web3.js'
import { useRouter } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles } from '@/constants/app-styles'
import { SeekerBadge } from '@/components/seeker-badge'
import { useNetwork } from '@/features/network/use-network'
import { Btn, StatusLine, useAction } from '@/components/ui'
import { ellipsify } from '@/utils/ellipsify'
import { PositionsResponse } from '@/lib/types'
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

  function xray() {
    const a = address.trim()
    try {
      new PublicKey(a)
    } catch {
      return setAddressError('That is not a valid Solana address.')
    }
    router.push({ pathname: '/positions', params: { mode: 'xray', address: a } })
  }

  return (
    <SafeAreaView style={appStyles.screen}>
      <ScrollView contentContainerStyle={appStyles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={[appStyles.title, { fontSize: 30 }]}>Bag Autopsy</Text>
        <Text style={appStyles.muted}>
          What each memecoin and airdrop cost you, what it is worth now, and what to do about it.
        </Text>

        <View style={appStyles.card}>
          <Text style={appStyles.h2}>{REAL_DEMO ? 'See a real autopsy' : 'See an example autopsy'}</Text>
          <Text style={appStyles.muted}>
            {REAL_DEMO
              ? 'A real mainnet wallet, read-only. No wallet needed.'
              : 'Example rows, read-only. No wallet needed.'}
          </Text>
          <Btn
            title="Open demo autopsy"
            onPress={() => router.push({ pathname: '/positions', params: { mode: 'demo' } })}
          />
        </View>

        <View style={appStyles.card}>
          <Text style={appStyles.h2}>Your wallet</Text>
          {account ? (
            <>
              <Text style={appStyles.text}>Connected: {ellipsify(account.publicKey.toBase58(), 6)}</Text>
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
            <Btn
              title="Connect wallet"
              busy={busy === 'Connect'}
              onPress={() =>
                void run('Connect', async () => {
                  await connect()
                  router.push({ pathname: '/positions', params: { mode: 'wallet' } })
                })
              }
            />
          )}
          <Text style={appStyles.muted}>
            You approve every transaction in your wallet. Bag Autopsy never holds your keys.
          </Text>
          <Text style={appStyles.muted}>
            On Devnet, your report has a test kit: a free airdrop and 10 test bags to burn and close.
          </Text>
        </View>

        <View style={appStyles.card}>
          <Text style={appStyles.h2}>X-ray any address</Text>
          <Text style={appStyles.muted}>Read-only. Paste a {network} wallet address.</Text>
          <View style={appStyles.row}>
            <TextInput
              accessibilityLabel="Wallet address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Wallet address"
              placeholderTextColor="#5b6472"
              style={[appStyles.input, { flex: 1, minHeight: 44 }]}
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
            <Text style={appStyles.textDanger} accessibilityLiveRegion="polite">
              {addressError}
            </Text>
          ) : null}
          <Btn title="X-ray" kind="ghost" label="X-ray this address" disabled={!address.trim()} onPress={xray} />
        </View>

        <View style={appStyles.card}>
          <Text style={appStyles.h2}>Network</Text>
          <View style={appStyles.row}>
            {networks.map((n) => (
              <View key={n.id} style={{ flex: 1 }}>
                <Btn
                  title={n.label}
                  label={`Use ${n.label} network`}
                  kind={n.id === selectedNetwork.id ? 'primary' : 'ghost'}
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

        <Btn title="Receipts" kind="ghost" onPress={() => router.push('/receipts')} />

        <StatusLine status={status} />
      </ScrollView>
    </SafeAreaView>
  )
}
