"""Re-pick a line's take among its cached seeds: Whisper match >= 0.98, pitch range >= 9 st, then the slowest.
  python pick_slow.py narration.json refs/narrator.wav narration/takes n00a,n05a --seeds 5"""
import hashlib, json, os, sys, subprocess, re, difflib
import numpy as np, librosa
from faster_whisper import WhisperModel

lines = {l["id"]: l for l in json.load(open(sys.argv[1]))}
ref, out, ids = sys.argv[2], sys.argv[3], sys.argv[4].split(",")
seeds = int(sys.argv[sys.argv.index("--seeds") + 1]) if "--seeds" in sys.argv else 5
refsig = open(ref, "rb").read()[:4096].hex()
w = lambda t: re.findall(r"[a-z0-9']+", t.lower().replace("%", " percent"))
asr = WhisperModel("small.en", device="cpu", compute_type="int8")
rep = json.load(open(os.path.join(out, "report.json")))
for lid in ids:
    ln = lines[lid]; sp = ln.get("spoken", ln["caption"])
    ex, cfg, temp = ln.get("exaggeration", 0.6), ln.get("cfg", 0.4), ln.get("temperature", 0.7)
    cands = []
    for s in range(seeds):
        key = hashlib.sha1(json.dumps([sp, s, ex, cfg, temp, False, refsig]).encode()).hexdigest()[:16]
        p = os.path.join(out, "cache", f"{lid}_{key}.wav")
        if not os.path.exists(p): continue
        heard = " ".join(x.text for x in asr.transcribe(p, language="en", beam_size=5)[0])
        m = max(difflib.SequenceMatcher(None, w(t), w(heard)).ratio() for t in (sp, ln["caption"]))
        y, sr = librosa.load(p, sr=16000); y, _ = librosa.effects.trim(y, top_db=35)
        f0, vf, _ = librosa.pyin(y, fmin=60, fmax=400, sr=sr); f0 = f0[vf & ~np.isnan(f0)]
        rng = 12 * np.log2(np.percentile(f0, 95) / np.percentile(f0, 5))
        dur = len(y) / sr
        print(f"{lid} seed{s} match {m:.3f} range {rng:4.1f} dur {dur:.2f} wpm {len(w(sp))/dur*60:.0f}")
        cands.append((m >= 0.98 and rng >= 9, dur, m, p, heard))
    best = max(cands)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", best[3], "-ar", "24000", "-ac", "1", os.path.join(out, lid + ".wav")], check=True)
    rep[lid] = {"score": round(best[2], 3), "heard": best[4], "take": best[3]}
    print("picked", lid, os.path.basename(best[3]))
json.dump(rep, open(os.path.join(out, "report.json"), "w"), indent=1)
