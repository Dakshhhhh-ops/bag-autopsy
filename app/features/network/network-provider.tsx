import { createContext, ReactNode, useMemo, useState } from 'react'
import { AppConfig, networkOf } from '@/constants/app-config'
import { SolanaCluster } from '@wallet-ui/react-native-web3js'
import { Network } from '@/lib/types'

export interface NetworkProviderContextValue {
  network: Network
  networks: SolanaCluster[]
  selectedNetwork: SolanaCluster
  setSelectedNetwork: (network: SolanaCluster) => void
}

export const NetworkProviderContext = createContext<NetworkProviderContextValue>({} as NetworkProviderContextValue)

export function NetworkProvider({ children }: { children: ReactNode }) {
  const [selectedNetwork, setSelectedNetwork] = useState<SolanaCluster>(AppConfig.networks[0])
  const value = useMemo(
    () => ({ selectedNetwork, network: networkOf(selectedNetwork), networks: AppConfig.networks, setSelectedNetwork }),
    [selectedNetwork],
  )
  return <NetworkProviderContext.Provider value={value}>{children}</NetworkProviderContext.Provider>
}
