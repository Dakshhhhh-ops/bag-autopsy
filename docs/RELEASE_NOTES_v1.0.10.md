## Bag Autopsy v1.0.10

Bag Autopsy shows what each Solana memecoin and airdrop cost you against what it is worth now, using CoinGecko on-chain data.
For tokens you bought, cost is CoinGecko's wallet PnL average buy price; for airdrops, the pool price at the minute it landed.
Then sell the losers to USDC or SKR, or burn and close the dead ones to get the rent back.
### What's new in v1.0.10

- Safer burn: a "Needs a look" row that still holds tokens but has no known value can no longer be selected for burn. This covers unpriced NFTs (which may be LP positions) and real tokens left unpriced by a market-data outage. Empty accounts can still be closed for rent.
- Safer sell: before your wallet sees a Jupiter sale, the simulation must show at least the quoted amount minus 1% slippage landing in your own USDC or SKR account, including when the swap creates that account. A transaction that pays you nothing is refused.
- The demo headline only claims an exit cost when the wallet is at a net loss.
- "No one traded it today" is now "No trades in the last 24 hours". The Stuck section is now "Stuck: thin or quiet pool".
- Separators never end a wrapped line any more (toe tag footer, demo banner, summary line, section headers).
- Installs over every earlier release (versionCode 11, same signing key).

### Earlier in v1.0.9


- Stuck bags now carry a STUCK tag instead of REVIEW, in the SELL amber. Only the tag changes: the verdict, burn and sell rules are the same.
- A stuck row says what selling would cost, from its own pool estimate, for example "Selling now would cost about 99% to the pool". If the pool estimate is missing, it keeps the old "check again before selling" step.
- Toe tag: the headline is one short line ("-$32,610 on 6 bags"), and the net and profit move to the line under it.
- Toe tag: after you sign, the card shows "Signed by" your full address and the full signature, and a **Copy signature** button puts the signature on the clipboard. The text share carries the signed message, your address and the signature, so anyone can check it. Nothing was sent and no SOL was spent.
- Toe tag: the screen reader now reads the headline, every line, the tag counts and the signed line.
- Demo autopsy: the snapshot now carries the backend's exit cost, so the headline also says "Includes ~$12,075 lost to selling into thin pools". The captured numbers are unchanged.

### Earlier in v1.0.8

- Toe tag: share your autopsy as an image card through the Android share sheet. On your own wallet, sign it for free in your wallet, Seed Vault on Seeker (a message signature, not a transaction; no SOL moves). The demo and X-rayed addresses can be shared, not signed.
- Stuck: bags at a loss whose pool is too thin to sell into get their own section, "Stuck: pool too thin to sell". The rest of the old "Needs review" rows are now "Needs a look".
- A "Needs a look" row worth $1 or more can no longer be selected for burn. Only rows the backend calls BURN, or worthless ones, can be burned.
- Every burn transaction is size-checked before you sign; an oversized one stops with "select fewer accounts" and nothing is sent.
- When the backend sends it, the headline says how much of the loss is the cost of selling into thin pools. A row whose cost covers only the tokens you bought says so.
- A busy server (HTTP 429) is retried after the wait it asks for. If it is still busy, the banner says "Server busy" instead of falling back silently.
- Automatic retries no longer force a fresh report; only pull to refresh and the reload after a sell or burn do.
- The home screen wakes the server as soon as the app opens, and a first report with timed-out airdrop values fills itself in once after a few seconds.

### Install

1. Download `bag-autopsy-v1.0.10.apk` below.
2. On the phone, allow installs from unknown sources (your browser or file manager) when Android asks.
3. Install the APK and open it. It opens on Devnet by default.
4. Install an MWA wallet on the same device. On Seeker, Seed Vault is already there. Elsewhere, Solana Mobile's Fake Wallet works ([releases](https://github.com/solana-mobile/mobile-wallet-adapter/releases)).

### Try it on devnet with Fake Wallet (no real funds)

1. Tap **Connect wallet** and approve in Fake Wallet.
2. Tap **Request devnet airdrop (1 SOL)**. If the faucet refuses, your address is copied to the clipboard and faucet.solana.com opens: paste it, request SOL, come back and pull to refresh.
3. Tap **Mint me 10 test bags** and approve.
4. Select the BURN rows, tap **Burn & close**, confirm and approve. A result card shows the SOL that came back.
5. Tap **Toe tag**, then **Sign with your wallet (free)** and approve the text in the wallet. The card shows the full signature; tap **Copy signature** or **Share**.
6. Open **Receipts** on the home screen for the Solscan links.

### Demo autopsy

Tap **Open demo autopsy** on the home screen. No wallet, read-only. It is a real mainnet wallet with a loss you can sell, captured 11 Dec 2026 (21:27 UTC); the banner shows the capture date. **Toe tag** works here too, without the sign step.

### Backend

The app talks to https://bag-autopsy-api.onrender.com. The first load can take up to a minute if it was asleep; pull to refresh if it times out. If it is down, the app reads the wallet straight from chain with no prices.

### Known limits

- Selling (Jupiter) is mainnet only. Burn and close work on devnet and mainnet.
- A sell stops if the price impact is over 5%.
- The CoinGecko Analyst key ends 31 Dec 2026. After that prices still work and cost shows unknown.
- Values are estimates from CoinGecko data, not a quote. Not tax or financial advice.

### Verify

- SHA-256: `<TODO>`
- Source commit: `<TODO>`
