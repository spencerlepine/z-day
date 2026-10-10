# Music Theme: reference notes

Informal notes on where the game's music direction came from and where it ended up. Not a spec,
just something to come back to. The technical "how to" lives in `README.md`; the measurements live in
`docs/style-analysis.md` and `docs/iteration-log.md`.

---

## 1. My original brainstorm (cleaned up)

The first draft of the music copied the Pokémon Black/White style really well, but that style is too
upbeat and happy for this game. I gave new reference music that is closer to what I want, as loose
guidance to move the music in that direction.

- **Keep** the Pokémon-style "pixelation" (the lower-quality, small-sound-chip feel), because it
  matches the pixel art of the game. The overall theme needs to be completely different, though.
- **Types I was brainstorming** (not a complete list):
  - gothic
  - subtle 80s synth (like *Stranger Things*)
  - some metal/rock music for certain areas
  - mining / cave areas
  - piano background music
- It should give an **80s nostalgic feel**.
- The player needs to feel **danger, depression and mystery while exploring**, but be **motivated by
  aggressive rock/metal tones**: grunge/shoegaze, guitars on the low E string. Bands and artists I had
  in mind: Chiodos, Five Finger Death Punch, Pierce the Veil, Veil of Maya, Currents, Slayer (I wrote
  "layer"), Metallica, Godsmack, Disturbed, In Flames, Breaking Benjamin, Staind, So Called Grace,
  Slipknot.
- **Twilight.** I wrote "Twilight TV series". In practice we used both *Twilight* (the films: sad
  piano, rainy forest) and *The Twilight Zone* (the TV series: eerie, uncanny).
- **No lyrics, ever.** Instrumental only.
- Most of the music is **background and not too aggressive**. There is a separate category of more
  upbeat, metal/rock music for **boss fights**.
- The game will have **a couple of genres**. They don't all need the same theme; it's an umbrella, and
  I'll flesh out the first draft of each type.
- **Never copy the reference songs.** Extract the patterns and the genre so we can generate new songs.

Reference tracks (in `tmp-songs/`, git-ignored, never redistributed):
- 80s synth: Stranger Things (*Kids*, *Agents*, *Run Away*, *Hopper Sneaks In*)
- Metal/metalcore/djent: Currents (*Remember Me*), Veil of Maya (*Pool Spray*), Showing Teeth (*Make It
  Out*), Pierce the Veil (*A Match Into Water*), Metallica (*All Nightmare Long*), In Flames (*Pinball
  Map*), Godsmack (*Greed*), Disturbed (*Indestructible*)
- Grunge/post-grunge/hard rock: Staind (*For You*), Breaking Benjamin (*The Diary of Jane*), Drowning
  Pool (*Tear Away*), Five Finger Death Punch (*Battle Born*), Marilyn Manson (*Killing Strangers*),
  Superheaven (*In On It*, *Room*)
- The original style reference: *Pokémon Black/White* relaxing music compilation (only the first ~4
  minutes were used).

---

## 2. Decisions I made along the way (my feedback, in order)

1. **Pokémon mood is out.** Too upbeat and happy. Keep the lo-fi sound, change everything else.
2. **Home area / day-20** (waking in the bunker, walking into the forest): more ambient, depressing and
   mysterious. Sadder and more somber. It's a survival game, so **it's never in a happy tone**. Flat or
   depressing is fine. **No upbeat music, and stay away from high tones.**
3. **The volume level is good.** (-16 LUFS for every track; keep it.)
4. **Military base and industrial areas** get their own *restrained* metal tracks.
5. **Deeper mine layers** get more tracks, one per layer.
6. The military base gets a **second, tenser track** for its deeper sections.
7. **Sewers** get their own track.
8. Another **boss** with more rock/metal: humbucker guitar on the low E string, more bass.
9. Then all the remaining areas: swamp, river, suburbs, abandoned city, railroad, hospital, radio
   tower, the lab, safe room and the final ZombieDoctor boss.
10. **Loops must be validated and enforced.** The end of every song has to transition smoothly and
    continue the song the same way it started.
11. One more boss with **heavily distorted guitar**, loosely like Veil of Maya's *Pool Spray* (patterns
    only, nothing copied).

---

## 3. The theme we landed on

### One-sentence identity
**A lo-fi, 16-bit-era handheld soundtrack that sounds like a dark 1980s synth score and a drop-tuned
rock band squeezed through the same small sound chip.** Mostly quiet, lonely and uneasy while
exploring; heavy and aggressive only when you're fighting for your life.

Emotional priority:
1. **Danger and unease**: you're never fully safe.
2. **Loneliness and melancholy**: the world is dead, it's raining, food is running out.
3. **Mystery**: something is down there and you want to know what.
4. **Grit and resolve**: the rock/metal undertone says "keep going, fight back." Motivation, not party
   energy.

**Not this soundtrack:** happy, bouncy, major-key, heroic fanfare, cute, jazzy, orchestral-epic. If it
makes you bob your head cheerfully, it's off theme.

### Standing rules
- Same lo-fi sound for everything: small synthesized "sample" voices, rolled-off top end, soft
  reverb, bit-crush where it helps. That's what ties the music to the pixel art.
- Dark minor modes (aeolian, phrygian, harmonic minor, locrian; dorian only for "grim resolve").
- Exploration music stays **low in register**, with low melodic density and nothing piercing or
  sudden. It should be comfortable on loop for 10+ minutes.
- No vocals. A choir *pad* under other parts is OK in gothic areas; never a choir lead.
- Same loudness everywhere: **-16 LUFS**, peaks ≤ -1 dBTP.
- Shared keys where possible (E, D, C, G, A, Bb minor) so area transitions don't clash.
- Recurring signature: a quiet **dread-synth pulse** shows up inside other families too.
- **Every song must loop seamlessly**, and the renderer refuses to output one that doesn't (see §6).

### The five families (the umbrella)

**A. Dread Synth (80s / Stranger Things): the backbone, most exploration areas**
- Feel: being watched in an empty place. Cold, patient, nostalgic.
- A 1–2 bar synth ostinato repeated almost unchanged, slow detuned pads, a low pulse or drone, and a
  lonely lead that enters late with very few notes.
- Few or no drums: a deep kick, an 80s gated snare. Motion comes from filter sweeps and swells.

**B. Gothic Piano & Organ: graveyard/church, hospital, safe rooms**
- Feel: grief, Halloween, haunted beauty, rain on a window.
- Pedal-down piano broken chords (often in 3/4), music box, organ and a choir pad, timpani.
- Safe rooms are the gentlest version: piano and pad only.

**C. Cave & Mine Drone: mineshaft, sewers, swamp**
- Feel: claustrophobic, dripping, deep, lost.
- One low note held under everything, a dark pad, and short music-box fragments with long echoes.
- Percussion is the place itself: drips, pick-on-rock clinks, pipe clanks.
- Deeper means lower, slower and emptier.

**D. Grunge / Shoegaze Haze: downtown, abandoned city, railroad**
- Feel: decay, depression, gray rain, numb determination.
- A washed-out wall of fuzzy chords, a heavy slow bass, a half-time beat and a sad gliding lead.
- Loud-quiet-loud, kept gentle (about 5 dB) for background play.

**E. Metal / Heavy Rock: bosses (restrained in military and industrial areas)**
- Feel: fight or die.
- Drop-tuned palm-muted chugs and power chords on the lowest notes, with the bass doubling them.
  Rhythms: gallops, stop-start djent rhythms, half-time breakdowns, and harmonized or sustained leads.
- Restrained version for exploration: fewer notes, no double kick, lots of space.

### The two Twilights
- **Twilight (the films):** intimate, sad solo piano with a rocking broken-chord pattern, rainy-forest
  melancholy, hazy indie-guitar arpeggios. Used in the forest areas, the river, the graveyard and the
  safe room.
- **The Twilight Zone (the TV series):** a short motif circling a tritone that never resolves, a wobbly
  theremin, dry rim and bongo taps, sudden silences. Used in the hospital, the radio tower, the lab and
  the deepest mine layer.

### What we deliberately didn't borrow
- Vocals and vocal melodies.
- Any actual riff, motif or chord loop; only rhythm *shapes* were reused.
- Modern metal loudness and full brightness. Bosses stay a bit darker and quieter than real records,
  so they sit under gameplay and match the lo-fi sound.
- Huge synth-score dynamics. Exploration tracks keep a loudness range of about 2–7 LU.

---

## 4. Every track (24 total, all in `output/`)

| Area | Track | Family | Key / mode | Tempo | Notes |
|---|---|---|---|---|---|
| Home: bunker → forest | `day-20` "Day 20" | A ambient + B piano | D minor | 70 | somber, low piano, minor v instead of a hopeful V |
| Woods | `woods-hollow-pines` "Hollow Pines" | A + B piano | E minor (phrygian section) | 96 | ostinato that never stops, lonely late lead |
| Swamp | `swamp-bog-light` "Bog Light" | C + A pulse | E phrygian | 78 swung | wading pulse, wooden knocks, theremin "will-o'-wisp" |
| Graveyard / church | `graveyard-ashen-chapel` "Ashen Chapel" | B | A harmonic minor | 72, 3/4 | rocking piano, chromatic lament bass, organ, funeral march |
| River | `river-gray-current` "Gray Current" | A + D haze + piano | A minor (dorian section) | 96, 6/8 | rolling synth like water |
| Mineshaft layer 1 | `mineshaft-lantern-depth` "Lantern Depth" | C | C phrygian → locrian | 76 | drone, clinks, music-box motif |
| Mineshaft layer 2 | `mineshaft-2-black-vein` "Black Vein" | C | Bb phrygian → locrian | 70 | lower, half-speed ostinato, groaning pipes |
| Mineshaft layer 3 | `mineshaft-3-the-bottom` "The Bottom" | C + Twilight Zone | A phrygian/locrian | 62 | emptiest track; theremin circles three notes |
| Railroad | `railroad-last-freight` "Last Freight" | D + E chug | E minor pentatonic | 108 | train shuffle, rolling chugs, low slide guitar |
| Suburbs | `suburbs-cul-de-sac` "Cul-de-sac" | A + B | C minor | 88 | broken music-box lullaby that stops halfway |
| Downtown | `downtown-gray-overpass` "Gray Overpass" | D | G minor | 92 | loud-quiet-loud fuzz wall |
| Abandoned city | `abandoned-city-concrete-hollow` "Concrete Hollow" | D + A | Bb minor | 86 | emptier and more numb than downtown |
| Sewers | `sewers-runoff` "Runoff" | C + E chug | G phrygian/locrian | 84 swung | sludge synth, pipe knocks, "rats" chug section |
| Hospital | `hospital-ward-9` "Ward 9" | B + Twilight Zone | C harmonic minor | 76, 3/4 | music-box waltz, tritone theremin, lights cutting out |
| Radio tower | `radio-tower-dead-air` "Dead Air" | A + Twilight Zone | Bb harmonic minor | 96 | Morse-like signal, bars of dead air |
| Military base (outer) | `military-perimeter` "Perimeter" | E restrained | D minor | 108 | march snare, sparse chugs, synth pulse |
| Military base (deeper → lab entrance) | `military-2-lockdown` "Lockdown" | E restrained, tenser | D locrian | 116 | two-note tritone siren, steady palm-muted 8ths |
| Industrial (port, power plant, junkyard, warehouses, airport) | `industrial-rust-line` "Rust Line" | E restrained | A phrygian | 104 | 3+3+2 machine rhythm, pipe clanks |
| Underground lab | `lab-specimen` "Specimen" | A + C + E | D phrygian dominant | 100 | machine ostinato, stabs; the doctor's organ creeps in |
| Safe room | `safe-room-embers` "Embers" | B, gentlest | E minor (dorian moment) | 66 | piano and pad only |
| Boss (generic) | `boss-brainstem` "Brainstem" | E | E phrygian | 160 | gallops, djent stops, twin leads, double kick |
| Boss (rock / junkyard) | `boss-2-scrap-titan` "Scrap Titan" | E | E blues | 132 | humbucker on the low E, fat bass, groove metal |
| Boss (djent / zombie scientist) | `boss-3-overload` "Overload" | E | C locrian | 120 | extreme distortion, 3+2 chug groupings, shimmer pad |
| Final boss: ZombieDoctor | `final-boss-zombiedoctor` "The Brain Pool" | E + B organ + A synth | D hungarian minor | 168 | organ toccata, chromatic assault; the lab's motif returns |

Story connections built into the music:
- The three mine layers share one music-box motif; it rises in layer 1 and falls in layer 3.
- Lockdown is in the same key as Perimeter, so the two military tracks can hand over.
- The lab and the final boss are both in D, and the lab's theremin phrase comes back as the final
  boss's guitar lead.

---

## 5. Words → music (a cheat sheet for asking for changes)

| If I say… | It means… |
|---|---|
| too happy / upbeat | go minor, darker sound, slower or sparser, fewer melody notes |
| more danger | low pulsing ostinato, the phrygian b2 chord, sudden silence, rising tension |
| more depressing | slower, falling melody lines, more space, piano or haze pad |
| more mystery | held drone notes, unresolved chords, sparse echoing fragments |
| more aggressive / metal | drop-tuned chugs, double kick, power chords, faster, half-time drop |
| 80s / Stranger Things | repeating synth arpeggio, slow pads, minimal drums, filter sweeps |
| grunge / shoegaze | washed-out wall of chords, slow heavy beat, quiet/loud contrast |
| Twilight (films) | sad piano in 3/4 or 6/8, rainy-forest mood |
| Twilight Zone / something's off | circling tritone motif, theremin, dry taps, sudden silence |
| low E string / heavier | riff weight on the lowest notes, humbucker tone, more bass |
| more distorted | the `guitar_djent` voice: extreme gain, pick noise, hard gate |

---

## 6. How it was built (short version)

- One shared **style guide** (`style-guide.yaml`) holds the five families, all voices and drums, the
  scales and every area preset. One **YAML model per song** lives in `song-schemas/`, and one
  **renderer** (`generate.py`) turns a model into WAV + OGG + loop points. It's the same pattern as the
  art pipeline: a shared palette, one model per item, fork to make new ones.
- Everything is synthesized in Python: no samples, no soundfonts, no AI music models. Renders are
  deterministic (same model = identical file).
- **Loop validation** runs on every render. The seam must be no rougher than the song's own bar lines:
  no click, no energy jump, and the last bar and phrase must match the first ones in level and tone.
  A song that fails isn't written to `output/`.
- To make a new track: copy the closest existing model, describe the change in plain English, render,
  listen.

---

## 7. Ideas not done yet (for later)

- Dedicated tracks for the specific bosses: swamp (slime/roots), water (steam/water jets), zombie
  scientist (Overload fits), junkyard (Scrap Titan fits), steampunk sewer (rats, steam, sludge).
- Other areas from the game brainstorm: botanical garden / mutant plant lab (plant boss), the haunted
  gothic church interior, the haunted-house dungeon layers, the big radio signal tower building, the
  airfield / motor pool, and night-vision underground sections.
- Short **stings**: "you found something strange" (Twilight Zone motif), boss intro, victory/death.
- The **record player** idea from the game notes ("60s music? Play music on a record player??"): an
  in-world record player could play an old, crackly, slightly warped 60s-style track as an easter egg.
- The ending cutscene (zombies turning back into humans), the one place a gentle, almost hopeful
  piece could exist.
