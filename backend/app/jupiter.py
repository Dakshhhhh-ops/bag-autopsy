"""Jupiter swap quotes: the real exit value for a few top rows. Only with JUP_API_KEY: keyless calls from
Render's shared outbound IPs would compete with strangers for 0.5 RPS and hit 429s."""
import asyncio
import logging
import os
import time

import httpx

from . import coingecko, net

log = logging.getLogger("bag-autopsy.jup")

QUOTE_URL = "https://api.jup.ag/swap/v1/quote"
USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
QUOTE_TTL = 120
FAIL_TTL = 60
GAP_S = 1.05  # free key: 1 request/s per organisation (60 s sliding window). Tests set it to 0.
_sem = asyncio.Semaphore(1)
_last = 0.0


def enabled() -> bool:
    return bool(os.getenv("JUP_API_KEY", "").strip())


async def quote_usd(client: httpx.AsyncClient, mint: str, raw_amount: str) -> float | None:
    """USDC out for selling raw_amount of mint, from Jupiter's router; None on no key, no route or any error."""
    global _last
    key = os.getenv("JUP_API_KEY", "").strip()
    if not key:
        return None
    ck = f"jq:{mint}:{raw_amount}"
    async with _sem:  # one at a time, process-wide, so the free tier's 1 RPS holds across reports
        if (hit := coingecko.cached(ck)) is not None:
            return hit or None  # False marks a cached failure
        await asyncio.sleep(max(0.0, _last + GAP_S - time.monotonic()))
        _last = time.monotonic()
        try:
            r = await client.get(QUOTE_URL, headers={"x-api-key": key}, params={
                "inputMint": mint, "outputMint": USDC, "amount": raw_amount, "slippageBps": 100})
            r.raise_for_status()
            usd = int(r.json()["outAmount"]) / 1e6  # USDC has 6 decimals
        except (httpx.HTTPError, KeyError, ValueError, TypeError) as e:
            log.warning("jupiter quote failed", extra={"mint": mint, "error": net.redact(repr(e))})
            coingecko.store(ck, False, FAIL_TTL)
            return None
    coingecko.store(ck, usd, QUOTE_TTL)
    return usd
