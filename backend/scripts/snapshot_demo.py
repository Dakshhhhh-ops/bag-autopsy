"""Capture a real, dated mainnet report for /demo from the live API.

    python scripts/snapshot_demo.py <wallet>        (or set DEMO_WALLET)
    python scripts/snapshot_demo.py <wallet> --api http://127.0.0.1:8000

Calls GET {api}/positions/{wallet}?network=mainnet&fresh=1 and writes the result, marked as a snapshot,
to backend/app/demo_fixture.json and app/fixtures/sample.json (same bytes). Writes nothing if the report
is stale, carries a warning, or has no priced rows. Only the public API URL is used: no keys are read.
"""
import argparse
import json
import os
import re
import sys
from pathlib import Path

import httpx

API = "https://bag-autopsy-api.onrender.com"
ROOT = Path(__file__).resolve().parents[2]
TARGETS = [ROOT / "backend" / "app" / "demo_fixture.json", ROOT / "app" / "fixtures" / "sample.json"]
BASE58 = re.compile(r"[1-9A-HJ-NP-Za-km-z]{32,44}")


def problems(report: dict) -> list[str]:
    """Why this report must not become the demo; empty means it is fit to store."""
    out = [f"warning: {w}" for w in report.get("warnings", [])]  # every partial report carries one
    if report.get("stale"):
        out.append("report is stale (live data failed)")
    if not report.get("summary", {}).get("priced"):
        out.append("no priced rows")
    return out


def stamp(report: dict, wallet: str) -> dict:
    for k in ("sample_data", "sample_note", "stale"):
        report.pop(k, None)
    return {**report, "snapshot": True, "captured_at": report["generated_at"],
            "source_call": f"GET /positions/{wallet}?network=mainnet&fresh=1"}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("wallet", nargs="?", default=os.getenv("DEMO_WALLET", "").strip())
    ap.add_argument("--api", default=API)
    args = ap.parse_args()
    if not BASE58.fullmatch(args.wallet or ""):
        print("Give the demo wallet: snapshot_demo.py <wallet> or set DEMO_WALLET", file=sys.stderr)
        return 2
    url = f"{args.api.rstrip('/')}/positions/{args.wallet}"
    # 90 s: the free Render instance can take ~50 s to wake before the ~15 s report build.
    r = httpx.get(url, params={"network": "mainnet", "fresh": "1"}, timeout=90)
    if r.status_code != 200:
        print(f"API answered {r.status_code}; nothing written", file=sys.stderr)
        return 1
    report = r.json()
    bad = problems(report) if report.get("wallet") == args.wallet else ["report is for a different wallet"]
    if bad:
        for line in bad:
            print(line, file=sys.stderr)
        print("Not written; try again in a minute", file=sys.stderr)
        return 1
    body = json.dumps(stamp(report, args.wallet), indent=1) + "\n"
    for t in TARGETS:
        t.write_text(body, encoding="utf-8", newline="\n")
    s, rows = report["summary"], report["positions"]
    known = sum(p.get("basis_source") != "unknown" for p in rows)
    print(f"snapshot {report['generated_at']}: {len(rows)} rows, {known} known-cost, "
          f"{s['sell_count']} SELL, {s['dead_count']} BURN, {s['rent_reclaimable_sol']:.6f} SOL rent")
    return 0


if __name__ == "__main__":
    sys.exit(main())
