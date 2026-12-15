#!/usr/bin/env python3
"""v3 polish: write the v3 labels into film/film.json, every figure computed from app/fixtures/sample.json.
  python tools/v3_edit.py   (from video/)
"""
import json, os
V = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fx = json.load(open(os.path.join(V, "..", "app", "fixtures", "sample.json"), encoding="utf-8"))
fp = os.path.join(V, "film", "film.json")
film = json.load(open(fp, encoding="utf-8"))
S = {s["id"]: s for s in film["scenes"]}

pnl = [p["unrealized_pnl_usd"] for p in fx["positions"] if p.get("unrealized_pnl_usd") is not None]
L = [x for x in pnl if x < 0]; W = [x for x in pnl if x > 0]
net = fx["summary"]["unrealized_pnl_usd"]
assert abs(sum(L) + sum(W) - net) < 0.01 and len(L) == 6 and len(W) == 3
usd = lambda v: ("-" if v < 0 else "+") + "${:,.0f}".format(abs(v))
recon = f"net {usd(net)} = {len(L)} losers {usd(sum(L))} + {len(W)} winners {usd(sum(W))}"
assert recon == "net -$32,421 = 6 losers -$32,610 + 3 winners +$190", recon
wpos = next(p for p in fx["positions"] if p["symbol"] == "W")
wexit = round(wpos["exit_impact_pct"], 1) if wpos["exit_impact_pct"] > 0.05 else round(wpos["exit_impact_pct"] * 100, 1)
rent, dead = fx["summary"]["rent_reclaimable_sol"], fx["summary"]["dead_count"]
mainnet = f"On the real mainnet wallet: ~{rent:.4f} SOL across {dead} dead accounts"
assert mainnet == "On the real mainnet wallet: ~0.0341 SOL across 17 dead accounts", mainnet
print("W exit_impact_pct", wpos["exit_impact_pct"], "->", wexit)

S["S01"]["heroNote"] = recon
S["S01"]["wNote"] = f"Exit ~{wexit}%: CoinGecko pool estimate, 12 Dec"
S["S02"]["recon"] = {"net": usd(net), "losers": usd(sum(L)), "winners": usd(sum(W)), "nW": len(W)}
assert S["S02"]["losers"]["total"] == usd(sum(L))

c3 = {c["at"]: c for c in S["S03"]["callouts"]}
c3["n03d"]["note"] = recon
c3["n03e@W"]["note"] = f"~{wexit}% impact · CoinGecko pool estimate\n$30,238 24h volume (12 Dec snapshot)"
S["S03"]["rest"] = 1.4

s4 = S["S04"]; s4["rest"] = 1.4
c4 = {c["at"]: c for c in s4["callouts"]}
c4["n04b"]["sub"] = "Devnet test signer. On Seeker this is Seed Vault."
c4["n04b"]["subSize"] = 40
c4["n04b"].pop("note", None)
c4["end:n04d+0.3"]["sub"] = mainnet
c4["end:n04d+0.3"]["subSize"] = 36
c4["end:n04d+0.3"]["note"] = "+0.00150 SOL · 2 devnet test accounts\n0.00151 estimate, minus 0.000005 SOL network fee"
rm = {r["at"]: r for r in s4["remap"]}
rm["n04b"]["cap"] = [16.8, 22.4]             # ends before the blank "Session active" sheet (22.5 s)
rm["n04d"]["cap"] = [79.8, 84.0]             # sign sheet 78.1-84.0
rm["n04d@Simulated"]["cap"] = [86.6, 90.05]  # send sheet to 90.1, blank after
TITLE = [0, 150, 1080, 145]                  # "Fake Wallet app" bar
s4["masks"] = [m for m in s4["masks"] if m.get("tag") != "v3"] + [
    {"cap": [15.4, 23.0], "box": TITLE, "blur": 22, "tag": "v3"},
    {"cap": [15.4, 23.0], "box": [0, 825, 1080, 200], "fill": "#FFFFFF", "tag": "v3"},  # Status / Scope rows (v4: fill, blur stayed legible)
    {"cap": [77.0, 93.4], "box": TITLE, "blur": 22, "tag": "v3"},
    {"cap": [77.0, 85.0], "box": [0, 515, 1080, 100], "fill": "#FFFFFF", "tag": "v3"},  # "Account: fakewallet account 0"
]
sb = S["S04B"]
sb["masks"] = [m for m in sb["masks"] if m.get("tag") != "v3"] + [
    {"slide": "stills/23-fw-signmsg.png", "box": TITLE, "blur": 22, "tag": "v3"},
    {"slide": "stills/23-fw-signmsg.png", "box": [0, 515, 1080, 100], "fill": "#FFFFFF", "tag": "v3"},
]
rm["end:n04b+0.3"]["cap"] = [45.0, 46.8]    # v4: list already settled (the scroll ran under the spotlight)
s4["provenance"] = ["Devnet · test wallet over MWA · no real funds · recorded on APK v1.0.6"]
sb["provenance"] = ["Devnet · recorded on APK v1.0.8 · message signature, no transaction"]
S["S06"]["hold"] = 0.0     # cut the static open-drawer hold before the shelf
S["S07"]["leadIn"] = 0.1   # first tag drops sooner (empty shelf ~1 s incl. the lamp pass)
S["S07"]["hold"] = 0.15    # tray ~1 s, then the end card
json.dump(film, open(fp, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
print("film.json updated:", recon, "|", mainnet)
