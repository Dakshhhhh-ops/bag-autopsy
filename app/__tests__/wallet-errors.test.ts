import { expect, test } from '@jest/globals'
import { actionErrorText, isClusterMismatch, walletErrorMessage } from '@/lib/wallet-errors'

// Shapes of SolanaMobileWalletAdapterError / SolanaMobileWalletAdapterProtocolError
const protocolError = (code: number, message: string) => Object.assign(new Error(message), { code })

test('cluster mismatch: only an unsupported chain, never an expired blockhash', () => {
  expect(isClusterMismatch(protocolError(-4, 'Transaction simulation failed: Blockhash not found'))).toBe(false)
  expect(isClusterMismatch(protocolError(-7, 'whatever'))).toBe(true)
  expect(isClusterMismatch(new Error('Requested chain is not supported'))).toBe(true)
  expect(isClusterMismatch(new Error('cluster not supported'))).toBe(true)
  expect(isClusterMismatch(protocolError(-3, 'User declined'))).toBe(false)
  expect(isClusterMismatch(new Error('insufficient funds for rent'))).toBe(false)
  expect(isClusterMismatch(null)).toBe(false)
})

test('wallet errors become plain messages', () => {
  expect(walletErrorMessage(protocolError(-7, 'x'), 'mainnet')).toMatch(/different network than the app \(mainnet\)/)
  // an expired blockhash on the right cluster looks the same, so the original detail is kept
  const outcome = 'Closed 0 of 4 accounts on chain. Skipped 1: frozen. Wallet reported: Blockhash not found.'
  const expired = walletErrorMessage(new Error(outcome), 'mainnet')
  expect(expired).toMatch(/^The transaction expired, or your wallet is on another network/)
  expect(expired).toContain(outcome)
  const notFound = Object.assign(new Error('x'), { code: 'ERROR_WALLET_NOT_FOUND' })
  expect(walletErrorMessage(notFound, 'mainnet')).toMatch(/No Solana wallet app/)
  expect(walletErrorMessage(protocolError(-1, 'auth failed'), 'devnet')).toMatch(/did not authorize/)
  expect(walletErrorMessage(protocolError(-3, 'declined'), 'devnet')).toMatch(/declined.*Nothing was sent/)
  expect(walletErrorMessage(protocolError(-4, 'insufficient lamports'), 'devnet')).toMatch(/insufficient lamports/)
  const closed = Object.assign(new Error('x'), { code: 'ERROR_SESSION_CLOSED' })
  expect(walletErrorMessage(closed, 'mainnet')).toMatch(/may still land/)
  const cancelled = Object.assign(new Error('x'), { code: 'ERROR_ASSOCIATION_CANCELLED' })
  expect(walletErrorMessage(cancelled, 'mainnet')).toMatch(/may still land/)
  const timeout = Object.assign(new Error('x'), { code: 'ERROR_SESSION_TIMEOUT' })
  expect(walletErrorMessage(timeout, 'mainnet')).toMatch(/did not respond in time/)
  expect(walletErrorMessage(new Error('Backend 500'), 'devnet')).toBeNull()
})

test('action errors use the plain wallet message only when a network is given', () => {
  const notFound = Object.assign(new Error('raw adapter text'), { code: 'ERROR_WALLET_NOT_FOUND' })
  expect(actionErrorText('Connect', notFound, 'devnet')).toMatch(/^Connect failed: No Solana wallet app/)
  expect(actionErrorText('Connect', notFound)).toBe('Connect failed: raw adapter text')
  expect(actionErrorText('Sell', new Error('Backend 500'), 'mainnet')).toBe('Sell failed: Backend 500')
})

test('a raw MWA Java timeout becomes plain text, also in the action status', () => {
  const e = new Error('java.util.concurrent.TimeoutException: Timed out waiting for response with id=2')
  const plain = 'The wallet did not answer in time. Nothing was sent unless it shows below; pull to refresh to check.'
  expect(walletErrorMessage(e, 'mainnet')).toBe(plain)
  expect(actionErrorText('Burn & close', e, 'mainnet')).toBe(`Burn & close failed: ${plain}`)
  expect(actionErrorText('Burn & close', e, 'mainnet')).not.toContain('java.util')
})
