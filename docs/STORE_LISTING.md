# Solana dApp Store listing: Bag Autopsy v1.0.9

Final copy for the Publisher Portal, for the v1.0.9 APK (`version` 1.0.9, `versionCode` 10). The same text is in `dapp-store/config.yaml`; if they ever differ, `config.yaml` wins. Not submitted yet. Limits checked on 9 Dec 2026 against:
- Listing Page Guidelines: https://docs.solanamobile.com/dapp-store/listing-page-guidelines
- Submit a New App: https://docs.solanamobile.com/dapp-store/submit-new-app
- Publisher Policy: https://legal.solanamobile.com/publisher-policy-web

| Field | Stated limit | Ours |
|---|---|---|
| App name | max 25 characters | 11 |
| Short description | max 50 characters | 46 |
| Long description | no limit stated ("concise overview") | about 1,370 |
| What's New | no limit stated | about 480 |
| Category | not in the docs; the portal or review places the app "under an appropriate category" | see below |
| Keywords | not in the docs | see below, use only if the portal asks |

## App name

Bag Autopsy

## Short description

What your bags cost, and what you can get back

## Long description

Bag Autopsy is the post-mortem for your Solana bags. It reads every token in your wallet and shows what you paid for it, what each airdrop was worth the day it landed, and what the token's pool will actually pay you if you sell now. Many losses are stuck in pools too thin to sell into: on one real wallet, two tokens worth $85,191 on paper would sell for about $1,507. Bag Autopsy shows which ones, so you sell what can be sold and burn and close the dead ones to get their rent back.

Prices and pool liquidity come from the CoinGecko API. Value now is what selling the whole bag into the token's pool would return, not the paper price.

Each token gets a verdict:
- SELL: there is a real market and you are at a loss. Sell it to USDC or SKR through Jupiter.
- BURN: the token is dead or the account is empty. Burn it and close the account to get back the rent SOL the account holds.
- KEEP: nothing to do.
- REVIEW: data is missing or the pool is too thin, so the app never suggests burning it. Bags at a loss in a thin or untraded pool are listed as Stuck. You decide.

You approve every transaction in your own wallet over Mobile Wallet Adapter, with Seed Vault on Seeker. The app never holds your funds or sees your keys. Each action gets a receipt with a Solscan link, stored on your phone, and receipts export to CSV. You can also look at any address read-only.

Burns are permanent. Verdicts are suggestions, not financial or tax advice.

Data provided by CoinGecko API. On-chain data powered by GeckoTerminal.

## Category

Pick the closest finance or DeFi tools category the portal offers. Bag Autopsy is a portfolio and wallet cleanup tool. It does not custody funds and only builds transactions the user signs.

## Keywords

solana, wallet cleanup, token burn, rent, portfolio, memecoins, jupiter, coingecko

## What's New (v1.0.9)

First dApp Store release.
- Reads SPL and Token-2022 accounts for a connected wallet or any address (read-only).
- Prices tokens with CoinGecko onchain data and shows cost vs value now, capped by pool liquidity.
- SELL, BURN, KEEP and REVIEW verdicts.
- Burn and close dead token accounts to get the rent back.
- Sell losers to USDC or SKR through Jupiter (mainnet only).
- Receipts with Solscan links, stored on the device, with CSV export.
- Devnet test kit: airdrop and "Mint me 10 test bags".

## Links

| Field | Value |
|---|---|
| App website | https://dakshhhhh-ops.github.io/bag-autopsy/ |
| Privacy policy | https://dakshhhhh-ops.github.io/bag-autopsy/privacy.html |
| Terms of use | https://dakshhhhh-ops.github.io/bag-autopsy/terms.html |
| Package name | com.dakshwadhwa.bagautopsy (from `app/app.json`, must match the APK) |
| Support email | see TODO below |
| Contact email | see TODO below |

TODO: support email (the portal requires one).
TODO: contact email (the portal requires one).

Open all three links in a private browser window before submitting. Broken links are a named rejection reason.

## Wording rules followed

- No partnership or endorsement wording for CoinGecko, GeckoTerminal, Jupiter or Solana Mobile (CoinGecko attribution guide and Publisher Policy "Deliberately Misleading Content").
- Verdicts described as suggestions; "not financial or tax advice" in the listing, site and terms.
- Says plainly the app is non-custodial and the user signs every transaction (Publisher Policy, financial services).
