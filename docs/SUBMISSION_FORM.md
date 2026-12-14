# Submission form answers

Each answer is under 120 words and uses the same facts as the README. Fields follow the list in `docs/SUBMISSION_CHECKLIST.md`.

## Public GitHub repository

https://github.com/Dakshhhhh-ops/bag-autopsy

## Link to installable APK

https://github.com/Dakshhhhh-ops/bag-autopsy/releases/download/v1.0.8/bag-autopsy-v1.0.8.apk

Release page: https://github.com/Dakshhhhh-ops/bag-autopsy/releases/tag/v1.0.8

## Demo video

{TODO video link} (see `video/publish/FORM_SNIPPET.md` for every place the link goes)

## Project name

Bag Autopsy

## One-line pitch

Bag Autopsy shows what your Solana bags cost you, how much of the loss the pools will actually pay back, and burns the dead ones for their rent, signed in your own wallet (Seed Vault on Seeker).

## What role does CoinGecko API play?

CoinGecko data is the autopsy: wallet PnL says what you paid, transfers plus pool OHLCV say what each airdrop was worth when it landed, and tokens/multi pool reserves say how much of that you can still get out. For tokens the wallet never bought, transfers find when they landed and OHLCV prices them at that minute. `tokens/multi` with `top_pools` gives price, reserve and 24 h volume: the exit value and market health. Token info adds rug signals. Real mainnet wallet snapshot (11 Dec 2026 21:27 UTC): NOAH and MOSHI are worth $85,191 on paper, $71,618 more than they cost, but their pools would pay out about $1,507. Of the wallet's $32,610 loss, about $12,075 is the cost of selling into those thin pools. 6 bags at a loss, 1 marked to sell, 17 dead accounts, about 0.0341 SOL rent. Nothing was sold or burned on mainnet.

## How does your app use Solana (MWA or Seeker Connect)?

Scaffolded from the Solana Mobile Expo template. Every signature goes through Mobile Wallet Adapter `signAndSendTransactions` (Seed Vault on Seeker). Burn & close sends `burnChecked` + `closeAccount` (SPL Token and Token-2022), 8 accounts per transaction, each simulated, all in one MWA request. Sell routes through Jupiter to USDC or SKR, checked per instruction, simulated, and stopped above 5% price impact (a live mainnet quote at 9.9% was refused; `video/proof/refusal.json`). The toe tag card can be signed with MWA `signMessages` (Seed Vault on Seeker): a free message signature over the card's lines, no transaction. The only executed transaction in the demo is a devnet burn of 2 test accounts (+0.00150 SOL). SKR is never burned or sold. Seeker Genesis Tokens are detected on chain and earn a "Seeker verified" badge. The dApp Store listing (text, media, privacy and terms pages) is prepared, not yet submitted.

## Team X handles

{TODO X handle}

## CoinGecko API feedback (optional)

- Wallet transfers are capped at 30-day windows, so finding an older airdrop takes several calls.
- Wallet PnL has no next-page marker; we page until a short page comes back.
- `tokens/multi` takes 30 addresses on Demo and 50 on Analyst, which complicates fallback between keys.
- OHLCV `before_timestamp` returns the candle containing that time, which can include trades just after it.
- A "first received" field, or a USD value on each transfer, would remove most of the calls we make per airdrop.
