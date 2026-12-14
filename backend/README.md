# Bag Autopsy API

Backend for the Bag Autopsy Android app. It reads a wallet's SPL and Token-2022 accounts from Solana RPC, prices them with the CoinGecko onchain API, and gives each token a verdict: SELL, BURN, KEEP or REVIEW. The CoinGecko key stays on the server.

## Run locally

```bash
cd backend
pip install -r requirements-dev.txt   # runtime deps (pinned) + pytest
cp .env.example .env                  # then put your key in .env, or export the vars
uvicorn app.main:app --reload --port 8000
python -m pytest -q                   # tests use recorded fixtures, no network (217 passed)
```

`requirements.txt` holds only the runtime deps pinned to exact versions (fastapi, uvicorn[standard], httpx); pytest lives in `requirements-dev.txt`. Render's build still uses `requirements.txt`.

The app does not load `.env` by itself. Export the variables in your shell or let your host set them.

## Environment

| Var | Default | Notes |
|---|---|---|
| `CG_API_KEY` | empty | Without it, CoinGecko is skipped and held tokens come back as REVIEW |
| `CG_PLAN` | `demo` | `demo` uses api.coingecko.com, `pro` uses pro-api.coingecko.com |
| `CG_DEMO_API_KEY` | empty | Fallback key. If the pro key gets 401/403 (for example after it expires), price and reserve calls switch to the Demo API for 10 minutes at a time. Cost basis is then `unknown` |
| `MAX_PRICED_MINTS` | `150` | Held mints priced per report (majors first, then tokens in the wallet's PnL). The rest are REVIEW with a "Not priced" reason |
| `RPC_URL` | `https://api.mainnet-beta.solana.com` | Mainnet RPC (a keyed one, e.g. Helius, in production) |
| `RPC_FALLBACK_URL` | `https://api.mainnet-beta.solana.com` | Mainnet only. Tried once per token program when `RPC_URL` fails; skipped when it equals `RPC_URL` |
| `DEVNET_RPC_URL` | `https://api.devnet.solana.com` | Devnet RPC |
| `MAX_AIRDROP_LOOKUPS` | `25` | Airdrop basis lookups per report |
| `AIRDROP_TIMEOUT_S` | `8` | Seconds a report waits for airdrop lookups. Unfinished ones keep running and fill the 24 h cache for the next request |
| `REPORT_DEADLINE_S` | `20` | A report that takes longer returns 504 "Report took too long, try again in a moment", or the last complete report for that wallet if one exists |
| `CG_MAX_CONCURRENCY` | `24` | CoinGecko calls in flight per process |
| `DEMO_WALLET` | empty | Optional. Default wallet for `scripts/snapshot_demo.py`; `GET /demo` never rebuilds it live |
| `RATE_LIMIT_PER_MIN` | `60` | Per client, in memory. The key is `CF-Connecting-IP`, else the last `X-Forwarded-For` hop, else the socket address. A 429 carries `Retry-After` |
| `JUP_API_KEY` | empty | Optional. Turns on Jupiter quotes for the top rows' exit value; without it no Jupiter call is made |
| `MAX_QUOTES` | `3` | Jupiter quotes per report (more do not fit the 4 s quote timeout) |
| `QUOTE_TIMEOUT_S` | `4` | Seconds a report waits for Jupiter quotes; unquoted rows keep the pool estimate |
| `RENDER_GIT_COMMIT` | set by Render | Shown by `GET /version` |

## Endpoints

- `GET /health` returns `{"ok": true, "coingecko_key": bool, "coingecko_plan": "pro"|"demo"|null, "degraded": [...]}`. `degraded` can hold `coingecko_pro_rejected` and `coingecko_no_key`; `ok` stays true.
- `GET /version` returns `{"app": "bag-autopsy-api", "git_sha": "<RENDER_GIT_COMMIT or null>"}`.
- `GET /positions/{wallet}?network=mainnet|devnet&fresh=` returns the full report, cached for 60 s per wallet and network (`fresh=1` skips the cache, for after a sell or burn). Concurrent requests for the same wallet, including `fresh=1`, share one build; all upstream calls share one pooled HTTP client and the two token programs are read in parallel. When live data fails (Solana RPC down, or the deadline is hit) and a complete report for the wallet was built in the last 30 minutes, it returns that report with `"stale": true` and a first warning "Live data unavailable; showing the report from <generated_at> UTC". Fresh reports carry no `stale` key. A report with data missing because an upstream call failed (RPC, a CoinGecko batch, or wallet PnL on the pro plan) is not cached, so the next request retries. It lists 25 positions (known cost first, then by value) plus up to 32 dead accounts past that cut. On devnet, every token with a balance is marked BURN so the burn flow can be tested.
- `GET /demo` always answers at once with the stored report in `app/demo_fixture.json`, byte for byte, so it matches the README and video. A captured snapshot carries `snapshot: true`, `captured_at` and `source_call`; until one is captured the file holds example rows.
- `GET /token/{mint}` returns the CoinGecko facts behind a verdict for the detail view: `price_usd`, `reserve_usd`, `gt_score`, `gt_score_details`, `gt_verified`, `mint_authority`, `freeze_authority`, `is_honeypot`, `holders_count`, plus `field_sources` (the CoinGecko endpoint and field each value came from), `sources` links and `attribution`. 400 for a bad address, 404 if CoinGecko has not indexed it, 502 if CoinGecko is down, 503 with no key.

### Report fields added in v2 (all additive)

- Top level: `coingecko_plan` (`"pro"`, `"demo"` or `null`) and `warnings`, a list of plain-English notes about anything partial (an RPC program call failed, a CoinGecko batch failed, demo key in use, more mints than `MAX_PRICED_MINTS`).
- `summary.hidden_positions`: positions not in the report. `summary.dead_count` and `summary.rent_reclaimable_sol` count only the BURN accounts in the report, since hidden ones cannot be picked; accounts whose close is blocked add no rent.
- `summary.unpriced_mints`: held mints past `MAX_PRICED_MINTS`.
- Per position: `basis_received_at` (ISO time of the earliest receipt used for an airdrop basis, else null), `is_native` (wrapped SOL account) and `close_blocked_reason` (why the wallet cannot close the account yet: a close authority held by another key, withheld Token-2022 transfer fees, or a confidential transfer extension; else null).

### Cost basis

- `coingecko_wallet_pnl`: the wallet bought the token. Basis is `average_buy_price_usd * amount` (Analyst plan or above, all pages read).
- `airdrop_value_at_receipt`: PnL is complete and shows no buy, so the tokens were received. The backend finds the newest inbound transfers that cover the current amount (searching back about 174 days in 29-day windows), prices each at its receipt time from the token's top pool OHLCV (minute candle, else one hourly call covering the day around the receipt), and sums them. Up to 25 tokens per report, 8 at a time; results are cached 24 h per token and held amount, a failed lookup 60 s.
- `no_buy_on_record`: PnL is complete and shows no buy, but no receipt value was found. `cost_basis_usd` is 0, it is left out of the PnL totals, and the verdict is not changed by it (REVIEW, or BURN on a dead signal; never KEEP or SELL). `basis_note` says why: `no_pool`, `no_receipt`, `too_many_receipts`, `no_price_at_receipt`, `lookup_failed`, `timed_out` or `not_tried`.
- `unknown` in every other case: no key, demo key, PnL incomplete, majors, frozen or empty accounts. Nothing is guessed. `summary.basis_counts` counts rows per basis.

### Failure handling

CoinGecko and RPC calls time out after 10 s and retry 429, 5xx and network errors up to 3 times with backoff (0.5 s, 1 s, honouring `Retry-After`). A failed CoinGecko batch only marks its own tokens REVIEW. A failed RPC program call or an unparseable account drops only those accounts and adds a warning. Only when both RPC calls fail does `/positions` return 502; an unexpected error is also a 502, never a 500.

### Logs

One JSON object per line on stderr (`ts`, `level`, `logger`, `msg`, plus fields such as `path`, `status`, `ms`). Query strings are stripped from logged URLs and errors, so RPC keys in `?api-key=` never reach the logs. Wallet addresses, including in the request path and errors, are shortened to their first and last four characters.

### Demo snapshot

```bash
python scripts/snapshot_demo.py <wallet>          # or set DEMO_WALLET; --api http://127.0.0.1:8000 for a local server
```

It calls `GET /positions/<wallet>?network=mainnet&fresh=1` on the public API and writes the result, marked as a snapshot, to `app/demo_fixture.json` and `../app/fixtures/sample.json`. It writes nothing if the report is stale, carries a warning, or has no priced rows. No keys are read.

## Verdict rules

They live in `app/verdict.py`; the full table, market health rules and exit value maths are in the root [README](../README.md) and [API_NOTES.md](API_NOTES.md). The safety rule: a held token is BURN only on a positive dead signal (indexed, pool reserve under $50, bag under $1 at spot, no CoinGecko coin listing, not stable-like). Missing data gives REVIEW. Majors are checked before any market data.

`value_usd` is the exit value from a 50/50 constant-product pool model, not spot times amount; `value_uncapped_usd` keeps the spot number.

## Deploy (Render)

`render.yaml` describes a free Python web service with `rootDir: backend`. Render only reads blueprints from the repo root, so copy it there before you connect the repo. Set `CG_API_KEY` (and `CG_DEMO_API_KEY` as the fallback) in the Render dashboard.

Data provided by [CoinGecko API](https://www.coingecko.com/en/api).
