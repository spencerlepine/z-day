#!/usr/bin/env python3
"""Diagnose a loop-seam problem: renders each part solo and prints its RMS in the window
just before vs just after the seam, and its largest sample jump at the seam vs at every
other bar line (each solo is loudness-normalized, so compare columns, not rows).

    uv run python tools/seam_parts.py song-schemas/<name>.yaml [--ms 400]
"""
import argparse, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import generate as g

ap = argparse.ArgumentParser(); ap.add_argument("model", type=Path); ap.add_argument("--ms", type=int, default=400)
a = ap.parse_args()
base = g.load_song(a.model.resolve())
n = int(a.ms / 1000 * g.SR)
print(f"part        before   after  change (dB, {a.ms} ms windows around the loop seam)   max jump at seam / at other bar lines")
for pname in base.model["parts"]:
    song = g.load_song(a.model.resolve())
    for sec in song.sections:
        sec["parts"] = {k: v for k, v in (sec.get("parts") or {}).items() if k == pname}
    song.model["output"] = None
    audio, I, L, *_ = g.render(song)
    loop = audio[:, I:I + L].mean(axis=0)
    if not np.any(loop):
        continue
    bef = np.sqrt((loop[-n:] ** 2).mean()) + 1e-9; aft = np.sqrt((loop[:n] ** 2).mean()) + 1e-9
    nb = song.loop_steps // song.steps_per_bar; bar = L / nb; w = int(0.002 * g.SR)
    t2 = np.concatenate([loop, loop])
    jumps = [np.abs(np.diff(t2[int(round(k * bar)) - w:int(round(k * bar)) + w])).max() for k in range(1, nb + 1)]
    print(f"{pname:<10} {20*np.log10(bef):7.1f} {20*np.log10(aft):7.1f} {20*np.log10(aft/bef):+7.2f}"
          f"      {jumps[-1]:.4f} / {max(jumps[:-1]):.4f}")
