# CoinGecko API notes (checked 9 Dec 2026, Wallets/OHLCV/Demo pages re-checked the same day for v2)

## Base URLs and auth
- Pro: `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. This is shown on every reference page below.
- Demo: `https://api.coingecko.com/api/v3`, header `x-cg-demo-api-key`.
- Demo base URL and header confirmed at https://docs.coingecko.com/v3.0.1/reference/authentication ("All requests use the Demo API root URL: `https://api.coingecko.com/api/v3/`", header `x-cg-demo-api-key`).
- Errors (https://docs.coingecko.com/docs/common-errors-rate-limit): 401 "Missing or invalid API key", 403 "Access blocked by the server", 429 "Rate limit exceeded". No `Retry-After` header is documented; we honour it if sent and otherwise back off 0.5 s then 1 s. The page also says 4xx/5xx responses count toward the per-minute limit, and lists Demo at "100 calls/min".
- Pro to Demo fallback: if the pro key gets 401 or 403, the backend stops using it for 10 minutes and sends price, reserve and token info calls to the Demo base URL with `CG_DEMO_API_KEY`. PnL, transfers and OHLCV-for-basis are never sent to Demo (Wallets endpoints are Analyst+ only), so basis becomes `unknown`.
- Keyless: tested live on 9 Dec 2026. Both `/onchain/.../tokens/multi/...` and `/onchain/.../tokens/{address}/info` returned HTTP 401 with "Requests without API key are not allowed for this endpoint". With no key the backend skips CoinGecko and held tokens come back as REVIEW.

## Endpoints used

### Token data by addresses (batch)
- Docs: https://docs.coingecko.com/reference/tokens-data-contract-addresses
- `GET /onchain/networks/solana/tokens/multi/{addresses}` takes comma-separated addresses.
- Params: `include=top_pools`, `include_composition` (needs top_pools), and `include_inactive_source` (default false). We send `include_inactive_source=true` so tokens whose pools went inactive still come back with a near-zero reserve and get BURN. Without it they would look "not indexed" and get REVIEW.
- Batch limit: "up to 50 contract addresses per request" on Analyst plan or above. The Demo version of the page (https://docs.coingecko.com/v3.0.1/reference/tokens-data-contract-addresses) says "Supports up to **30 contract addresses** per request". We send 50 only when the pro key is the sole key, else 30, so a fallback mid-report never sends an oversized batch.
- `include=top_pools` (added in v2): each token gets `relationships.top_pools.data[]` items with `type: "pool"` and `id` shaped `solana_<pool address>`. We take the first pool's address for the airdrop price lookup.
- Fields used from `data[].attributes`: `address`, `name`, `symbol`, `image_url`, `price_usd`, and `total_reserve_in_usd`. The docs say `total_reserve_in_usd` is "the total reserve of the requested token only across all its pools", which makes it the reserve cap we need.

### Token info
- Docs: https://docs.coingecko.com/reference/token-info-contract-address
- `GET /onchain/networks/solana/tokens/{address}/info`
- Fields used: `gt_score`. The response also has `gt_score_details`, `mint_authority`, `freeze_authority`, `is_honeypot`, `holders`, and `gt_verified`.
- Also used by `GET /token/{mint}`: `gt_score_details`, `gt_verified`, `mint_authority`, `freeze_authority`, `is_honeypot` and `holders.count`. All listed on the page; a 404 is read as "not indexed".
- Demo access is confirmed by the Demo version of the page, https://docs.coingecko.com/v3.0.1/reference/token-info-contract-address, which shows `gt_score`, `mint_authority` and `freeze_authority` in its example.

### Wallet PnL (cost basis)
- Docs: https://docs.coingecko.com/reference/wallet-pnl and https://docs.coingecko.com/reference/onchain-wallets-overview
- `GET /onchain/wallets/{address}/pnl?networks=solana&per_page=300&page=N&sort=unrealized_pnl_usd_desc`
- Plans: "only available to Analyst, Lite, Pro, and Enterprise plan". **It is not on Demo.** On Demo the call fails, we log it, and the basis stays `unknown`.
- Solana support comes from the changelog entry of 1 Dec 2026 (https://docs.coingecko.com/changelog): "With PnL and Trades by Wallet Address already supporting Solana, all four Wallets endpoints now cover Solana (`solana`)."
- Fields used from `data.attributes.token_stats[]`: `network`, `address`, `average_buy_price_usd`, and `total_buy_count`. We compute cost basis as `average_buy_price_usd * current amount`, and unrealized PnL as `value_usd` (capped) minus that basis. The API's own `unrealized_pnl_usd` can be null and is not capped by liquidity, so we don't use it.
- Pagination (v2): the page documents `page` (default 1) and `per_page` (1 to 300) and no next-page marker in the response. We read pages until one returns fewer than 300 entries, up to 10 pages. If any page fails or the cap is hit, the stats we got are still used for `coingecko_wallet_pnl`, but the PnL counts as incomplete and no airdrop basis is attempted, since "never bought" can't be proven.

### Wallet token transfers (airdrop receipts)
- Docs: https://docs.coingecko.com/reference/wallet-token-transfers and https://docs.coingecko.com/reference/onchain-wallets-overview
- `GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}&direction=in&per_page=300&from=YYYY-MM-DDTHH:MM&to=YYYY-MM-DDTHH:MM[&cursor=...]`
- Plans: "only available to Analyst, Lite, Pro, and Enterprise plan". `solana` is in the page's network list, and the 1 Dec 2026 changelog says "all four Wallets endpoints now cover Solana (`solana`)".
- Limits from the page: `from` and `to` must be sent together, the window "cannot exceed 30 days", and with neither it returns the last 7 days. So we walk 29-day windows back from now, at most 6 (about 174 days). Pagination is cursor based: pass `meta.next_cursor` back as `cursor` until it is null.
- Fields used from `data[]`: `id` (to dedupe across windows), `attributes.direction`, `attributes.token_address`, `attributes.amount_raw` and `attributes.block_timestamp` (UTC). There are no USD fields, hence the OHLCV lookup. The page notes native SOL transfers are not supported yet, which doesn't matter for SPL airdrops.

### Pool OHLCV (price at receipt)
- Docs: https://docs.coingecko.com/reference/pool-ohlcv-contract-address
- `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?before_timestamp={unix}&limit=1&currency=usd&token={mint}`, then `hour` with the same params if minute returns nothing.
- From the page: `before_timestamp` is epoch seconds and the response includes "the candle containing this time", which may include trades just after it. `token` accepts a token address "to invert the chart", so the candle is priced in our token. Candles are `[timestamp, open, high, low, close, volume]` in `data.attributes.ohlcv_list`. Intervals with no swaps are skipped, so the newest candle can be older than the receipt; we only accept it if it is within 24 h. History: "Analyst and above: from September 2021"; the page gives no separate minute/hour retention.
- We use the candle `close`.

## Airdrop basis rule
A position gets `airdrop_value_at_receipt` only when: the pro key is active, PnL is complete and shows no buy of the token (`total_buy_count` 0 or absent), the report is for mainnet, the token is indexed with a top pool, the account isn't frozen or empty, it isn't a major, it isn't already BURN, and it is among the 10 highest-value visible positions that pass these checks. All lookups together get 10 s; on timeout the rest stay `unknown` and the report is not cached. Then the newest inbound transfers covering the held amount are taken (LIFO, at most 3), each valued at `amount_raw / 10^decimals * close`, and summed. Any gap leaves basis `unknown`.

## Not built / unverified
- No live call with a real key has been made. The CoinGecko fixtures in `tests/fixtures/cg_*.json` and the transfer/OHLCV responses built in `tests/test_api.py` follow the documented schemas, but their values are samples, not recordings. The Solana RPC fixtures (`rpc_*.json`) are real mainnet responses, trimmed down.
- Not checked live: whether a 29-day window is accepted exactly at the boundary, the order of `ohlcv_list` (we take the max timestamp, so order doesn't matter), whether `top_pools[0]` is the deepest pool, and whether a Pro key returns 401 or 403 once the plan lapses (both trigger the fallback).
- A 403 on the pro key for a reason other than expiry would also switch to Demo for 10 minutes.
- The airdrop basis can't tell an airdrop from a transfer between the user's own wallets; both are valued at receipt.
- Paid-plan rate limits were not checked. A report makes about 2 RPC calls, 1 to 5 tokens/multi calls, 1 or more PnL pages, up to 25 token info calls (cached 10 min), and up to 10 airdrop lookups of 1 to 6 transfer calls plus 1 to 6 OHLCV calls each (cached 10 min). Reports are cached 60 s, except one with missing data after an upstream failure.
