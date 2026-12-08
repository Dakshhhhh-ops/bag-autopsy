import { VersionedTransaction } from '@solana/web3.js'

// Verified live 2026-12-09: keyless lite-api, GET quote + POST swap returning a base64 versioned tx.
const JUP = 'https://lite-api.jup.ag/swap/v1'
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

export type JupQuote = { inAmount: string; outAmount: string; priceImpactPct: string; [k: string]: unknown }

export async function quoteToUsdc(inputMint: string, rawAmount: bigint, slippageBps = 100): Promise<JupQuote> {
  const url = `${JUP}/quote?inputMint=${inputMint}&outputMint=${USDC_MINT}&amount=${rawAmount}&slippageBps=${slippageBps}`
  const res = await fetch(url)
  const body = await res.json()
  if (!res.ok || body.error) throw new Error(`No Jupiter route: ${body.error ?? res.status}`)
  return body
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

/** USDC has 6 decimals. */
export function usdcOut(quote: JupQuote): number {
  return Number(quote.outAmount) / 1e6
}
