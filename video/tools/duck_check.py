#!/usr/bin/env python3
"""Music level under the voice: rebuild the ducked music bed exactly as mix.py does and compare it with the voice in
every 400 ms window where the voice speaks.  python tools/duck_check.py mix.json"""
import json, subprocess, sys
import numpy as np
m = json.load(open(sys.argv[1])); d = m.get("duck", {}); t = m["music"][0]; D = m["duration"]
SR = 16000
def pcm(args):
    return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", *args, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout, np.float32)
vo = pcm(["-i", m["vo"], "-af", "highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=5:release=120"])
mu = pcm(["-i", t["file"], "-i", m["vo"], "-filter_complex",
          f"[0:a]aformat=channel_layouts=stereo,volume={t['gain_db']}dB[m];[1:a]aformat=channel_layouts=stereo,apad=whole_dur={D}[k];"
          f"[m][k]sidechaincompress=threshold={d.get('threshold',0.03)}:ratio={d.get('ratio',8)}:attack={d.get('attack',20)}:release={d.get('release',400)}:makeup=1"])
n = int(0.4 * SR); L = min(len(vo), len(mu)) // n
db = lambda x: 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
v = np.array([db(vo[i*n:(i+1)*n]) for i in range(L)]); u = np.array([db(mu[i*n:(i+1)*n]) for i in range(L)])
sp = v > v.max() - 30
print(f"voice windows {sp.sum()}, median voice-minus-music {np.median(v[sp] - u[sp]):.1f} dB (target 8-12), music in gaps {np.median(u[~sp]):.1f} dBFS vs under voice {np.median(u[sp]):.1f} dBFS")
