# ai-music: loopable retro game music from editable song models

A small, deterministic, procedural music generator for the game (1990s post-apocalyptic
survival horror, 16-bit pixel art). It works like the art pipeline:

```
style-guide.yaml        shared sonic identity (the "color palette")
song-schemas/*.yaml     one human-editable model per song (the "models/")
generate.py             the parent renderer: model -> output/<name>.wav/.loop.json + content/audio/music/<name>.ogg
output/                 rendered music
```

To make a new song, **fork a model**, edit it, and render. The usual loop: someone gives a
plain-English idea ("a tense theme for the sewers"), an AI writes or edits the model,
renders it, and the human listens and asks for tweaks.

This tool makes **music only** (area themes, background loops, boss themes), never SFX or
ambience, and **never vocals**.

**Identity:** a lo-fi, 16-bit-era handheld soundtrack that sounds like a dark 1980s synth
score and a drop-tuned rock band squeezed through the same small sound chip. It is mostly
quiet, lonely and uneasy while exploring, and heavy only when the player is fighting for
their life. Emotional priority: danger > loneliness > mystery > grit/resolve. It is never
happy, bouncy or major-key. The *sound engine* (small synthesized "samples", rolled-off top,
soft reverb) comes from the DS-era reference. The *music* comes from five families:

| Family | Feel | Areas | Demo model |
|---|---|---|---|
| A Dread Synth (80s, the backbone) | being watched in an empty place | opening_forest, woods, river, suburbs, radio_tower, lab | `day-20` (home), `woods-hollow-pines`, `river-gray-current`, `suburbs-cul-de-sac`, `radio-tower-dead-air`, `lab-specimen` |
| B Gothic Piano & Organ | grief, Halloween, rain on a window | graveyard_church, hospital, safe_room | `graveyard-ashen-chapel`, `hospital-ward-9`, `safe-room-embers` |
| C Cave & Mine Drone | claustrophobic, dripping, lost | mineshaft, sewers, swamp | `mineshaft-lantern-depth` (layer 1), `mineshaft-2-black-vein`, `mineshaft-3-the-bottom`, `sewers-runoff`, `swamp-bog-light` |
| D Grunge / Shoegaze Haze | gray rain, numb determination | downtown, abandoned_city, railroad | `downtown-gray-overpass`, `abandoned-city-concrete-hollow`, `railroad-last-freight` |
| E Metal / Heavy Rock | fight-or-die (bosses); restrained in the field | boss, final_boss, military_base, industrial | bosses: `boss-brainstem`, `boss-2-scrap-titan`, `boss-3-overload` (djent), `final-boss-zombiedoctor`; restrained: `military-perimeter`, `military-2-lockdown`, `industrial-rust-line` |

(All models live in `song-schemas/<name>.yaml` and render to `output/<name>.*`.)

`style-guide.yaml → families` holds each family's tempo, modes, voices, drums, rules and
"avoid" list, and `presets` maps every area to a family. `MUSIC-THEME.md` is the full
creative brief, and `docs/style-analysis.md` has the measurements behind it. `day-20.yaml`
was rewritten in phase 3 as an ambient, somber home-area theme (the phase-1 Pokémon-mood
version is archived in the git-ignored `tmp/archive/`).

Standing direction from the owner: the game is never happy or upbeat. Exploration music
can be flat or depressing, and it sits in **low registers** (no bright high melodies).
The loudness (-16 LUFS) is approved.

## Setup

```bash
uv sync                 # creates .venv with numpy, scipy, pyyaml (+ librosa/matplotlib for tools/)
```

Requires `ffmpeg` on PATH (OGG encoding and loudness verification). No soundfonts, cloud
APIs or ML models are used: every sound is synthesized in numpy.

## Render

```bash
uv run python generate.py song-schemas/day-20.yaml            # -> output/day-20.{wav,ogg,loop.json}
uv run python generate.py song-schemas/day-20.yaml --section B  # audition one section, looped -> tmp/day-20.B.*
uv run python generate.py song-schemas/day-20.yaml --seed 7     # try a different seed (humanize/noise/phases)
uv run python tools/check_loop.py output/day-20.wav            # QA: seam, LUFS, spectrum vs reference -> tmp/*.png
uv run python tools/qa.py --all                                # re-render + one-line QA row for every song
```

The renderer prints a report with length, per-part note ranges, out-of-key notes,
melody variety and a **per-part, per-section level table** (useful for "the melody is
too quiet" requests). Errors point at the exact section, part and bar, for example
`section A part lead bar 4: durations sum to 14, expected 16`.

**Determinism:** the same model + style guide + seed always produce bit-identical WAV and
OGG files. `loop.json` records the SHA-1 of the model, the style guide and the PCM.

## Output contract (for the game engine)

- `output/<name>.wav`: 44.1 kHz, 16-bit stereo, normalized to **-16 LUFS integrated**,
  true peak ≤ -1 dBTP (the limiter aims 0.5 dB lower, so the OGG stays ≤ -1 dBTP after
  encoding). The same target applies to every song.
- `content/audio/music/<name>.ogg` (the game's copy; with `--out DIR` it goes to `DIR` instead): Vorbis q6 with `LOOPSTART` / `LOOPLENGTH` tags (in samples).
- `output/<name>.loop.json`: `loop_start_sample`, `loop_end_sample`, seconds, bars, tempo,
  loudness and hashes.
- **Playback:** play from sample 0. When playback reaches `loop_end_sample`, jump to
  `loop_start_sample`. Without an intro, `loop_start_sample` is 0 and the whole file loops.

How the seamless loop works:
1. The loop starts and ends on bar lines (`loop_start` section → end of arrangement).
2. Note tails that ring past the loop end are **folded back onto the loop start**.
3. Reverb and delay use **circular FFT convolution** over the loop, so the tail of the
   last bar is wrapped into the first. The master EQ and limiter are computed on a
   tiled loop.
4. With an intro, the intro's last half-beat crossfades into the loop's own final
   half-beat. The intro→loop jump is then the same transition as the loop seam
   (`intro_handoff_beats` in the model).
5. Mono lead voices: the loop's last note is cut where the loop's first note starts
   after the wrap, exactly as if the song had kept playing.

### Loop validation (enforced on every render)

`generate.py` runs `loopcheck.py` after every render. The rule: **the loop seam must be
as smooth as the song's own bar lines.** Every check compares the seam (end of the loop →
its start, measured as the game plays it: intro, loop, loop, loop) with every other bar line
inside the loop. So a song is judged against itself, not against an arbitrary number.

| Check | Fails when |
|---|---|
| `click` | the seam is sharper (2nd difference) than every bar line **and** about as bright (>6 kHz) as the brightest: a discontinuity |
| `stem_click` | the same, on the drum-free pitched parts, so drum hits cannot mask a break in a sustained instrument |
| `hf_click` | >6 kHz energy at the seam exceeds the brightest bar line by 3 dB |
| `rms_50ms`, `rms_400ms` | the energy change across the seam is outside the range of the song's own bar lines (±1.5 dB) |
| `bar_level` | last bar vs first bar level differs by more than the largest bar-to-bar change elsewhere (+1 dB), or by more than 4 dB |
| `phrase` | last 2 bars vs first 2 bars differ by more than 3 dB ("continues the way it started") |
| `tone` | the band balance shifts more between the last and first bar than between any two bars elsewhere |
| `repeat` | the seam isn't bit-identical every time it repeats |
| `intro_*` | the click and energy checks at the intro → loop hand-off |

If any check fails, the render is written to `tmp/failed/` instead of `output/`, the
report lists the failing checks, and the command exits with code 2. `--force` writes to
`output/` anyway (for auditioning only). `<name>.loop.json` records the result. The report
also prints the harmonic **turnaround** (last chord → first chord, e.g. `F -> Em
(bII -> i)`).

When a song fails:
- `rms_*`, `bar_level` or `phrase`: the ending is louder or quieter than the start.
  `ramp` the last section toward the first section's level, or end on a thinner bar.
- `click` or `stem_click`: run `tools/seam_parts.py` to find the part. The usual cause is
  a strong attack exactly on beat 1 of the loop; start that phrase an 8th later.
- `tone`: the last bar's instrumentation differs a lot from the first bar's. Let the
  first section's instruments return in the last bars.

Measured sensitivity (injected faults on all 23 tracks): 0 false alarms. A large (0.15) step
at the seam is caught in 22 of 23 tracks, and a medium (0.05) one in 18 of 23. The misses are
tracks whose every bar line opens with a bright percussive attack (clanks, music box), which
masks a small click. The engine itself is circular by construction, so this is a safety net,
not the only guarantee.

## The style guide (`style-guide.yaml`)

Every song inherits it. Changing it changes the whole soundtrack, so edit it deliberately.

| Section | What it holds |
|---|---|
| `output` | sample rate, **target LUFS**, true-peak ceiling, OGG quality |
| `master` | high-pass, lo-fi low-pass (DS-style rolled-off top), stereo width |
| `reverb`, `delay` | default buses (T60, damping, pre-delay; tempo-synced ping-pong delay) |
| `scales` | allowed modes (aeolian, dorian, phrygian, harmonic_minor, hungarian_minor, …) |
| `mix` | default level (dB) per part **role** (lead, counter, bass, pad, arp, chords, drums, guitar, drone, piano) |
| `families` | the five genre families: feel, tempo, modes, voices, drums, rules, avoid |
| `voices` | instrument palette: oscillator layers, envelopes, vibrato, glide, filters, drive, bit-crush, ranges |
| `drums` | synthesized kit (see below) |
| `presets` | per-area `family`, borrowed `color`, tempo range, modes, suggested voices, reverb/delay (opening_forest, woods, swamp, graveyard_church, river, mineshaft, railroad, suburbs, downtown, abandoned_city, sewers, hospital, radio_tower, military_base, industrial, lab, safe_room, boss, final_boss) |

Voices for the dark families:
- **A:** `synth_arp` (closed-filter ostinato), `synth_pulse_bass` (8th-note "watched" pulse),
  `analog_pad`, `haze_pad`, `synth_lead`, `theremin` (Twilight Zone wobble).
- **B:** `piano`, `piano_pedal` (sustain pedal down), `organ`, `choir` (pad only, never a lead),
  `music_box`, `clean_guitar` (Twilight-film indie arpeggio).
- **C:** `sub_drone`.
- **D/E:** `grunge_fuzz` (washed-out chords), `guitar_chug` (palm-muted drop-tuned power chord),
  `guitar_power` (ringing power chord), `guitar_lead` (sustained solo voice with glides),
  `metal_bass`, `guitar_humbucker` / `guitar_humbucker_ring` (thick humbucker tone on the
  low E string: fat lows, mid hump; used by the rock bosses), `bass_fat` (growl + its own
  sub octave: "more bass"), `guitar_djent` / `guitar_djent_ring` (extreme modern gain: tight
  lows, scooped low-mids, fizzy presence, a pick-noise layer, 18 ms noise-gate release).

Phase-1 voices (still available as colors): `ocarina`, `lead_pulse`, `lead_brass`,
`lead_rock`, `harp`, `string_pad`, `dark_pulse_pad`, `tri_bass`, `pick_bass`.

Drums: `kick`, `kick_soft`, `kick_tight` (double-kick), `kick_deep` (synth/cave boom), `snare`,
`snare_mil`, `snare_gated` (80s gated reverb), `snare_rock`, `rim`, `bongo`, `hat`, `hat_open`,
`shaker`, `ride`, `crash`, `china`, `wash`, `tom_low`, `tom_high`, `tom_floor`, `tom_tribal`, `timpani`
(tuned to the chord root), `clank` and `clank_low` (pick on rock, pipe), `drip`.

Voice fields: `osc` (layers of `wave`: sine/triangle/saw/square/pulse(`duty`)/organ(`drawbars`)/fm(`ratio`,`index`,`index_decay`)/noise/piano(`partials`,`rolloff`,`decay`,`inharm`), each
with `level`, `detune` cents, `octave`, `semitones` (a `semitones: 7` layer turns one note into
a power chord), `pan`), `env {a,d,s,r}`,
`vibrato {rate, depth (semitones), delay}`, `glide` (s, mono legato portamento),
`lowpass` (Hz) or `lowpass_keytrack` (× note freq), `filter_env {amount, decay}`,
`formants [[Hz,Q,gain],…]`, `pre_highpass`, `drive` (per note), `post_lowpass` /
`post_highpass` (the "cabinet" after drive), `post_eq [[Hz, Q, dB], …]` (peaking EQ after
drive: pickup/cabinet voicing), `crush {bits, rate}`, `breath`,
`phase_lock` (shared-clock oscillator phase for pads and drones, so re-attacked notes never
cancel, including across the loop seam), `range [lo, hi]`.

Drum fields by type: `kick` (pitch, pitch_start, decay, click), `snare` (tone, noise_*,
rattle, `gate` seconds of 80s gated bloom), `tom`/`timpani` (pitch or `tuned`), `hat`/`cymbal`
(hp, lp, decay), `rim`, `metal` (pitch, `ratios` of inharmonic partials), `drip`. All take
`level` and `pan`.

## Song model format (`song-schemas/<name>.yaml`)

`song-schemas/day-20.yaml` is the annotated reference example. Copy it to start a new song.

### Top-level fields

| Field | Meaning |
|---|---|
| `title`, `area`, `mood`, `family`, `layer` | metadata (`area` = where it plays; `family` = A–E from `families`; `layer` = depth for multi-layer areas like the mineshaft; `mood` = list of words) |
| `preset` | a `style-guide.yaml` preset; supplies reverb/delay defaults and tempo/mode checks |
| `key`, `mode` | tonic (e.g. `D`) and a mode from `scales`; used for the in-key check |
| `tempo` | BPM (quarter note) |
| `time_signature` | `[4, 4]`, `[3, 4]`, `[6, 8]`, … |
| `steps_per_beat` | grid resolution per quarter note (4 = 16th notes, so a 4/4 bar has 16 steps) |
| `transpose` | semitones applied to every note and chord |
| `swing`, `swing_unit` | 0..0.5 delay of off-beat steps (`swing_unit` 2 = swing 8ths) |
| `seed` | integer; drives humanize, oscillator phases and drum noise |
| `target_length` | `[min_s, max_s]` checked by the report (demos use 45–90 s; full songs 60–180 s) |
| `parts` | instrument assignment per part (see below) |
| `voices`, `drums` | *optional* song-local voices/drums. `base: <guide voice>` forks one and overrides fields |
| `reverb`, `delay`, `master` | *optional* per-song overrides of the buses |
| `progressions` | named chord progressions |
| `phrases` | named melodic/bass/chord phrases |
| `grooves` | named drum grooves and fills |
| `sections` | named sections: `bars`, `chords`, `parts`, optional `mode`, `key`, `gain`, `ramp`, `fill` |
| `arrangement` | ordered list of section names |
| `loop_start` | section where the loop begins (anything before it is a one-shot intro) |
| `intro_handoff_beats` | crossfade length into the loop (default 0.5) |
| `analysis_part` | which part the melody-variety stats use (default `lead`) |

### Parts

```yaml
parts:
  lead:  {voice: ocarina, role: lead, octave: 4, volume: 0, pan: 0.05, reverb: 0.3, delay: 0.14,
          humanize: {time_ms: 4, vel: 0.05}, gate: 0.95, mono: true}
  pad:   {voice: string_pad, role: pad, range: [F3, D5]}     # `ch` chords are voice-led inside range
  bass:  {voice: tri_bass, role: bass, octave: 2}            # role bass: ^1 plays the slash-chord bass note
  drums: {kit: standard, role: drums, volume: 4}             # one drum part per song
```

`role` picks the default mix level from `style-guide.yaml: mix`. `volume` is added on
top (dB). `octave` sets where `^n` chord tones sit. `reverb` / `delay` are send amounts (0–1).

More part options:
- `transpose: -12` shifts this part's notes. It lets a bass double a guitar riff an octave
  down using the same phrase.
- `sweep: {bars: 16, lo: 0.6, hi: 2.0}` is a slow filter sweep (cutoff multiplier) that
  repeats every `bars`. Keep `bars` a divisor of the loop length; the report warns otherwise.
- `mono: true` cuts a note when the next one starts.

### Note notation (phrases)

Bars are separated by `|`. **Every bar must add up to the bar length in steps** (16 in 4/4
with `steps_per_beat: 4`). Tokens are separated by spaces:

| Token | Meaning |
|---|---|
| `A4:4` | note A4 for 4 steps (`Bb3`, `C#5` …). The duration may be omitted to reuse the previous one |
| `r:4` | rest |
| `~:4` | tie: extend the previous note(s) |
| `^1:4` `^2` `^3` `^4` | 1st/2nd/3rd/4th tone of the **current chord** (`^4` on a triad = root an octave up). Add `+` / `-` for octave up/down: `^1+:2` |
| `ch:16` | the whole current chord, smoothly voice-led inside the part's `range` |
| `>` prefix | accent (`>A4:4`) |
| `_` prefix | soft (`_^1:4`) |
| `'` suffix | staccato (`A4':2`) |

Phrases can be a string of bars or a **list of other phrase names** (`theme_a: [a_head, a_tail]`),
so variations reuse the shared parts. A phrase shorter than its section repeats, but it
must divide the section's bar count evenly.

Chord-relative tokens (`^n`, `ch`) follow the section's progression, so you can change
the harmony without rewriting the bass, arp or pad.

### Chords (progressions)

`"Dm | Bb | F | C"` gives one chord per bar. `"Am:8 F:8"` splits a bar. `"Am F"` splits it
evenly. Qualities: `m maj 7 m7 maj7 m7b5 dim dim7 aug sus2 sus4 5 6 m6 add9 madd9 9 m9 7b9 7sus4 mmaj7`.
Slash chords: `Dm/F`. No chord: `N`.

### Drums (grooves)

```yaml
grooves:
  march:
    kick:      "x.......x.x....."
    snare_mil: "....X..o....X.oo"
    crash:     "x............... | ................"   # lines may span several bars; they repeat
```

One character per step: `.` rest, `x` hit, `X` accent, `o` ghost, `r` / `R` 32nd-note roll,
`f` flam. `|` and spaces are ignored. Line names are drums from the kit. A section's
`fill: <groove>` replaces its **last bar** with that groove; lines missing from the
fill are silent in that bar. `timpani` is tuned to the chord root.

### Sections

```yaml
sections:
  C:
    bars: 8
    chords: dread          # progression name (or an inline "Gm | Eb | …")
    mode: phrygian         # optional per-section mode (key check + intent)
    parts: {pulse: theme_c, bass: bass_pedal, choir: hold, drums: heartbeat}
    gain: {pulse: -2}      # optional per-part dB for this section only
    ramp: {drums: [-6, 0]} # optional per-part dB fade across the section (builds / fade-outs)
    # gain and ramp act like a mixer fader: they apply AFTER distortion, so they work on guitars too
    fill: fill_dread
```

## Making a new song (for humans and AI agents)

1. Look up the area's `preset` in `style-guide.yaml`, read its `family` in `families`
   (rules + avoid list), and copy **that family's demo**:
   `cp song-schemas/woods-hollow-pines.yaml song-schemas/<area>-theme.yaml`.
2. Set `title`, `area`, `mood`, `family`, `preset`. Choose `tempo` and `mode` inside the
   preset's ranges; the report warns if you leave them. Prefer the shared keys (E, D, C, G,
   A, Bb minor).
3. Pick voices from the preset's suggested `voices`. Fork a voice in the model
   (`voices: {name: {base: …}}`) instead of editing the guide for one-off tweaks.
   Sustained pads and drones should use `phase_lock` voices.
4. Write `progressions` first, then the lead `phrases` (4-bar question + 4-bar answer),
   then chord-relative bass/arp/pad phrases, then `grooves`.
5. Arrange 3–6 sections. For a 1–3 minute loop, aim for 32–48 bars at 80–110 BPM. Give it
   A/B contrast plus a bridge so it holds up on repeat, and make the last section turn
   around into `loop_start`: end on the V (or phrygian bII) chord, thin out the last bar
   with a `fill`, and match the energy of the loop start (`ramp` the last section down
   if needed). For a deeper/next layer of the same area, fork the previous layer: go down
   a step or two, slower `tempo`, drop the busiest part, and reuse its motif transposed. Never end a loud section right at the seam if the loop starts quiet.
   Exploration tracks should keep a loudness range of about 3–7 LU.
6. Render, read the report (out-of-key notes, ranges, unique bars, part levels), then run
   `tools/check_loop.py` (`--ref` a family excerpt, see Files). Fix balance with part
   `volume` / section `gain` before touching voices. If the seam jumps, run
   `tools/seam_parts.py` to find the part responsible.
7. Iterate on the **model first**, the style guide second, and the renderer only when the
   engine itself is the limitation.

### Plain-English request → which knobs

| Request | Fields |
|---|---|
| faster / slower | `tempo` (stay within the preset range) |
| too happy / upbeat | minor mode, darker voice, slower or sparser phrases, fewer melody notes, remove major chords |
| more danger | low `synth_pulse_bass` 8ths, phrygian bII chord (F in E minor), sudden rests, rising `ramp`, slightly faster `tempo` |
| more depressing | slower, `aeolian`, falling melodic lines, more `r`, `piano` or `haze_pad` |
| more mystery | pedal tones (`sub_drone`), unresolved chords (sus, bII), sparse `music_box` fragments with `delay` |
| darker / scarier | `mode` → phrygian/harmonic_minor/locrian; `transpose: -2`; lower `octave`s; voice `lowpass`; `organ` parts |
| 80s / Stranger Things | 1-bar `synth_arp` ostinato repeated unchanged, `analog_pad`, part `sweep`, few drums (`kick_deep`, `snare_gated`) |
| Twilight (films) | `piano_pedal` broken chords in 3/4 or 6/8, `clean_guitar`, soft pads, a slow heavy drum entrance late |
| Twilight Zone / something's off | 2–4 note circling motif, tritones, `theremin` lead, dry `rim`/`bongo`, sudden silence |
| more aggressive / metal | `guitar_chug` + `metal_bass` (same phrase, `transpose: -12`), `kick_tight` 16ths, gallops, half-time section, higher `tempo` |
| grunge / shoegaze | `grunge_fuzz` + `haze_pad` walls (`ch`), half-time beat, quiet verse vs heavy section |
| low E string / heavier | write riff roots around B1–F2, raise `guitar`/`bass` volume, more `drive` |
| more military | `grooves` with `snare_mil` (`r`/`R` rolls, `f` flams), `timpani`, steady `^1` 8th-note bass |
| more "8-bit" | `lead_pulse`/`pulse_stab`, voice `crush`, less reverb (`parts.*.reverb`) |
| melody too quiet / busy | part `volume`; section `gain`; thin phrases (more `r`) |
| more variety on repeat | add a section or variation phrase, reorder `arrangement` |
| shorter / longer | section `bars` and `arrangement` |

## Files

```
style-guide.yaml          shared palette, mix, scales, presets, loudness targets
generate.py               renderer CLI (model -> WAV/OGG/loop.json + sanity report + loop validation gate)
song-schemas/day-20.yaml                   home area / opening forest (family A, ambient + low piano)
song-schemas/woods-hollow-pines.yaml       family A demo (woods)
song-schemas/graveyard-ashen-chapel.yaml   family B demo (graveyard / church)
song-schemas/mineshaft-lantern-depth.yaml  family C, mineshaft layer 1
song-schemas/mineshaft-2-black-vein.yaml   family C, mineshaft layer 2 (lower, slower)
song-schemas/mineshaft-3-the-bottom.yaml   family C, mineshaft layer 3 (deepest, emptiest)
song-schemas/downtown-gray-overpass.yaml   family D demo (downtown)
song-schemas/boss-brainstem.yaml           family E: generic boss (drop-tuned, phrygian, with intro)
song-schemas/boss-2-scrap-titan.yaml       family E: rock boss / junkyard (humbucker low E, heavy bass)
song-schemas/boss-3-overload.yaml          family E: djent boss / zombie scientist (extreme gain, C2 chugs)
song-schemas/final-boss-zombiedoctor.yaml  family E: final boss (hungarian minor, organ, with intro)
song-schemas/swamp-bog-light.yaml          family C: swamp
song-schemas/river-gray-current.yaml       family A: river (6/8)
song-schemas/suburbs-cul-de-sac.yaml       family A: suburbs
song-schemas/abandoned-city-concrete-hollow.yaml  family D: abandoned city
song-schemas/railroad-last-freight.yaml    family D: railroad
song-schemas/hospital-ward-9.yaml          family B: hospital (3/4)
song-schemas/radio-tower-dead-air.yaml     family A: radio tower
song-schemas/lab-specimen.yaml             family A: underground lab
song-schemas/safe-room-embers.yaml         family B: safe room (piano + pad only)
song-schemas/military-perimeter.yaml       family E restrained (military base, outer perimeter)
song-schemas/military-2-lockdown.yaml      family E restrained, tenser (motor pool, bunkers, lab entrance)
song-schemas/sewers-runoff.yaml            family C + E color (sewers)
song-schemas/industrial-rust-line.yaml     family E restrained (port, power plant, junkyard, warehouses, airport)
output/                   rendered songs (+ .loop.json loop points)
tools/analyze.py          tempo/key/spectrum analysis + spectrogram PNG for any audio
tools/check_loop.py       QA: seam continuity, loudness (ffmpeg ebur128), spectrum vs reference
tools/seam_parts.py       seam debugging: per-part energy and sharpness at the seam vs other bar lines
tools/qa.py               render + one-line QA row (LUFS, peaks, LRA, key, loop validation, determinism)
loopcheck.py              the loop validator used by generate.py (see "Loop validation")
docs/style-analysis.md    reference findings, the five families, what was / was not borrowed
docs/iteration-log.md     per-song iteration rounds with measurements
MUSIC-THEME.md            the creative brief for the dark direction
tmp/                      git-ignored scratch (reference excerpts, plots, test renders)
tmp-songs/                git-ignored reference tracks (never redistributed)
```

Reference excerpts for `tools/check_loop.py --ref` (all git-ignored):
- `tmp/ref_240.wav`: DS reference,
  `ffmpeg -t 240 -i "Pokemon Black White Relaxing Music For 1 Hour.mp3" -ar 44100 tmp/ref_240.wav`.
- `tmp/ref_s.wav`, `tmp/ref_g.wav`, `tmp/ref_m.wav`: Stranger Things, grunge and metal
  excerpts from `tmp-songs/` cut and concatenated with ffmpeg (see `docs/style-analysis.md`).
  Use `--ref tmp/ref_s.wav --ref-span 0:480` and so on.

## Limitations

- All instruments are synthesized, so they suggest DS-era samples rather than reproduce
  them. Strings and choir are the least realistic. Distorted guitars are per-note
  waveshaped saws: convincing as "cartridge metal", not as a real amp.
- Boss/metal tracks are deliberately darker than real metal records because of the
  shared 12 kHz lo-fi master. Raise the guitar voices' `post_lowpass` first if they need
  more bite.
- One drum part per song. No automation curves inside a section (use section `gain`).
- No tempo changes inside a song. Swing applies to the whole song.
- The checks are objective (seam, loudness, key, range, variety). Musical quality still
  needs human ears.
