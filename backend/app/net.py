"""One HTTP helper for CoinGecko and Solana RPC: retries 429, 5xx and timeouts with backoff."""
import asyncio
import logging
import re

import httpx

log = logging.getLogger("bag-autopsy.net")

ATTEMPTS = 3
BACKOFF = 0.5  # seconds; doubles each retry. Tests set it to 0.
MAX_WAIT = 5.0


async def request(client: httpx.AsyncClient, method: str, url: str, **kw) -> httpx.Response:
    """Send with retries. Returns the last response (any status); raises httpx.HTTPError if every try failed to connect."""
    for attempt in range(ATTEMPTS):
        last = attempt == ATTEMPTS - 1
        try:
            r = await client.request(method, url, **kw)
        except (httpx.TimeoutException, httpx.TransportError) as e:
            if last:
                raise
            wait = BACKOFF * 2 ** attempt
            log.warning("retrying after network error", extra={"url": _safe(url), "error": str(e), "wait_s": wait})
        else:
            if (r.status_code != 429 and r.status_code < 500) or last:
                return r
            wait = BACKOFF * 2 ** attempt
            try:  # honour Retry-After when the server sends seconds
                wait = max(wait, float(r.headers.get("retry-after", 0)))
            except ValueError:
                pass
            log.warning("retrying after HTTP status", extra={"url": _safe(url), "status": r.status_code, "wait_s": wait})
        await asyncio.sleep(min(wait, MAX_WAIT))
    raise AssertionError("unreachable")


def _safe(url: str) -> str:
    # Query strings can hold RPC API keys (e.g. ?api-key=); never log them.
    return url.split("?")[0]


def redact(text: str) -> str:
    """Strip query strings from any URL inside text (httpx error messages include the full URL)."""
    return re.sub(r"\?[^\s'\"]*", "?<redacted>", text)
