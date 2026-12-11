"""Cost guards, rate-limit keying, image URL allowlist and wallet masking in logs."""
import json
import logging
import time
from types import SimpleNamespace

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
    codes = [api.get(f"/positions/{WALLET}?fresh=1").status_code for _ in range(7)]
    assert codes == [200] * 6 + [429]  # 6 x 5 = the 30/min budget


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
    hops = [r for r in caplog.records if r.getMessage() == "xff_hops"]
    assert len(hops) == 1 and hops[0].hops == 3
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
