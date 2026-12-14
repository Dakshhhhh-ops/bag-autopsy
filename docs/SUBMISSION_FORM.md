# Submission form answers

Each answer is under 120 words and uses the same facts as the README. Fields follow the list in `docs/SUBMISSION_CHECKLIST.md`.

## Public GitHub repository

https://github.com/Dakshhhhh-ops/bag-autopsy

## Link to installable APK

https://github.com/Dakshhhhh-ops/bag-autopsy/releases/download/v1.0.5/bag-autopsy-v1.0.5.apk

Release page: https://github.com/Dakshhhhh-ops/bag-autopsy/releases/tag/v1.0.5

## Demo video

{TODO video link} (see `video/publish/FORM_SNIPPET.md` for every place the link goes)

## Project name

Bag Autopsy

## One-line pitch

A Seeker app that shows what each Solana memecoin and airdrop cost you against what it is worth now, then sells the losers to USDC or SKR or burns the dead ones for their rent.

## What role does CoinGecko API play?

Every number and verdict comes from CoinGecko onchain data. Wallet PnL gives the average buy price for tokens the wallet bought. For tokens it never bought, wallet transfers find when they landed and pool OHLCV prices them at that minute, so each airdrop gets a value at receipt. `tokens/multi` with `top_pools` gives price, pool reserve and 24 h volume: the exit value and market health. Token info adds rug signals. Real mainnet wallet snapshot (11 Dec 2026 21:27 UTC): 41 rows; 18 costs found (16 bought, priced from wallet PnL; 2 airdrops priced at receipt), 17 never bought; 1 to sell, 17 to burn, about 0.0341 SOL rent to reclaim, -$32,421 net. Nothing was sold or burned on mainnet.

## How does your app use Solana (MWA or Seeker Connect)?

Scaffolded from the Solana Mobile Expo template. Every signature goes through Mobile Wallet Adapter `signAndSendTransactions` (Seed Vault on Seeker). Burn & close sends `burnChecked` + `closeAccount` (SPL Token and Token-2022), 8 accounts per transaction, each simulated, all in one MWA request. Sell routes through Jupiter to USDC or SKR, checked per instruction, simulated, and stopped above 5% price impact (a live mainnet quote at 9.9% was refused; `video/proof/refusal.json`). The only executed transaction in the demo is a devnet burn of 2 test accounts (+0.00150 SOL). SKR is never burned or sold. Seeker Genesis Tokens are detected on chain and earn a "Seeker verified" badge. The dApp Store listing (text, media, privacy and terms pages) is prepared, not yet submitted.

## Team X handles

{TODO X handle}

## CoinGecko API feedback (optional)

- Wallet transfers are capped at 30-day windows, so finding an older airdrop takes several calls.
- Wallet PnL has no next-page marker; we page until a short page comes back.
- `tokens/multi` takes 30 addresses on Demo and 50 on Analyst, which complicates fallback between keys.
- OHLCV `before_timestamp` returns the candle containing that time, which can include trades just after it.
- A "first received" field, or a USD value on each transfer, would remove most of the calls we make per airdrop.
