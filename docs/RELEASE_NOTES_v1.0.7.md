## Bag Autopsy v1.0.7

Bag Autopsy shows what each Solana memecoin and airdrop cost you against what it is worth now, using CoinGecko on-chain data.
For tokens you bought, cost is CoinGecko's wallet PnL average buy price; for airdrops, the pool price at the minute it landed.
Then sell the losers to USDC or SKR, or burn and close the dead ones to get the rent back.

### What's new in v1.0.7

- The "Real mainnet wallet" tag now labels the demo autopsy, not the top of the home screen (the app opens on devnet).
- At large font sizes, section headings no longer wrap onto a line that starts with "·".
- Installs over every earlier release (versionCode 8, same signing key).

### Earlier in v1.0.6

- New look: a dark forensic design. One big number per screen, verdicts shown as toe tags (BURN red, SELL amber, REVIEW blue, KEEP green), Instrument Sans and IBM Plex Mono.
- The "Burn & close" bar is docked at the bottom and sits above the 3-button navigation bar.
- The first load waits up to 60 s while the free-tier server wakes, and says so on screen.
- Clearer errors: a wallet with no SOL for fees, and a wallet that signs fewer transactions at once (select 8 or fewer bags).
- If the server was asleep and the app fell back to reading the chain, it retries the server when you come back to the app.

### Earlier in v1.0.5

- On a SELL row, "More" no longer repeats the exit cost: the "Exit ~x% impact" reason already says it.
- The burn dialog reads "2 accounts × 0.000754 SOL".

### Earlier in v1.0.4

- The top card now links its data sources: "Estimate from data provided by CoinGecko API and GeckoTerminal".
- Row detail lines no longer start with a stray dot, and every "Next:" step starts with a capital.
- Receipts shows recovered SOL with the same precision as the burn result.
- Screen readers announce the collapsible sections with their count.

### Earlier in v1.0.3

- The headline is now what your bags cost you: net profit/loss as the big number, with the airdrop line under it. The rent you can get back and the clean-up button sit right below. Wallets with no known cost keep the rent headline.
- Rows are shorter: one detail line per token and a "More" tap for the rest.
- New demo wallet with a real SELL: a token bought for $9,656, worth $466 now, in a pool deep enough to sell into.
- APK was cut to about 79 MB (from 140 MB): built for arm64 phones and x86_64 emulators.

### Install

1. Download `bag-autopsy-v1.0.7.apk` below.
2. On the phone, allow installs from unknown sources (your browser or file manager) when Android asks.
3. Install the APK and open it. It opens on Devnet by default.
4. Install an MWA wallet on the same device. On Seeker, Seed Vault is already there. Elsewhere, Solana Mobile's Fake Wallet works ([releases](https://github.com/solana-mobile/mobile-wallet-adapter/releases)).

### Try it on devnet with Fake Wallet (no real funds)

1. Tap **Connect wallet** and approve in Fake Wallet.
2. Tap **Request devnet airdrop (1 SOL)**. If the faucet refuses, your address is copied to the clipboard and faucet.solana.com opens: paste it, request SOL, come back and pull to refresh.
3. Tap **Mint me 10 test bags** and approve.
4. Select the BURN rows, tap **Burn & close**, confirm and approve. A result card shows the SOL that came back.
5. Open **Receipts** on the home screen for the Solscan links.

### Demo autopsy

Tap **Open demo autopsy** on the home screen. No wallet, read-only. It is a real mainnet wallet with a loss you can sell, captured 11 Dec 2026 (21:27 UTC); the banner shows the capture date.

### Backend

The app talks to https://bag-autopsy-api.onrender.com. The first load can take up to a minute if it was asleep; pull to refresh if it times out. If it is down, the app reads the wallet straight from chain with no prices.

### Known limits

- Selling (Jupiter) is mainnet only. Burn and close work on devnet and mainnet.
- A sell stops if the price impact is over 5%.
- The CoinGecko Analyst key ends 31 Dec 2026. After that prices still work and cost shows unknown.
- Values are estimates from CoinGecko data, not a quote. Not tax or financial advice.

### Verify

- SHA-256: `7e8155696314a8ea923b002a5b37c76557fcc573b7cac9884d5b6b73dee30cd9`
- Source commit: `e3eaee0d072f802e92ba40062693f84d58099cdc`
