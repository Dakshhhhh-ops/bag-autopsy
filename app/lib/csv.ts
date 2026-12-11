export type Receipt = {
  signature: string
  network: 'mainnet' | 'devnet'
  kind: 'burn-close' | 'swap' | 'mint-test-bags' | 'airdrop'
  accounts: number
  at: string // ISO time
  /** SOL change in lamports (burn-close: rent back minus fees). Missing on older receipts. */
  lamports?: number
  wallet?: string
  /** What a swap sold into; older swap receipts have none and were USDC. */
  to?: 'USDC' | 'SKR'
}

const LABEL: Record<Receipt['kind'], string> = {
  'burn-close': 'Burn & close',
  swap: 'Sell',
  'mint-test-bags': 'Mint test bags',
  airdrop: 'Devnet airdrop',
}

export function receiptLabel(r: Receipt): string {
  return r.kind === 'swap' ? `Sell to ${r.to ?? 'USDC'}` : LABEL[r.kind]
}

export function solscanTxUrl(signature: string, network: Receipt['network']): string {
  return `https://solscan.io/tx/${signature}${network === 'devnet' ? '?cluster=devnet' : ''}`
}

function cell(v: string | number): string {
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function receiptsToCsv(receipts: Receipt[]): string {
  const rows = [['time', 'network', 'action', 'accounts', 'signature', 'solscan', 'wallet', 'sol_change', 'to']]
  for (const r of receipts)
    rows.push([
      r.at,
      r.network,
      r.kind,
      String(r.accounts),
      r.signature,
      solscanTxUrl(r.signature, r.network),
      r.wallet ?? '',
      r.lamports == null ? '' : (r.lamports / 1e9).toFixed(9),
      r.to ?? (r.kind === 'swap' ? 'USDC' : ''),
    ])
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n'
}
