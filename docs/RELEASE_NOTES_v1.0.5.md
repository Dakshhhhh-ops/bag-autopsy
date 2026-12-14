## Bag Autopsy v1.0.5

Bag Autopsy shows what each Solana memecoin and airdrop cost you against what it is worth now, using CoinGecko on-chain data.
For tokens you bought, cost is CoinGecko's wallet PnL average buy price; for airdrops, the pool price at the minute it landed.
Then sell the losers to USDC or SKR, or burn and close the dead ones to get the rent back.

### What's new in v1.0.5

- On a SELL row, "More" no longer repeats the exit cost: the "Exit ~x% impact" reason already says it.
- The burn dialog reads "2 accounts × 0.000754 SOL".
- Installs over every earlier release (versionCode 6, same signing key).

### Earlier in v1.0.4

- The top card now links its data sources: "Estimate from data provided by CoinGecko API and GeckoTerminal".
- Row detail lines no longer start with a stray dot, and every "Next:" step starts with a capital.
- Receipts shows recovered SOL with the same precision as the burn result.
- Screen readers announce the collapsible sections with their count.

### Earlier in v1.0.3

- The headline is now what your bags cost you: net profit/loss as the big number, with the airdrop line under it. The rent you can get back and the clean-up button sit right below. Wallets with no known cost keep the rent headline.
- Rows are shorter: one detail line per token and a "More" tap for the rest.
- New demo wallet with a real SELL: a token bought for $9,656, worth $466 now, in a pool deep enough to sell into.
- APK is about 79 MB (was 140 MB): built for arm64 phones and x86_64 emulators.

### Install

1. Download `bag-autopsy-v1.0.5.apk` below.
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

Tap **Open demo autopsy** on the home screen. No wallet, read-only. It is a real mainnet wallet with a loss you can sell, captured 11 Dec 2026 (21:27 UTC); the banner shows the capture date, or "live" when the server has a newer copy.

### Backend

The app talks to https://bag-autopsy-api.onrender.com. The first load can take ~30 s if it was asleep; pull to refresh if it times out. If it is down, the app reads the wallet straight from chain with no prices.

### Known limits

- Selling (Jupiter) is mainnet only. Burn and close work on devnet and mainnet.
- A sell stops if the price impact is over 5%.
- The CoinGecko Analyst key ends 31 Dec 2026. After that prices still work and cost shows unknown.
- Values are estimates from CoinGecko data, not a quote. Not tax or financial advice.

### Verify

- SHA-256: `ec9152799e25e1adf24a437a5206423d3253094162ecbf63eb0eaa9567b42469`
- Source commit: `8878bac1f0a275f83391087eca90e1f1ddffc904`
