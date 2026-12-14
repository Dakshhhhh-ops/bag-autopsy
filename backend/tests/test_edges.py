"""Edge cases for the positions API: verdict table, reserve cap, devnet, validation, rate limit,
upstream failures, top-25 cap, Token-2022 and frozen accounts. No network: every call hits a MockTransport."""
import json
import time
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app import coingecko, main, net
from app.verdict import MAJOR_MINTS, decide, exit_math, health

WALLET = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY"
USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
WSOL = "So11111111111111111111111111111111111111112"
SPL = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
T22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"


def acct(pubkey, mint, amount="1000000", decimals=6, state="initialized", lamports=2039280, extensions=None):
    info = {"isNative": mint == WSOL, "mint": mint, "owner": WALLET, "state": state,
            "tokenAmount": {"amount": amount, "decimals": decimals, "uiAmountString": amount}}
    if extensions is not None:
        info["extensions"] = extensions
    return {"pubkey": pubkey, "account": {"lamports": lamports, "executable": False, "space": 165,
                                          "data": {"parsed": {"info": info, "type": "account"}, "space": 165}}}


def attrs(mint, price="1.0", reserve="100000.0", symbol="TKN", volume=None, **extra):
    out = {"address": mint, "symbol": symbol, "name": symbol, "price_usd": price,
           "total_reserve_in_usd": reserve, "image_url": "missing.png", **extra}
    if volume is not None:
        out["volume_usd"] = {"h24": volume}
    return out


class Upstream:
    """Scriptable fake for Solana RPC and CoinGecko. Set fields, then call the API."""

    def __init__(self):
        self.spl, self.t22 = [], []
        self.markets = {}       # mint -> attributes
        self.pnl = {}           # mint -> token_stats entry
        self.rpc = None         # callable(request) -> Response, overrides the default
        self.cg = None          # callable(request) -> Response | None, overrides CoinGecko
        self.requests = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        url = str(request.url)
        if request.method == "POST":
            if self.rpc:
                return self.rpc(request)
            program = json.loads(request.content)["params"][1]["programId"]
            value = self.spl if program == SPL else self.t22
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": {"value": value}})
        if self.cg:
            r = self.cg(request)
            if r is not None:
                return r
        if "/tokens/multi/" in url:
            asked = url.split("/tokens/multi/")[1].split("?")[0].split(",")
            return httpx.Response(200, json={"data": [{"attributes": self.markets[m]} for m in asked
                                                      if m in self.markets]})
        if "/pnl" in url:
            stats = [{"network": "solana", "address": m, **s} for m, s in self.pnl.items()]
            return httpx.Response(200, json={"data": {"attributes": {"token_stats": stats}}})
        if url.endswith("/info"):
            return httpx.Response(200, json={"data": {"attributes": {"gt_score": 10.0}}})
        return httpx.Response(404)

    def cg_urls(self):
        return [str(r.url) for r in self.requests if "coingecko" in str(r.url)]


@pytest.fixture
def up(monkeypatch):
    u = Upstream()
    real = httpx.AsyncClient
    monkeypatch.setattr(main.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(u), **kw))
    monkeypatch.setenv("CG_API_KEY", "test-placeholder")
    monkeypatch.setenv("CG_PLAN", "pro")  # wallet PnL is pro-only
    monkeypatch.delenv("CG_DEMO_API_KEY", raising=False)
    monkeypatch.delenv("DEMO_WALLET", raising=False)
    monkeypatch.setattr(net, "BACKOFF", 0)
    monkeypatch.setattr(coingecko, "_pro_rejected_until", 0.0)
    coingecko._cache.clear()
    main._hits.clear()
    return u


@pytest.fixture
def api(up):
    return TestClient(main.app, raise_server_exceptions=False)


def get(api, network="mainnet"):
    r = api.get(f"/positions/{WALLET}?network={network}")
    assert r.status_code == 200, r.text
    return r.json()


def rows(data):
    return {p["token_account"]: p for p in data["positions"]}


# ---------------------------------------------------------------- verdict rule table

def j(info=None, days=None, **kw):
    """Run health() then decide() on market inputs, as build() does. Returns (verdict, reasons, next, health)."""
    base = dict(mint="m", raw_amount="5", frozen=False, market_checked=True, indexed=True, reserve_usd=1_000_000.0,
                unrealized_pnl_usd=-10.0, value_uncapped_usd=100.0, volume_24h_usd=1_000_000.0)
    kw = {**base, **kw}
    _, impact = exit_math(kw["value_uncapped_usd"], kw["reserve_usd"])
    h, signals = health(v=kw["value_uncapped_usd"], reserve=kw["reserve_usd"], impact_pct=impact,
                        volume_24h=kw["volume_24h_usd"], days_since_trade=days, info=info)
    return (*decide(**kw, impact_pct=impact, health=h, rug_signals=signals), h)


def v(**kw):
    return j(**kw)[:2]


HONEYPOT = {"is_honeypot": "yes", "gt_score": 12}
# v giving ~2% and ~40% impact on a $1M reserve ($500k quote side)
V2, V40 = 0.02 * 500_000 / 0.98, 0.4 * 500_000 / 0.6

CASES = [  # (name, kwargs, verdict, health or None, reason_start)
    ("frozen", dict(frozen=True), "REVIEW", None, "Frozen by issuer"),
    ("frozen empty unchecked", dict(frozen=True, raw_amount="0", market_checked=False, indexed=False),
     "REVIEW", None, "Frozen by issuer"),
    ("frozen major", dict(frozen=True, mint=USDC), "REVIEW", None, "Frozen by issuer"),
    ("frozen honeypot", dict(frozen=True, info=HONEYPOT), "REVIEW", "likely_rug", "Frozen by issuer"),
    ("empty", dict(raw_amount="0"), "BURN", None, "Empty account"),
    ("empty unchecked", dict(raw_amount="0", market_checked=False, indexed=False, reserve_usd=None),
     "BURN", None, "Empty account"),
    ("empty major", dict(raw_amount="0", mint=USDC), "BURN", None, "Empty account"),
    ("unchecked", dict(market_checked=False), "REVIEW", None, "Market data unavailable"),
    ("not indexed", dict(indexed=False, reserve_usd=None), "REVIEW", None, "Not indexed by CoinGecko"),
    ("not indexed tiny reserve", dict(indexed=False, reserve_usd=1.0, value_uncapped_usd=0.01),
     "REVIEW", None, "Not indexed by CoinGecko"),  # never burn unknowns
    ("position NFT", dict(indexed=False, reserve_usd=None, decimals=0, amount=1),
     "REVIEW", None, "Looks like an NFT or LP position"),
    ("USDC, R 0, no info", dict(mint=USDC, reserve_usd=0.0, unrealized_pnl_usd=None), "KEEP", None, "Major token (USDC)"),
    ("WSOL no data", dict(mint=WSOL, unrealized_pnl_usd=None, reserve_usd=None), "KEEP", None, "Major token (Wrapped SOL)"),
    # DEAD needs every guard: reserve < $50, bag < $1, no coin listing, not stable-like
    ("AURA-like", dict(reserve_usd=41.0, value_uncapped_usd=0.32, price_usd=0.0004, symbol="AURA"),
     "BURN", None, "Pool reserve $41.00"),
    ("zero reserve dust", dict(reserve_usd=0.0, value_uncapped_usd=0.0), "BURN", None, "Pool reserve $0.00"),
    ("profit on dead pool", dict(reserve_usd=12.5, value_uncapped_usd=0.5, unrealized_pnl_usd=999.0),
     "BURN", None, "Pool reserve $12.50"),
    ("raUSDC-like", dict(reserve_usd=0.69, value_uncapped_usd=50.0, price_usd=1.0, symbol="raUSDC",
                         volume_24h_usd=None, unrealized_pnl_usd=None), "REVIEW", "thin_exit", "Thin exit"),
    ("stable-like dust", dict(reserve_usd=0.69, value_uncapped_usd=0.5, price_usd=1.0, symbol="X"),
     "REVIEW", None, "Thin exit"),
    ("USD symbol dust", dict(reserve_usd=0.69, value_uncapped_usd=0.5, price_usd=0.5, symbol="sUSDe"),
     "REVIEW", None, "Thin exit"),
    ("coin listed", dict(reserve_usd=10.0, value_uncapped_usd=20.0, coin_id="some-coin"), "REVIEW", None, "Thin exit"),
    ("coin listed dust", dict(reserve_usd=10.0, value_uncapped_usd=0.5, coin_id="some-coin"), "REVIEW", None, "Thin exit"),
    ("reserve 45 bag 30", dict(reserve_usd=45.0, value_uncapped_usd=30.0), "REVIEW", None, "Thin exit"),
    ("reserve 45 no price", dict(reserve_usd=45.0, value_uncapped_usd=None), "REVIEW", None, "Thin exit"),
    ("honeypot 2%", dict(value_uncapped_usd=V2, info=HONEYPOT), "SELL", "likely_rug", "Rug signals: CoinGecko flags"),
    ("honeypot 40%", dict(value_uncapped_usd=V40, info=HONEYPOT), "REVIEW", "likely_rug", "Likely rug: CoinGecko flags"),
    ("honeypot under $1", dict(value_uncapped_usd=0.5, info=HONEYPOT), "REVIEW", "likely_rug", "Likely rug"),
    ("stale 30d", dict(reserve_usd=500.0, value_uncapped_usd=50.0, days=30), "REVIEW", "likely_rug",
     "Likely rug: no trade in 30 days, pool $500"),
    ("no volume small pool", dict(reserve_usd=900.0, value_uncapped_usd=5.0, volume_24h_usd=0.0),
     "SELL", "likely_rug", "Rug signals: $0 traded in 24h, pool $900"),
    ("mint authority low score", dict(value_uncapped_usd=V2, info={"mint_authority": "yes", "gt_score": 10}),
     "SELL", "likely_rug", "Rug signals: issuer can still mint, GT score 10"),
    ("mint authority ok score", dict(info={"mint_authority": "yes", "gt_score": 60}), "SELL", "exit_ok", "At a loss"),
    ("no cost exit_ok", dict(value_uncapped_usd=8000.0, volume_24h_usd=200_000.0, unrealized_pnl_usd=None),
     "REVIEW", "exit_ok", "Exit possible: $8,000 into $1,000,000 pool, ~1.6% impact; $200,000 traded in 24h"),
    ("no cost thin", dict(reserve_usd=20_000.0, value_uncapped_usd=15_800.0, unrealized_pnl_usd=None),
     "REVIEW", "thin_exit", "Thin exit: selling $15,800 would move price ~61%"),
    ("no cost low volume", dict(value_uncapped_usd=8000.0, volume_24h_usd=100.0, unrealized_pnl_usd=None),
     "REVIEW", "thin_exit", "Thin exit: selling $8,000 would move price ~1.6%; only $100.00 traded"),
    ("no cost unknown", dict(volume_24h_usd=None, unrealized_pnl_usd=None), "REVIEW", "unknown", "Cost basis unknown"),
    ("break-even", dict(unrealized_pnl_usd=0.0), "KEEP", "exit_ok", "About break-even"),
    ("rounds to break-even", dict(unrealized_pnl_usd=-0.004), "KEEP", "exit_ok", "About break-even"),
    ("profit", dict(unrealized_pnl_usd=1234.5), "KEEP", "exit_ok", "In profit by $1,234.50"),
    ("profit thin", dict(unrealized_pnl_usd=5.0, reserve_usd=20_000.0, value_uncapped_usd=15_800.0),
     "KEEP", "thin_exit", "In profit by $5.00"),
    ("loss exit_ok", dict(unrealized_pnl_usd=-0.01), "SELL", "exit_ok", "At a loss of $0.01"),
    ("loss thin", dict(reserve_usd=20_000.0, value_uncapped_usd=15_800.0), "REVIEW", "thin_exit",
     "At a loss of $10.00; selling would cost ~61% more"),
    ("loss no volume data", dict(volume_24h_usd=None), "REVIEW", "unknown",
     "At a loss of $10.00; selling would cost under 0.1% more"),
    ("loss no reserve", dict(reserve_usd=None), "REVIEW", "unknown", "At a loss of $10.00; market depth unknown"),
]


@pytest.mark.parametrize("name, kw, verdict, health_, reason_start", CASES, ids=[c[0] for c in CASES])
def test_verdict_table(name, kw, verdict, health_, reason_start):
    got, reasons, nxt, h = j(**kw)
    assert got == verdict
    assert reasons and reasons[0].startswith(reason_start), reasons
    if health_:
        assert h == health_


# Rules 6-12 read the market, so every reason list there carries numbers.
MARKET_CASES = [c for c in CASES if c[2] != "KEEP" and not c[4].startswith(
    ("Frozen", "Empty", "Market data", "Not indexed", "Looks like", "Cost basis unknown"))]


@pytest.mark.parametrize("name, kw, verdict, health_, reason_start", MARKET_CASES, ids=[c[0] for c in MARKET_CASES])
def test_market_reasons_have_numbers(name, kw, verdict, health_, reason_start):
    _, reasons, nxt, _ = j(**kw)
    assert 1 <= len(reasons) <= 2 and any(ch.isdigit() for ch in "".join(reasons)), reasons
    assert nxt


def test_next_steps():
    assert j(frozen=True)[2] == "Nothing can be done from this wallet; often a blacklist or scam."
    assert j(value_uncapped_usd=8000.0, volume_24h_usd=200_000.0, unrealized_pnl_usd=None)[2] == \
        "decide hold or sell; cost not on record"
    assert j(reserve_usd=20_000.0, value_uncapped_usd=15_800.0, unrealized_pnl_usd=None)[2] == "sell in parts"
    assert j(indexed=False, decimals=0, amount=1)[2] == "withdraw it in the DEX that issued it"
    assert j(reserve_usd=0.69, value_uncapped_usd=50.0, price_usd=1.0)[2] == "check the issuer's redeem or bridge page"


@pytest.mark.parametrize("value, reserve, has, lacks", [
    (481e6, 40_000.0, "bag is bigger than the $40,000 pool can pay; selling it all would move price", "$481"),
    (8000.0, 1e6, "selling $8,000 would move price ~1.6%", "bigger than"),
])
def test_thin_exit_never_quotes_a_bag_bigger_than_the_pool(value, reserve, has, lacks):
    got, reasons, _, h = j(reserve_usd=reserve, value_uncapped_usd=value, volume_24h_usd=100.0, unrealized_pnl_usd=None)
    assert (got, h) == ("REVIEW", "thin_exit")
    assert has in reasons[0] and lacks not in reasons[0], reasons


@pytest.mark.parametrize("pnl", [None, -10.0])
def test_thin_exit_with_no_trades_does_not_say_sell_in_parts(pnl):
    kw = dict(reserve_usd=14_000.0, value_uncapped_usd=5000.0, unrealized_pnl_usd=pnl)
    got, reasons, nxt, h = j(**kw, volume_24h_usd=0.0)
    assert (got, h) == ("REVIEW", "thin_exit")  # a $14k pool with no volume is not a rug
    assert reasons[0].endswith("; no trades in the last 24h") and "$0.00 traded" not in reasons[0]
    assert "check again" in nxt
    got, reasons, nxt, _ = j(**kw, volume_24h_usd=500.0)
    assert got == "REVIEW" and nxt == "sell in parts"


def test_exit_math():
    assert exit_math(500.0, 1000.0) == (250.0, 50.0)  # v = R/2: half the price gone, R/4 back
    assert exit_math(None, 1000.0) == (None, None)
    assert exit_math(10.0, None) == (10.0, None)      # no reserve: spot value, impact unknown
    assert exit_math(10.0, 0.0) == (0.0, 100.0)
    assert exit_math(0.0, 0.0) == (0.0, None)
    ev, impact = exit_math(10.0, 1e30)
    assert ev == pytest.approx(10.0) and impact == pytest.approx(0.0)


def test_health_missing_data_is_unknown_never_worse():
    assert health(v=None, reserve=None, impact_pct=None, volume_24h=None, days_since_trade=None, info=None) == \
        ("unknown", [])
    # a big stale pool is not a rug: staleness and zero volume only count under $1000 of reserve
    assert health(v=10.0, reserve=5000.0, impact_pct=0.4, volume_24h=0.0, days_since_trade=400, info={})[0] == \
        "thin_exit"
    assert health(v=10.0, reserve=500.0, impact_pct=3.8, volume_24h=None, days_since_trade=None,
                  info={"is_honeypot": "unknown", "mint_authority": "yes"})[0] == "unknown"


def test_huge_raw_amount_parses():
    assert v(raw_amount=str(2**64 - 1))[0] == "SELL"


@pytest.mark.parametrize("mint", list(MAJOR_MINTS))
def test_majors_stay_keep_whatever_the_market_data(mint):
    assert v(mint=mint, market_checked=False)[0] == "KEEP"
    assert v(mint=mint, indexed=False, reserve_usd=None)[0] == "KEEP"
    assert v(mint=mint, reserve_usd=1.0, value_uncapped_usd=0.01)[0] == "KEEP"   # odd reserve data never burns a major
    assert v(mint=mint, info=HONEYPOT, value_uncapped_usd=V2)[0] == "KEEP"      # nor sells one


# ---------------------------------------------------------------- exit value (what selling the bag returns)

@pytest.mark.parametrize("amount, decimals, price, reserve, value, uncapped", [
    ("5000000", 6, "2.0", None, 10.0, 10.0),            # no reserve: uncapped value
    ("5000000", 6, "2.0", "0", 0.0, 10.0),              # zero reserve: nothing comes back
    ("5000000", 6, "2.0", "1e30", 10.0, 10.0),          # huge reserve: spot value
    ("5000000", 6, "2.0", "20", 5.0, 10.0),             # v = R/2: R/4 back
    (str(2**64 - 1), 0, "1e10", "1000", 500.0, (2**64 - 1) * 1e10),  # huge bag: at most the quote side
    ("5000000", 6, None, "1000", None, None),           # no price: no value at all
    ("5000000", 6, "garbage", "1000", None, None),      # unparsable price treated as missing
])
def test_reserve_cap(up, api, amount, decimals, price, reserve, value, uncapped):
    mint = "CapMint111111111111111111111111111111111111"
    up.spl = [acct("A1", mint, amount=amount, decimals=decimals)]
    up.markets = {mint: attrs(mint, price=price, reserve=reserve)}
    p = rows(get(api))["A1"]
    assert p["value_usd"] == (None if value is None else pytest.approx(value))
    assert p["value_uncapped_usd"] == (None if uncapped is None else pytest.approx(uncapped))
    if reserve in ("0", "20"):
        assert p["verdict"] == "REVIEW" and p["health"] == "thin_exit"  # a $10 bag is not dust: never BURN


def test_cap_flows_into_pnl_and_summary(up, api):
    mint = "CapMint111111111111111111111111111111111111"
    up.spl = [acct("A1", mint, amount="1000000000", decimals=6)]  # 1000 tokens
    up.markets = {mint: attrs(mint, price="10", reserve="2000")}  # 10000 spot, 1000 quote side
    up.pnl = {mint: {"average_buy_price_usd": "20", "total_buy_count": 3}}
    d = get(api)
    p = rows(d)["A1"]
    exit_value = 1000 * 10000 / 11000
    assert p["value_usd"] == pytest.approx(exit_value) and p["cost_basis_usd"] == pytest.approx(20000.0)
    assert p["exit_impact_pct"] == pytest.approx(10000 / 11000 * 100)
    assert p["unrealized_pnl_usd"] == pytest.approx(exit_value - 20000) and p["verdict"] == "REVIEW"
    assert p["health"] == "thin_exit" and "% more" in p["reasons"][0]
    assert d["summary"]["value_now_usd"] == pytest.approx(exit_value)


def test_basis_ignored_without_buys(up, api):
    mint = "AirMint111111111111111111111111111111111111"
    up.spl = [acct("A1", mint)]
    up.markets = {mint: attrs(mint)}
    up.pnl = {mint: {"average_buy_price_usd": "5", "total_buy_count": 0}}
    p = rows(get(api))["A1"]
    # avg buy price is ignored without buys: complete PnL with no buy is $0 on record, PnL and verdict untouched
    assert p["cost_basis_usd"] == 0.0 and p["basis_source"] == "no_buy_on_record" and p["verdict"] == "REVIEW"
    assert p["unrealized_pnl_usd"] is None


# ---------------------------------------------------------------- devnet

def test_devnet_never_calls_coingecko_and_uses_devnet_rpc(up, api, monkeypatch):
    monkeypatch.setenv("DEVNET_RPC_URL", "https://devnet.rpc.test")
    up.spl = [acct("Full", "M1"), acct("Empty", "M2", amount="0"), acct("Ice", "M3", state="frozen"),
              acct("Wrapped", WSOL, amount="5000", decimals=9)]
    d = get(api, "devnet")
    assert up.cg_urls() == []
    assert {r.url.host for r in up.requests} == {"devnet.rpc.test"}
    p = rows(d)
    assert p["Full"]["verdict"] == "BURN" and p["Full"]["reasons"] == ["Devnet test token, no market data"]
    assert p["Empty"]["verdict"] == "BURN" and p["Empty"]["reasons"][0].startswith("Empty account")
    assert p["Ice"]["verdict"] == "REVIEW" and p["Ice"]["frozen"] is True
    assert p["Full"]["sources"] == [{"label": "Solscan (devnet)",
                                     "url": "https://solscan.io/account/Full?cluster=devnet"}]
    # three burnable rows (Full, Empty, Wrapped), frozen excluded from the rent total
    assert d["summary"]["dead_count"] == 3
    assert d["summary"]["rent_reclaimable_sol"] == pytest.approx(3 * 2039280 / 1e9)


def test_mainnet_uses_mainnet_rpc_and_token_links(up, api, monkeypatch):
    monkeypatch.setenv("RPC_URL", "https://main.rpc.test")
    up.spl = [acct("A1", "M1")]
    p = rows(get(api))["A1"]
    assert all(r.url.host == "main.rpc.test" for r in up.requests if r.method == "POST")
    assert [s["url"] for s in p["sources"]] == ["https://www.geckoterminal.com/solana/tokens/M1",
                                                "https://solscan.io/token/M1"]


def test_unknown_network_rejected(api):
    r = api.get(f"/positions/{WALLET}?network=testnet")
    assert r.status_code == 422
    assert r.json() == {"detail": "Bad parameter: network (network must be mainnet or devnet)"}


# ---------------------------------------------------------------- wallet validation

@pytest.mark.parametrize("wallet", [
    WALLET[:31],                       # too short
    WALLET + "abc",                    # 47 chars, too long
    "0" * 44,                          # 0 is not base58
    "O" * 44, "I" * 44, "l" * 44,      # O, I, l are not base58
    WALLET[:-1] + "-",
    WALLET[:-1] + "%20",               # space
    "%2E%2E%2F%2E%2E%2Fetc%2Fpasswd",  # ../../etc/passwd, encoded
    "..%2F..%2F..%2Fhealth",
    "..",
    WALLET[:-1] + "%00",
])
def test_invalid_wallets_never_reach_rpc(up, api, wallet):
    r = api.get(f"/positions/{wallet}")
    assert r.status_code in (400, 404, 422)
    assert up.requests == []


def test_raw_path_traversal_is_not_served(up, api):
    r = api.get("/positions/../../etc/passwd")
    assert r.status_code == 404 and up.requests == []


def test_trailing_newline_rejected(up, api):
    r = api.get(f"/positions/{WALLET}%0A")
    assert r.status_code == 400 and up.requests == []


# ---------------------------------------------------------------- rate limit

class Clock:
    def __init__(self, t=1_000_000.0):
        self.t = t

    def __call__(self):
        return self.t


def test_rate_limit_window_resets(api, monkeypatch):
    clock = Clock()
    monkeypatch.setattr(main, "time", SimpleNamespace(time=clock, perf_counter=time.perf_counter))
    for _ in range(main.RATE_LIMIT):
        assert api.get("/demo").status_code == 200
    assert api.get("/demo").status_code == 429
    clock.t += 30
    assert api.get("/demo").status_code == 429       # still inside the window
    clock.t += 30                                     # exactly 60s after the first hit: still counted
    assert api.get("/demo").status_code == 429
    clock.t += 0.001
    assert api.get("/demo").status_code == 200        # oldest hits expired
    assert api.get("/health").status_code == 200      # health is never limited


def test_rate_limit_is_per_client_ip(api, monkeypatch):
    monkeypatch.setattr(main, "time", SimpleNamespace(time=Clock(), perf_counter=time.perf_counter))
    for _ in range(main.RATE_LIMIT):
        api.get("/demo", headers={"x-forwarded-for": "1.1.1.1"})
    # the last hop (added by the proxy) is the client; earlier hops are ignored
    assert api.get("/demo", headers={"x-forwarded-for": "6.6.6.6, 1.1.1.1"}).status_code == 429
    assert api.get("/demo", headers={"x-forwarded-for": "1.1.1.1, 2.2.2.2"}).status_code == 200


def test_rejected_requests_do_not_extend_the_window(api, monkeypatch):
    clock = Clock()
    monkeypatch.setattr(main, "time", SimpleNamespace(time=clock, perf_counter=time.perf_counter))
    for _ in range(main.RATE_LIMIT):
        api.get("/demo")
    for _ in range(5):
        clock.t += 10
        assert api.get("/demo").status_code == 429
    clock.t += 10.001
    assert api.get("/demo").status_code == 200


def test_rate_limit_not_bypassed_by_spoofed_forwarded_for(api, monkeypatch):
    monkeypatch.setattr(main, "time", SimpleNamespace(time=Clock(), perf_counter=time.perf_counter))
    codes = [api.get("/demo", headers={"x-forwarded-for": f"9.9.9.{i}, 203.0.113.7"}).status_code
             for i in range(main.RATE_LIMIT + 5)]
    assert codes[-1] == 429


# ---------------------------------------------------------------- CoinGecko failures degrade to REVIEW

@pytest.mark.parametrize("status", [401, 429, 500, 503])
def test_coingecko_errors_degrade_to_review(up, api, status):
    up.spl = [acct("Held", "M1"), acct("Empty", "M2", amount="0"), acct("Ice", "M3", state="frozen")]
    up.markets = {"M1": attrs("M1")}
    up.cg = lambda req: httpx.Response(status, json={"status": {"error_code": status}})
    d = get(api)
    p = rows(d)
    assert p["Held"]["verdict"] == "REVIEW"
    assert p["Held"]["reasons"] == ["Market data unavailable right now, so no call is made"]
    assert p["Held"]["price_usd"] is None and p["Held"]["gt_score"] is None
    assert p["Empty"]["verdict"] == "BURN" and p["Ice"]["verdict"] == "REVIEW"
    assert d["summary"]["priced"] == 0 and d["summary"]["cost_basis_usd"] is None


def test_coingecko_timeout_degrades_to_review(up, api):
    up.spl = [acct("Held", "M1")]

    def boom(req):
        raise httpx.ReadTimeout("slow", request=req)
    up.cg = boom
    assert rows(get(api))["Held"]["verdict"] == "REVIEW"


def test_only_pnl_endpoint_failing_keeps_prices(up, api):
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1", price="3", reserve="5000")}
    up.cg = lambda req: httpx.Response(403) if "/pnl" in str(req.url) else None
    p = rows(get(api))["Held"]
    assert p["price_usd"] == 3.0 and p["basis_source"] == "unknown" and p["verdict"] == "REVIEW"
    assert p["reasons"] == ["Cost basis unknown, so profit or loss cannot be judged", "Market depth unknown"]


def test_failed_market_lookup_is_not_cached(up, api):
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1")}
    up.cg = lambda req: httpx.Response(429) if "/tokens/multi/" in str(req.url) else None
    assert rows(get(api))["Held"]["price_usd"] is None
    up.cg = None
    assert rows(get(api))["Held"]["price_usd"] == 1.0


def test_complete_report_is_cached(up, api):
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1")}
    get(api)
    n = len(up.requests)
    get(api)
    assert len(up.requests) == n


def test_fresh_skips_the_report_cache(up, api):
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1")}
    get(api)
    n = len(up.requests)
    assert api.get(f"/positions/{WALLET}?fresh=1").status_code == 200
    assert len(up.requests) > n


def test_buy_count_sent_as_a_string_still_counts(up, api):
    mint = "StrMint111111111111111111111111111111111111"
    up.spl = [acct("A1", mint)]
    up.markets = {mint: attrs(mint)}
    up.pnl = {mint: {"average_buy_price_usd": "5", "total_buy_count": "3"}}
    p = rows(get(api))["A1"]
    assert p["basis_source"] == "coingecko_wallet_pnl" and p["cost_basis_usd"] is not None


def test_failed_pnl_lookup_is_not_cached(up, api):
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1", reserve="5000", volume="100000")}
    up.pnl = {"M1": {"average_buy_price_usd": "5", "total_buy_count": 1}}
    up.cg = lambda req: httpx.Response(429) if "/pnl" in str(req.url) else None
    assert rows(get(api))["Held"]["verdict"] == "REVIEW"
    up.cg = None
    assert rows(get(api))["Held"]["verdict"] == "SELL"


def test_coingecko_html_200_degrades_to_review(up, api):
    up.spl = [acct("Held", "M1")]
    up.cg = lambda req: httpx.Response(200, text="<html>Just a moment...</html>")
    assert rows(get(api))["Held"]["verdict"] == "REVIEW"


# ---------------------------------------------------------------- RPC failures -> 502

def _raise(exc):
    def f(req):
        raise exc("rpc down", request=req)
    return f


@pytest.mark.parametrize("rpc", [
    lambda req: httpx.Response(500, text="oops"),
    lambda req: httpx.Response(429, text="slow down"),
    lambda req: httpx.Response(200, json={"jsonrpc": "2.0", "id": 1,
                                          "error": {"code": -32602, "message": "Invalid param"}}),
    _raise(httpx.ConnectError),
    _raise(httpx.ReadTimeout),
])
def test_rpc_failure_is_502(up, api, rpc):
    up.rpc = rpc
    r = api.get(f"/positions/{WALLET}")
    assert r.status_code == 502
    assert r.json() == {"detail": "Solana RPC unavailable, try again shortly"}
    # Wallet PnL runs alongside the RPC read (speed), so exactly that one page is spent; nothing else
    # (markets, info, transfers, OHLCV), and the page is cached so a retry does not pay for it again.
    assert [u.split("?")[0].rsplit("/", 1)[-1] for u in up.cg_urls()] == ["pnl"]


def test_rpc_non_json_is_502(up, api):
    up.rpc = lambda req: httpx.Response(200, text="<html>bad gateway</html>")
    assert api.get(f"/positions/{WALLET}").status_code == 502


# ---------------------------------------------------------------- top-25 cap and ordering

def test_top_25_ordering_and_ties(up, api):
    priced = [acct(f"P{i}", f"PM{i}") for i in range(5)]           # distinct values 5..1
    ties = [acct(f"T{i}", "TIE") for i in range(10)]                # same mint, same value
    zero = [acct(f"Z{i}", "ZERO") for i in range(3)]                # price 0 -> value 0
    unpriced = [acct(f"U{i}", f"UM{i}") for i in range(12)]         # value None
    up.spl = unpriced[:6] + ties[:5] + zero + priced + ties[5:] + unpriced[6:]
    up.markets = {f"PM{i}": attrs(f"PM{i}", price=str(5 - i)) for i in range(5)}
    up.markets["TIE"] = attrs("TIE", price="0.5")
    up.markets["ZERO"] = attrs("ZERO", price="0")
    d = get(api)
    order = [p["token_account"] for p in d["positions"]]
    assert len(order) == 25 and d["summary"]["positions"] == 25 and d["summary"]["hidden_positions"] == 5
    assert order[:5] == [f"P{i}" for i in range(5)]
    assert order[5:15] == [f"T{i}" for i in range(10)]    # ties keep RPC order (stable sort)
    assert order[15:18] == ["Z0", "Z1", "Z2"]             # $0 ranks above unknown value
    assert order[18:] == [f"U{i}" for i in range(7)]      # unknowns last, RPC order, rest dropped
    # exit value sits a hair under spot on a $100k pool
    assert d["summary"]["value_now_usd"] == pytest.approx(5 + 4 + 3 + 2 + 1 + 10 * 0.5, rel=1e-3)


def test_tie_mint_priced_once(up, api):
    up.spl = [acct(f"T{i}", "TIE") for i in range(4)]
    up.markets = {"TIE": attrs("TIE")}
    get(api)
    multi = [u for u in up.cg_urls() if "/tokens/multi/" in u]
    assert len(multi) == 1 and multi[0].split("/tokens/multi/")[1].split("?")[0] == "TIE"


def test_exactly_25_is_not_trimmed(up, api):
    up.spl = [acct(f"A{i}", f"M{i}") for i in range(25)]
    assert get(api)["summary"]["positions"] == 25


# ---------------------------------------------------------------- Token-2022 and frozen

def test_token_2022_with_extensions(up, api):
    up.t22 = [
        acct("Fee", "T22Fee", amount="123456789", decimals=9, lamports=2157600, extensions=[
            {"extension": "transferFeeAmount", "state": {"withheldAmount": 42}},
            {"extension": "immutableOwner"},
            {"extension": "cpiGuard", "state": {"lockCpi": False}},
        ]),
        acct("Ice", "T22Frozen", state="frozen", extensions=[{"extension": "immutableOwner"}]),
        acct("Bare", "T22Bare", amount="0", extensions=[]),
    ]
    up.markets = {"T22Fee": attrs("T22Fee", price="2", reserve="100")}
    d = get(api)
    p = rows(d)
    assert all(x["token_program"] == "token-2022" for x in p.values())
    assert p["Fee"]["amount"] == pytest.approx(0.123456789) and p["Fee"]["raw_amount"] == "123456789"
    assert p["Fee"]["decimals"] == 9 and p["Fee"]["value_usd"] == pytest.approx(exit_math(0.246913578, 100)[0])
    assert p["Ice"]["frozen"] is True and p["Ice"]["verdict"] == "REVIEW"
    assert p["Bare"]["verdict"] == "BURN"
    assert d["summary"]["rent_reclaimable_sol"] == pytest.approx(2039280 / 1e9)  # only Bare is BURN


def test_frozen_accounts_are_never_priced_or_burned(up, api):
    up.spl = [acct("Ice", "Cold", state="frozen"), acct("IceEmpty", "Cold2", amount="0", state="frozen")]
    up.markets = {"Cold": attrs("Cold", reserve="1")}   # would be BURN if it were not frozen
    d = get(api)
    assert not [u for u in up.cg_urls() if "/tokens/multi/" in u]
    for p in d["positions"]:
        assert p["verdict"] == "REVIEW" and p["reasons"] == ["Frozen by issuer"]
    assert d["summary"]["dead_count"] == 0 and d["summary"]["rent_reclaimable_sol"] == 0


def test_wsol_rows(up, api):
    up.spl = [acct("Wrapped", WSOL, amount="2000000000", decimals=9), acct("WrappedEmpty", WSOL, amount="0")]
    up.markets = {WSOL: attrs(WSOL, price="150", reserve="900000000")}
    p = rows(get(api))
    assert p["Wrapped"]["verdict"] == "KEEP" and p["Wrapped"]["value_usd"] == pytest.approx(300.0)
    assert p["WrappedEmpty"]["verdict"] == "BURN"   # close-only, returns rent


def test_backend_majors_cover_every_app_major():
    """The app refuses to burn or sell its majors; the backend must never call one SELL or BURN."""
    import re
    from pathlib import Path
    src = (Path(__file__).parents[2] / "app" / "lib" / "majors.ts").read_text(encoding="utf-8")
    block = src[src.index("MAJOR_MINTS"):src.index("])")]
    app_mints = set(re.findall(r"'([1-9A-HJ-NP-Za-km-z]{32,44})'", block)) | {
        "So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"}
    from app.verdict import MAJOR_MINTS
    assert app_mints - set(MAJOR_MINTS) == set()


def test_summary_cost_only_counts_rows_with_a_known_value(up, api):
    """A bought token with no price has a cost but no value; adding its cost would show a loss the PnL never had."""
    priced, unpriced = "PricedMint11111111111111111111111111111111", "NoPriceMint1111111111111111111111111111111"
    up.spl = [acct("A1", priced), acct("A2", unpriced)]
    up.markets = {priced: attrs(priced, price="2.0"), unpriced: attrs(unpriced, price=None)}
    up.pnl = {m: {"average_buy_price_usd": "3", "total_buy_count": 1} for m in (priced, unpriced)}
    s = get(api)["summary"]
    assert s["cost_basis_usd"] == pytest.approx(3.0)  # 1 token x $3, only the priced row
    assert s["value_now_usd"] == pytest.approx(2.0, rel=1e-3) and s["unrealized_pnl_usd"] == pytest.approx(-1.0, rel=1e-3)


def test_bought_tokens_are_priced_before_the_cap(up, api, monkeypatch):
    """With the pricing cap hit, the token the wallet bought is priced, not the airdropped spam ahead of it."""
    monkeypatch.setattr("app.positions.MAX_PRICED_MINTS", 1)
    spam, bought = "AaaSpam1111111111111111111111111111111111", "ZzzBought111111111111111111111111111111111"
    up.spl = [acct("S1", spam), acct("B1", bought)]
    up.markets = {spam: attrs(spam), bought: attrs(bought, price="2.0")}
    up.pnl = {bought: {"average_buy_price_usd": "3", "total_buy_count": 1}}
    p = rows(get(api))
    assert p["B1"]["price_usd"] == 2.0 and p["B1"]["basis_source"] == "coingecko_wallet_pnl"
    assert p["S1"]["price_usd"] is None and p["S1"]["verdict"] == "REVIEW"


# ---------------------------------------------------------------- market health in build()

def test_build_reads_token_info_for_health(up, api):
    hp, flaky, dust = "HoneyMint11111111111111111111111111111111", "FlakyMint1111111111111111111111111111111", "DustMint"
    up.spl = [acct("Hp", hp, amount="10000000000"), acct("Fl", flaky), acct("Du", dust),
              acct("Usdc", USDC), acct("Ice", "IceMint", state="frozen")]
    up.markets = {hp: attrs(hp, reserve="1000000", volume="500000"),   # $10k bag, ~2% impact
                  flaky: attrs(flaky, price="5", reserve="200"),        # $5 bag in a $200 pool
                  dust: attrs(dust, price="0.5"), USDC: attrs(USDC, reserve="0")}

    def info(req):
        url = str(req.url)
        if url.endswith("/info"):
            if flaky in url:
                return httpx.Response(500)
            return httpx.Response(200, json={"data": {"attributes": {"gt_score": 12.0, "is_honeypot": "yes"}}})
    up.cg = info
    p = rows(get(api))
    asked = sorted(u.split("/tokens/")[1].split("/")[0] for u in up.cg_urls() if u.endswith("/info"))
    assert asked == sorted([hp] + [flaky] * net.ATTEMPTS)  # no info for majors, frozen rows or bags under $1
    h = p["Hp"]
    assert h["verdict"] == "SELL" and h["health"] == "likely_rug" and h["gt_score"] == 12.0
    assert h["reasons"][0].startswith("Rug signals: CoinGecko flags it as a honeypot") and "~2.0%" in h["reasons"][1]
    assert h["exit_impact_pct"] == pytest.approx(10000 / 510000 * 100) and h["volume_24h_usd"] == 500000.0 and h["next_step"]
    f = p["Fl"]  # info failed: health computed without it, never BURN
    assert f["verdict"] == "REVIEW" and f["gt_score"] is None and f["health"] == "unknown"
    assert p["Usdc"]["verdict"] == "KEEP" and p["Du"]["gt_score"] is None


def test_token_info_lookups_are_capped(up, api, monkeypatch):
    monkeypatch.setattr("app.positions.MAX_INFO_LOOKUPS", 2)
    mints = [f"Mint{i}" for i in range(5)]
    up.spl = [acct(f"A{i}", m, amount="5000000") for i, m in enumerate(mints)]
    up.markets = {m: attrs(m) for m in mints}
    get(api)
    assert len([u for u in up.cg_urls() if u.endswith("/info")]) == 2


# ---------------------------------------------------------------- basis on bought tokens only, exit cost

W = "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ"


def test_basis_covers_only_bought_tokens(up, api):
    up.spl = [acct("A1", W, amount="367146000000", decimals=6)]  # 367,146 W held
    up.markets = {W: attrs(W, price="0.05", reserve="10000000")}
    up.pnl = {W: {"average_buy_price_usd": "0.146", "total_buy_count": 4,
                  "total_buy_token_amount": "66101", "total_sell_token_amount": "0"}}
    d = get(api)
    p = rows(d)["A1"]
    assert p["cost_basis_usd"] == pytest.approx(66101 * 0.146) and round(p["cost_basis_usd"]) == 9651
    assert p["basis_note"] == "partly_received" and p["basis_source"] == "coingecko_wallet_pnl"
    assert p["unrealized_pnl_usd"] == pytest.approx(p["value_usd"] * 66101 / 367146 - 66101 * 0.146)
    assert d["summary"]["cost_basis_usd"] == pytest.approx(p["cost_basis_usd"])


def test_basis_raw_unit_counts_are_scaled(up, api):
    up.spl = [acct("A1", W, amount="367146000000", decimals=6)]
    up.markets = {W: attrs(W, price="0.05", reserve="10000000")}
    up.pnl = {W: {"average_buy_price_usd": "0.146", "total_buy_count": 4,
                  "total_buy_token_amount": "66101000000", "total_sell_token_amount": "0"}}  # raw units
    assert rows(get(api))["A1"]["cost_basis_usd"] == pytest.approx(66101 * 0.146)


def test_basis_all_bought_tokens_sold_is_unknown(up, api):
    up.spl = [acct("A1", W, amount="1000000000", decimals=6)]
    up.markets = {W: attrs(W)}
    up.pnl = {W: {"average_buy_price_usd": "2", "total_buy_count": 2,
                  "total_buy_token_amount": "500", "total_sell_token_amount": "500"}}
    p = rows(get(api))["A1"]
    assert p["cost_basis_usd"] is None and p["basis_note"] == "bought_tokens_sold"
    assert p["unrealized_pnl_usd"] is None and p["verdict"] == "REVIEW" and p["basis_source"] == "unknown"


def test_basis_without_amount_fields_is_unchanged(up, api):
    up.spl = [acct("A1", W, amount="1000000000", decimals=6)]  # 1000 tokens
    up.markets = {W: attrs(W, price="1.0", reserve="100000.0")}
    up.pnl = {W: {"average_buy_price_usd": "2", "total_buy_count": 2}}
    p = rows(get(api))["A1"]
    assert p["cost_basis_usd"] == pytest.approx(2000.0) and p["basis_note"] is None
    assert p["unrealized_pnl_usd"] == pytest.approx(p["value_usd"] - 2000.0)


def test_exit_cost_on_rows_and_summary(up, api):
    up.spl = [acct("A1", "M1", amount="1000000000"), acct("A2", "M2", amount="1000000000")]
    up.markets = {"M1": attrs("M1", price="10", reserve="2000"), "M2": attrs("M2", price=None, reserve="2000")}
    up.pnl = {"M1": {"average_buy_price_usd": "20", "total_buy_count": 3}}
    d = get(api)
    p, q = rows(d)["A1"], rows(d)["A2"]
    assert p["exit_cost_usd"] == pytest.approx(10000 - 1000 * 10000 / 11000)
    assert p["exit_source"] == "pool_estimate"
    assert q["exit_cost_usd"] is None  # price unknown
    assert d["summary"]["exit_cost_usd"] == pytest.approx(p["exit_cost_usd"])



@pytest.mark.parametrize("share", [1.0, 0.5])
def test_exit_cost_scaled_to_the_bought_share(share):
    from app.positions import _pnl
    # NOAH-like row: tiny pool, so the spot value is far above what selling returns.
    row = {"value_usd": 811.67, "value_uncapped_usd": 63500.88, "exit_source": "pool_estimate",
           "basis_source": "coingecko_wallet_pnl", "cost_basis_usd": 4587.77 * share}
    _pnl(row, share)
    assert row["exit_cost_usd"] == pytest.approx(62689.21 * share)
    assert row["unrealized_pnl_usd"] == pytest.approx(811.67 * share - 4587.77 * share)


def test_partly_received_exit_cost_covers_the_bought_part(up, api):
    up.spl = [acct("A1", W, amount="367146000000", decimals=6)]
    up.markets = {W: attrs(W, price="0.05", reserve="1000")}
    up.pnl = {W: {"average_buy_price_usd": "0.146", "total_buy_count": 4,
                  "total_buy_token_amount": "66101", "total_sell_token_amount": "0"}}
    p = rows(get(api))["A1"]
    assert p["exit_cost_usd"] == pytest.approx((p["value_uncapped_usd"] - p["value_usd"]) * 66101 / 367146)


def test_no_basis_row_adds_no_exit_cost(up, api):
    up.spl = [acct("A1", "M1", amount="1000000000"), acct("A2", "M2", amount="1000000000")]
    up.markets = {"M1": attrs("M1", price="10", reserve="200000"), "M2": attrs("M2", price="10", reserve="2000")}
    up.pnl = {"M1": {"average_buy_price_usd": "20", "total_buy_count": 3}}  # M2: never bought
    d = get(api)
    assert rows(d)["A2"]["unrealized_pnl_usd"] is None
    assert d["summary"]["exit_cost_usd"] == pytest.approx(rows(d)["A1"]["exit_cost_usd"])


def test_summary_exit_cost_never_exceeds_the_loss(up, api):
    up.spl = [acct("A1", "M1", amount="1000000000")]  # 1000 tokens at $10 into a $2000 pool
    up.markets = {"M1": attrs("M1", price="10", reserve="2000")}
    up.pnl = {"M1": {"average_buy_price_usd": "1.8", "total_buy_count": 1}}
    d = get(api)
    p, s = rows(d)["A1"], d["summary"]
    assert p["exit_cost_usd"] > -p["unrealized_pnl_usd"] > 0  # the row's gap alone is bigger than the loss
    assert s["exit_cost_usd"] == pytest.approx(abs(s["unrealized_pnl_usd"]))


def test_summary_exit_cost_counts_each_rows_own_loss_only(up, api):
    up.spl = [acct("A1", "M1", amount="1000000000"),  # thin pool, at a loss: its whole loss is the pool
              acct("A2", "M2", amount="1000000000"),  # thin pool, in profit: adds nothing
              acct("A3", "M3", amount="1000000000")]  # deep pool, price loss: adds ~nothing
    up.markets = {"M1": attrs("M1", price="10", reserve="2000"), "M2": attrs("M2", price="10", reserve="2000"),
                  "M3": attrs("M3", price="1", reserve="1000000000")}
    up.pnl = {"M1": {"average_buy_price_usd": "1.8", "total_buy_count": 1},
              "M2": {"average_buy_price_usd": "0.1", "total_buy_count": 1},
              "M3": {"average_buy_price_usd": "10", "total_buy_count": 1}}
    d = get(api)
    r, s = rows(d), d["summary"]
    assert r["A2"]["unrealized_pnl_usd"] > 0 and r["A2"]["exit_cost_usd"] > 0
    want = sum(min(r[k]["exit_cost_usd"], max(0.0, -r[k]["unrealized_pnl_usd"])) for k in ("A1", "A2", "A3"))
    assert want == pytest.approx(-r["A1"]["unrealized_pnl_usd"], rel=0.01)
    assert s["exit_cost_usd"] == pytest.approx(want)
    assert s["exit_cost_usd"] < abs(s["unrealized_pnl_usd"])  # not just the loss cap



def test_summary_exit_cost_is_zero_when_the_wallet_is_in_profit(up, api):
    # A thin pool on a bag in profit: nothing was "lost", so the headline must not claim a cost.
    up.spl = [acct("A2", "M2", amount="1000000000")]
    up.markets = {"M2": attrs("M2", price="10", reserve="2000")}
    up.pnl = {"M2": {"average_buy_price_usd": "0.1", "total_buy_count": 1}}
    s = get(api)["summary"]
    assert s["unrealized_pnl_usd"] > 0
    assert s["exit_cost_usd"] == 0.0

@pytest.mark.parametrize("decimals", [2, 0])
def test_basis_low_decimals_is_not_read_as_raw(up, api, decimals):
    # Bought 100, sent 50 away: the 50 left are all bought, not 1 token after a raw-units division.
    up.spl = [acct("A1", W, amount=str(50 * 10 ** decimals), decimals=decimals)]
    up.markets = {W: attrs(W)}
    up.pnl = {W: {"average_buy_price_usd": "2", "total_buy_count": 1,
                  "total_buy_token_amount": "100", "total_sell_token_amount": "0"}}
    p = rows(get(api))["A1"]
    assert p["cost_basis_usd"] == pytest.approx(100.0) and p["basis_note"] is None


# ---------------------------------------------------------------- Jupiter quotes

def _jup(out="900000000", status=200):
    def cg(request):
        if "api.jup.ag" in str(request.url):
            return httpx.Response(status, json={"outAmount": out} if status == 200 else {})
        return None
    return cg


def _bags(up, n=1):
    up.spl = [acct(f"A{i}", f"M{i}", amount=str((1000 + i) * 10**6)) for i in range(n)]  # ~$1000 each
    up.markets = {f"M{i}": attrs(f"M{i}") for i in range(n)}


def jup_calls(up):
    return [r for r in up.requests if "api.jup.ag" in str(r.url)]


def test_jupiter_quote_sets_the_exit_value(up, api, monkeypatch):
    monkeypatch.setenv("JUP_API_KEY", "test-placeholder")
    _bags(up)
    up.cg = _jup()
    p = rows(get(api))["A0"]
    assert p["exit_source"] == "jupiter_quote" and p["value_usd"] == pytest.approx(900.0)
    assert p["exit_impact_pct"] == pytest.approx((1 - 900 / 1000) * 100)
    assert p["exit_cost_usd"] == pytest.approx(100.0)
    (c,) = jup_calls(up)
    assert c.headers["x-api-key"] == "test-placeholder" and c.url.params["outputMint"] == USDC
    assert c.url.params["amount"] == "1000000000" and c.url.params["slippageBps"] == "100"


def test_no_jupiter_key_makes_no_calls(up, api):
    _bags(up)
    up.cg = _jup()
    p = rows(get(api))["A0"]
    assert not jup_calls(up) and p["exit_source"] == "pool_estimate"


@pytest.mark.parametrize("status", [429, 500])
def test_jupiter_error_keeps_the_estimate(up, api, monkeypatch, status):
    monkeypatch.setenv("JUP_API_KEY", "test-placeholder")
    _bags(up)
    up.cg = _jup(status=status)
    p = rows(get(api))["A0"]
    assert p["exit_source"] == "pool_estimate" and p["value_usd"] == pytest.approx(exit_math(1000.0, 100000.0)[0])


def test_jupiter_timeout_keeps_the_estimate(up, api, monkeypatch):
    import asyncio
    from app import positions
    monkeypatch.setenv("JUP_API_KEY", "test-placeholder")
    monkeypatch.setattr(positions, "QUOTE_TIMEOUT", 0.05)
    _bags(up)

    async def slow():
        await asyncio.sleep(1)
        return httpx.Response(200, json={"outAmount": "900000000"})
    up.cg = lambda r: slow() if "api.jup.ag" in str(r.url) else None
    r = api.get(f"/positions/{WALLET}")
    assert r.status_code == 200 and rows(r.json())["A0"]["exit_source"] == "pool_estimate"


def test_jupiter_quotes_capped_and_cached(up, api, monkeypatch):
    monkeypatch.setenv("JUP_API_KEY", "test-placeholder")
    _bags(up, n=8)
    up.cg = _jup()
    d = get(api)
    assert len(jup_calls(up)) == 3  # MAX_QUOTES
    quoted = {p["mint"] for p in d["positions"] if p["exit_source"] == "jupiter_quote"}
    assert quoted == {f"M{i}" for i in range(5, 8)}  # the 3 biggest by spot value
    up.requests.clear()
    assert api.get(f"/positions/{WALLET}?fresh=1").status_code == 200
    assert not jup_calls(up)  # within 120 s: served from the quote cache


# ---------------------------------------------------------------- majors at a loss

def test_major_at_a_big_loss_says_so_and_stays_keep():
    verdict, reasons, _ = decide(mint=USDC, raw_amount="5", frozen=False, market_checked=True, indexed=True,
                                 reserve_usd=1e9, unrealized_pnl_usd=-6512.0)
    assert verdict == "KEEP" and reasons == ["Major token (USDC)",
                                             "Down $6,512 vs your buys; majors are never auto-sold"]
    verdict, reasons, _ = decide(mint=USDC, raw_amount="5", frozen=False, market_checked=True, indexed=True,
                                 reserve_usd=1e9, unrealized_pnl_usd=-50.0)
    assert verdict == "KEEP" and reasons == ["Major token (USDC)"]
