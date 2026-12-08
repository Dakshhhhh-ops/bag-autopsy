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
| `RPC_URL` | `https://api.mainnet-beta.solana.com` | Mainnet RPC |
| `DEVNET_RPC_URL` | `https://api.devnet.solana.com` | Devnet RPC |
| `DEMO_WALLET` | empty | Wallet for `GET /demo` |
| `RATE_LIMIT_PER_MIN` | `30` | Per IP, in memory |

## Endpoints

- `GET /health` returns `{"ok": true, "coingecko_key": bool}`.
- `GET /positions/{wallet}?network=mainnet|devnet` returns the full report. It covers the top 25 positions by value, and wallets with over 150 held mints only get the first 150 priced (majors first). On devnet, every token with a balance is marked BURN so the burn flow can be tested.
- `GET /demo` returns the report for `DEMO_WALLET`. If that is unset or nothing could be priced, it serves `app/demo_fixture.json`.

The shipped `app/demo_fixture.json` uses real token accounts but schema-shaped sample prices. To refresh it with live data once a key is set:

```bash
curl http://localhost:8000/positions/$DEMO_WALLET > app/demo_fixture.json
```

## Verdict rules

They live in `app/verdict.py` and run in this order:

1. A frozen account gets REVIEW ("Frozen by issuer").
2. A zero balance gets BURN, meaning close the account to get its rent back.
3. If CoinGecko did not answer, the token gets REVIEW.
4. A token CoinGecko has not indexed gets REVIEW. Unknown tokens are never burned.
5. A pool reserve under $50 gets BURN.
6. A major token (USDC, USDT, wrapped or staked SOL, JUP, BONK, WIF, JTO, PYTH, RAY) gets KEEP.
7. An unknown cost basis gets REVIEW.
8. Profit or break-even gets KEEP.
9. A loss with a pool reserve of at least $1,000 gets SELL. A loss in a thinner pool gets REVIEW.

`value_usd` is `min(price * amount, reserve_usd)`, because you cannot sell more than the pool holds. `value_uncapped_usd` keeps the raw number.

## Deploy (Render)

`render.yaml` describes a free Python web service with `rootDir: backend`. Render only reads blueprints from the repo root, so copy it there before you connect the repo. Set `CG_API_KEY` in the Render dashboard.

Data provided by [CoinGecko API](https://www.coingecko.com/en/api).
