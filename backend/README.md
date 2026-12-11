# Bag Autopsy API

Backend for the Bag Autopsy Android app. It reads a wallet's SPL and Token-2022 accounts from Solana RPC, prices them with the CoinGecko onchain API, and gives each token a verdict: SELL, BURN, KEEP or REVIEW. The CoinGecko key stays on the server.

## Run locally

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env          # then put your key in .env, or export the vars
uvicorn app.main:app --reload --port 8000
python -m pytest -q           # tests use recorded fixtures, no network
```

The app does not load `.env` by itself. Export the variables in your shell or let your host set them.

## Environment

| Var | Default | Notes |
|---|---|---|
| `CG_API_KEY` | empty | Without it, CoinGecko is skipped and held tokens come back as REVIEW |
| `CG_PLAN` | `demo` | `demo` uses api.coingecko.com, `pro` uses pro-api.coingecko.com |
| `CG_DEMO_API_KEY` | empty | Fallback key. If the pro key gets 401/403 (for example after it expires), price and reserve calls switch to the Demo API for 10 minutes at a time. Cost basis is then `unknown` |
| `MAX_PRICED_MINTS` | `150` | Held mints priced per report (majors first, then tokens in the wallet's PnL). The rest are REVIEW with a "Not priced" reason |
| `RPC_URL` | `https://api.mainnet-beta.solana.com` | Mainnet RPC |
| `DEVNET_RPC_URL` | `https://api.devnet.solana.com` | Devnet RPC |
| `DEMO_WALLET` | empty | Wallet for `GET /demo` |
| `RATE_LIMIT_PER_MIN` | `30` | Per IP, in memory. The IP is the last `X-Forwarded-For` hop (the one Render adds), else the socket address |
| `RENDER_GIT_COMMIT` | set by Render | Shown by `GET /version` |

## Endpoints

- `GET /health` returns `{"ok": true, "coingecko_key": bool, "coingecko_plan": "pro"|"demo"|null}`.
- `GET /version` returns `{"app": "bag-autopsy-api", "git_sha": "<RENDER_GIT_COMMIT or null>"}`.
- `GET /positions/{wallet}?network=mainnet|devnet` returns the full report, cached for 60 s per wallet and network. A report with data missing because an upstream call failed (RPC, a CoinGecko batch, or wallet PnL on the pro plan) is not cached, so the next request retries. It lists 25 positions (known cost first, then by value) plus up to 32 dead accounts past that cut. On devnet, every token with a balance is marked BURN so the burn flow can be tested.
- `GET /demo` returns the report for `DEMO_WALLET`. If that is unset or nothing could be priced, it serves `app/demo_fixture.json`.
- `GET /token/{mint}` returns the CoinGecko facts behind a verdict for the detail view: `price_usd`, `reserve_usd`, `gt_score`, `gt_score_details`, `gt_verified`, `mint_authority`, `freeze_authority`, `is_honeypot`, `holders_count`, plus `field_sources` (the CoinGecko endpoint and field each value came from), `sources` links and `attribution`. 400 for a bad address, 404 if CoinGecko has not indexed it, 502 if CoinGecko is down, 503 with no key.

### Report fields added in v2 (all additive)

- Top level: `coingecko_plan` (`"pro"`, `"demo"` or `null`) and `warnings`, a list of plain-English notes about anything partial (an RPC program call failed, a CoinGecko batch failed, demo key in use, more mints than `MAX_PRICED_MINTS`).
- `summary.hidden_positions`: positions not in the report. `summary.dead_count` and `summary.rent_reclaimable_sol` count only the BURN accounts in the report, since hidden ones cannot be picked; accounts whose close is blocked add no rent.
- `summary.unpriced_mints`: held mints past `MAX_PRICED_MINTS`.
- Per position: `basis_received_at` (ISO time of the earliest receipt used for an airdrop basis, else null), `is_native` (wrapped SOL account) and `close_blocked_reason` (why the wallet cannot close the account yet: a close authority held by another key, withheld Token-2022 transfer fees, or a confidential transfer extension; else null).

### Cost basis

- `coingecko_wallet_pnl`: the wallet bought the token. Basis is `average_buy_price_usd * amount` (Analyst plan or above, all pages read).
- `airdrop_value_at_receipt`: PnL is complete and shows no buy, so the tokens were received. The backend finds the newest inbound transfers that cover the current amount (searching back about 174 days in 29-day windows), prices each at its receipt time from the token's top pool OHLCV (minute candle, else hour; the candle must be within a day of the receipt), and sums them. Done for at most 10 visible positions per report.
- `unknown` in every other case: no key, demo key, PnL incomplete, receipts not found, more than 3 receipts needed, no pool, or no price near the receipt time. Nothing is guessed.

### Failure handling

CoinGecko and RPC calls time out after 10 s and retry 429, 5xx and network errors up to 3 times with backoff (0.5 s, 1 s, honouring `Retry-After`). A failed CoinGecko batch only marks its own tokens REVIEW. A failed RPC program call or an unparseable account drops only those accounts and adds a warning. Only when both RPC calls fail does `/positions` return 502; an unexpected error is also a 502, never a 500.

### Logs

One JSON object per line on stderr (`ts`, `level`, `logger`, `msg`, plus fields such as `path`, `status`, `ms`). Query strings are stripped from logged URLs and errors, so RPC keys in `?api-key=` never reach the logs.

The shipped `app/demo_fixture.json` uses real token accounts but schema-shaped sample prices. To refresh it with live data once a key is set:

```bash
curl http://localhost:8000/positions/$DEMO_WALLET > app/demo_fixture.json
```

## Verdict rules

They live in `app/verdict.py` and run in this order:

1. A frozen account gets REVIEW ("Frozen by issuer").
2. A zero balance gets BURN, meaning close the account to get its rent back.
3. A major token (USDC, USDT, wrapped or staked SOL, JUP, BONK, WIF, JTO, PYTH, RAY) gets KEEP. This runs before any market check, so missing or odd market data can never burn a major.
4. If CoinGecko did not answer, the token gets REVIEW.
5. A token CoinGecko has not indexed gets REVIEW. Unknown tokens are never burned.
6. A pool reserve under $50 gets BURN.
7. An unknown cost basis gets REVIEW.
8. Profit, or a loss under one cent, gets KEEP.
9. A loss with a pool reserve of at least $1,000 gets SELL. A loss in a thinner pool gets REVIEW.

`value_usd` is `min(price * amount, reserve_usd)`, because you cannot sell more than the pool holds. `value_uncapped_usd` keeps the raw number.

## Deploy (Render)

`render.yaml` describes a free Python web service with `rootDir: backend`. Render only reads blueprints from the repo root, so copy it there before you connect the repo. Set `CG_API_KEY` (and `CG_DEMO_API_KEY` as the fallback) in the Render dashboard.

Data provided by [CoinGecko API](https://www.coingecko.com/en/api).
