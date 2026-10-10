#!/usr/bin/env python3
"""Render + QA one or more song models and print one summary row each.

    uv run python tools/qa.py song-schemas/a.yaml song-schemas/b.yaml ...
    uv run python tools/qa.py --all

Columns: length, LUFS (ffmpeg), true peak WAV/OGG, loudness range, out-of-key notes,
limiter reduction, loop-seam 400 ms energy change as a percentile of the loop's own bar
lines, the loop validation result (PASS/FAIL, see loopcheck.py), determinism, warnings.
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def run(*cmd):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True).stdout


def grab(pat, txt, default="?"):
    m = re.search(pat, txt)
    return m.group(1) if m else default


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("models", nargs="*", type=Path)
    ap.add_argument("--all", action="store_true")
    a = ap.parse_args()
    models = sorted((ROOT / "song-schemas").glob("*.yaml")) if a.all else a.models
    py = sys.executable
    print(f"{'track':<28}{'len':>8}{'LUFS':>7}{'TPwav':>7}{'TPogg':>7}{'LRA':>6}{'key':>5}{'lim':>6}"
          f"{'seam%':>7}{'loop':>6}{'det':>5}  warnings")
    for m in models:
        name = Path(m).stem
        r = run(py, "generate.py", str(m))
        c = run(py, "tools/check_loop.py", f"output/{name}.wav")
        run(py, "generate.py", str(m), "--out", "tmp/det", "--no-ogg", "--force")
        out = ROOT / "output" / f"{name}.wav"
        det = out.exists() and (ROOT / "tmp/det" / f"{name}.wav").read_bytes() == out.read_bytes()
        wav = re.search(rf"{re.escape(name)}\.wav\s+I=(-?[\d.]+) LUFS\s+LRA=([\d.]+) LU\s+true peak=(-?[\d.]+)", c)
        ogg = re.search(rf"{re.escape(name)}\.ogg\s+I=(-?[\d.]+) LUFS\s+LRA=([\d.]+) LU\s+true peak=(-?[\d.]+)", c)
        hf = re.search(r"HF click energy at seam: (-?[\d.]+) dB.*max (-?[\d.]+)\)", c)
        warns = [w.strip()[:60] for w in re.findall(r"WARNING: (.*)", r)]
        print(f"{name:<28}{grab(r'= ([\d.]+)s', r):>8}"
              f"{wav[1] if wav else '?':>7}{wav[3] if wav else '?':>7}{ogg[3] if ogg else '?':>7}{wav[2] if wav else '?':>6}"
              f"{grab(r'out-of-key notes: (\d+)', r):>5}{grab(r'reduction (-?[\d.]+)', r):>6}"
              f"{grab(r'RMS 400 ms:.*pctl (\d+)', c):>7}{grab(r'loop validation: (PASS|FAIL)', r):>6}"
              f"{'yes' if det else 'NO':>5}  {'; '.join(warns)}")


if __name__ == "__main__":
    main()
