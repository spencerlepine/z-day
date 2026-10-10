# Iteration log

Measured with `uv run python generate.py ...` (part levels, key check, melody stats) and
`uv run python tools/check_loop.py output/<song>.wav` (seam, loudness, spectrum).
The reference figures come from track 1 of the excerpt (18.5–117 s).

## day-20 ("Day 20", opening area)

| Round | Changed (file) | Measured problem → result |
|-------|----------------|---------------------------|
| 0 | first draft | Seam was sample-continuous (jump at 49th percentile, no HF click). **Problems:** pad at -23.6 dB was nearly as loud as the lead (-21.8); arp (-39.6) and drums (-38.9) were close to inaudible; the bridge melody (-29.5) was buried under the choir (-26.2). The intro→loop hand-off had a 10 ms dip (-43.5 dB, 100th percentile of bar lines) caused by fade-cutting the intro tails. The mix was darker than the reference (2–6 kHz: 1.1% vs 2.4%; rolloff 797 vs 883 Hz). |
| 1 | **model:** pad -3 dB, arp +1 dB with soft accents removed, drums +4, counter +3, bridge pulse lead +6, choir -2. **style guide:** master lowpass 9.5 → 12 kHz, ocarina lowpass 5.2 → 6 kHz. **renderer** (engine limitation): intro now crossfades into the loop's own last half-beat instead of fading out. | Lead now sits 5 dB over the pad. Bridge gap shrank from 3.5 to ~1.5 dB. Centroid 508 vs 507 Hz, rolloff 872 vs 883. Intro hand-off is now identical to the loop seam (50th percentile). |
| 2 | **style guide:** kicks shorter and less boomy (decay 0.32→0.22 s, sweep 140→110 Hz), `tri_bass` sub 0.55→0.40, master stereo width 1.3. **model:** counter and arp panned ±0.5. | Low band went from 24.3% to 22.2% (CQT showed kick smears in C1–C3). Side/mid went from -13.5 to -10.2 dB (reference -8.3). |
| 3 | **model:** new song-local voice `pulse_stab` (forked from `dark_pulse_pad`) playing off-beat chord stabs in B; pad +1, bass -1. | Low band 18.3% (reference 18.3%). The 120–500 Hz band rose toward the reference. B section has a rhythmic drive. |
| 3b | **renderer bug:** drum lines were iterated from a Python `set`, so their order depended on the per-process hash seed. | Two renders were *not* identical. Fixed with `sorted()`; WAV and OGG are now bit-identical across runs and hash seeds. |

### Final measurements (round 3)
- 120.0 s total: 2-bar intro (5.714 s) + 40-bar loop (114.286 s), 84 BPM.
- Loop samples 252000 → 5292000 (length 5040000).
- -16.0 LUFS integrated (ffmpeg ebur128, WAV and OGG). True peak -2.0 dBTP (OGG -1.8). 0 clipped samples. Limiter never engaged.
- Seam: sample jump at the 44th percentile of the loop's own sample-to-sample changes. 2nd difference at the 51st. HF (>6 kHz) energy at the seam -55.6 dB vs loop median -57.1 / p99 -31.8, so no click. The RMS change across the seam sits at the 54th–79th percentile of every other bar line in the loop. Seams 1 and 2 are bit-identical. The decoded OGG passes the same check and is sample-exact (5292000 samples).
- Section energy (RMS per 4 bars): -18.8 … -17.6 dB, with the bridge at -20.2 / -19.5 (intentional dip).
- Spectrum: centroid 552 Hz (reference 507), rolloff 883 Hz (reference 883).
- Melody: 26 of 32 loop bars unique, 14 pitches, 50% stepwise motion, 16% leaps larger than a 4th. 0 out-of-key notes.

---

## Phase 2: dark-family demos

Each demo was checked with `generate.py` (key, ranges, part levels) and `tools/check_loop.py`
against its family's reference excerpts: `tmp/ref_s.wav` (Stranger Things),
`tmp/ref_g.wav` (grunge) and `tmp/ref_m.wav` (metal). There is no reference for families B or C,
so those were judged against the synth set and by inspection.

### Engine changes this phase (each made only because a model could not express it)
- Layer `semitones`: power chords from a single note (distortion applies to the whole chord).
- `piano` wave (additive, stretched partials, faster high-partial decay) and the `piano_pedal` voice.
- Voice `pre_highpass` / `post_lowpass` / `post_highpass`: a guitar cabinet after drive.
- Drum types `metal` (clank) and `drip`, and snare `gate` (80s gated reverb).
- Part `sweep` (a slow filter sweep that is periodic in the loop), section `ramp` (a dB fade
  across a section), and part `transpose`.
- Voice `phase_lock` (see mineshaft round 2).
- `check_loop.py` also compares the seam transient with every other bar line.
- `tools/seam_parts.py` solos each part to find which one causes a seam jump.

| Demo | Round | Change | Measured problem → result |
|---|---|---|---|
| woods | 1 | first render | 6 arp notes (F#4) clashed with the phrygian F/E chord → **model:** `ostinato_dread` variant (F#→F). The pad (-21 dB) was louder than the ostinato (-38) → arp +5 dB, pad -3 dB. |
| woods | 2 | **model:** drone in every section | Sub band 28% vs reference 43% → 49%. The loop end was 4 dB hotter than the start (400 ms seam energy below every other bar line). |
| woods | 3 | `seam_parts.py` showed the pad -7 dB and the drone -6 dB at the seam: slow attacks re-triggering. **Style guide:** `analog_pad` attack 1.6→0.6 s with release 2.4 s; `sub_drone` attack 1.2→0.35 s. **Model:** tie repeated chords (`hold2`), 4-bar drone notes. | 400 ms seam change -3.4 dB → -0.9 dB, inside the bar-line range. |
| graveyard | 1 | first render | Passed the seam check (48th percentile). |
| graveyard | 2 | **style guide:** new `piano_pedal` voice (2.2 s release) for left hands. | The CQT showed broken-chord notes damped after each 8th, like a piano with no pedal. |
| mineshaft | 1 | first render | 10 ms seam dip -7 dB (0th percentile). The drone (60% sub) buried the bells and ostinato (-39 dB). |
| mineshaft | 2 | **engine:** `phase_lock` for pads and drones. **Model:** drone -4 dB, bells +7, ostinato +6, drums +5. | No single part dipped, so the cause was phase cancellation between the re-attacked drone and its own release. With a shared-clock phase (snapped to whole cycles per loop) the seam's 400 ms change is +0.3 dB. Sub band 39% (reference 43%). |
| downtown | 1 | first render | Verse vs heavy was 12 dB apart (LRA 12.9 LU): too sudden for background. The fuzz buried the lead. Sub band 26% vs grunge reference 49%. |
| downtown | 2 | **model:** clean +6, bass +5, drums +6, fuzz -5, leads up | LRA 6.5 LU (quiet→loud about 5 dB). Sub band 45%. Lead above the wall. |
| boss | 1 | first render | Guitars dull: centroid 363 Hz vs metal reference 827, flatness 0.003 vs 0.02–0.06. |
| boss | 2 | **style guide:** guitar voices more drive (chug 9→14), pre-filter 750→1400 Hz, cabinet 3.2→5.2 kHz, tighter palm-mute | Centroid 438 Hz, 2–6 kHz band 1.5→2.5%. |
| boss | 3 | **model:** guitars +3, twin-lead section trimmed (-4 to -6 dB), bass/kit restored | The twin section was 4.5 dB hotter than the rest; now 1.5 dB. LRA 4.1 LU (references 2–5 dB). |

### Final measurements

| Demo | Length | Loop | LUFS (ffmpeg, WAV/OGG) | True peak | Seam (400 ms Δ vs bar lines) | Out-of-key notes |
|---|---|---|---|---|---|---|
| woods-hollow-pines | 80.0 s | whole file | -16.0 / -16.0 | -2.8 dBTP | +2.8 dB (range -0.9..+3.8) | 0 |
| graveyard-ashen-chapel | 80.0 s | whole file | -16.0 / -16.0 | -2.2 dBTP | +2.0 dB (48th pct) | 0 |
| mineshaft-lantern-depth | 75.8 s | whole file | -16.0 / -16.0 | -2.1 dBTP | +0.3 dB (range -2.4..+0.6) | 0 |
| downtown-gray-overpass | 83.5 s | whole file | -16.0 / -16.0 | -1.9 dBTP | +1.6 dB (58th pct) | 0 |
| boss-brainstem | 66.0 s | 6.0 s intro + 60.0 s loop | -16.0 / -16.0 | -1.7 dBTP | +1.5 dB (64th pct) | 0 |

All five have 0 clipped samples. Seam 1 is bit-identical to seam 2 in every demo. The seam
transient ranks like any other downbeat (boss 24/39, mine 19/23), and every render is
bit-identical on re-render.

---

## Phase 3: owner feedback round 1

Feedback: the home area should be ambient, depressing and mysterious (outdoor forest); day-20
should be sadder and more somber, never upbeat, and lower in register. The loudness is
approved. Requested: restrained metal for the military base and industrial areas, and more
mine layers.

### Engine fix
- **Section `gain` / `ramp` now apply after drive and bit-crush** (a fader, not velocity).
  Found on the military track: a -5 dB gain on the distorted ringing guitar moved its level
  only 0.5 dB because `tanh` re-compressed it. The boss twin-lead trim (phase 2) was also
  mostly ineffective before; boss LRA went 4.1 → 3.2 LU after the fix. All tracks were
  re-rendered and re-checked.
- `check_loop.py`: the HF seam energy is now also compared with every other bar line, so a
  drum hit on bar 1 no longer looks like a click.

| Track | Round | Change | Measured problem → result |
|---|---|---|---|
| day-20 v2 | 1 | full rewrite: 84 → 70 BPM, no march, minor v instead of major V, everything below A4, drone + pads + low piano, phrygian "hollow" section | Centroid 552 → 191 Hz (Stranger Things refs ~240). Piano melody -33 dB under a -22 dB pad. |
| day-20 v2 | 2 | **model:** piano +6, pad -3, arp +4 | Piano melody on top (-24 dB); centroid 209 Hz; LRA 2.9 LU; seam normal. |
| military | 1 | first render | 0 out-of-key notes after making the alarm section's last chord A (C# leading tone). The alarm section ran 5 dB hot. |
| military | 2 | section gain (ineffective → engine fix above), then drums/guitars trimmed in "fence" | Sections within ~2.5 dB, LRA 4.1 LU. The limiter catches ≤2.1 dB on downbeat stacks (about 0.06 s total). |
| industrial | 1 | first render | The Eb tritone in the lead was flagged out of mode; the quiet intro was 7 dB under the furnace (LRA 9.0). |
| industrial | 2 | furnace `mode: locrian`; intro gains up, furnace lead/ring down | 0 warnings, LRA 3.9 LU. Seam HF -28.2 dB vs same-groove downbeats -25.2 to -26.8 (a drum hit, not a click). |
| mine 2 / 3 | 1 | forked from layer 1: Bb/70 BPM and A/62 BPM, half-speed / no ostinato, the layer motif transposed / inverted | Both pass. The layer-2 "repetitive melody" warning is the intended 3-note fragments. Layer 3: theremin and bells +3/+4 dB to be audible. |

### Final table (all tracks after the engine fix)

| Track | Length | LUFS WAV/OGG | True peak | LRA | Limiter | Seam 400 ms (pctl of bar lines) |
|---|---|---|---|---|---|---|
| day-20 | 109.7 s | -16.0/-16.0 | -2.8 | 2.9 | 0 | 10 |
| woods-hollow-pines | 80.0 s | -16.0/-16.0 | -2.9 | 3.4 | 0 | 94 |
| graveyard-ashen-chapel | 80.0 s | -16.0/-16.0 | -2.4 | 3.6 | 0 | 45 |
| mineshaft-lantern-depth | 75.8 s | -16.0/-16.0 | -2.1 | 2.3 | 0 | 91 |
| mineshaft-2-black-vein | 82.3 s | -16.0/-16.0 | -2.9 | 2.0 | 0 | 83 |
| mineshaft-3-the-bottom | 77.4 s | -16.0/-16.0 | -3.0 | 2.4 | 0 | 63 |
| downtown-gray-overpass | 83.5 s | -16.0/-16.0 | -1.9 | 7.0 | 0 | 58 |
| military-perimeter | 71.1 s | -16.0/-16.0 | -1.2 | 4.1 | 2.1 dB | 84 |
| industrial-rust-line | 73.8 s | -16.0/-16.0 | -1.2 | 3.9 | 2.6 dB | 32 |
| boss-brainstem | 66.0 s | -16.0/-16.0 | -1.3 | 3.2 | 0.1 dB | 64 |

All tracks: 0 out-of-key notes, 0 clipped samples, and bit-identical on re-render.

---

## Phase 4: owner feedback round 2

Feedback: day-20 v2 approved ("much better"). Requested: a second, tenser military track and
a dedicated sewers track.

### Engine/contract fix
- The limiter now aims 0.5 dB under the true-peak ceiling (was 0.3). Vorbis encoding added up
  to +0.2 dB, so the sewers OGG measured -0.9 dBTP, over the -1.0 contract, and the military
  and industrial OGGs sat right at -1.0. All twelve tracks were re-rendered. Every OGG is now
  ≤ -1.2 dBTP and loudness is unchanged at -16.0 LUFS.

| Track | Round | Change | Measured problem → result |
|---|---|---|---|
| military-2-lockdown | 1 | forked from Perimeter (same key, D): 116 BPM, locrian siren (D↔Ab tritone), 16th synth pulse, steady palm-muted 8ths, half-time "breach" with a chromatic descent | 3 sections flagged Ab as out of phrygian → `mode: locrian` on siren sections. 0 out-of-key notes, LRA 3.4. |
| military-2-lockdown | 2 | **model:** the last section uses a varied siren (`siren_end`) | First and last sections were identical. The remaining "repetitive" warning is the 2-note siren itself (intended). |
| sewers-runoff | 1 | G phrygian, 84 BPM, swing 0.14 "wading", long tunnel echo, pipe-knock grooves, locrian "rats" chug section | Sweep periods (8/16 bars) did not divide the 28-bar loop (the sweep would jump at the seam). OGG -0.9 dBTP. 62% of energy below 120 Hz. |
| sewers-runoff | 2 | sweeps 4 and 14 bars; drone -3, sludge -2, rats bass/drums trimmed; limiter margin (above) | Sub 48%, OGG -1.2 dBTP, limiter 2.6 dB on chug stacks. |
| sewers-runoff | 3 | pad kept (at -3 dB) under the rats section | The rats section was 2.5 dB quieter than the rest (an empty hole); now 1 dB. LRA 5.6 → 4.1. |

### Current table (all 12 tracks)

| Track | Length | LUFS | TP WAV / OGG | LRA | Limiter |
|---|---|---|---|---|---|
| day-20 | 109.7 s | -16.0 | -2.8 / -2.9 | 2.9 | 0 |
| woods-hollow-pines | 80.0 s | -16.0 | -2.9 / -2.9 | 3.4 | 0 |
| graveyard-ashen-chapel | 80.0 s | -16.0 | -2.4 / -2.3 | 3.6 | 0 |
| mineshaft-lantern-depth | 75.8 s | -16.0 | -2.1 / -2.2 | 2.3 | 0 |
| mineshaft-2-black-vein | 82.3 s | -16.0 | -2.9 / -2.9 | 2.0 | 0 |
| mineshaft-3-the-bottom | 77.4 s | -16.0 | -3.1 / -2.9 | 2.4 | 0 |
| sewers-runoff | 80.0 s | -16.0 | -1.4 / -1.3 | 4.1 | 2.1 dB |
| downtown-gray-overpass | 83.5 s | -16.0 | -1.9 / -1.8 | 7.0 | 0 |
| military-perimeter | 71.1 s | -16.0 | -1.4 / -1.3 | 4.1 | 2.3 dB |
| military-2-lockdown | 66.2 s | -16.0 | -1.5 / -1.5 | 3.4 | 0.6 dB |
| industrial-rust-line | 73.8 s | -16.0 | -1.4 / -1.2 | 3.9 | 2.8 dB |
| boss-brainstem | 66.0 s | -16.0 | -1.5 / -1.5 | 3.2 | 0.3 dB |

All tracks: 0 out-of-key notes, 0 clipped samples, bit-identical re-renders, and loop seams
within the range of the loop's own bar lines (RMS and HF energy).

---

## Phase 5: rock boss #2, ten area tracks, enforced loop validation

Requests: another boss ("more rock/metal, humbucker guitar low E strings, more bass"); swamp,
river, suburbs, abandoned city, railroad, hospital, radio tower, lab, safe room and the final
ZombieDoctor boss. Mid-way: "make one validation and enforce that the songs are loopable."

### Loop validation (new: `loopcheck.py`, enforced in `generate.py`)
- Every render is validated. A failing song goes to `tmp/failed/`, not `output/`, and the
  command exits with code 2 (`--force` overrides). Checks: click, stem_click, hf_click,
  rms_50ms/400ms, bar_level, phrase, tone, repeat, plus intro hand-off checks. Each one
  compares the seam with the song's own bar lines (see README "Loop validation").
- Negative tests: an arrangement ending loud into a quiet start → FAIL (rms_400ms -6 dB,
  bar_level, phrase), exit code 2, nothing written to output/. Injected faults across all 23
  tracks: 0 false alarms, 0.15 step caught 22/23, 0.05 step 18/23.
- Validator fixes found while calibrating it (all made *before* using it as a gate):
  - `tone` compared bands in dB, so a band holding 0.0–0.1% of energy dominated (woods failed
    on an inaudible 7 dB swing) → share-weighted distance.
  - `click` used the 1st difference, which measures slope, so a loud smooth low pad failed
    (safe room: smooth waveform, steeper slopes elsewhere) → 2nd difference, AND it must also
    be bright (>6 kHz within 6 dB of the brightest bar line).
  - Drum hits on bar lines masked clicks on drum-heavy tracks → added `stem_click` on the
    drum-free pitched parts (rendered alongside the mix at no extra cost).
- Engine fix found by the same investigation: mono voices' last loop note was not cut by the
  loop's first note across the wrap (it could overlap at the seam). Now capped as if the song
  had kept playing.
- Real musical failures it caught: graveyard (a hard high piano attack exactly on the loop
  downbeat right after the quiet ending) and safe room (same) → each melody now enters an
  8th note after the downbeat.

### Engine / guide additions
- Voice `post_eq` (peaking EQ after drive). New voices `guitar_humbucker`,
  `guitar_humbucker_ring` (mid hump, fat lows, presence at 1.9 kHz) and `bass_fat` (growl +
  its own sub octave).

### New tracks: problems found → fixes
| Track | Problem | Fix |
|---|---|---|
| boss-2-scrap-titan | Bass louder than the guitars, 60% sub, drums -34 dB, humbucker too dark (0.8% in 2–6 kHz) | guitars +3, bass -2, drums +4; humbucker presence EQ → sub 47% (metal refs 45.5%) |
| river | 8-bar sweep vs 36-bar loop; arpeggio buried (-31 dB) | 12-bar sweep; arp +5, haze -2 |
| suburbs | 7 Db notes flagged out of key; 16-bar sweep vs 28 bars | porch section `mode: phrygian` (intentional Db); 14-bar sweep |
| abandoned city | B3 under an F chord (wrong note); synth pulse at -44 dB | → Db4; pulse +8 |
| hospital | Lullaby repeated exactly (8/22 unique bars); duplicate YAML key `waltz_cut` (one phrase silently lost) | `waltz_b` variation; renamed `lh_cut` |
| final boss | Eb in D hungarian minor; organ toccata and synth buried | → F; organ +4/+9, synth +6, intro organ +4 |
| safe room | Failed `click` (piano attack on the loop downbeat) | melody enters an 8th late |

### Final table: all 23 tracks (`uv run python tools/qa.py --all`)
All PASS loop validation; all bit-identical on re-render; 0 out-of-key notes; LUFS -16.0.
| Track | Len | TP wav/ogg | LRA | Limiter |
|---|---|---|---|---|
| abandoned-city-concrete-hollow | 89.3 | -3.2/-3.3 | 3.7 | 0 |
| boss-2-scrap-titan | 80.0 | -2.7/-2.8 | 2.7 | 0 |
| boss-brainstem | 66.0 | -1.5/-1.5 | 3.2 | 0.3 |
| day-20 | 109.7 | -2.8/-2.9 | 2.9 | 0 |
| downtown-gray-overpass | 83.5 | -1.9/-1.8 | 7.0 | 0 |
| final-boss-zombiedoctor | 74.3 | -3.3/-3.3 | 2.7 | 0 |
| graveyard-ashen-chapel | 80.0 | -2.4/-2.3 | 3.6 | 0 |
| hospital-ward-9 | 75.8 | -3.0/-3.0 | 2.0 | 0 |
| industrial-rust-line | 73.8 | -1.4/-1.2 | 3.9 | 2.8 |
| lab-specimen | 76.8 | -2.5/-2.4 | 3.6 | 0 |
| military-2-lockdown | 66.2 | -1.5/-1.5 | 3.4 | 0.6 |
| military-perimeter | 71.1 | -1.4/-1.3 | 4.1 | 2.3 |
| mineshaft-2-black-vein | 82.3 | -2.9/-2.9 | 2.0 | 0 |
| mineshaft-3-the-bottom | 77.4 | -3.1/-2.9 | 2.4 | 0 |
| mineshaft-lantern-depth | 75.8 | -2.1/-2.2 | 2.3 | 0 |
| radio-tower-dead-air | 80.0 | -3.2/-3.2 | 4.1 | 0 |
| railroad-last-freight | 71.1 | -2.6/-2.6 | 5.2 | 0 |
| river-gray-current | 67.5 | -3.4/-3.2 | 2.6 | 0 |
| safe-room-embers | 72.7 | -3.6/-3.4 | 2.9 | 0 |
| sewers-runoff | 80.0 | -1.4/-1.3 | 4.1 | 2.1 |
| suburbs-cul-de-sac | 76.4 | -3.3/-3.2 | 2.3 | 0 |
| swamp-bog-light | 86.2 | -2.1/-2.1 | 3.0 | 0 |
| woods-hollow-pines | 80.0 | -2.9/-2.9 | 3.4 | 0 |

Remaining warnings (intentional): the Lockdown siren and mine layer 2's fragments are
flagged "repetitive", and the Scrap Titan bass doubles the riff's high D3, just above
`bass_fat`'s comfortable range.

---

## Phase 6: boss #3 "Overload" (djent), only this track rendered

Request: "one more boss song, with more distorted guitar", loosely after a djent reference
(Veil of Maya, *Pool Spray*). Measured patterns only: ~117 BPM, C2–D2 low tuning, flatness
0.025–0.04, ~11% of energy at 2–6 kHz, syncopated chugs over a steady beat, an ambient
shimmer on top. Nothing transcribed. The riffs are original 3+2 groupings, a stop-start
riff and a half-time breakdown in C locrian.

| Round | Change | Measured → result |
|---|---|---|
| 1 | new `guitar_djent` voice (drive 35, pre-HP 140 Hz, scooped mids, 2.8 kHz presence, 18 ms gate), `china`, song-local distorted bass | Passed the loop gate, but flatness 0.006 vs 0.025 and 2–6 kHz 2.6% vs 10.8%: a distorted saw alone is too clean and harmonic. The bass was the loudest part. |
| 2 | **style guide:** pick/string-noise layer in the voice, wider detune, pre-filter 3.5→5.5 kHz, mid scoop 450 Hz, presence 3 kHz +5; boss preset tempo 110–190. **Model:** guitars +4, bass -4 | Flatness 0.028, centroid 872 Hz (reference 847). Overcorrected: sub 24% (reference 49%), LRA 10 (the eye section too quiet). |
| 3 | bass +5, drums +5, eye section lifted, plus sparse heavy hits under the eye section | Flatness 0.0247 (reference 0.0247), rolloff 1615 vs 1680 Hz, sub 34%, LRA 4.5. Loop validation PASS on all checks (including the intro hand-off). Deterministic. |

Other tracks were not re-rendered. The style-guide additions are new voices and a drum, and
the only preset change is the boss tempo range, so their audio is unchanged.
