# Bag Autopsy (Android app)

Expo / React Native app, scaffolded from the Solana Mobile `expo-web3js-minimal` template
(`npx solana-mobile@latest create app --template expo-web3js-minimal`). Wallet access is
Mobile Wallet Adapter only, through `@wallet-ui/react-native-web3js`.

Licence: `app/LICENSE` is the Apache-2.0 licence of the Solana Mobile template this app was scaffolded from; Bag Autopsy's own code is MIT, under the root `LICENSE`.

The app talks only to the Bag Autopsy backend at `EXPO_PUBLIC_API_URL`. It holds no API keys.

## What it does

- **Home**: connect a wallet over MWA, X-ray any address read-only, or open the demo wallet. Mainnet / Devnet toggle.
- **Autopsy**: losses and net profit/loss on bags with known cost, rent you can reclaim, and every token with value now vs cost, a verdict (SELL / BURN / KEEP / REVIEW) and the reasons.
- **Burn & close**: tick BURN / REVIEW rows, then burn + close in batches of 8 accounts per transaction, signed and sent through MWA `signAndSendTransactions` with `minContextSlot`. Amounts and token program are re-read from chain before signing. Rows still worth anything need a per-row confirm. No auto-retry: after sending, the app reads the accounts back from chain and reports what actually closed.
- **Sell to USDC**: SELL rows on mainnet get a Jupiter quote (`lite-api.jup.ag/swap/v1`), confirm, then sign the returned versioned transaction over MWA.
- **Devnet test kit**: "Request devnet airdrop" and "Mint me 10 test bags" (10 junk SPL tokens, the last one empty), so an empty Fake Wallet can test burn & close.
- **Receipts**: every signature with a Solscan link (devnet aware), kept on device, "Export CSV" via the Android share sheet.

Data sources, in order: backend → (wallets only) direct chain read, no prices → bundled `fixtures/sample.json`. Anything not from the backend or chain is labelled sample data and all actions are switched off.

## Setup

```bash
cd app
npm install
cp .env.example .env      # set EXPO_PUBLIC_API_URL, e.g. http://10.0.2.2:8000 for a local backend on the emulator
```

Local backend: from `backend/`, `uvicorn app.main:app --port 8000`. The Android emulator reaches your PC at `10.0.2.2`.

## Checks

```bash
npx tsc --noEmit
npx jest
npx expo export --platform android
```

## Build the APK on EAS (cloud, works from Windows, no JDK needed)

```bash
npm install -g eas-cli
eas login
eas init                      # first time only: links the project to your Expo account
eas build -p android --profile preview
```

`EXPO_PUBLIC_*` values are inlined at build time. Either keep a `.env` with `EXPO_PUBLIC_API_URL` in `app/`
(it is a public URL, not a secret), or add it under `build.preview.env` in `eas.json`.
When the build finishes EAS prints a link to the `.apk`.

## Run on an emulator

MWA needs a native dev build (Expo Go does not include it).

1. Build a dev client once: `eas build -p android --profile development`, install the APK on the emulator
   (drag it onto the emulator window or `adb install file.apk`).
2. `npx expo start --dev-client` and open the app.
3. Install a wallet on the same emulator. For testing use Solana Mobile's **Fake Wallet**
   (from the `solana-mobile/mobile-wallet-adapter` repo, `android/fakewallet`), or any MWA wallet.

## Judge flow (devnet, empty Fake Wallet)

1. Pick **Devnet**, tap **Connect wallet**, approve in the wallet.
2. **Request devnet airdrop** (if the faucet is rate-limited the app opens faucet.solana.com).
3. **Mint me 10 test bags**, approve.
4. Tick the rows, **Burn & close N accounts**, approve. The rows disappear and the rent comes back.
5. **Receipts** shows each transaction with a Solscan link; **Export CSV** shares them.

Data provided by CoinGecko API (https://www.coingecko.com/en/api). On-chain data powered by GeckoTerminal.
