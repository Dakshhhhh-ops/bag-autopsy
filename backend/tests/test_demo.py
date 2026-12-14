"""/demo: stored report served instantly, live copy refreshed in the background, bad refreshes rejected."""
import json
import re
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from scripts.snapshot_demo import problems, stamp
from tests.test_edges import WALLET, acct, attrs, up  # noqa: F401  (up is a fixture)

FIXTURES = [main.DEMO_FIXTURE, main.DEMO_FIXTURE.parents[2] / "app" / "fixtures" / "sample.json"]


@pytest.fixture(autouse=True)
def _fresh_demo(monkeypatch):
    monkeypatch.setattr(main, "_demo", {"live": None, "live_at": 0.0, "tried": 0.0, "task": None})


def settle(c):
    """Let the background refresh finish on the client's loop."""
    c.portal.call(_wait)


async def _wait():
    if main._demo["task"]:
        await main._demo["task"]


def snap():
    return json.loads(main.DEMO_FIXTURE.read_text(encoding="utf-8"))


def test_demo_without_wallet_is_the_stored_report_and_starts_nothing(up, monkeypatch):
    with TestClient(main.app) as c:
        t = time.perf_counter()
        d = c.get("/demo").json()
        assert time.perf_counter() - t < 0.5
    assert d == snap() and main._demo["task"] is None and not up.requests


def test_refresh_replaces_stored_report_with_live_copy(up, monkeypatch, tmp_path):
    # stored report for the same wallet but not a snapshot, so the coverage rule does not keep the richer snapshot
    wallet = WALLET[:-1] + ("A" if WALLET[-1] != "A" else "B")
    stored = tmp_path / "demo_fixture.json"
    stored.write_text(json.dumps({**snap(), "wallet": wallet, "snapshot": False}), encoding="utf-8")
    monkeypatch.setattr(main, "DEMO_FIXTURE", stored)
    monkeypatch.setenv("DEMO_WALLET", wallet)
    up.spl = [acct("A1", "M1")]
    up.markets = {"M1": attrs("M1")}
    with TestClient(main.app) as c:  # startup warm-up starts the refresh
        settle(c)
        d = c.get("/demo").json()
        assert d["snapshot"] is False and d["wallet"] == main.os.getenv("DEMO_WALLET") and d["generated_at"] > snap()["generated_at"]
        n = len(up.requests)
        c.get("/demo")
        settle(c)
        assert len(up.requests) == n  # live copy is fresh: no second refresh


def test_stale_demo_wallet_env_never_replaces_the_snapshot_wallet(up, monkeypatch, caplog):
    # Render once kept an old DEMO_WALLET: /demo must still show the wallet the README and video show.
    monkeypatch.setenv("DEMO_WALLET", WALLET[:-1] + ("A" if WALLET[-1] != "A" else "B"))
    assert main.os.getenv("DEMO_WALLET") != snap()["wallet"]
    up.spl = [acct("A1", "M1")]
    up.markets = {"M1": attrs("M1")}
    with TestClient(main.app) as c:
        settle(c)
        d = c.get("/demo").json()
    assert d == snap() and main._demo["live"] is None and main._demo["task"] is None and not up.requests
    assert any(r.getMessage() == "demo wallet mismatch, live refresh skipped" for r in caplog.records)


@pytest.mark.parametrize("case", ["partial", "unpriced", "rpc_down"])
def test_bad_refresh_never_replaces_stored_report(up, monkeypatch, case, tmp_path):
    # stored as a non-snapshot of the same wallet, so only the bad-refresh rules (not coverage) can reject
    stored = tmp_path / "demo_fixture.json"
    stored.write_text(json.dumps({**snap(), "wallet": WALLET, "snapshot": False}), encoding="utf-8")
    monkeypatch.setattr(main, "DEMO_FIXTURE", stored)
    monkeypatch.setenv("DEMO_WALLET", WALLET)
    up.spl = [acct("A1", "M1")]
    if case == "partial":
        up.markets = {"M1": attrs("M1")}
        up.cg = lambda req: httpx.Response(503) if "/pnl" in str(req.url) else None
    elif case == "rpc_down":
        up.rpc = lambda req: httpx.Response(503)
    with TestClient(main.app) as c:
        settle(c)
        d = c.get("/demo").json()
    assert d == snap() and main._demo["live"] is None and up.requests  # the refresh ran and was rejected


def test_fixtures_are_honest():
    for f in FIXTURES:
        d = json.loads(f.read_text(encoding="utf-8"))
        assert all(p.get("image") is None or p["image"].startswith("https://") for p in d["positions"])
        if d.get("snapshot"):  # a real capture: dated, traceable, never labelled as sample
            assert "sample_data" not in d and "sample_note" not in d
            assert re.match(r"\d{4}-\d\d-\d\dT", d["captured_at"])
            assert d["source_call"] in (f"GET /positions/{d['wallet']}?network=mainnet&fresh=1",
                                        f"GET /positions/{d['wallet']}?network=mainnet")
        else:
            assert d.get("sample_data") is True and "captured_at" not in d


def test_snapshot_script_gates_and_stamps():
    good = {"wallet": WALLET, "generated_at": "2026-12-11T00:00:00+00:00", "warnings": [],
            "summary": {"priced": 2}, "positions": []}
    assert problems(good) == []
    assert problems({**good, "warnings": ["Cost basis data incomplete right now."]})
    assert problems({**good, "summary": {"priced": 0}}) and problems({**good, "stale": True})
    assert problems({**good, "warnings": ["Some airdrop values timed out; their cost shows as unknown."]})
    cap = "Wallet holds 1052 different tokens with a balance; only the first 500 were priced."
    assert problems({**good, "warnings": [cap]}) == []  # a complete report of a big wallet
    assert problems({**good, "warnings": [cap, "Cost basis data incomplete right now."]})
    for note in ("timed_out", "lookup_failed"):
        assert problems({**good, "positions": [{"basis_note": note}]}) == [f"1 row(s) with airdrop lookup {note}"]
    for note in (None, "found", "no_receipt", "no_pool"):
        assert problems({**good, "positions": [{"basis_note": note}]}) == []
    assert stamp(dict(good), WALLET, fresh=False)["source_call"] == f"GET /positions/{WALLET}?network=mainnet"
    s = stamp({**good, "sample_data": True, "sample_note": "x"}, WALLET)
    assert s["snapshot"] is True and s["captured_at"] == good["generated_at"] and "sample_data" not in s
