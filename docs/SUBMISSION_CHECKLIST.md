# Submission checklist: Bag Autopsy

Track: Long Tail, Seeker Mobile Apps with CoinGecko Data (Superteam Earn).
Listing: https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data
Rules checked against the listing on 9 Dec 2026 (video rules again on 13 Dec, see `video/RULES.md`). Re-read it on submit day in case it changed.
State on 15 Dec 2026: v1.0.9 is the latest release; the video is rendered but not uploaded.

## Dates (IST)

| What | UTC | IST |
|---|---|---|
| Hackathon start (build window opens) | 1 Dec 2026, 00:00 | 1 Dec 2026, 05:30 |
| CoinGecko Analyst access form closes (https://tally.so/r/4arjxO) | 12 Dec 2026, 23:59 | 13 Dec 2026, 05:29 |
| **Submission deadline** | 15 Dec 2026, 23:59:59 | **16 Dec 2026, 05:29:59** |
| Winners announced | 22 Dec 2026, 12:00 | 22 Dec 2026, 17:30 |
| Free Analyst plan key stops working | 31 Dec 2026 | 31 Dec 2026 |

Plan to submit on 15 Dec IST evening, not at 05:00 on 16 Dec. The listing is marked human-only, so Daksh fills and sends the form himself.

## Submission form fields (all required unless marked)

- [x] Public GitHub repository: https://github.com/Dakshhhhh-ops/bag-autopsy
- [x] Link to installable APK (a GitHub release works): https://github.com/Dakshhhhh-ops/bag-autopsy/releases/download/v1.0.9/bag-autopsy-v1.0.9.apk
- [x] Demo video link, up to 3 minutes, YouTube / Loom / X, viewable by anyone with the link, showing the wallet flow: https://youtu.be/8xgl-fQGkoM
- [x] Project name and one-line pitch (drafted in `SUBMISSION_FORM.md`)
- [x] What role does CoinGecko API play in your project? (drafted)
- [x] How does your app use Solana (Mobile Wallet Adapter or Seeker Connect)? (drafted)
- [ ] Team members' X handles: {TODO Daksh's handle}
- [x] (Optional) Feedback on building with CoinGecko API (drafted)

Answers are in `docs/SUBMISSION_FORM.md` and match the root `README.md` (pitch line, "How CoinGecko API is used", "How Solana Mobile is used"). Reuse them so the form and the README say the same thing.

## Build requirements

- [ ] App was scaffolded with `npx solana-mobile@latest create` from a template at https://templates.solanamobile.com/. Proof in git history: the template scaffold is commit 91fb6ba, right after the initial licence commit.
- [x] Native Android app (Expo, React Native or Kotlin). Not a PWA, not Bubblewrap, not the Solana Mobile webshell, not a WebView wrapper.
- [x] Clearly more than a reskinned template: verdict engine, sell, burn, X-ray, receipts, CSV.
- [x] Wallet connect and sign work through Mobile Wallet Adapter (or Seeker Connect).
- [ ] Connect + sign tested with Fake Wallet (https://github.com/solana-mobile/mobile-wallet-adapter/releases) on a clean emulator, from the release APK, not a dev build.
- [x] CoinGecko data is the core of the product (cost vs now, exit value, verdict).
- [x] App works against devnet or mainnet (either is allowed).
- [x] Every CoinGecko call goes through the FastAPI backend. No API key in the APK.
- [x] No key ever committed. Check all history: `git log -p | grep -i -E "x-cg-|CG-[A-Za-z0-9]{10,}|api_key"` returns nothing real.
- [ ] Unzip the release APK and grep it for the key prefix. Must find nothing.
- [ ] Backend URL baked into the APK is live (answered `/version` on 14 Dec 2026) and will stay live until at least 22 Dec (judging). https://bag-autopsy-api.onrender.com (Render free plan, kept awake by keepalive + external pinger)
- [ ] Backend survives being hit by several judges at once (rate limits, caching, cold starts).
- [x] Backend keeps working after 31 Dec only if a paid/demo key is swapped in. Noted in the README ("The free Analyst key ends 31 Dec 2026").

## README must contain

- [x] Setup steps
- [x] `.env.example` in the repo, no real keys
- [x] "How CoinGecko API is used" section (short)
- [x] "How Solana Mobile is used" section
- [x] 2 to 4 screenshots or GIFs
- [x] APK link (GitHub release v1.0.9)
- [x] Statement that everything was built from 1 Dec 2026 (this is a new project, so say so plainly)
- [ ] Every claim in the README is backed by code that runs. No "uses X" without a working flow.

## Demo video

- [ ] 3:00 or shorter
- [x] Shows the wallet flow (connect + sign) on a Seeker, an Android device, or an emulator with Fake Wallet
- [ ] Link works in a logged-out browser window
- [ ] Only real data. Numbers on screen come from a real wallet, real chain, real CoinGecko responses
- [ ] No wallet or address shown that Daksh is not allowed to show

## CoinGecko attribution (https://brand.coingecko.com/resources/attribution-guide)

- [ ] On every screen that shows CoinGecko data (portfolio, token detail, X-ray, verdict cards, receipts that show prices)
- [ ] Onchain data (pools, liquidity, onchain token prices): GeckoTerminal logo + text "On-chain data powered by" (or "On-chain data provided by"), logo links to https://www.coingecko.com/en/api (or https://www.geckoterminal.com)
- [ ] Aggregated price data (if any `simple/price` or coin endpoints are used): CoinGecko logo + "Data powered by" or "Price data provided by", logo links to https://www.coingecko.com or https://www.coingecko.com/en/api
- [ ] Logos downloaded from the Brand Kit (https://brand.coingecko.com/resources/brand-kit), not copied from the guide's sample images, not altered
- [ ] Placed close to the data (above or below), visible, not obscured
- [ ] Optional UTM: `?utm_source=bagautopsy&utm_medium=referral`
- [ ] One attribution per screen section, not repeated on every row
- [ ] CSV export: add a header line or column note "On-chain data powered by GeckoTerminal / CoinGecko API"
- [x] No partnership or endorsement wording anywhere ("partner", "in collaboration with", "official data partner", "endorsed by", "recommended by")

## Eligibility

- [ ] One project, one track. Bag Autopsy goes in Seeker Mobile Apps only, not Consumer Apps.
- [ ] Daksh is not in a country on CoinGecko's excluded list (https://support.coingecko.com/hc/en-us/articles/51759637961881-Excluded-Countries-List). India: check the list once.
- [ ] Superteam Earn profile complete, ready for Solana Mobile KYC if placed.

## Not considered for prizes (self-check)

- [ ] Not a web app / PWA / wrapped web app
- [ ] Wallet flow works when a judge installs the APK cold
- [ ] No integration claimed that is not in the code
- [ ] Not a template with a new skin
- [ ] Working build exists (not slides, mock-ups, concept video)
- [ ] No leaked key, no fabricated results, not entered in another track

## Bonus points (optional)

- [ ] Seeker-specific features: SKR, Seeker Genesis Token check, Seeker Connect
- [ ] Ready to submit to the dApp Store (see `DAPP_STORE.md`)

## Build in public

- [ ] Progress posts on X tagging @solanamobile @coingecko_api @superteam (see `X_POSTS.md`)

## RELEASE GO/NO-GO

Run this on the release APK before publishing the GitHub release. Any failed step is a NO-GO: fix, rebuild, start again from step 1.

Setup: wiped Pixel API 34 or 35 x86_64 emulator, screen PIN set, ONLY Fake Wallet installed, then `adb install bag-autopsy-v1.0.9.apk`.

1. Opens to Home, no dev-launcher, Network = Devnet.
2. Connect → Fake Wallet → Authorize → Autopsy.
3. Devnet airdrop works (or the fallback copies the address and opens faucet.solana.com).
4. Mint 10 test bags → all confirm → 10 rows, last one empty.
5. Select all → Burn & close → confirm sheet shows the rent → approve → rows vanish, rent back in SOL.
6. Receipts list the airdrop, mint and burn with links; CSV share works.
7. Sell is disabled with "Selling is mainnet only".
8. Force-stop, reopen: no crash, still connected, receipts persist. Disconnect and reconnect works.
9. Clear app storage, repeat steps 2 to 5.
10. Mainnet X-ray of a public wallet loads, with the CoinGecko/GeckoTerminal attribution.

APK checks (all must pass):

11. `apksigner verify --print-certs bag-autopsy-v1.0.9.apk`: signer is the release cert, not "Android Debug". Copy the SHA-256 into `DAPP_STORE.md`.
12. `aapt dump badging bag-autopsy-v1.0.9.apk`: `versionCode='10'`, no `application-debuggable`, native-code lists `arm64-v8a` and `x86_64`.
13. `unzip -o bag-autopsy-v1.0.9.apk -d apk-out && grep -r -E "CG-[A-Za-z0-9]{10,}|x-cg-|api_key" apk-out`: no output.
14. `grep -c "bag-autopsy-api.onrender.com" apk-out/assets/index.android.bundle`: 1 or more.

GO only when 1 to 14 all pass.

## Owner release steps (v1.0.0, historical)

Done. v1.0.0 was released on 11 Dec 2026 and the same steps were repeated up to v1.0.9 (15 Dec 2026, SHA-256 and source commit in `docs/RELEASE_NOTES_v1.0.9.md`). Kept as the recipe for any later release; replace the version in the file names.

- [x] a. `git add -A && git commit && git push` (as Dakshhhhh-ops). Wait until https://bag-autopsy-api.onrender.com/version shows the new sha.
- [x] b. Render → bag-autopsy-api → Environment → `DEMO_WALLET=<wallet>` → save (redeploys). Check `GET /demo` shows `"snapshot": true`, or `"snapshot": false` with a recent `generated_at`.
- [x] c. APK: EAS build 6 (b310947c…, already downloaded to `C:\dev\ba-apk\bag-autopsy-build6.apk`) is the current candidate. If the app changed after it (the demo banner did), build a fresh one after these commits: `cd app && eas build -p android --profile preview`. Rename the chosen APK to `bag-autopsy-v1.0.0.apk`.
- [x] d. APK checks: `apksigner verify --print-certs bag-autopsy-v1.0.0.apk` (signer is not "Android Debug"); unzip it and `grep -r -E "CG-[A-Za-z0-9]{10,}|x-cg-|api_key"` → nothing; `grep -c "bag-autopsy-api.onrender.com" assets/index.android.bundle` → 1 or more.
- [x] e. Go/no-go on a wiped emulator with only Fake Wallet: open → demo autopsy shows "Real mainnet wallet · captured …" → Connect → airdrop → Mint 10 → Burn & close → result card "+X SOL back" → Receipts → force-stop and reopen.
- [x] f. `certutil -hashfile bag-autopsy-v1.0.0.apk SHA256` → paste into `docs/RELEASE_NOTES_v1.0.0.md` (`{TODO sha256}`), with the source commit (`{TODO sha}`) and the demo capture date.
- [x] g. `gh release create v1.0.0 bag-autopsy-v1.0.0.apk --title "Bag Autopsy v1.0.0" --notes-file docs/RELEASE_NOTES_v1.0.0.md`
- [x] h. Replace `<!-- TODO APK_URL -->` in README with https://github.com/Dakshhhhh-ops/bag-autopsy/releases/download/v1.0.9/bag-autopsy-v1.0.9.apk; retake `docs/img/02-demo-report.png` from the real snapshot; commit + push.
- [ ] i. Video: rendered (`video/bag-autopsy-demo.mp4`), not uploaded yet. Upload with `video/publish/YOUTUBE.md`, then put the link in every place listed in `video/publish/FORM_SNIPPET.md`, then submit the form from `docs/SUBMISSION_FORM.md`.

## Final 30 minutes

- [ ] Fresh emulator, uninstall old builds, install APK from the release link, run the "Try it in 60 seconds" and "Test the burn flow on devnet" steps in the root `README.md` end to end
- [ ] Open repo, APK link and video link in a private window
- [ ] Submit the form, screenshot the confirmation
