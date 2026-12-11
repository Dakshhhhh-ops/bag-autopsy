# Submission form answers

Each answer is under 120 words and uses the same facts as the README.

## Project name

Bag Autopsy

## One-line pitch

See what each Solana bag cost you and what it is worth now, then sell the losers to USDC or SKR, or burn dead tokens and close their accounts to get the rent back. Native Android app for Seeker.

## What role does CoinGecko API play?

CoinGecko onchain data drives every number and verdict. `tokens/multi` with `include=top_pools` gives price, pool reserve, 24 h volume and the top pool; value now is what selling the whole bag into that reserve would return. Wallet PnL gives the average buy price, so cost basis is shown where CoinGecko has the data. For tokens the wallet never bought, wallet transfers find when they arrived and pool OHLCV prices them at that minute, so airdrops show what they were worth the day they landed. Token info adds a market health label. A token becomes BURN only on a positive dead signal; missing data gives REVIEW. All calls go through a FastAPI backend, so the key never ships in the APK.

## How does your app use Solana (MWA or Seeker Connect)?

Built on the Solana Mobile Expo template with Mobile Wallet Adapter. Every signature goes through MWA `signAndSendTransactions`, which uses Seed Vault on Seeker. Burns use `burnChecked` + `closeAccount` for SPL Token and Token-2022, 8 accounts per transaction, each transaction simulated first, all sent in one wallet request. Sells go through Jupiter to USDC or SKR; the app checks every instruction, simulates the swap and stops if price impact is over 5%. SKR is never burned or sold. Seeker Genesis Tokens are detected and skipped, and a wallet holding one gets a Seeker verified badge. Devnet is the default, with an airdrop button and a "Mint me 10 test bags" kit so judges can test burns without real funds.

## Team X handles

{TODO X handle}

## CoinGecko API feedback (optional)

- Wallet transfers are capped at 30-day windows, so finding an older airdrop takes several calls.
- Wallet PnL has no next-page marker; we page until a short page comes back.
- `tokens/multi` takes 30 addresses on Demo and 50 on Analyst, which complicates fallback between keys.
- OHLCV `before_timestamp` returns the candle containing that time, which can include trades just after it.
- A "first received" field, or a USD value on each transfer, would remove most of the calls we make per airdrop.
