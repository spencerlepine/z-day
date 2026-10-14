"""Loop validation: is the loop seam as smooth as the song's own bar lines?

Used by generate.py (every render is validated; a failing song is not written to
output/) and by tools/check_loop.py. All checks compare the seam (end of loop ->
start of loop) with every other bar line *inside* the loop, so a song is never
judged against an arbitrary absolute number: the seam just must not be rougher
than the song's normal bar-to-bar transitions.

Checks (each one PASS/FAIL):
  click       FAIL if the seam is sharper (2nd difference within 2 ms) than 1.1 x every other bar
              line AND its >6 kHz energy is within 6 dB of the brightest bar line: a
              discontinuity does both, a clean musical attack (soft piano) only the first
  stem_click  the same click test on the drum-free pitched parts, so drum hits on bar lines
              cannot mask a discontinuity in a sustained instrument
  hf_click    >6 kHz energy within 3 ms of the seam         <= loudest other bar line + 3 dB
  rms_50ms    RMS change across the seam (50 ms windows)    inside the other bar lines' range (+-1.5 dB)
  rms_400ms   RMS change across the seam (400 ms windows)   inside the other bar lines' range (+-1.5 dB)
  bar_level   last bar vs first bar level                   <= largest bar-to-bar change elsewhere (+1 dB) and <= 4 dB
  phrase      last 2 bars vs first 2 bars level             <= 3 dB ("continues the way it started")
  tone        last bar vs first bar spectral balance        <= largest bar-to-bar change elsewhere (+3 points)
              (share-weighted: how much of the energy moves between bands, so a near-empty
              band swinging between 0.0% and 0.1% cannot dominate)
  repeat      seam 1 and seam 2 identical when looped x3    (the loop is exactly periodic)
The same checks run at the intro -> loop hand-off when the song has an intro.
"""
from __future__ import annotations

import numpy as np
from scipy import signal

BANDS = [(20, 120), (120, 500), (500, 2000), (2000, 8000)]


def _db(x):
    return 20 * np.log10(np.sqrt(np.mean(np.square(x))) + 1e-9)


def _bar_lines(nb, bar):
    return [int(round(k * bar)) for k in range(nb + 1)]


def _measure_line(play, hp, c, sr):
    w2, w3 = int(0.002 * sr), int(0.003 * sr)
    out = {"click": float(np.abs(np.diff(play[c - w2:c + w2], 2)).max()),
           "hf": 20 * np.log10(np.sqrt(np.mean(hp[c - w3:c + w3] ** 2)) + 1e-12)}
    for ms in (50, 400):
        n = int(ms / 1000 * sr)
        out[f"rms_{ms}ms"] = _db(play[c:c + n]) - _db(play[c - n:c])
    return out


def _band_share(x, sr):
    """Fraction of the bar's energy in each band (sums to ~1)."""
    f, P = signal.welch(x, sr, nperseg=min(4096, len(x)))
    tot = P.sum() + 1e-20
    return np.array([P[(f >= lo) & (f < hi)].sum() / tot for lo, hi in BANDS])


def _tone_dist(a, b):
    """Share of the energy that moves between bands (total variation, 0..1)."""
    return 0.5 * float(np.abs(a - b).sum())


def _click_on(sig, sr, intro, loop_len, loop_bars):
    """Seam vs bar-line click measures for one mono signal (used for the drum-free stem)."""
    loop = sig[intro:intro + loop_len]
    play = np.concatenate([sig[:intro], loop, loop, loop])
    hp = signal.sosfilt(signal.butter(4, 6000, "high", fs=sr, output="sos"), play)
    bar, base = loop_len / loop_bars, intro + loop_len
    inner = [_measure_line(play, hp, base + int(round(k * bar)), sr) for k in range(1, loop_bars)]
    return _measure_line(play, hp, base, sr), inner


def validate(audio: np.ndarray, sr: int, intro: int, loop_len: int, loop_bars: int,
             stem: np.ndarray | None = None) -> dict:
    """audio: (2, n) float; stem: optional (2, n) drum-free pitched mix.
    Returns {"passed": bool, "checks": [...], "lines": [str]}."""
    mono = audio.mean(axis=0)
    loop = mono[intro:intro + loop_len]
    bar = loop_len / loop_bars
    # play order as the game would: intro, loop, loop, loop
    play = np.concatenate([mono[:intro], loop, loop, loop])
    hp = signal.sosfilt(signal.butter(4, 6000, "high", fs=sr, output="sos"), play)
    lines = _bar_lines(loop_bars, bar)
    # inner bar lines measured in the *second* loop copy (steady state, real neighbours)
    base = intro + loop_len
    inner = [_measure_line(play, hp, base + c, sr) for c in lines[1:-1]]
    seam = _measure_line(play, hp, base, sr)       # end of loop 1 -> start of loop 2

    checks = []

    def add(name, ok, detail):
        checks.append({"name": name, "passed": bool(ok), "detail": detail})

    def grade(label, s, ref):
        mx_click = max(r["click"] for r in ref)
        mx_hf = max(r["hf"] for r in ref)
        # a real click is a discontinuity: sharper than every bar line AND it sprays high
        # frequencies above every bar line (a strong but clean attack only does the first)
        sharp, bright = s["click"] > 1.1 * mx_click + 1e-4, s["hf"] > mx_hf - 6.0
        add(f"{label}click", not (sharp and bright),
            f"max 2nd diff {s['click']:.4f} vs other bar lines max {mx_click:.4f}; "
            f"HF {s['hf']:.1f} vs {mx_hf:.1f} dB")
        add(f"{label}hf_click", s["hf"] <= mx_hf + 3.0, f"HF {s['hf']:.1f} dB vs other bar lines max {mx_hf:.1f} dB")
        for k in ("rms_50ms", "rms_400ms"):
            lo, hi = min(r[k] for r in ref), max(r[k] for r in ref)
            add(f"{label}{k}", lo - 1.5 <= s[k] <= hi + 1.5,
                f"change {s[k]:+.2f} dB vs other bar lines {lo:+.2f}..{hi:+.2f}")

    grade("", seam, inner)

    # bar / phrase level and tone continuity (end of loop vs start of loop)
    bars = [loop[lines[k]:lines[k + 1]] for k in range(loop_bars)]
    lvl = np.array([_db(b) for b in bars])
    steps = np.abs(np.diff(lvl))
    d_bar = abs(lvl[-1] - lvl[0])
    add("bar_level", d_bar <= min(steps.max() + 1.0, 4.0),
        f"last bar {lvl[-1]:.1f} dB vs first {lvl[0]:.1f} dB (diff {d_bar:.2f}; largest elsewhere {steps.max():.2f})")
    if loop_bars >= 4:
        d_ph = abs(_db(np.concatenate(bars[-2:])) - _db(np.concatenate(bars[:2])))
        add("phrase", d_ph <= 3.0, f"last 2 bars vs first 2 bars differ by {d_ph:.2f} dB (limit 3)")
    tone = [_band_share(b, sr) for b in bars]
    tsteps = [_tone_dist(tone[k + 1], tone[k]) for k in range(loop_bars - 1)]
    d_tone = _tone_dist(tone[-1], tone[0])
    add("tone", d_tone <= max(tsteps) + 0.03,
        f"{100 * d_tone:.1f}% of energy shifts band vs largest bar-to-bar elsewhere {100 * max(tsteps):.1f}%")
    s1, s2 = base, base + loop_len
    add("repeat", np.array_equal(play[s1 - 512:s1 + 512], play[s2 - 512:s2 + 512]),
        "seam 1 and seam 2 bit-identical")

    if intro:
        grade("intro_", _measure_line(play, hp, intro, sr), inner)

    if stem is not None and np.any(stem):
        # the same click test on the pitched parts alone: drum hits on bar lines can no longer
        # mask a discontinuity in a sustained instrument
        ss, sinner = _click_on(stem.mean(axis=0), sr, intro, loop_len, loop_bars)
        mxc, mxh = max(r["click"] for r in sinner), max(r["hf"] for r in sinner)
        bad = ss["click"] > 1.1 * mxc + 1e-5 and ss["hf"] > mxh - 6.0
        add("stem_click", not bad, f"pitched parts only: 2nd diff {ss['click']:.4f} vs {mxc:.4f}, "
            f"HF {ss['hf']:.1f} vs {mxh:.1f} dB")

    passed = all(c["passed"] for c in checks)
    out = [f"   loop validation: {'PASS' if passed else 'FAIL'}"]
    for c in checks:
        out.append(f"     {'ok  ' if c['passed'] else 'FAIL'} {c['name']:<16} {c['detail']}")
    return {"passed": passed, "checks": checks, "lines": out}
