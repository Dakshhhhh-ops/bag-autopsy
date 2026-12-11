# Bag Autopsy

See what your Solana memecoins and airdrops cost you and what they are worth now, then sell the losers to USDC or burn and close the dead ones to get the rent back.

Native Android app (Expo) for Solana Seeker, with a FastAPI backend that reads CoinGecko onchain data. Built for the Long Tail hackathon, Seeker Mobile Apps track.

## For judges

APK: (release link added on release day)

Demo video: (link added on release day)

Test path, no real funds needed:

1. Install the APK, and an MWA wallet on the same device or emulator. Solana Mobile's Fake Wallet works ([releases](https://github.com/solana-mobile/mobile-wallet-adapter/releases)).
2. Open Bag Autopsy. Devnet is selected by default. Tap **Connect wallet** and approve. On the Autopsy screen, tap **Request devnet airdrop (1 SOL)** if the wallet is empty (minting needs about 0.05 devnet SOL), then tap **Mint me 10 test bags** and approve.
3. Tick the test rows, tap **Burn & close N accounts**, confirm, and approve in the wallet. The rows disappear and the rent comes back. Open **Receipts** from the home screen for the Solscan links and **Export CSV**.

Read-only instead: on the home screen tap **Try the demo wallet**, or switch to **Mainnet** and paste any address into **X-ray any address**. No wallet connection is needed and all actions are off.

## What it shows

For each token account in the wallet (SPL Token and Token-2022), the Autopsy screen shows value now, cost, profit or loss, a verdict and the reasons behind it.

**Cost** has two bases (`backend/app/positions.py`, `backend/app/coingecko.py`):

- `coingecko_wallet_pnl`: the wallet bought the token. Cost is CoinGecko's wallet PnL `average_buy_price_usd` times the amount held now.
- `airdrop_value_at_receipt`: CoinGecko's wallet PnL is complete and shows no buy, so the tokens were received. The backend finds the newest inbound transfers that cover the amount held (at most 3 receipts, searched back in 29-day windows, up to 6 windows), prices each one at its receipt time from the token's top pool OHLCV (minute candle, else hour; the candle must be within 24 hours of the receipt), and sums them.
- Otherwise cost is unknown. Nothing is guessed.

**Value now** is `min(price x amount, pool reserve)`, using the token's `total_reserve_in_usd` across all its pools. The reason, as the code puts it: "You cannot sell more than the pool holds, so value is capped by the reserve." The uncapped number is kept as `value_uncapped_usd`.

**The big number** at the top is labelled "Estimated unrealised loss (bags with known cost)". It adds up the losses of the rows whose cost is known. If no row has a known cost it shows "Unknown", never $0.00. Under it: "Estimate from CoinGecko data. Not tax or financial advice.", how many held tokens have unknown cost, and the rent you can reclaim in SOL.

## Verdicts

Rules live in `backend/app/verdict.py`. They run top to bottom and the first match wins:

| # | Condition | Verdict |
|---|---|---|
| 1 | Account is frozen | REVIEW ("Frozen by issuer") |
| 2 | Balance is 0 | BURN (close the empty account for its rent) |
| 3 | Token is a major (USDC, USDT, wrapped SOL, mSOL, JitoSOL, bSOL, JUP, BONK, WIF, JTO, PYTH, RAY, PYUSD, WETH, cbBTC, SKR) | KEEP |
| 4 | CoinGecko did not answer for this token | REVIEW |
| 5 | CoinGecko has not indexed the token | REVIEW |
| 6 | Pool reserve under $50 | BURN |
| 7 | Cost unknown | REVIEW |
| 8 | Profit, or a loss under one cent (break-even) | KEEP |
| 9 | Loss and pool reserve of $1,000 or more | SELL (with a "check the price impact" note when the uncapped value is over half the reserve) |
| 10 | Loss and pool reserve under $1,000 | REVIEW |

Safety rule: a held token only becomes BURN on a positive dead signal (indexed by CoinGecko with a reserve under $50). Missing data, an error, or a token CoinGecko does not know always gives REVIEW, never BURN. Majors are checked before any market data, so odd data can never mark USDC as dead.

Two more cases in `positions.py`: on devnet every token with a balance is BURN ("Devnet test token, no market data") so the burn flow can be tested, and tokens beyond the pricing cap are REVIEW ("Not priced").

## Actions

Actions are on only when the connected wallet is looking at its own report on the same network. The demo wallet, X-ray and sample data are read-only.

**SELL** (`app/lib/jupiter.ts`, `app/app/positions.tsx`). Rows with a SELL verdict get **Sell (Jupiter)**, which asks whether to sell into USDC or SKR. Mainnet only; on devnet the button is disabled. The app re-reads the balance from chain, gets a Jupiter quote for the whole balance (1% max slippage), shows the expected output and price impact in a confirm dialog, then asks the wallet to sign and send the swap over Mobile Wallet Adapter. One wallet approval per sale. Guards before signing:

- the token must not be a major (`assertSellable`), whatever verdict the backend sent;
- the quote must match the sell: same input mint, the chosen output (USDC or SKR), same raw amount;
- price impact over 5%, or not reported, stops the sale;
- the swap transaction's fee payer must be the connected wallet;
- the network must be mainnet.

**BURN & close** (`app/lib/burn.ts`, `app/lib/chain.ts`). Tick rows with a BURN or REVIEW verdict (at most 32 at a time), then tap **Burn & close N accounts**. The confirm shows the rent coming back. Rows that are not BURN, or that still show any value, need a separate confirm when ticked. Before signing, the app:

- re-reads each account from chain and skips it if the balance changed, it is frozen, not owned by the wallet, another address holds the close authority, it has withheld Token-2022 transfer fees, or it is a confidential transfer account;
- builds `burnChecked` + `closeAccount` per account (just `closeAccount` for empty accounts and wrapped SOL), 8 accounts per transaction, with rent going back to the wallet (about 0.002 SOL per account);
- simulates each transaction and drops any account whose instruction would fail, so one bad account cannot sink its batch.

All the transactions are then sent to the wallet in one `signAndSendTransactions` request. There is no auto-retry: afterwards the app reads the accounts back from chain and reports how many actually closed.

Never burned or sold:

- majors with a balance (`app/lib/majors.ts`; a backend test checks its list covers every app major). An empty major account can still be closed;
- SKR, which is a major and is also shown as KEEP with its own reason;
- Seeker Genesis Tokens: each Token-2022 target's mint is checked on chain and skipped if it is an SGT (`app/lib/seeker.ts`). On mainnet the report also marks SGT rows KEEP and shows a **Seeker verified** badge when the wallet holds one.

**Share.** **Share my autopsy** sends a short text summary (shortened address, estimated loss, rent back, the not-advice line) through the Android share sheet.

**Receipts** (`app/app/receipts.tsx`). Every transaction that confirms without error is saved on the device with a Solscan link (devnet aware). **Export CSV** shares them through the Android share sheet.

## How CoinGecko API is used

All CoinGecko calls go through the backend. The key never ships in the app. Calls retry 429, 5xx and timeouts with backoff. Endpoints called in `backend/app/coingecko.py`:

| Endpoint | What it gives | Where used | Plan |
|---|---|---|---|
| `GET /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools&include_inactive_source=true` | Price, total pool reserve in USD, name, symbol, image, top pool, for up to 30 tokens per call (50 on a pro key) | Every mainnet report: value now, reserve cap, verdict. Also `GET /token/{mint}` | Demo or pro |
| `GET /onchain/wallets/{wallet}/pnl?networks=solana` | `average_buy_price_usd` and `total_buy_count` per token | Cost basis for bought tokens; proves "never bought" for the airdrop basis | Pro key only (Analyst plan or above) |
| `GET /onchain/networks/solana/wallets/{wallet}/transfers?token=...&direction=in` | Inbound transfers with amount and time | Finding airdrop receipts | Pro key only |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{minute\|hour}` | Candle close at the receipt time | Airdrop value at receipt | Pro key only |
| `GET /onchain/networks/solana/tokens/{address}/info` | GT score, mint and freeze authority, honeypot flag, holder count | Backend `GET /token/{mint}` detail endpoint only; the app does not call it yet | Demo or pro |

If a pro key gets 401 or 403, the backend switches to `CG_DEMO_API_KEY` for 10 minutes. Pro-only calls are never sent to the demo key, so cost becomes unknown. More detail in [`backend/API_NOTES.md`](backend/API_NOTES.md).

## How Solana Mobile is used

- **Expo + Mobile Wallet Adapter.** Scaffolded from the Solana Mobile `expo-web3js-minimal` template. Connect and every signature go through MWA via `@wallet-ui/react-native-web3js`, using `signAndSendTransactions` with `minContextSlot`. Works with Seed Vault on Seeker and with Fake Wallet on any Android device or emulator.
- **Wallet identity.** The app tells the wallet its name "Bag Autopsy", uri `https://dakshhhhh-ops.github.io/bag-autopsy` and icon `icon.png` on that site (`app/constants/app-config.ts`, `app/components/app-providers.tsx`).
- **Devnet test kit.** Devnet is the default network. On devnet the app offers **Request devnet airdrop (1 SOL)** (opens faucet.solana.com if the faucet refuses) and **Mint me 10 test bags**: 10 SPL tokens in 4 transactions, the last one minted empty so the close-only path can be tested. Mint accounts are derived with `createAccountWithSeed`, so the wallet is the only signer.
- **Token and Token-2022.** The backend reads both programs with `getTokenAccountsByOwner`, and the app builds burn and close instructions against the program each account belongs to, read from chain.
- **SKR and SGT.** SKR is treated as a major: always KEEP, never burned. Seeker Genesis Tokens are detected with the same test as Solana Mobile's `@solana-mobile/skr-genesis-token` (Token-2022 group member and metadata pointer both point at the SGT group) and are dropped from any burn or sell.
- **Haptics.** The phone buzzes when a sell, burn or mint lands.
- **Fallbacks.** If the backend is unreachable, the app reads the wallet straight from chain with no prices (devnet rows stay BURN; mainnet rows are REVIEW and only empty accounts can be closed). If that fails too, it shows bundled sample data, labelled as such, with actions off.

## Accuracy and limits

- The report shows 25 positions, bags with a known cost first and then by value, plus up to 32 dead accounts past that cut so the cleanup is never hidden. The screen says how many others are hidden.
- A report prices at most 150 held mints by default (`MAX_PRICED_MINTS`, 500 on the hosted backend): majors first, then tokens the wallet bought, then the rest. Anything past the cap is REVIEW with a "Not priced" reason.
- On the CoinGecko demo plan, cost is unknown for every token, because wallet PnL, transfers and OHLCV need a pro key. Those tokens are REVIEW, and the big number shows "Unknown".
- Airdrop cost lookups run for at most 10 visible positions per report, share a 10-second time limit, and give up when a holding needs more than 3 receipts or the receipts are older than about 174 days. A transfer from your own other wallet is valued the same way as an airdrop.
- Value now is an estimate capped by pool reserve, not a quote. The real sell price comes from Jupiter at signing time.
- Reports are cached for 60 seconds. Prices move.
- Not tax or financial advice.

## Run it yourself

Backend (Python 3.12, the version in `render.yaml`):

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env   # fill in your key; the backend does not load .env itself, so export the vars or let your host set them
uvicorn app.main:app --reload --port 8000
```

| Variable | Default | What it does |
|---|---|---|
| `CG_API_KEY` | empty | CoinGecko key. Without it, held tokens come back as REVIEW |
| `CG_PLAN` | `demo` | `demo` uses api.coingecko.com, `pro` uses pro-api.coingecko.com |
| `CG_DEMO_API_KEY` | empty | Fallback key when the pro key is rejected |
| `MAX_PRICED_MINTS` | `150` | Held mints priced per report |
| `RPC_URL` | `https://api.mainnet-beta.solana.com` | Mainnet RPC |
| `DEVNET_RPC_URL` | `https://api.devnet.solana.com` | Devnet RPC |
| `DEMO_WALLET` | empty | Wallet served by `GET /demo`; falls back to bundled sample data |
| `RATE_LIMIT_PER_MIN` | `30` | Requests per IP per minute |
| `RENDER_GIT_COMMIT` | set by Render | Shown by `GET /version` |

App (tests were run with Node 24.14.0):

```bash
cd app
npm install
cp .env.example .env   # set EXPO_PUBLIC_API_URL to your backend, e.g. http://10.0.2.2:8000 from the Android emulator
npx expo start --dev-client   # MWA needs a dev build, not Expo Go
eas build -p android --profile preview   # APK, built on EAS
```

`EXPO_PUBLIC_API_URL` is baked in at build time. It is a public URL, not a secret. More in [`app/README.md`](app/README.md) and [`backend/README.md`](backend/README.md).

Tests:

```bash
cd backend && python -m pytest   # 123 passed
cd app && npx jest               # 116 passed, 12 suites
```

## License

MIT, see [LICENSE](LICENSE). `app/LICENSE` is the Apache-2.0 licence of the Solana Mobile template the app was scaffolded from.

Data provided by [CoinGecko API](https://www.coingecko.com/en/api).
