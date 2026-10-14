# art/effects/particles

Pre-rendered, frame-by-frame sprite sheets for Z-Day's small visual effects: smoke, fire,
explosions, gas, steam, fog and weapon-trail particles. Real-time particle systems cost too much
CPU, so each effect is modelled once as simple 3D shapes (puffs, flames, debris) whose
positions, sizes and colours change over time. That model is rendered through the same
SDF ray-march, cel-shading and pixelising pipeline as the characters
(forked from [`.claude/tools/art/characters/body-sheets/`](/.claude/tools/art/characters/body-sheets/README.md)), and the sheet costs the
game no more than any other animated sprite.

```
models/<effect>.model  ──►  python -m vfxgen build  ──►  output/<effect>/<W>x<H>-<effect>-sheet.png
  (materials, emitters,                                  output/<effect>/<effect>.json
   optional static parts)                                output/<effect>/preview/*.gif, *_strip.png
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 -m vfxgen build --preview-only models/<effect>.model
```

Nothing here is wired into the game yet: the sheets stay under `output/` (anything under
`content/art-v2/` that nothing references fails the build). Moving them to `content/art-v2/world/shared/vfx/`
is part of the later wiring task.

---

## Quick start

```bash
pip install -r requirements.txt               # numpy, pillow, pyyaml
python -m vfxgen build                        # every models/*.model (about 7 minutes on two cores)
python -m vfxgen build models/smoke.model     # one effect
```

`build` exits non-zero if any effect printed a `WARNING`. A clean build prints none.

---

## The two kinds of effect

None of them has a hitbox; damage, slowing or burning always belongs to another entity.

**A. World effects** (`steam`, `fog`, `smoke`, `tear-gas`, `smolder-*`, `molotov-fire`,
`*-explosion`): a static object placed at a fixed spot on the map. The sprite never moves, so
all motion is inside the frame. `camera.anchor` is the ground point (the base of the fire, the
point the smoke rises from); it is the same pixel in every frame, and the atlas records it in
`meta.anchor`. One row, frames named `<effect>_<i>`.

**B. Trail particles** (`rocket-smoke`, `flame-particle`, `extinguisher-puff`): a tiny one-shot
sprite. While a projectile flies, the game drops one at its position every few px and plays the
sheet once, then removes it; a line of them is the trail. The game moves the sprite, so the
sheet only animates the particle's lifetime: appear, change, break up, gone. They float, so the
anchor is the frame **centre** and `render.ground_clip` is off. The fade is baked into the frames
(the puff loses pixels until the last frame is empty), so no alpha tween is needed. Each sheet has
**three seeded variants**, one row each, named `<effect>_<variant>_<i>` (`rocket-smoke_0_3`), for
the game to pick from at random. They are round on average, so the game never rotates them.

---

## Making a new effect

1. Read the [style rules](#style-rules) and `palettes/vfx.yaml`.
2. Copy the closest model: a cloud → `smoke.model`; a fire → `smolder-small.model`; a one-shot
   burst → `grenade-explosion.model`; a trail particle → `rocket-smoke.model`; a tiling overlay →
   `fog.model`. Save it as `models/<effect-id>.model` and set `name:`.
3. Set `frame`, `camera.anchor` (ground point, or the centre for a floating particle) and the
   `animation` block (frames, fps, loop, and `variants: 3` for a trail particle).
4. Iterate on one effect at a time, looking at every image:
   ```bash
   python -m vfxgen strip models/<effect>.model          # -> output/<effect>/preview/<effect>_strip.png
   python -m vfxgen frame models/<effect>.model --frame 3 --variant 1 --zoom 16
   ```
   The strip shows every frame enlarged, then at **1× on grass, concrete and dirt**. Judge it
   at 1×: that is what players see.
5. `python -m vfxgen build models/<effect>.model`: no warnings. Then open
   `preview/<effect>.gif` (and `<effect>-trail.gif` / `<effect>-tiled.png` where they exist).
6. Add the effect to the [table](#the-effects) below.

### What made the first twelve read (learned the hard way)

- **See-through, not solid.** An opaque, lit cloud reads as a boulder at 16 px whatever its
  silhouette. Gas only read as gas once it had alpha: dense where puffs overlap, thin where one
  puff is alone, thinnest at the fringe ([translucency](#translucency)).
- **Bumps on the silhouette, wisps off the top.** A cloud is recognised by its lobed outline
  and by small puffs leaving it, not by its shading. `smoke` has a long-lived `core`, `lobes`
  that swell and shrink round the rim in turn, and `wisps` that rise and break up.
- **Big particles.** A puff under ~3 px radius turns into pixel noise; fewer, bigger puffs read
  better. Anything that must show (a flying dirt clod) needs a radius of at least ~1 px
  (0.065 m at 16 px/m).
- **Fire: fewer, bigger tongues, blended** (`k` 0.06-0.07), cooling over life
  `fire_hot -> fire -> ember`. Small separate flames were speckle. Keep the yellow core small:
  a big one goes cartoonish.
- **Explosions must grow.** If frame 1's fireball is smaller than frame 0's flash it reads as
  an implosion. Start the fireball blobs at full size and push them outward.
- **Spend every frame.** Check when the last particle dies against the frame times (`f/fps`):
  a one-shot should have exactly one empty frame at the end, not three.
- **Spread trail sub-puffs in the screen plane** (x, and screen-up = `y·sin35 + z·cos35`), or a
  "round" puff comes out diagonal.
- **YAML 1.1 turns `on`, `off`, `yes`, `no` into booleans**, including as var names. The
  loader rejects them; pick another name.

---

## Style rules

The game's art direction (`.dev/GAME-IDEA.md`): 1990s post-apocalyptic survival horror,
gritty and grey, 3/4 top-down 16-bit pixel art, a limited muted palette, flat cel shading, no
gradients. For effects that means:

- **The shared camera**: orthographic, `elevation: 35`, looking north, the same 3/4 view as
  the characters. Every effect uses `scale: 16`, so **1 m = one 16 px tile**, which makes sizes
  easy to read off a model.
- **Palette colours only**: `palettes/vfx.yaml` (effect ramps) on top of `apocalypse.yaml`.
  Flat cel bands (3 per ramp), no gradients, no dithering. Smoke is sooty, fire dirty orange,
  gas sickly. The brightest colour anywhere is `flash_white` [238, 232, 208], never pure white.
- **Fire is emissive**: banded by how directly it faces the camera (core / body / rim), not
  lit, and opaque: it is the light source.
- **Gas is translucent**, at a few fixed alpha levels (below). Hard pixel edges everywhere.
- **No outline on any of the twelve.** Gas, steam and fog fade at their rim instead, and an
  outline turned them back into solid objects (tried on `smoke` and `smolder-small`: the smoke
  became an outlined blob). Fire's dark `ember` rim band is its own edge. Explosions are fire
  plus gas. The renderer still supports `render.outline` (and a top-level `outline` colour) for
  an effect that needs one.

### Translucency

Effects are particles you partly see through, not solid objects. A pixel's alpha is fixed,
never a gradient, and comes from three sources:

1. the material's `alpha` (one value, or one per shade band);
2. capped at `render.thin_alpha` where the ray only grazes the volume, meaning it leaves the
   volume within `render.thin_depth` metres. So one puff alone is thin and overlapping puffs
   are denser, the way real smoke is;
3. capped at `render.edge_alpha` on the silhouette's own edge pixels (a filled pixel with an
   empty neighbour), a see-through fringe.

The caps apply only to materials that are already translucent (alpha < 1), so a fire sitting
in its own smoke stays solid. Because they are caps, not multipliers, an effect uses only a few
distinct levels: the twelve use 0-4 each. `build` warns above `render.max_alpha_levels` (4).
The task brief asked for at most 2. It was raised to 4 on the human's direction that effects
must be partially see-through ("pixels can have opacity too"): 2 levels could not give a
dense middle, a thinner single puff and a fading fringe all at once.

---

## Model file reference

A `.model` file is YAML. Units are metres. **Authoring space**: `+x` = screen right (east),
`+y` = away from the camera (north), `+z` = up. The origin is the anchor: the ground point for
a world effect (nothing renders below `z = 0` while `ground_clip` is on), or the centre of a
floating particle. In screen pixels a point lands at
`anchor + scale · (x, -(y·sin 35° + z·cos 35°))`.

### Top level

| key | meaning |
|---|---|
| `name` | the effect id: output folder, file names and frame-name prefix |
| `description` | free text |
| `palette` | palette in `palettes/` (`vfx`) |
| `outline` | optional `[r, g, b]` or a palette single for the outline colour |
| `frame` | `[w, h]` pixels per frame (default `[16, 16]`) |
| `camera` | `elevation` (35), `scale` (px per metre, 16), `anchor` (`[x, y]` px, **required**) |
| `render` | renderer settings, below |
| `animation` | the effect's one animation, below |
| `output` | `dir` (`output/{name}`), `sheet_name` (`{w}x{h}-{name}-sheet`), `atlas_name` (`{name}`) |
| `preview` | `trail:` options for the trail preview, below |
| `materials`, `groups`, `emitters` | below |
| `bones`, `parts`, `stylize` | optional static shapes (the char heap, the fuel slick), exactly as in [character-sprite-generator](/.claude/tools/art/characters/body-sheets/README.md#bones). `bones` defaults to a single `root`; a part's `bone` defaults to `root` and its `group` to the first group |

### `animation`

```yaml
animation:
  frames: 12        # frames per row
  fps: 8
  loop: true        # true: the emitters wrap around the loop period T = frames / fps
  variants: 3       # optional: N seeded rows named <effect>_<v>_<i> (trail particles).
                    # Without it: one row named <effect>_<i>.
  vars: {}          # optional per-frame values for bone channels
  channels: {}      # optional bone channels (bone.pitch / tx / scale / ...), as character-sprite-generator
```

### Materials

```yaml
materials:
  smoke: {ramp: smoke_pale, alpha: 0.85}          # lit by N.L, 85 % opaque
  fog:   {ramp: fog, alpha: [0.3, 0.4, 0.4]}      # alpha per band: shadow, base, highlight
  flame: {ramp: fire, emissive: true}             # banded by N.V: rim, body, core; unlit
  spark: {color: ember_glow, priority: 2}         # one flat colour
```

| field | meaning |
|---|---|
| `ramp` | a 3-colour palette ramp (or inline `[[r,g,b] x3]`) |
| `color` | a single colour instead of a ramp |
| `emissive` | `true`: shade by `render.emissive_bands` on N·V (facing the camera = core), ignoring the light |
| `alpha` | opacity, one value or `[shadow, base, highlight]`, each in (0, 1]; default 1 |
| `priority` | wins its pixel in the majority vote (small details) |

### Groups

```yaml
groups:
  cloud: {k: 0.03}              # blend radius between this group's shapes (0 = hard union)
  fire:  {k: 0.06, join: 0.0}   # join: blend radius with the groups listed before it
```

### Emitters

An emitter declares `count` particles from a `seed`. Each particle is an ellipsoid with its own
spawn time, lifetime, path, size, colour over life, and noise.

```yaml
emitters:
  lobes:
    group: cloud            # blend group (default: the first group)
    seed: 3                 # change it to get a different, equally valid arrangement
    count: 12
    spawn: "(i + 0.5) / count * T"   # seconds (this is the loop default; one-shot default 0)
    life: "1.2*T"           # seconds (default T)
    vars:                   # per-particle constants, drawn once, in order
      a: "i*2.4 + 0.5"      #   expression (can use i, count, T, v and earlier vars)
      d0: [0.2, 0.36]       #   [lo, hi]: uniform random
    when: "d0 < 0.3"        # optional: skip the particle where this is false
    pos: ["d0*cos(a)", "d0*sin(a)*0.7", "0.2 + 0.12*u"]   # x, y, z each frame
    radius: "0.17 * sin(pi*u)**0.6"  # one value, or [rx, ry, rz]
    mat: smoke              # a material, or colour over life: [[0, hot], [0.3, flame], [0.75, dying]]
    rough: 0.05             # noise displacement of the surface, fraction of the radius (billows)
    noise_freq: 1.2         # noise cells per particle radius
    churn: 0                # noise cells per second scrolled through the particle (turbulence)
    breakup: "smooth((u - 0.4) / 0.6)"   # 0 = whole, 1 = gone; in between, ragged fragments
```

- `spawn`, `life` and every `vars` entry are a number, a `[lo, hi]` range or an expression.
  Each takes exactly one random draw per particle, so editing one never reshuffles the others.
- `pos`, `radius`, `rough` and `breakup` are evaluated every frame, with the per-particle
  constants plus `age` (seconds since spawn), `u = age / life` (0 to 1), `time`, `f`, `T`, `v`
  (the variant) and the [helpers](#expressions).
- **Looping** effects wrap each particle's age round the loop period, so a particle that dies
  after the last frame is reborn before the first; the loop is seamless and starts "full".
  `build` renders frame `n` as well and warns if it differs from frame 0. **One-shot** effects
  don't wrap, and `build` warns if a variant's last frame isn't empty.
- A particle with a radius under 4 mm, or `breakup >= 1`, is dropped for that frame. Grow
  from 0 and shrink back to 0 (`sin(pi*u)`, `min(1, 6*u)`) to avoid popping in and out.
- `breakup` intersects the particle with a second noise field whose threshold rises from
  "keep all" to "keep none": the puff tears into fragments and vanishes, which is how trail
  particles fade without an alpha ramp.
- Variants reseed every emitter (`[seed, variant]`), and `v` is available for deliberate
  per-variant differences.
- Everything is deterministic: same file, same pixels (numpy's seeded PCG64 and an integer
  hash noise).

#### Expressions

`sin cos tan abs min max sqrt exp pi tau radians degrees`, `clamp(x, a=0, b=1)`, `smooth(x)`
(smoothstep), `lerp(a, b, t)`, `seq(f, [...])`, `keys(x, [[t, v], ...])`, `tri(x)`,
`between(x, a, b)` and `a if cond else b`, as in character-sprite-generator.

### Render settings

```yaml
render:
  supersample: 8           # samples per pixel side
  coverage: 0.38           # fill a pixel when this fraction is covered
  outline: false           # 1 px outline (default off for effects)
  inner_lines: none        # selout | black | none
  depth_jump: 0.12         # for inner lines
  light: [-0.45, 0.65, 0.62]
  bands: [0.05, 0.72]      # N.L thresholds: shadow / base / highlight (lit materials)
  emissive_bands: [0.45, 0.8]   # N.V thresholds: rim / body / core (emissive materials)
  ground_clip: true        # false for floating particles
  edge_alpha: 1.0          # alpha cap on silhouette-edge pixels (translucent materials only)
  thin_alpha: 1.0          # alpha cap where the volume is thinner than thin_depth
  thin_depth: 0.2          # metres
  max_alpha_levels: 4      # warn above this many distinct translucent alphas in a sheet
  edge_check: true         # warn when art reaches the frame edge (clipped)
  tile: false              # seamless tiling (fog), see below
  march_step: 0.7          # ray-march step factor (< 1: noise bends the distance field)
```

**`tile: true`** (fog): every particle is wrapped into the tile and copied into the eight
neighbouring tiles. The y period is `h / (scale · sin 35°)`, so a copy shifts the image by
exactly one frame height. The 1 px ring outside the frame is then replaced by the frame wrapped
round before the edge and outline passes, so the tile is seamless by construction. `build`
compares the ray-marched ring against it and warns if more than 2 px differ (the scene isn't
periodic, e.g. a particle that isn't wrapped). Tiling turns off the frame-edge warning: fog
touches every edge on purpose. `edge_check: false` does the same for any other effect that
means to.

### Trail preview

```yaml
preview:
  trail: {count: 10, spacing: 4, speed: 12, drift: 0, marker: true, seed: 1}
```

For a multi-variant one-shot, `build` writes `preview/<effect>-trail.gif`: `count` particles
dropped one every `spacing` px by a projectile moving `speed` px per frame (so several drops a
frame for a fast rocket, each starting at its exact drop time). Each particle keeps drifting
`drift` px per frame and uses a random variant. It is drawn along x and along a 2:1 diagonal,
at 4× and at 1×, on grass. `marker: false` hides the projectile's dot.

---

## CLI

```bash
python -m vfxgen build [models/<effect>.model ...] [--workers N] [--no-preview]   # default: all
python -m vfxgen strip models/<effect>.model          # frames only, no sheet written
python -m vfxgen frame models/<effect>.model --frame 3 --variant 1 --zoom 16
```

---

## Output format

```
output/<effect>/<W>x<H>-<effect>-sheet.png   RGBA, transparent background, the real cell size in the name
output/<effect>/<effect>.json                Pixi atlas
output/<effect>/preview/<effect>.gif         every variant enlarged, then on grass/concrete/dirt at 3x and 1x
output/<effect>/preview/<effect>_strip.png   every frame enlarged and labelled, then 1x on three grounds
output/<effect>/preview/<effect>-trail.gif   trail particles: ~10 dropped along a line
output/<effect>/preview/<effect>-tiled.png/.gif   tiling effects: a 3x3 of the tile
```

Rows are variants, columns frames. The JSON:

```json
{
  "frames": {
    "rocket-smoke_0_0": { "frame": { "x": 0, "y": 0, "w": 8, "h": 8 } },
    ...
  },
  "animations": {
    "rocket-smoke_0": ["rocket-smoke_0_0", ...],
    ...
  },
  "meta": {
    "image": "8x8-rocket-smoke-sheet.png",
    "size": { "w": 48, "h": 24 },
    "scale": 1,
    "fps": 12,
    "loop": false,
    "anchor": { "x": 4, "y": 4 }
  }
}
```

`AnimationSystem.load` gets an animation's name by removing the trailing `_N` from a frame key:
`steam_3` → `steam`, `rocket-smoke_0_3` → `rocket-smoke_0`. `meta.anchor` is the anchor pixel
(the ground point or the centre). Like `animations`, `fps` and `loop`, it is an extra a loader
may ignore. The previews draw on the game's own ground tiles, read from
the ground registry `content/art-v2/world/tilesets.json` (read only; a flat colour stands in if they're missing).

---

## The effects

All have no outline (see [style rules](#style-rules)) and `scale` 16 px/m.

| # | effect | frame | frames | fps | loop | variants | anchor | alpha levels | notes |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `steam` | 16×32 | 12 | 10 | yes | - | 8, 29 | 3 | one wispy column, breaks up toward the top |
| 2 | `fog` | 16×16 | 16 | 8 | yes | - | 8, 8 | 2 | tiles in x and y; a 25 % haze under 40 % drifting banks |
| 3 | `smoke` | 16×16 | 12 | 8 | yes | - | 8, 15 | 3 | core + rolling lobes + wisps |
| 4 | `tear-gas` | 16×16 | 12 | 8 | yes | - | 8, 15 | 3 | `smoke`'s structure, other seeds, `tear_gas` ramp |
| 5 | `smolder-small` | 16×16 | 8 | 10 | yes | - | 8, 14 | 2 | char heap, coals, low flames, short soot wisp |
| 6 | `smolder-tall` | 16×32 | 8 | 10 | yes | - | 8, 30 | 2 | the same fire under a tall soot column |
| 7 | `grenade-explosion` | 20×20 | 10 | 12 | no | - | 10, 16 | 3 | flash 0, fireball 0-4, smoke 2-8, empty 9 |
| 8 | `molotov-fire` | 18×18 | 8 | 10 | yes | - | 9, 12 | 0 | fuel slick, 30 licking tongues, surface embers |
| 9 | `rocket-explosion` | 24×24 | 12 | 12 | no | - | 12, 18 | 3 | + dirt clods on ballistic arcs, a dust ring, heavier smoke |
| 10 | `rocket-smoke` | 8×8 | 6 | 12 | no | 3 | 4, 4 | 3 | hot core on frame 0 only, greys, breaks up |
| 11 | `flame-particle` | 12×12 | 7 | 14 | no | 3 | 6, 6 | 4 | flash → fire_hot → fire → ember → soot wisp |
| 12 | `extinguisher-puff` | 12×12 | 7 | 12 | no | 3 | 6, 6 | 4 | dense 90 % → billowing 60 % → disperses |
| 13 | `flare-trail` | 8×8 | 7 | 12 | no | 3 | 4, 4 | 3 | red spark `flare_hot` → `flare` → `ember`, thin pinkish `flare_smoke` wisp breaks up |
| 14 | `flare-burn` | 12×16 | 8 | 10 | yes | - | 5, 13 | 3 | road-flare stick on the ground, red flame + sputter sparks at its east end, pinkish wisps |
| m1 | `move-dust` | 10×10 | 6 | 12 | no | 3 | 5, 5 | 2 | sprint footstep puff, tan `move_dust` ramp (in game: every 10 px of outdoor sprint) |
| m2 | `move-dash-trail` | 12×12 | 6 | 14 | no | 3 | 6, 6 | 2 | dash/roll wake puff, spreads and thins fast (every 5 px of roll) |
| m3 | `move-roll-burst` | 20×16 | 8 | 12 | no | 3 | 10, 8 | 2 | ring of eight puffs rolling out along the ground (roll launch and landing) |
| - | `smash-wood` | 24×24 | 8 | 14 | no | 3 | 12, 16 | 1 | crate/barrel break: planks + splinters on ballistic arcs, low tan dust |
| - | `smash-metal` | 24×24 | 8 | 14 | no | 3 | 12, 16 | 2 | steel + rust shards, 3 short sparks, thin grey puff |
| - | `smash-cardboard` | 24×24 | 8 | 14 | no | 3 | 12, 16 | 1 | light tan/cream flaps fluttering down, pale dust |
| - | `combat-melee-hit` | 12×12 | 6 | 14 | no | 3 | 6, 6 | 0 | flash burst + 6 sparks flying out in the screen plane; on a struck enemy |
| - | `combat-bullet-impact` | 10×10 | 6 | 14 | no | 3 | 5, 5 | 2 | tiny flash, 4 sparks, grey dust puff; where a hitscan ray ends or hits |
| - | `combat-muzzle-flash` | 10×10 | 4 | 20 | no | 3 | 5, 5 | 0 | radial 4-lobe flash, 3 frames then empty; at the muzzle |
| - | `poison-ball-glob` | 8×8 | 2 | 4 | yes | - | 4, 4 | 0 | the Bloater's poison ball: opaque toxic-green sludge glob, dark green outline; frame 0 is the `poison-ball` projectile sprite (`items/throwables/`) |
| - | `poison-ball-drip` | 8×8 | 6 | 12 | no | 3 | 4, 4 | 0 | sludge droplets shed along the ball's flight, shrink and break up |
| - | `poison-ball-splash` | 28×28 | 9 | 12 | no | - | 14, 22 | 2 | burst on landing: pale green flash, flung sludge droplets, translucent `toxic_gas` puff; empty 8 |
| - | `fireball-glob` | 8×8 | 2 | 4 | yes | - | 4, 4 | 0 | the Sand Golem's fireball: ragged emissive ball with a flame tongue, ember outline; frame 0 is the `fireball` projectile sprite (`items/throwables/`) |
| - | `fireball-trail` | 8×8 | 6 | 12 | no | 3 | 4, 4 | 0 | cinders shed along the ball's flight, cool to dark red, rise and break up |
| - | `fireball-burst` | 24×24 | 9 | 14 | no | - | 12, 18 | 1 | burst on landing: flash, low flames rolling out, flung sparks, a puff of soot; empty 8 |

(alpha levels = distinct translucent alphas in the sheet; 0 = fully opaque.)

---

## Changes from character-sprite-generator

The fork keeps the SDF shapes, the ray marcher, the cel bands, the pixeliser and the
expression language. It changes:

- **Non-directional output**: no down/right/up views or mirroring; the camera always looks
  north. One row per effect (`<effect>_<i>`), or one row per seeded variant
  (`<effect>_<variant>_<i>`).
- **One animation per model** (`animation:`), not an `animations:` map, and no required-sheets
  list.
- **Particles as data** (`emitters:`, `vfxgen/particles.py`): N seeded particles with spawn,
  life, vars, path, size and colour over life, wrapping round the loop period for looping
  effects. Static `parts` on bones are still available.
- **Noise** (`sdf.value_noise`, integer-hashed so it's deterministic): `rough` displaces a
  particle's surface, `breakup` tears it apart, `churn` scrolls it.
- **Emissive materials**: banded by N·V (core / body / rim), unaffected by the light.
- **Opacity**: per-material (per-band) `alpha`, plus `thin_alpha` (a thickness probe behind
  each hit) and `edge_alpha` caps; frames are RGBA rather than palette indices.
- **Per-effect outline**: the default is off; `render.outline` turns it on. Without an outline,
  selout keeps a shadow pixel as shadow instead of turning it into a near-black speck.
- **Tileable rendering** (`render.tile`), with a periodicity check.
- **Checks**: loops are verified (frame `n` == frame 0), one-shots must end empty,
  `edge_check` lets a model opt out of the frame-edge warning, and there is an alpha-level
  budget. `build` exits non-zero on any warning.
- **Fixed camera**: `scale` and `anchor` are pinned per model (no `auto` fit).
- **Culling**: particles whose projected bounds can't reach the frame are skipped. This is a
  pure speed-up with the same pixels.
- **File names**: `<W>x<H>-<effect>-sheet.png` with the real cell size; the atlas is `<effect>.json`.
- **Palette**: `palettes/apocalypse.yaml` is a verbatim copy of character-sprite-generator's (re-copy to
  sync, never edit). Effect ramps live in `palettes/vfx.yaml`, which `extends` it.
- **Previews**: on the game's ground tiles at 1× and 3×, plus trail and tiling previews.

---

## Repo layout

```
README.md               this file
CLAUDE.md               pointer for Claude sessions
requirements.txt
vfxgen/                 the engine (generic: never put effect-specific code here)
  sdf.py                distance-field shapes, blending, value noise
  expr.py               the expression language
  particles.py          emitters
  model.py              .model loader, materials, parts, scene per frame, the distance field
  render.py             camera, ray marching, cel/emissive shading, pixelising, alpha, tiling
  build.py              sheets, JSON, checks, previews
  cli.py                command line
palettes/apocalypse.yaml   copy of the shared game palette
palettes/vfx.yaml          effect ramps (extends apocalypse)
models/                 one .model per effect, named after the effect id
output/<effect>/        generated sheet, atlas and previews
```

## Troubleshooting

| symptom | fix |
|---|---|
| a cloud reads as a rock | make it translucent (`alpha`, `thin_alpha`, `edge_alpha`); lobes on the rim; wisps off the top |
| pixel noise inside a cloud | fewer, bigger particles; less `rough` |
| particles pop in or out | grow from 0 and shrink to 0 over life (`sin(pi*u)`, `min(1, 6*u)`) |
| `loop: frame n differs from frame 0` | a bone channel or var isn't periodic in `T`; particles always are |
| `one-shot: the last frame ... is not empty` | end every `spawn + life` before `(frames-1)/fps`, or raise `breakup` to 1 sooner |
| `touch the frame edge` | shrink or recentre the effect, or `edge_check: false` if it's meant to |
| `tile: the scene isn't periodic` | a part (not a particle) in a tiling model: only particles wrap |
| `var name False is not a name` | YAML read `off`/`on`/`yes`/`no` as a boolean; rename it |
| slow builds | `render.supersample: 4` while drafting; `strip` doesn't write the sheet |
