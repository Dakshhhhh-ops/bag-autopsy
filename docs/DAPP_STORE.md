# Solana dApp Store: submission checklist

Everything for the listing is in `dapp-store/` (`config.yaml` holds every text field, `media/` holds the images). Nothing has been published, minted or paid for. Checked 12 Dec 2026; versions updated 14 Dec 2026 for the v1.0.8 release (`version` 1.0.8, `versionCode` 9).

Sources:
- Submit a New App: https://docs.solanamobile.com/dapp-store/submit-new-app
- Submit an Update: https://docs.solanamobile.com/dapp-store/submit-an-update
- Listing Page Guidelines: https://docs.solanamobile.com/dapp-store/listing-page-guidelines
- Build and Sign an APK: https://docs.solanamobile.com/dapp-store/build-and-sign-an-apk
- dApp Publishing CLI: https://docs.solanamobile.com/dapp-store/publishing-cli
- Publisher Policy: https://legal.solanamobile.com/publisher-policy-web
- CLI source: npm `@solana-mobile/dapp-store-cli` 1.0.1 (published 4 Dec 2026)

## How it works now

- New apps go through the web **Publisher Portal**, https://publish.solanamobile.com. There is no CLI path for a first submission.
- The CLI (`@solana-mobile/dapp-store-cli` 1.0.x) only uploads **new versions** of an app that already exists in the portal. It has no `validate` command and does not read `config.yaml`. The old 0.x CLI flow (`dapp-store validate`, `create publisher/app/release`, `publish submit` from `config.yaml`) is gone from the docs. Don't use it.
- `dapp-store/config.yaml` keeps the old layout only as the single place for every listing value. Copy the fields into the portal by hand.

## Cost

| Item | SOL | Source |
|---|---|---|
| Listing fee, review fee | none stated | not in any of the pages above |
| App NFT (minted when you press Save on dApp details) | not stated; assume about 0.02 | UNCERTAIN |
| Release NFT (each submitted version, and each listing-only change) | about 0.015 rent plus fees | CLI source: "Release NFT minting currently needs roughly ~0.015 SOL"; the CLI refuses to start under 0.016 SOL |
| Network fees | under 0.001 | |

Fund the publisher wallet with **0.05 SOL** for the first app plus release. Add about 0.02 SOL per later update. The mint rent is locked in the NFTs, not paid to Solana Mobile.

## 1. Before you start (no SOL needed)

- [x] Pick a support email and a contact email (contact dakshwadhwa2007@gmail.com, support 24bee040@nith.ac.in, 15 Dec 2026). Replace both `{TODO email}` values in `dapp-store/config.yaml`. Also add the email to the Contact sections of `site/privacy.html` and `site/terms.html` (they only list GitHub issues today).
- [x] Open these in a private window; all three must load (checked 200 on 12 Dec and again on 14 Dec):
  - https://dakshhhhh-ops.github.io/bag-autopsy/
  - https://dakshhhhh-ops.github.io/bag-autopsy/privacy.html
  - https://dakshhhhh-ops.github.io/bag-autopsy/terms.html
- [x] `python dapp-store/check_media.py` prints `OK` (14 Dec 2026) (icon 512x512 opaque, banner 1200x600, feature graphic 1200x1200, 4 to 8 screenshots, same size, 9:16, at least 1080 px, under 3 MB).
- [x] Re-check the 6 screenshots against the v1.0.8 build (15 Dec 2026): the UI was redesigned, so all 6 were replaced with v1.0.8 emulator captures, and the banner and feature graphic were redrawn in the new design. `check_media.py` prints `OK` (15 Dec 2026).

## 2. The APK

- [ ] Build: `cd app && eas build --platform android --profile dapp-store` (EAS Cloud; Windows can't build locally). Profile gives an APK, not an AAB.
- [x] `app/app.json`: `version` 1.0.9, `android.versionCode` 10 (matches `dapp-store/config.yaml`). Every later upload needs a higher `versionCode` and `version`.
- [ ] `apksigner verify --print-certs bag-autopsy-v1.0.9.apk`. The cert must not be "Android Debug". Write the `Signer #1 certificate SHA-256 digest` here: `TODO_CERT_SHA256`. Every future release must use this same key (EAS keeps it: `eas credentials -p android`; download a backup and keep it outside the repo).
- [ ] Contains `arm64-v8a` (`unzip -l bag-autopsy-v1.0.9.apk | grep arm64-v8a`). Under 2 GB.
- [ ] Android levels (Expo SDK 58 / React Native 0.88 defaults): minSdk 24, targetSdk 36. The dApp Store docs set no targetSdk rule.
- [ ] Install the exact APK on a phone and run the testing steps in `config.yaml` (`testing_instructions`) once.

## 3. Publisher wallet (new keypair, never in the repo)

- [ ] Make a **new** wallet only for publishing Bag Autopsy. Two ways:
  - Portal only: create a new account in Phantom or Solflare (browser extension) and back up its recovery phrase offline.
  - Portal and CLI (for updates later): `solana-keygen new -o %USERPROFILE%\.config\solana\bag-autopsy-publisher.json`, back up the phrase it prints, then import that key into the browser wallet. Keep the file outside `C:\dev\bag-autopsy` (`.gitignore` also blocks `*keypair*.json` and `id.json`).
- [ ] Send 0.05 SOL to it.
- [ ] Losing this wallet means no more releases for the app. Back it up before you mint anything.

## 4. Publisher Portal (this is where SOL is spent)

1. [ ] Sign up at https://publish.solanamobile.com (email, name, password, email code).
2. [ ] Publisher profile: Individual, name "Daksh Wadhwa", website https://dakshhhhh-ops.github.io/bag-autopsy/.
3. [ ] KYC (individual). You can't add a dApp until it is approved, so do this first. Approval time is not stated.
4. [ ] Connect the publisher wallet from step 3.
5. [ ] Add dApp: copy from `config.yaml`: package `com.dakshwadhwa.bagautopsy` (can't be changed later), name, short and long description, website, support and contact email, terms and privacy URLs, icon, banner, feature graphic, screenshots in file order. **Save** mints the App NFT (SOL). "Save and continue later" does not.
6. [ ] Releases > New Version: upload the signed APK, paste `new_in_version` into What's New, paste `testing_instructions` if the form asks. **Submit** and approve every wallet request; skipping one breaks the submission. This mints the Release NFT (about 0.015 SOL).

Later updates, from the CLI instead of the portal:

```
npm install -g @solana-mobile/dapp-store-cli
# API key from https://publish.solanamobile.com/dashboard/settings/api-keys, set in the shell, never in a file in the repo
dapp-store --apk-file path\to\bag-autopsy-v1.0.9.apk --keypair %USERPROFILE%\.config\solana\bag-autopsy-publisher.json --whats-new "..."
```

UNCERTAIN: the docs don't say the CLI `--keypair` must be the publisher wallet, but the release NFT is tied to the app, so use the same key.

## 5. Review

- New app: result by email from `publishersupport@dappstore.solanamobile.com`, usually **3 to 4 business days**. Updates: usually 1 to 2 business days. Reviewed in submission order.
- No reply after 5 business days: post an App Review Inquiry in `#dev-answers` on https://discord.gg/solanamobile.
- Named common rejection reasons: broken links, debug-signed APK.

## Screenshots

`dapp-store/media/screenshot-1..6` are `video/qa/v109/store_src/` (padded copies in `video/qa/v109/store_padded/`) 01-home, 02-demo-top, 03-demo-stuck, 05-demo-toetag, 14-burn-result and 15-receipts (1080 x 2424 emulator captures of the v1.0.9 build with a clean demo-mode status bar, 15 Dec 2026; status bar as captured, not demo mode), centred on the app background colour `#07090C` to 1368 x 2432, exactly 9:16. The guidelines say the first preview must be 9:16 or 16:9 and the rest must match it; the phone's own 1080 x 2424 is about 20:9. UNCERTAIN whether the portal rejects 20:9; the padded copies avoid the question. Optional: a preview video, .mp4 up to 30 MB.

The banner and feature graphic are rendered from `dapp-store/media/src/banner.html` and `feature.html` (fonts from `app/assets/fonts`): from `video/`, `npx --no-install playwright screenshot --channel msedge --viewport-size=1200,600 file:///C:/dev/bag-autopsy/dapp-store/media/src/banner.html ../dapp-store/media/banner-1200x600.png` (use 1200,1200 and `feature-graphic-1200x1200.png` for the other). The command writes the PNG and then may not exit; stop it after "Capturing screenshot".

## Review risks (Publisher Policy)

The policy does not name crypto, swaps or burns. The points that apply:

| Policy point | Where we stand |
|---|---|
| Regulated financial services need the legally required documentation | Non-custodial: the app builds transactions the user signs in their own wallet and holds no funds. Stated in the listing, `terms.html` section 3 and the home screen. No swap fee is taken (no Jupiter platform fee in the app code). |
| No content that misleads about the app's purpose | Verdicts are called suggestions; "not financial or tax advice" is in the listing and `terms.html` section 2; burns are called permanent in the listing, terms and the burn dialog. |
| Privacy policy discloses collection, use and sharing of user data | `privacy.html` covers the wallet address, IP, server logs and retention, on-device receipts, and every third party (wallet, RPC, Jupiter, CoinGecko image hosts, Solscan, faucet). |
| A way to delete an account | No accounts; `privacy.html` "Deleting your data" says so. |
| No false endorsement | `terms.html` section 7: not affiliated with or endorsed by any third party. CoinGecko attribution lines only. |
| Use third-party services within their terms | Jupiter `lite-api.jup.ag` and the CoinGecko API (key on the server). The CoinGecko Analyst key ends 31 Dec 2026; after that cost basis shows unknown. Check the attribution still matches CoinGecko's terms for whatever plan is in use then. |

Fixes before submitting:
- [x] Add the support email to the Contact sections of `site/privacy.html` and `site/terms.html` (15 Dec 2026).
- [x] Don't use "about 0.002 SOL per account" in store text (`docs/STORE_LISTING.md` and `config.yaml` now say "the rent SOL the account holds"). The app reads the real lamports from chain and the devnet capture shows 0.00075 SOL per account.
- [ ] Home screen says "Get your SOL back." It means the rent in closed accounts; the subline and the burn dialog say "rent". Fine as is, but keep store text to "rent back".
