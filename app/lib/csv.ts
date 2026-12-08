export type Receipt = {
  signature: string
  network: 'mainnet' | 'devnet'
  kind: 'burn-close' | 'swap' | 'mint-test-bags' | 'airdrop'
  accounts: number
  at: string // ISO time
}

export function solscanTxUrl(signature: string, network: Receipt['network']): string {
  return `https://solscan.io/tx/${signature}${network === 'devnet' ? '?cluster=devnet' : ''}`
}

function cell(v: string | number): string {
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function receiptsToCsv(receipts: Receipt[]): string {
  const rows = [['time', 'network', 'action', 'accounts', 'signature', 'solscan']]
  for (const r of receipts)
    rows.push([r.at, r.network, r.kind, String(r.accounts), r.signature, solscanTxUrl(r.signature, r.network)])
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n'
}
