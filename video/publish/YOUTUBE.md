# YouTube upload: Bag Autopsy demo film

## Title (64 chars)

Bag Autopsy: what your Solana bags cost you (Seeker · CoinGecko)

## Description

```
Bag Autopsy is an Android app for Solana Seeker that shows what each memecoin and airdrop in your wallet cost you against what it is worth now, then sells the losers or burns the dead ones and gets the rent back.
Download the APK (v1.0.7): https://github.com/Dakshhhhh-ops/bag-autopsy/releases/tag/v1.0.7 · Code: https://github.com/Dakshhhhh-ops/bag-autopsy

Built for the Long Tail hackathon on Superteam Earn, track: Seeker Mobile Apps with CoinGecko Data.

How CoinGecko API is used
Every number and verdict in a report comes from CoinGecko onchain endpoints, called from a small backend so the key never ships in the APK:
- Wallet PnL: average buy price per token, the cost basis for tokens the wallet bought.
- Wallet transfers: when each inbound transfer landed, which dates the airdrops.
- Pool OHLCV (minute, hourly fallback): the pool price at the minute an airdrop landed, so it gets a value at receipt.
- tokens/multi with top_pools: price, pool reserve and 24 h volume. This gives the exit value and decides if a loser can still be sold.
- Token info: GT score, honeypot flag and mint authority as rug signals.

How Solana Mobile is used
- Built on the Solana Mobile Expo template. Every signature goes through Mobile Wallet Adapter signAndSendTransactions (Seed Vault on Seeker, Fake Wallet elsewhere).
- Burn and close: burnChecked + closeAccount for SPL Token and Token-2022, 8 accounts per transaction, each simulated, all in one MWA request.
- Sell: Jupiter swap to USDC or SKR, simulated and stopped above 5% price impact.
- SKR is never burned or sold. Seeker Genesis Tokens are detected on chain and kept.

What you are looking at
- The demo report is a real mainnet wallet (F2vLK...FVvm), shown read-only as a snapshot captured 11 Dec 2026 21:27 UTC (12 Dec 02:57 IST, so the app shows "Dec 12"). Nothing in it is signed or moved.
- The money flow (connect, burn and close, rent back, receipt) runs on devnet with the Fake Wallet test signer and test tokens, recorded on the v1.0.6 release APK. It is the only transaction executed in the film: a burn of 2 test accounts, +0.00150 SOL (0.00151 rent minus the 0.000005 SOL network fee). Waits are sped up and labelled.
- The refused sell is a live mainnet Jupiter quote (14 Dec 2026) that would have lost 9.9% to price impact; the 5% guard stopped it before anything was signed. Log: https://github.com/Dakshhhhh-ops/bag-autopsy/blob/main/video/proof/refusal.json
- From the snapshot: 41 rows; 18 costs found (16 bought, priced from wallet PnL; 2 airdrops priced at receipt), 17 never bought; 1 to sell, 17 to burn, about 0.0341 SOL of rent to reclaim, -$32,421 net. Nothing in the snapshot was sold or burned.

Chapters
0:00 Cold open: the W toe tag
0:14 What Bag Autopsy is
0:26 The problem: wallets never show what you paid
0:37 Demo report on a real mainnet wallet
1:21 Wallet flow on devnet: connect, burn, rent back
1:51 When it refuses to act
2:09 Under the hood
2:20 Recap

Data provided by CoinGecko API: https://www.coingecko.com/en/api
```

## Chapters

Already filled in the description above, from the final render's scene starts (S00 0:00, S01 0:14.9, S02 0:26.6, S03 0:37.8, S04 1:21.9, S05 1:51.2, S06 2:09.6, S07 2:20.7; the end card at 2:35.8 is merged into the recap).

## Tags

```
Bag Autopsy, Solana, Solana Seeker, Solana Mobile, Seeker app, Mobile Wallet Adapter, Seed Vault, CoinGecko API, GeckoTerminal, onchain data, wallet PnL, cost basis, memecoins, airdrops, token cleanup, rent reclaim, burn and close, Jupiter, Superteam Earn, Long Tail hackathon, hackathon demo
```

## Settings

- Visibility: Public preferred so judges can find it; Unlisted also meets the rule ("viewable with the link").
- Audience: Not made for kids.
- Upload `video/film/public/captions/film.srt` as English subtitles (the captions are not burned into the picture).
- Thumbnail: `video/publish/thumbnail.jpg` (1280x720).
- After a few minutes, check Content > Restrictions says None.
