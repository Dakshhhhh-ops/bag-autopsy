#!/usr/bin/env python3
"""Bag Autopsy score, composed in code (numpy/scipy only, nothing licensed): low cello drone + sparse felt piano.

  python compose.py candidates                  -> music/cand_A.wav, cand_B.wav, cand_C.wav  (from ../sound_map.json)
  python compose.py edit A                      -> music_edit.wav (48 kHz stereo), sections on bar lines
  python compose.py edit A --from-timeline ../narration/timeline.json
        re-times the hits from the real voice (n03e 'Verdict: sell', n05a, n07a, n07b, scene starts),
        rewrites ../sound_map.json, then renders music_edit.wav

Every section boundary is a hit from sound_map.json. Each section gets a whole number of bars, its bar length
stretched a few percent so the boundary lands exactly on the hit (inaudible on a drone + sparse piano).
"""
import json, os, sys, wave
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
MAP = os.path.join(HERE, "..", "sound_map.json")

CANDS = {   # root midi (cello drone octave 2), nominal bar seconds, pulse kind
    "A": {"root": 38, "bar": 4.0, "pulse": "piano8"},     # D minor, 60 bpm, felt-piano eighth ostinato
    "B": {"root": 36, "bar": 3.75, "pulse": "pizz"},      # C minor, 64 bpm, pizzicato cello quarters + soft piano
    "C": {"root": 40, "bar": 4.4, "pulse": "heart"},      # E minor, ~55 bpm, low heartbeat + piano quarters
}
PROG = {"i": (0, [0, 3, 7]), "VI": (-4, [-4, 0, 3]), "III": (3, [3, 7, 10]), "VII": (-2, [-2, 2, 5])}
MOTIF = [(0, 7, 2.0), (2, 3, 1.5), (4, 2, 3.0), (7, 0, 1.0)]   # (beat in 2-bar phrase, semis above root+24, beats)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def rng_for(seed):
    return np.random.default_rng(seed)


R = rng_for(11)


def cello(f, dur, amp, att=1.4, rel=1.8, trem=0.0):
    n = int((dur + rel) * SR)
    t = np.arange(n) / SR
    vib = 0.0025 * np.sin(2 * np.pi * 5.1 * t + R.uniform(0, 6)) * np.clip(t / 2.5, 0, 1)
    drift = 0.0008 * np.sin(2 * np.pi * 0.13 * t + R.uniform(0, 6))
    ph = 2 * np.pi * np.cumsum(f * (1 + vib + drift)) / SR
    x = np.zeros(n, dtype=np.float32)
    for k in range(1, 48):
        fk = k * f
        if fk > 4500:
            break
        body = 1 + 1.6 * np.exp(-((fk - 260) / 110) ** 2) + 1.1 * np.exp(-((fk - 620) / 180) ** 2) \
            + 0.5 * np.exp(-((fk - 1500) / 400) ** 2)
        x += (k ** -1.15 * body * np.sin(k * ph + R.uniform(0, 6))).astype(np.float32)
    bow = bandnoise(n, f * 1.5, f * 6) * 0.02
    e = np.clip(t / att, 0, 1) ** 2 * np.where(t > dur, np.exp(-(t - dur) * 4.5 / rel), 1)
    e *= 1 + 0.08 * np.sin(2 * np.pi * 0.21 * t)            # slow bow pressure
    if trem:
        e *= 1 - trem * (0.5 + 0.5 * np.sin(2 * np.pi * 6.5 * t))
    y = (x / 6 + bow) * e
    return (lowpass(y, 3200) * amp).astype(np.float32)


def pizz(f, amp):
    n = int(2.2 * SR); t = np.arange(n) / SR
    x = sum(k ** -1.3 * np.sin(2 * np.pi * k * f * t) * np.exp(-t * (3 + 2.2 * k)) for k in range(1, 14) if k * f < 4000)
    x = x * np.minimum(1, t / 0.003) + bandnoise(n, 200, 2500) * np.exp(-t * 90) * 0.05
    return (lowpass(x, 2500) * amp * 0.6).astype(np.float32)


def piano(f, vel, hold=5.0):
    n = int((hold + 1.2) * SR); t = np.arange(n) / SR
    B = 0.00035
    x = np.zeros(n)
    for k in range(1, 24):
        fk = k * f * np.sqrt(1 + B * k * k)
        if fk > 7000:
            break
        a = k ** -1.0 * np.exp(-k * (0.55 - 0.3 * vel))          # felt: dull, brighter when harder
        d = (0.45 + 0.32 * k) * (f / 260) ** 0.45
        for det in (-0.0004, 0.0004):                             # two strings beating
            x += a * np.sin(2 * np.pi * fk * (1 + det) * t + R.uniform(0, 6)) * np.exp(-t * d)
    x *= np.minimum(1, t / 0.006)
    x *= np.where(t > hold, np.exp(-(t - hold) * 6), 1)           # damper
    thump = bandnoise(n, 60, 900) * np.exp(-t * 60) * 0.25         # felt hammer
    y = lowpass(x / 4 + thump, 2400 + 3000 * vel)
    return (y * vel).astype(np.float32)


def heart(amp):
    n = int(0.5 * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * (45 + 30 * np.exp(-25 * t)) * t) * np.exp(-9 * t)
    return (x * amp).astype(np.float32)


def bandnoise(n, lo, hi):
    X = np.fft.rfft(R.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, n).astype(np.float32) * 3


def lowpass(x, fc):
    return sosfilt(butter(2, min(fc, SR / 2 - 100), fs=SR, output="sos"), x)


def reverb(x, rt=3.6, seed=3):
    r = rng_for(seed)
    n = int(rt * SR); t = np.arange(n) / SR
    ir = np.stack([r.standard_normal(n), r.standard_normal(n)], 1) * np.exp(-6.9 * t / rt)[:, None]
    ir = sosfilt(butter(2, 4200, fs=SR, output="sos"), ir, axis=0)
    ir[: int(0.025 * SR)] = 0                                    # pre-delay
    ir /= np.sqrt((ir ** 2).sum(0))
    return np.stack([fftconvolve(x[:, 0], ir[:, 0])[: len(x)], fftconvolve(x[:, 1], ir[:, 1])[: len(x)]], 1)


class Bus:
    def __init__(self, dur):
        self.x = np.zeros((int((dur + 8) * SR), 2), dtype=np.float32)

    def add(self, t, y, pan=0.0, g=1.0):
        a = int(t * SR)
        if a >= len(self.x):
            return
        y = y[: len(self.x) - a] * g
        self.x[a:a + len(y), 0] += y * np.sqrt(0.5 * (1 - pan))
        self.x[a:a + len(y), 1] += y * np.sqrt(0.5 * (1 + pan))


def sections(m):
    h = m["hits"]
    order = [("cold", 0), ("motif", h["motif"]), ("pulse", h["demo"]), ("lift", h["lift_sell"]),
             ("pulse2", h["wallet_flow"]), ("tension", h["tension_refusal"]), ("hood", h["hood"]),
             ("recap", h["recap"]), ("swell", h["swell_close"]), ("tail", h["endcard"])]
    out = []
    for i, (name, a) in enumerate(order):
        b = order[i + 1][1] if i + 1 < len(order) else m["duration"]
        out.append((name, float(a), float(b)))
    return out


def render(cid, m):
    c = CANDS[cid]
    root, kind = c["root"], c["pulse"]
    D = float(m["duration"])
    cel, pno, pul = Bus(D), Bus(D), Bus(D)
    prog_for = {"motif": ["i", "i", "VI", "VI"], "pulse": ["i", "VI", "III", "VII"], "lift": ["VI", "III", "VII", "i"],
                "pulse2": ["i", "VI", "III", "VII"], "hood": ["i", "VI"], "recap": ["VI", "III", "VII", "i"],
                "swell": ["VI", "i"]}
    gain = {"motif": 0.6, "pulse": 0.8, "lift": 1.0, "pulse2": 0.8, "hood": 0.75, "recap": 1.0, "swell": 1.15}
    bars_log = []
    for name, a, b in sections(m):
        dur = b - a
        nb = max(1, int(round(dur / c["bar"])))
        bl = dur / nb
        bars_log += [round(a + i * bl, 3) for i in range(nb)]
        beat = bl / 4
        if name == "cold":
            s = a + 1.4                                           # after the lamp click
            cel.add(s, cello(hz(root), b - s + 0.5, 0.55, att=4.0, rel=2.5), -0.15)
            cel.add(s + 5.0, cello(hz(root + 7), b - s - 4.5, 0.22, att=3.0, rel=2.5), 0.2)
            continue
        if name == "tension":
            cel.add(a, cello(hz(root), dur + 0.3, 0.36, att=0.8, rel=1.5), -0.15)
            cel.add(a + 0.4, cello(hz(root + 13), dur, 0.17, att=2.0, rel=1.5, trem=0.6), 0.25)   # b2 cluster, tremolo
            for i in range(nb):
                pno.add(a + i * bl, piano(hz(root + 13 + (12 if i % 2 else 0)), 0.24, 2.5), 0.2)
            continue
        if name == "tail":
            pno.add(a + 0.35, piano(hz(root + 12), 0.4, 6.0), 0.0)
            pno.add(a + 0.35, piano(hz(root + 19), 0.25, 6.0), 0.15)
            cel.add(a, cello(hz(root), dur + 0.5, 0.45 * np.exp(0), att=0.3, rel=3.5), -0.1)
            continue
        g = gain[name]
        prog = prog_for[name]
        bars_per_chord = 2 if name in ("pulse", "pulse2", "motif") else 1
        for i in range(nb):
            t0 = a + i * bl
            ch = prog[(i // bars_per_chord) % len(prog)]
            bass, tones = PROG[ch]
            if i % bars_per_chord == 0:
                span = bl * min(bars_per_chord, nb - i)
                cel.add(t0, cello(hz(root + bass), span + 0.2, 0.55 * g, att=1.2, rel=1.6), -0.15)
                if name in ("lift", "recap", "swell"):        # upper cello line on lifts
                    top = root + 12 + tones[2 if i % 2 else 1]
                    cel.add(t0 + 0.1, cello(hz(top), span, 0.3 * g, att=1.6, rel=1.8), 0.3)
            # pulse under demo / lifts (not under the motif intro)
            if name != "motif":
                lead_gap = (a + dur) - 0.8 if name in ("pulse",) else None   # dip ~0.8 s before the lift
                if kind == "piano8":
                    pat = [0, 7, 12, 7, 0, 7, 12 + (3 if ch in ("i", "III") else 4), 7]
                    for j, s in enumerate(pat):
                        tt = t0 + j * beat / 2 + R.normal(0, 0.006)
                        if lead_gap and tt > lead_gap:
                            continue
                        v = (0.28 if j % 2 else 0.38) * g * (0.75 if name == "hood" else 1)
                        pul.add(tt, piano(hz(root + 12 + bass + s), v, beat * 0.45), 0.1)
                elif kind == "pizz":
                    for j in range(4):
                        tt = t0 + j * beat
                        if lead_gap and tt > lead_gap:
                            continue
                        pul.add(tt, pizz(hz(root + bass + (0 if j % 2 == 0 else 7)), 0.5 * g), -0.05)
                        pul.add(tt + beat / 2, piano(hz(root + 24 + bass + 7), 0.14 * g, beat * 0.4), 0.2)
                else:
                    for j in range(4):
                        tt = t0 + j * beat
                        if lead_gap and tt > lead_gap:
                            continue
                        if j in (0, 2):
                            pul.add(tt, heart(0.55 * g), 0.0)
                        pul.add(tt, piano(hz(root + 12 + bass + (7 if j % 2 else 12)), 0.2 * g, beat * 0.8), 0.15)
            # motif: every phrase in motif section, every 4 bars elsewhere, octave up in recap/swell
            phrase = i % 2 == 0 and (name in ("motif", "lift", "recap", "swell") or i % 4 == 0)
            if phrase and name != "hood":
                up = 12 if name in ("recap", "swell") else 0
                for bt, semi, ln in MOTIF:
                    tt = t0 + bt * beat
                    if tt >= b - 0.2:
                        continue
                    v = (0.42 if name == "motif" else 0.36) * g
                    pno.add(tt, piano(hz(root + 24 + semi + up), v, ln * beat), 0.25)
                    if name in ("lift", "recap", "swell"):
                        pno.add(tt + 0.012, piano(hz(root + 12 + semi + up), v * 0.5, ln * beat), -0.1)
            if name == "motif" and i % 2 == 1:                     # left-hand low note answering
                pno.add(t0 + beat, piano(hz(root + 12 + bass), 0.28, 3 * beat), -0.2)
    dry = cel.x * 0.9 + pno.x * 0.8 + pul.x * 0.7
    wet = reverb(cel.x * 0.5 + pno.x * 0.9 + pul.x * 0.4)
    mix = dry + wet * 0.55
    # master automation: section energy, dip before the lift, 2 s in, fade on the tail
    t = np.arange(len(mix)) / SR
    auto = np.ones(len(mix))
    for name, a, b in sections(m):
        if name == "motif":
            pass
        if name == "lift":
            dip = (t > a - 0.9) & (t < a)
            auto[dip] *= 0.45
    sw = [s for s in sections(m) if s[0] == "swell"][0]
    auto *= 1 + 0.35 * np.clip((t - sw[1]) / max(0.5, sw[2] - sw[1]), 0, 1) * (t < sw[2])   # +2.6 dB swell
    auto *= np.clip(t / 2.0, 0, 1)
    fade_start = D - 4.0
    auto *= np.clip(1 - (t - fade_start) / 4.0, 0, 1)
    auto = np.convolve(auto, np.ones(2400) / 2400, mode="same")    # 50 ms smoothing: no clicks
    mix = mix * auto[:, None]
    mix = mix[: int(D * SR)]
    mix = np.tanh(mix / (np.max(np.abs(mix)) + 1e-9) * 1.3) / np.tanh(1.3) * 0.89   # gentle soft-limit, ~-1 dBFS
    return mix, bars_log


def write(path, x):
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())


def from_timeline(m, tl_path):
    tl = json.load(open(tl_path))
    L = {r["id"]: r for r in tl["lines"]}
    S = {s["id"]: s for s in tl["scenes"]}
    e = L["n03e"]
    # v2: the real word time of "Verdict:" from the word-timed captions
    caps = json.load(open(os.path.join(HERE, "..", "film", "public", "captions", "captions.json")))
    vt = next(c["startMs"] / 1000 for c in caps if c["text"].strip().startswith("Verdict") and e["start"] - 0.05 <= c["startMs"] / 1000 <= e["end"])
    h = m["hits"]
    h["motif"] = S["S01"]["start"]
    h["demo"] = S["S03"]["start"]
    h["lift_sell"] = round(vt, 2)
    h["wallet_flow"] = S["S04"]["start"]
    h["tension_refusal"] = round(L["n05b"]["start"] - 0.3, 2)  # v2: n05a was cut
    h["hood"] = S["S06"]["start"]
    h["recap"] = round(L["n07a"]["start"] - 0.2, 2)
    h["swell_close"] = round(L["n07b"]["start"] - 0.2, 2)
    h["endcard"] = S["S08"]["start"] if "S08" in S else round(L["n07b"]["end"] + 1.0, 2)
    m["duration"] = round(float(os.environ.get("FILM_DURATION", tl["duration"])), 3)  # v2: the rendered length (S08 hold)
    names = ["motif", "demo", "lift_sell", "wallet_flow", "tension_refusal", "hood", "recap", "swell_close", "endcard"]
    energy = [2, 3, 4, 3, 2, 3, 4, 5, 2]
    m["beats"] = [m["beats"][0]] + [dict(t=h[k], energy=en, name=old["name"]) for k, en, old in zip(names, energy, m["beats"][1:])]
    m["source"] = f"re-timed from {os.path.relpath(tl_path, HERE)}"
    return m


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    m = json.load(open(MAP))
    if sys.argv[1] == "candidates":
        os.makedirs(os.path.join(HERE, "music"), exist_ok=True)
        for cid in (sys.argv[2:] or CANDS):
            x, bars = render(cid, m)
            p = os.path.join(HERE, "music", f"cand_{cid}.wav")
            write(p, x)
            print(f"{p}  {len(x) / SR:.1f}s  {len(bars)} bars")
        return
    if sys.argv[1] == "edit":
        cid = sys.argv[2]
        if "--from-timeline" in sys.argv:
            m = from_timeline(m, sys.argv[sys.argv.index("--from-timeline") + 1])
            json.dump(m, open(MAP, "w"), indent=1)
            print("sound_map.json re-timed:", m["hits"], "duration", m["duration"])
        x, bars = render(cid, m)
        write(os.path.join(HERE, "music_edit.wav"), x)
        json.dump({"candidate": cid, "duration": round(len(x) / SR, 3), "hits": m["hits"], "bars": bars},
                  open(os.path.join(HERE, "music_edit.json"), "w"), indent=1)
        print(f"music_edit.wav {len(x) / SR:.2f}s, {len(bars)} bars, hits {m['hits']}")
        return
    sys.exit(__doc__)


if __name__ == "__main__":
    main()
