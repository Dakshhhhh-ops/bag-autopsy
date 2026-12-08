"""CoinGecko onchain (GeckoTerminal) calls. Endpoints verified in API_NOTES.md."""
import asyncio
import logging
import os
import time
from datetime import datetime, timedelta, timezone

import httpx

from . import net

log = logging.getLogger("bag-autopsy.cg")

PRO_BASE = "https://pro-api.coingecko.com/api/v3"
DEMO_BASE = "https://api.coingecko.com/api/v3"
PRICE_TTL = 60
BASIS_TTL = 600
PRO_REJECT_TTL = 600  # after a 401/403 on the pro key, use the demo key for this long
PNL_PER_PAGE = 300    # docs: per_page 1..300
PNL_MAX_PAGES = 10
TRANSFER_WINDOW_DAYS = 29  # docs: a from/to window "cannot exceed 30 days"
TRANSFER_WINDOWS = 6       # so receipts are searched back ~174 days
MAX_RECEIPTS = 3           # shortcut: a holding built from more receipts stays basis unknown; raise if common
MAX_PRICE_STALENESS = 86400

_cache: dict[str, tuple[float, object]] = {}
_pro_rejected_until = 0.0


class Unavailable(Exception):
    """No configured key can serve this call."""


def cached(key: str):
    hit = _cache.get(key)
    if hit and hit[0] > time.time():
        return hit[1]
    return None


def store(key: str, value, ttl: int):
    _cache[key] = (time.time() + ttl, value)


def _keys() -> list[tuple[str, str, dict]]:
    """(plan, base_url, headers) to try in order. Keyless calls get 401, so no key means no entries."""
    key = os.getenv("CG_API_KEY", "").strip()
    pro = os.getenv("CG_PLAN", "demo").lower() == "pro"
    demo_key = os.getenv("CG_DEMO_API_KEY", "").strip() or (key if not pro else "")
    out = []
    if key and pro and time.time() >= _pro_rejected_until:
        out.append(("pro", PRO_BASE, {"x-cg-pro-api-key": key}))
    if demo_key:
        out.append(("demo", DEMO_BASE, {"x-cg-demo-api-key": demo_key}))
    return out


def plan() -> str | None:
    """The plan calls will go to right now: "pro", "demo" or None."""
    keys = _keys()
    return keys[0][0] if keys else None


def batch_size() -> int:
    # Docs: tokens/multi takes 50 addresses on Analyst+ and 30 on Demo. Use 30 whenever a demo
    # fallback might serve the same chunk.
    return 50 if [k[0] for k in _keys()] == ["pro"] else 30


async def get(client: httpx.AsyncClient, path: str, params: dict | None = None, pro_only: bool = False) -> dict:
    """GET a CoinGecko path, falling back from the pro key to the demo key on 401/403."""
    global _pro_rejected_until
    for name, base, headers in _keys():
        if pro_only and name != "pro":
            break
        r = await net.request(client, "GET", base + path, params=params, headers=headers)
        if name == "pro" and r.status_code in (401, 403):
            _pro_rejected_until = time.time() + PRO_REJECT_TTL
            log.warning("pro key rejected, using demo key if set", extra={"status": r.status_code})
            continue
        r.raise_for_status()
        return r.json()
    raise Unavailable(path)


def _top_pool(d: dict) -> str | None:
    pools = ((d.get("relationships") or {}).get("top_pools") or {}).get("data") or []
    return pools[0]["id"].split("_", 1)[1] if pools else None  # ids look like "solana_<pool address>"


async def markets(client: httpx.AsyncClient, mints: list[str]) -> tuple[dict[str, dict], set[str]]:
    """Token attributes for indexed mints, plus the set of mints CoinGecko actually answered for."""
    if not _keys() or not mints:
        return {}, set()
    found: dict[str, dict] = {}
    checked: set[str] = set()
    todo = []
    for m in mints:
        hit = cached(f"mkt:{m}")
        if hit is not None:
            checked.add(m)
            if hit:
                found[m] = hit
        else:
            todo.append(m)

    async def one(chunk: list[str]):
        try:
            body = await get(client, f"/onchain/networks/solana/tokens/multi/{','.join(chunk)}",
                             {"include_inactive_source": "true", "include": "top_pools"})
            got = {d["attributes"]["address"]: {**d["attributes"], "top_pool_address": _top_pool(d)}
                   for d in body.get("data", [])}
        except (httpx.HTTPError, ValueError, KeyError, IndexError, Unavailable) as e:
            # One failed chunk only leaves its own mints unchecked (REVIEW); the rest still price.
            log.warning("tokens/multi chunk failed", extra={"mints": len(chunk), "error": net.redact(repr(e))})
            return
        for m in chunk:
            checked.add(m)
            attrs = got.get(m) or {}
            store(f"mkt:{m}", attrs, PRICE_TTL)
            if attrs:
                found[m] = attrs

    size = batch_size()
    # return_exceptions: an unexpected error in one chunk leaves its mints unchecked, never fails the report
    await asyncio.gather(*(one(todo[i:i + size]) for i in range(0, len(todo), size)), return_exceptions=True)
    return found, checked


async def wallet_pnl(client: httpx.AsyncClient, wallet: str) -> tuple[dict[str, dict], bool]:
    """(token_stats by address, complete). Analyst+ only; complete is False if any page failed or was skipped."""
    hit = cached(f"pnl:{wallet}")
    if hit is not None:
        return hit, True
    stats: dict[str, dict] = {}
    for page in range(1, PNL_MAX_PAGES + 1):
        try:
            body = await get(client, f"/onchain/wallets/{wallet}/pnl", {
                "networks": "solana", "per_page": PNL_PER_PAGE, "page": page, "sort": "unrealized_pnl_usd_desc",
            }, pro_only=True)
            got = body["data"]["attributes"].get("token_stats") or []
        except Unavailable:
            return stats, False  # Demo/no key: PnL is not on this plan
        except (httpx.HTTPError, KeyError, ValueError, TypeError) as e:
            log.warning("wallet pnl page failed", extra={"page": page, "error": net.redact(repr(e))})
            return stats, False
        stats.update({t["address"]: t for t in got if t.get("network") == "solana"})
        if len(got) < PNL_PER_PAGE:  # docs give no next-page marker, so a short page is the end
            break
    else:
        log.warning("wallet pnl truncated", extra={"pages": PNL_MAX_PAGES})
        return stats, False
    store(f"pnl:{wallet}", stats, BASIS_TTL)
    return stats, True


async def token_info(client: httpx.AsyncClient, mint: str) -> dict | None:
    """Token info attributes; {} when CoinGecko has no such token (404); None when the call failed."""
    hit = cached(f"info:{mint}")
    if hit is not None:
        return hit
    try:
        attrs = (await get(client, f"/onchain/networks/solana/tokens/{mint}/info"))["data"]["attributes"]
    except httpx.HTTPStatusError as e:
        if e.response.status_code != 404:
            log.warning("token info failed", extra={"mint": mint, "error": net.redact(repr(e))})
            return None
        attrs = {}
    except (httpx.HTTPError, KeyError, ValueError, TypeError, Unavailable) as e:
        log.warning("token info failed", extra={"mint": mint, "error": net.redact(repr(e))})
        return None
    store(f"info:{mint}", attrs, BASIS_TTL)
    return attrs


async def gt_scores(client: httpx.AsyncClient, mints: list[str]) -> dict[str, float]:
    if not _keys():
        return {}
    sem = asyncio.Semaphore(4)
    out: dict[str, float] = {}

    async def one(m: str):
        async with sem:
            info = await token_info(client, m)
        if info and info.get("gt_score") is not None:
            out[m] = float(info["gt_score"])

    await asyncio.gather(*(one(m) for m in mints), return_exceptions=True)
    return out


async def _receipts(client: httpx.AsyncClient, wallet: str, mint: str, need_raw: int) -> list | None:
    """Newest inbound transfers of mint that cover need_raw (LIFO), as [(datetime, raw_amount)], or None."""
    seen: dict[str, tuple[datetime, int]] = {}
    end = datetime.now(timezone.utc)
    for _ in range(TRANSFER_WINDOWS):
        start = end - timedelta(days=TRANSFER_WINDOW_DAYS)
        cursor = None
        for _page in range(10):
            params = {"token": mint, "direction": "in", "per_page": 300,
                      "from": start.strftime("%Y-%m-%dT%H:%M"), "to": end.strftime("%Y-%m-%dT%H:%M")}
            if cursor:
                params["cursor"] = cursor
            body = await get(client, f"/onchain/networks/solana/wallets/{wallet}/transfers", params, pro_only=True)
            for t in body["data"]:
                a = t["attributes"]
                if a["direction"] == "in" and a["token_address"] == mint:
                    ts = datetime.fromisoformat(a["block_timestamp"].replace("Z", "+00:00"))
                    seen[t["id"]] = (ts, int(a["amount_raw"]))  # keyed by id: windows share a boundary minute
            cursor = (body.get("meta") or {}).get("next_cursor")
            if not cursor:
                break
        if sum(raw for _, raw in seen.values()) >= need_raw:
            break  # the holding is covered; older receipts don't matter under LIFO
        end = start
    out, left = [], need_raw
    for ts, raw in sorted(seen.values(), reverse=True):
        if left <= 0:
            break
        out.append((ts, min(raw, left)))
        left -= raw
    return out if left <= 0 and len(out) <= MAX_RECEIPTS else None


async def _price_at(client: httpx.AsyncClient, pool: str, mint: str, ts: datetime) -> float | None:
    """USD close of mint in pool for the candle containing ts (minute, else hour). None if no trade within a day."""
    for timeframe in ("minute", "hour"):
        body = await get(client, f"/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}", {
            "before_timestamp": int(ts.timestamp()), "limit": 1, "currency": "usd", "token": mint,
        }, pro_only=True)
        candles = body["data"]["attributes"]["ohlcv_list"]
        if candles:
            c = max(candles, key=lambda c: c[0])  # [timestamp, open, high, low, close, volume]
            if c[0] >= ts.timestamp() - MAX_PRICE_STALENESS:
                return float(c[4])
    return None


async def airdrop_basis(client: httpx.AsyncClient, wallet: str, mint: str, raw_amount: int, decimals: int,
                        pool: str | None) -> tuple[float, str] | None:
    """(basis_usd, earliest receipt ISO time) valuing the held amount at receipt-time pool price, or None."""
    if not pool:
        return None
    key = f"airdrop:{wallet}:{mint}:{raw_amount}"
    hit = cached(key)
    if hit is not None:
        return hit or None
    try:
        receipts = await _receipts(client, wallet, mint, raw_amount)
        result = None
        if receipts:
            total = 0.0
            for ts, raw in receipts:
                price = await _price_at(client, pool, mint, ts)
                if price is None:
                    break
                total += raw / 10 ** decimals * price
            else:
                result = (total, min(ts for ts, _ in receipts).isoformat())
    except (httpx.HTTPError, KeyError, ValueError, TypeError, IndexError, Unavailable) as e:
        log.warning("airdrop basis failed", extra={"mint": mint, "error": net.redact(repr(e))})
        return None  # not cached, so a transient failure is retried next time
    store(key, result or False, BASIS_TTL)
    return result
