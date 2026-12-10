import { useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { PublicKey } from '@solana/web3.js'
import { useRouter } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { appStyles } from '@/constants/app-styles'
import { useNetwork } from '@/features/network/use-network'
import { Btn, StatusLine, useAction } from '@/components/ui'
import { ellipsify } from '@/utils/ellipsify'

export default function HomeScreen() {
  const router = useRouter()
  const { account, connect, disconnect } = useMobileWallet()
  const { network, networks, selectedNetwork, setSelectedNetwork } = useNetwork()
  const [address, setAddress] = useState('')
  const { busy, status, setStatus, run } = useAction()

  function xray() {
    const a = address.trim()
    try {
      new PublicKey(a)
    } catch {
      return setStatus({ ok: false, text: 'That is not a valid Solana address.' })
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
          <Text style={appStyles.h2}>Network</Text>
          <View style={appStyles.row}>
            {networks.map((n) => (
              <View key={n.id} style={{ flex: 1 }}>
                <Btn
                  title={n.label}
                  kind={n.id === selectedNetwork.id ? 'primary' : 'ghost'}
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

        <View style={appStyles.card}>
          <Text style={appStyles.h2}>Your wallet</Text>
          {account ? (
            <>
              <Text style={appStyles.text}>Connected: {ellipsify(account.address.toBase58(), 6)}</Text>
              <Btn
                title="Autopsy my wallet"
                onPress={() => router.push({ pathname: '/positions', params: { mode: 'wallet' } })}
              />
              <Btn
                title="Disconnect"
                kind="ghost"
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
        </View>

        <View style={appStyles.card}>
          <Text style={appStyles.h2}>X-ray any address</Text>
          <Text style={appStyles.muted}>Read-only. Paste a {network} wallet address.</Text>
          <TextInput
            accessibilityLabel="Wallet address"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Wallet address"
            placeholderTextColor="#5b6472"
            style={appStyles.input}
            value={address}
            onChangeText={setAddress}
          />
          <Btn title="X-ray" kind="ghost" disabled={!address.trim()} onPress={xray} />
        </View>

        <Btn
          title="Try the demo wallet"
          kind="ghost"
          onPress={() => router.push({ pathname: '/positions', params: { mode: 'demo' } })}
        />
        <Btn title="Receipts" kind="ghost" onPress={() => router.push('/receipts')} />
        <StatusLine status={status} />
      </ScrollView>
    </SafeAreaView>
  )
}
