import { Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { Connection, PublicKey } from '@solana/web3.js'
import { AppConfig } from '@/constants/app-config'
import { colors } from '@/constants/app-styles'
import { sgtLookupEnabled, getSgtMints } from '@/lib/seeker'
import { Network } from '@/lib/types'

const mainnet = new Connection(AppConfig.networks.find((n) => n.id === 'solana:mainnet')!.url, 'confirmed')

/** Seeker Genesis Token mints held by `address`. Mainnet only; a failed lookup leaves `data` undefined. */
export function useSgtMints(address: string | null | undefined, network: Network | undefined) {
  return useQuery({
    queryKey: ['sgt', address],
    enabled: sgtLookupEnabled(address, network),
    staleTime: 10 * 60_000,
    queryFn: () => getSgtMints(mainnet, new PublicKey(address!)),
  })
}

/** "Seeker verified" when the wallet holds a Seeker Genesis Token. Display only, gates nothing. */
export function SeekerBadge({
  address,
  network,
}: {
  address: string | null | undefined
  network: Network | undefined
}) {
  const sgt = useSgtMints(address, network).data ?? []
  if (!sgt.length) return null
  return (
    <View style={{ flexDirection: 'row' }}>
      <View
        style={{
          borderColor: colors.accent,
          borderWidth: 1,
          borderRadius: 999,
          paddingHorizontal: 8,
          paddingVertical: 2,
        }}
      >
        <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '800' }}>Seeker verified</Text>
      </View>
    </View>
  )
}
