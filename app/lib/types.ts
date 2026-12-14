// Shape returned by GET {API}/positions/{wallet}?network= and GET {API}/demo.
export type Network = 'mainnet' | 'devnet'
export type Verdict = 'SELL' | 'BURN' | 'KEEP' | 'REVIEW'
export type TokenProgramName = 'spl-token' | 'token-2022'

export type Position = {
  mint: string
  token_program: TokenProgramName
  token_account: string
  symbol: string
  name: string
  image: string | null
  amount: number
  decimals: number
  raw_amount: string
  price_usd: number | null
  reserve_usd: number | null
  value_usd: number | null
  value_uncapped_usd: number | null
  cost_basis_usd: number | null
  basis_source: string | null
  basis_received_at?: string | null
  unrealized_pnl_usd: number | null
  gt_score: number | null
  verdict: Verdict
  reasons: string[]
  frozen: boolean
  sources: { label: string; url: string }[]
  // backend v2; the app re-checks both on chain before signing
  is_native?: boolean
  close_blocked_reason?: string | null
  // account balance in lamports (rent back on close), when read from chain
  rent_lamports?: number
  // market health (backend P03): exit math assumes a 50/50 constant-product pool
  health?: 'exit_ok' | 'thin_exit' | 'likely_rug' | 'unknown'
  exit_impact_pct?: number | null
  volume_24h_usd?: number | null
  last_trade_at?: string | null
  next_step?: string | null
  // why an airdrop cost lookup did not settle (backend): found, no_receipt, timed_out, lookup_failed, not_tried;
  // or partly_received / bought_tokens_sold when cost covers only the bought tokens
  basis_note?: string | null
  // spot value minus exit value: what selling into the pool costs (backend 03)
  exit_cost_usd?: number | null
  exit_source?: 'jupiter_quote' | 'pool_estimate' | null
}

export type Summary = {
  positions: number
  indexed: number
  priced: number
  value_now_usd: number
  cost_basis_usd: number | null
  unrealized_pnl_usd: number | null
  dead_count: number
  sell_count: number
  rent_reclaimable_sol: number
  // rows past the top-25 cap, and mints past the pricing cap (not on screen, not priced)
  hidden_positions?: number
  unpriced_mints?: number
  // rows per basis_source
  basis_counts?: Record<string, number>
  // spot value minus exit value over all rows (backend 03)
  exit_cost_usd?: number | null
}

export type PositionsResponse = {
  wallet: string
  network: Network
  generated_at: string
  summary: Summary
  positions: Position[]
  attribution: { text: string; url: string }
  // why some numbers may be missing (demo key, upstream failure, timeouts)
  warnings?: string[]
  // set by /demo when it serves the made-up example fixture (kept for old backends and bundles)
  sample_data?: boolean
  sample_note?: string
  // set by /demo: true = a saved real report, captured_at is when it was read; false = live
  snapshot?: boolean
  captured_at?: string
  source_call?: string
}

// Where the rows on screen came from; anything but 'api'/'chain' must not be acted on.
export type DataSource = 'api' | 'chain' | 'sample'
