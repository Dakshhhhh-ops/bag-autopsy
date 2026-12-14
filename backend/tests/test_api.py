import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import coingecko, main, net, positions
from app import solana
from app.verdict import decide, is_major

FX = Path(__file__).parent / "fixtures"
WALLET = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY"


def fx(name):
    return json.loads((FX / name).read_text())


OVERRIDE = None  # tests set this to a function returning a Response (or None to fall through)
CALLS: list[httpx.Request] = []


def handler(request: httpx.Request) -> httpx.Response:
    CALLS.append(request)
    if OVERRIDE and (r := OVERRIDE(request)) is not None:
        return r
    url = str(request.url)
    if request.method == "POST":  # Solana JSON-RPC
        program = json.loads(request.content)["params"][1]["programId"]
        return httpx.Response(200, json=fx("rpc_spl.json" if program.startswith("Tokenkeg") else "rpc_token2022.json"))
    if "/tokens/multi/" in url:
        asked = url.split("/tokens/multi/")[1].split("?")[0].split(",")
        data = [d for d in fx("cg_tokens_multi.json")["data"] if d["attributes"]["address"] in asked]
        return httpx.Response(200, json={"data": data})
    if "/pnl" in url:
        return httpx.Response(200, json=fx("cg_wallet_pnl.json"))
    if url.endswith("/info"):
        return httpx.Response(200, json=fx("cg_token_info.json"))
    return httpx.Response(404)


@pytest.fixture
def client(monkeypatch):
    real = httpx.AsyncClient
    monkeypatch.setattr(main.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setenv("CG_API_KEY", "test-placeholder")
    monkeypatch.setenv("CG_PLAN", "pro")
    monkeypatch.delenv("CG_DEMO_API_KEY", raising=False)
    monkeypatch.setattr(net, "BACKOFF", 0)
    monkeypatch.setattr(coingecko, "_pro_rejected_until", 0.0)
    monkeypatch.setattr("tests.test_api.OVERRIDE", None)
    CALLS.clear()
    coingecko._cache.clear()
    main._hits.clear()
    return TestClient(main.app)


def by_mint(data):
    return {p["mint"]: p for p in data["positions"]}


POSITION_KEYS = {"rent_lamports", "mint", "token_program", "token_account", "symbol", "name", "image", "amount", "decimals",
                 "raw_amount", "price_usd", "reserve_usd", "value_usd", "value_uncapped_usd", "cost_basis_usd",
                 "basis_source", "unrealized_pnl_usd", "gt_score", "verdict", "reasons", "frozen", "sources",
                 "basis_received_at", "basis_note", "is_native", "close_blocked_reason",
                 "exit_impact_pct", "volume_24h_usd", "last_trade_at", "health", "next_step",
                 "exit_cost_usd", "exit_source"}
SUMMARY_KEYS = {"positions", "indexed", "priced", "value_now_usd", "cost_basis_usd", "unrealized_pnl_usd",
                "dead_count", "sell_count", "rent_reclaimable_sol", "hidden_positions", "unpriced_mints",
                "basis_counts", "exit_cost_usd"}
# Added after the 11 Dec demo snapshot, which /demo serves byte for byte, so only it may lack them.
NEWER_POSITION_KEYS, NEWER_SUMMARY_KEYS = {"exit_cost_usd", "exit_source"}, {"exit_cost_usd"}


def test_response_shape(client):
    d = client.get(f"/positions/{WALLET}").json()
    assert set(d) == {"wallet", "network", "generated_at", "summary", "positions", "attribution",
                      "coingecko_plan", "warnings"}
    assert d["coingecko_plan"] == "pro" and d["warnings"] == []
    assert set(d["summary"]) == SUMMARY_KEYS
    assert d["attribution"] == {"text": "Data provided by CoinGecko API", "url": "https://www.coingecko.com/en/api"}
    for p in d["positions"]:
        assert set(p) == POSITION_KEYS
        assert p["verdict"] in {"SELL", "BURN", "KEEP", "REVIEW"} and p["reasons"]
        assert p["health"] in {"exit_ok", "thin_exit", "likely_rug", "unknown"}
        assert p["basis_source"] in {"coingecko_wallet_pnl", "airdrop_value_at_receipt",
                                  "no_buy_on_record", "unknown"}
    assert d["summary"]["positions"] == 9 and d["summary"]["indexed"] == 6
    demo = client.get("/demo").json()  # saved fixture must keep the same contract
    # Either a dated real snapshot or the bundled example, and the example must stay labelled.
    extra = {"snapshot", "captured_at", "source_call"} if demo.get("snapshot") else {"sample_data", "sample_note"}
    assert demo.get("snapshot") is True or demo.get("sample_data") is True
    assert set(demo) - extra == set(d) and extra <= set(demo)
    assert SUMMARY_KEYS - NEWER_SUMMARY_KEYS <= set(demo["summary"]) <= SUMMARY_KEYS
    assert all(POSITION_KEYS - NEWER_POSITION_KEYS <= set(p) <= POSITION_KEYS for p in demo["positions"])


def test_verdicts_end_to_end(client):
    p = by_mint(client.get(f"/positions/{WALLET}").json())
    assert p["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"]["verdict"] == "KEEP"   # BONK major
    assert p["2PGzsg8yeAXRA6i9WYztBs3YWdbr4jRbixM1oTZEArX7"]["reasons"] == ["Frozen by issuer"]
    assert p["ARsXQpTRdmQu2pQ8HeBxSXnEoWKh7TKvQsLohT4Pke5e"]["verdict"] == "BURN"   # zero balance
    assert p["4UAKiJ5pqdaSzUXbGETtjJ8s1HisznLZN2boCfBbNbUT"]["verdict"] == "BURN"   # reserve $12.5, bag $0.20
    assert p["CT4BJTcwKDa5P19Cq4uqDK8hcBwWooB2rnDyTAXvXT5K"]["verdict"] == "REVIEW"  # not indexed
    rug = p["B2GeAG8oxuoPVEHb6ZJ77p3zPMgZP2s92Nf8mqqzP9SN"]
    # a $6,900 bag in a $1,500 pool: at a loss, but selling would cost ~90% more, so REVIEW not SELL
    assert rug["verdict"] == "REVIEW" and rug["health"] == "thin_exit" and "~90% more" in rug["reasons"][0]
    # its pool had $0 volume: no buyer to sell parts to
    assert rug["reasons"][0].endswith("; no trades in the last 24h")
    assert rug["next_step"] == "no trades in the last 24 hours; check again before selling"
    moon = p["mcDJJPLYuRVqfMYsdUnMK5bg1VEFi2jP97vXM6Tpump"]
    assert moon["verdict"] == "KEEP" and moon["token_program"] == "token-2022"
    # token info is fetched for indexed, non-major, non-BURN rows worth $1+; majors and dead rows skip it
    assert moon["gt_score"] == 42.5 and moon["basis_source"] == "coingecko_wallet_pnl"
    assert p["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"]["gt_score"] is None
    info = [str(c.url) for c in calls("/info")]
    assert sorted(u.split("/tokens/")[1].split("/")[0] for u in info) == sorted([RUG, MOON])


def test_reasons_are_short_and_never_repeat(client, monkeypatch):
    for override in (None, no_transfers):
        monkeypatch.setattr("tests.test_api.OVERRIDE", override)
        for p in client.get(f"/positions/{WALLET}?fresh=1").json()["positions"]:
            assert 1 <= len(p["reasons"]) <= 2 and len(set(p["reasons"])) == len(p["reasons"]), p


def test_reserve_cap(client):
    rug = by_mint(client.get(f"/positions/{WALLET}").json())["B2GeAG8oxuoPVEHb6ZJ77p3zPMgZP2s92Nf8mqqzP9SN"]
    assert rug["value_uncapped_usd"] == pytest.approx(6900.0)  # 69M * $0.0001
    exit_value = 750 * 6900 / (6900 + 750)                      # sold into the $750 quote side of a $1,500 pool
    assert rug["value_usd"] == pytest.approx(exit_value) and rug["exit_impact_pct"] == pytest.approx(6900 / 7650 * 100)
    assert rug["cost_basis_usd"] == pytest.approx(34500.0)
    assert rug["unrealized_pnl_usd"] == pytest.approx(exit_value - 34500.0)
    assert rug["volume_24h_usd"] == 0.0 and rug["last_trade_at"] == "2025-12-06T05:46:40+00:00"


def test_devnet_path(client):
    d = client.get(f"/positions/{WALLET}?network=devnet").json()
    assert d["network"] == "devnet" and d["summary"]["indexed"] == 0
    for p in d["positions"]:
        assert p["basis_source"] == "unknown" and p["price_usd"] is None
        if p["frozen"]:
            assert p["verdict"] == "REVIEW"
        elif p["raw_amount"] != "0":
            assert p["verdict"] == "BURN" and p["reasons"] == ["Devnet test token, no market data"]
    assert d["summary"]["rent_reclaimable_sol"] > 0


def test_no_key_degrades_to_review(client, monkeypatch):
    monkeypatch.delenv("CG_API_KEY")
    d = client.get(f"/positions/{WALLET}").json()
    held = [p for p in d["positions"] if p["raw_amount"] != "0"]
    assert all(p["verdict"] == ("KEEP" if is_major(p["mint"]) else "REVIEW") for p in held)
    assert d["summary"]["priced"] == 0


def test_bad_wallet_and_rate_limit(client):
    assert client.get("/positions/not-a-wallet!").status_code in (400, 404)
    assert client.get("/positions/0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl").status_code == 400
    codes = [client.get("/demo").status_code for _ in range(main.RATE_LIMIT + 1)]
    assert codes[-1] == 429 and codes[0] == 200


def test_top_25_cap(client, monkeypatch):
    spl = fx("rpc_spl.json")
    spl["result"]["value"] = spl["result"]["value"] * 4  # 32 accounts
    monkeypatch.setattr("tests.test_api.fx", lambda n: spl if n == "rpc_spl.json" else json.loads((FX / n).read_text()))
    s = client.get(f"/positions/{WALLET}").json()["summary"]
    # 4 copies each of the empty account and the $12.5-reserve token are BURN. The empty ones sort last
    # (no value) but dead accounts past the top 25 are still shown, so every one can be cleaned up.
    assert s["positions"] == 28 and s["hidden_positions"] == 5  # 33 accounts in all
    assert s["dead_count"] == 8
    assert s["rent_reclaimable_sol"] == pytest.approx(8 * 2039280 / 1e9)


def common(**kw):
    base = dict(mint="m", raw_amount="5", frozen=False, market_checked=True, indexed=True, reserve_usd=5000.0,
                unrealized_pnl_usd=-10.0, value_uncapped_usd=100.0, impact_pct=3.8, volume_24h_usd=1e5,
                health="exit_ok")
    return decide(**{**base, **kw})


def test_verdict_rules():
    assert common()[0] == "SELL"
    assert common(unrealized_pnl_usd=0.0)[0] == "KEEP"
    assert common(unrealized_pnl_usd=None)[0] == "REVIEW"
    assert common(health="thin_exit", impact_pct=40.0)[0] == "REVIEW"  # loss, thin pool
    assert common(reserve_usd=49.0, value_uncapped_usd=0.5)[0] == "BURN"
    assert common(reserve_usd=49.0)[0] == "REVIEW"                  # a $100 bag is not dust
    assert common(reserve_usd=None, unrealized_pnl_usd=None)[0] == "REVIEW"
    assert common(indexed=False, reserve_usd=None)[0] == "REVIEW"   # never burn unknowns
    assert common(market_checked=False)[0] == "REVIEW"
    assert common(raw_amount="0", indexed=False)[0] == "BURN"       # close-only
    assert common(frozen=True, raw_amount="0")[:2] == ("REVIEW", ["Frozen by issuer"])
    assert common(mint="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")[0] == "KEEP"
    usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
    assert common(mint=usdc, market_checked=False)[0] == "KEEP"   # majors survive missing data
    assert common(mint=usdc, reserve_usd=0.0)[0] == "KEEP"        # and a bogus zero reserve
    assert common(mint=usdc, indexed=False, reserve_usd=None)[0] == "KEEP"
    assert common(mint=usdc, raw_amount="0")[0] == "BURN"         # an empty major account can still close


RUG = "B2GeAG8oxuoPVEHb6ZJ77p3zPMgZP2s92Nf8mqqzP9SN"
MOON = "mcDJJPLYuRVqfMYsdUnMK5bg1VEFi2jP97vXM6Tpump"


def calls(fragment):
    return [r for r in CALLS if fragment in str(r.url)]


def test_pnl_is_paginated(client, monkeypatch):
    monkeypatch.setattr(coingecko, "PNL_PER_PAGE", 1)
    stats = fx("cg_wallet_pnl.json")["data"]["attributes"]["token_stats"]

    def pages(req):
        if "/pnl" in str(req.url):
            page = int(req.url.params["page"])
            body = fx("cg_wallet_pnl.json")
            body["data"]["attributes"]["token_stats"] = stats[page - 1:page]
            return httpx.Response(200, json=body)
    monkeypatch.setattr("tests.test_api.OVERRIDE", pages)
    p = by_mint(client.get(f"/positions/{WALLET}").json())
    assert p[RUG]["basis_source"] == p[MOON]["basis_source"] == "coingecko_wallet_pnl"
    assert [r.url.params["page"] for r in calls("/pnl")] == ["1", "2", "3"]  # page 3 is short, so it stops


def test_pnl_page_failure_keeps_earlier_pages(client, monkeypatch):
    monkeypatch.setattr(coingecko, "PNL_PER_PAGE", 1)
    stats = fx("cg_wallet_pnl.json")["data"]["attributes"]["token_stats"]

    def pages(req):
        if "/pnl" in str(req.url):
            if req.url.params["page"] != "1":
                return httpx.Response(500)
            body = fx("cg_wallet_pnl.json")
            body["data"]["attributes"]["token_stats"] = stats[:1]
            return httpx.Response(200, json=body)
    monkeypatch.setattr("tests.test_api.OVERRIDE", pages)
    d = client.get(f"/positions/{WALLET}").json()
    p = by_mint(d)
    assert p[RUG]["basis_source"] == "coingecko_wallet_pnl" and p[MOON]["basis_source"] == "unknown"
    assert "Cost basis data incomplete right now." in d["warnings"]
    assert not calls("/transfers")  # incomplete PnL can't prove "never bought", so no airdrop lookup


def test_over_cap_mints_are_review_and_counted(client, monkeypatch):
    monkeypatch.setattr(positions, "MAX_PRICED_MINTS", 2)
    d = client.get(f"/positions/{WALLET}").json()
    assert d["summary"]["unpriced_mints"] == 5  # 7 held, unfrozen mints; majors are priced first
    p = by_mint(d)
    assert p["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"]["price_usd"] is not None
    assert p[MOON]["verdict"] == "REVIEW" and p[MOON]["reasons"][0].startswith("Not priced")
    assert len(calls("/tokens/multi/")[0].url.path.split("/multi/")[1].split(",")) == 2
    assert any("only the first 2 were priced" in w for w in d["warnings"])


def test_capped_counts_agree(client, monkeypatch):
    # the "N different tokens" warning counts held mints; shown + hidden counts every token account
    spl = fx("rpc_spl.json")
    spl["result"]["value"] = spl["result"]["value"] * 4
    monkeypatch.setattr("tests.test_api.fx", lambda n: spl if n == "rpc_spl.json" else json.loads((FX / n).read_text()))
    monkeypatch.setattr(positions, "MAX_PRICED_MINTS", 2)
    d = client.get(f"/positions/{WALLET}").json()
    s = d["summary"]
    accounts = len(spl["result"]["value"]) + len(fx("rpc_token2022.json")["result"]["value"])
    assert s["positions"] + s["hidden_positions"] == accounts and s["hidden_positions"] > 0
    warn = next(w for w in d["warnings"] if "were priced" in w)
    assert warn == f"Wallet holds {s['unpriced_mints'] + 2} different tokens with a balance; only the first 2 were priced."


def test_retries_429_from_coingecko_and_rpc(client, monkeypatch):
    seen = set()

    def once_429(req):
        kind = "rpc" if req.method == "POST" else "/tokens/multi/" if "/tokens/multi/" in str(req.url) else None
        if kind and kind not in seen:
            seen.add(kind)
            return httpx.Response(429, headers={"retry-after": "0"})
    monkeypatch.setattr("tests.test_api.OVERRIDE", once_429)
    d = client.get(f"/positions/{WALLET}").json()
    assert d["summary"]["positions"] == 9 and d["summary"]["priced"] == 6 and d["warnings"] == []
    assert len(calls("/tokens/multi/")) == 2


def test_one_failed_batch_does_not_blank_report(client, monkeypatch):
    monkeypatch.setattr(coingecko, "batch_size", lambda: 3)

    def fail_some(req):
        if "/tokens/multi/" in str(req.url) and RUG in str(req.url):
            return httpx.Response(500)
        if req.method == "POST" and json.loads(req.content)["params"][1]["programId"].startswith("Tokenz"):
            return httpx.Response(503)
    monkeypatch.setattr("tests.test_api.OVERRIDE", fail_some)
    r = client.get(f"/positions/{WALLET}")
    assert r.status_code == 200
    d = r.json()
    p = by_mint(d)
    assert MOON not in p and d["summary"]["positions"] == 8  # token-2022 call failed, SPL rows remain
    assert p["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"]["price_usd"] is not None
    assert p[RUG]["verdict"] == "REVIEW" and p[RUG]["reasons"][0].startswith("Market data unavailable")
    assert any("token-2022" in w for w in d["warnings"])
    assert any(w.startswith("Market data unavailable for") for w in d["warnings"])
    assert len([c for c in calls("/tokens/multi/") if RUG in str(c.url)]) == net.ATTEMPTS  # 5xx retried


def test_rpc_down_is_502(client, monkeypatch):
    monkeypatch.setattr("tests.test_api.OVERRIDE", lambda req: httpx.Response(503) if req.method == "POST" else None)
    assert client.get(f"/positions/{WALLET}").status_code == 502


def test_demo_key_fallback_when_pro_key_rejected(client, monkeypatch):
    monkeypatch.setenv("CG_DEMO_API_KEY", "demo-placeholder")
    monkeypatch.setattr("tests.test_api.OVERRIDE",
                        lambda req: httpx.Response(401) if req.url.host == "pro-api.coingecko.com" else None)
    d = client.get(f"/positions/{WALLET}").json()
    assert d["coingecko_plan"] == "demo" and d["summary"]["priced"] == 6
    assert all(p["basis_source"] == "unknown" for p in d["positions"])  # PnL is not on Demo
    assert "CoinGecko demo key in use: cost basis unavailable." in d["warnings"]
    demo_calls = [c for c in CALLS if c.url.host == "api.coingecko.com"]
    assert demo_calls and all(c.headers["x-cg-demo-api-key"] == "demo-placeholder" for c in demo_calls)
    assert not [c for c in demo_calls if "/pnl" in str(c.url) or "/transfers" in str(c.url)]
    multi = [c for c in demo_calls if "/tokens/multi/" in str(c.url)][0]
    assert len(multi.url.path.split("/multi/")[1].split(",")) <= 30  # Demo batch limit
    CALLS.clear()
    coingecko._cache.clear()
    client.get(f"/positions/{WALLET}")
    assert not [c for c in CALLS if c.url.host == "pro-api.coingecko.com"]  # rejection is remembered


def airdrop_routes(transfer_raw="69000000000000", candles=((1795687200, 1, 1, 1, 0.00002, 10),)):
    """RUG not in PnL (never bought), one inbound transfer, and a pool candle at receipt."""
    def route(req):
        url = str(req.url)
        if "/pnl" in url:
            body = fx("cg_wallet_pnl.json")
            body["data"]["attributes"]["token_stats"] = [t for t in body["data"]["attributes"]["token_stats"]
                                                         if t["address"] != RUG]
            return httpx.Response(200, json=body)
        if "/tokens/multi/" in url:
            asked = url.split("/tokens/multi/")[1].split("?")[0].split(",")
            data = [d for d in fx("cg_tokens_multi.json")["data"] if d["attributes"]["address"] in asked]
            for d in data:
                if d["attributes"]["address"] == RUG:
                    d["relationships"]["top_pools"]["data"] = [{"id": "solana_PooLRugxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
                                                                 "type": "pool"}]
            return httpx.Response(200, json={"data": data})
        if "/transfers" in url:
            return httpx.Response(200, json={"data": [{"id": "solana_1_tx_0_in", "type": "transfer", "attributes": {
                "block_number": 1, "tx_hash": "tx", "direction": "in", "token_address": RUG,
                "amount_raw": transfer_raw, "amount": None, "block_timestamp": "2026-11-26T07:20:30Z",
                "from_address": "someone", "to_address": WALLET, "name": "RUG", "symbol": "RUG", "decimals": 6}}],
                "meta": {"next_cursor": None}})
        if "/ohlcv/" in url:
            return httpx.Response(200, json={"data": {"id": "x", "type": "ohlcv_request_response", "attributes": {
                "ohlcv_list": [list(c) for c in candles]}}, "meta": {}})
    return route


def test_dust_skips_the_airdrop_lookup(client, monkeypatch):
    monkeypatch.setattr("tests.test_api.OVERRIDE", airdrop_routes())
    monkeypatch.setattr("app.positions.MIN_AIRDROP_VALUE_USD", 1e12)  # every row counts as dust
    rug = by_mint(client.get(f"/positions/{WALLET}").json())[RUG]
    assert rug["basis_source"] == "no_buy_on_record" and rug["basis_note"] is None and not calls("/transfers")


def test_airdrop_valued_at_receipt(client, monkeypatch):
    monkeypatch.setattr("tests.test_api.OVERRIDE", airdrop_routes())
    rug = by_mint(client.get(f"/positions/{WALLET}").json())[RUG]
    assert rug["basis_source"] == "airdrop_value_at_receipt"
    assert rug["cost_basis_usd"] == pytest.approx(69_000_000 * 0.00002)
    assert rug["basis_received_at"] == "2026-11-26T07:20:30+00:00"
    # the exit value of the bag is under what it was worth at receipt: a loss, but too thin to SELL
    assert rug["unrealized_pnl_usd"] == pytest.approx(750 * 6900 / 7650 - 1380.0) and rug["verdict"] == "REVIEW"
    t = calls("/transfers")[0].url
    assert t.path.endswith(f"/onchain/networks/solana/wallets/{WALLET}/transfers")
    assert t.params["token"] == RUG and t.params["direction"] == "in" and t.params["from"] and t.params["to"]
    o = calls("/ohlcv/")[0].url
    assert o.path.endswith("/pools/PooLRugxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx/ohlcv/minute")
    assert o.params["token"] == RUG and o.params["currency"] == "usd"
    assert o.params["before_timestamp"] == "1795677630"  # 2026-11-26T07:20:30Z
    assert not [c for c in CALLS if "/transfers" in str(c.url) and MOON in str(c.url)]  # MOON was bought


@pytest.mark.parametrize("routes", [
    airdrop_routes(transfer_raw="10000000000000"),  # receipts found cover only 10M of the 69M held
    airdrop_routes(candles=()),                     # no price data at receipt time
    airdrop_routes(candles=((1795000000, 1, 1, 1, 0.5, 1),)),  # last trade over a day before receipt
])
def test_airdrop_stays_unknown_without_data(client, monkeypatch, routes):
    monkeypatch.setattr("tests.test_api.OVERRIDE", routes)
    rug = by_mint(client.get(f"/positions/{WALLET}").json())[RUG]
    assert rug["basis_source"] == "no_buy_on_record" and rug["cost_basis_usd"] == 0.0 and rug["verdict"] == "REVIEW"
    assert rug["basis_received_at"] is None and rug["unrealized_pnl_usd"] is None


def test_pool_opened_after_receipt_uses_first_candle(client, monkeypatch):
    receipt = 1795677630
    base = airdrop_routes(candles=((receipt + 7200, 1, 1, 1, 0.00003, 10),))
    # minute candles before the receipt: none (the pool did not exist yet)
    monkeypatch.setattr("tests.test_api.OVERRIDE", lambda req: httpx.Response(200, json={"data": {"attributes": {
        "ohlcv_list": []}}}) if "/ohlcv/minute" in str(req.url) else base(req))
    rug = by_mint(client.get(f"/positions/{WALLET}").json())[RUG]
    assert rug["basis_source"] == "airdrop_value_at_receipt" and rug["basis_note"] == "found"
    assert rug["cost_basis_usd"] == pytest.approx(69_000_000 * 0.00003)
    h = calls("/ohlcv/hour")[0].url
    assert h.params["before_timestamp"] == str(receipt + 86400) and h.params["limit"] == "48"


def no_transfers(req):
    if "/transfers" in str(req.url):
        return httpx.Response(200, json={"data": [], "meta": {"next_cursor": None}})
    return airdrop_routes()(req)


def test_no_receipt_is_zero_cost_on_record(client, monkeypatch):
    monkeypatch.setattr("tests.test_api.OVERRIDE", no_transfers)
    d = client.get(f"/positions/{WALLET}").json()
    rug = by_mint(d)[RUG]
    assert rug["basis_source"] == "no_buy_on_record" and rug["cost_basis_usd"] == 0.0
    assert rug["unrealized_pnl_usd"] is None and rug["verdict"] == "REVIEW" and rug["basis_note"] == "no_receipt"
    assert not any("no buy" in r for r in rug["reasons"])  # basis_source carries it; the app's Paid line says it
    # $0 rows stay out of the hero totals: only MOON (bought) has a PnL here
    moon = by_mint(d)[MOON]
    assert moon["basis_source"] == "coingecko_wallet_pnl" and moon["basis_note"] is None
    assert d["summary"]["cost_basis_usd"] == pytest.approx(moon["cost_basis_usd"])
    assert sum(d["summary"]["basis_counts"].values()) == len(d["positions"])
    assert all(p["basis_source"] != "no_buy_on_record" or p["verdict"] in ("REVIEW", "BURN") for p in d["positions"])
    # the negative result is cached: a fresh report makes no transfer calls
    CALLS.clear()
    client.get(f"/positions/{WALLET}?fresh=1")
    assert not calls("/transfers")


def test_no_zero_cost_without_complete_pnl(client, monkeypatch):
    monkeypatch.setattr(coingecko, "PNL_PER_PAGE", 1)

    def fail_page_2(req):
        if "/pnl" in str(req.url) and req.url.params["page"] != "1":
            return httpx.Response(500)
        return airdrop_routes()(req)
    monkeypatch.setattr("tests.test_api.OVERRIDE", fail_page_2)
    d = client.get(f"/positions/{WALLET}").json()
    assert all(p["basis_source"] != "no_buy_on_record" for p in d["positions"])
    assert by_mint(d)[RUG]["basis_source"] == "unknown"


def test_airdrop_timeout_marks_rows_not_burn(client, monkeypatch):
    import time as _t
    monkeypatch.setattr(positions, "AIRDROP_TIMEOUT", 0.01)

    def slow(req):
        if "/transfers" in str(req.url):
            _t.sleep(0.05)
        return airdrop_routes()(req)
    monkeypatch.setattr("tests.test_api.OVERRIDE", slow)
    d = client.get(f"/positions/{WALLET}").json()
    rug = by_mint(d)[RUG]
    assert rug["basis_note"] == "timed_out" and rug["verdict"] != "BURN"
    assert "Some airdrop values timed out; their cost shows as unknown." in d["warnings"]


def test_timed_out_airdrop_stays_unknown_then_fills(client, monkeypatch):
    import time as _t
    monkeypatch.setattr(positions, "AIRDROP_TIMEOUT", 0.01)

    def slow(req):
        if "/transfers" in str(req.url):
            _t.sleep(0.05)
        return airdrop_routes()(req)
    monkeypatch.setattr("tests.test_api.OVERRIDE", slow)
    with client:  # one event loop, so the timed-out lookup finishes in the background
        d = client.get(f"/positions/{WALLET}").json()
        rug = by_mint(d)[RUG]
        assert rug["basis_note"] == "timed_out" and rug["basis_source"] == "unknown"  # never a $0 fallback
        assert rug["cost_basis_usd"] is None and rug["verdict"] != "BURN"
        assert "Some airdrop values timed out; their cost shows as unknown." in d["warnings"]
        assert sum(d["summary"]["basis_counts"].values()) == len(d["positions"])
        deadline = _t.time() + 5
        while positions._background and _t.time() < deadline:
            _t.sleep(0.05)
        assert not positions._background
        called = len(calls("/transfers"))
        d = client.get(f"/positions/{WALLET}").json()
        rug = by_mint(d)[RUG]
        assert rug["basis_source"] == "airdrop_value_at_receipt" and rug["cost_basis_usd"] > 0
        assert len(calls("/transfers")) == called  # served from the cache the background lookup filled
        assert sum(d["summary"]["basis_counts"].values()) == len(d["positions"])


def many_receipts(req):
    if "/transfers" in str(req.url):  # 4 receipts of 20M cover the 69M held: over MAX_RECEIPTS
        return httpx.Response(200, json={"data": [{"id": f"solana_{i}_tx_0_in", "type": "transfer", "attributes": {
            "block_number": i, "tx_hash": f"tx{i}", "direction": "in", "token_address": RUG,
            "amount_raw": "20000000000000", "amount": None, "block_timestamp": f"2026-11-2{i}T07:20:30Z",
            "from_address": "someone", "to_address": WALLET, "name": "RUG", "symbol": "RUG", "decimals": 6}}
            for i in range(1, 5)], "meta": {"next_cursor": None}})
    return airdrop_routes()(req)


@pytest.mark.parametrize("route, note", [
    (lambda req: httpx.Response(500) if "/transfers" in str(req.url) else airdrop_routes()(req), "lookup_failed"),
    (many_receipts, "too_many_receipts"),
])
def test_unsettled_airdrop_lookup_stays_unknown(client, monkeypatch, route, note):
    monkeypatch.setattr("tests.test_api.OVERRIDE", route)
    d = client.get(f"/positions/{WALLET}").json()
    rug = by_mint(d)[RUG]
    assert rug["basis_note"] == note and rug["basis_source"] == "unknown" and rug["cost_basis_usd"] is None
    assert rug["verdict"] != "BURN"
    assert sum(d["summary"]["basis_counts"].values()) == len(d["positions"])


def test_airdrop_lookback_is_bounded(client, monkeypatch):
    monkeypatch.setattr("tests.test_api.OVERRIDE", airdrop_routes(transfer_raw="1"))
    client.get(f"/positions/{WALLET}")
    assert len(calls("/transfers")) == coingecko.TRANSFER_WINDOWS


def test_token_detail(client, monkeypatch):
    d = client.get(f"/token/{MOON}").json()
    assert d["gt_score"] == 42.5 and d["mint_authority"] == "no" and d["freeze_authority"] == "no"
    assert d["reserve_usd"] == 200000.0 and d["symbol"] == "MOON" and d["is_honeypot"] == "no"
    assert d["field_sources"]["gt_score"].endswith(f"/tokens/{MOON}/info (gt_score)")
    assert d["field_sources"]["reserve_usd"].endswith("(total_reserve_in_usd)")
    assert d["attribution"]["url"] == "https://www.coingecko.com/en/api" and d["sources"]
    assert client.get("/token/0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl").status_code == 400
    unknown = "CT4BJTcwKDa5P19Cq4uqDK8hcBwWooB2rnDyTAXvXT5K"
    monkeypatch.setattr("tests.test_api.OVERRIDE", lambda req: httpx.Response(404) if "/info" in str(req.url) else None)
    assert client.get(f"/token/{unknown}").status_code == 404
    monkeypatch.delenv("CG_API_KEY")
    assert client.get(f"/token/{MOON}").status_code == 503


def test_version(client, monkeypatch):
    monkeypatch.setenv("RENDER_GIT_COMMIT", "abc123")
    assert client.get("/version").json()["git_sha"] == "abc123"
    monkeypatch.delenv("RENDER_GIT_COMMIT")
    assert client.get("/version").json()["git_sha"] is None
    assert client.get("/health").json()["coingecko_plan"] == "pro"


def test_json_log_lines():
    import logging
    rec = logging.LogRecord("bag-autopsy", logging.INFO, __file__, 1, "request", None, None)
    rec.path, rec.status = "/health", 200
    line = json.loads(main.JsonFormatter().format(rec))
    assert line["msg"] == "request" and line["path"] == "/health" and line["status"] == 200 and line["level"] == "INFO"


def test_rate_limit_keys_on_last_forwarded_hop(client):
    codes = [client.get("/demo", headers={"x-forwarded-for": f"10.0.0.{i}, 203.0.113.9"}).status_code
             for i in range(main.RATE_LIMIT + 1)]
    assert codes[-1] == 429  # rotating the spoofable first hop does not reset the bucket
    assert client.get("/demo", headers={"x-forwarded-for": "203.0.113.10"}).status_code == 200
    main._hits["198.51.100.1"] = main.deque([0.0])  # idle long ago
    client.get("/demo")
    assert "198.51.100.1" not in main._hits


def test_report_is_cached_briefly(client):
    client.get(f"/positions/{WALLET}")
    client.get(f"/positions/{WALLET}")
    assert len([c for c in CALLS if c.method == "POST"]) == 2  # one report = 2 RPC calls; the repeat is cached


def test_unparseable_account_is_skipped_not_fatal(client, monkeypatch):
    spl = fx("rpc_spl.json")
    spl["result"]["value"][0]["account"]["data"] = ["AAAA", "base64"]
    monkeypatch.setattr("tests.test_api.fx", lambda n: spl if n == "rpc_spl.json" else json.loads((FX / n).read_text()))
    d = client.get(f"/positions/{WALLET}").json()
    assert d["summary"]["positions"] == 8
    assert "1 spl-token accounts could not be read and are missing from this report." in d["warnings"]


def test_unexpected_crash_is_502_not_500(client, monkeypatch):
    async def boom(*a, **k):
        raise ZeroDivisionError
    monkeypatch.setattr(main, "build", boom)
    assert client.get(f"/positions/{WALLET}").status_code == 502


def test_rpc_key_never_logged(client, monkeypatch, caplog):
    monkeypatch.setenv("RPC_URL", "https://rpc.example.com/?api-key=placeholder-secret")
    monkeypatch.setattr("tests.test_api.OVERRIDE", lambda req: httpx.Response(503) if req.method == "POST" else None)
    with caplog.at_level("INFO"):
        assert client.get(f"/positions/{WALLET}").status_code == 502
    assert caplog.records and not any("placeholder-secret" in str(r.__dict__) for r in caplog.records)
    assert "secret" not in net.redact("Server error for url 'https://rpc.x/?api-key=secret'")


def test_close_blocked_reason_and_is_native():
    w = WALLET
    assert solana.close_blocked_reason({}, w) is None
    assert solana.close_blocked_reason({"closeAuthority": w}, w) is None
    assert solana.close_blocked_reason({"closeAuthority": "Other1111111111111111111111111111"}, w).startswith("Close authority")
    fee = {"extensions": [{"extension": "transferFeeAmount", "state": {"withheldAmount": 5}}]}
    assert solana.close_blocked_reason(fee, w).startswith("Withheld transfer fees")
    assert solana.close_blocked_reason({"extensions": [{"extension": "transferFeeAmount",
                                                        "state": {"withheldAmount": 0}}]}, w) is None
    assert solana.close_blocked_reason({"extensions": [{"extension": "confidentialTransferAccount", "state": {}}]},
                                       w).startswith("Confidential")


def test_blocked_empty_account_reports_no_rent(client, monkeypatch):
    t22 = fx("rpc_token2022.json")
    info = t22["result"]["value"][0]["account"]["data"]["parsed"]["info"]
    info["tokenAmount"]["amount"] = "0"
    info["isNative"] = False
    info["extensions"].append({"extension": "transferFeeAmount", "state": {"withheldAmount": 7}})
    monkeypatch.setattr("tests.test_api.fx",
                        lambda n: t22 if n == "rpc_token2022.json" else json.loads((FX / n).read_text()))
    d = client.get(f"/positions/{WALLET}").json()
    moon = by_mint(d)[MOON]
    assert moon["verdict"] == "BURN" and moon["close_blocked_reason"].startswith("Withheld")
    assert moon["reasons"][-1].startswith("Account cannot be closed yet") and moon["is_native"] is False
    assert d["summary"]["rent_reclaimable_sol"] == pytest.approx(2 * 2039280 / 1e9)  # MOON's 2074080 excluded


def test_health_reports_a_rejected_pro_key(client, monkeypatch):
    assert client.get("/health").json()["degraded"] == []
    monkeypatch.setattr("tests.test_api.OVERRIDE",
                        lambda req: httpx.Response(401) if "pro-api.coingecko.com" in str(req.url) else None)
    assert client.get(f"/positions/{WALLET}").status_code == 200
    h = client.get("/health")
    assert h.status_code == 200 and h.json()["ok"] is True  # Render must not restart over a key problem
    assert "coingecko_pro_rejected" in h.json()["degraded"]
    monkeypatch.setattr(coingecko, "_pro_rejected_until", 0.0)
    monkeypatch.delenv("CG_API_KEY")
    assert client.get("/health").json()["degraded"] == ["coingecko_no_key"]


def test_rejected_pro_key_logs_at_error(client, monkeypatch, caplog):
    monkeypatch.setattr("tests.test_api.OVERRIDE",
                        lambda req: httpx.Response(401) if "pro-api.coingecko.com" in str(req.url) else None)
    with caplog.at_level("INFO"):
        client.get(f"/positions/{WALLET}")
    assert any(r.levelname == "ERROR" and r.getMessage().startswith("pro key rejected") for r in caplog.records)
