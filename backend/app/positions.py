import logging
from datetime import datetime, timezone

import httpx

from . import coingecko, solana
from .verdict import decide, is_major

log = logging.getLogger("bag-autopsy")

MAX_POSITIONS = 25
# shortcut: spam-heavy wallets hold 1000+ mints; only this many get priced (majors first) to stay
# inside CoinGecko rate limits. Raise it on a paid plan.
MAX_PRICED_MINTS = 150
ATTRIBUTION = {"text": "Data provided by CoinGecko API", "url": "https://www.coingecko.com/en/api"}


def _f(v) -> float | None:
    try:
        return None if v is None else float(v)
    except (TypeError, ValueError):
        return None


def _sources(mint: str, account: str, network: str) -> list[dict]:
    if network == "devnet":
        return [{"label": "Solscan (devnet)", "url": f"https://solscan.io/account/{account}?cluster=devnet"}]
    return [
        {"label": "GeckoTerminal", "url": f"https://www.geckoterminal.com/solana/tokens/{mint}"},
        {"label": "Solscan", "url": f"https://solscan.io/token/{mint}"},
    ]


async def build(client: httpx.AsyncClient, wallet: str, network: str) -> dict:
    accounts = await solana.token_accounts(client, wallet, network)

    found, checked, pnl = {}, set(), {}
    if network == "mainnet":
        held = [a for a in accounts if a["raw_amount"] != "0" and not a["frozen"]]
        mints = list(dict.fromkeys(a["mint"] for a in sorted(held, key=lambda a: not is_major(a["mint"]))))
        if len(mints) > MAX_PRICED_MINTS:
            log.info("pricing first %d of %d mints for %s", MAX_PRICED_MINTS, len(mints), wallet)
        found, checked = await coingecko.markets(client, mints[:MAX_PRICED_MINTS])
        pnl = await coingecko.wallet_pnl(client, wallet)

    rows = []
    for a in accounts:
        mint, amount = a["mint"], a["amount"]
        attrs = found.get(mint, {})
        price = _f(attrs.get("price_usd"))
        reserve = _f(attrs.get("total_reserve_in_usd"))
        uncapped = price * amount if price is not None else None
        # You cannot sell more than the pool holds, so value is capped by the reserve.
        value = min(uncapped, reserve) if uncapped is not None and reserve is not None else uncapped

        basis, basis_source, upnl = None, "unknown", None
        stat = pnl.get(mint)
        avg_buy = _f(stat.get("average_buy_price_usd")) if stat else None
        if avg_buy is not None and stat.get("total_buy_count", 0) > 0:
            basis, basis_source = avg_buy * amount, "coingecko_wallet_pnl"
            if value is not None:
                upnl = value - basis
        # TODO: airdrop_value_at_receipt needs the wallet transfers endpoint plus a historical price
        # at the receipt time; not built yet, so airdrops stay basis "unknown".

        row = {
            "mint": mint, "token_program": a["token_program"], "token_account": a["token_account"],
            "symbol": attrs.get("symbol"), "name": attrs.get("name"),
            "image": attrs.get("image_url") if attrs.get("image_url") not in (None, "missing.png") else None,
            "amount": amount, "decimals": a["decimals"], "raw_amount": a["raw_amount"],
            "price_usd": price, "reserve_usd": reserve, "value_usd": value, "value_uncapped_usd": uncapped,
            "cost_basis_usd": basis, "basis_source": basis_source, "unrealized_pnl_usd": upnl,
            "gt_score": None, "frozen": a["frozen"], "sources": _sources(mint, a["token_account"], network),
        }
        if network == "devnet" and a["raw_amount"] != "0" and not a["frozen"]:
            # Devnet tokens have no market; mark them burnable so the burn flow can be tested.
            row["verdict"], row["reasons"] = "BURN", ["Devnet test token, no market data"]
        else:
            row["verdict"], row["reasons"] = decide(
                mint=mint, raw_amount=a["raw_amount"], frozen=a["frozen"], market_checked=mint in checked,
                indexed=bool(attrs), reserve_usd=reserve, unrealized_pnl_usd=upnl)
        rows.append((row, a["lamports"], bool(attrs)))

    rows.sort(key=lambda r: r[0]["value_usd"] if r[0]["value_usd"] is not None else -1, reverse=True)
    if len(rows) > MAX_POSITIONS:
        dropped = rows[MAX_POSITIONS:]
        log.info("dropped %d positions beyond top %d for %s: %s", len(dropped), MAX_POSITIONS, wallet,
                 [r[0]["mint"] for r in dropped])
        rows = rows[:MAX_POSITIONS]

    if network == "mainnet":
        scores = await coingecko.gt_scores(client, [r[0]["mint"] for r in rows if r[2]])
        for r in rows:
            r[0]["gt_score"] = scores.get(r[0]["mint"])

    positions = [r[0] for r in rows]
    bases = [p["cost_basis_usd"] for p in positions if p["cost_basis_usd"] is not None]
    pnls = [p["unrealized_pnl_usd"] for p in positions if p["unrealized_pnl_usd"] is not None]
    return {
        "wallet": wallet,
        "network": network,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "positions": len(positions),
            "indexed": sum(r[2] for r in rows),
            "priced": sum(p["price_usd"] is not None for p in positions),
            "value_now_usd": sum(p["value_usd"] or 0.0 for p in positions),
            "cost_basis_usd": sum(bases) if bases else None,
            "unrealized_pnl_usd": sum(pnls) if pnls else None,
            "dead_count": sum(p["verdict"] == "BURN" for p in positions),
            "sell_count": sum(p["verdict"] == "SELL" for p in positions),
            # Burning then closing returns the account's actual rent deposit (~0.00203928 SOL).
            "rent_reclaimable_sol": sum(r[1] for r in rows if r[0]["verdict"] == "BURN") / 1e9,
        },
        "positions": positions,
        "attribution": ATTRIBUTION,
    }
