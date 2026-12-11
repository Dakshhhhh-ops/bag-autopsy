# Release notes template

Copy this into the GitHub release body and fill in the placeholders.

---

## Bag Autopsy {VERSION}

Android APK for Solana Seeker. Also runs on other Android phones and the emulator.

### Install

1. Download `bag-autopsy-{VERSION}.apk` below.
2. On the phone, allow installs from your browser or file manager when Android asks.
3. Install an MWA wallet on the same device. On Seeker, Seed Vault is already there. On other devices, Solana Mobile's Fake Wallet works ([releases](https://github.com/solana-mobile/mobile-wallet-adapter/releases)).

### Try it on devnet (no real funds)

1. Open Bag Autopsy. Devnet is selected by default. Tap **Connect wallet** and approve.
2. Tap **Request devnet airdrop (1 SOL)** if the wallet is empty, then **Mint me 10 test bags** and approve.
3. Tick the BURN rows, tap **Burn & close N accounts**, confirm and approve. **Receipts** on the home screen has the Solscan links.

Read-only: tap **Try the demo wallet** on the home screen. No wallet needed.

### Backend

The app talks to `https://bag-autopsy-api.onrender.com`. It runs on Render's free plan, kept awake by a keepalive job, but if it has gone to sleep the first report is slow while the server wakes. Pull to refresh if it times out. If it is down, the app reads the wallet straight from chain with no prices.

### What's in this build

- {list changes since the last release}

### Known limits

- The CoinGecko Analyst key ends 31 December 2026. After that prices still work and cost shows unknown.
- Selling (Jupiter) is mainnet only. Burn and close work on devnet and mainnet.
- Values are estimates from CoinGecko data, capped by pool reserve. Not tax or financial advice.

### Verify

- SHA-256: `{SHA256}`
- Source commit: `{COMMIT_SHA}`
