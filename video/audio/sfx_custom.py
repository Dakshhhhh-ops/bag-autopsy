#!/usr/bin/env python3
"""Bag Autopsy custom effects, all synthesised in numpy (nothing licensed).

  python sfx_custom.py [sfx]      -> lamp_click_on, lamp_click_off, lamp_whoosh, lamp_pass, tag_flip, drawer_slide,
                                     stamp_hit, ding_sol, tags_bin, room_tone  (48 kHz stereo wav)
"""
import os, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
R = np.random.default_rng(23)


def T(d):
    return np.arange(int(d * SR)) / SR


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], btype="band", fs=SR, output="sos"), x)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, fs=SR, output="sos"), x)


def noise(n):
    return R.standard_normal(n)


def modes(t, freqs, decays, amps):
    return sum(a * np.sin(2 * np.pi * f * t + R.uniform(0, 6)) * np.exp(-t * d) for f, d, a in zip(freqs, decays, amps))


def pad(x, d):
    out = np.zeros(int(d * SR)); out[: len(x)] = x[: len(out)]
    return out


def at(dst, t, x, g=1.0):
    a = int(t * SR); b = min(len(dst), a + len(x))
    dst[a:b] += x[: b - a] * g


def norm(x, peak):
    return x / (np.max(np.abs(x)) + 1e-9) * peak


def switch(t, bright):
    """one mechanical toggle transient: plastic/metal snap + tiny spring ring."""
    snap = bp(noise(len(t)), 1500, 9000) * np.exp(-t * 900)
    ring = modes(t, [3100 * bright, 4870 * bright, 7400 * bright], [180, 260, 400], [0.5, 0.3, 0.15])
    body = modes(t, [420, 980], [120, 200], [0.4, 0.2])
    return snap + ring + body


def thump(t, f0=58):
    return np.sin(2 * np.pi * (f0 + 50 * np.exp(-30 * t)) * t) * np.exp(-t * 7) * np.minimum(1, t / 0.002)


def lamp_click_on():
    t = T(1.6); x = np.zeros(len(t))
    at(x, 0.0, switch(T(0.12), 1.0), 0.9)
    at(x, 0.018, switch(T(0.1), 1.12), 0.45)          # second contact of the toggle
    at(x, 0.01, thump(T(1.2)), 1.1)                    # the lamp's weight
    hum = (np.sin(2 * np.pi * 100 * t) * 0.6 + np.sin(2 * np.pi * 200 * t) * 0.3) * np.clip((t - 0.03) / 0.08, 0, 1) * np.exp(-t * 2.2)
    x += 0.05 * hum                                    # filament/ballast coming up, gone fast
    return norm(x, 0.9)


def lamp_click_off():
    t = T(1.4); x = np.zeros(len(t))
    at(x, 0.0, switch(T(0.12), 0.92), 0.85)
    at(x, 0.022, switch(T(0.1), 1.05), 0.35)
    at(x, 0.012, thump(T(1.0), 52), 0.6)
    hum = (np.sin(2 * np.pi * 100 * t) * 0.6) * np.exp(-t * 40)   # hum cut
    x += 0.04 * hum
    return norm(x, 0.85)


def lamp_whoosh(d=1.3):
    """the cone sweeping across frame: dark, airy, slow; L->R pan."""
    n = int(d * SR); x = np.zeros(n + 4096); w = np.hanning(4096)
    for i in range(0, n, 1024):
        p = i / n
        fc = 220 + 1300 * np.sin(np.pi * p) ** 1.5
        seg = bp(noise(4096), fc * 0.55, fc * 1.8)
        x[i:i + 4096] += seg * w
    x = x[:n] * np.sin(np.pi * np.linspace(0, 1, n)) ** 1.6
    pan = np.linspace(-0.8, 0.8, n)
    st = np.stack([x * np.sqrt(0.5 * (1 - pan)), x * np.sqrt(0.5 * (1 + pan))], 1)
    return norm(st, 0.75)


def lamp_pass():
    """whoosh with the motif click + thump landing at its peak (the section-change transition)."""
    wh = lamp_whoosh()
    n = len(wh); mid = n // 2
    c = np.zeros(n + SR * 2); at(c, mid / SR, lamp_click_on(), 0.7)
    c = c[:n + SR]
    out = np.zeros((len(c), 2)); out[:n] += wh * 0.9
    out += c[:, None] * 0.7
    return norm(out, 0.9)


def tag_flip():
    t = T(0.25); x = np.zeros(len(t))
    flap = bp(noise(int(0.06 * SR)), 900, 6000) * np.exp(-T(0.06) * 70)
    at(x, 0.0, flap, 0.6)
    at(x, 0.045, flap * 1.0, 0.9)                     # card lands
    at(x, 0.047, modes(T(0.05), [2600, 4100], [250, 350], [0.3, 0.15]), 0.6)   # string ring/tick
    return norm(lp(x, 7000), 0.6)


def drawer_slide():
    d = 1.1; t = T(d)
    speed = np.sin(np.pi * np.clip(t / 0.95, 0, 1)) ** 0.8
    roll = bp(noise(len(t)), 120, 1800) * (0.6 + 0.4 * np.sin(2 * np.pi * (18 + 14 * speed) * t)) * speed
    scrape = bp(noise(len(t)), 2500, 7000) * speed * 0.18
    ring = modes(t, [812, 1347, 2209, 3150], [3, 4, 6, 8], [0.06, 0.05, 0.035, 0.02]) * speed
    x = roll + scrape + ring
    stop = np.zeros(len(t) + SR)
    at(stop, 0.95, thump(T(0.6), 70) * 0.7 + modes(T(0.6), [640, 1120, 1890, 2730], [9, 12, 15, 20], [0.5, 0.4, 0.3, 0.2]), 1.0)
    out = np.zeros(len(stop)); out[: len(x)] += x; out += stop * 0.9
    return norm(out, 0.8)


def stamp_hit():
    t = T(1.0); x = np.zeros(len(t))
    at(x, 0.0, thump(T(0.9), 64), 1.0)
    clank = modes(T(0.8), [523, 1187, 1733, 2611, 3920], [7, 9, 12, 16, 22], [0.35, 0.3, 0.22, 0.15, 0.08])
    at(x, 0.002, clank, 0.8)
    at(x, 0.0, bp(noise(int(0.03 * SR)), 300, 5000) * np.exp(-T(0.03) * 140), 0.7)
    return norm(x, 0.9)


def ding_sol():
    t = T(2.4)
    f = 1318.5                                         # E6, clean, sits above the voice
    x = (np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t * 3)
         + 0.08 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 5)) * np.exp(-t * 2.2) * np.minimum(1, t / 0.003)
    return norm(x, 0.55)


def tags_bin(count=17, d=2.6):
    """17 cards dropping into a steel bin: light metallic patter, dense in the middle, thinning out."""
    t = T(d + 0.8)
    L = np.zeros(len(t)); Rr = np.zeros(len(t))
    times = np.sort(0.05 + (d - 0.4) * R.beta(1.6, 2.4, count))
    for k, tt in enumerate(times):
        base = R.uniform(2200, 4800)
        tick = modes(T(0.18), [base, base * 1.47, base * 2.09], [40, 55, 70], [0.4, 0.25, 0.12])
        tap = bp(noise(int(0.02 * SR)), 1200, 6000) * np.exp(-T(0.02) * 220)
        hit = pad(tap, 0.18) * 0.6 + tick
        g = R.uniform(0.45, 1.0); pan = R.uniform(-0.4, 0.4)
        at(L, tt, hit, g * np.sqrt(0.5 * (1 - pan)))
        at(Rr, tt, hit, g * np.sqrt(0.5 * (1 + pan)))
    binring = modes(t, [212, 347, 515], [2.5, 3.5, 4.5], [1, 0.7, 0.5]) * 0.02 * np.clip(t / d, 0, 1)
    out = np.stack([L + binring, Rr + binring], 1)
    return norm(out, 0.7)


def room_tone(d=30.0):
    n = int(d * SR)
    b = np.cumsum(noise(n)); b -= np.convolve(b, np.ones(4801) / 4801, mode="same")   # brown, no DC drift
    air = lp(b, 400) / 40 + bp(noise(n), 300, 2500) * 0.015
    hum = 0.004 * np.sin(2 * np.pi * 50 * np.arange(n) / SR)
    x = air + hum
    f = int(2 * SR); x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    st = np.stack([x, np.roll(x, 911)], 1)
    return norm(st, 0.25)


def write(path, x):
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())


if __name__ == "__main__":
    d = sys.argv[1] if len(sys.argv) > 1 else "sfx"
    os.makedirs(d, exist_ok=True)
    fns = [lamp_click_on, lamp_click_off, lamp_whoosh, lamp_pass, tag_flip, drawer_slide, stamp_hit, ding_sol, tags_bin, room_tone]
    for fn in fns:
        x = fn()
        assert np.isfinite(x).all() and np.max(np.abs(x)) <= 1.0, fn.__name__
        write(os.path.join(d, fn.__name__ + ".wav"), x)
        print(f"{fn.__name__:15} {len(x) / SR:5.2f}s")
