import asyncio
from collections import Counter
import logging
import os
import time
from datetime import datetime, timezone

import httpx

from . import coingecko, jupiter, net, solana
from .verdict import days_since, decide, exit_math, health, is_major, parse_ts

log = logging.getLogger("bag-autopsy")

MAX_POSITIONS = 25
MAX_DEAD_EXTRA = 32  # dead accounts shown past the cut: the app burns at most 32 at a time
# shortcut: spam-heavy wallets hold 1000+ mints; only this many get priced (majors first) to stay
# inside CoinGecko rate limits. Raise MAX_PRICED_MINTS on a paid plan.
MAX_PRICED_MINTS = int(os.getenv("MAX_PRICED_MINTS", "150"))
# Each airdrop lookup costs 1-6 transfer calls plus 1-2 OHLCV calls per receipt; only the top ones get it.
MAX_AIRDROP_LOOKUPS = int(os.getenv("MAX_AIRDROP_LOOKUPS", "25"))
# Seconds the report waits for airdrop lookups. Unfinished ones keep running and fill the 24 h cache for the next tap.
AIRDROP_TIMEOUT = float(os.getenv("AIRDROP_TIMEOUT_S", "8"))
MIN_AIRDROP_VALUE_USD = 0.01  # dust is not worth up to 6 transfer-history calls
UNSETTLED_NOTES = ("timed_out", "lookup_failed", "not_tried", "too_many_receipts")  # no $0 fallback on these
MAX_INFO_LOOKUPS = 25  # token info (gt_score, honeypot, mint authority) for the top rows only
INFO_TIMEOUT = 10.0    # seconds for all token info calls together
MIN_INFO_VALUE_USD = 1.0
# Jupiter quotes per report, top rows by spot value. 3, not more: at ~1.05 s spacing only 3-4 fit QUOTE_TIMEOUT.
MAX_QUOTES = int(os.getenv("MAX_QUOTES", "3"))
QUOTE_TIMEOUT = float(os.getenv("QUOTE_TIMEOUT_S", "4"))  # unfinished quotes keep the pool estimate
MIN_QUOTE_VALUE_USD = 10.0
# Airdrop lookups in flight, by (wallet, mint, raw_amount). A lookup outlives its report's deadline and fills the
# 24 h cache; a follow-up report awaits the same task instead of starting a duplicate that would time out again.
# Also the strong ref: asyncio only keeps weak refs to tasks.
_background: dict[tuple, asyncio.Task] = {}


def _lookup_done(key: tuple, t: asyncio.Task):
    if _background.get(key) is t:
        del _background[key]
    # Retrieving the exception here means nothing reaches the loop's "never retrieved" handler.
    if not t.cancelled() and (e := t.exception()) is not None:
        log.warning("background airdrop lookup failed", extra={"mint": key[1], "error": net.redact(repr(e))})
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


def _bought_left(stat: dict, amount: float, decimals: int) -> float | None:
    """Tokens bought and not sold, per CoinGecko PnL; None when either field is missing."""
    bought, sold = _f(stat.get("total_buy_token_amount")), _f(stat.get("total_sell_token_amount") or 0)
    if bought is None or sold is None:
        return None
    left = bought - sold
    # shortcut: the docs don't say UI or raw units and no live response was checked; a count far above the
    # holding is read as raw. Replace with the confirmed unit once one live W response is checked.
    # At 2 decimals or fewer raw and UI counts are too close to tell apart, so no raw guess there.
    if decimals > 2 and left > amount * 10 ** (decimals - 2):
        left /= 10 ** decimals
    return max(left, 0.0)


def _pnl(row: dict, share: float):
    """Exit cost and unrealized PnL from the row's current value and basis. share: the bought part of the bag."""
    v, u = row["value_usd"], row["value_uncapped_usd"]
    # Same share as the cost basis: the PnL only covers the bought part, so the exit cost must too.
    row["exit_cost_usd"] = (u - v) * share if row["exit_source"] and u is not None and v is not None else None
    priced = row["basis_source"] in ("coingecko_wallet_pnl", "airdrop_value_at_receipt")
    row["unrealized_pnl_usd"] = v * share - row["cost_basis_usd"] if priced and v is not None else None


def _order(row: dict):
    return row["unrealized_pnl_usd"] is None, -(row["value_usd"] if row["value_usd"] is not None else -1)


async def build(client: httpx.AsyncClient, wallet: str, network: str) -> dict:
    t0 = time.perf_counter()
    found, checked, pnl, pnl_complete, unpriced, mints = {}, set(), {}, False, set(), []
    pending: set = set()  # airdrop lookups still running when the report is returned
    if network == "mainnet":
        # Independent, so together. wallet_pnl never raises; a token_accounts failure still propagates.
        (accounts, warnings), (pnl, pnl_complete) = await asyncio.gather(
            solana.token_accounts(client, wallet, network), coingecko.wallet_pnl(client, wallet))
    else:
        accounts, warnings = await solana.token_accounts(client, wallet, network)
    partial = bool(warnings)  # any RPC warning means accounts are missing
    t1 = time.perf_counter()

    if network == "mainnet":
        held = [a for a in accounts if a["raw_amount"] != "0" and not a["frozen"]]
        # PnL first: tokens the wallet actually bought are priced before the rest, so the pricing cap never
        # hides the bags that have a cost.
        order = sorted(held, key=lambda a: (not is_major(a["mint"]), a["mint"] not in pnl))
        mints = list(dict.fromkeys(a["mint"] for a in order))
        unpriced = set(mints[MAX_PRICED_MINTS:])
        if unpriced:
            log.info("pricing capped", extra={"wallet": wallet, "mints": len(mints), "priced": MAX_PRICED_MINTS})
            warnings.append(f"Wallet holds {len(mints)} different tokens with a balance; only the first "
                            f"{MAX_PRICED_MINTS} were priced.")
        found, checked = await coingecko.markets(client, mints[:MAX_PRICED_MINTS])
        plan = coingecko.plan()  # read after the calls: a rejected pro key switches it to demo
        if plan is None:
            warnings.append("CoinGecko key not set: prices unavailable.")
        else:
            missing = len(set(mints[:MAX_PRICED_MINTS]) - checked)
            if missing:
                partial = True
                warnings.append(f"Market data unavailable for {missing} tokens; they are marked REVIEW.")
            if plan == "demo":
                warnings.append("CoinGecko demo key in use: cost basis unavailable.")
            elif not pnl_complete:
                partial = True
                warnings.append("Cost basis data incomplete right now.")
    t2 = time.perf_counter()

    infos: dict[str, dict] = {}  # token info by mint, for the rows that got one

    def decide_row(row: dict, a: dict):
        if network == "devnet" and a["raw_amount"] != "0" and not a["frozen"]:
            # Devnet tokens have no market; mark them burnable so the burn flow can be tested.
            return "BURN", ["Devnet test token, no market data"], "Burn it to test the flow"
        if row["mint"] in unpriced and not is_major(row["mint"]):
            return "REVIEW", [f"Not priced: this wallet holds over {MAX_PRICED_MINTS} tokens and only "
                              f"the first {MAX_PRICED_MINTS} were checked"], None
        attrs = found.get(row["mint"], {})
        row["health"], signals = health(
            v=row["value_uncapped_usd"], reserve=row["reserve_usd"], impact_pct=row["exit_impact_pct"],
            volume_24h=row["volume_24h_usd"], days_since_trade=days_since(attrs.get("last_trade_timestamp")),
            info=infos.get(row["mint"]))
        return decide(
            mint=row["mint"], raw_amount=a["raw_amount"], frozen=a["frozen"], market_checked=row["mint"] in checked,
            indexed=row["mint"] in found, reserve_usd=row["reserve_usd"], unrealized_pnl_usd=row["unrealized_pnl_usd"],
            value_uncapped_usd=row["value_uncapped_usd"], impact_pct=row["exit_impact_pct"],
            volume_24h_usd=row["volume_24h_usd"], health=row["health"], rug_signals=signals,
            coin_id=attrs.get("coingecko_coin_id"), price_usd=row["price_usd"], symbol=row["symbol"],
            decimals=a["decimals"], amount=row["amount"])

    def judge(row: dict, a: dict):
        row["verdict"], row["reasons"], row["next_step"] = decide_row(row, a)
        if row["verdict"] == "BURN" and a["close_blocked_reason"]:
            row["reasons"].append(f"Account cannot be closed yet: {a['close_blocked_reason']}")

    rows = []
    shares: dict[tuple, float] = {}  # (mint, token account) -> bought share of the bag, for the PnL
    for a in accounts:
        mint, amount = a["mint"], a["amount"]
        attrs = found.get(mint, {})
        price = _f(attrs.get("price_usd"))
        reserve = _f(attrs.get("total_reserve_in_usd"))
        uncapped = price * amount if price is not None else None
        # Value is what selling the whole bag into the pool would return, not spot price times amount.
        value, impact = exit_math(uncapped, reserve)
        traded = parse_ts(attrs.get("last_trade_timestamp"))

        basis, basis_source, note, covered = None, "unknown", None, amount
        stat = pnl.get(mint)
        avg_buy = _f(stat.get("average_buy_price_usd")) if stat else None
        if avg_buy is not None and (_f(stat.get("total_buy_count")) or 0) > 0:
            # Cost only for tokens the wallet bought: extra tokens that arrived by transfer have no buy price.
            left = _bought_left(stat, amount, a["decimals"])
            covered = amount if left is None else min(amount, left)
            if covered <= 0 < amount:
                note = "bought_tokens_sold"
            else:
                basis, basis_source = avg_buy * covered, "coingecko_wallet_pnl"
                if covered < amount * 0.999:
                    note = "partly_received"
        shares[mint, a["token_account"]] = covered / amount if basis is not None and amount else 1.0

        row = {
            "mint": mint, "token_program": a["token_program"], "token_account": a["token_account"],
            "symbol": attrs.get("symbol"), "name": attrs.get("name"),
            "image": attrs.get("image_url") if attrs.get("image_url") not in (None, "missing.png") else None,
            "amount": amount, "decimals": a["decimals"], "raw_amount": a["raw_amount"],
            "price_usd": price, "reserve_usd": reserve, "value_usd": value, "value_uncapped_usd": uncapped,
            "exit_impact_pct": impact, "volume_24h_usd": _f((attrs.get("volume_usd") or {}).get("h24")),
            "last_trade_at": traded.isoformat() if traded else None, "health": "unknown", "next_step": None,
            "cost_basis_usd": basis, "basis_source": basis_source, "basis_received_at": None,
            "basis_note": note, "unrealized_pnl_usd": None,
            "exit_cost_usd": None, "exit_source": "pool_estimate" if impact is not None else None,
            "gt_score": None, "frozen": a["frozen"],
            "is_native": a["is_native"], "close_blocked_reason": a["close_blocked_reason"],
            "rent_lamports": a["lamports"],  # the real deposit, so the burn confirm states actual rent back
            "sources": _sources(mint, a["token_account"], network),
        }
        _pnl(row, shares[mint, a["token_account"]])
        judge(row, a)
        rows.append((row, a, bool(attrs)))

    # Bags with a known cost first (they are the autopsy), then by value. Dead accounts past the cut are
    # still shown, up to one burn batch, so the cleanup is never hidden behind the valuable tokens.
    rows.sort(key=lambda r: _order(r[0]))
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
        ]
        for row, _ in candidates[MAX_AIRDROP_LOOKUPS:]:
            row["basis_note"] = "not_tried"
        candidates = candidates[:MAX_AIRDROP_LOOKUPS]
        sem = asyncio.Semaphore(8)

        async def basis(row: dict, a: dict):  # only calls CoinGecko: rows are changed by this report, below
            async with sem:
                return await coingecko.airdrop_basis(client, wallet, row["mint"], int(a["raw_amount"]),
                                                     a["decimals"], found[row["mint"]].get("top_pool_address"))

        async def lookup(row: dict, a: dict):
            key = (wallet, row["mint"], int(a["raw_amount"]))
            t = _background.get(key)
            if t is None or t.get_loop() is not asyncio.get_running_loop():
                t = _background[key] = asyncio.create_task(basis(row, a))
                t.add_done_callback(lambda done, key=key: _lookup_done(key, done))
            # wait, not shield: cancelling this report's wait never cancels the shared lookup, and unlike shield
            # it never hands the lookup's late exception to the loop's handler (_lookup_done logs it instead).
            await asyncio.wait({t})
            return t.result()

        # Token info feeds market health only; a failed or slow call leaves health computed without it.
        info_rows = [row for row, a, indexed in visible
                     if indexed and not is_major(row["mint"]) and not a["frozen"] and row["verdict"] != "BURN"
                     and (row["value_uncapped_usd"] or 0) >= MIN_INFO_VALUE_USD][:MAX_INFO_LOOKUPS]
        info_sem = asyncio.Semaphore(3)

        async def info(mint: str):
            async with info_sem:
                got = await coingecko.token_info(client, mint)
            if got:
                infos[mint] = got

        async def run_infos():
            try:
                await asyncio.wait_for(asyncio.gather(*(info(m) for m in dict.fromkeys(r["mint"] for r in info_rows)),
                                                      return_exceptions=True), INFO_TIMEOUT)
            except asyncio.TimeoutError:
                log.info("token info timed out", extra={"rows": len(info_rows)})

        async def run_airdrops():
            # The timeout keeps a slow upstream from holding the report, but no lookup is cancelled: unfinished
            # ones run on in _background, fill the cache, and the next tap awaits them (see lookup).
            tasks = {asyncio.create_task(lookup(row, a)): row for row, a in candidates}
            if not tasks:
                return set()
            try:
                done, pending = await asyncio.wait(tasks, timeout=AIRDROP_TIMEOUT)
            except BaseException:  # report deadline hit: drop the wrappers so none can fail unobserved
                for t in tasks:
                    t.cancel()
                raise
            for t in done:
                row = tasks[t]
                if t.exception() is not None:  # one failed lookup leaves that basis unknown
                    row["basis_note"] = "lookup_failed"
                    continue
                got, row["basis_note"] = t.result()
                if got:
                    row["cost_basis_usd"], row["basis_received_at"] = got
                    row["basis_source"] = "airdrop_value_at_receipt"
                    shares[row["mint"], row["token_account"]] = 1.0
            for t in pending:
                tasks[t]["basis_note"] = "timed_out"
                t.cancel()  # only this report's wait; the shared lookup in _background runs on
            return pending

        # Real exit value from Jupiter's router for the top sellable rows; the pool estimate stays the fallback.
        quote_rows = sorted(
            (row for row, a, indexed in visible
             if indexed and not is_major(row["mint"]) and not a["frozen"] and a["raw_amount"] != "0"
             and row["verdict"] != "BURN" and (row["value_uncapped_usd"] or 0) >= MIN_QUOTE_VALUE_USD),
            key=lambda r: -r["value_uncapped_usd"])[:MAX_QUOTES] if jupiter.enabled() else []

        async def quote(row: dict):
            usd = await jupiter.quote_usd(client, row["mint"], row["raw_amount"])
            if usd is not None:
                row["value_usd"], row["exit_source"] = usd, "jupiter_quote"
                # impact against our own spot, not Jupiter's priceImpactPct, so it matches value_uncapped_usd
                row["exit_impact_pct"] = max(0.0, (1 - usd / row["value_uncapped_usd"]) * 100)

        async def run_quotes():
            try:  # cancelling is fine: an unquoted row keeps its estimate
                await asyncio.wait_for(asyncio.gather(*(quote(r) for r in quote_rows), return_exceptions=True),
                                       QUOTE_TIMEOUT)
            except asyncio.TimeoutError:
                log.info("jupiter quotes timed out", extra={"rows": len(quote_rows)})

        _, pending, _ = await asyncio.gather(run_infos(), run_airdrops(), run_quotes())
        if pending:
            partial = True
            warnings.append("Some airdrop values timed out; their cost shows as unknown.")
        for row, a, _ in visible:  # airdrop basis, quotes and token info all feed the PnL and verdict
            _pnl(row, shares[row["mint"], row["token_account"]])
            judge(row, a)
            row["gt_score"] = _f(infos.get(row["mint"], {}).get("gt_score"))

        # Complete PnL with no buy is a fact: $0 spent. Only cost is set, not PnL or verdict, so the hero loss
        # is unchanged and a spam token never turns KEEP/SELL on a $0 cost. An airdrop lookup that did not finish
        # (timed out, failed, skipped, too many receipts) leaves the cost unknown, never $0.
        for row, a, _ in visible:
            if (pnl_complete and row["basis_source"] == "unknown" and a["raw_amount"] != "0" and not a["frozen"]
                    and row["basis_note"] not in UNSETTLED_NOTES
                    and not is_major(row["mint"]) and not _f((pnl.get(row["mint"]) or {}).get("total_buy_count"))):
                # no reason line: the app's Paid line already says "no buy found by CoinGecko" from basis_source
                row["cost_basis_usd"], row["basis_source"] = 0.0, "no_buy_on_record"

    t3 = time.perf_counter()

    positions = sorted((r[0] for r in visible), key=_order)  # airdrop values can add a PnL after the first sort
    # Cost only where the value is known too, so "cost" and "worth now" compare like for like with the PnL.
    bases = [p["cost_basis_usd"] for p in positions if p["unrealized_pnl_usd"] is not None]
    pnls = [p["unrealized_pnl_usd"] for p in positions if p["unrealized_pnl_usd"] is not None]
    # How much of the PnL is the cost of selling into thin pools, over the same rows as the PnL.
    # Rows with no cost basis have no PnL, so they add nothing here.
    # Per row, only the part of that row's own loss the pool causes: a bag sold at spot for more than it
    # cost loses nothing to price, so its whole loss is the pool; a bag in profit adds nothing.
    exit_costs = [min(p["exit_cost_usd"], max(0.0, -p["unrealized_pnl_usd"])) for p in positions
                  if p["unrealized_pnl_usd"] is not None and p["exit_cost_usd"] is not None]
    # The app says "includes ~$X lost to thin pools": X can never be more than the loss it is part of.
    # only a net loss can "include" an exit cost; a wallet in profit gets 0, not a cost capped by its profit
    exit_cost = (min(sum(exit_costs), -sum(pnls)) if sum(pnls) < 0 else 0.0) if exit_costs else None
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
            "exit_cost_usd": exit_cost,
            # Only rows on screen count: a hidden account cannot be picked for burning, so its rent is not on offer.
            "dead_count": sum(p["verdict"] == "BURN" for p in positions),
            "basis_counts": dict(Counter(p["basis_source"] for p in positions)),
            "sell_count": sum(p["verdict"] == "SELL" for p in positions),
            # Burning then closing returns the account's actual rent deposit (~0.00203928 SOL);
            # accounts whose close is blocked return nothing yet.
            "rent_reclaimable_sol": sum(r[1]["lamports"] for r in visible
                                        if r[0]["verdict"] == "BURN" and not r[1]["close_blocked_reason"]) / 1e9,
        },
        "positions": positions,
        "attribution": ATTRIBUTION,
        "_partial": partial,  # popped by main: partial reports are not cached
        "_timing": {"rpc_pnl_ms": round((t1 - t0) * 1000), "markets_ms": round((t2 - t1) * 1000),
                    "airdrop_ms": round((t3 - t2) * 1000), "mints": len(mints),
                    "priced": min(len(mints), MAX_PRICED_MINTS), "pending_airdrops": len(pending)},  # popped by main
    }
