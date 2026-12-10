import asyncio
import json
import logging
import os
import re
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import coingecko, net
from .positions import ATTRIBUTION, _f, _sources, build

_STD = set(vars(logging.LogRecord("", 0, "", 0, "", None, None))) | {"message", "asctime"}


class JsonFormatter(logging.Formatter):
    """One JSON object per line; `extra={...}` fields become top-level keys."""

    def format(self, record: logging.LogRecord) -> str:
        out = {"ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"), "level": record.levelname,
               "logger": record.name, "msg": record.getMessage()}
        out.update({k: v for k, v in vars(record).items() if k not in _STD})
        if record.exc_info:
            out["exc"] = self.formatException(record.exc_info)
        return json.dumps(out, default=str)


_handler = logging.StreamHandler()
_handler.setFormatter(JsonFormatter())
logging.basicConfig(level=logging.INFO, handlers=[_handler], force=True)
logging.getLogger("httpx").setLevel(logging.WARNING)  # its INFO lines carry full URLs, and RPC URLs can hold keys
log = logging.getLogger("bag-autopsy")

DEMO_FIXTURE = Path(__file__).with_name("demo_fixture.json")
# fullmatch, not match + "$": "$" also matches before a trailing newline.
BASE58 = re.compile(r"[1-9A-HJ-NP-Za-km-z]{32,44}")
RATE_LIMIT = int(os.getenv("RATE_LIMIT_PER_MIN", "30"))
REPORT_TTL = 60
TIMEOUT = httpx.Timeout(10, connect=5)  # per attempt; net.request retries up to 3 times

app = FastAPI(title="Bag Autopsy API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# shortcut: in-memory, per process; move to Redis if this ever runs on more than one instance.
_hits: dict[str, deque] = defaultdict(deque)


def client_ip(request: Request) -> str:
    # The proxy (Render) appends the address it saw as the LAST X-Forwarded-For hop; earlier hops are
    # client-supplied and spoofable, so never key on them.
    xff = request.headers.get("x-forwarded-for", "")
    hop = xff.split(",")[-1].strip()
    return hop or (request.client.host if request.client else "?")


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    if request.url.path not in ("/health", "/version"):
        ip = client_ip(request)
        now = time.time()
        for k in [k for k, v in _hits.items() if not v or v[-1] < now - 60]:
            del _hits[k]  # forget idle IPs so the map can't grow without bound
        q = _hits[ip]
        while q and q[0] < now - 60:
            q.popleft()
        if len(q) >= RATE_LIMIT:
            return JSONResponse({"detail": "Rate limit exceeded, try again in a minute"}, status_code=429)
        q.append(now)
    return await call_next(request)


@app.middleware("http")  # registered last, so it runs outermost and also logs 429s
async def access_log(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    log.info("request", extra={"method": request.method, "path": request.url.path, "status": response.status_code,
                               "ms": round((time.perf_counter() - start) * 1000)})
    return response


@app.get("/health")
async def health():
    return {"ok": True, "coingecko_key": bool(os.getenv("CG_API_KEY", "").strip()), "coingecko_plan": coingecko.plan()}


@app.get("/version")
async def version():
    # Render sets RENDER_GIT_COMMIT on every deploy.
    return {"app": "bag-autopsy-api", "git_sha": os.getenv("RENDER_GIT_COMMIT") or None}


async def _positions(wallet: str, network: str, fresh: bool = False) -> dict:
    if not BASE58.fullmatch(wallet):
        raise HTTPException(400, "Not a valid Solana wallet address")
    key = f"report:{wallet}:{network}"
    if not fresh and (hit := coingecko.cached(key)) is not None:
        return hit  # one report fans out to ~30 upstream calls; repeat taps within a minute reuse it
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        try:
            report = await build(client, wallet, network)
        except (httpx.HTTPError, RuntimeError) as e:
            log.warning("positions failed", extra={"wallet": wallet, "error": net.redact(repr(e))})
            raise HTTPException(502, "Solana RPC unavailable, try again shortly")
        except Exception as e:  # never a bare 500 with a stack trace; log it and fail closed
            log.error("positions crashed", extra={"wallet": wallet, "error": net.redact(repr(e))})
            raise HTTPException(502, "Report failed, try again shortly")
    # A report missing data because an upstream call failed is not cached, so the next tap retries it.
    if not report.pop("_partial", False):
        coingecko.store(key, report, REPORT_TTL)
    return report


@app.get("/positions/{wallet}")
async def positions(wallet: str, network: Literal["mainnet", "devnet"] = "mainnet", fresh: bool = False):
    # fresh=1 after a sell or burn: the cached report still shows the tokens that just left.
    return await _positions(wallet, network, fresh)


@app.get("/demo")
async def demo():
    wallet = os.getenv("DEMO_WALLET", "")
    if wallet:
        try:
            data = await _positions(wallet, "mainnet")
            if data["summary"]["priced"]:
                return data
        except HTTPException:
            pass
    return json.loads(DEMO_FIXTURE.read_text(encoding="utf-8"))


@app.get("/token/{mint}")
async def token(mint: str):
    """CoinGecko facts behind a verdict, for the app's detail view. Every field names its endpoint."""
    if not BASE58.fullmatch(mint):
        raise HTTPException(400, "Not a valid Solana token address")
    if not coingecko.plan():
        raise HTTPException(503, "CoinGecko key not set")
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        (found, checked), info = await asyncio.gather(coingecko.markets(client, [mint]), coingecko.token_info(client, mint))
    if mint not in checked and info is None:
        raise HTTPException(502, "CoinGecko unavailable, try again shortly")
    info_src = f"GET /onchain/networks/solana/tokens/{mint}/info" if info is not None else None
    market, info = found.get(mint, {}), info or {}
    if mint in checked and not market and not info:
        raise HTTPException(404, "Token not indexed by CoinGecko")
    holders = info.get("holders") or {}
    market_src = f"GET /onchain/networks/solana/tokens/multi/{mint}"
    return {
        "mint": mint,
        "symbol": market.get("symbol") or info.get("symbol"),
        "name": market.get("name") or info.get("name"),
        "price_usd": _f(market.get("price_usd")),
        "reserve_usd": _f(market.get("total_reserve_in_usd")),
        "gt_score": _f(info.get("gt_score")),
        "gt_score_details": info.get("gt_score_details"),
        "gt_verified": info.get("gt_verified"),
        "mint_authority": info.get("mint_authority"),
        "freeze_authority": info.get("freeze_authority"),
        "is_honeypot": info.get("is_honeypot"),
        "holders_count": holders.get("count"),
        "field_sources": {
            "price_usd": f"{market_src} (price_usd)" if mint in checked else None,
            "reserve_usd": f"{market_src} (total_reserve_in_usd)" if mint in checked else None,
            **{k: f"{info_src} ({k})" if info_src else None for k in (
                "gt_score", "gt_score_details", "gt_verified", "mint_authority", "freeze_authority", "is_honeypot")},
            "holders_count": f"{info_src} (holders.count)" if info_src else None,
        },
        "coingecko_plan": coingecko.plan(),
        "sources": _sources(mint, None, "mainnet"),
        "attribution": ATTRIBUTION,
    }
