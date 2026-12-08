# CoinGecko API notes (checked 9 Dec 2026)

## Base URLs and auth
- Pro: `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. This is shown on every reference page below.
- Demo: `https://api.coingecko.com/api/v3`, header `x-cg-demo-api-key`.
- Keyless: tested live on 9 Dec 2026. Both `/onchain/.../tokens/multi/...` and `/onchain/.../tokens/{address}/info` returned HTTP 401 with "Requests without API key are not allowed for this endpoint". With no key the backend skips CoinGecko and held tokens come back as REVIEW.

## Endpoints used

### Token data by addresses (batch)
- Docs: https://docs.coingecko.com/reference/tokens-data-contract-addresses
- `GET /onchain/networks/solana/tokens/multi/{addresses}` takes comma-separated addresses.
- Params: `include=top_pools`, `include_composition` (needs top_pools), and `include_inactive_source` (default false). We send `include_inactive_source=true` so tokens whose pools went inactive still come back with a near-zero reserve and get BURN. Without it they would look "not indexed" and get REVIEW.
- Batch limit: "up to 50 contract addresses per request" on Analyst plan or above. The Demo limit is **not stated** on the page, so we use 30 on Demo (a shortcut in `coingecko.py`).
- Fields used from `data[].attributes`: `address`, `name`, `symbol`, `image_url`, `price_usd`, and `total_reserve_in_usd`. The docs say `total_reserve_in_usd` is "the total reserve of the requested token only across all its pools", which makes it the reserve cap we need. We skip `include=top_pools` because the aggregate reserve is already on the token.

### Token info
- Docs: https://docs.coingecko.com/reference/token-info-contract-address
- `GET /onchain/networks/solana/tokens/{address}/info`
- Fields used: `gt_score`. The response also has `gt_score_details`, `mint_authority`, `freeze_authority`, `is_honeypot`, `holders`, and `gt_verified`.
- The page does not say which plans can call it, so Demo access is **unverified**.

### Wallet PnL (cost basis)
- Docs: https://docs.coingecko.com/reference/wallet-pnl and https://docs.coingecko.com/reference/onchain-wallets-overview
- `GET /onchain/wallets/{address}/pnl?networks=solana&per_page=300&sort=unrealized_pnl_usd_desc`
- Plans: "only available to Analyst, Lite, Pro, and Enterprise plan". **It is not on Demo.** On Demo the call fails, we log it, and the basis stays `unknown`.
- Solana support comes from the changelog entry of 1 Dec 2026 (https://docs.coingecko.com/changelog): "With PnL and Trades by Wallet Address already supporting Solana, all four Wallets endpoints now cover Solana (`solana`)."
- Fields used from `data.attributes.token_stats[]`: `network`, `address`, `average_buy_price_usd`, and `total_buy_count`. We compute cost basis as `average_buy_price_usd * current amount`, and unrealized PnL as `value_usd` (capped) minus that basis. The API's own `unrealized_pnl_usd` can be null and is not capped by liquidity, so we don't use it.
- We only read the first page (300 tokens). Pagination is not done.

## Not built / unverified
- `basis_source = "airdrop_value_at_receipt"` is never produced yet. It would need `GET /onchain/networks/solana/wallets/{address}/transfers` (Analyst+, Solana since 1 Dec 2026) plus a historical price at the receipt time. That is a TODO in `positions.py`.
- No live call with a real key has been made. The CoinGecko fixtures in `tests/fixtures/cg_*.json` follow the documented schemas, but their values are samples, not recordings. The Solana RPC fixtures (`rpc_*.json`) are real mainnet responses, trimmed down.
- Rate limits per plan were not checked. The info lookups run 4 at a time, and results are cached for 60 s (prices) or 10 min (PnL and info).
