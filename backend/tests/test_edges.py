"""Edge cases for the positions API: verdict table, reserve cap, devnet, validation, rate limit,
upstream failures, top-25 cap, Token-2022 and frozen accounts. No network: every call hits a MockTransport."""
import json
import time
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app import coingecko, main, net
from app.verdict import DEAD_RESERVE_USD, MAJOR_MINTS, SELLABLE_RESERVE_USD, decide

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


def attrs(mint, price="1.0", reserve="100000.0", symbol="TKN"):
    return {"address": mint, "symbol": symbol, "name": symbol, "price_usd": price,
            "total_reserve_in_usd": reserve, "image_url": "missing.png"}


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

def v(**kw):
    base = dict(mint="m", raw_amount="5", frozen=False, market_checked=True, indexed=True,
                reserve_usd=5000.0, unrealized_pnl_usd=-10.0)
    return decide(**{**base, **kw})


@pytest.mark.parametrize("kw, verdict, reason_start", [
    (dict(frozen=True), "REVIEW", "Frozen by issuer"),
    (dict(frozen=True, raw_amount="0", market_checked=False, indexed=False), "REVIEW", "Frozen by issuer"),
    (dict(frozen=True, mint=USDC), "REVIEW", "Frozen by issuer"),
    (dict(raw_amount="0"), "BURN", "Empty account"),
    (dict(raw_amount="0", market_checked=False, indexed=False, reserve_usd=None), "BURN", "Empty account"),
    (dict(raw_amount="0", mint=USDC), "BURN", "Empty account"),
    (dict(market_checked=False), "REVIEW", "Market data unavailable"),
    (dict(market_checked=False, indexed=False, reserve_usd=None), "REVIEW", "Market data unavailable"),
    (dict(indexed=False, reserve_usd=None), "REVIEW", "Not indexed by CoinGecko"),
    (dict(indexed=False, reserve_usd=1.0), "REVIEW", "Not indexed by CoinGecko"),  # never burn unknowns
    (dict(reserve_usd=0.0), "BURN", "Pool reserve is $0.00"),
    (dict(reserve_usd=DEAD_RESERVE_USD - 0.01), "BURN", "Pool reserve is $49.99"),
    (dict(reserve_usd=12.5, unrealized_pnl_usd=999.0), "BURN", "Pool reserve is $12.50"),
    (dict(reserve_usd=DEAD_RESERVE_USD, unrealized_pnl_usd=-1.0), "REVIEW", "At a loss of $1.00 but"),
    (dict(mint=USDC), "KEEP", "Major token (USDC)"),
    (dict(mint=WSOL, unrealized_pnl_usd=None, reserve_usd=None), "KEEP", "Major token (Wrapped SOL)"),
    (dict(unrealized_pnl_usd=None), "REVIEW", "Cost basis unknown"),
    (dict(unrealized_pnl_usd=0.0), "KEEP", "About break-even"),
    (dict(unrealized_pnl_usd=-0.004), "KEEP", "About break-even"),
    (dict(unrealized_pnl_usd=-0.01), "SELL", "At a loss of $0.01"),
    (dict(unrealized_pnl_usd=0.01), "KEEP", "In profit by $0.01"),
    (dict(unrealized_pnl_usd=1234.5), "KEEP", "In profit by $1,234.50"),
    (dict(reserve_usd=SELLABLE_RESERVE_USD), "SELL", "At a loss of $10.00"),
    (dict(reserve_usd=1e30), "SELL", "At a loss of $10.00"),
    (dict(reserve_usd=SELLABLE_RESERVE_USD - 0.01), "REVIEW", "At a loss of $10.00 but the pool is too thin"),
    (dict(reserve_usd=None), "REVIEW", "At a loss of $10.00 but the pool is too thin"),
])
def test_verdict_table(kw, verdict, reason_start):
    got, reasons = v(**kw)
    assert got == verdict
    assert reasons and reasons[0].startswith(reason_start)


def test_sell_warns_when_the_bag_outweighs_the_pool():
    assert v(reserve_usd=1500.0, value_uncapped_usd=6900.0)[1][1].startswith("Pool reserve $1,500 is thin")
    assert v(reserve_usd=1500.0, value_uncapped_usd=700.0)[1][1].endswith("deep enough to exit")


def test_sell_gives_two_reasons():
    assert v(reserve_usd=2500.0)[1] == ["At a loss of $10.00", "Pool reserve $2,500 is deep enough to exit"]


def test_huge_raw_amount_parses():
    assert v(raw_amount=str(2**64 - 1))[0] == "SELL"


@pytest.mark.parametrize("mint", list(MAJOR_MINTS))
def test_majors_stay_keep_whatever_the_market_data(mint):
    assert v(mint=mint, market_checked=False)[0] == "KEEP"
    assert v(mint=mint, indexed=False, reserve_usd=None)[0] == "KEEP"
    assert v(mint=mint, reserve_usd=1.0)[0] == "KEEP"   # odd reserve data never burns a major


# ---------------------------------------------------------------- reserve cap

@pytest.mark.parametrize("amount, decimals, price, reserve, value, uncapped", [
    ("5000000", 6, "2.0", None, 10.0, 10.0),            # no reserve: uncapped value
    ("5000000", 6, "2.0", "0", 0.0, 10.0),              # zero reserve caps to 0
    ("5000000", 6, "2.0", "1e30", 10.0, 10.0),          # huge reserve does not cap
    (str(2**64 - 1), 0, "1e10", "1000", 1000.0, (2**64 - 1) * 1e10),  # huge bag capped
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
    if reserve == "0":
        assert p["verdict"] == "BURN"


def test_cap_flows_into_pnl_and_summary(up, api):
    mint = "CapMint111111111111111111111111111111111111"
    up.spl = [acct("A1", mint, amount="1000000000", decimals=6)]  # 1000 tokens
    up.markets = {mint: attrs(mint, price="10", reserve="2000")}  # 10000 uncapped, 2000 capped
    up.pnl = {mint: {"average_buy_price_usd": "20", "total_buy_count": 3}}
    d = get(api)
    p = rows(d)["A1"]
    assert p["value_usd"] == 2000.0 and p["cost_basis_usd"] == pytest.approx(20000.0)
    assert p["unrealized_pnl_usd"] == pytest.approx(-18000.0) and p["verdict"] == "SELL"
    assert d["summary"]["value_now_usd"] == pytest.approx(2000.0)


def test_basis_ignored_without_buys(up, api):
    mint = "AirMint111111111111111111111111111111111111"
    up.spl = [acct("A1", mint)]
    up.markets = {mint: attrs(mint)}
    up.pnl = {mint: {"average_buy_price_usd": "5", "total_buy_count": 0}}
    p = rows(get(api))["A1"]
    assert p["cost_basis_usd"] is None and p["basis_source"] == "unknown" and p["verdict"] == "REVIEW"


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
    assert api.get(f"/positions/{WALLET}?network=testnet").status_code == 422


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
    assert p["reasons"] == ["Cost basis unknown, so profit or loss cannot be judged"]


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
    up.markets = {"M1": attrs("M1", reserve="5000")}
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
    assert up.cg_urls() == []


def test_rpc_non_json_is_502(up, api):
    up.rpc = lambda req: httpx.Response(200, text="<html>bad gateway</html>")
    assert api.get(f"/positions/{WALLET}").status_code == 502


def test_demo_falls_back_to_fixture_when_rpc_fails(up, api, monkeypatch):
    monkeypatch.setenv("DEMO_WALLET", WALLET)
    up.rpc = lambda req: httpx.Response(503)
    d = api.get("/demo").json()
    assert d["sample_data"] is True and d["positions"]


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
    assert d["summary"]["value_now_usd"] == pytest.approx(5 + 4 + 3 + 2 + 1 + 10 * 0.5)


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
    assert p["Fee"]["decimals"] == 9 and p["Fee"]["value_usd"] == pytest.approx(0.246913578)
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
    assert s["value_now_usd"] == pytest.approx(2.0) and s["unrealized_pnl_usd"] == pytest.approx(-1.0)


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
