import asyncio
import logging
import os
from datetime import datetime, timezone

import httpx

from . import coingecko, solana
from .verdict import decide, is_major

log = logging.getLogger("bag-autopsy")

MAX_POSITIONS = 25
MAX_DEAD_EXTRA = 32  # dead accounts shown past the cut: the app burns at most 32 at a time
# shortcut: spam-heavy wallets hold 1000+ mints; only this many get priced (majors first) to stay
# inside CoinGecko rate limits. Raise MAX_PRICED_MINTS on a paid plan.
MAX_PRICED_MINTS = int(os.getenv("MAX_PRICED_MINTS", "150"))
# Each airdrop lookup costs 1-6 transfer calls plus 1-2 OHLCV calls per receipt; only the top ones get it.
MAX_AIRDROP_LOOKUPS = 10
AIRDROP_TIMEOUT = 10.0  # seconds for all airdrop basis lookups together
MIN_AIRDROP_VALUE_USD = 0.01  # dust is not worth up to 6 transfer-history calls
ATTRIBUTION = {"text": "Data provided by CoinGecko API", "url": "https://www.coingecko.com/en/api"}


def _f(v) -> float | None:
    try:
        return None if v is None else float(v)
    except (TypeError, ValueError):
        return None


def _sources(mint: str, account: str | None, network: str) -> list[dict]:
    if network == "devnet":
        return [{"label": "Solscan (devnet)", "url": f"https://solscan.io/account/{account}?cluster=devnet"}]
    return [
        {"label": "GeckoTerminal", "url": f"https://www.geckoterminal.com/solana/tokens/{mint}"},
        {"label": "Solscan", "url": f"https://solscan.io/token/{mint}"},
    ]


async def build(client: httpx.AsyncClient, wallet: str, network: str) -> dict:
    accounts, warnings = await solana.token_accounts(client, wallet, network)
    partial = bool(warnings)  # any RPC warning means accounts are missing

    found, checked, pnl, pnl_complete, unpriced = {}, set(), {}, False, set()
    if network == "mainnet":
        held = [a for a in accounts if a["raw_amount"] != "0" and not a["frozen"]]
        # PnL first: tokens the wallet actually bought are priced before the rest, so the pricing cap never
        # hides the bags that have a cost.
        pnl, pnl_complete = await coingecko.wallet_pnl(client, wallet)
        order = sorted(held, key=lambda a: (not is_major(a["mint"]), a["mint"] not in pnl))
        mints = list(dict.fromkeys(a["mint"] for a in order))
        unpriced = set(mints[MAX_PRICED_MINTS:])
        if unpriced:
            log.info("pricing capped", extra={"wallet": wallet, "mints": len(mints), "priced": MAX_PRICED_MINTS})
            warnings.append(f"Wallet holds {len(mints)} tokens; only the first {MAX_PRICED_MINTS} were priced")
        found, checked = await coingecko.markets(client, mints[:MAX_PRICED_MINTS])
        plan = coingecko.plan()  # read after the calls: a rejected pro key switches it to demo
        if plan is None:
            warnings.append("CoinGecko key not set: prices unavailable")
        else:
            missing = len(set(mints[:MAX_PRICED_MINTS]) - checked)
            if missing:
                partial = True
                warnings.append(f"Market data unavailable for {missing} tokens; they are marked REVIEW")
            if plan == "demo":
                warnings.append("CoinGecko demo key in use: cost basis unavailable")
            elif not pnl_complete:
                partial = True
                warnings.append("Cost basis data incomplete right now")

    def judge(row: dict, a: dict):
        if network == "devnet" and a["raw_amount"] != "0" and not a["frozen"]:
            # Devnet tokens have no market; mark them burnable so the burn flow can be tested.
            return "BURN", ["Devnet test token, no market data"]
        if row["mint"] in unpriced and not is_major(row["mint"]):
            return "REVIEW", [f"Not priced: this wallet holds over {MAX_PRICED_MINTS} tokens and only "
                              f"the first {MAX_PRICED_MINTS} were checked"]
        return decide(
            mint=row["mint"], raw_amount=a["raw_amount"], frozen=a["frozen"], market_checked=row["mint"] in checked,
            indexed=row["mint"] in found, reserve_usd=row["reserve_usd"], unrealized_pnl_usd=row["unrealized_pnl_usd"],
            value_uncapped_usd=row["value_uncapped_usd"])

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
        if avg_buy is not None and (_f(stat.get("total_buy_count")) or 0) > 0:
            basis, basis_source = avg_buy * amount, "coingecko_wallet_pnl"
            if value is not None:
                upnl = value - basis

        row = {
            "mint": mint, "token_program": a["token_program"], "token_account": a["token_account"],
            "symbol": attrs.get("symbol"), "name": attrs.get("name"),
            "image": attrs.get("image_url") if attrs.get("image_url") not in (None, "missing.png") else None,
            "amount": amount, "decimals": a["decimals"], "raw_amount": a["raw_amount"],
            "price_usd": price, "reserve_usd": reserve, "value_usd": value, "value_uncapped_usd": uncapped,
            "cost_basis_usd": basis, "basis_source": basis_source, "basis_received_at": None,
            "unrealized_pnl_usd": upnl, "gt_score": None, "frozen": a["frozen"],
            "is_native": a["is_native"], "close_blocked_reason": a["close_blocked_reason"],
            "rent_lamports": a["lamports"],  # the real deposit, so the burn confirm states actual rent back
            "sources": _sources(mint, a["token_account"], network),
        }
        row["verdict"], row["reasons"] = judge(row, a)
        if row["verdict"] == "BURN" and a["close_blocked_reason"]:
            row["reasons"].append(f"Account cannot be closed yet: {a['close_blocked_reason']}")
        rows.append((row, a, bool(attrs)))

    # Bags with a known cost first (they are the autopsy), then by value. Dead accounts past the cut are
    # still shown, up to one burn batch, so the cleanup is never hidden behind the valuable tokens.
    rows.sort(key=lambda r: (r[0]["unrealized_pnl_usd"] is None,
                             -(r[0]["value_usd"] if r[0]["value_usd"] is not None else -1)))
    tail = rows[MAX_POSITIONS:]
    dead_tail = [r for r in tail if r[0]["verdict"] == "BURN"][:MAX_DEAD_EXTRA]
    visible = rows[:MAX_POSITIONS] + dead_tail
    shown = {id(r) for r in dead_tail}
    hidden = [r for r in tail if id(r) not in shown]
    if hidden:
        log.info("positions capped", extra={"wallet": wallet, "hidden": len(hidden), "kept": len(visible)})

    if network == "mainnet":
        # Airdrop basis: only when PnL is complete and shows no buy, so "received, not bought" is a fact.
        candidates = [
            (row, a) for row, a, indexed in visible
            if indexed and pnl_complete and row["basis_source"] == "unknown"
            and row["value_usd"] is not None and row["value_usd"] >= MIN_AIRDROP_VALUE_USD
            and a["raw_amount"] != "0" and not a["frozen"] and not is_major(row["mint"]) and row["verdict"] != "BURN"
            and not _f((pnl.get(row["mint"]) or {}).get("total_buy_count"))
        ][:MAX_AIRDROP_LOOKUPS]
        sem = asyncio.Semaphore(3)

        async def airdrop(row: dict, a: dict):
            async with sem:
                got = await coingecko.airdrop_basis(client, wallet, row["mint"], int(a["raw_amount"]), a["decimals"],
                                                    found[row["mint"]].get("top_pool_address"))
            if got:
                row["cost_basis_usd"], row["basis_received_at"] = got
                row["basis_source"] = "airdrop_value_at_receipt"
                row["unrealized_pnl_usd"] = row["value_usd"] - row["cost_basis_usd"]
                row["verdict"], row["reasons"] = judge(row, a)

        # return_exceptions: one failed lookup leaves that basis unknown; the timeout keeps a slow upstream
        # from holding the whole report.
        try:
            await asyncio.wait_for(
                asyncio.gather(*(airdrop(row, a) for row, a in candidates), return_exceptions=True), AIRDROP_TIMEOUT)
        except asyncio.TimeoutError:
            partial = True
            warnings.append("Some airdrop values timed out; their cost shows as unknown")

    positions = [r[0] for r in visible]
    # Cost only where the value is known too, so "cost" and "worth now" compare like for like with the PnL.
    bases = [p["cost_basis_usd"] for p in positions if p["unrealized_pnl_usd"] is not None]
    pnls = [p["unrealized_pnl_usd"] for p in positions if p["unrealized_pnl_usd"] is not None]
    return {
        "wallet": wallet,
        "network": network,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "coingecko_plan": coingecko.plan(),
        "warnings": warnings,
        "summary": {
            "positions": len(positions),
            "hidden_positions": len(hidden),
            "unpriced_mints": len(unpriced),
            "indexed": sum(r[2] for r in visible),
            "priced": sum(p["price_usd"] is not None for p in positions),
            "value_now_usd": sum(p["value_usd"] or 0.0 for p in positions),
            "cost_basis_usd": sum(bases) if bases else None,
            "unrealized_pnl_usd": sum(pnls) if pnls else None,
            # Only rows on screen count: a hidden account cannot be picked for burning, so its rent is not on offer.
            "dead_count": sum(p["verdict"] == "BURN" for p in positions),
            "sell_count": sum(p["verdict"] == "SELL" for p in positions),
            # Burning then closing returns the account's actual rent deposit (~0.00203928 SOL);
            # accounts whose close is blocked return nothing yet.
            "rent_reclaimable_sol": sum(r[1]["lamports"] for r in visible
                                        if r[0]["verdict"] == "BURN" and not r[1]["close_blocked_reason"]) / 1e9,
        },
        "positions": positions,
        "attribution": ATTRIBUTION,
        "_partial": partial,  # popped by main: partial reports are not cached
    }
