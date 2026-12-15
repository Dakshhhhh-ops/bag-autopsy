Posted 15 Dec 2026 (short version + "How it works" reply): https://x.com/not_dakshh/status/2132883226863767906

# X posts: drafts

Drafts only. The thread that announces the demo film is in `video/publish/X_THREAD.md`; the posts below are the longer launch thread and standalone posts. Daksh posts them from his own account. Keep each post under 280 characters, attach a real screenshot or screen recording, and only post what works in the release build at the time.

Handles: @coingecko_api, @solanamobile, @superteam (as the listing asks).

Links: repo https://github.com/Dakshhhhh-ops/bag-autopsy, release https://github.com/Dakshhhhh-ops/bag-autopsy/releases/tag/v1.0.9

## Launch thread (submit day)

**1/5**

> 6 bags down $32,610. Four sit in pools nobody traded in 24 h; two would lose 97-99% if I sold.
>
> Bag Autopsy, a Seeker app: what each bag cost you, and what its pool will really pay now.
>
> Then sell the ones that can be sold, or burn the dead ones for their rent.
>
> Demo: https://youtu.be/8xgl-fQGkoM

Attach: the demo video.

**2/5**

> Cost comes from @coingecko_api onchain data.
>
> Bought it? Wallet PnL gives your average buy price.
> Airdropped? Wallet transfers find the minute it landed, and pool OHLCV prices it at that minute.
>
> No cost on record means "unknown", never a guess.

Attach: an Autopsy row showing "Paid" and "-X% since it landed".

**3/5**

> Real mainnet wallet, snapshot 11 Dec 2026 21:27 UTC:
>
> Bought for $9,656, worth $466, pool deep: marked to sell.
> 2 airdrops: $0.19 the day they landed, $0.70 at capture.
> 17 dead accounts, about 0.0341 SOL of rent to reclaim.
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

> Built for Long Tail on @superteam.
>
> Try it on devnet with Fake Wallet: mint 10 test bags, burn them, check the Solscan receipts.
>
> APK (v1.0.9): https://github.com/Dakshhhhh-ops/bag-autopsy/releases/tag/v1.0.9
> Code: https://github.com/Dakshhhhh-ops/bag-autopsy

## Standalone post 1: airdrops

> Airdrops feel free, so nobody tracks what they lost on them.
>
> Bag Autopsy prices each airdrop at the minute it hit your wallet, using @coingecko_api pool OHLCV, then shows "-X% since it landed".
>
> Seeker app, open source: https://github.com/Dakshhhhh-ops/bag-autopsy

Attach: an airdrop row.

## Standalone post 2: rent

> A standard token account holds about 0.002 SOL of rent. A wallet full of dead memecoins has that locked up.
>
> Bag Autopsy finds the dead ones, burns and closes them in one Mobile Wallet Adapter approval, and keeps a Solscan receipt.
>
> @solanamobile https://youtu.be/8xgl-fQGkoM

Attach: the result card showing SOL back.

## Notes

- Do not write "partnered with CoinGecko" or anything that suggests endorsement (CoinGecko attribution guide).
- Numbers in post 3/5 come from the snapshot in `app/fixtures/sample.json` (captured 11 Dec 2026 21:27 UTC, which is 12 Dec 02:57 IST, so the app banner can read "Dec 12"). Keep the date with them. No other numbers.
- No emojis needed. At most one, if any.
