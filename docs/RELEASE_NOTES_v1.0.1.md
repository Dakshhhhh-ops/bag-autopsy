## Bag Autopsy v1.0.1

Bag Autopsy shows what each Solana memecoin and airdrop cost you against what it is worth now, using CoinGecko on-chain data.
For tokens you bought, cost is CoinGecko's wallet PnL average buy price; for airdrops, the pool price at the minute it landed.
Then sell the losers to USDC or SKR, or burn and close the dead ones to get the rent back.

### What's new in v1.0.1

- Profit/loss line now counts winners too: "2 bags at a loss: -$584.13 · net -$475.74 with 2 in profit" instead of a loss that left out bags in profit.
- Correct singular wording ("1 account") and SOL amounts shown with enough decimals that per-account rent times the count matches the total.
- Airdrop and mint messages show inside the Devnet test kit, next to their buttons.
- "Nothing to reclaim" when the wallet is clean; a wallet timeout shows plain text instead of a Java error.
- Installs over v1.0.0 (versionCode 2, same signing key).

### Install

1. Download `bag-autopsy-v1.0.1.apk` below.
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

Tap **Open demo autopsy** on the home screen. No wallet, read-only. It is a real mainnet wallet, captured 11 Dec 2026 (18:25 UTC); the banner shows the capture date.

### Backend

The app talks to https://bag-autopsy-api.onrender.com. The first load can take ~30 s if it was asleep; pull to refresh if it times out. If it is down, the app reads the wallet straight from chain with no prices.

### Known limits

- Selling (Jupiter) is mainnet only. Burn and close work on devnet and mainnet.
- A sell stops if the price impact is over 5%.
- The CoinGecko Analyst key ends 31 Dec 2026. After that prices still work and cost shows unknown.
- Values are estimates from CoinGecko data, not a quote. Not tax or financial advice.

### Verify

- SHA-256: `d5765c91f39e9e44baf80efaf416065d79709717cc9f9660c0a961c1504a456a`
- Source commit: `13e57f419becf959f18ae36b1e615aa73efebc02`
