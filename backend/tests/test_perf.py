"""Speed and resilience under load: shared client, concurrent stages, single-flight, deadline, stale fallback.
No network: an ASYNC MockTransport handler sleeps to fake upstream latency."""
import asyncio
import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from app import coingecko, main, net, positions, solana

# Self-contained (not imported from test_edges) so this file does not break when those helpers change.
WALLET = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY"
T22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"


def acct(pubkey, mint, amount="1000000"):
    info = {"isNative": False, "mint": mint, "owner": WALLET, "state": "initialized",
            "tokenAmount": {"amount": amount, "decimals": 6, "uiAmountString": amount}}
    return {"pubkey": pubkey, "account": {"lamports": 2039280, "data": {"parsed": {"info": info}}}}


def attrs(mint):
    return {"address": mint, "symbol": "TKN", "name": "TKN", "price_usd": "1.0",
            "total_reserve_in_usd": "100000.0", "image_url": "missing.png"}


class Upstream:
    """Minimal fake Solana RPC + CoinGecko. rpc overrides every POST."""

    def __init__(self):
        self.spl, self.t22, self.markets, self.rpc, self.requests = [], [], {}, None, []
        self.pools = {}  # mint -> top pool address
        self.transfers = []  # inbound transfers (attributes dicts) for /transfers
        self.close = 0.5  # OHLCV close

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        url = str(request.url)
        if request.method == "POST":
            if self.rpc:
                return self.rpc(request)
            value = self.t22 if json.loads(request.content)["params"][1]["programId"] == T22 else self.spl
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": {"value": value}})
        if "/tokens/multi/" in url:
            asked = url.split("/tokens/multi/")[1].split("?")[0].split(",")
            return httpx.Response(200, json={"data": [
                {"attributes": self.markets[m], "relationships": {"top_pools": {"data": (
                    [{"id": f"solana_{self.pools[m]}", "type": "pool"}] if m in self.pools else [])}}}
                for m in asked if m in self.markets]})
        if "/pnl" in url:
            return httpx.Response(200, json={"data": {"attributes": {"token_stats": []}}})
        if "/transfers" in url:
            return httpx.Response(200, json={"data": [{"id": f"t{i}", "attributes": t}
                                                      for i, t in enumerate(self.transfers)], "meta": {}})
        if "/ohlcv/" in url:
            ts = int(time.time()) - 3600
            return httpx.Response(200, json={"data": {"attributes": {
                "ohlcv_list": [[ts, 1, 1, 1, self.close, 10]]}}})
        return httpx.Response(404)


class Slow:
    """Wraps Upstream with latency (seconds): rpc for Solana POSTs, cg for CoinGecko GETs, unless a
    substring in `paths` matches the URL. Tracks the most CoinGecko calls in flight at once."""

    def __init__(self, rpc=0.0, cg=0.0):
        self.up, self.rpc, self.cg, self.paths = Upstream(), rpc, cg, {}
        self.built = 0  # AsyncClient constructions
        self.cg_now = self.cg_max = 0

    async def __call__(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        delay = next((d for k, d in self.paths.items() if k in url), self.rpc if request.method == "POST" else self.cg)
        cg = request.method == "GET"
        self.cg_now += cg
        self.cg_max = max(self.cg_max, self.cg_now)
        try:
            await asyncio.sleep(delay)
        finally:
            self.cg_now -= cg
        return self.up(request)

    def posts(self):
        return sum(r.method == "POST" for r in self.up.requests)


@pytest.fixture
def slow(monkeypatch):
    s = Slow()
    real = httpx.AsyncClient

    def make(**kw):
        s.built += 1
        return real(transport=httpx.MockTransport(s), **kw)

    monkeypatch.setattr(main.httpx, "AsyncClient", make)
    monkeypatch.setenv("CG_API_KEY", "test-placeholder")
    monkeypatch.setenv("CG_PLAN", "pro")
    monkeypatch.delenv("CG_DEMO_API_KEY", raising=False)
    monkeypatch.setattr(net, "BACKOFF", 0)
    monkeypatch.setattr(coingecko, "_pro_rejected_until", 0.0)
    coingecko._cache.clear()
    main._hits.clear()
    s.up.spl = [acct("Held", "M1")]
    s.up.markets = {"M1": attrs("M1")}
    s.real = real
    return s


def test_shared_client_is_reused(slow):
    with TestClient(main.app) as c:
        for _ in range(2):
            assert c.get(f"/positions/{WALLET}?fresh=1").status_code == 200
    assert slow.built == 1


def test_token_programs_fetched_concurrently(slow):
    slow.rpc = 0.3
    slow.up.t22 = [acct("T22", "M2")]

    async def run():
        async with slow.real(transport=httpx.MockTransport(slow)) as client:
            t = time.perf_counter()
            out, warnings = await solana.token_accounts(client, WALLET, "mainnet")
            return out, warnings, time.perf_counter() - t

    out, warnings, wall = asyncio.run(run())
    assert [a["token_program"] for a in out] == ["spl-token", "token-2022"] and warnings == []
    assert wall < 0.55  # sequential would be >= 0.6


def test_singleflight(slow):
    slow.rpc = 0.2

    async def run():
        async with slow.real(transport=httpx.ASGITransport(app=main.app), base_url="http://t") as c:
            return await asyncio.gather(c.get(f"/positions/{WALLET}"), c.get(f"/positions/{WALLET}?fresh=1"))

    a, b = asyncio.run(run())
    assert a.status_code == b.status_code == 200
    assert slow.posts() == 2  # one build (2 token programs), not two
    assert a.json()["generated_at"] == b.json()["generated_at"]


def test_stale_on_rpc_failure(slow):
    api = TestClient(main.app)
    first = api.get(f"/positions/{WALLET}").json()
    slow.up.rpc = lambda req: httpx.Response(500)
    r = api.get(f"/positions/{WALLET}?fresh=1")
    assert r.status_code == 200
    d = r.json()
    assert d["stale"] is True and d["positions"] == first["positions"]
    assert d["warnings"][0] == f"Live data unavailable; showing the report from {first['generated_at']} UTC."
    assert "stale" not in coingecko.cached(f"report:{WALLET}:mainnet")  # never re-cached as fresh


def test_rpc_failure_without_stale_is_still_502(slow):
    slow.up.rpc = lambda req: httpx.Response(500)
    r = TestClient(main.app).get(f"/positions/{WALLET}")
    assert r.status_code == 502 and r.json()["detail"] == "Solana RPC unavailable, try again shortly"


def test_partial_report_is_not_kept_as_stale(slow):
    spl = httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": {"value": [acct("Held", "M1")]}})
    slow.up.rpc = lambda req: httpx.Response(500) if T22.encode() in req.content else spl
    r = TestClient(main.app).get(f"/positions/{WALLET}")
    assert r.status_code == 200 and r.json()["warnings"]  # token-2022 missing -> partial
    assert coingecko.cached(f"last:report:{WALLET}:mainnet") is None


def test_deadline_returns_504_cleanly(slow, monkeypatch):
    monkeypatch.setattr(main, "REPORT_DEADLINE", 0.3)
    slow.rpc = 1.0
    t = time.perf_counter()
    r = TestClient(main.app).get(f"/positions/{WALLET}")
    assert r.status_code == 504 and r.json()["detail"] == "Report took too long, try again in a moment"
    assert time.perf_counter() - t < 0.9
    assert main._inflight == {}


def test_deadline_serves_stale_when_available(slow, monkeypatch):
    api = TestClient(main.app)
    assert api.get(f"/positions/{WALLET}").status_code == 200
    monkeypatch.setattr(main, "REPORT_DEADLINE", 0.3)
    slow.rpc = 1.0
    d = api.get(f"/positions/{WALLET}?fresh=1").json()
    assert d["stale"] is True and d["warnings"][0].startswith("Live data unavailable")


def test_rpc_and_pnl_run_concurrently(slow):
    slow.rpc, slow.paths = 0.3, {"/pnl": 0.3, "/tokens/multi/": 0.1}
    api = TestClient(main.app)
    t = time.perf_counter()
    assert api.get(f"/positions/{WALLET}").status_code == 200
    assert time.perf_counter() - t < 0.7  # sequential: 0.3 RPC + 0.3 PnL + 0.1 multi = 0.7


def test_airdrop_timeout_keeps_background_work(slow, monkeypatch):
    monkeypatch.setattr(positions, "AIRDROP_TIMEOUT", 0.2)
    slow.paths = {"/transfers": 0.4}
    slow.up.pools = {"M1": "PooL1"}
    slow.up.transfers = [{"direction": "in", "token_address": "M1", "amount_raw": "1000000",
                          "block_timestamp": "2026-11-26T07:20:30Z"}]
    transfers = lambda: sum("/transfers" in str(r.url) for r in slow.up.requests)  # noqa: E731
    with TestClient(main.app) as c:  # one event loop, so the background lookup outlives the first request
        d = c.get(f"/positions/{WALLET}").json()
        row = d["positions"][0]
        assert "Some airdrop values timed out; their cost shows as unknown." in d["warnings"]
        assert row["basis_note"] == "timed_out" and row["basis_source"] != "airdrop_value_at_receipt"
        assert row["verdict"] != "BURN"
        time.sleep(0.6)
        assert not positions._background  # finished and released
        called = transfers()
        d = c.get(f"/positions/{WALLET}").json()
        row = d["positions"][0]
        assert row["basis_source"] == "airdrop_value_at_receipt" and row["cost_basis_usd"] == pytest.approx(0.5)
        assert not any("timed out" in w for w in d["warnings"])
        assert transfers() == called  # served from the cache the background lookup filled


def test_second_tap_joins_a_still_running_airdrop_lookup(slow, monkeypatch):
    # Old bug: tap 2 started its own lookup while tap 1's was still running, so it timed out again.
    monkeypatch.setattr(positions, "AIRDROP_TIMEOUT", 0.3)
    slow.paths = {"/transfers": 0.45}  # one lookup outlasts one deadline but not two
    slow.up.pools = {"M1": "PooL1"}
    slow.up.transfers = [{"direction": "in", "token_address": "M1", "amount_raw": "1000000",
                          "block_timestamp": "2026-11-26T07:20:30Z"}]
    transfers = lambda: sum("/transfers" in str(r.url) for r in slow.up.requests)  # noqa: E731
    with TestClient(main.app) as c:
        row = c.get(f"/positions/{WALLET}").json()["positions"][0]
        assert row["basis_note"] == "timed_out" and row["cost_basis_usd"] is None and row["verdict"] != "BURN"
        assert positions._background  # still running past the response
        d = c.get(f"/positions/{WALLET}").json()  # straight away, well inside the cache TTL
        row = d["positions"][0]
        assert row["basis_source"] == "airdrop_value_at_receipt" and row["cost_basis_usd"] == pytest.approx(0.5)
        assert not any("timed out" in w for w in d["warnings"])
        assert transfers() == 3  # one lookup's 3 transfer windows: tap 2 joined tap 1's, no duplicate
        assert not positions._background


def test_background_lookup_failure_is_logged_not_raised(slow, monkeypatch, caplog):
    import gc
    monkeypatch.setattr(positions, "AIRDROP_TIMEOUT", 0.05)
    slow.up.pools = {"M1": "PooL1"}

    async def boom(*_a, **_k):
        await asyncio.sleep(0.15)
        raise RuntimeError("upstream exploded")
    monkeypatch.setattr(coingecko, "airdrop_basis", boom)
    loop_errors = []
    with caplog.at_level("WARNING"), TestClient(main.app) as c:
        c.portal.call(lambda: asyncio.get_running_loop().set_exception_handler(
            lambda _loop, ctx: loop_errors.append(ctx)))
        r = c.get(f"/positions/{WALLET}")
        assert r.status_code == 200 and r.json()["positions"][0]["basis_note"] == "timed_out"
        deadline = time.time() + 2
        while positions._background and time.time() < deadline:
            time.sleep(0.02)
        assert not positions._background
        gc.collect()
        c.portal.call(asyncio.sleep, 0.05)
    assert loop_errors == []  # nothing reached the loop's "exception was never retrieved" handler
    failed = [rec for rec in caplog.records if rec.getMessage() == "background airdrop lookup failed"]
    assert len(failed) == 1 and "upstream exploded" in failed[0].error


def test_load_five_wallets(slow, monkeypatch):
    monkeypatch.setattr(coingecko, "batch_size", lambda: 2)  # 30 chunks per wallet, 150 CoinGecko calls in all
    slow.cg = 0.2
    mints = [f"Mint{i}" for i in range(60)]
    slow.up.spl = [acct(f"A{i}", m) for i, m in enumerate(mints)]
    slow.up.markets = {m: {**attrs(m), "price_usd": "0.5"} for m in mints[::2]}  # odd mints: no market data
    wallets = [WALLET[:-1] + c for c in "ABCDE"]

    async def run():
        async with slow.real(transport=httpx.ASGITransport(app=main.app), base_url="http://t") as c:
            return await asyncio.gather(*(c.get(f"/positions/{w}") for w in wallets))

    t = time.perf_counter()
    rs = asyncio.run(run())
    wall = time.perf_counter() - t
    assert [r.status_code for r in rs] == [200] * 5
    assert wall < 2.5
    assert slow.cg_max <= 24
    for r in rs:
        for p in r.json()["positions"]:
            if p["mint"] not in slow.up.markets:
                assert p["verdict"] != "BURN"


def test_cache_prune(monkeypatch):
    monkeypatch.setattr(coingecko, "_cache", {})
    past = time.time() - 1
    coingecko._cache.update({f"old{i}": (past, i) for i in range(coingecko.MAX_CACHE + 1)})
    coingecko.store("live", 1, 60)
    coingecko.store("new", 2, 60)
    assert set(coingecko._cache) == {"live", "new"}


def test_cache_prune_drops_soonest_expiring_half_when_all_live(monkeypatch):
    monkeypatch.setattr(coingecko, "_cache", {})
    monkeypatch.setattr(coingecko, "MAX_CACHE", 10)
    for i in range(11):
        coingecko.store(f"k{i}", i, 100 + i)
    assert len(coingecko._cache) <= 10 and "k10" in coingecko._cache and "k0" not in coingecko._cache
