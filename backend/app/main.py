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

from .positions import build

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("bag-autopsy")

DEMO_FIXTURE = Path(__file__).with_name("demo_fixture.json")
BASE58 = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
RATE_LIMIT = int(os.getenv("RATE_LIMIT_PER_MIN", "30"))

app = FastAPI(title="Bag Autopsy API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# shortcut: in-memory, per process; move to Redis if this ever runs on more than one instance.
_hits: dict[str, deque] = defaultdict(deque)


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    if request.url.path != "/health":
        ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "?").split(",")[0].strip()
        now, q = time.time(), _hits[ip]
        while q and q[0] < now - 60:
            q.popleft()
        if len(q) >= RATE_LIMIT:
            return JSONResponse({"detail": "Rate limit exceeded, try again in a minute"}, status_code=429)
        q.append(now)
    return await call_next(request)


@app.get("/health")
async def health():
    return {"ok": True, "coingecko_key": bool(os.getenv("CG_API_KEY", "").strip())}


async def _positions(wallet: str, network: str) -> dict:
    if not BASE58.match(wallet):
        raise HTTPException(400, "Not a valid Solana wallet address")
    async with httpx.AsyncClient(timeout=20) as client:
        try:
            return await build(client, wallet, network)
        except (httpx.HTTPError, RuntimeError) as e:
            log.warning("positions failed for %s: %s", wallet, e)
            raise HTTPException(502, "Solana RPC unavailable, try again shortly")


@app.get("/positions/{wallet}")
async def positions(wallet: str, network: Literal["mainnet", "devnet"] = "mainnet"):
    return await _positions(wallet, network)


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
