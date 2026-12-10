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
| Screenshots / preview videos | 4 to 8 items. JPG, PNG, GIF or WebP up to 3 MB each. First item sets the orientation (portrait 9:16 or landscape 16:9); all others must have the same dimensions. At least 1080 px wide and tall recommended | [ ] | {TODO folder} |
| Preview video (optional) | .mp4, up to 30 MB, 1920 x 1080 strongly recommended | [ ] | |
| App name | max 25 characters. "Bag Autopsy" = 11 | [x] | |
| Short description | max 50 characters. Draft: "Sell or burn dead bags. Get your rent back." (43) | [ ] | |
| Long description | concise overview of features | [ ] | draft below |
| Publisher website | public, about the app, the company, or Daksh as developer | [ ] | {TODO URL} |
| Terms of service | its own public HTTPS page | [ ] | {TODO URL} |
| Privacy policy | its own public HTTPS page; must disclose collection, use and sharing of user data (Publisher Policy) | [ ] | {TODO URL} |
| Support email + contact email | | [ ] | {TODO} |
| Package name | must exactly match the APK application ID, case-sensitive, unique, can't be changed later | [ ] | {TODO from app.json `android.package`} |

Simplest hosting for website, ToS and privacy: GitHub Pages on the repo (three static pages). Broken or unreachable links are the two named common rejection reasons.

### Privacy policy must cover (draft points)

- Wallet public address and token list are sent to our backend to fetch CoinGecko data. {TODO confirm what the backend logs and for how long}
- No private keys or seed phrases are ever seen. Signing happens in the wallet over MWA.
- Receipts and CSV are stored on the device. {TODO confirm}
- Third parties called: CoinGecko API (via our backend), Jupiter (swap quotes and transactions), Solana RPC provider {TODO name}, Solscan (links only).
- Notifications: what triggers them, where that runs. {TODO}

### ToS must cover

- Not financial or tax advice. Verdicts are suggestions.
- Burns are permanent. The user approves every transaction in their wallet.
- Swaps are executed by Jupiter routes; prices can move between quote and execution.
- Data comes from CoinGecko onchain data and may be missing or stale; such tokens are marked REVIEW.

### Long description (draft)

> Bag Autopsy reads the SPL tokens in your Solana wallet and shows what each one cost you and what it is worth now. Value is capped by pool liquidity, using CoinGecko onchain data, so you see what you could actually sell for.
>
> Each token gets a verdict. SELL: there is a real market and you are at a loss; swap it through Jupiter. BURN: the token is dead; burn it and close the account to get the rent back. KEEP. REVIEW: data is missing, so nothing happens automatically.
>
> You approve everything once, in your own wallet, over Mobile Wallet Adapter. Every action gets a receipt with a Solscan link, and you can export them as CSV. You can also X-ray any address read-only.
>
> Not tax advice. On-chain data powered by GeckoTerminal / CoinGecko API.

## APK requirements

- [ ] Release build signed with a release key. Debug builds are rejected.
- [ ] Supports `arm64-v8a`.
- [ ] At most 2 GB.
- [ ] Is an APK, not an AAB. Expo/EAS builds AAB by default, so add a profile:

```json
{
  "build": {
    "dapp-store": {
      "android": { "buildType": "apk" }
    }
  }
}
```

- [ ] Build: `eas build --platform android --profile dapp-store` (EAS Cloud; local EAS builds need macOS or Linux, so not on this Windows machine).
- [ ] Verify: `apksigner verify --print-certs app-release.apk`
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
