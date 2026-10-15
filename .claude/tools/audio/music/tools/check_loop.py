#!/usr/bin/env python3
"""Objective QA for a rendered song: loop seam, loudness/peaks, spectrum vs reference.

    uv run python tools/check_loop.py output/<name>.wav [--ref tmp/ref_240.wav] [--png-dir tmp]

1. Builds intro + loop x3 exactly as a game would play it (from <name>.loop.json).
2. Seam: sample jump and 2nd-difference at each seam vs. the distribution over the
   whole loop and vs. every other bar line (a downbeat attack is not a click); short-window RMS (10 ms / 50 ms / 400 ms) on both sides of the seam
   vs. the typical adjacent-window change; HF click energy (>6 kHz, 3 ms windows).
3. Loudness: integrated LUFS + true peak via ffmpeg ebur128 (independent of the
   renderer's own meter), for the WAV and the OGG.
4. Spectrum: band-energy split, centroid, rolloff; spectrogram PNG + average-spectrum
   overlay against the reference excerpt.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parent.parent


def ebur128(path: Path) -> dict:
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true",
                        "-f", "null", "-"], capture_output=True, text=True)
    txt = p.stderr[p.stderr.rfind("Summary:"):]
    get = lambda k: float(re.search(rf"{k}:\s+(-?[\d.]+|-inf)", txt)[1])
    return {"I_lufs": get("I"), "LRA": get("LRA"), "true_peak_dbtp": get("Peak")}


def win_rms(x, n):
    k = len(x) // n
    return np.sqrt((x[: k * n].reshape(k, n) ** 2).mean(axis=1) + 1e-12)


def seam_report(play: np.ndarray, loop: np.ndarray, seams: list[int], sr: int, bar: float) -> list[str]:
    mono = play.mean(axis=0)
    lm = loop.mean(axis=0)
    out = []
    d1 = np.abs(np.diff(lm))
    d2 = np.abs(np.diff(lm, 2))
    hp = signal.sosfilt(signal.butter(4, 6000, "high", fs=sr, output="sos"), np.concatenate([lm, lm]))[len(lm):]
    hf = win_rms(hp, int(0.003 * sr))
    for s in seams:
        j1 = abs(mono[s] - mono[s - 1])
        j2 = abs(mono[s + 1] - 2 * mono[s] + mono[s - 1])
        out.append(f"   seam @ {s} ({s / sr:.3f}s): |dx|={j1:.5f} (pctl {100 * np.mean(d1 < j1):.1f} of loop), "
                   f"|d2x|={j2:.5f} (pctl {100 * np.mean(d2 < j2):.1f})")
        # a downbeat attack right at the seam is musical, not a click: compare the largest
        # sample jump within 2 ms of the seam with the same measure at every other bar line
        w = int(0.002 * sr)
        nb = int(round(len(lm) / bar))
        tiled = np.concatenate([lm, lm])
        bl = [np.abs(np.diff(tiled[int(round(k * bar)) - w:int(round(k * bar)) + w])).max() for k in range(1, nb + 1)]
        out.append(f"      max |dx| within 2 ms: seam {bl[-1]:.4f}, other bar lines median {np.median(bl[:-1]):.4f} "
                   f"max {max(bl[:-1]):.4f} -> seam ranks {sum(v < bl[-1] for v in bl[:-1])}/{nb - 1}")
        for ms in (10, 50, 400):
            n = int(ms / 1000 * sr)
            a = np.sqrt((mono[s - n:s] ** 2).mean() + 1e-12)
            b = np.sqrt((mono[s:s + n] ** 2).mean() + 1e-12)
            jump = 20 * np.log10(b / a)
            # baseline: the same measurement at every other bar line inside the loop
            db = []
            for k in range(1, int(round(len(lm) / bar))):
                c = int(round(k * bar))
                if c - n >= 0 and c + n <= len(lm):
                    db.append(10 * np.log10(((lm[c:c + n] ** 2).mean() + 1e-12) / ((lm[c - n:c] ** 2).mean() + 1e-12)))
            db = np.array(db)
            out.append(f"      RMS {ms:3d} ms: before {20 * np.log10(a):6.1f} dB, after {20 * np.log10(b):6.1f} dB, "
                       f"change {jump:+5.2f} dB | other bar lines: median {np.median(db):+.2f}, "
                       f"range {db.min():+.2f}..{db.max():+.2f} -> seam is pctl {100 * np.mean(db < jump):.0f}")
        n = int(0.003 * sr)
        h = np.sqrt((signal.sosfilt(signal.butter(4, 6000, "high", fs=sr, output="sos"), mono[s - 20 * n:s + 20 * n])
                     [19 * n:21 * n] ** 2).mean())
        hpt = signal.sosfilt(signal.butter(4, 6000, "high", fs=sr, output="sos"), tiled)
        hfb = [20 * np.log10(np.sqrt((hpt[int(round(k * bar)) - n:int(round(k * bar)) + n] ** 2).mean()) + 1e-12)
               for k in range(1, nb + 1)]
        out.append(f"      HF click energy at seam: {20 * np.log10(h + 1e-12):.1f} dB "
                   f"(loop median {20 * np.log10(np.median(hf)):.1f}, p99 {20 * np.log10(np.percentile(hf, 99)):.1f}; "
                   f"other bar lines median {np.median(hfb[:-1]):.1f}, max {max(hfb[:-1]):.1f})")
    return out


def spectrum_stats(x, sr):
    f, P = signal.welch(x, sr, nperseg=4096)
    tot = P.sum()
    bands = [(20, 120), (120, 500), (500, 2000), (2000, 6000), (6000, sr / 2)]
    cen = (f * P).sum() / tot
    roll = f[np.searchsorted(np.cumsum(P) / tot, 0.85)]
    return f, P, {"centroid_hz": cen, "rolloff85_hz": roll,
                  "bands_pct": {f"{lo:.0f}-{hi:.0f}": 100 * P[(f >= lo) & (f < hi)].sum() / tot for lo, hi in bands}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("wav", type=Path)
    ap.add_argument("--ref", type=Path, default=ROOT / "tmp" / "ref_240.wav")
    ap.add_argument("--ref-span", default="18.5:117", help="reference section to compare (s:s)")
    ap.add_argument("--png-dir", type=Path, default=ROOT / "tmp")
    ap.add_argument("--tag", default="")
    a = ap.parse_args()
    meta = json.loads(a.wav.with_suffix("").with_suffix(".loop.json").read_text())
    sr, pcm = wavfile.read(a.wav)
    x = pcm.T.astype(np.float64) / 32768
    I, L = meta["loop_start_sample"], meta["loop_length_samples"]
    loop = x[:, I:I + L]
    play = np.concatenate([x[:, :I], loop, loop, loop], axis=1)
    seams = [I + L, I + 2 * L]
    print(f"== {a.wav.name}: {x.shape[1] / sr:.2f}s, intro {I / sr:.2f}s, loop {L / sr:.2f}s "
          f"({meta['loop_bars']} bars), loop {I}..{I + L}")
    print(" Loop seam (played intro + loop x3):")
    bar = L / meta["loop_bars"]
    print("\n".join(seam_report(play, loop, seams[:1], sr, bar)))
    print(f"   seam 2 identical to seam 1: {np.array_equal(play[:, seams[0] - 500:seams[0] + 500], play[:, seams[1] - 500:seams[1] + 500])}")
    if I:
        print(" Intro -> loop transition:")
        print("\n".join(seam_report(play, loop, [I], sr, bar)))

    print(" Loudness (ffmpeg ebur128):")
    shipped = ROOT.parents[2] / "content" / "audio" / "music" / a.wav.with_suffix(".ogg").name
    for f in (a.wav, a.wav.with_suffix(".ogg"), shipped):
        if f.exists():
            m = ebur128(f)
            print(f"   {f.name:<18} I={m['I_lufs']:.1f} LUFS  LRA={m['LRA']:.1f} LU  true peak={m['true_peak_dbtp']:.1f} dBTP")
    clipped = int((np.abs(pcm) >= 32767).sum())
    print(f"   sample peak {20 * np.log10(np.abs(x).max()):.2f} dBFS, clipped samples: {clipped}")
    # energy contour per 4 bars (catches lopsided sections)
    seg = [20 * np.log10(np.sqrt((loop[:, int(i * bar):int((i + 4) * bar)] ** 2).mean())) for i in range(0, meta["loop_bars"], 4)]
    print("   RMS per 4 bars (dB): " + " ".join(f"{v:.1f}" for v in seg))

    print(" Spectrum:")
    f, P, s = spectrum_stats(loop.mean(axis=0), sr)
    print(f"   song: centroid {s['centroid_hz']:.0f} Hz, rolloff85 {s['rolloff85_hz']:.0f} Hz, bands % "
          + ", ".join(f"{k}:{v:.1f}" for k, v in s["bands_pct"].items()))
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(3, 1, figsize=(14, 11))
    ax[2].semilogx(f[1:], 10 * np.log10(P[1:] / P.max()), label=a.wav.stem)
    if a.ref.exists():
        rsr, rp = wavfile.read(a.ref)
        lo, hi = (float(v) for v in a.ref_span.split(":"))
        r = rp[int(lo * rsr):int(hi * rsr)].T.astype(np.float64).mean(axis=0) / 32768
        rf, rP, rs = spectrum_stats(r, rsr)
        print(f"   ref : centroid {rs['centroid_hz']:.0f} Hz, rolloff85 {rs['rolloff85_hz']:.0f} Hz, bands % "
              + ", ".join(f"{k}:{v:.1f}" for k, v in rs["bands_pct"].items()))
        ax[2].semilogx(rf[1:], 10 * np.log10(rP[1:] / rP.max()), label="reference", alpha=0.7)
    ax[2].set_xlim(30, 20000)
    ax[2].set_ylim(-90, 3)
    ax[2].legend()
    ax[2].grid(True, which="both", alpha=0.3)
    ax[2].set_title("average spectrum (dB, each normalized to its max)")
    m = play.mean(axis=0)
    fs, ts, S = signal.spectrogram(m, sr, nperseg=2048, noverlap=1024)
    ax[0].pcolormesh(ts, fs, 10 * np.log10(S + 1e-14), vmin=-130, vmax=-40, shading="auto")
    ax[0].set_yscale("symlog", linthresh=200)
    ax[0].set_ylim(30, 16000)
    for s_ in seams:
        ax[0].axvline(s_ / sr, color="w", ls="--", lw=0.8)
    ax[0].set_title(f"{a.wav.stem}: intro + loop x3 (dashed = loop seams)")
    z = int(0.05 * sr)
    tt = (np.arange(-z, z) / sr) * 1000
    ax[1].plot(tt, play[0, seams[0] - z:seams[0] + z], lw=0.6, label="L")
    ax[1].plot(tt, play[1, seams[0] - z:seams[0] + z], lw=0.6, label="R")
    ax[1].axvline(0, color="k", ls="--")
    ax[1].set_title("waveform +/-50 ms around the first loop seam")
    ax[1].set_xlabel("ms")
    ax[1].legend()
    plt.tight_layout()
    a.png_dir.mkdir(parents=True, exist_ok=True)
    out = a.png_dir / f"{a.wav.stem}{a.tag}_check.png"
    plt.savefig(out, dpi=70)
    print(f"   plot: {out.relative_to(ROOT) if out.is_relative_to(ROOT) else out}")


if __name__ == "__main__":
    sys.exit(main())
