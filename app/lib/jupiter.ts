import { PublicKey, VersionedTransaction } from '@solana/web3.js'
import { USDC_MINT, isMajorMint } from './majors'
import { SKR_MINT } from './seeker'
import { Network } from './types'

// Verified live 2026-12-09: keyless lite-api, GET quote + POST swap returning a base64 versioned tx.
const JUP = 'https://lite-api.jup.ag/swap/v1'
export { USDC_MINT }
// priceImpactPct is a fraction: checked live 2026-12-10, 1000 SOL->SKR got 13.0% fewer SKR per SOL than 1 SOL and
// reported 0.129; 10000 SOL got 79% fewer and reported 0.791.
export const MAX_PRICE_IMPACT = 0.05 // 5%

export type JupQuote = {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  priceImpactPct: string
  [k: string]: unknown
}

/** Refuses quotes that would lose more than 5% to price impact (or don't say how much). */
/** Majors (stablecoins, LSTs, SKR...) are never sold, whatever verdict the backend sent. */
export function assertSellable(mint: string): void {
  if (isMajorMint(mint)) throw new Error('This is a protected major token, Bag Autopsy never sells it')
}

export function assertPriceImpact(quote: JupQuote): void {
  const raw = quote.priceImpactPct
  // Number('') is 0, so a blank field would read as no impact
  const impact = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN
  if (!Number.isFinite(impact)) throw new Error('Jupiter did not report a price impact, not selling')
  if (impact > MAX_PRICE_IMPACT)
    throw new Error(`Price impact ${(impact * 100).toFixed(1)}% is over 5%, not selling. The pool is too thin.`)
}

/** The swap Jupiter built must be paid for by this wallet, and only on mainnet. */
export function assertSwapTx(tx: VersionedTransaction, owner: PublicKey, network: Network): void {
  if (network !== 'mainnet') throw new Error('Selling is mainnet only')
  if (!tx.message.staticAccountKeys[0]?.equals(owner)) throw new Error('Swap transaction fee payer is not your wallet')
}

export async function quoteSwap(
  inputMint: string,
  outputMint: string,
  rawAmount: bigint,
  slippageBps = 100,
): Promise<JupQuote> {
  const url = `${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${rawAmount}&slippageBps=${slippageBps}`
  const res = await fetch(url)
  const body = await res.json()
  if (!res.ok || body.error) throw new Error(`No Jupiter route: ${body.error ?? res.status}`)
  if (body.inputMint !== inputMint || body.outputMint !== outputMint || body.inAmount !== rawAmount.toString())
    throw new Error('Jupiter quote does not match the requested sell')
  return body
}

export function quoteToUsdc(inputMint: string, rawAmount: bigint, slippageBps = 100): Promise<JupQuote> {
  return quoteSwap(inputMint, USDC_MINT, rawAmount, slippageBps)
}

export async function swapTransaction(quote: JupQuote, userPublicKey: string): Promise<VersionedTransaction> {
  const res = await fetch(`${JUP}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey,
      dynamicComputeUnitLimit: true,
      wrapAndUnwrapSol: true,
    }),
  })
  const body = await res.json()
  if (!res.ok || !body.swapTransaction) throw new Error(`Jupiter swap failed: ${body.error ?? res.status}`)
  return VersionedTransaction.deserialize(base64ToBytes(body.swapTransaction))
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** What a losing bag can be sold into. Both have 6 decimals (SKR checked on mainnet 2026-12-09). */
export const SELL_TARGETS = {
  USDC: { mint: USDC_MINT, decimals: 6 },
  SKR: { mint: SKR_MINT, decimals: 6 },
} as const
export type SellTarget = keyof typeof SELL_TARGETS

/** Quote output in whole tokens of `to`. */
export function outUi(quote: JupQuote, to: SellTarget): number {
  return Number(quote.outAmount) / 10 ** SELL_TARGETS[to].decimals
}

export function usdcOut(quote: JupQuote): number {
  return outUi(quote, 'USDC')
}
