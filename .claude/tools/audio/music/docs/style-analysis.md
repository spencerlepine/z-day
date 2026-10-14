# Style analysis: reference excerpt (first 4 minutes)

Source: `Pokemon Black White Relaxing Music For 1 Hour.mp3`, cut with
`ffmpeg -t 240` to `tmp/ref_240.wav`. Measured with `tools/analyze.py`, librosa
beat/chroma/pyin, CQT spectrograms and `ffmpeg ebur128`. **Style only. No melodies
or phrases were transcribed or reused.**

## What the excerpt contains

| Span (s)      | Content | Key (chroma, K-S) | Tempo (est.) | Loop length |
|---------------|---------|-------------------|--------------|-------------|
| 0.6 – 17.5    | short jingle, plays once | ~G major | ~92 | not looped |
| 18.5 – 117    | track 1 | D major (r = 0.99) | ~86 BPM felt (librosa: 172 double-time) | ~41.5 s, played ~2.3x, then fade |
| 118.6 – 217   | track 2 | Db major (r = 0.86) | ~96 BPM | ~45.5 s, played ~2x |
| 218.6 – 240   | track 3 (start) | G major | ~108 BPM | (not measured) |

There are 1–1.8 s silence gaps between tracks. Loop lengths came from lag self-similarity
of chroma and MFCC (peaks at 41.5 s and 45.5 s, similarity of 0.95 and 0.995).

## Measurements

- **Loudness:** -12.5 LUFS integrated, sample peak 0 dBFS. The compilation is mastered
  hot. We use **-16 LUFS / -1 dBTP**, which leaves headroom for game SFX on top.
- **Spectral balance** (power-weighted, track 1): centroid ~507 Hz, 85% rolloff ~880 Hz.
  Band energy: 18% below 120 Hz, **48% in 120–500 Hz**, 31% in 500–2 kHz, 2.4% in 2–6 kHz,
  0.2% above 6 kHz. The top end is rolled off, which fits a DS (32 kHz mixer output,
  interpolated small samples). The spectrum is a dense comb of clear harmonics: pitched,
  periodic tones with little noise.
- **Stereo:** side is ~8 dB below mid, so moderately wide with instruments panned apart.
- **Dynamics:** RMS p10/p50/p90 = -23.6 / -16.3 / -12.5 dB. Each track has a steady
  energy level with few big swells.

## Instrumentation and arrangement (from CQT spectrograms)

- **Lead:** a sustained, woodwind- or pulse-like sampled tone with **delayed vibrato** and
  occasional **portamento slides**, sitting around C5–A5.
- **Accompaniment:** plucked or mallet **arpeggios** and soft **pad chords** in C3–C5, which
  supply most of the energy in the 120–500 Hz band.
- **Bass:** round tone with a clear attack in C1–C2. Track 2 has walking or descending
  lines in steady eighths.
- **Drums:** light, short sampled kit (kick, snare, hat) that keeps time without dominating.
- **Density:** about 4–6 simultaneous voices. The melody is always clearly on top.
- **Form:** 4-bar and 8-bar phrases. Each loop is roughly 16–24 bars (~40–45 s) and is
  built to repeat. There is a gentle A/B contrast inside the loop and no hard ending:
  the last bar turns around into the first.

## Where it sits on the chiptune ↔ sampled spectrum

The reference is **not** NES/Game Boy chiptune. It is DS-era *sequenced* music: an
SSEQ-style sequencer triggers small looped instrument samples (flute, strings, harp,
mallets, light drums) through a small reverb. The "bit" quality comes from short
low-rate samples, simple envelopes, quantized timing and a soft top end, not from
square waves. Pulse and square timbres appear only as one color among many.

## Decisions: borrowed vs. changed

**Borrowed** (encoded in `style-guide.yaml`):
- A "toy orchestra" palette built from clean band-limited wavetables and simple 2-op FM:
  `ocarina`, `harp`, `music_box`, `string_pad`, `tri_bass`, light drums. Pulse waves
  (`lead_pulse`, `pulse_stab`) are kept as a color, with optional bit-crush.
- Delayed vibrato and portamento on leads; short envelopes; quantized sequencing with
  only a few milliseconds of humanization.
- A rolled-off master (12 kHz lowpass) and a soft room reverb (~2–2.6 s), which gives a
  mid-heavy spectrum. The final mix matches the reference's centroid and rolloff (see
  `docs/iteration-log.md`).
- 4/8-bar phrasing, 8-bar sections, and loops of about 40 bars that turn around
  seamlessly. Melody stays on top, with 4–7 voices.
- Moderate stereo width (panned parts plus master width 1.3).

**Changed** for the game:
- **Modes and harmony:** minor modes (aeolian / phrygian / harmonic minor / hungarian
  minor) instead of bright major. Phrygian bII chords (e.g. Eb in D minor) for dread.
  Hopeful moments come only from brief relative-major lifts or a Picardy major chord.
- **Colors:** gothic organ, formant "aah" choir, tuned timpani on the chord root,
  military snare with rolls and flams, and an overdriven-square "rock guitar" lead plus
  pick bass for the rock-influenced areas.
- **Tempo and register:** slower exploration tempos (76–96 BPM for the opening area), more
  low-register writing, and darker filtering on pads.
- **Loudness:** -16 LUFS instead of the reference's -12.5, so music sits under gameplay.

---

# Phase 2: the dark direction (reference set in `tmp-songs/`)

The owner's verdict on phase 1: the DS-era *sound* (small, lo-fi, pixel-like) is right, but the
Pokémon *mood* (bright, upbeat, major) is wrong. Phase 2 keeps the engine and changes the music.
The authoritative brief is `MUSIC-THEME.md`. Its reference table (tempo, key and band split per
track) is not repeated here.

## Extra measurements (`tmp/fammeasure.py`)

Excerpts: 120 s of each Stranger Things cue, and 60–90 s from the body of each rock/metal track.
Duplicate `(1)` files were skipped.

| Group | Onsets/s | Dynamics p90–p10 | Dominant low pitch | Centroid | Flatness (noise) | Side/mid |
|---|---|---|---|---|---|---|
| Stranger Things (4) | 0.8–6.6 | **14–34 dB** | G1–B2 | **195–304 Hz** | ~0.0000 (pure tones) | -10 to -12 dB |
| Metal / metalcore (8) | 1.4–5.0 | **2–14 dB** | **C1–A2** (A#1 in Currents and Showing Teeth) | 564–1199 Hz | **0.02–0.06** (distortion) | -4 to -8 dB |
| Grunge / post-grunge (7) | 2.1–3.7 | 6–16 dB | F1–A#2 | 412–948 Hz | 0.004–0.025 | -7 to -15 dB |

Findings this adds to the brief:
- The synth cues are darker than anything in the DS reference (centroid ~240 Hz vs ~500 Hz) and
  almost noise-free. A rolled-off master suits them exactly.
- In a metal mix, "heaviness" is two things: sub energy (bass and kick) **and** broadband
  distortion noise in the 2–6 kHz band (10.6% of energy vs 2.4% in the DS reference). The second
  conflicts with the lo-fi glue rule, so the guitar voices get a brighter cabinet (5.2 kHz)
  while the shared master stays at 12 kHz. Boss tracks therefore sit darker than real metal
  records (centroid ~400 Hz vs ~830 Hz). This is deliberate, and it is the first knob to turn
  if bosses feel too soft (see open questions in the README).
- The synth cues are mostly ostinato: CQT of *Agents* shows one ~1-bar figure in C2–C4
  repeated unchanged for minutes, with a slowly moving pad above it.
- The djent reference (*Pool Spray*) shows chug clusters separated by full silences, and the
  silences are part of the riff.

## The five-family plan

Defined in `style-guide.yaml → families` and mapped to areas in `presets`:

| Family | Areas | Demo |
|---|---|---|
| A Dread Synth (backbone) | opening_forest, woods, river, suburbs, radio_tower, lab | `woods-hollow-pines.yaml` |
| B Gothic Piano & Organ | graveyard_church, hospital, safe_room | `graveyard-ashen-chapel.yaml` |
| C Cave & Mine Drone | mineshaft, sewers, swamp | `mineshaft-lantern-depth.yaml` |
| D Grunge / Shoegaze Haze | downtown, abandoned_city, railroad | `downtown-gray-overpass.yaml` |
| E Metal / Heavy Rock | boss, final_boss, (restrained) military_base, industrial | `boss-brainstem.yaml` |

Glue: one master chain (30 Hz high-pass, 12 kHz low-pass), one reverb family, -16 LUFS, dark
minor modes, shared keys (E, D, C, G, A, Bb minor), and the dread-synth pulse appearing as a
quiet color inside other families (downtown verse 2, the boss intro).

## Deliberately NOT borrowed

- **Vocals and vocal melodies.** These carry the hook in most rock references. No line was
  transcribed. Rock leads are new, sparse, sustained phrases that use glide in place of bends.
- **Any riff, motif or chord loop from a reference.** Only rhythm *shapes* are reused: the
  gallop (8th + two 16ths), the stop-start chug, the half-time breakdown, the 1-bar synth
  ostinato and loud-quiet-loud. Every note sequence is new.
- **Modern metal brightness and loudness** (-8 to -10 LUFS, a dense 2–6 kHz band). We stay at
  -16 LUFS with a lo-fi top so music sits under gameplay and fits the pixel art.
- **Huge synth-score dynamics** (up to 34 dB). Exploration loops keep a loudness range of
  3–7 LU so nothing jumps out after 10 minutes on repeat.
- **Screams, blast-beat speeds above ~190 BPM, and choir leads** (a choir *pad* is allowed only
  in family B).
