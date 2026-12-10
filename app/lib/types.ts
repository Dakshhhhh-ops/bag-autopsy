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
  // set by /demo when it serves its saved fixture
  sample_data?: boolean
  sample_note?: string
}

// Where the rows on screen came from; anything but 'api'/'chain' must not be acted on.
export type DataSource = 'api' | 'chain' | 'sample'
