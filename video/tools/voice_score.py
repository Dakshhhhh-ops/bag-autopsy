"""Delivery numbers per take: wpm, pitch range (5th-95th pct, semitones), median F0.
  python voice_score.py narration.json takes_dir [takes_dir2 ...]"""
import json, re, sys, os
import numpy as np, librosa

lines = {l["id"]: l for l in json.load(open(sys.argv[1]))}
for d in sys.argv[2:]:
    rep = json.load(open(os.path.join(d, "report.json")))
    print("==", d)
    for lid, r in rep.items():
        y, sr = librosa.load(os.path.join(d, lid + ".wav"), sr=16000)
        y, _ = librosa.effects.trim(y, top_db=35)
        n = len(re.findall(r"[a-z0-9']+", lines[lid]["spoken"].lower()))
        wpm = n / (len(y) / sr) * 60
        f0, vf, _ = librosa.pyin(y, fmin=60, fmax=400, sr=sr)
        f0 = f0[vf & ~np.isnan(f0)]
        lo, hi = np.percentile(f0, [5, 95])
        print(f"{lid:7} match {r['score']:.3f}  wpm {wpm:5.0f}  range {12*np.log2(hi/lo):4.1f} st  F0 {np.median(f0):5.0f} Hz  dur {len(y)/sr:5.2f}s")
