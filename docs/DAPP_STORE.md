# Solana dApp Store: assets and publishing steps

Not required to enter the hackathon. The listing gives bonus points for "a project that is ready to submit to the dApp Store". Goal for 15 Dec: every asset below exists and the APK passes the requirements. Actually submitting is optional and can follow later.

Sources (checked 9 Dec 2026):
- Submit a New App: https://docs.solanamobile.com/dapp-store/submit-new-app
- Listing Page Guidelines: https://docs.solanamobile.com/dapp-store/listing-page-guidelines
- Build and Sign an APK: https://docs.solanamobile.com/dapp-store/build-and-sign-an-apk
- Publisher Policy: https://solanamobile.com/publisher-policy-web
- Developer Agreement: https://docs.solanamobile.com/dapp-store/agreement
- Publisher Portal: https://publish.solanamobile.com
- Full example app with assets, ToS and privacy pages: https://github.com/beeman/pocket-address

## Asset list

| Asset | Spec | Status | File |
|---|---|---|---|
| App icon | 512 x 512 px, solid background colour, no transparency | [x] | `app/assets/images/icon-512.png` |
| Banner | 1200 x 600 px | [x] | `app/assets/images/dapp-store-banner.png` |
| Feature graphic (optional, square) | 1200 x 1200 px | [x] | `app/assets/images/feature-graphic.png` |
| Screenshots / preview videos | 4 to 8 items. JPG, PNG, GIF or WebP up to 3 MB each. First item sets the orientation (portrait 9:16 or landscape 16:9); all others must have the same dimensions. At least 1080 px wide and tall recommended | [ ] | see TODO below |
| Preview video (optional) | .mp4, up to 30 MB, 1920 x 1080 strongly recommended | [ ] | |
| App name | max 25 characters. "Bag Autopsy" = 11 | [x] | |
| Short description | max 50 characters. "Sell or burn dead bags. Get your rent back." (43) | [x] | `docs/STORE_LISTING.md` |
| Long description | concise overview of features | [x] | `docs/STORE_LISTING.md` |
| Publisher website | public, about the app, the company, or Daksh as developer | [ ] | https://dakshhhhh-ops.github.io/bag-autopsy/ (`site/index.html`) |
| Terms of service | its own public HTTPS page | [ ] | https://dakshhhhh-ops.github.io/bag-autopsy/terms.html (`site/terms.html`) |
| Privacy policy | its own public HTTPS page; must disclose collection, use and sharing of user data (Publisher Policy) | [ ] | https://dakshhhhh-ops.github.io/bag-autopsy/privacy.html (`site/privacy.html`) |
| Support email + contact email | | [ ] | see TODO below |
| Package name | must exactly match the APK application ID, case-sensitive, unique, can't be changed later | [x] | `com.dakshwadhwa.bagautopsy` (`app/app.json` `android.package`) |

Screenshots: `docs/img/` (`01-home.png` to `08-receipts.png`; 06 and 08 were taken on an earlier build). For the listing, retake 4 to 8 portrait PNGs from the release APK, all the same size, into `docs/img/release/` named `01-...png` in listing order.
TODO: support and contact email.

The three pages are in `site/` and deploy to GitHub Pages through `.github/workflows/pages.yml` on a push to `main`. Open each one in a private window before submitting. Broken or unreachable links are the two named common rejection reasons.

### Privacy policy must cover

- The app sends only the public wallet address (and the network) to our backend, which reads the token accounts from Solana RPC and prices them with CoinGecko.
- Backend logs (`backend/app/main.py`, `backend/app/net.py`): one JSON line per request with method, path (the path holds the wallet address), status and time taken; warnings on failed upstream calls. Wallet addresses in the path and in errors are shortened to their first and last four characters. Query strings are stripped from logged URLs and errors, so RPC keys never reach the logs. Uvicorn's own access log, on by default, also prints the client IP. Logs go to stderr and are kept by the host (Render) for its retention period. `site/privacy.html` already says this.
- No private keys or seed phrases are ever seen. Signing happens in the wallet over MWA.
- Receipts are stored only on the device (AsyncStorage). The CSV is built on the device and shared through the Android share sheet.
- Third parties called: CoinGecko API (via our backend), Jupiter `lite-api.jup.ag` (swap quotes and transactions, called from the app), Solana RPC (default public endpoints `api.mainnet-beta.solana.com` and `api.devnet.solana.com`, from both the backend and the app; the backend's can be changed with `RPC_URL` and `DEVNET_RPC_URL`), Solscan (links only).
- The app sends no notifications.

### ToS must cover

- Not financial or tax advice. Verdicts are suggestions.
- Burns are permanent. The user approves every transaction in their wallet.
- Swaps are executed by Jupiter routes; prices can move between quote and execution.
- Data comes from CoinGecko onchain data and may be missing or stale; such tokens are marked REVIEW.

### Long description

Final copy is in `docs/STORE_LISTING.md`.

## APK requirements

- [ ] Release build signed with a release key. Debug builds are rejected.
- [ ] Supports `arm64-v8a`.
- [ ] At most 2 GB.
- [ ] Is an APK, not an AAB. Expo/EAS builds AAB by default. `app/eas.json` has a `dapp-store` profile, identical to `preview` (`buildType: apk`, live backend URL).
- [ ] `android.versionCode` is set in `app/app.json` (1 for the first release). Bump it for every new upload; the store rejects a repeated versionCode.

- [ ] Build: `eas build --platform android --profile dapp-store` (EAS Cloud; local EAS builds need macOS or Linux, so not on this Windows machine).
- [ ] Verify: `apksigner verify --print-certs app-release.apk`
- [ ] Release signing cert SHA-256 (from `apksigner verify --print-certs`, line `Signer #1 certificate SHA-256 digest`): `TODO_CERT_SHA256`. It must not say "Android Debug". Every future release must be signed with this same cert.
- [ ] Keystore and passwords backed up outside the repo. Losing them means no updates. Never commit the keystore.
- [ ] If the app ever goes on Google Play, use a different signing key there.
- [ ] Same APK as the hackathon GitHub release is fine, as long as it is a signed release build.

## Publishing steps

1. Sign up at https://publish.solanamobile.com with email, name, password. Confirm the email code.
2. Create the publisher profile: individual, name, website.
3. Complete KYC (individual). You can't add a dApp until approved, so start this early.
4. Install a browser wallet extension (Phantom or Solflare). Use a new wallet only for publishing this app, funded with a small amount of SOL. Connect it as the publisher wallet. Do not lose it: every future release needs it.
5. Add dApp details: package name, website, support and contact email, ToS and privacy links, icon, banner, screenshots, descriptions. Press Save and approve the transaction. This mints the App NFT.
6. Releases > New Version. Upload the signed APK (or an APK URL), write "What's New", Submit. Approve every signing request; skipping one breaks the submission.
7. Status shows In Review. Results go to the developer email from `publishersupport@dappstore.solanamobile.com`, usually in 3 to 4 business days. After 5 business days with no reply, post an App Review Inquiry in `#dev-answers` on https://discord.gg/solanamobile.

## Policy points to watch

- The app moves user funds (swaps, burns). The Publisher Policy says apps that provide regulated financial services must have the documentation the law requires. Bag Autopsy does not custody funds and only builds transactions the user signs; say that plainly in the listing and ToS.
- No misleading content. Keep verdict wording factual and keep the "not tax advice" line.
