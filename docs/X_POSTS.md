# X posts: drafts

Drafts only. Daksh posts them from his own account. Keep each post under 280 characters, attach a real screenshot or screen recording, and only post what works in the release build at the time.

Handles: @coingecko, @solanamobile, @SuperteamEarn (Superteam Earn bounties ask entrants to tag it; check each profile once before posting).

Links: repo https://github.com/Dakshhhhh-ops/bag-autopsy, release https://github.com/Dakshhhhh-ops/bag-autopsy/releases/latest

## Launch thread (submit day)

**1/5**

> Bag Autopsy: a Seeker app that shows what each memecoin and airdrop in your wallet cost you, next to what it's worth now.
>
> Then it sells the losers to USDC or SKR, or burns the dead ones and gives you the rent back.
>
> Demo: {TODO video link}

Attach: the demo video.

**2/5**

> Cost comes from @coingecko onchain data.
>
> Bought it? Wallet PnL gives your average buy price.
> Airdropped? Wallet transfers find the minute it landed, and pool OHLCV prices it at that minute.
>
> No cost on record means "unknown", never a guess.

Attach: an Autopsy row showing "Paid" and "-X% since it landed".

**3/5**

> On a real mainnet wallet (snapshot, 11 Dec 2026):
>
> 1 bag bought for $9,656 is worth $466 and still trades: SELL.
> 2 airdrops were worth $0.19 the day they landed. $0.70 at capture.
> 17 dead token accounts, about 0.034 SOL of rent to reclaim.
>
> BURN needs a positive dead signal. Missing data gives REVIEW.

Attach: `docs/img/02-demo-report.png`.

**4/5**

> Every signature goes through Mobile Wallet Adapter (Seed Vault on Seeker).
>
> Burn & close: up to 8 accounts per transaction, each simulated, one approval.
> Sells go through Jupiter and stop above 5% price impact. SKR and Seeker Genesis Tokens are never touched.
>
> @solanamobile

Attach: screen recording of tick, Burn & close, approve, result card.

**5/5**

> Built for Long Tail on @SuperteamEarn.
>
> Try it on devnet with Fake Wallet: mint 10 test bags, burn them, check the Solscan receipts.
>
> APK: https://github.com/Dakshhhhh-ops/bag-autopsy/releases/latest
> Code: https://github.com/Dakshhhhh-ops/bag-autopsy

## Standalone post 1: airdrops

> Airdrops feel free, so nobody tracks what they lost on them.
>
> Bag Autopsy prices each airdrop at the minute it hit your wallet, using @coingecko pool OHLCV, then shows "-X% since it landed".
>
> Seeker app, open source: https://github.com/Dakshhhhh-ops/bag-autopsy

Attach: an airdrop row.

## Standalone post 2: rent

> Every token account holds about 0.002 SOL of rent. A wallet full of dead memecoins has that locked up.
>
> Bag Autopsy finds the dead ones, burns and closes them in one Mobile Wallet Adapter approval, and keeps a Solscan receipt.
>
> @solanamobile {TODO video link}

Attach: the result card showing SOL back.

## Notes

- Do not write "partnered with CoinGecko" or anything that suggests endorsement (CoinGecko attribution guide).
- Numbers in post 3/5 come from the snapshot in `app/fixtures/sample.json` (captured 11 Dec 2026 21:27 UTC). Keep the date with them. No other numbers.
- No emojis needed. At most one, if any.
