# README sections (draft)

Draft text for the final `README.md`. Replace every `{TODO}` with a real value. Delete any sentence the code does not back up: the listing says claimed integrations that are not in the code do not count.

The listing requires in the README: setup steps, an `.env.example`, a short "How CoinGecko API is used" section, a "How Solana Mobile is used" section, 2 to 4 screenshots or GIFs, and the APK link. The form also asks for a one-line pitch and the CoinGecko and Solana answers, so the text here doubles as form answers.

---

# Bag Autopsy

One-line pitch: **See what your memecoins and airdrops cost vs what they're worth, then sell the losers and burn the dead ones with one wallet approval.**

Native Android app for Solana Seeker. Built for the Long Tail hackathon, Seeker Mobile Apps track.

- APK: {TODO GitHub release URL}
- Demo video (under 3 min): {TODO URL}
- Not tax advice.

| | | | |
|---|---|---|---|
| ![Big number]({TODO path}) | ![Bag list]({TODO path}) | ![One approval]({TODO path}) | ![Receipts]({TODO path}) |

## What it does

Bag Autopsy reads every SPL token in your wallet. For each one it shows:

- what you paid ({TODO: say exactly how cost basis is found, for example from the wallet's past swap transactions, and what happens when it can't be found}),
- what it's worth now, capped by how much the token's pools can actually absorb,
- a verdict.

Verdicts:

- **SELL**: there is a real market and you're at a loss. Swapped through Jupiter.
- **BURN**: the token is dead. The app burns the balance and closes the token account, which returns the rent (about 0.002 SOL per account). Labelled "cleanup and rent back, not a tax event".
- **KEEP**: nothing to do.
- **REVIEW**: data is missing. Never auto-burned. You decide.

You review the plan and approve it once in your wallet. Each action gets a receipt with a Solscan link. Receipts export to CSV.

Also:

- **X-ray**: paste any address and see the same verdicts, read-only. No wallet connection.
- **Mint me 10 test bags** (devnet): fills an empty wallet with test tokens so you can try the flow.
- {TODO notifications: what triggers them, if shipped}

## Why phone-first

- The wallet is on the phone. On Seeker, keys stay in Seed Vault and every sell or burn is signed there over Mobile Wallet Adapter. No browser extension, no seed phrase copied anywhere.
- Cleanup is a two-minute job you do when the phone tells you to: a notification, one screen, one approval, a buzz when it lands. {TODO only keep the notification part if it ships}
- Receipts and CSV are made on the device and shared with the Android share sheet.

## How CoinGecko API is used

All calls go through our FastAPI backend. The API key lives only on the server. The app never sees it.

| What we need | CoinGecko endpoint | Where it shows |
|---|---|---|
| Current price of each token | {TODO e.g. `/onchain/simple/networks/solana/token_price/{addresses}`} | Bag list, big number |
| Token's pools and liquidity (reserve in USD) | {TODO e.g. `/onchain/networks/solana/tokens/{address}/pools`} | Liquidity cap, SELL vs BURN |
| Token info | {TODO e.g. `/onchain/networks/solana/tokens/{address}/info`} | Token detail |
| {TODO any other, e.g. historical price for cost basis} | {TODO} | {TODO} |

How the data drives the verdict:

- Value now = min(balance x price, {TODO the exact liquidity cap rule}).
- No pool, or liquidity under {TODO threshold}: candidate for BURN.
- Price or pool data missing or errored: REVIEW.
- {TODO any other rule}

Every screen that shows this data carries the attribution "On-chain data powered by GeckoTerminal" with the logo linked to https://www.coingecko.com/en/api, as the CoinGecko attribution guide asks. {TODO confirm the exact text and link used in the app}

## How Solana Mobile is used

- Built from the official Solana Mobile Expo template (`npx solana-mobile@latest create`, {TODO template name}).
- **Mobile Wallet Adapter** for connect and for every signature. Works with Seed Vault on Seeker and with Fake Wallet on any Android device or emulator.
- **Reading the wallet**: SPL token accounts (Token and Token-2022 {TODO confirm}) via {TODO RPC provider}.
- **SELL**: Jupiter swap transactions, signed in the wallet. Mainnet only. {TODO confirm}
- **BURN**: SPL `burn` + `closeAccount` instructions, rent returns to the owner.
- One approval signs the whole plan. {TODO confirm: one `signAndSendTransactions` call with N transactions}
- **Receipts** link each signature to Solscan.
- {TODO Seeker extras if built: SKR, Seeker Genesis Token check, Seeker Connect}

## Setup

Requirements: Node {TODO version}, Python {TODO version}, Android SDK or a device, a CoinGecko API key.

```bash
git clone https://github.com/Dakshhhhh-ops/bag-autopsy
cd bag-autopsy
```

Backend:

```bash
cd {TODO backend folder}
cp .env.example .env        # put your CoinGecko key in .env
pip install -r requirements.txt
uvicorn {TODO module}:app --host 0.0.0.0 --port 8000
```

App:

```bash
cd app
cp .env.example .env        # set the backend URL, no keys here
npm install
npm run android
```

`.env.example` files contain variable names only, no real values. {TODO list the variables}

## Install the APK

1. Download `{TODO file name}.apk` from {TODO release URL}.
2. On the phone, allow installs from your browser or file manager when asked.
3. Open Bag Autopsy.

The APK points at our hosted backend at {TODO URL}. It will stay up through judging (22 Dec 2026).

## Judge test path (devnet, Fake Wallet)

Takes about {TODO} minutes. No real funds needed.

1. Install Fake Wallet from https://github.com/solana-mobile/mobile-wallet-adapter/releases on the same device or emulator.
2. Install the Bag Autopsy APK.
3. Open Bag Autopsy. Switch the network to **devnet** ({TODO where the switch is}).
4. Tap **Connect**. Fake Wallet opens. Approve.
5. Get devnet SOL for fees: {TODO airdrop button in the app, or https://faucet.solana.com}.
6. Tap **Mint me 10 test bags**. Approve in Fake Wallet. Ten test tokens appear.
7. Open the plan. {TODO describe what verdicts the test bags get and why}. Tap the action button and approve once in Fake Wallet.
8. Phone buzzes. Open **Receipts**. Tap a receipt: Solscan opens on devnet with the transaction.
9. Export CSV from Receipts.
10. Optional: **X-ray** any mainnet address, read-only.

## Limits and honesty notes

- Not tax advice. Burns are labelled cleanup and rent back, not a tax event. Ask someone qualified about your own taxes.
- Jupiter swaps run on mainnet only. On devnet the SELL flow {TODO: is disabled / is shown as a preview}. Judges can test connect, sign, burn, receipts and CSV on devnet.
- Devnet test tokens have no CoinGecko market data. {TODO say exactly how the app handles this, for example they show as REVIEW or BURN, or the app maps them to real mainnet tokens for pricing, and say so on screen}.
- Cost basis {TODO: where it comes from and when it's wrong or missing}.
- Liquidity cap is an estimate, not a quote. The real swap price comes from Jupiter at signing time.
- Tokens with missing data are marked REVIEW and never burned automatically.
- The free hackathon CoinGecko key ends 31 Dec 2026. After that the hosted backend needs a new key.
- {TODO anything that doesn't work yet}

## Built during the hackathon

Bag Autopsy is a new project. All code in this repo was written from 1 Dec 2026, during Long Tail. The first commit is the Solana Mobile template scaffold; everything after it is the hackathon build. See the commit history.

Author: Daksh Wadhwa.

## Attribution

On-chain data powered by [GeckoTerminal / CoinGecko API](https://www.coingecko.com/en/api?utm_source=bagautopsy&utm_medium=referral).

## License

{TODO match LICENSE file}

---

## Form answers (copy into the Superteam Earn form)

**Project name and one-line pitch**
Bag Autopsy: see what your memecoins and airdrops cost vs what they're worth, then sell the losers and burn the dead ones with one wallet approval.

**What role does CoinGecko API play in your project?**
It decides every verdict. For each SPL token in the wallet we get the onchain price and the token's pools from CoinGecko's onchain API. We cap each token's value at what its pool liquidity can absorb, and use that to sort bags into SELL (real market, at a loss), BURN (dead, no usable liquidity), KEEP, or REVIEW (missing data, never auto-burned). The key stays on our FastAPI backend. {TODO list the endpoints}

**How does your app use Solana (Mobile Wallet Adapter or Seeker Connect)?**
Mobile Wallet Adapter for connect and signing. The app reads SPL token accounts, builds Jupiter swaps for SELL and burn + closeAccount for BURN (returning about 0.002 SOL rent per account), and the user approves the whole plan once in their wallet. Receipts link to Solscan. Judges can test on devnet with Fake Wallet using the "Mint me 10 test bags" button. {TODO Seeker extras if built}

**Team members' X handles**
{TODO}
