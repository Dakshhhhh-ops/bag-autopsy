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
- Fields used from `data[].attributes`: `address`, `name`, `symbol`, `image_url`, `price_usd`, `total_reserve_in_usd`, `volume_usd.h24`, `last_trade_timestamp` (unix seconds or ISO, both read) and `coingecko_coin_id`. The docs say `total_reserve_in_usd` is "the total reserve of the requested token only across all its pools", which is the R in the exit math below. Not checked live: that `last_trade_timestamp` is present on tokens/multi; when it is missing, staleness is simply not a rug signal.

### Token info
- Docs: https://docs.coingecko.com/reference/token-info-contract-address
- `GET /onchain/networks/solana/tokens/{address}/info`
- Fields used: `gt_score`, `is_honeypot`, `mint_authority` (market health, below). The response also has `gt_score_details`, `mint_authority`, `freeze_authority`, `is_honeypot`, `holders`, and `gt_verified`.
- Also used by `GET /token/{mint}`: `gt_score_details`, `gt_verified`, `mint_authority`, `freeze_authority`, `is_honeypot` and `holders.count`. All listed on the page; a 404 is read as "not indexed".
- Demo access is confirmed by the Demo version of the page, https://docs.coingecko.com/v3.0.1/reference/token-info-contract-address, which shows `gt_score`, `mint_authority` and `freeze_authority` in its example.

### Wallet PnL (cost basis)
- Docs: https://docs.coingecko.com/reference/wallet-pnl and https://docs.coingecko.com/reference/onchain-wallets-overview
- `GET /onchain/wallets/{address}/pnl?networks=solana&per_page=300&page=N&sort=unrealized_pnl_usd_desc`
- Plans: "only available to Analyst, Lite, Pro, and Enterprise plan". **It is not on Demo.** On Demo the call fails, we log it, and the basis stays `unknown`.
- Solana support comes from the changelog entry of 1 Dec 2026 (https://docs.coingecko.com/changelog): "With PnL and Trades by Wallet Address already supporting Solana, all four Wallets endpoints now cover Solana (`solana`)."
- Fields used from `data.attributes.token_stats[]`: `network`, `address`, `average_buy_price_usd`, `total_buy_count`, `total_buy_token_amount` and `total_sell_token_amount`. We compute cost basis as `average_buy_price_usd * covered`, where `covered = min(current amount, bought - sold)` (see Basis on bought tokens below), and unrealized PnL as `value_usd` (the exit value, see below) times the bought share, minus that basis. The API's own `unrealized_pnl_usd` can be null and is not capped by liquidity, so we don't use it.
- Pagination (v2): the page documents `page` (default 1) and `per_page` (1 to 300) and no next-page marker in the response. We read pages until one returns fewer than 300 entries, up to 10 pages. If any page fails or the cap is hit, the stats we got are still used for `coingecko_wallet_pnl`, but the PnL counts as incomplete and no airdrop basis is attempted, since "never bought" can't be proven.

### Wallet token transfers (airdrop receipts)
- Docs: https://docs.coingecko.com/reference/wallet-token-transfers and https://docs.coingecko.com/reference/onchain-wallets-overview
- `GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}&direction=in&per_page=300&from=YYYY-MM-DDTHH:MM&to=YYYY-MM-DDTHH:MM[&cursor=...]`
- Plans: "only available to Analyst, Lite, Pro, and Enterprise plan". `solana` is in the page's network list, and the 1 Dec 2026 changelog says "all four Wallets endpoints now cover Solana (`solana`)".
- Limits from the page: `from` and `to` must be sent together, the window "cannot exceed 30 days", and with neither it returns the last 7 days. So we walk 29-day windows back from now, at most 6 (about 174 days). Pagination is cursor based: pass `meta.next_cursor` back as `cursor` until it is null.
- Fields used from `data[]`: `id` (to dedupe across windows), `attributes.direction`, `attributes.token_address`, `attributes.amount_raw` and `attributes.block_timestamp` (UTC). There are no USD fields, hence the OHLCV lookup. The page notes native SOL transfers are not supported yet, which doesn't matter for SPL airdrops.

### Pool OHLCV (price at receipt)
- Docs: https://docs.coingecko.com/reference/pool-ohlcv-contract-address
- `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?before_timestamp={unix}&limit=1&currency=usd&token={mint}`. If that gives no candle within 24 h before the receipt, one `hour` call with `before_timestamp={unix + 86400}&limit=48`, so it covers the day before and the day after the receipt.
- From the page: `before_timestamp` is epoch seconds and the response includes "the candle containing this time", which may include trades just after it. `token` accepts a token address "to invert the chart", so the candle is priced in our token. Candles are `[timestamp, open, high, low, close, volume]` in `data.attributes.ohlcv_list`. Intervals with no swaps are skipped, so the newest candle can be older than the receipt; we only accept it if it is within 24 h. History: "Analyst and above: from September 2021"; the page gives no separate minute/hour retention.
- From the hourly candles we take the one containing the receipt, else the newest one up to 24 h before it, else the earliest one up to 24 h after it. The last case is a pool that opened after the airdrop: its first candle is the first price the tokens could have been sold at.
- We use the candle `close`.

## Airdrop basis rule
A position gets `airdrop_value_at_receipt` only when: the pro key is active, PnL is complete and shows no buy of the token (`total_buy_count` 0 or absent), the report is for mainnet, the token is indexed with a top pool, the account isn't frozen or empty, it isn't a major, it isn't already BURN, and it is among the 25 highest-value visible positions that pass these checks. Lookups run 8 at a time (all CoinGecko calls also share the `CG_MAX_CONCURRENCY` cap, 24). The report waits at most `AIRDROP_TIMEOUT_S` (default 8 s; the report deadline stays 20 s); unfinished lookups are marked `timed_out`, the report carries a warning and is not cached, and the lookups keep running in the background so the next request finds their result in the cache. Lookups are shared by wallet, mint and held amount: a request that arrives while one is still running waits on that same lookup (up to its own `AIRDROP_TIMEOUT_S`) instead of starting a duplicate. A background lookup that fails is logged (`background airdrop lookup failed`) and never raised into the event loop. Transfer windows are fetched 3 at a time, stopping after a group once the held amount is covered. Then the newest inbound transfers covering the held amount are taken (LIFO, at most 3), each valued at `amount_raw / 10^decimals * close`, and summed. Any gap leaves no receipt value. Results are cached for 24 h (the key includes the held raw amount, so a changed holding is looked up again), including "nothing found"; a failed lookup is cached for 60 s only.

Each row has `basis_note`: `found`, `no_pool`, `no_receipt`, `too_many_receipts`, `no_price_at_receipt`, `lookup_failed`, `timed_out`, `not_tried` (past the 25-lookup cap), or null when no lookup applied.

## No buy on record
When PnL is complete and shows no buy of a token, and the row is not a major, frozen or empty and still has no basis after the airdrop pass, it gets `basis_source: "no_buy_on_record"` and `cost_basis_usd: 0.0`. `unrealized_pnl_usd` stays null and the verdict is not recomputed, so it stays REVIEW (or BURN on a dead signal) and the summary cost and PnL totals are unchanged. `summary.basis_counts` counts rows per `basis_source`.

## Not built / unverified
- The CoinGecko fixtures in `tests/fixtures/cg_*.json` and the transfer/OHLCV responses built in `tests/test_api.py` follow the documented schemas, but their values are samples, not recordings. The Solana RPC fixtures (`rpc_*.json`) are real mainnet responses, trimmed down.
- Not checked live: whether a 29-day window is accepted exactly at the boundary, the order of `ohlcv_list` (we take the max timestamp, so order doesn't matter), whether `top_pools[0]` is the deepest pool, and whether a Pro key returns 401 or 403 once the plan lapses (both trigger the fallback).
- A 403 on the pro key for a reason other than expiry would also switch to Demo for 10 minutes.
- The airdrop basis can't tell an airdrop from a transfer between the user's own wallets; both are valued at receipt.
- Paid-plan rate limits were not checked. A report makes about 2 RPC calls, 1 to 5 tokens/multi calls, 1 or more PnL pages, and up to 25 airdrop lookups of 1 to 6 transfer calls plus 1 to 6 OHLCV calls each (cached 24 h). Reports make up to 25 token info calls (visible rows worth $1+ at spot), 3 at a time, 10 s in all (cached 10 min, shared with `GET /token/{mint}`). Reports are cached 60 s, except one with missing data after an upstream failure.

## Exit value and market health
- `value_usd` is the exit value, not spot times amount. The pool estimate below is the fallback; see Jupiter quotes for the top rows: with `v = price_usd * amount` and `quote = R/2`, `exit_value = quote * v / (v + quote)` and `exit_impact_pct = v / (v + quote) * 100`. This assumes a 50/50 constant-product pool; concentrated-liquidity pools can be deeper or thinner near the price. `value_uncapped_usd` stays `v`. Unrealized PnL uses the exit value.
- Token info is fetched for visible rows that are indexed, not a major, not frozen, not BURN and worth $1+ at spot, at most 25 per report. A failed call leaves health computed without it.
- `health` per row (pure function in `verdict.py`; missing input is `unknown`, never worse):
  - `likely_rug`: `is_honeypot` is "yes"; or no trade for over 7 days with R under $1,000; or $0 traded in 24 h with R under $1,000; or `mint_authority` "yes" with `gt_score` under 20.
  - `thin_exit`: impact over 10%, or 24 h volume under the bag's value.
  - `exit_ok`: impact 10% or less and 24 h volume at least the bag's value.
- New row fields: `exit_impact_pct`, `volume_24h_usd`, `last_trade_at` (ISO UTC), `health`, `next_step` (one short instruction, or null).
- BURN on a market signal needs all of: R under $50, bag under $1 at spot, no `coingecko_coin_id`, and not stable-like (price 0.97 to 1.03, or "USD" in the symbol). A low reserve that fails any of these is REVIEW with "check the issuer's redeem or bridge page". Likely rugs are SELL only when the exit costs 10% or less and the bag is worth $1+; otherwise REVIEW, never BURN.

## Basis on bought tokens
- Cost covers only tokens the wallet bought and still holds: `covered = min(amount, max(total_buy_token_amount - total_sell_token_amount, 0))`. Tokens that arrived by transfer have no buy price, so they add no cost. When either field is missing, the whole holding is covered (the old rule).
- `basis_note: "partly_received"`: covered is under 99.9% of the holding. The PnL then covers the bought share only: `value_usd * covered / amount - cost_basis_usd`.
- `basis_note: "bought_tokens_sold"`: everything bought was sold, so the held tokens all came by transfer. Cost and PnL are null and the row stays REVIEW.
- Units are not checked live: the docs don't say UI or raw. For tokens with more than 2 decimals, a bought-minus-sold count above `amount * 10^(decimals - 2)` is read as raw units and divided by `10^decimals`. At 2 decimals or fewer raw and UI counts are too close to tell apart, so the count is taken as is.

## Exit cost
- Each row has `exit_cost_usd = (value_uncapped_usd - value_usd) * share`: what selling into its pool costs versus spot, for the same share of the bag the cost basis covers (`covered / amount` when only part was bought, else the whole bag). Null when the price or the exit estimate is unknown.
- `summary.exit_cost_usd` sums, over the rows that have a PnL, the part of each row's own loss the pool causes: `min(exit_cost_usd, max(0, -unrealized_pnl_usd))`. A bag whose spot value is above its cost lost nothing to price, so its whole loss is the pool; a bag in profit adds nothing. Rows with no cost basis have no PnL and add nothing. The sum is capped at the absolute total PnL of those rows, so "includes ~$X lost to thin pools" never exceeds the loss. `unrealized_pnl_usd` keeps its meaning: "if sold now".

## Jupiter quotes
- With `JUP_API_KEY` set, the top `MAX_QUOTES` (default 3: the 4 s `QUOTE_TIMEOUT_S` cap with ~1.05 s spacing fits only 3-4) visible rows by spot value that are indexed, not a major, not frozen, not empty, not BURN and worth $10+ at spot get a real router quote: `GET https://api.jup.ag/swap/v1/quote?inputMint=<mint>&outputMint=<USDC>&amount=<raw>&slippageBps=100`, header `x-api-key`. Without a key no call is made (keyless from Render's shared IP would hit 429s).
- A quoted row gets `value_usd = outAmount / 1e6`, `exit_impact_pct = max(0, (1 - value_usd / value_uncapped_usd) * 100)` against our own spot, and `exit_source: "jupiter_quote"`. Other rows with an estimate say `"pool_estimate"`; rows without one have null.
- One call at a time process-wide, at least 1.05 s apart (free key: 1 request/s). Cached 120 s per mint and raw amount; a failure is cached 60 s.
- Quotes run beside the airdrop and token info lookups, capped at `QUOTE_TIMEOUT_S` (default 4 s). With the 1 s spacing about 4 quotes fit; unquoted rows, 429s, errors and "no route" keep the estimate.

## /health
- `degraded` lists problems that don't stop the service: `coingecko_pro_rejected` (CG_PLAN=pro and a key is set, but the pro key was rejected and calls go to Demo or nowhere) and `coingecko_no_key` (no usable CoinGecko key). `ok` stays true so Render's health check never restarts the service over them. A rejected pro key also logs at ERROR.

## Rate limit and client key
- Each client gets `RATE_LIMIT_PER_MIN` (default 60) hits per sliding minute; `fresh=1` costs 5, so 12 fresh reports a minute. 60 because a NAT'd judge room shares one IP, and cached reports are cheap.
- The key is `CF-Connecting-IP` when present: Cloudflare overwrites it and answered 403 to a client-sent one (tested 14 Dec). Else the last `X-Forwarded-For` hop, else the socket. The first XFF hop is never used, since Render appends to a client-supplied header and hop 0 can be forged.
- The first request logs `client_ip_source` once, with `source` (`cf`, `xff_last` or `socket`) and the hop count, never an IP.
- A 429 carries `Retry-After`: the whole seconds until enough hits leave the window for this request to fit (5 for `fresh=1`, 1 otherwise), at least 1. A hit leaves strictly after 60 s, so a retry after exactly `Retry-After` seconds succeeds.

## RPC fallback
- `RPC_URL` is the primary (a keyed RPC in production). `RPC_FALLBACK_URL` (default the public mainnet RPC) is tried once per token program when the primary call fails: a connection error, non-2xx after retries, a JSON-RPC error or an unreadable body. Mainnet only; skipped when it equals `RPC_URL`. It logs "rpc fallback used" with the program label only.
- Both failing keeps the old path: that program's accounts are missing with a warning, or 502 / the stale report if both programs fail.
