# Bag Autopsy

**Your wallet says $85,191. The pools would pay you $1,507.** Bag Autopsy shows the real exit value of every Solana bag from CoinGecko data, then sells or burns it through your Seeker wallet.

The post-mortem for your Solana bags, on your phone. For every memecoin and airdrop in your wallet it shows what you paid (CoinGecko wallet PnL), what it was worth the day it landed (pool OHLCV at that minute), and what the pool will really pay you now (CoinGecko pool reserve, not the paper price).

**On a real mainnet wallet (snapshot of 11 Dec 2026), NOAH and MOSHI are worth $85,191 on paper, $71,618 more than they cost. Their pools would pay out about $1,507. Bag Autopsy prices the exit, not the paper: on that wallet 6 bags are down $32,610, one (W) is marked to sell, 4 are stuck in thin or untraded pools (two of them, NOAH and MOSHI, would lose 97-99% to the exit), and 17 dead accounts hold about 0.0341 SOL of rent.**

Then act on it: sell what can be sold through Jupiter (to USDC or SKR), and burn and close the dead accounts for their rent. Every step is signed in your own wallet over Mobile Wallet Adapter (Seed Vault on Seeker). Not tax or financial advice.

**[Download APK (v1.0.9)](https://github.com/Dakshhhhh-ops/bag-autopsy/releases/download/v1.0.9/bag-autopsy-v1.0.9.apk)** · [Release notes](https://github.com/Dakshhhhh-ops/bag-autopsy/releases/tag/v1.0.9) · **[Watch the demo](https://youtu.be/8xgl-fQGkoM)** · [Launch post on X](https://x.com/not_dakshh/status/2132883226863767906) · [Website](https://dakshhhhh-ops.github.io/bag-autopsy)

<img src="docs/img/02-demo-report.png" width="200" alt="Demo report for a real mainnet wallet: -$32,421 net, 6 bags at a loss: -$32,610 · 3 in profit; 2 airdrops were worth $0.19 the day they landed, now $0.70; get back about 0.0341 SOL from 17 dead accounts"> <img src="docs/img/03-xray.png" width="200" alt="The same report further down: W marked SELL at $465.97, down $9,190, then Stuck: pool too thin to sell, with NOAH, MOSHI and PERRY at a loss"> <img src="docs/img/09-toe-tag.png" width="200" alt="Toe tag card for the demo wallet: 6 bags at a loss, -$32,610; 1 of 6 worth selling; 17 dead accounts, about 0.0341 SOL rent back; Share button"> <img src="docs/img/06-burn-confirm.png" width="200" alt="Burn and close confirm dialog for 2 devnet test accounts: each mint, 2 x 0.000754 SOL = 0.00151 SOL rent back, cannot be undone"> <img src="docs/img/08-receipts.png" width="200" alt="Receipts screen: SOL recovered total, Export CSV, and a Solscan link per transaction">

## Try it in 60 seconds

1. Download the APK above and install it (allow installs from unknown sources when Android asks). About 83 MB, runs on arm64 phones and x86_64 emulators.
2. Tap **Open demo autopsy**. Opens instantly from a snapshot in the APK, no wallet needed. It is a real mainnet wallet captured 11 Dec 2026 21:27 UTC (12 Dec in IST, so the banner may say "Dec 12"), read-only.
3. Or set **Network** to **Mainnet**, tap **Connect wallet** and then **Autopsy my wallet** (Seed Vault on Seeker, any MWA wallet elsewhere).

The backend runs on Render's free tier and can take about 50 s to wake up for a live report. The demo does not wait for it.

### Test the burn flow on devnet (no real funds)

The app opens on devnet. Install Fake Wallet ([releases](https://github.com/solana-mobile/mobile-wallet-adapter/releases)), tap **Connect wallet**, **Request devnet airdrop (1 SOL)**, then **Mint me 10 test bags**. If the faucet refuses, the app copies your address and opens faucet.solana.com; request SOL there, come back and pull to refresh. Tick the BURN rows, tap **Burn & close** and approve in the wallet. A card shows the SOL that came back, and **Receipts** links each transaction on Solscan.

To look at any wallet read-only on live data, switch to **Mainnet** and paste its address into **X-ray any address**.

### Sign and share your toe tag (v1.0.8)

On any report, **Toe tag** opens a card with the headline numbers. On your own connected wallet, **Sign with your wallet (free)** asks the wallet to sign the card's 8 lines as a message over Mobile Wallet Adapter (`signMessages`, Seed Vault on Seeker). It is a message signature, not a transaction: nothing is sent and no SOL moves. The card then shows the signer and the start of the signature, and **Share** sends it as an image. The demo and X-rayed addresses can be shared but not signed.

<img src="docs/img/09-toe-tag.png" width="200" alt="Toe tag card for the demo wallet"> <img src="docs/img/10-sign-message.png" width="200" alt="Fake Wallet on devnet asking to sign one message for Bag Autopsy"> <img src="docs/img/11-signed-tag.png" width="200" alt="Toe tag card on devnet after signing: Signed by 8zDA..29ks, and the note: signed by your wallet, nothing was sent and no SOL was spent">

## Why not a wallet cleaner?

Good Seeker apps already tell you what to do with each token. [Airdrop Inbox](https://github.com/cyberhooman/airdrop-inbox) gives every token that lands a sell, burn or leave verdict. [Haul](https://github.com/sieralabs/haul) compares the market mark, pool reserve and a Jupiter quote and says keep, sell or burn. [TailSweep](https://github.com/31nokalos/tailsweep) grades every token and burns and closes in one approval. [Exit Plan](https://github.com/emilhuseyn/exit-plan) shows paper value against what a full exit pays.
They judge a token by its value today. Bag Autopsy measures it against what you paid, and shows which losses cannot be exited at all:

- **Cost per bag.** CoinGecko wallet PnL average buy price for tokens you bought. Tokens with no known cost are marked unknown, not guessed.
- **Airdrop value at receipt.** The pool price at the minute each airdrop landed, so "free" tokens get a real starting value.
- **Exit check.** Value now is what selling the whole bag into the pool would return, and SELL is only suggested when the pool can take it.
- **Guards before signing.** Every transaction is simulated; sells may only call an allowlist of programs, stop above 5% price impact and re-quote if you wait over 30 s; a burn takes at most 32 accounts; missing data gives REVIEW, never BURN. A live mainnet sell quote at 9.9% impact was refused by this guard on 14 Dec 2026 ([`video/proof/refusal.json`](video/proof/refusal.json)).

## How CoinGecko API is used

Each number and verdict in a report comes from these CoinGecko onchain endpoints (`backend/app/coingecko.py`). The app calls a small FastAPI backend, so the key never ships in the APK.

Each headline number names the endpoint behind it.

| Endpoint | What it feeds | Why it matters |
|---|---|---|
| `GET /onchain/wallets/{wallet}/pnl?networks=solana` | Average buy price per token | Cost basis for tokens the wallet bought, so a loss is measured against what was paid |
| `GET /onchain/networks/solana/wallets/{wallet}/transfers?direction=in` | When each inbound transfer of a token landed, and how much | Dates the airdrops: tokens that PnL shows were never bought |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute` (`/hour` if no minute candle) | The pool's price at the minute a transfer landed | Airdrop value at receipt, so "free" tokens get a real starting value |
| `GET /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | Price, pool reserve, 24 h volume, last trade, top pool | Exit value (what selling the whole bag into that reserve returns), market health, the pool for the OHLCV call, and the dead signal behind BURN |
| `GET /onchain/networks/solana/tokens/{address}/info` | GT score, honeypot flag, mint authority | Rug signals in the market health label, up to 25 rows per report |

What that produced on the demo report, a snapshot of public wallet F2vLK…FVvm captured 11 Dec 2026 21:27 UTC (12 Dec 02:57 IST, which is why the app can show "Dec 12"), stored in `app/fixtures/sample.json`:

- 41 rows shown. 35 have a cost answer from CoinGecko: 16 bought (wallet PnL average buy price), 2 airdrops priced at receipt, and 17 where wallet PnL shows no buy, so cost counts as $0. 6 are marked unknown, not guessed.
- 1 row is marked to sell: W, bought for $9,656, worth $466 now, in a pool that can take it (~0.2% impact). The demo is read-only; nothing was sold.
- NOAH and MOSHI: paper value $85,191 (price x amount) against a cost of $13,573, but their pools hold $1,644 and $1,436 and had no trades in 24 h, so selling would lose 98.7% and 96.8%. Exit value is about $1,507: both are a loss of $12,066 the paper price hides.
- Of 6 bags at a loss, 1 is marked to sell. 4 sit in pools with no trades in 24 h, and selling would cost 3-99% of what is left (NOAH 98.7%, MOSHI 96.8%, PERRY 5.2%, Bidenomics 3.3%), so the app lists them under "Stuck: pool too thin to sell" (renamed "Stuck: thin or quiet pool" in the next build) instead of offering a sell it cannot back. The sixth, JUP, is a major and stays KEEP.
- The 2 airdrops were worth $0.19 the day they landed and $0.70 at capture.
- 17 rows are marked to burn, with about 0.0341 SOL of rent to reclaim.
- Net across rows with a known cost: -$32,421 (6 bags at a loss, -$32,610; 3 in profit).
- Of that loss, about $12,075 is the cost of selling into thin pools (`summary.exit_cost_usd`): each bag counts only the part of its own loss its pool causes, so NOAH ($3,776) and MOSHI ($8,290) count in full and bags in profit add nothing. (Each row's own `exit_cost_usd` is paper value minus exit value, before that cap, so on NOAH it is larger than the loss; only the summary is capped.) From v1.0.9 the demo headline shows it as "Includes ~$12,075 lost to selling into thin pools".

The in-app demo always shows this snapshot. A live X-ray of the same address gives different numbers: the wallet keeps trading and received about 301k more W after the capture, and its live total moves by thousands of dollars a day.

Speed, measured 11 Dec 2026 on the deployed backend: a mainnet wallet holding 1,052 tokens built its report in 8.2 s fresh and 0.5 s cached.

A token becomes BURN only on a positive dead signal (indexed by CoinGecko, pool reserve under $50, bag under $1). Missing data or an error gives REVIEW, never BURN. The free Analyst key ends 31 Dec 2026; after that prices still work and cost shows unknown.

## How Solana Mobile is used

- Built on the Solana Mobile `expo-web3js-minimal` template. Every signature goes through Mobile Wallet Adapter `signAndSendTransactions` (Seed Vault on Seeker, Fake Wallet elsewhere).
- Burn: `burnChecked` + `closeAccount` for SPL Token and Token-2022, 8 accounts per transaction, each simulated, all sent in one MWA request.
- Sell: Jupiter swap to USDC or SKR, stopped if price impact is over 5%, checked instruction by instruction and simulated before the wallet sees it.
- SKR is never burned or sold. Seeker Genesis Tokens are detected on chain and skipped; a wallet holding one gets a **Seeker verified** badge.

## Setup

Both halves ship a `.env.example` with no real values: [`backend/.env.example`](backend/.env.example) and [`app/.env.example`](app/.env.example). All variables are listed under "Environment variables" below.

Backend: `cd backend && pip install -r requirements.txt && uvicorn app.main:app --port 8000` (export `CG_API_KEY`; the backend does not read `.env` itself).
App: `cd app && npm install && npx expo start --dev-client` (set `EXPO_PUBLIC_API_URL`; MWA needs a dev build, not Expo Go). Release APK: `eas build -p android --profile preview`.
Tests: `cd backend && pip install -r requirements-dev.txt && python -m pytest -q` gives 243 passed; `cd app && npx jest` gives 221 passed in 25 suites (both run 14 Dec 2026 on the main branch).
Built for the Long Tail hackathon, which opened 1 December 2026 (first commit 9 Dec 2026; template scaffold commit 91fb6ba).

<details><summary>More screenshots</summary>

<img src="docs/img/01-home.png" width="200" alt="Home screen: what your bags cost you and what you can still get back; open the demo autopsy or connect a wallet"> <img src="docs/img/04-connect.png" width="200" alt="Home screen with a devnet wallet connected: Autopsy my wallet"> <img src="docs/img/05-test-bags.png" width="200" alt="Devnet report with 10 test bags marked BURN: 0.0075 SOL to get back"> <img src="docs/img/07-wallet-sign.png" width="200" alt="Fake Wallet asking to sign 2 transactions">

</details>

<details><summary>Cost and value maths</summary>

For each token account in the wallet (SPL Token and Token-2022) the report shows value now, cost, profit or loss, market health, a verdict, the reasons behind it and a "Next:" step.

**Cost** has three bases (`basis_source`, from `backend/app/positions.py` and `backend/app/coingecko.py`):

- `coingecko_wallet_pnl`: the wallet bought the token. Cost is CoinGecko's wallet PnL `average_buy_price_usd` times the amount held now.
- `airdrop_value_at_receipt`: PnL is complete and shows no buy, so the tokens were received. The backend finds the newest inbound transfers that cover the amount held (at most 3 receipts, searched back in 29-day windows, up to 6 windows), prices each one at its receipt time from the token's top pool OHLCV (minute candle, else one hourly call covering the day around the receipt: the candle containing the receipt, else the newest one up to 24 hours before it, else the first candle up to 24 hours after it, since a pool opened after the airdrop first trades there), and sums them. Up to 25 tokens get this lookup, 8 at a time. The report waits at most `AIRDROP_TIMEOUT_S` (5 s); unfinished lookups keep running and the next refresh shows their cost. Results, including "nothing found", are cached for 24 hours per token and held amount; a failed lookup is retried after 60 s.
- `no_buy_on_record`: PnL is complete and shows no buy, but no receipt value was found. The cost is 0 because nothing was paid on record; the app says "Paid: no buy found by CoinGecko" instead of a dollar figure. It does not count toward the PnL totals and does not change the verdict, so such a token stays REVIEW (or BURN on a dead signal), never KEEP or SELL. Each row also carries `basis_note` saying why the receipt value is missing: `no_pool`, `no_receipt`, `too_many_receipts`, `no_price_at_receipt`, `lookup_failed`, `timed_out` or `not_tried` (past the 25-lookup cap).
- Otherwise (majors, frozen or empty accounts, or PnL incomplete) cost is unknown. Nothing is guessed. `summary.basis_counts` counts rows per basis.

**Value now** (`value_usd`) is what selling the whole bag would return: with v = price x amount and quote = reserve/2, exit value = quote x v / (v + quote) and price impact = v / (v + quote). This assumes a 50/50 constant-product pool; concentrated-liquidity pools differ. The spot number is kept as `value_uncapped_usd`. Profit or loss uses the exit value.

**The headline** covers rows with a known cost: the net profit or loss as the big number, with "{n} bags at a loss: -$x · {m} in profit" under it. With no known cost anywhere, the rent you can reclaim is the headline instead, never a $0.00. Below that: the airdrop line ("{n} airdrops were worth $x the day they landed. Now $y."), "Estimate from CoinGecko data. Not tax or financial advice.", how many tokens have unknown cost, and the rent you can reclaim in SOL. **Share my autopsy** sends the same summary through the Android share sheet.

</details>

<details><summary>Verdict rules and market health</summary>

Market health per token: **Likely rug** (CoinGecko honeypot flag; or no trade for 7+ days, or $0 traded in 24 h, with under $1,000 in the pool; or the issuer can still mint and GT score is under 20), **Thin exit** (impact over 10%, or less traded in 24 h than the bag is worth), **Exit possible** (impact 10% or less and enough 24 h volume), else **unknown**. Missing data is always "unknown", never worse.

Rules live in `backend/app/verdict.py`, run top to bottom, and the first match wins.

| # | When | Verdict |
|---|------|---------|
| 1 | Account frozen by the issuer | REVIEW (nothing can be done from this wallet) |
| 2 | Balance is 0 | BURN (close the account, rent comes back) |
| 3 | Major token (USDC, USDT, wrapped SOL, mSOL, JitoSOL, bSOL, JUP, BONK, WIF, JTO, PYTH, RAY, PYUSD, WETH, cbBTC, SKR) | KEEP, never SELL or BURN |
| 4 | Market data unavailable | REVIEW |
| 5 | Not indexed by CoinGecko | REVIEW (decimals 0 and amount 1: "looks like an NFT or LP position") |
| 6 | Pool reserve under $50, bag under $1, no CoinGecko coin listing, not stable-like | BURN. Reserve under $50 failing any of these: REVIEW, check the issuer's redeem or bridge page |
| 7 | Likely rug, exit costs 10% or less, bag worth $1+ | SELL |
| 8 | Likely rug otherwise | REVIEW, never BURN |
| 9 | Cost unknown | REVIEW, labelled "Exit possible" / "Thin exit" / "Market depth unknown" with the numbers |
| 10 | In profit or about break-even | KEEP |
| 11 | At a loss, exit possible | SELL |
| 12 | At a loss, thin or unknown exit | REVIEW with the impact % |

Tokens with `basis_source: "no_buy_on_record"` never get KEEP or SELL from rules 10 to 12. Up to 25 tokens per report get a CoinGecko token info lookup, 3 at a time, 10 s in all. On devnet every token with a balance is BURN ("Devnet test token, no market data") so the burn flow can be tested; tokens past the pricing cap are REVIEW ("Not priced").

</details>

<details><summary>Sell and burn safety checks</summary>

Actions are on only when the connected wallet is looking at its own report on the same network. The demo, X-ray and sample data are read-only.

**Sell** (`app/lib/jupiter.ts`, mainnet only). Rows with a SELL verdict get **Sell (Jupiter)** into USDC or SKR. The app re-reads the balance from chain, gets a Jupiter quote for the whole balance (1% max slippage) and shows the output and price impact. Before signing:

- the token must not be a major, whatever verdict the backend sent; the quote must match the sell (input mint, chosen output, raw amount); impact over 5%, or not reported, stops the sale; the fee payer must be the connected wallet;
- if you wait over 30 s on the dialog, the quote is fetched again and its impact re-checked;
- the transaction may only call Compute Budget, System, Token, Token-2022, Associated Token Account and the Jupiter v6 program (address lookup tables resolved first). Top-level token instructions are limited to InitializeAccount3, SyncNative, CloseAccount (rent back to you), Transfer and TransferChecked (only from your own accounts for the two mints in the trade). System instructions are limited to CreateAccount, Transfer and CreateAccountWithSeed from your wallet, at most 0.01 SOL each;
- the swap is simulated and refused if more input tokens leave than quoted, or your SOL drops by more than 0.02.

The swap carries a capped priority fee (high, max 0.0002 SOL) and is confirmed against Jupiter's blockhash expiry. Jupiter calls time out after 10 s and fall back from lite-api.jup.ag to api.jup.ag on network error, 404 or 429. After a sell that empties the account, the app offers to close it for about 0.002 SOL back, through the burn checks below.

**Evidence that the sell guard fires on mainnet.** On 14 Dec 2026 10:57 UTC a live Jupiter quote to sell 25,000,000 Percolator (`8PzF…pump`) for USDC came back with 9.9% price impact (route Pump.fun Amm > BisonFi, slot 481384112). `assertPriceImpact` in `app/lib/jupiter.ts` (`MAX_PRICE_IMPACT = 0.05`) refused it with "Price impact 9.9% is over 5%, not selling. The pool is too thin." Nothing was signed or sent. The quote and result are saved in [`video/proof/refusal.json`](video/proof/refusal.json) and [`refusal.txt`](video/proof/refusal.txt). No sale and no mainnet burn has been executed. The only executed money transaction in the demo is a devnet burn and close of 2 test accounts with a Fake Wallet test wallet: +0.00150 SOL (0.00151 SOL rent minus the 0.000005 SOL network fee).

**Burn & close** (`app/lib/burn.ts`, `app/lib/chain.ts`). Tick BURN or REVIEW rows (at most 32 at a time). Rows that are not BURN, or still show value, need a separate confirm. Before signing the app:

- re-reads each account from chain and skips it if the balance changed, it is frozen, not owned by the wallet, another address holds the close authority, it has withheld Token-2022 transfer fees, or it is a confidential transfer account;
- builds `burnChecked` + `closeAccount` per account (just `closeAccount` for empty accounts and wrapped SOL), 8 per transaction, rent back to the wallet;
- simulates each transaction and drops any account whose instruction would fail, so one bad account cannot sink its batch.

All transactions go to the wallet in one `signAndSendTransactions` request, with no auto-retry. The result card shows "+X.XXXX SOL" back (rent of the closed accounts read from chain, minus the 5000-lamport base fee per transaction), how many dead bags closed, a Solscan link per transaction and a Share button.

Never burned or sold: majors with a balance (`app/lib/majors.ts`; a backend test checks its list covers every app major; an empty major account can still be closed), SKR, and Seeker Genesis Tokens (each Token-2022 mint checked on chain with the same test as `@solana-mobile/skr-genesis-token`, `app/lib/seeker.ts`). Confirmations show each mint as first4…last4.

**Receipts** (`app/app/receipts.tsx`). Every confirmed transaction is saved on the device with a Solscan link and counted in a "SOL recovered" total. **Export CSV** adds `wallet`, `sol_change` (SOL, 9 decimals) and `to` (USDC or SKR for sells); older receipts leave them blank.

</details>

<details><summary>Demo, fallbacks and limits</summary>

- **Demo.** `GET /demo` answers at once from a stored report. `backend/scripts/snapshot_demo.py <wallet>` captures a real mainnet report from the live API (it refuses partial, unpriced or warning reports and rows whose airdrop lookup timed out or failed, then retries without `fresh=1` after 20 s, 3 tries in all) and stores it with `captured_at` and `source_call`. The app opens the bundled copy first, then swaps in `GET /demo`. Its banner reads "Real mainnet wallet · captured <date> · read-only" for a snapshot, and "Example only: made-up rows, not a real wallet · read-only" until a snapshot exists. No date is shown without a valid `captured_at`.
- **Slow or failing upstream.** A report that takes longer than `REPORT_DEADLINE_S` (20 s), or hits a Solana RPC failure, returns the last complete report for that wallet from the past 30 minutes with `"stale": true` and the warning "Live data unavailable; showing the report from <time> UTC"; with none, 504 or 502. Concurrent requests for the same wallet share one build.
- **Backend unreachable.** The app reads the wallet straight from chain with no prices (devnet rows stay BURN; mainnet rows are REVIEW and only empty accounts can be closed). If that fails too, it shows bundled sample data, labelled, with actions off.
- **Pro key rejected** (401/403): the backend uses `CG_DEMO_API_KEY` for 10 minutes. Pro-only calls are never sent to the demo key, so cost becomes unknown.
- The report shows 25 positions (known cost first, then by value) plus up to 32 dead accounts past that cut. It prices at most `MAX_PRICED_MINTS` held mints (150 by default, 500 on the hosted backend); the rest are REVIEW ("Not priced").
- An airdrop basis cannot tell an airdrop from a transfer from your own other wallet. Holdings built from more than 3 receipts, or older than about 174 days, stay unknown. So does any airdrop whose lookup timed out or failed: it is never shown as $0; the background lookup fills the cache and the next refresh shows the value.
- Value now is an estimate, not a quote. The real sell price comes from Jupiter at signing time. Reports are cached for 60 s.
- Not tax or financial advice.

</details>

<details><summary>Environment variables</summary>

Backend (`backend/.env.example`; the backend does not load `.env` itself, so export the vars or let your host set them):

| Variable | Default | What it does |
|---|---|---|
| `CG_API_KEY` | empty | CoinGecko key. Without it, held tokens come back as REVIEW |
| `CG_PLAN` | `demo` | `demo` uses api.coingecko.com, `pro` uses pro-api.coingecko.com |
| `CG_DEMO_API_KEY` | empty | Fallback key when the pro key is rejected |
| `MAX_PRICED_MINTS` | `150` | Held mints priced per report |
| `MAX_AIRDROP_LOOKUPS` | `25` | Airdrop basis lookups per report |
| `AIRDROP_TIMEOUT_S` | `5` | How long a report waits for airdrop lookups |
| `REPORT_DEADLINE_S` | `20` | After this a report returns the last complete one (stale) or 504 |
| `CG_MAX_CONCURRENCY` | `24` | CoinGecko calls in flight per process |
| `RPC_URL` | `https://api.mainnet-beta.solana.com` | Mainnet RPC |
| `DEVNET_RPC_URL` | `https://api.devnet.solana.com` | Devnet RPC |
| `DEMO_WALLET` | empty | Default wallet for `scripts/snapshot_demo.py` (`GET /demo` always serves the stored snapshot) |
| `RATE_LIMIT_PER_MIN` | `30` | Requests per IP per minute |
| `RENDER_GIT_COMMIT` | set by Render | Shown by `GET /version` |

App: `EXPO_PUBLIC_API_URL` (for example `http://10.0.2.2:8000` from the Android emulator) is baked in at build time. It is a public URL, not a secret. APK: `eas build -p android --profile preview`. More in [`app/README.md`](app/README.md), [`backend/README.md`](backend/README.md) and [`backend/API_NOTES.md`](backend/API_NOTES.md).

</details>

<details><summary>Security and privacy</summary>

- The CoinGecko key lives only on the backend. The app holds no secrets.
- You sign every transaction in your own wallet over MWA. The app never sees a seed phrase or private key.
- Wallet addresses in server logs, including the request path and errors, are shortened to their first and last four characters. Query strings are stripped from logged URLs.
- Token images load only from CoinGecko/GeckoTerminal image servers (coin-images.coingecko.com, assets.geckoterminal.com).
- Token symbols and names from the backend are cleaned of control, zero-width and right-to-left override characters and capped at 12 / 40 characters.
- `backend/requirements.txt` pins runtime deps to exact versions; pytest is in `requirements-dev.txt`.
- Full policy: [privacy](https://dakshhhhh-ops.github.io/bag-autopsy/privacy.html), [terms](https://dakshhhhh-ops.github.io/bag-autopsy/terms.html).

</details>

## License

MIT, see [LICENSE](LICENSE). `app/LICENSE` is the Apache-2.0 licence of the Solana Mobile template the app was scaffolded from.

Data provided by [CoinGecko API](https://www.coingecko.com/en/api).
