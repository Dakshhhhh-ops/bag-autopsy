# Submission form answers

Each answer is under 120 words and uses the same facts as the README. Fields follow the list in `docs/SUBMISSION_CHECKLIST.md`.

## Public GitHub repository

https://github.com/Dakshhhhh-ops/bag-autopsy

## Link to installable APK

Use the download link at the top of `README.md` (the current GitHub release APK).

## Demo video

{TODO video link}

## Project name

Bag Autopsy

## One-line pitch

A Seeker app that shows what each Solana memecoin and airdrop cost you against what it is worth now, then sells the losers to USDC or SKR or burns the dead ones for their rent.

## What role does CoinGecko API play?

Every number and verdict comes from CoinGecko onchain data. Wallet PnL gives the average buy price, the cost basis for tokens the wallet bought. For tokens it never bought, wallet transfers find when they landed and pool OHLCV prices them at that minute, so each airdrop gets a value at receipt. `tokens/multi` with `top_pools` gives price, pool reserve and 24 h volume: the exit value and market health. Token info adds honeypot, mint authority and GT score as rug signals. On a real wallet snapshot (11 Dec 2026): 41 rows, 35 with a cost answer, 2 airdrops priced at receipt, 1 SELL, 17 BURN, about 0.034 SOL rent to reclaim. The key stays on our backend.

## How does your app use Solana (MWA or Seeker Connect)?

Scaffolded from the Solana Mobile Expo template. Every signature goes through Mobile Wallet Adapter `signAndSendTransactions`: Seed Vault on Seeker, Fake Wallet elsewhere. Burn & close sends `burnChecked` + `closeAccount` (SPL Token and Token-2022), 8 accounts per transaction, each simulated, all in one MWA request. Sell routes through Jupiter to USDC or SKR, checked instruction by instruction, simulated, and stopped above 5% price impact. SKR is never burned or sold. Seeker Genesis Tokens are detected on chain with the same test as `@solana-mobile/skr-genesis-token`, kept, and earn a "Seeker verified" badge. dApp Store: package id, icon, banner, store text, privacy and terms pages are prepared; not yet submitted.

## Team X handles

{TODO X handle}

## CoinGecko API feedback (optional)

- Wallet transfers are capped at 30-day windows, so finding an older airdrop takes several calls.
- Wallet PnL has no next-page marker; we page until a short page comes back.
- `tokens/multi` takes 30 addresses on Demo and 50 on Analyst, which complicates fallback between keys.
- OHLCV `before_timestamp` returns the candle containing that time, which can include trades just after it.
- A "first received" field, or a USD value on each transfer, would remove most of the calls we make per airdrop.
