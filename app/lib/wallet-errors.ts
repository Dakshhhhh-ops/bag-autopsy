import { Network } from './types'
import { formatError } from '@/utils/format-error'

// Duck-typed so it works on SolanaMobileWalletAdapterError (string codes) and
// SolanaMobileWalletAdapterProtocolError (numeric JSON-RPC codes) without importing native modules.
type WalletErrorLike = { code?: unknown; message?: unknown }

const field = (e: unknown, k: keyof WalletErrorLike) =>
  e && typeof e === 'object' ? (e as WalletErrorLike)[k] : undefined

// MWA spec: ERROR_CHAIN_NOT_SUPPORTED = -7 (https://solana-mobile.github.io/mobile-wallet-adapter/spec/spec.html)
const CHAIN_NOT_SUPPORTED = -7

/** True when the wallet says outright that it is on another cluster than the app. */
export function isClusterMismatch(e: unknown): boolean {
  if (field(e, 'code') === CHAIN_NOT_SUPPORTED) return true
  return /chain(?: is)? not supported|cluster(?: is)? not supported/i.test(String(field(e, 'message') ?? e ?? ''))
}

/** A plain-English message for a wallet failure, or null when it is not a wallet error we recognise. */
export function walletErrorMessage(e: unknown, network: Network): string | null {
  if (isClusterMismatch(e))
    return `Your wallet is on a different network than the app (${network}). Switch the wallet to ${network}, or switch the app's network on the home screen, then try again.`
  // Also seen on the right cluster when the blockhash expired (slow approval), so keep the original detail.
  if (/blockhash not found/i.test(formatError(e)))
    return `The transaction expired, or your wallet is on another network than the app (${network}). ${formatError(e)}`
  // MWA surfaces a raw Java exception when the wallet never replies to a request
  if (/TimeoutException|Timed out waiting for response/i.test(formatError(e)))
    return 'The wallet did not answer in time. Nothing was sent unless it shows below; pull to refresh to check.'
  switch (field(e, 'code')) {
    case 'ERROR_WALLET_NOT_FOUND':
      return 'No Solana wallet app found on this phone. Install one that supports Mobile Wallet Adapter (Seed Vault Wallet on Seeker, Phantom, Solflare, or Fake Wallet for testing) and try again.'
    case -1: // ERROR_AUTHORIZATION_FAILED
      return 'The wallet did not authorize Bag Autopsy. You can try connecting again.'
    case -3: // ERROR_NOT_SIGNED
      return 'You declined the request in your wallet. Nothing was sent.'
    case 'ERROR_ASSOCIATION_CANCELLED':
    case 'ERROR_SESSION_CLOSED':
      return 'The wallet closed before answering. If you had approved a transaction it may still land, so check before trying again.'
    case 'ERROR_SESSION_TIMEOUT':
      return 'The wallet did not respond in time. Open your wallet app once, then try again.'
    case -5: // ERROR_TOO_MANY_PAYLOADS
      return 'Your wallet signs fewer transactions at once. Select 8 or fewer bags and try again.'
    case -4: // ERROR_NOT_SUBMITTED
      return `The wallet signed but could not submit: ${String(field(e, 'message') ?? 'unknown reason')}`
  }
  return null
}

/** Status text for a failed action; `network` turns known wallet failures into plain messages. */
export function actionErrorText(name: string, e: unknown, network?: Network): string {
  return `${name} failed: ${(network && walletErrorMessage(e, network)) || formatError(e)}`
}
