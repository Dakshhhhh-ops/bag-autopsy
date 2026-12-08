"""CoinGecko onchain (GeckoTerminal) calls. Endpoints verified in API_NOTES.md."""
import asyncio
import logging
import os
import time

import httpx

log = logging.getLogger("bag-autopsy.cg")

PRICE_TTL = 60
BASIS_TTL = 600
_cache: dict[str, tuple[float, object]] = {}


def cached(key: str):
    hit = _cache.get(key)
    if hit and hit[0] > time.time():
        return hit[1]
    return None


def store(key: str, value, ttl: int):
    _cache[key] = (time.time() + ttl, value)


def config() -> tuple[str, dict, int] | None:
    """(base_url, headers, batch_size), or None when no key is set (keyless calls get 401)."""
    key = os.getenv("CG_API_KEY", "").strip()
    if not key:
        return None
    if os.getenv("CG_PLAN", "demo").lower() == "pro":
        return "https://pro-api.coingecko.com/api/v3", {"x-cg-pro-api-key": key}, 50
    # shortcut: Demo batch limit is not stated in the docs; 30 is the safe historical value.
    return "https://api.coingecko.com/api/v3", {"x-cg-demo-api-key": key}, 30


async def markets(client: httpx.AsyncClient, mints: list[str]) -> tuple[dict[str, dict], set[str]]:
    """Token attributes for indexed mints, plus the set of mints CoinGecko actually answered for."""
    cfg = config()
    if not cfg or not mints:
        return {}, set()
    base, headers, batch = cfg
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
            r = await client.get(
                f"{base}/onchain/networks/solana/tokens/multi/{','.join(chunk)}",
                params={"include_inactive_source": "true"}, headers=headers,
            )
            r.raise_for_status()
        except httpx.HTTPError as e:
            log.warning("tokens/multi failed for %d mints: %s", len(chunk), e)
            return
        got = {d["attributes"]["address"]: d["attributes"] for d in r.json().get("data", [])}
        for m in chunk:
            checked.add(m)
            found_attrs = got.get(m) or {}
            store(f"mkt:{m}", found_attrs, PRICE_TTL)
            if found_attrs:
                found[m] = found_attrs

    await asyncio.gather(*(one(todo[i:i + batch]) for i in range(0, len(todo), batch)))
    return found, checked


async def wallet_pnl(client: httpx.AsyncClient, wallet: str) -> dict[str, dict]:
    """token_stats by token address from the wallet PnL endpoint (Analyst+ plans). {} on any failure."""
    cfg = config()
    if not cfg:
        return {}
    hit = cached(f"pnl:{wallet}")
    if hit is not None:
        return hit
    base, headers, _ = cfg
    try:
        # shortcut: first page only (300 tokens, sorted by unrealized PnL); paginate if wallets need more.
        r = await client.get(f"{base}/onchain/wallets/{wallet}/pnl", headers=headers, params={
            "networks": "solana", "per_page": 300, "sort": "unrealized_pnl_usd_desc"})
        r.raise_for_status()
        stats = {t["address"]: t for t in r.json()["data"]["attributes"].get("token_stats", [])
                 if t.get("network") == "solana"}
    except (httpx.HTTPError, KeyError, ValueError) as e:
        log.warning("wallet pnl unavailable: %s", e)
        stats = {}
    store(f"pnl:{wallet}", stats, BASIS_TTL)
    return stats


async def gt_scores(client: httpx.AsyncClient, mints: list[str]) -> dict[str, float]:
    cfg = config()
    if not cfg:
        return {}
    base, headers, _ = cfg
    sem = asyncio.Semaphore(4)
    out: dict[str, float] = {}

    async def one(m: str):
        hit = cached(f"info:{m}")
        if hit is None:
            async with sem:
                try:
                    r = await client.get(f"{base}/onchain/networks/solana/tokens/{m}/info", headers=headers)
                    r.raise_for_status()
                    hit = r.json()["data"]["attributes"]
                except (httpx.HTTPError, KeyError, ValueError) as e:
                    log.warning("token info failed for %s: %s", m, e)
                    return
            store(f"info:{m}", hit, BASIS_TTL)
        if hit.get("gt_score") is not None:
            out[m] = float(hit["gt_score"])

    await asyncio.gather(*(one(m) for m in mints))
    return out
