# Demo video script: Bag Autopsy (historical)

> **Historical, not the final film.** This was the first plan, for a hand-recorded mainnet video. The film that was made follows `video/storyboard.md` and `video/RULES.md`: the demo report is the read-only mainnet snapshot in `app/fixtures/sample.json` (11 Dec 2026 21:27 UTC), the only executed transaction is a devnet burn of 2 test accounts with a Fake Wallet test wallet, and the sell scene is a live mainnet quote the app refused at 9.9% price impact (`video/proof/refusal.json`). Some app details below are out of date (for example the headline is now net profit or loss, and SELL no longer needs a $1,000 pool). For current behaviour read the root `README.md`; for upload text read `video/publish/`.

Target length: 2:45. Hard limit: 3:00 (listing rule).
Upload: YouTube unlisted or public. Check the link in a logged-out window.

## Rules for this video

- Every number on screen is real: a real wallet, real chain state, real CoinGecko responses at the time of recording. Values below are placeholders like `{X}`. Fill them from the take, never invent them.
- Only show wallets Daksh owns or has written permission to show. For the X-ray scene, use a public address that is already widely known or Daksh's own second wallet.
- TODO: pick the X-ray address.
- The video must show connect and sign through MWA. Show the wallet approval sheet on screen, not cut around it.
- Say "not tax or financial advice" once, on screen and in voice.
- CoinGecko attribution must be visible in at least one clear shot of the Autopsy screen. It sits at the bottom of the list: "Data provided by CoinGecko API" and "On-chain data powered by GeckoTerminal".

## What the app really does (script only this)

- The Autopsy screen opens on the rent you can get back, then the profit/loss line for bags with a known cost: "{n} bags at a loss: -$x · net -$y with {m} in profit". It is left out if no row has a known cost. Directly under it, only when the wallet holds an airdrop with a value at receipt: "{count} airdrops were worth $x the day they landed. Now $y." Under that: value now, cost where known, and any warnings.
- Each row shows the token, a SELL / BURN / KEEP / REVIEW chip, "Now $x · cost $y (profit or loss)", and the reasons from the backend. For an airdrop the cost reads "value when received {date}" and the line ends with "· -X% since it landed".
- SELL is one token at a time: tap **Sell (Jupiter)** on a SELL row and pick USDC or SKR, an in-app dialog shows the expected output and price impact, then one wallet approval. Mainnet only.
- Burn & close: tick rows, tap **Burn & close N accounts**, confirm the in-app dialog, then one wallet request that holds every transaction (8 accounts per transaction).
- The phone buzzes when a sell, burn or mint lands.
- Receipts list each confirmed transaction with a Solscan link. **Export CSV** opens the Android share sheet.
- There is no plan screen, no token detail screen and no notifications. Do not show or describe them.

## What to record before editing

| # | Shot | Device | Notes |
|---|---|---|---|
| A | App opens, connect, Autopsy screen lands on the big number and the airdrop ledger line under it | Phone screen record | Real wallet on mainnet. Hold on the ledger line long enough to read it |
| A2 | One airdrop row: "value when received {date}" and "· -X% since it landed" | Phone screen record | Pick a row the wallet really received as an airdrop |
| B | Bag list with SELL / BURN / KEEP / REVIEW chips and reasons | Phone screen record | Scroll slowly. End on the attribution lines at the bottom |
| C | Sell one SELL row: in-app dialog, MWA sheet, approve, buzz | Phone screen record + second camera on the hand if possible | One approval per token sold |
| D | Tick BURN rows, Burn & close N, in-app confirm, MWA sheet, approve, buzz, rows disappear | Phone screen record | Use whatever the wallet really has |
| E | Receipts list, tap one, Solscan opens on the tx | Phone screen record | Show the real signature |
| F | Export CSV, share sheet | Phone screen record | |
| G | X-ray: paste an address, read-only verdicts | Phone screen record | Allowed address only |
| H | Judge path: emulator, Fake Wallet, devnet, airdrop, "Mint me 10 test bags", tick, burn & close | Emulator screen record | This proves the APK flow judges will run |
| I | Repo + APK release page | Desktop capture | 3 s max |

Record the mainnet scenes (A to F) with Daksh's own wallet that really holds these bags. If the wallet has no SELL row, drop shot C and its voice line. If the report shows no airdrop ledger line (no airdrop priced at receipt), drop shot A2, open on the big number and say what the screen says. Do not stage it.

## Script with timestamps

### 0:00 to 0:15. Hook (shots A, A2)

Picture: the Autopsy screen fills in. Hold on the airdrop ledger line under the big number. Cut to one airdrop row and hold on "value when received {date} · -X% since it landed". Then a quick cut to a Sell dialog and a Burn & close confirm (from shots C and D).

Voice:
> "These are my airdrops. That line is what they were worth the day they landed, and what they're worth now. Every row shows it: what it was worth when it arrived, and how far it has moved since. Then I sell what still trades and burn what doesn't."

On-screen text (small, bottom): `Real wallet. Real data. Mainnet.`

### 0:15 to 0:20. The loss

Picture: back on the big number.

Voice:
> "Across the bags where the cost is known, this is the estimated loss, and this is the rent sitting in dead token accounts."

### 0:20 to 0:35. The problem

Picture: bag list scrolling, lots of small tokens.

Voice:
> "Most Solana wallets end up like this. Dozens of tokens from airdrops and quick trades. Some still trade. Most are dead. Each token account also holds about 0.002 SOL of rent. Nobody knows which is which, so nobody cleans up."

### 0:35 to 1:10. How it decides (shot B)

Picture: hold on a SELL row, then a BURN row, then a REVIEW row, so their reasons are readable.

Voice:
> "Bag Autopsy reads every token account in the wallet. Our backend asks CoinGecko's onchain API for each token's price and pool reserve. Value is what selling the whole bag into that pool would return, not price times amount. Cost comes from CoinGecko's wallet PnL, or for airdrops, the price when the tokens arrived."
>
> "Then each bag gets a verdict. SELL: you're at a loss and the pool has at least a thousand dollars in it. BURN: the pool has less than fifty dollars, or the account is empty. KEEP: in profit, or a major token. REVIEW: something is missing, so the app never calls it dead. You decide."

Hold on the attribution lines at the bottom of the list for 2 seconds.

### 1:10 to 1:50. Sell and burn (shots C, D)

Picture: tap Sell on a SELL row. Dialog with USDC and price impact. MWA sheet. Approve. Buzz. Then tick BURN rows, Burn & close, confirm, MWA sheet, approve, buzz, rows vanish.

Voice:
> "To sell, I tap Sell. Jupiter quotes it to USDC, the app shows me the price impact, and I approve that one sale in my wallet over Mobile Wallet Adapter. Above five percent impact, it won't sell."
>
> "For the dead ones, I tick them and tap Burn and close. The app checks each account on chain first, then sends the burns to my wallet in one request. I approve, the accounts close, and about {RENT_SOL} SOL of rent comes back. The keys never leave the wallet. This isn't tax or financial advice."

Pause on the buzz. No voice for one beat.

### 1:50 to 2:05. Receipts (shots E, F)

Voice:
> "Every transaction that lands gets a receipt with a Solscan link, kept on the phone. I can export them all as CSV."

### 2:05 to 2:20. X-ray (shot G)

Voice:
> "I can also X-ray any address, read-only. Paste it in and see the same verdicts without connecting anything."

### 2:20 to 2:45. Judge path (shots H, I)

Picture: emulator, Fake Wallet, devnet selected.

Voice:
> "If you're judging this with an empty Fake Wallet, stay on devnet, connect, request a devnet airdrop and tap Mint me 10 test bags. Then tick them and burn and close them yourself. The APK is on the GitHub release. The CoinGecko key stays on our backend, never in the app."

### 2:45 to 2:55. Close

Picture: big number screen, app name, repo URL.

Voice:
> "Bag Autopsy. What your bags cost, what they're worth, and a clean way to deal with them. Built by Daksh Wadhwa for Long Tail."

On-screen: `github.com/Dakshhhhh-ops/bag-autopsy`. `Data provided by CoinGecko API`. `Not tax or financial advice.`

## Fill-in list after recording

| Placeholder | Source |
|---|---|
| {RENT_SOL} | "Rent you can reclaim" line on the Autopsy screen |
| {date}, -X% | the airdrop row shown in shot A2 (read off the screen, never typed in) |

If a number changes between takes (prices move), re-record the voice line for that take. Voice and screen must match. If the big number shows "Unknown" (no known cost), change the 0:15 line to say so plainly. The hook voice reads no figures: the screen carries them.

## Checks before upload

- [ ] Under 3:00
- [ ] MWA approval sheet visible
- [ ] Attribution visible in at least one held shot
- [ ] No seed phrase, no private key, no unrelated wallet on screen
- [ ] No notifications from other apps visible (turn on Do Not Disturb)
- [ ] Captions on (YouTube auto captions checked and fixed)
- [ ] TODO: video URL, once uploaded, into README.md and the submission form
