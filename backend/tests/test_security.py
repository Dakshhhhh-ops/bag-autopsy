"""Cost guards, rate-limit keying, image URL allowlist and wallet masking in logs."""
import json
import logging
import time
from types import SimpleNamespace

import httpx
import pytest

from app import main, positions
from tests.test_edges import WALLET, acct, api, attrs, rows, up  # noqa: F401  (fixtures)


class Clock:
    def __init__(self):
        self.t = 1_000_000.0

    def __call__(self):
        return self.t


@pytest.fixture
def frozen_clock(monkeypatch):
    monkeypatch.setattr(main, "time", SimpleNamespace(time=Clock(), perf_counter=time.perf_counter))


def test_fresh_costs_five_hits(up, api, frozen_clock):
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1")}
    assert main.RATE_LIMIT == 60  # the default when RATE_LIMIT_PER_MIN is unset
    codes = [api.get(f"/positions/{WALLET}?fresh=1").status_code for _ in range(13)]
    assert codes == [200] * 12 + [429]  # 12 x 5 = the 60/min budget


def test_fresh_retry_after_is_when_five_slots_free(up, api, monkeypatch):
    # Old bug: Retry-After counted down to the oldest hit only, which frees 1 slot; a fresh call needs 5.
    clock = Clock()
    monkeypatch.setattr(main, "time", SimpleNamespace(time=clock, perf_counter=time.perf_counter))
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1")}
    for _ in range(5):  # 5 normal hits, one a second
        assert api.get("/demo").status_code == 200
        clock.t += 1
    for _ in range(11):  # 11 fresh = 55 more: the bucket is full
        assert api.get(f"/positions/{WALLET}?fresh=1").status_code == 200
    r = api.get(f"/positions/{WALLET}?fresh=1")
    wait = int(r.headers["retry-after"])
    assert r.status_code == 429 and wait == 60  # the 5th-oldest hit leaves after 59 s (strictly), the oldest after 55
    clock.t += wait - 1
    r = api.get(f"/positions/{WALLET}?fresh=1")
    assert r.status_code == 429 and r.headers["retry-after"] == "1"
    clock.t += 1
    assert api.get(f"/positions/{WALLET}?fresh=1").status_code == 200


def test_fresh_only_retry_after_is_honest(up, api, monkeypatch):
    clock = Clock()
    monkeypatch.setattr(main, "time", SimpleNamespace(time=clock, perf_counter=time.perf_counter))
    up.spl = [acct("Held", "M1")]
    up.markets = {"M1": attrs("M1")}
    for _ in range(12):  # 12 x 5 = the whole budget, 2.5 s apart
        assert api.get(f"/positions/{WALLET}?fresh=1").status_code == 200
        clock.t += 2.5
    r = api.get(f"/positions/{WALLET}?fresh=1")
    wait = int(r.headers["retry-after"])
    assert r.status_code == 429 and wait >= 1
    clock.t += wait - 1
    assert api.get(f"/positions/{WALLET}?fresh=1").status_code == 429
    clock.t += 1
    assert api.get(f"/positions/{WALLET}?fresh=1").status_code == 200


def test_normal_calls_still_get_the_full_budget(up, api, frozen_clock):
    codes = [api.get("/demo").status_code for _ in range(main.RATE_LIMIT + 1)]
    assert codes == [200] * main.RATE_LIMIT + [429]


def test_spoofed_first_hop_behind_cloudflare_keys_on_the_edge(api, frozen_clock, caplog, monkeypatch):
    # "attacker-spoof, client, cf-edge": we keep the LAST hop (the edge the proxy saw), never the first.
    # All clients behind one edge IP share a bucket; that is the accepted cost of not trusting spoofable hops.
    monkeypatch.setattr(main, "_xff_logged", False)
    with caplog.at_level("INFO"):
        for i in range(main.RATE_LIMIT):
            api.get("/demo", headers={"x-forwarded-for": f"6.6.6.{i}, 198.51.100.7, 104.16.0.1"})
    assert "104.16.0.1" in main._hits and not any(k.startswith("6.6.6.") for k in main._hits)
    assert api.get("/demo", headers={"x-forwarded-for": "6.6.6.99, 198.51.100.8, 104.16.0.1"}).status_code == 429
    hops = [r for r in caplog.records if r.getMessage() == "client_ip_source"]
    assert len(hops) == 1 and hops[0].hops == 3 and hops[0].source == "xff_last"
    assert "6.6.6" not in str(hops[0].__dict__)  # count only, no IPs


def test_airdrop_lookups_stay_capped(up, api, monkeypatch):
    monkeypatch.setattr(positions, "MAX_AIRDROP_LOOKUPS", 2)
    mints = [f"Mint{i}" for i in range(5)]
    up.spl = [acct(f"A{i}", m) for i, m in enumerate(mints)]
    up.markets = {m: attrs(m) for m in mints}
    data = api.get(f"/positions/{WALLET}").json()
    notes = sorted(p["basis_note"] for p in data["positions"])
    assert notes == ["no_pool"] * 2 + ["not_tried"] * 3  # only the capped 2 reach airdrop_basis


@pytest.mark.parametrize("url, kept", [
    ("https://assets.geckoterminal.com/x.png", True),
    ("https://coin-images.coingecko.com/coins/images/1/large/x.png", True),
    ("http://assets.geckoterminal.com/x.png", False),
    ("javascript:alert(1)", False),
    ("data:image/png;base64,AAAA", False),
    ("https://evil.example/x.png", False),
    ("https://assets.geckoterminal.com.evil.example/x.png", False),
    ("https://assets.geckoterminal.com:8443/x.png", False),
    ("missing.png", False),
    (None, False),
])
def test_image_allowlist(url, kept):
    assert main.safe_image(url) == (url if kept else None)


def test_report_images_are_filtered(up, api):
    up.spl = [acct("Good", "M1"), acct("Bad", "M2")]
    up.markets = {"M1": {**attrs("M1"), "image_url": "https://assets.geckoterminal.com/m1.png"},
                  "M2": {**attrs("M2"), "image_url": "javascript:alert(1)"}}
    r = rows(api.get(f"/positions/{WALLET}").json())
    assert r["Good"]["image"] == "https://assets.geckoterminal.com/m1.png" and r["Bad"]["image"] is None


def test_logs_never_hold_a_full_wallet():
    rec = logging.LogRecord("bag-autopsy", logging.WARNING, __file__, 1, "positions failed", None, None)
    rec.wallet, rec.path = WALLET, f"/positions/{WALLET}"
    rec.error = f"ConnectError('https://pro-api.coingecko.com/api/v3/onchain/wallets/{WALLET}/pnl')"
    line = main.JsonFormatter().format(rec)
    assert WALLET not in line
    short = f"{WALLET[:4]}…{WALLET[-4:]}"
    out = json.loads(line)
    assert out["wallet"] == short and out["path"] == f"/positions/{short}" and short in out["error"]


# ---------------------------------------------------------------- client key: CF-Connecting-IP first

def test_cf_connecting_ip_is_the_bucket_key(api, frozen_clock):
    for _ in range(main.RATE_LIMIT):
        api.get("/demo", headers={"cf-connecting-ip": "203.0.113.1", "x-forwarded-for": "198.51.100.1"})
    # same CF client, different XFF: one bucket
    assert api.get("/demo", headers={"cf-connecting-ip": "203.0.113.1",
                                     "x-forwarded-for": "198.51.100.2"}).status_code == 429
    # different CF client behind the same edge: its own bucket
    assert api.get("/demo", headers={"cf-connecting-ip": "203.0.113.2",
                                     "x-forwarded-for": "198.51.100.1"}).status_code == 200
    # no CF header: the last XFF hop (never a spoofable earlier one) is the key
    assert "198.51.100.1" not in main._hits
    api.get("/demo", headers={"x-forwarded-for": "6.6.6.6, 198.51.100.9"})
    assert "198.51.100.9" in main._hits and "6.6.6.6" not in main._hits


def test_429_carries_retry_after(api, monkeypatch):
    clock = Clock()
    monkeypatch.setattr(main, "time", SimpleNamespace(time=clock, perf_counter=time.perf_counter))
    for _ in range(main.RATE_LIMIT):
        api.get("/demo")
    clock.t += 20
    r = api.get("/demo")
    # 41, not 40: a hit still counts at exactly 60 s (test_rate_limit_window_resets), so a retry at 40 s was refused
    assert r.status_code == 429 and r.headers["retry-after"] == "41"
    clock.t += 40
    assert api.get("/demo").status_code == 429
    clock.t -= 40
    clock.t += 39.5
    assert 1 <= int(api.get("/demo").headers["retry-after"]) <= 60


def test_client_ip_source_logged_once_without_ips(api, frozen_clock, caplog, monkeypatch):
    monkeypatch.setattr(main, "_xff_logged", False)
    with caplog.at_level("INFO"):
        for _ in range(3):
            api.get("/demo", headers={"cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "203.0.113.5, 10.1.1.1"})
    logged = [r for r in caplog.records if r.getMessage() == "client_ip_source"]
    assert len(logged) == 1 and logged[0].source == "cf" and logged[0].hops == 2
    assert "203.0.113" not in str(logged[0].__dict__) and "10.1.1.1" not in str(logged[0].__dict__)


# ---------------------------------------------------------------- RPC fallback

PRIMARY, FALLBACK = "primary.rpc.test", "fallback.rpc.test"


def _rpc_by_host(up, ok_hosts):
    def rpc(req):
        if req.url.host not in ok_hosts:
            return httpx.Response(500, text="down")
        program = json.loads(req.content)["params"][1]["programId"]
        value = up.spl if program.startswith("Tokenkeg") else up.t22
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": {"value": value}})
    return rpc


def test_rpc_fallback_answers_when_primary_fails(up, api, monkeypatch):
    monkeypatch.setenv("RPC_URL", f"https://{PRIMARY}/?api-key=placeholder")
    monkeypatch.setenv("RPC_FALLBACK_URL", f"https://{FALLBACK}")
    up.spl = [acct("A1", "M1")]
    up.markets = {"M1": attrs("M1")}
    up.rpc = _rpc_by_host(up, {FALLBACK})
    r = api.get(f"/positions/{WALLET}")
    assert r.status_code == 200 and "A1" in rows(r.json()) and r.json()["warnings"] == []
    hosts = [q.url.host for q in up.requests if q.method == "POST"]
    assert hosts.count(FALLBACK) == 2 and PRIMARY in hosts  # both programs fell back


def test_rpc_both_failing_is_still_502(up, api, monkeypatch):
    monkeypatch.setenv("RPC_URL", f"https://{PRIMARY}")
    monkeypatch.setenv("RPC_FALLBACK_URL", f"https://{FALLBACK}")
    up.rpc = _rpc_by_host(up, set())
    r = api.get(f"/positions/{WALLET}")
    assert r.status_code == 502 and r.json() == {"detail": "Solana RPC unavailable, try again shortly"}
    assert {q.url.host for q in up.requests if q.method == "POST"} == {PRIMARY, FALLBACK}


def test_rpc_fallback_skipped_when_it_is_the_primary(up, api, monkeypatch):
    monkeypatch.setenv("RPC_URL", f"https://{PRIMARY}")
    monkeypatch.setenv("RPC_FALLBACK_URL", f"https://{PRIMARY}")
    up.rpc = _rpc_by_host(up, set())
    assert api.get(f"/positions/{WALLET}").status_code == 502
    assert {q.url.host for q in up.requests if q.method == "POST"} == {PRIMARY}


def test_rpc_fallback_is_mainnet_only(up, api, monkeypatch):
    monkeypatch.setenv("DEVNET_RPC_URL", f"https://{PRIMARY}")
    monkeypatch.setenv("RPC_FALLBACK_URL", f"https://{FALLBACK}")
    up.rpc = _rpc_by_host(up, set())
    assert api.get(f"/positions/{WALLET}?network=devnet").status_code == 502
    assert FALLBACK not in {q.url.host for q in up.requests if q.method == "POST"}


@pytest.mark.skipif(bool(__import__("os").getenv("AIRDROP_TIMEOUT_S")), reason="env overrides the default")
def test_airdrop_timeout_default_is_8s():
    assert positions.AIRDROP_TIMEOUT == 8.0
