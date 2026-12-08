import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import coingecko, main
from app.verdict import decide

FX = Path(__file__).parent / "fixtures"
WALLET = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY"


def fx(name):
    return json.loads((FX / name).read_text())


def handler(request: httpx.Request) -> httpx.Response:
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
    monkeypatch.setenv("CG_PLAN", "demo")
    coingecko._cache.clear()
    main._hits.clear()
    return TestClient(main.app)


def by_mint(data):
    return {p["mint"]: p for p in data["positions"]}


POSITION_KEYS = {"mint", "token_program", "token_account", "symbol", "name", "image", "amount", "decimals",
                 "raw_amount", "price_usd", "reserve_usd", "value_usd", "value_uncapped_usd", "cost_basis_usd",
                 "basis_source", "unrealized_pnl_usd", "gt_score", "verdict", "reasons", "frozen", "sources"}
SUMMARY_KEYS = {"positions", "indexed", "priced", "value_now_usd", "cost_basis_usd", "unrealized_pnl_usd",
                "dead_count", "sell_count", "rent_reclaimable_sol"}


def test_response_shape(client):
    d = client.get(f"/positions/{WALLET}").json()
    assert set(d) == {"wallet", "network", "generated_at", "summary", "positions", "attribution"}
    assert set(d["summary"]) == SUMMARY_KEYS
    assert d["attribution"] == {"text": "Data provided by CoinGecko API", "url": "https://www.coingecko.com/en/api"}
    for p in d["positions"]:
        assert set(p) == POSITION_KEYS
        assert p["verdict"] in {"SELL", "BURN", "KEEP", "REVIEW"} and p["reasons"]
        assert p["basis_source"] in {"coingecko_wallet_pnl", "airdrop_value_at_receipt", "unknown"}
    assert d["summary"]["positions"] == 9 and d["summary"]["indexed"] == 6
    demo = client.get("/demo").json()  # saved fixture must keep the same contract
    assert demo.get("sample_data") is True  # fixture prices are samples, must stay labelled
    assert set(demo) - {"sample_data", "sample_note"} == set(d) and set(demo["summary"]) == SUMMARY_KEYS
    assert all(set(p) == POSITION_KEYS for p in demo["positions"])


def test_verdicts_end_to_end(client):
    p = by_mint(client.get(f"/positions/{WALLET}").json())
    assert p["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"]["verdict"] == "KEEP"   # BONK major
    assert p["2PGzsg8yeAXRA6i9WYztBs3YWdbr4jRbixM1oTZEArX7"]["reasons"] == ["Frozen by issuer"]
    assert p["ARsXQpTRdmQu2pQ8HeBxSXnEoWKh7TKvQsLohT4Pke5e"]["verdict"] == "BURN"   # zero balance
    assert p["4UAKiJ5pqdaSzUXbGETtjJ8s1HisznLZN2boCfBbNbUT"]["verdict"] == "BURN"   # reserve $12.5
    assert p["CT4BJTcwKDa5P19Cq4uqDK8hcBwWooB2rnDyTAXvXT5K"]["verdict"] == "REVIEW"  # not indexed
    assert p["B2GeAG8oxuoPVEHb6ZJ77p3zPMgZP2s92Nf8mqqzP9SN"]["verdict"] == "SELL"
    moon = p["mcDJJPLYuRVqfMYsdUnMK5bg1VEFi2jP97vXM6Tpump"]
    assert moon["verdict"] == "KEEP" and moon["token_program"] == "token-2022"
    assert moon["gt_score"] == 42.5 and moon["basis_source"] == "coingecko_wallet_pnl"


def test_reserve_cap(client):
    rug = by_mint(client.get(f"/positions/{WALLET}").json())["B2GeAG8oxuoPVEHb6ZJ77p3zPMgZP2s92Nf8mqqzP9SN"]
    assert rug["value_uncapped_usd"] == pytest.approx(6900.0)  # 69M * $0.0001
    assert rug["value_usd"] == 1500.0                           # capped at pool reserve
    assert rug["cost_basis_usd"] == pytest.approx(34500.0)
    assert rug["unrealized_pnl_usd"] == pytest.approx(1500.0 - 34500.0)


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
    assert all(p["verdict"] == "REVIEW" for p in held)
    assert d["summary"]["priced"] == 0


def test_bad_wallet_and_rate_limit(client):
    assert client.get("/positions/not-a-wallet!").status_code in (400, 404)
    assert client.get("/positions/0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl").status_code == 400
    codes = [client.get("/demo").status_code for _ in range(31)]
    assert codes[-1] == 429 and codes[0] == 200


def test_top_25_cap(client, monkeypatch):
    spl = fx("rpc_spl.json")
    spl["result"]["value"] = spl["result"]["value"] * 4  # 32 accounts
    monkeypatch.setattr("tests.test_api.fx", lambda n: spl if n == "rpc_spl.json" else json.loads((FX / n).read_text()))
    assert client.get(f"/positions/{WALLET}").json()["summary"]["positions"] == 25


def common(**kw):
    base = dict(mint="m", raw_amount="5", frozen=False, market_checked=True, indexed=True,
                reserve_usd=5000.0, unrealized_pnl_usd=-10.0)
    return decide(**{**base, **kw})


def test_verdict_rules():
    assert common()[0] == "SELL"
    assert common(unrealized_pnl_usd=0.0)[0] == "KEEP"
    assert common(unrealized_pnl_usd=None)[0] == "REVIEW"
    assert common(reserve_usd=500.0)[0] == "REVIEW"                 # loss, thin pool
    assert common(reserve_usd=49.0)[0] == "BURN"
    assert common(reserve_usd=None, unrealized_pnl_usd=None)[0] == "REVIEW"
    assert common(indexed=False, reserve_usd=None)[0] == "REVIEW"   # never burn unknowns
    assert common(market_checked=False)[0] == "REVIEW"
    assert common(raw_amount="0", indexed=False)[0] == "BURN"       # close-only
    assert common(frozen=True, raw_amount="0") == ("REVIEW", ["Frozen by issuer"])
    assert common(mint="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")[0] == "KEEP"
