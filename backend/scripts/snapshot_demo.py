"""Capture a real, dated mainnet report for /demo from the live API.

    python scripts/snapshot_demo.py <wallet>        (or set DEMO_WALLET)
    python scripts/snapshot_demo.py <wallet> --api http://127.0.0.1:8000

Calls GET {api}/positions/{wallet}?network=mainnet&fresh=1 and writes the result, marked as a snapshot,
to backend/app/demo_fixture.json and app/fixtures/sample.json (same bytes). Writes nothing if the report
is stale, carries a warning, has no priced rows, or has an airdrop lookup that timed out or failed. A refused
report is retried after 20 s without fresh=1 (the unfinished lookups fill the cache meanwhile), 3 tries in all.
Only the public API URL is used: no keys are read.
"""
import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

import httpx

API = "https://bag-autopsy-api.onrender.com"
ROOT = Path(__file__).resolve().parents[2]
TARGETS = [ROOT / "backend" / "app" / "demo_fixture.json", ROOT / "app" / "fixtures" / "sample.json"]
BASE58 = re.compile(r"[1-9A-HJ-NP-Za-km-z]{32,44}")
TRIES, RETRY_WAIT = 3, 20
CAP_NOTE = re.compile(r"Wallet holds \d+ different tokens with a balance; only the first \d+ were priced\.?")
UNFINISHED = ("timed_out", "lookup_failed")  # airdrop lookups that did not settle: their cost is missing


def problems(report: dict) -> list[str]:
    """Why this report must not become the demo, as counts; empty means it is fit to store."""
    out = []
    # Every partial report carries a warning. The priced-mints cap note is not one: it is the same on every
    # complete report of a big wallet, so refusing it would refuse that wallet forever.
    warnings = [w for w in report.get("warnings", []) if not CAP_NOTE.fullmatch(w)]
    if warnings:
        out.append(f"{len(warnings)} warning(s), {sum('timed out' in w for w in warnings)} about timeouts")
    notes = [p.get("basis_note") for p in report.get("positions", [])]
    for note in UNFINISHED:
        if n := notes.count(note):
            out.append(f"{n} row(s) with airdrop lookup {note}")
    if report.get("stale"):
        out.append("report is stale (live data failed)")
    if not report.get("summary", {}).get("priced"):
        out.append("no priced rows")
    return out


def stamp(report: dict, wallet: str, fresh: bool = True) -> dict:
    for k in ("sample_data", "sample_note", "stale"):
        report.pop(k, None)
    return {**report, "snapshot": True, "captured_at": report["generated_at"],
            "source_call": f"GET /positions/{wallet}?network=mainnet" + ("&fresh=1" if fresh else "")}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("wallet", nargs="?", default=os.getenv("DEMO_WALLET", "").strip())
    ap.add_argument("--api", default=API)
    args = ap.parse_args()
    if not BASE58.fullmatch(args.wallet or ""):
        print("Give the demo wallet: snapshot_demo.py <wallet> or set DEMO_WALLET", file=sys.stderr)
        return 2
    url = f"{args.api.rstrip('/')}/positions/{args.wallet}"
    for attempt in range(1, TRIES + 1):
        fresh = attempt == 1  # only the first call skips the cache; retries read what the lookups filled
        if not fresh:
            time.sleep(RETRY_WAIT)
        # 90 s: the free Render instance can take ~50 s to wake before the ~15 s report build.
        r = httpx.get(url, params={"network": "mainnet", **({"fresh": "1"} if fresh else {})}, timeout=90)
        if r.status_code != 200:
            print(f"try {attempt}: API answered {r.status_code}", file=sys.stderr)
            continue
        report = r.json()
        bad = problems(report) if report.get("wallet") == args.wallet else ["report is for a different wallet"]
        if not bad:
            break
        print(f"try {attempt} refused: " + "; ".join(bad), file=sys.stderr)
    else:
        print("Not written; try again in a few minutes", file=sys.stderr)
        return 1
    body = json.dumps(stamp(report, args.wallet, fresh), indent=1) + "\n"
    for t in TARGETS:
        t.write_text(body, encoding="utf-8", newline="\n")
    s, rows = report["summary"], report["positions"]
    known = sum(p.get("basis_source") != "unknown" for p in rows)
    airdrops = sum(p.get("basis_source") == "airdrop_value_at_receipt" for p in rows)
    print(f"snapshot {report['generated_at']}: {len(rows)} rows, {known} known-cost, {airdrops} airdrop, "
          f"{s['sell_count']} SELL, {s['dead_count']} BURN, {s['rent_reclaimable_sol']:.6f} SOL rent")
    return 0


if __name__ == "__main__":
    sys.exit(main())
