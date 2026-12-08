# Demo video script: Bag Autopsy

Target length: 2:45. Hard limit: 3:00 (listing rule).
Upload: YouTube unlisted or public. Check the link in a logged-out window.

## Rules for this video

- Every number on screen is real: a real wallet, real chain state, real CoinGecko responses at the time of recording. Values below are placeholders like `{X}`. Fill them from the take, never invent them.
- Only show wallets Daksh owns or has written permission to show. For the X-ray scene, use a public address that is already widely known (for example a well-known public treasury or a team's own published wallet) or Daksh's own second wallet. {TODO pick address}
- The video must show connect and sign through MWA. Show the wallet approval sheet on screen, not cut around it.
- Say "not tax advice" once, on screen and in voice.
- CoinGecko attribution must be visible in at least one clear shot of a data screen.

## What to record before editing

| # | Shot | Device | Notes |
|---|---|---|---|
| A | Lock screen, Bag Autopsy notification arrives | Phone (Seeker or Android), screen record + a second camera for the hand if possible | Notification text is whatever the app actually sends. {TODO exact notification text} |
| B | Tap notification, app opens on the big number | Phone screen record | Big number = total cost vs total worth now |
| C | Bag list with SELL / BURN / KEEP / REVIEW chips | Phone screen record | Scroll slowly |
| D | Token detail: cost, now, liquidity cap, pool, attribution line | Phone screen record | Hold 2 s on "On-chain data powered by GeckoTerminal" |
| E | Review plan: 3 sells, 5 burns, rent back, "cleanup and rent back, not a tax event" | Phone screen record | Real counts may differ. Use whatever the wallet really has. |
| F | One MWA approval sheet, approve | Phone screen record | Seed Vault on Seeker, or the wallet used for mainnet |
| G | Phone buzzes, success screen | Second camera on the phone + screen record | Haptic is real, so film the hand |
| H | Receipts list, tap one, Solscan opens on the tx | Phone screen record | Show the real signature |
| I | CSV export, share sheet | Phone screen record | |
| J | X-ray: paste an address, read-only verdicts | Phone screen record | Allowed address only |
| K | Judge path: emulator, Fake Wallet, devnet, "Mint me 10 test bags", connect, sign, burn | Emulator screen record | This proves the APK flow judges will run |
| L | Repo + APK release page | Desktop capture | 3 s max |

Record the mainnet scenes (A to I) with Daksh's own wallet that really holds these bags. If the real wallet has a different mix than 3 sells and 5 burns, change the line to match. Do not stage it.

## Script with timestamps

### 0:00 to 0:20. Hook (shots A, B, E, F, G, H)

Picture: lock screen. Notification drops in. Tap. The big number fills the screen. Cut to the plan screen, one approval, phone buzzes, receipts.

Voice:
> "This is my phone telling me what my memecoins and airdrops actually did. I paid {COST} for them. They're worth {NOW} if I sold today. One approval sells {N_SELL} and burns {N_BURN}. Done. Receipts are on Solscan."

On-screen text (small, bottom): `Real wallet. Real data. Mainnet.`

### 0:20 to 0:35. The problem

Picture: bag list scrolling, lots of small tokens.

Voice:
> "Most Solana wallets end up like this. Dozens of tokens from airdrops and quick trades. Some still trade. Most are dead. Each dead one also locks about 0.002 SOL of rent in its token account. Nobody knows which is which, so nobody cleans up."

### 0:35 to 1:10. How it decides (shots C, D)

Picture: tap a SELL token, then a BURN token, then a REVIEW token.

Voice:
> "Bag Autopsy reads every SPL token in the wallet. For each one it asks CoinGecko's onchain API for the token price and its pools. It doesn't trust the sticker price. It caps the value at what the pool's liquidity can actually absorb. This one says {TOKEN_A} is worth {STICKER} on paper, but the pool only supports about {CAPPED}."
>
> "Then each bag gets a verdict. SELL: there's a real market and you're at a loss. BURN: the token is dead, so burn it and close the account to get the rent back. KEEP: it's doing fine. REVIEW: data is missing, so the app never auto-burns it. You decide."

Hold on the attribution line under the data for 2 seconds.

### 1:10 to 1:45. One approval (shots E, F, G)

Picture: plan screen. Tap the button. MWA sheet. Approve. Buzz.

Voice:
> "Here's the plan. {N_SELL} sells through Jupiter. {N_BURN} burns that return about {RENT_SOL} SOL in rent. Burns are labelled cleanup and rent back, not a tax event. This isn't tax advice. I approve once, in my wallet, over Mobile Wallet Adapter. The keys never leave the wallet."

Pause on the buzz. No voice for one beat.

### 1:45 to 2:05. Receipts (shots H, I)

Voice:
> "Every action gets a receipt with a Solscan link. I can export all of it to CSV and hand it to whoever does my taxes."

### 2:05 to 2:20. X-ray (shot J)

Voice:
> "I can also X-ray any address, read-only. Paste it in and see the same verdicts without connecting anything."

### 2:20 to 2:45. Judge path (shots K, L)

Picture: emulator, Fake Wallet, devnet badge visible.

Voice:
> "If you're judging this with an empty Fake Wallet, switch to devnet and tap Mint me 10 test bags. You get real devnet tokens. Connect, sign, and run the burn flow yourself. The APK is on the GitHub release. The CoinGecko key stays on our backend, never in the app."

### 2:45 to 2:55. Close

Picture: big number screen, app name, repo URL.

Voice:
> "Bag Autopsy. What your bags cost, what they're worth, and one tap to deal with them. Built by Daksh Wadhwa for Long Tail."

On-screen: `github.com/Dakshhhhh-ops/bag-autopsy`. `On-chain data powered by GeckoTerminal / CoinGecko API`. `Not tax advice.`

## Fill-in list after recording

| Placeholder | Source |
|---|---|
| {COST} | big number screen, cost side |
| {NOW} | big number screen, worth-now side |
| {N_SELL}, {N_BURN} | plan screen counts |
| {RENT_SOL} | plan screen rent total |
| {TOKEN_A}, {STICKER}, {CAPPED} | token detail screen |

If a number changes between takes (prices move), re-record the voice line for that take. Voice and screen must match.

## Checks before upload

- [ ] Under 3:00
- [ ] MWA approval sheet visible
- [ ] Attribution visible in at least one held shot
- [ ] No seed phrase, no private key, no unrelated wallet on screen
- [ ] No notification from other apps visible (turn on Do Not Disturb except Bag Autopsy)
- [ ] Captions on (YouTube auto captions checked and fixed)
