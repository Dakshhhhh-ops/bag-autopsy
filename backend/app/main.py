import asyncio
import json
import logging
import math
import os
import re
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from . import coingecko, net
from .positions import ATTRIBUTION, _f, _sources, build

_STD = set(vars(logging.LogRecord("", 0, "", 0, "", None, None))) | {"message", "asctime"}
_ADDR = re.compile(r"[1-9A-HJ-NP-Za-km-z]{32,44}")


def mask(text: str) -> str:
    """Shorten every Solana address in text to first4...last4, so logs never hold a full wallet."""
    return _ADDR.sub(lambda m: f"{m[0][:4]}\u2026{m[0][-4:]}", text)


class JsonFormatter(logging.Formatter):
    """One JSON object per line; `extra={...}` fields become top-level keys."""

    def format(self, record: logging.LogRecord) -> str:
        out = {"ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"), "level": record.levelname,
               "logger": record.name, "msg": record.getMessage()}
        out.update({k: v for k, v in vars(record).items() if k not in _STD})
        if record.exc_info:
            out["exc"] = self.formatException(record.exc_info)
        # Masked here, at output, so wallets in any logger's fields, request paths and error text are covered.
        return json.dumps({k: mask(v) if isinstance(v, str) else v for k, v in out.items()}, default=str)


_handler = logging.StreamHandler()
_handler.setFormatter(JsonFormatter())
logging.basicConfig(level=logging.INFO, handlers=[_handler], force=True)
logging.getLogger("httpx").setLevel(logging.WARNING)  # its INFO lines carry full URLs, and RPC URLs can hold keys
log = logging.getLogger("bag-autopsy")

DEMO_FIXTURE = Path(__file__).with_name("demo_fixture.json")
# fullmatch, not match + "$": "$" also matches before a trailing newline.
BASE58 = re.compile(r"[1-9A-HJ-NP-Za-km-z]{32,44}")
# 60: a NAT'd judge room shares one IP; cached reports are cheap and single-flight protects upstream.
RATE_LIMIT = int(os.getenv("RATE_LIMIT_PER_MIN", "60"))
REPORT_TTL = 60
FRESH_COST = 5  # fresh=1 skips the cache and costs ~30 upstream calls, so it spends 5 hits of the budget
IMAGE_HOSTS = {"assets.geckoterminal.com", "coin-images.coingecko.com"}
TIMEOUT = httpx.Timeout(8, connect=4)  # per attempt; net.request retries up to 3 times
REPORT_DEADLINE = float(os.getenv("REPORT_DEADLINE_S", "20"))
STALE_TTL = 1800  # last complete report, served only when live data fails

_client: httpx.AsyncClient | None = None
_inflight: dict[str, asyncio.Task] = {}


def http() -> httpx.AsyncClient:
    """One pooled client for every upstream call, so concurrent reports reuse connections."""
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=TIMEOUT,
                                    limits=httpx.Limits(max_connections=64, max_keepalive_connections=32))
    return _client


@asynccontextmanager
async def lifespan(_app):
    yield
    if _client is not None:
        await _client.aclose()


app = FastAPI(title="Bag Autopsy API", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def _bad_params(_req: Request, exc: RequestValidationError):
    # Plain words, like the bad-address 400, never the raw validator dump.
    bad = ", ".join(str(e["loc"][-1]) for e in exc.errors()) or "request"
    hint = " (network must be mainnet or devnet)" if "network" in bad else ""
    return JSONResponse({"detail": f"Bad parameter: {bad}{hint}"}, status_code=422)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# shortcut: in-memory, per process; move to Redis if this ever runs on more than one instance.
_hits: dict[str, deque] = defaultdict(deque)
_xff_logged = False


def client_ip(request: Request) -> str:
    # Cloudflare overwrites CF-Connecting-IP and rejects client-sent ones (403); the last XFF hop is a Render
    # edge address that changes per request (measured 14 Dec). Without CF we still key on the LAST hop, never
    # the first: earlier hops are client-supplied and spoofable.
    global _xff_logged
    cf = request.headers.get("cf-connecting-ip", "").strip()
    xff = request.headers.get("x-forwarded-for", "")
    last = xff.split(",")[-1].strip()
    ip, source = (cf, "cf") if cf else (last, "xff_last") if last else (
        request.client.host if request.client else "?", "socket")
    if not _xff_logged:  # once, so the deploy log shows which key is in use (source and hop count only, no IPs)
        _xff_logged = True
        log.info("client_ip_source", extra={"source": source, "hops": len(xff.split(",")) if xff else 0})
    return ip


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
        cost = FRESH_COST if request.query_params.get("fresh", "").lower() in ("1", "true", "yes", "on") else 1
        if len(q) + cost > RATE_LIMIT:
            # The request fits once the oldest len(q)+cost-RATE_LIMIT hits expire, not just q[0]: a fresh call
            # needs 5 free slots. Hit i expires once now - 60 > q[i] (strict), so floor + 1, not ceil.
            i = len(q) + cost - RATE_LIMIT - 1
            wait = max(1, math.floor(q[i] + 60 - now) + 1) if i < len(q) else 60  # i >= len(q): cost > RATE_LIMIT
            return JSONResponse({"detail": "Rate limit exceeded, try again in a minute"}, status_code=429,
                                headers={"Retry-After": str(wait)})
        q.extend([now] * cost)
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
    key, plan = bool(os.getenv("CG_API_KEY", "").strip()), coingecko.plan()
    degraded = []
    if key and os.getenv("CG_PLAN", "demo").lower() == "pro" and plan != "pro":
        degraded.append("coingecko_pro_rejected")
    if plan is None:
        degraded.append("coingecko_no_key")
    # ok stays True: Render's health check must not restart the service over a CoinGecko key problem.
    return {"ok": True, "coingecko_key": key, "coingecko_plan": plan, "degraded": degraded}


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
    # Single-flight: concurrent taps (fresh=1 too) for one wallet share one build instead of doubling upstream calls.
    task = _inflight.get(key)
    if task is None:
        task = _inflight[key] = asyncio.create_task(asyncio.wait_for(_build(key, wallet, network), REPORT_DEADLINE))
        task.add_done_callback(lambda _t: _inflight.pop(key, None))
    try:
        return await asyncio.shield(task)  # one caller going away never cancels the build the others wait on
    except asyncio.TimeoutError:
        log.warning("report deadline exceeded", extra={"wallet": wallet, "deadline_s": REPORT_DEADLINE})
        return _stale(key) or _raise(504, "Report took too long, try again in a moment")
    except (httpx.HTTPError, RuntimeError) as e:
        log.warning("positions failed", extra={"wallet": wallet, "error": net.redact(repr(e))})
        return _stale(key) or _raise(502, "Solana RPC unavailable, try again shortly")
    except Exception as e:  # never a bare 500 with a stack trace; log it and fail closed
        log.error("positions crashed", extra={"wallet": wallet, "error": net.redact(repr(e))})
        raise HTTPException(502, "Report failed, try again shortly")


async def _build(key: str, wallet: str, network: str) -> dict:
    start = time.perf_counter()
    report = await build(http(), wallet, network)
    for p in report.get("positions", []):
        p["image"] = safe_image(p.get("image"))
    partial = report.pop("_partial", False)
    log.info("report built", extra={"ms": round((time.perf_counter() - start) * 1000), "partial": partial,
                                    "positions": len(report.get("positions", [])), **report.pop("_timing", {})})
    # A report missing data because an upstream call failed is not cached, so the next tap retries it.
    if not partial:
        coingecko.store(key, report, REPORT_TTL)
        coingecko.store(f"last:{key}", report, STALE_TTL)
    return report


def _stale(key: str) -> dict | None:
    """The last complete report, marked stale, for when live data fails. Never re-cached as fresh."""
    last = coingecko.cached(f"last:{key}")
    if last is None:
        return None
    note = f"Live data unavailable; showing the report from {last['generated_at']} UTC."
    return {**last, "stale": True, "warnings": [note, *last.get("warnings", [])]}


def _raise(status: int, detail: str):
    raise HTTPException(status, detail)


def safe_image(url):
    """The app renders this URL, so only https from CoinGecko's own image hosts gets through."""
    if not isinstance(url, str):
        return None
    try:
        u = urlsplit(url)
    except ValueError:
        return None
    return url if u.scheme == "https" and u.hostname in IMAGE_HOSTS and u.port is None else None


@app.get("/positions/{wallet}")
async def positions(wallet: str, network: Literal["mainnet", "devnet"] = "mainnet", fresh: bool = False):
    # fresh=1 after a sell or burn: the cached report still shows the tokens that just left.
    return await _positions(wallet, network, fresh)


@app.get("/demo")
async def demo():
    # Always the stored snapshot, served as-is, so judges see the same numbers as the README and video.
    return Response(DEMO_FIXTURE.read_bytes(), media_type="application/json")


@app.get("/token/{mint}")
async def token(mint: str):
    """CoinGecko facts behind a verdict, for the app's detail view. Every field names its endpoint."""
    if not BASE58.fullmatch(mint):
        raise HTTPException(400, "Not a valid Solana token address")
    if not coingecko.plan():
        raise HTTPException(503, "CoinGecko key not set")
    client = http()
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
