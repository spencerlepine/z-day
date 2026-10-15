#!/usr/bin/env python3
"""Render a song model (song-schemas/<name>.yaml) into seamless-looping game music.

    uv run python generate.py song-schemas/<name>.yaml [--seed N] [--section NAME] [--no-ogg]

Writes output/<name>.wav and output/<name>.loop.json, ships <name>.ogg to content/audio/music/, and prints
a musical sanity report (out-of-key notes, ranges, repetition, length).

Pipeline: model -> note/drum events -> per-note synthesis (all nonlinear processing
happens per note) -> per-part buffers whose tails past the loop end are folded back
onto the loop start -> pan + reverb/delay sends (circular FFT convolution, so the
reverb tail of the loop's end is wrapped into its beginning) -> master EQ ->
loudness normalization -> transparent limiter -> dithered 16-bit WAV + OGG.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import zlib
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

import numpy as np
import yaml
from scipy import signal
from scipy.ndimage import maximum_filter1d, minimum_filter1d, uniform_filter1d

import loopcheck

ROOT = Path(__file__).resolve().parent
# Where a finished .ogg ships: the game's audio tree (<repo>/content/audio/music). The .wav and .loop.json stay in output/.
SHIP_DIR = ROOT.parents[2] / "content" / "audio" / "music"
SR = 44100

# --------------------------------------------------------------------------- pitch

NOTE_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
PC_NAME = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def parse_pc(s: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]*)", s)
    if not m:
        raise ValueError(f"bad pitch class {s!r}")
    return (NOTE_PC[m[1]] + m[2].count("#") - m[2].count("b")) % 12


def note_to_midi(s: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]*)(-?\d)", s)
    if not m:
        raise ValueError(f"bad note {s!r} (expected e.g. A4, Bb3, C#5)")
    return NOTE_PC[m[1]] + m[2].count("#") - m[2].count("b") + 12 * (int(m[3]) + 1)


def midi_name(m: int) -> str:
    return f"{PC_NAME[m % 12]}{m // 12 - 1}"


def hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


# --------------------------------------------------------------------------- chords

CHORD_QUALITIES = {
    "": [0, 4, 7], "maj": [0, 4, 7], "m": [0, 3, 7], "min": [0, 3, 7],
    "dim": [0, 3, 6], "aug": [0, 4, 8], "sus2": [0, 2, 7], "sus4": [0, 5, 7], "sus": [0, 5, 7],
    "5": [0, 7], "6": [0, 4, 7, 9], "m6": [0, 3, 7, 9], "7": [0, 4, 7, 10],
    "m7": [0, 3, 7, 10], "maj7": [0, 4, 7, 11], "m7b5": [0, 3, 6, 10], "dim7": [0, 3, 6, 9],
    "mmaj7": [0, 3, 7, 11], "7sus4": [0, 5, 7, 10], "add9": [0, 4, 7, 14], "madd9": [0, 3, 7, 14],
    "9": [0, 4, 7, 10, 14], "m9": [0, 3, 7, 10, 14], "7b9": [0, 4, 7, 10, 13],
}


@dataclass
class Chord:
    symbol: str
    root: int            # pitch class
    intervals: list[int]
    bass: int            # pitch class of the bass note (slash chords)

    @property
    def pcs(self) -> set[int]:
        return {(self.root + i) % 12 for i in self.intervals} | {self.bass}


def parse_chord(sym: str, transpose: int) -> Chord | None:
    if sym in ("N", "NC", "-"):
        return None
    m = re.fullmatch(r"([A-G][#b]?)([^/]*)(?:/([A-G][#b]?))?", sym)
    if not m or m[2] not in CHORD_QUALITIES:
        raise ValueError(f"unknown chord {sym!r}; qualities: {sorted(CHORD_QUALITIES)}")
    root = (parse_pc(m[1]) + transpose) % 12
    bass = (parse_pc(m[3]) + transpose) % 12 if m[3] else root
    return Chord(sym, root, CHORD_QUALITIES[m[2]], bass)


# --------------------------------------------------------------------------- model

@dataclass
class Note:
    t: float          # start (s), relative to its region (intro or loop)
    dur: float        # gate length (s)
    midi: float
    vel: float
    region: str       # "intro" | "loop"
    step: int         # absolute step (for reports)
    steps: int        # length in steps (grows with ties)
    legato_from: float | None = None
    gain: float = 1.0  # section gain/ramp: applied after drive/crush, like a fader


@dataclass
class Hit:
    t: float
    name: str
    vel: float
    region: str
    midi: float | None = None   # tuned drums


@dataclass
class Song:
    path: Path
    model: dict
    style: dict
    name: str
    tempo: float
    spb: int                  # steps per quarter-note beat
    steps_per_bar: int
    step_s: float
    transpose: int
    sections: list[dict] = field(default_factory=list)   # arrangement, expanded
    intro_steps: int = 0
    loop_steps: int = 0
    warnings: list[str] = field(default_factory=list)


def deep_merge(base: dict, over: dict) -> dict:
    out = dict(base)
    for k, v in (over or {}).items():
        out[k] = deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def load_song(path: Path, section_only: str | None = None) -> Song:
    style = yaml.safe_load((ROOT / "style-guide.yaml").read_text())
    model = yaml.safe_load(path.read_text())
    preset = style["presets"].get(model.get("preset", ""), {})
    # reverb/delay: style defaults <- preset <- song
    for bus in ("reverb", "delay"):
        style[bus] = deep_merge(deep_merge(style[bus], preset.get(bus, {})), model.get(bus, {}))
    style["master"] = deep_merge(style["master"], model.get("master", {}))
    # song-local voice/drum overrides or additions (fork a voice without touching the guide)
    for kind in ("voices", "drums"):
        for k, v in (model.get(kind) or {}).items():
            base = style[kind].get(v.get("base", k), {}) if isinstance(v, dict) else {}
            style[kind][k] = deep_merge(base, {kk: vv for kk, vv in v.items() if kk != "base"})

    num, den = model.get("time_signature", [4, 4])
    spb = int(model.get("steps_per_beat", 4))
    steps_per_bar = int(round(num * spb * 4 / den))
    tempo = float(model["tempo"])
    song = Song(path, model, style, path.stem, tempo, spb, steps_per_bar,
                60.0 / tempo / spb, int(model.get("transpose", 0)))

    arr = model["arrangement"]
    loop_start = model.get("loop_start", arr[0])
    if section_only:
        arr, loop_start = [section_only], section_only
    if loop_start not in arr:
        raise ValueError(f"loop_start {loop_start!r} is not in arrangement")
    li = arr.index(loop_start)
    step = 0
    for i, name in enumerate(arr):
        sec = model["sections"].get(name)
        if sec is None:
            raise ValueError(f"arrangement references unknown section {name!r}")
        bars = int(sec["bars"])
        song.sections.append({"name": name, "start": step, "bars": bars,
                              "region": "intro" if i < li else "loop", **sec})
        step += bars * steps_per_bar
        if i == li - 1:
            song.intro_steps = step
    song.loop_steps = step - song.intro_steps

    # preset sanity
    if preset:
        lo, hi = preset.get("tempo", [0, 999])
        if not lo <= tempo <= hi:
            song.warnings.append(f"tempo {tempo} outside preset range {lo}-{hi}")
        if model.get("mode") not in preset.get("modes", [model.get("mode")]):
            song.warnings.append(f"mode {model.get('mode')} not in preset modes {preset['modes']}")
    return song


def expand_phrase(song: Song, name_or_text, table: str = "phrases") -> list[str]:
    """Return a list of bar strings. Phrases may be a '|' separated string or a list
    whose items are bar strings or names of other phrases."""
    src = song.model.get(table, {})
    if isinstance(name_or_text, str) and name_or_text in src:
        return expand_phrase(song, src[name_or_text], table)
    if isinstance(name_or_text, list):
        out = []
        for item in name_or_text:
            out += expand_phrase(song, item, table)
        return out
    if isinstance(name_or_text, str):
        return [b.strip() for b in name_or_text.split("|") if b.strip()]
    raise ValueError(f"cannot expand phrase {name_or_text!r}")


def section_chords(song: Song, sec: dict) -> list[tuple[int, int, Chord | None]]:
    """(abs_start_step, abs_end_step, chord) covering the section."""
    spec = sec.get("chords")
    if spec is None:
        return []
    bars = expand_phrase(song, spec, "progressions")
    reps = -(-sec["bars"] // len(bars))
    bars = (bars * reps)[: sec["bars"]]
    out, s = [], sec["start"]
    for b in bars:
        toks = b.split()
        fixed = sum(int(t.split(":")[1]) for t in toks if ":" in t)
        free = [t for t in toks if ":" not in t]
        each = (song.steps_per_bar - fixed) // max(1, len(free))
        for t in toks:
            sym, n = (t.split(":")[0], int(t.split(":")[1])) if ":" in t else (t, each)
            out.append((s, s + n, parse_chord(sym, song.transpose)))
            s += n
    return out


def chord_at(chords, step):
    for a, b, c in chords:
        if a <= step < b:
            return c
    return chords[-1][2] if chords else None


TOKEN = re.compile(r"^(?P<acc>[>_]?)(?P<p>r|~|ch|\^\d+[+-]*|[A-G][#b]*-?\d)(?P<stac>')?(?::(?P<d>\d+))?$")


def close_voicing(chord: Chord, lo: int, hi: int, prev: list[int] | None) -> list[int]:
    ivs = sorted(set(i % 12 for i in chord.intervals))[:4]
    cands = []
    for inv in range(len(ivs)):
        pcs = ivs[inv:] + [i + 12 for i in ivs[:inv]]
        for base in range(lo - 12, hi + 1):
            if (base - chord.root - pcs[0]) % 12:
                continue
            v = [base + p - pcs[0] for p in pcs]
            if v[0] >= lo and v[-1] <= hi:
                cands.append(v)
    if not cands:
        return [lo + (chord.root - lo) % 12 + i for i in ivs]
    centre = prev if prev else [(lo + hi) / 2] * 3
    return min(cands, key=lambda v: abs(np.mean(v) - np.mean(centre)) * 2
               + sum(min(abs(n - p) for p in centre) for n in v))


def build_events(song: Song):
    m = song.model
    seed = int(m.get("seed", 0))
    swing = float(m.get("swing", 0.0))
    swing_unit = int(m.get("swing_unit", 2))
    notes: dict[str, list[Note]] = {}
    hits: list[Hit] = []
    voicing_state: dict[str, list[int]] = {}

    def t_of(step: int) -> tuple[float, str]:
        region = "intro" if step < song.intro_steps else "loop"
        rel = step - (song.intro_steps if region == "loop" else 0)
        t = rel * song.step_s
        if swing and rel % (2 * swing_unit) == swing_unit:
            t += swing * swing_unit * song.step_s
        return t, region

    for sec in song.sections:
        chords = section_chords(song, sec)
        gains = sec.get("gain", {})
        for pname, phrase in (sec.get("parts") or {}).items():
            if phrase is None:
                continue
            part = m["parts"].get(pname)
            if part is None:
                raise ValueError(f"section {sec['name']}: unknown part {pname!r}")
            ramp = sec.get("ramp", {}).get(pname)
            sec_steps = sec["bars"] * song.steps_per_bar

            def g(step, base=gains.get(pname, 0), ramp=ramp, s0=sec["start"], n=sec_steps):
                # section gain (dB) plus an optional linear dB ramp across the section
                db = base + (ramp[0] + (ramp[1] - ramp[0]) * (step - s0) / n if ramp else 0)
                return 10 ** (db / 20)
            rng = np.random.default_rng([seed, zlib.crc32(pname.encode()), sec["start"]])
            hum_t = part.get("humanize", {}).get("time_ms", 0) / 1000
            hum_v = part.get("humanize", {}).get("vel", 0)
            if "kit" in part or part.get("role") == "drums":
                _drum_events(song, sec, pname, phrase, chords, g, rng, hum_t, hum_v, t_of, hits)
                continue
            bars = expand_phrase(song, phrase)
            if sec["bars"] % len(bars):
                raise ValueError(f"section {sec['name']} part {pname}: phrase has {len(bars)} bars, "
                                 f"section has {sec['bars']} (must divide evenly)")
            bars = bars * (sec["bars"] // len(bars))
            octave = int(part.get("octave", 4))
            lo, hi = (note_to_midi(x) for x in part.get("range", ["C3", "C5"]))
            gate = float(part.get("gate", 0.95))
            lst = notes.setdefault(pname, [])
            step = sec["start"]
            last_d = song.spb
            for bi, bar in enumerate(bars):
                bar_start, used = step, 0
                for tok in bar.split():
                    mt = TOKEN.match(tok)
                    if not mt:
                        raise ValueError(f"{sec['name']}/{pname} bar {bi + 1}: bad token {tok!r}")
                    d = int(mt["d"]) if mt["d"] else last_d
                    last_d = d
                    p = mt["p"]
                    vel = {"": 0.8, ">": 1.0, "_": 0.5}[mt["acc"]]
                    if hum_v:
                        vel *= 1 + rng.uniform(-hum_v, hum_v)
                    ch = chord_at(chords, step)
                    pitches: list[float] = []
                    if p == "~":
                        for n in lst[-max(1, len(voicing_state.get(pname + ":last", [0]))):]:
                            n.dur += d * song.step_s
                            n.steps += d
                    elif p == "ch":
                        if ch is None:
                            raise ValueError(f"{sec['name']}/{pname}: 'ch' with no chord")
                        v = close_voicing(ch, lo, hi, voicing_state.get(pname))
                        voicing_state[pname] = v
                        pitches = v
                    elif p.startswith("^"):
                        if ch is None:
                            raise ValueError(f"{sec['name']}/{pname}: '{p}' with no chord")
                        k = int(re.match(r"\^(\d+)", p)[1]) - 1
                        ivs = ch.intervals
                        root = 12 * (octave + 1) + (ch.bass if part.get("role") == "bass" and k == 0 else ch.root)
                        pitch = root + ivs[k % len(ivs)] + 12 * (k // len(ivs))
                        if part.get("role") == "bass" and k == 0:
                            pitch = root
                        pitch += 12 * (p.count("+") - p.count("-")) + int(part.get("transpose", 0))
                        pitches = [pitch]
                    elif p != "r":
                        pitches = [note_to_midi(p) + song.transpose + int(part.get("transpose", 0))]
                    if pitches:
                        t, region = t_of(step)
                        if hum_t:
                            t += rng.uniform(0, hum_t)
                        g_len = 0.5 if mt["stac"] else gate
                        prev = lst[-1] if lst else None
                        legato = None
                        if prev and len(pitches) == 1 and prev.step + prev.steps == step:
                            legato = prev.midi
                        new = [Note(t, d * song.step_s * g_len, pm, vel, region, step, d, legato, g(step))
                               for pm in pitches]
                        lst.extend(new)
                        voicing_state[pname + ":last"] = pitches
                    step += d
                    used += d
                if used != song.steps_per_bar:
                    raise ValueError(f"section {sec['name']} part {pname} bar {bi + 1}: "
                                     f"durations sum to {used}, expected {song.steps_per_bar}: '{bar}'")
                assert step == bar_start + song.steps_per_bar
    return notes, hits


DRUM_VEL = {"x": 0.75, "X": 1.0, "o": 0.4, "r": 0.6, "R": 0.95, "f": 0.8}


def _drum_events(song, sec, pname, phrase, chords, g, rng, hum_t, hum_v, t_of, hits):
    grooves = song.model.get("grooves", {})
    if phrase not in grooves:
        raise ValueError(f"section {sec['name']}: unknown groove {phrase!r}")
    sec_steps = sec["bars"] * song.steps_per_bar
    lines = {k: re.sub(r"[|\s]", "", v) for k, v in grooves[phrase].items()}
    fill = sec.get("fill")
    fill_lines = None
    if fill:
        if fill not in grooves:
            raise ValueError(f"section {sec['name']}: unknown fill {fill!r}")
        fill_lines = {k: re.sub(r"[|\s]", "", v) for k, v in grooves[fill].items()}
    names = set(lines) | set(fill_lines or {})
    for name in sorted(names):   # sorted: set order varies per process (hash seed)
        if name not in song.style["drums"]:
            raise ValueError(f"groove {phrase}: unknown drum {name!r}; kit: {sorted(song.style['drums'])}")
        pat = lines.get(name, "")
        if pat and len(pat) % song.steps_per_bar:
            raise ValueError(f"groove {phrase}/{name}: length {len(pat)} is not a multiple of {song.steps_per_bar}")
        for i in range(sec_steps):
            if fill_lines is not None and i >= sec_steps - song.steps_per_bar:
                fp = fill_lines.get(name, "")
                c = fp[i - (sec_steps - song.steps_per_bar)] if fp else "."
            else:
                c = pat[i % len(pat)] if pat else "."
            if c == ".":
                continue
            if c not in DRUM_VEL:
                raise ValueError(f"groove {phrase}/{name}: bad char {c!r} (use . x X o r R f)")
            step = sec["start"] + i
            t, region = t_of(step)
            if hum_t:
                t += rng.uniform(0, hum_t)
            v = DRUM_VEL[c] * g(step) * (1 + (rng.uniform(-hum_v, hum_v) if hum_v else 0))
            dv = song.style["drums"][name]
            midi = None
            if dv.get("tuned"):
                ch = chord_at(chords, step)
                midi = 12 * (dv.get("octave", 2) + 1) + (ch.root if ch else 2)
            if c in "rR":    # 32nd-note roll: two strokes per step
                hits.append(Hit(t, name, v * 0.85, region, midi))
                hits.append(Hit(t + song.step_s / 2, name, v, region, midi))
            elif c == "f":   # flam
                hits.append(Hit(max(0.0, t - 0.018), name, v * 0.4, region, midi))
                hits.append(Hit(t, name, v, region, midi))
            else:
                hits.append(Hit(t, name, v, region, midi))


# --------------------------------------------------------------------------- synthesis

TABLE_N = 4096


@lru_cache(maxsize=512)
def wavetable(kind: str, param: float, nharm: int, drawbars: tuple = ()) -> np.ndarray:
    ph = np.arange(TABLE_N) / TABLE_N
    out = np.zeros(TABLE_N)
    if kind == "sine":
        out = np.sin(2 * np.pi * ph)
    elif kind == "organ":
        for h, lvl in drawbars:
            if h <= nharm:
                out += lvl * np.sin(2 * np.pi * h * ph)
    else:
        for n in range(1, nharm + 1):
            if kind == "saw":
                a = 1 / n
            elif kind == "square":
                a = (1 / n) if n % 2 else 0
            elif kind == "triangle":
                a = ((-1) ** ((n - 1) // 2) / n ** 2) if n % 2 else 0
            elif kind == "pulse":
                a = np.sin(np.pi * n * param) / n
            else:
                raise ValueError(f"unknown wave {kind!r}")
            if a:
                out += a * (np.cos if kind == "pulse" else np.sin)(2 * np.pi * n * ph)
    out -= out.mean()
    return out / (np.abs(out).max() + 1e-12)


def envelope(n_on: int, n_total: int, env: dict) -> np.ndarray:
    a = max(1, int(env.get("a", 0.01) * SR))
    d = max(1, env.get("d", 0.2) * SR)
    s = float(env.get("s", 0.7))
    r = max(1, env.get("r", 0.1) * SR)
    e = np.empty(n_total)
    i = np.arange(n_total, dtype=float)
    att = np.minimum(i / a, 1.0)
    dec = s + (1 - s) * np.exp(-np.maximum(i - a, 0) / (d / 4.6))  # ~ -40 dB after d
    e[:] = np.where(i < a, att, dec)
    if n_on < n_total:
        level = e[min(n_on, n_total - 1)]
        k = np.arange(n_total - n_on)
        e[n_on:] = level * np.exp(-k / (r / 6.9))  # -60 dB after r
    return e


def biquad(kind: str, f: float, q: float = 0.707):
    f = min(max(f, 10.0), SR * 0.45)
    return signal.butter(2, f, kind, fs=SR, output="sos") if q == 0.707 else _peq(kind, f, q)


def peaking(f: float, q: float, gain_db: float):
    """RBJ peaking EQ as SOS (used for guitar/cabinet voicing)."""
    A = 10 ** (gain_db / 40)
    w = 2 * np.pi * min(f, SR * 0.45) / SR
    alpha = np.sin(w) / (2 * q)
    b = np.array([1 + alpha * A, -2 * np.cos(w), 1 - alpha * A])
    a = np.array([1 + alpha / A, -2 * np.cos(w), 1 - alpha / A])
    return signal.tf2sos(b / a[0], a / a[0])


def _peq(kind, f, q):
    w = 2 * np.pi * f / SR
    alpha = np.sin(w) / (2 * q)
    if kind == "bandpass":
        b = [alpha, 0, -alpha]
    else:
        raise ValueError(kind)
    a = [1 + alpha, -2 * np.cos(w), 1 - alpha]
    return signal.tf2sos(np.array(b) / a[0], np.array(a) / a[0])


def render_note(voice: dict, note: Note, release_cap: float | None, rng, cutoff_mult: float = 1.0,
                loop_len: float | None = None) -> np.ndarray:
    """Return stereo (2, n) samples for one note, all nonlinear processing included."""
    env_p = voice.get("env", {})
    rel = env_p.get("r", 0.1)
    n_on = max(1, int(note.dur * SR))
    n_total = n_on + int(rel * SR * 1.05) + 16
    i = np.arange(n_total) / SR

    # pitch curve: glide + delayed vibrato
    midi = np.full(n_total, float(note.midi))
    glide = voice.get("glide", 0)
    if glide and note.legato_from is not None and note.legato_from != note.midi:
        midi += (note.legato_from - note.midi) * np.exp(-i / (glide / 3))
    vib = voice.get("vibrato")
    if vib and vib.get("depth", 0):
        ramp = np.clip((i - vib.get("delay", 0.25)) / 0.25, 0, 1)
        midi += vib["depth"] * ramp * np.sin(2 * np.pi * vib.get("rate", 5.5) * i)

    out = np.zeros((2, n_total))
    for layer in voice["osc"]:
        lm = midi + 12 * layer.get("octave", 0) + layer.get("semitones", 0) + layer.get("detune", 0) / 100
        f = 440.0 * 2 ** ((lm - 69) / 12)
        if voice.get("phase_lock"):
            # Oscillators run on one shared clock, so repeated/overlapping notes of the same
            # pitch add up instead of cancelling. In the loop, the frequency is snapped (by
            # < 0.01 Hz) to a whole number of cycles per loop, so this also holds at the seam.
            f0 = float(f[0])
            fs = round(f0 * loop_len) / loop_len if loop_len else f0
            f = f * (fs / f0)
            phase = (np.cumsum(f) - f[0]) / SR + (fs * note.t) % 1.0
            rng.uniform()   # keep the random stream aligned with unlocked voices
        else:
            phase = np.cumsum(f) / SR
            phase += rng.uniform()  # free-running oscillator phase, seeded
        wave = layer["wave"]
        if wave == "fm":
            idx = layer.get("index", 1.0) * np.exp(-i / max(layer.get("index_decay", 0.3), 1e-3))
            y = np.sin(2 * np.pi * phase + idx * np.sin(2 * np.pi * layer.get("ratio", 2.0) * phase))
        elif wave == "noise":
            y = rng.standard_normal(n_total)
        elif wave == "piano":
            # additive struck string: stretched partials, higher partials decay faster
            y = np.zeros(n_total)
            B = layer.get("inharm", 0.0004)
            tau = layer.get("decay", 3.0) * (261.6 / hz(note.midi)) ** 0.5
            for k in range(1, int(layer.get("partials", 14)) + 1):
                st = k * np.sqrt(1 + B * k * k)
                if f.max() * st > SR * 0.45:
                    break
                amp = k ** -layer.get("rolloff", 1.3) * (1 + 0.4 * np.sin(k * 2.1))  # hammer-position comb
                y += amp * np.sin(2 * np.pi * (phase * st + rng.uniform())) * np.exp(-i / (tau / (1 + 0.35 * (k - 1))))
            y /= 2.2
        else:
            nharm = int(max(1, min(TABLE_N // 2 - 1, (SR * 0.45) / f.max())))
            nharm = int(2 ** (np.floor(np.log2(nharm) * 6) / 6))   # quantize -> fewer cached tables
            db = tuple(sorted((int(k), float(v)) for k, v in (layer.get("drawbars") or {}).items()))
            tab = wavetable(wave, float(layer.get("duty", 0.5)), nharm, db)
            pos = (phase % 1.0) * TABLE_N
            i0 = pos.astype(int)
            frac = pos - i0
            y = tab[i0] * (1 - frac) + tab[(i0 + 1) % TABLE_N] * frac
        pan = layer.get("pan", 0.0)
        lvl = layer.get("level", 1.0)
        out[0] += y * lvl * np.cos((pan + 1) * np.pi / 4) * np.sqrt(2)
        out[1] += y * lvl * np.sin((pan + 1) * np.pi / 4) * np.sqrt(2)

    if voice.get("breath"):
        nb = min(n_total, int(0.08 * SR))
        chiff = rng.standard_normal(nb) * np.exp(-np.arange(nb) / (0.02 * SR))
        chiff = signal.sosfilt(biquad("bandpass", min(hz(note.midi) * 3, 8000), 1.5), chiff)
        out[:, :nb] += voice["breath"] * 8 * chiff

    if voice.get("formants"):
        acc = np.zeros_like(out)
        for fhz, q, gain in voice["formants"]:
            acc += gain * signal.sosfilt(_peq("bandpass", fhz, q), out, axis=1)
        out = acc * 2.5

    if voice.get("pre_highpass"):
        out = signal.sosfilt(biquad("highpass", voice["pre_highpass"]), out, axis=1)
    lp = voice.get("lowpass")
    if voice.get("lowpass_keytrack"):
        lp = hz(note.midi) * voice["lowpass_keytrack"]
    if lp:
        lp *= cutoff_mult
        dark = signal.sosfilt(biquad("lowpass", lp), out, axis=1)
        fe = voice.get("filter_env")
        if fe:
            bright = signal.sosfilt(biquad("lowpass", lp * fe.get("amount", 2.0)), out, axis=1)
            k = np.exp(-i / max(fe.get("decay", 0.1), 1e-3))
            out = dark + (bright - dark) * k
        else:
            out = dark

    out *= envelope(n_on, n_total, env_p) * (note.vel ** 1.4)

    if voice.get("drive"):
        dr = voice["drive"]
        out = np.tanh(out * dr) / np.tanh(dr)
    if voice.get("post_lowpass"):     # "cabinet": tames the fizz that drive creates
        out = signal.sosfilt(signal.butter(4, voice["post_lowpass"], "low", fs=SR, output="sos"), out, axis=1)
    if voice.get("post_highpass"):
        out = signal.sosfilt(biquad("highpass", voice["post_highpass"]), out, axis=1)
    for fhz, q, gdb in voice.get("post_eq") or []:   # peaking EQ after drive: [[Hz, Q, dB], ...]
        out = signal.sosfilt(peaking(fhz, q, gdb), out, axis=1)
    cr = voice.get("crush")
    if cr:
        hold = max(1, int(round(SR / cr.get("rate", SR))))
        if hold > 1:
            out = np.repeat(out[:, ::hold], hold, axis=1)[:, :n_total]
        q = 2 ** (cr.get("bits", 16) - 1)
        out = np.round(out * q) / q
    out *= note.gain
    if release_cap is not None:   # mono voices: cut the tail when the next note starts
        cap = int(release_cap * SR) + int(0.012 * SR)
        if cap < n_total:
            fade = np.linspace(1, 0, int(0.012 * SR))
            out = out[:, :cap].copy()
            out[:, -len(fade):] *= fade
    return out


def render_drum(dv: dict, vel: float, midi: float | None, rng) -> np.ndarray:
    kind = dv["type"]
    dec = dv.get("decay", 0.2)
    n = int((dec * 1.5 + 0.05) * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    if kind == "kick":
        f = dv.get("pitch", 50) + (dv.get("pitch_start", 130) - dv.get("pitch", 50)) * np.exp(-t / 0.035)
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (dec / 3))
        click = signal.sosfilt(biquad("highpass", 1500), noise) * np.exp(-t / 0.004)
        y += dv.get("click", 0.2) * click
    elif kind in ("snare",):
        tone = np.sin(2 * np.pi * dv.get("tone", 190) * t) * np.exp(-t / (dv.get("tone_decay", 0.07) / 3))
        nz = signal.sosfilt(biquad("highpass", dv.get("noise_hp", 1200)), noise)
        nz = signal.sosfilt(biquad("lowpass", dv.get("noise_lp", 7000)), nz)
        y = 0.6 * tone + 0.8 * nz * np.exp(-t / (dv.get("noise_decay", 0.15) / 3))
        if dv.get("rattle"):
            rat = signal.sosfilt(_peq("bandpass", 3200, 2.0), noise) * np.exp(-t / (dv["noise_decay"] / 1.5))
            y += dv["rattle"] * rat
        if dv.get("gate"):   # 80s gated reverb: a dense noise bloom that is cut off hard
            g = int(dv["gate"] * SR)
            bloom = signal.sosfilt(biquad("lowpass", dv.get("gate_lp", 5000)), rng.standard_normal(n))
            bloom = signal.sosfilt(biquad("highpass", 400), bloom) * (1 - np.exp(-t / 0.01)) * np.exp(-t / 0.4)
            bloom[g:] *= np.exp(-np.arange(n - g) / (0.008 * SR))
            y += dv.get("gate_level", 0.6) * bloom
    elif kind == "rim":
        y = np.sin(2 * np.pi * dv.get("tone", 800) * t) * np.exp(-t / (dec / 3))
        y += 0.4 * signal.sosfilt(biquad("highpass", 2500), noise) * np.exp(-t / 0.006)
    elif kind == "metal":   # pick-on-rock / pipe clank: inharmonic partials
        y = np.zeros(n)
        base = dv.get("pitch", 900)
        for k, r in enumerate(dv.get("ratios", [1.0, 2.76, 5.40, 8.93])):
            y += np.sin(2 * np.pi * base * r * t + k) * np.exp(-t / (dec / (3 + k))) / (1 + k * 0.6)
        y += 0.3 * signal.sosfilt(biquad("highpass", 3000), noise) * np.exp(-t / 0.003)
    elif kind == "drip":    # water drop: short upward sine chirp
        f = dv.get("pitch", 1100) * (1 + 1.2 * (1 - np.exp(-t / 0.02)))
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (dec / 3)) * (1 - np.exp(-t / 0.001))
    elif kind in ("hat", "cymbal"):
        y = signal.sosfilt(biquad("highpass", dv.get("hp", 6000)), noise)
        if dv.get("lp"):
            y = signal.sosfilt(biquad("lowpass", dv["lp"]), y)
        y *= np.exp(-t / (dec / 3)) * (1 - np.exp(-t / 0.0015))
    elif kind in ("tom", "timpani"):
        base = hz(midi) if midi is not None else dv.get("pitch", 100)
        f = base * (1 + 0.25 * np.exp(-t / 0.05))
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (dec / 3))
        if kind == "timpani":
            y += 0.35 * np.sin(2 * np.pi * np.cumsum(f * 1.5) / SR) * np.exp(-t / (dec / 5))
            y += 0.15 * signal.sosfilt(biquad("lowpass", 900), noise) * np.exp(-t / 0.03)
    else:
        raise ValueError(f"unknown drum type {kind!r}")
    y *= 10 ** (dv.get("level", 0) / 20) * vel ** 1.3
    fade = min(n, int(0.005 * SR))
    y[-fade:] *= np.linspace(1, 0, fade)
    return y


# --------------------------------------------------------------------------- mixing

def fold(buf: np.ndarray, L: int) -> np.ndarray:
    """Fold everything past L back onto the start (circular wrap of tails)."""
    out = np.zeros(buf.shape[:-1] + (L,))
    out[..., : min(L, buf.shape[-1])] = buf[..., :L]
    pos = L
    while pos < buf.shape[-1]:
        chunk = buf[..., pos:pos + L]
        out[..., :chunk.shape[-1]] += chunk
        pos += L
    return out


def circ_conv(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """Exact circular convolution of x (2, L) with ir (2, n) via FFT."""
    L = x.shape[-1]
    return np.fft.irfft(np.fft.rfft(x, axis=-1) * np.fft.rfft(fold(ir, L), axis=-1), n=L, axis=-1)


def lin_conv(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    return signal.fftconvolve(x, ir, axes=-1)[:, : x.shape[-1]]


def reverb_ir(p: dict, rng) -> np.ndarray:
    t60 = float(p["decay"])
    n = int(SR * t60 * 1.1)
    t = np.arange(n) / SR
    nz = rng.standard_normal((2, n))
    low = signal.sosfilt(biquad("lowpass", p["damping_hz"]), nz, axis=1)
    high = nz - low
    ir = low * 10 ** (-3 * t / t60) + high * 10 ** (-3 * t / (t60 * p["hf_ratio"]))
    ir *= np.minimum(1, t / 0.03)
    for k, (dt, g) in enumerate([(0.011, 0.5), (0.019, 0.4), (0.027, 0.35), (0.041, 0.25)]):
        j = int(dt * SR)
        ir[k % 2, j] += g * 6
        ir[1 - k % 2, j + 37] += g * 4
    ir = np.pad(ir, ((0, 0), (int(p["predelay"] * SR), 0)))
    ir = signal.sosfilt(biquad("highpass", p["return_highpass_hz"]), ir, axis=1)
    ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    return ir * 10 ** (p.get("level", 0) / 20) * 0.5


def delay_ir(p: dict, step_s: float, spb: int) -> np.ndarray:
    d = int(round(p["beats"] * spb * step_s * SR))
    taps = []
    g = 1.0
    while g > 0.004 and len(taps) < 40:
        taps.append(g)
        g *= p["feedback"]
    ir = np.zeros((2, d * (len(taps) + 1) + 1))
    for k, g in enumerate(taps):
        ch = k % 2 if p.get("ping_pong", True) else slice(None)
        ir[ch, d * (k + 1)] += g
    ir = signal.sosfilt(biquad("lowpass", p["lowpass_hz"]), ir, axis=1)
    return ir * 10 ** (p.get("level", 0) / 20)


def k_weight(x: np.ndarray) -> np.ndarray:
    # ITU-R BS.1770 pre-filter (high shelf) + RLB high-pass, designed for SR
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    K = np.tan(np.pi * f0 / SR)
    Vh, Vb = 10 ** (G / 20), 10 ** (G / 40)
    a0 = 1 + K / Q + K * K
    b1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0]
    a1 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    f0, Q = 38.13547087602444, 0.5003270373238773
    K = np.tan(np.pi * f0 / SR)
    a0 = 1 + K / Q + K * K
    b2 = [1, -2, 1]
    a2 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    return signal.lfilter(b2, a2, signal.lfilter(b1, a1, x, axis=-1), axis=-1)


def lufs(x: np.ndarray) -> float:
    y = k_weight(x)
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    n = 1 + (y.shape[-1] - blk) // hop
    if n < 1:
        return -70.0
    ms = np.array([(y[:, i * hop:i * hop + blk] ** 2).mean(axis=1).sum() for i in range(n)])
    l = -0.691 + 10 * np.log10(ms + 1e-12)
    ms = ms[l > -70]
    rel = -0.691 + 10 * np.log10(ms.mean()) - 10
    ms = ms[-0.691 + 10 * np.log10(ms) > rel]
    return float(-0.691 + 10 * np.log10(ms.mean()))


def limiter_gain(x: np.ndarray, ceiling: float, win: int) -> np.ndarray:
    peak = maximum_filter1d(np.abs(x).max(axis=0), size=win)
    g = np.minimum(1.0, ceiling / (peak + 1e-12))
    return uniform_filter1d(minimum_filter1d(g, size=win), size=win)


def true_peak(x: np.ndarray) -> float:
    return float(np.abs(signal.resample_poly(x, 4, 1, axis=-1)).max())


# --------------------------------------------------------------------------- render

def sweep_mult(part: dict, t: float) -> float:
    """Slow filter sweep: cutoff multiplier at time t (region-relative seconds).
    part.sweep = {bars: N, lo: x, hi: y}; exponential-sine between lo and hi, low at t=0."""
    sw = part.get("sweep")
    if not sw:
        return 1.0
    period = sw["bars"] * sw["_bar_s"]
    ph = (t / period) % 1.0
    lo, hi = float(sw.get("lo", 0.5)), float(sw.get("hi", 1.5))
    return lo * (hi / lo) ** (0.5 - 0.5 * np.cos(2 * np.pi * ph))


def render(song: Song, seed_override: int | None = None):
    if seed_override is not None:
        song.model["seed"] = seed_override
    seed = int(song.model.get("seed", 0))
    notes, hits = build_events(song)
    st = song.style
    for pname, part in song.model["parts"].items():
        if part.get("sweep"):
            part["sweep"]["_bar_s"] = song.steps_per_bar * song.step_s
            loop_bars = song.loop_steps // song.steps_per_bar
            if loop_bars % part["sweep"]["bars"]:
                song.warnings.append(f"{pname}: sweep period {part['sweep']['bars']} bars does not divide the "
                                     f"{loop_bars}-bar loop (the sweep will jump at the seam)")
    I = int(round(song.intro_steps * song.step_s * SR))
    L = int(round(song.loop_steps * song.step_s * SR))
    tail = int(6 * SR)

    dry = np.zeros((2, I + L))
    part_levels: dict[str, dict] = {}
    rev_send = np.zeros((2, I + L))
    dly_send = np.zeros((2, I + L))

    def place(region_bufs, t, y):
        buf = region_bufs
        s = int(round(t * SR))
        e = min(buf.shape[-1], s + y.shape[-1])
        buf[:, s:e] += y[:, : e - s]

    tonal = np.zeros((2, I + L))   # dry pitched parts only (no drums): used by the loop validator

    def mix_part(pname, intro_buf, loop_buf, is_drums=False):
        part = song.model["parts"][pname]
        role = part.get("role", pname)
        vol = 10 ** ((st["mix"].get(role, -10) + part.get("volume", 0)) / 20)
        pan = float(part.get("pan", 0.0))
        pg = np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * np.sqrt(2)
        intro = intro_buf[:, :I].copy()
        # intro notes ringing past loop_start are dropped (the hand-off crossfade covers it)
        sig = np.concatenate([intro, fold(loop_buf, L)], axis=1) * vol * pg[:, None]
        for sec in song.sections:   # per-section RMS of this part (dB, before master gain)
            a = int(round(sec["start"] * song.step_s * SR))
            b = a + int(round(sec["bars"] * song.steps_per_bar * song.step_s * SR))
            r = np.sqrt((sig[:, a:b] ** 2).mean()) if b > a else 0
            part_levels.setdefault(pname, {})[sec["name"]] = 20 * np.log10(r + 1e-9)
        dry[:] += sig
        if not is_drums:
            tonal[:] += sig
        rev_send[:] += sig * part.get("reverb", 0.2)
        dly_send[:] += sig * part.get("delay", 0.0)

    for pname, lst in notes.items():
        voice = st["voices"].get(song.model["parts"][pname]["voice"])
        if voice is None:
            raise ValueError(f"part {pname}: unknown voice {song.model['parts'][pname]['voice']!r}")
        rng = np.random.default_rng([seed, zlib.crc32(pname.encode()), 1])
        part = song.model["parts"][pname]
        bufs = {"intro": np.zeros((2, I + tail)), "loop": np.zeros((2, L + tail))}
        mono = song.model["parts"][pname].get("mono", voice.get("glide", 0) > 0)
        loop_notes = [n for n in lst if n.region == "loop"]
        for k, n in enumerate(lst):
            cap = None
            if mono and k + 1 < len(lst) and lst[k + 1].region == n.region:
                cap = lst[k + 1].t - n.t
            elif mono and loop_notes and n is loop_notes[-1]:
                # last note of the loop: cut it where the loop's first note starts after the wrap,
                # exactly as if the song had kept playing
                cap = L / SR - n.t + loop_notes[0].t
            place(bufs[n.region], n.t, render_note(voice, n, cap, rng, sweep_mult(part, n.t),
                                                   L / SR if n.region == "loop" else None))
        mix_part(pname, bufs["intro"], bufs["loop"])

    # drums: one part per kit part name; samples cached per drum with 3 round-robin variants
    drum_parts = [p for p, d in song.model["parts"].items() if "kit" in d or d.get("role") == "drums"]
    if hits and drum_parts:
        rng = np.random.default_rng([seed, 99])
        cache: dict = {}
        bufs = {"intro": np.zeros((2, I + tail)), "loop": np.zeros((2, L + tail))}
        rr: dict[str, int] = {}
        for h in hits:
            dv = st["drums"][h.name]
            k = rr.get(h.name, 0)
            rr[h.name] = k + 1
            key = (h.name, k % 3, h.midi)
            if key not in cache:
                cache[key] = render_drum(dv, 1.0, h.midi, rng)
            y = cache[key] * h.vel ** 1.3
            p = dv.get("pan", 0.0)
            yy = np.vstack([y * np.cos((p + 1) * np.pi / 4), y * np.sin((p + 1) * np.pi / 4)]) * np.sqrt(2)
            place(bufs[h.region], h.t, yy)
        mix_part(drum_parts[0], bufs["intro"], bufs["loop"], is_drums=True)

    # buses: circular on the loop, linear on the intro
    rir = reverb_ir(st["reverb"], np.random.default_rng([seed, 7]))
    dir_ = delay_ir(st["delay"], song.step_s, song.spb)
    wet = np.zeros_like(dry)
    for send, ir in ((rev_send, rir), (dly_send, dir_)):
        wet[:, I:] += circ_conv(send[:, I:], ir)
        if I:
            wet[:, :I] += lin_conv(send[:, :I], ir)
    mix = dry + wet
    if I:
        # Intro hand-off: equal-power crossfade from the intro into the last fraction of a
        # beat of the loop's own ending. The jump at loop_start then is the same
        # transition as the loop seam (end-of-loop -> start-of-loop), so it is seamless,
        # and the intro's tails never leak into the repeating region.
        n = min(I, int(round(float(song.model.get("intro_handoff_beats", 0.5)) * song.spb * song.step_s * SR)))
        th = np.linspace(0, np.pi / 2, n)
        mix[:, I - n:I] = mix[:, I - n:I] * np.cos(th) + mix[:, I + L - n:I + L] * np.sin(th)

    # master EQ (IIR): run on [intro, loop, loop] and keep the steady-state loop copy
    m = st["master"]
    sos = np.vstack([biquad("highpass", m["highpass_hz"]),
                     signal.butter(m.get("lowpass_order", 2), m["lowpass_hz"], "low", fs=SR, output="sos")])
    ext = np.concatenate([mix[:, :I], mix[:, I:], mix[:, I:]], axis=1)
    ext = signal.sosfilt(sos, ext, axis=1)
    mix = np.concatenate([ext[:, :I], ext[:, I + L:]], axis=1)
    w = m.get("stereo_width", 1.0)
    if w != 1.0:
        mid, side = (mix[0] + mix[1]) / 2, (mix[0] - mix[1]) / 2 * w
        mix = np.vstack([mid + side, mid - side])

    # loudness + limiter (limiter computed circularly on the loop)
    out = st["output"]
    target, ceil = out["target_lufs"], 10 ** ((out["true_peak_ceiling"] - 0.5) / 20)   # margin for OGG overshoot
    gain_db = 0.0
    final = mix
    for _ in range(4):
        y = mix * 10 ** (gain_db / 20)
        win = int(0.004 * SR) | 1
        tiled = np.concatenate([y[:, I:], y[:, I:], y[:, I:]], axis=1)
        gl = limiter_gain(tiled, ceil, win)[L:2 * L]
        gi = limiter_gain(y[:, :I], ceil, win) if I else np.zeros(0)
        final = y * np.concatenate([gi, gl])[None]
        err = target - lufs(final)
        gain_db += err
        if abs(err) < 0.05:
            break
    # final safety for inter-sample peaks
    tp = true_peak(final)
    if tp > 10 ** (out["true_peak_ceiling"] / 20):
        final *= 10 ** (out["true_peak_ceiling"] / 20) / tp
    stats = {"part_levels": part_levels, "lufs": lufs(final), "true_peak_dbtp": 20 * np.log10(true_peak(final)),
             "sample_peak_dbfs": 20 * np.log10(np.abs(final).max()), "gain_db": gain_db,
             "limiter_min_gain_db": float(20 * np.log10(np.concatenate([gi, gl]).min())),
             "tonal_stem": tonal * 10 ** (gain_db / 20)}
    return final, I, L, notes, hits, stats


def write_outputs(song: Song, audio: np.ndarray, I: int, L: int, stats: dict, out_dir: Path, ogg: bool, tag="", ogg_dir: Path | None = None):
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = song.name + tag
    rng = np.random.default_rng([int(song.model.get("seed", 0)), 1234])
    tpdf = (rng.uniform(-0.5, 0.5, audio.shape) + rng.uniform(-0.5, 0.5, audio.shape)) / 32767
    pcm = np.clip(np.round((audio + tpdf) * 32767), -32768, 32767).astype(np.int16)
    wav = out_dir / f"{stem}.wav"
    from scipy.io import wavfile
    wavfile.write(wav, SR, pcm.T)
    meta = {
        "title": song.model.get("title"), "model": str(song.path.relative_to(ROOT)) if song.path.is_relative_to(ROOT) else str(song.path),
        "sample_rate": SR, "tempo": song.tempo, "time_signature": song.model.get("time_signature", [4, 4]),
        "seed": int(song.model.get("seed", 0)),
        "intro_bars": song.intro_steps // song.steps_per_bar, "loop_bars": song.loop_steps // song.steps_per_bar,
        "loop_start_sample": I, "loop_end_sample": I + L, "loop_length_samples": L,
        "loop_start_seconds": round(I / SR, 6), "loop_end_seconds": round((I + L) / SR, 6),
        "total_samples": I + L, "duration_seconds": round((I + L) / SR, 3),
        "loudness_lufs": round(stats["lufs"], 2), "true_peak_dbtp": round(stats["true_peak_dbtp"], 2),
        "model_sha1": hashlib.sha1(song.path.read_bytes()).hexdigest(),
        "style_sha1": hashlib.sha1((ROOT / "style-guide.yaml").read_bytes()).hexdigest(),
        "wav_sha1": hashlib.sha1(pcm.tobytes()).hexdigest(),
        "playback": "play from sample 0; when playback reaches loop_end_sample jump to loop_start_sample",
        "loop_validation": {"passed": stats["loop_validation"]["passed"],
                            "failed_checks": [c["name"] for c in stats["loop_validation"]["checks"] if not c["passed"]]},
    }
    (out_dir / f"{stem}.loop.json").write_text(json.dumps(meta, indent=2) + "\n")
    if ogg:
        ogg_dir = ogg_dir or out_dir
        ogg_dir.mkdir(parents=True, exist_ok=True)
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-c:a", "libvorbis",
               "-q:a", str(song.style["output"]["ogg_quality"]), "-map_metadata", "-1",
               "-metadata", f"TITLE={song.model.get('title', stem)}",
               "-metadata", f"LOOPSTART={I}", "-metadata", f"LOOPLENGTH={L}",
               "-fflags", "+bitexact", "-flags:a", "+bitexact", str(ogg_dir / f"{stem}.ogg")]
        subprocess.run(cmd, check=True)
    return wav, meta


# --------------------------------------------------------------------------- report

def report(song: Song, notes: dict, hits: list, I: int, L: int, stats: dict):
    m = song.model
    st = song.style
    tonic = (parse_pc(m["key"]) + song.transpose) % 12
    lines = [f"== {m.get('title')}  ({song.path.name})",
             f"   tempo {song.tempo} BPM, {song.steps_per_bar} steps/bar, intro {song.intro_steps // song.steps_per_bar} bars "
             f"({I / SR:.2f}s) + loop {song.loop_steps // song.steps_per_bar} bars ({L / SR:.2f}s) = {(I + L) / SR:.1f}s"]
    lo_len, hi_len = m.get("target_length", [60, 180])
    if not lo_len <= (I + L) / SR <= hi_len:
        song.warnings.append(f"length {(I + L) / SR:.1f}s outside target {lo_len}-{hi_len}s")
    # key check: note must be in section mode or in the sounding chord
    secs = song.sections
    out_of_key = 0
    for pname, lst in notes.items():
        part = m["parts"][pname]
        voice = st["voices"][part["voice"]]
        rng_v = [note_to_midi(x) for x in voice.get("range", ["C0", "C9"])]
        mids = [n.midi for n in lst]
        lines.append(f"   {pname:<8} {part['voice']:<14} {len(lst):4d} notes  range {midi_name(int(min(mids)))}-{midi_name(int(max(mids)))}")
        if min(mids) < rng_v[0] or max(mids) > rng_v[1]:
            song.warnings.append(f"{pname}: notes outside {part['voice']} comfortable range {voice['range']}")
        for n in lst:
            sec = next(s for s in reversed(secs) if s["start"] <= n.step)
            sec_tonic = (parse_pc(sec.get("key", m["key"])) + song.transpose) % 12
            scale = {(sec_tonic + i) % 12 for i in st["scales"][sec.get("mode", m["mode"])]}
            ch = chord_at(section_chords(song, sec), n.step)
            ok = int(n.midi) % 12 in scale or (ch and int(n.midi) % 12 in ch.pcs)
            if not ok:
                out_of_key += 1
                song.warnings.append(f"{pname}: {midi_name(int(n.midi))} at bar {n.step // song.steps_per_bar + 1} "
                                     f"({sec['name']}) is outside {sec.get('mode', m['mode'])} and chord")
    # melodic variety of the lead across the loop
    lead = m.get("analysis_part", "lead")
    if lead in notes:
        bars: dict[int, list] = {}
        for n in notes[lead]:
            if n.region == "loop":
                bars.setdefault(n.step // song.steps_per_bar, []).append((n.step % song.steps_per_bar, int(n.midi)))
        uniq = len({tuple(v) for v in bars.values()})
        ivs = np.diff([n.midi for n in notes[lead]])
        lines.append(f"   melody: {uniq}/{len(bars)} unique bars in loop, {len(set(int(n.midi) for n in notes[lead]))} distinct pitches, "
                     f"steps {np.mean(np.abs(ivs) <= 2) * 100:.0f}% / leaps>4 {np.mean(np.abs(ivs) > 4) * 100:.0f}%")
        if len(bars) and uniq / len(bars) < 0.5:
            song.warnings.append("melody is very repetitive (<50% unique bars)")
    lines.append(f"   drums: {len(hits)} hits; out-of-key notes: {out_of_key}")
    names = [s["name"] for s in song.sections]
    lines.append("   part RMS dBFS per section (after loudness gain; '.' = silent):")
    lines.append("     " + " " * 9 + "".join(f"{n:>7}" for n in names))
    for pname, lv in stats["part_levels"].items():
        cells = "".join(f"{lv[n] + stats['gain_db']:7.1f}" if lv[n] > -150 else f"{'.':>7}" for n in names)
        lines.append(f"     {pname:<9}{cells}")
    lines.append(f"   loudness {stats['lufs']:.2f} LUFS, true peak {stats['true_peak_dbtp']:.2f} dBTP, "
                 f"sample peak {stats['sample_peak_dbfs']:.2f} dBFS, limiter max reduction {-stats['limiter_min_gain_db']:.2f} dB")
    for w in song.warnings:
        lines.append(f"   WARNING: {w}")
    print("\n".join(lines))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("model", type=Path)
    ap.add_argument("--seed", type=int, help="override the model's seed")
    ap.add_argument("--section", help="render only this section, looped (for auditioning)")
    ap.add_argument("--out", type=Path, help="output directory for everything (default: .wav/.loop.json to output/ and "
                    ".ogg to content/audio/music/; tmp/ with --section)")
    ap.add_argument("--no-ogg", action="store_true")
    ap.add_argument("--force", action="store_true",
                    help="write to the output directory even if the loop validation fails")
    a = ap.parse_args()
    try:
        song = load_song(a.model.resolve(), a.section)
        audio, I, L, notes, hits, stats = render(song, a.seed)
    except (ValueError, KeyError) as e:
        sys.exit(f"error: {e}")
    # every render is checked: the loop seam must be as smooth as the song's own bar lines
    val = loopcheck.validate(audio, SR, I, L, song.loop_steps // song.steps_per_bar, stem=stats["tonal_stem"])
    stats["loop_validation"] = val
    tag = f".{a.section}" if a.section else ""
    ship = not a.out and not a.section
    a.out = a.out or ROOT / ("tmp" if a.section else "output")
    if not val["passed"] and not a.force:
        a.out = ROOT / "tmp" / "failed"
        ship = False
    wav, meta = write_outputs(song, audio, I, L, stats, a.out, not a.no_ogg, tag, SHIP_DIR if ship else None)
    report(song, notes, hits, I, L, stats)
    print(turnaround(song))
    print("\n".join(val["lines"]))
    print(f"   wrote {wav.relative_to(ROOT) if wav.is_relative_to(ROOT) else wav} "
          f"(+ .loop.json; .ogg in {SHIP_DIR.relative_to(ROOT.parents[2]) if ship else a.out})  loop {meta['loop_start_sample']}..{meta['loop_end_sample']}")
    if not val["passed"]:
        print("   LOOP CHECK FAILED: " + ("written anyway (--force)" if a.force else
              "NOT written to output/ (see tmp/failed/); fix the model or use --force"))
        sys.exit(2)


def turnaround(song: Song) -> str:
    """Describe the harmonic hand-off from the last chord of the loop to the first."""
    loop_secs = [s for s in song.sections if s["region"] == "loop"]
    last = section_chords(song, loop_secs[-1])
    first = section_chords(song, loop_secs[0])
    if not last or not first or last[-1][2] is None or first[0][2] is None:
        return "   turnaround: (no chords)"
    a, b = last[-1][2], first[0][2]
    iv = (b.root - a.root) % 12
    kind = {0: "same chord (static, seamless)", 5: "down a 5th (V -> i style, strong)",
            11: "half step down (bII -> i, phrygian)", 2: "whole step up (bVII -> i)",
            4: "VI -> i style", 7: "iv -> i style (plagal)", 1: "half step up (leading-tone)"}
    return f"   turnaround: {a.symbol} -> {b.symbol} ({kind.get(iv, f'{iv} semitones')})"


if __name__ == "__main__":
    main()
