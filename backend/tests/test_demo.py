"""/demo: always the stored snapshot; fixtures and the snapshot script stay honest."""
import json
import re

from fastapi.testclient import TestClient

from app import main
from scripts.snapshot_demo import problems, stamp
from tests.test_edges import WALLET, acct, attrs, up  # noqa: F401  (up is a fixture)

FIXTURES = [main.DEMO_FIXTURE, main.DEMO_FIXTURE.parents[2] / "app" / "fixtures" / "sample.json"]


def test_demo_is_the_stored_snapshot_byte_for_byte_even_with_demo_wallet_set(up, monkeypatch):
    # judges must see the README/video numbers, never a live rebuild of the wallet
    monkeypatch.setenv("DEMO_WALLET", json.loads(main.DEMO_FIXTURE.read_text(encoding="utf-8"))["wallet"])
    up.spl = [acct("A1", "M1")]
    up.markets = {"M1": attrs("M1")}
    with TestClient(main.app) as c:
        r1, r2 = c.get("/demo"), c.get("/demo")
    assert r1.status_code == 200 and r1.headers["content-type"] == "application/json"
    assert r1.content == r2.content == main.DEMO_FIXTURE.read_bytes() and not up.requests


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
