#!/usr/bin/env python3
"""Mix + limiter + mux, from video/:  python tools/master.py film/out/film.mp4 bag-autopsy-demo.mp4

1. <skill>/mix.py mix.json      -> premaster.wav (VO + ducked music + SFX)
2. gain to -14 LUFS + alimiter   -> master_lim.wav (peaks held at -2 dBFS; a plain loudnorm would go dynamic)
3. loudnorm linear on that       -> master.wav (-14 LUFS, -1.5 dBTP), muxed with the picture
"""
import json, os, re, subprocess, sys

MIX = os.environ["MIX_PY"]  # path to the mix script (voice + ducked music + SFX, loudnorm)


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode:
        sys.exit(p.stderr[-3000:])
    return p.stderr


def lufs(f):
    st = run(["ffmpeg", "-hide_banner", "-i", f, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"])
    return json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", st, re.S).group(0))


video, out = sys.argv[1], sys.argv[2]
subprocess.run([sys.executable, MIX, "mix.json"], check=True)
g = -14.0 - float(lufs("premaster.wav")["input_i"]) + 0.3  # the limiter eats a little loudness back
run(["ffmpeg", "-y", "-v", "error", "-i", "premaster.wav", "-af",
     f"volume={g:.2f}dB,alimiter=limit=0.75:attack=5:release=60:level=disabled", "-ar", "48000", "-c:a", "pcm_s24le", "master_lim.wav"])
js = lufs("master_lim.wav")
run(["ffmpeg", "-y", "-v", "error", "-i", "master_lim.wav", "-af",
     f"loudnorm=I=-14:TP=-2.0:LRA=11:measured_I={js['input_i']}:measured_TP={js['input_tp']}:measured_LRA={js['input_lra']}:"
     f"measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true", "-ar", "48000", "-c:a", "pcm_s24le", "master.wav"])
run(["ffmpeg", "-y", "-v", "error", "-i", video, "-i", "master.wav", "-map", "0:v", "-map", "1:a",
     "-map_metadata", "-1", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out])
print(f"premaster {g:+.2f} dB -> master_lim -> master.wav; muxed {out}")
