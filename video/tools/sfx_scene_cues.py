#!/usr/bin/env python3
"""Write each scene's one-off SFX ("sfx": [{at, sfx, db, align}], seconds from the scene start) into film/film.json,
computed with the same cue rules the Remotion scenes use (film/src/timing.ts), so every sound lands on its frame.
Then run cues_from_film.py + sfx_synth.py track as usual.

  python tools/sfx_scene_cues.py            (from video/)

Events (audio/SFX_MAP.md): lamp click-on at the S00 lamp (frame 42), lamp_pass at each lamp pass cut, tag_flip at the
S00 turn, ticks as CoinGecko pills light, tags_bin on the first of the 17 tags landing, clicks on the logged taps that
play inside a remapped capture, ding_sol on "+0.00150 SOL back", stamp_hit on each S05 stamp, drawer_slide on each S06
drawer, ticks on the S07 count-ups, lamp_click_off at the S07 lamp off.
"""
import json, os, re

V = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FPS = 30
film_p = os.path.join(V, "film", "film.json")
film = json.load(open(film_p, encoding="utf-8"))
tl = json.load(open(os.path.join(V, "narration", "timeline.json"), encoding="utf-8"))
nar = json.load(open(os.path.join(V, "narration.json"), encoding="utf-8"))
cp = os.path.join(V, "film", "public", "captions", "captions.json")
caps = json.load(open(cp, encoding="utf-8")) if os.path.exists(cp) else []

scenes = {s["id"]: s for s in tl["scenes"]}
lines = {l["id"]: l for l in tl["lines"]}
norm = lambda w: re.sub(r"\.$", "", re.sub(r"[^a-z0-9.]", "", w.lower()))


def sfrom(sid):  # scene start frame, as timing.ts rounds it
    return round(scenes[sid]["start"] * FPS)


def rel(l, sec):
    return round((sec - sfrom(l["scene"]) / FPS) * FPS)


def word(lid, w, add=0.0, nth=0):
    l = lines[lid]
    hits = [c for c in caps if l["start"] - 0.05 <= c["startMs"] / 1000 <= l["end"] + 0.05 and norm(c["text"]) == norm(w)]
    if len(hits) > nth:
        return rel(l, hits[nth]["startMs"] / 1000 + add)
    ws = next(n for n in nar if n["id"] == lid)["caption"].split()
    k = [i for i, x in enumerate(ws) if norm(x) == norm(w)][nth]
    return rel(l, l["start"] + (l["end"] - l["start"]) * (k / len(ws)) + add)


def at(s):
    m = re.match(r"^(end:)?([a-z0-9.]+)(?:@([^+-]+))?([+-][\d.]+)?$", s.strip(), re.I)
    add = float(m.group(4)) if m.group(4) else 0.0
    if re.match(r"^[\d.]+$", m.group(2)):
        return round((float(m.group(2)) + add) * FPS)
    l = lines[m.group(2)]
    if m.group(1):
        return rel(l, l["end"] + add)
    if m.group(3):
        return word(m.group(2), m.group(3), add)
    return rel(l, l["start"] + add)


def dur(sid):
    return round(scenes[sid]["duration"] * FPS)


def parts(s):  # same as Phone.tsx partsOf for "remap"
    r = s["remap"]
    out = []
    for i, x in enumerate(r):
        st = at(x["at"])
        en = at(x["until"]) if x.get("until") else (at(r[i + 1]["at"]) if i + 1 < len(r) else dur(s["id"]))
        n = max(1, en - st)
        out.append((x["cap"][0], x["cap"][1], st, n))
    return out


cues = {}
add = lambda sid, frame, sfx, db, align="peak": cues.setdefault(sid, []).append(
    {"at": round(frame / FPS, 3), "sfx": sfx, "db": db, "align": align})

# S00: room tone under the cold open, the lamp click-on (S00.tsx ON = 42), the tag turn
add("S00", 0, "room_tone", -30, "start")
add("S00", 0, "lamp_click_on", -8)  # v2: the lamp is on at frame 0 (S00.tsx ON = -12)
add("S00", dur("S00") - 44 + 10, "tag_flip", -16)
# lamp passes: the cut lands on the scene's first frame
for sid in film["lampPass"]:
    add(sid, 0, "lamp_pass", -14)
fs = {s["id"]: s for s in film["scenes"]}
# S03: pills light, 17 tags into the bin (first lands at start + 8 + FALL 16)
for p in fs["S03"].get("pills", []):
    add("S03", at(p["on"]), "tick", -20)
add("S03", at(fs["S03"]["bin"]["at"]) + 24, "tags_bin", -14, "start")
# logged taps that play inside a remapped capture
evp = {"S03": "s03_scroll.events.json"}
# v2 S04: one click on each tap ripple the film draws (callout "tap": [x, y, cue]), so sound and ring land together
for sid in ("S04", "S04B"):
    for c in fs[sid].get("callouts", []):
        if c.get("tap"):
            add(sid, at(c["tap"][2]), "click", -18)
for sid, ev in evp.items():
    taps = [e["t"] for e in json.load(open(os.path.join(V, "captures", ev)))["events"] if e["action"] == "tap"]
    for a, b, st, n in parts(fs[sid]):
        if b > a:
            for t in taps:
                if a <= t < b:
                    add(sid, st + (t - a) / (b - a) * n, "click", -18)
# S04: the single hit on "+0.00150 SOL back" (the result card arrives at end:n04d)
add("S04", at("end:n04d+0.3"), "ding_sol", -15)  # v2: the result card callout
add("S04", at("end:n04d+0.3"), "hit", -17)  # v3: a low hit under the payoff (music ducks here too, mix.json)
# S05: stamps land ~3 frames after their cue (S05.tsx)
for f in (word("n05b", "lose", -0.1, 1),  # v2: the second "lose" ("...would lose 9.9%"), S05.tsx
           word("n05c", "SKR", -0.1)):
    add("S05", f + 3, "stamp_hit", -18)
# S06: a drawer slides on each word (Film.tsx cueFrames); the file's clunk is ~0.95 s in
# S06: no drawer sounds: every drawer opens while n06a is spoken and the slides masked "Jupiter" (drawers stay visual)
# S07: count-ups, then the lamp clicks off (Recap.tsx offAt = dur - 27)
for w in ["41", "6", "1", "17"]:  # v2 recap: 4 tags (Film.tsx cueFrames)
    add("S07", word("n07a", w, -0.3), "tick", -20)
add("S07", rel(lines["n07a"], lines["n07a"]["end"] + 0.2), "tick", -18)  # the devnet chip (Recap FINAL)
add("S07", dur("S07") - 14, "lamp_click_off", -9)

for s in film["scenes"]:
    s["sfx"] = sorted(cues.get(s["id"], []), key=lambda c: c["at"])
json.dump(film, open(film_p, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
print("captions:", "yes" if caps else "NO (estimated word times)")
for sid in scenes:
    print(sid, [(c["sfx"], c["at"]) for c in cues.get(sid, [])])
