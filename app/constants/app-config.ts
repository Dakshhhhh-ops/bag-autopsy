import { clusterApiUrl } from '@solana/web3.js'
import { SolanaCluster } from '@wallet-ui/react-native-web3js'
import { Network } from '@/lib/types'

export class AppConfig {
  static name = 'Bag Autopsy'
  // MWA identity: wallets show this name and verify this https uri.
  static uri = 'https://github.com/Dakshhhhh-ops/bag-autopsy'
  // Devnet first: judges test with an empty Fake Wallet on devnet.
  static networks: SolanaCluster[] = [
    { id: 'solana:devnet', label: 'Devnet', url: clusterApiUrl('devnet') },
    { id: 'solana:mainnet', label: 'Mainnet', url: clusterApiUrl('mainnet-beta') },
  ]
}

export function networkOf(cluster: SolanaCluster): Network {
  return cluster.id === 'solana:mainnet' ? 'mainnet' : 'devnet'
}
