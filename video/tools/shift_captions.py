#!/usr/bin/env python3
"""Move caption times to a re-laid voice timeline without re-transcribing (the takes are the same; only where each
line sits changed). Each time moves by its own line's start delta.

  python tools/shift_captions.py OLD_timeline.json narration/timeline.json film/public/captions
"""
import json, os, re, sys

old, new, d = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3]
N = {l["id"]: l for l in new["lines"]}
O = old["lines"]


def shift(t):
    # the old line this time belongs to (nearest by span)
    l = min(O, key=lambda l: 0 if l["start"] - 0.3 <= t <= l["end"] + 0.3 else min(abs(t - l["start"]), abs(t - l["end"])) + 1)
    return t + N[l["id"]]["start"] - l["start"]


p = os.path.join(d, "captions.json")
caps = json.load(open(p, encoding="utf-8"))
for c in caps:
    base = shift(c["startMs"] / 1000) - c["startMs"] / 1000  # one delta per word keeps its span
    for k in ("startMs", "endMs", "timestampMs"):
        if k in c:
            c[k] = round(c[k] + base * 1000)
json.dump(caps, open(p, "w", encoding="utf-8"), ensure_ascii=False)

p = os.path.join(d, "film.srt")
s = open(p, encoding="utf-8").read()
ts = lambda h, m, sec, ms: int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000
fmt = lambda t: f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{int(t % 60):02d},{round(t % 1 * 1000) % 1000:03d}"
def srt(m):
    a, b = ts(*m.group(1, 2, 3, 4)), ts(*m.group(5, 6, 7, 8))
    dl = shift(a) - a
    return f"{fmt(a + dl)} --> {fmt(b + dl)}"
s = re.sub(r"(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)", srt, s)
open(p, "w", encoding="utf-8").write(s)

p = os.path.join(d, "karaoke.ass")
if os.path.exists(p):
    s = open(p, encoding="utf-8").read()
    fa = lambda t: f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{int(t % 60):02d}.{round(t % 1 * 100) % 100:02d}"
    def ass(m):
        a = int(m.group(2)) * 3600 + int(m.group(3)) * 60 + float(m.group(4))
        b = int(m.group(5)) * 3600 + int(m.group(6)) * 60 + float(m.group(7))
        dl = shift(a) - a
        return f"Dialogue: {m.group(1)},{fa(a + dl)},{fa(b + dl)},"
    s = re.sub(r"Dialogue: (\d+),(\d+):(\d+):([\d.]+),(\d+):(\d+):([\d.]+),", ass, s)
    open(p, "w", encoding="utf-8").write(s)
print(f"shifted {len(caps)} words; last word ends {caps[-1]['endMs'] / 1000:.2f}s")
