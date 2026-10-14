# sprites

A pipeline that turns a small 3D model (written as a text file) into the 16-bit pixel-art
sprite sheets the game loads: idle, walk, run, attack and death, in the down, right and up
directions, with JSON frame maps.

| idle | run | attack (bite) | death |
|---|---|---|---|
| ![](output/malinois/preview/idle.gif) | ![](output/malinois/preview/run.gif) | ![](output/malinois/preview/attack.gif) | ![](output/malinois/preview/death.gif) |

![turntable](output/malinois/preview/turntable.gif)

Because every frame is a snapshot of a real 3D model, all directions stay consistent,
any angle is available, and changing the character (a bigger head, a helmet, a slower walk)
means editing a number and rebuilding, not redrawing 86 frames.

```
models/<name>.model  ──►  python -m spritegen build  ──►  output/<name>/16x16-idle-sheet.png  + .json
   (3D shapes, bones,                                      output/<name>/16x16-walk-sheet.png   + .json
                                                           output/<name>/16x16-run-sheet.png    + .json
    colours, animations)                                   output/<name>/16x16-attack-sheet.png + .json
                                                           output/<name>/16x16-death-sheet.png  + .json
                                                           output/<name>/preview/*.gif, *_strip.png
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v1`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 -m spritegen build models/<name>.model --preview-only [--anims walk]
python3 -m spritegen preview models/<name>.model --preview-only
```

---

## Quick start

```bash
pip install -r requirements.txt               # numpy, pillow, pyyaml
python -m spritegen build models/malinois.model
```

Takes about 2–3 minutes on two cores (each 24×24 frame is ray-marched at 8×8 samples per pixel).

---

## Making a new character (start here)

This is the procedure to follow for a request like *"generate a model of a slow walking
zombie and output the sheets"*. Do every step; look at every image you produce.

1. **Read this whole README**, the [art style](#art-style) section in particular, and
   `palettes/apocalypse.yaml` (the shared colours).
2. **Pick a starting file.** Four legs → copy `models/malinois.model`. Two legs → copy
   `models/player.model` and delete its `render` block (it turns inner lines off). Save it as
   `models/<name>.model` (lowercase, no spaces) and set `name: <name>`.
3. **Build the rest pose.** Edit bones and parts until the silhouette is right, then run
   ```bash
   python -m spritegen preview models/<name>.model
   ```
   and open `output/<name>/preview/rest.png` (the three directions at 8×, then at 3× and 1×),
   `model.png` (the smooth 3D model) and `turntable.gif`. Judge it at **1× and 3×**: that is
   what players see. Apply the [readability rules](#readability-rules-learned-the-hard-way).
   Give the character the gear and colours the request implies. A zombie scientist gets a
   stained lab coat (`lab_coat`, `blood`) and `zombie_skin`; a 1990s soldier gets `woodland_*`
   or `desert_tan` camo, `olive_drab` webbing and boots.
4. **Fix the size.** While `camera.scale` is `auto`, the build fits the character to the
   frame. Decide how big it should be next to the other characters, then pin `scale` and
   `anchor` to the numbers `preview` prints, so later edits don't resize the sprite. For
   reference, the Malinois is 18.24 px/m in a 24×24 frame.
5. **Animate** the five sheets the game needs (see [required sheets](#required-sheets)).
   Work on one at a time, rendering the frames as a still you can read:
   ```bash
   python -m spritegen strip models/<name>.model run      # -> output/<name>/preview/run_strip.png
   python -m spritegen frame models/<name>.model --anim attack --dir right --frame 2 --zoom 16
   ```
   Interpret the request in the animation: "slow walking zombie" means a slow, lurching
   `walk` (dragging foot, arms forward), and a `run` that is a faster lurch, not a sprint.
   `walk` and `run` are separate on purpose: the game plays `walk` for ambling (a wander) and
   `run` for committed movement (a chase), and a gallop slowed down to walking pace looks wrong.
6. **Build everything**:
   ```bash
   python -m spritegen build models/<name>.model
   ```
   It must finish with **no warnings**: none about frames touching the edge, and none about a
   required animation being missing. Then open every
   `output/<name>/preview/<anim>_strip.png` and `preview/sheets.png`.
7. **Check the output**: five PNGs + five JSONs in `output/<name>/`, frame names
   `<anim>_<dir>_<i>`, the layout described under [output format](#output-format).
8. **Commit** `models/<name>.model` and `output/<name>/` (previews included).

### Variants (gear, outfits, damage)

For "the same character but with X" (e.g. `malinois-vest`), copy the model to
`models/<name>-<variant>.model`, change `name`, and **add** parts. Don't touch the bones,
camera or animations, so every frame lines up with the original's. Put gear in its own
`k: 0` group so it has a hard edge against fur or skin, give it a darker trim or strap colour
so it reads at 24 px, and recheck the death animation's last frame: bulkier gear may need a
deeper sink to vanish completely.

### Required sheets

These are the game's conventions. Every character uses the same names and counts unless the
request says otherwise. `build` warns when a full build is missing one (`REQUIRED_ANIMS` in
`spritegen/build.py`). A character the game drives with a different set (wildlife that grazes
instead of attacking) lists its own in `output.required`, e.g. the deer's
`[idle, walk, run, eat, death]`. The engine mirrors `right` to get `left`, so there is no left sheet.

| sheet | down | right | up | fps | loop | notes |
|---|---|---|---|---|---|---|
| `16x16-idle-sheet` | 4 | 12 | 4 | 6 | yes | counts fixed by the game's spec; use the 12 right frames for 3 breaths plus small life (tail, ear flick, glance) |
| `16x16-walk-sheet` | 8 | 8 | 8 | 8 | yes | one full slow stride cycle; small steps, level body. Quadrupeds use a 4-beat walk (each leg a quarter cycle apart) |
| `16x16-run-sheet` | 8 | 8 | 8 | 12 | yes | one full stride cycle |
| `16x16-attack-sheet` | 6 | 6 | 6 | 12 | no | wind-up, strike (contact on frame 2–3), recover |
| `16x16-death-sheet` | 8 | 8 | 8 | 10 | no | fall over, then **sink into the ground** (no opacity fade); last frame is empty |

Frames are 24×24 even though the files say `16x16` (the game's naming). Both the frame size
(`frame`) and the file name (`output.sheet_name`) are settings in the model file.

#### The player is different

`models/player.model` is the player character, and it departs from the table above in four ways.
`PlayerSystem` loads seven animation sets, not four:

| extra sheet | down | right | up | fps | loop | notes |
|---|---|---|---|---|---|---|
| `32x32-interact-sheet` | 4 | 4 | 4 | 10 | no | both hands out to a door, a crate, a dog. Reach, press, settle |
| `32x32-roll-sheet` | 7 | 7 | 7 | 12 | no | the dive-roll; see the `roll` animation's comments for how the tumble is built |
| `32x32-mounted-sheet` | 8 | 8 | 8 | 10 | yes | idle while manning a mounted gun: fists up and forward on the grips, idle's breathing. Generic, so it suits every gun |

Its counts are set by game code rather than this table: walk and run are 8 frames at 16 fps
(`PLAYER_WALK_GAIT` / `PLAYER_RUN_GAIT` carry that `frameDuration`), idle 8, mounted 8, attack 6 and
interact 4 play at the game's fixed 0.1 s/frame, and the roll's 7 frames are pinned by
`PLAYER_ROLL_DURATION`. The model's header lists which constant goes with which sheet.

It is **32×32**, because the roll's dive frame is wider than the character is tall, but the
figure is a 16 px chibi (8 px head). It has the house outline but **no inner lines**
(`render.inner_lines: none`): on a round 8 px head, selout turns the chin's shadow into a black
bar. It once dropped the outline too, and blended into the ground beside the outlined world, so
it was put back around the figure at the same scale (`.dev/assets/sprites/player-sprite-study/`
compares five variants in game). And it is the one
character with **eight directions** (`output.eight_directions`, below); everything else is
four-way, and the game never asks a four-way sheet for a diagonal.

#### Eight directions

`output.eight_directions: true` adds two rendered views, `down_right` (yaw -45°) and
`up_right` (+45°), as two more rows in every sheet (`walk_down_right_0`…). As with `left`, the
game mirrors them for `down_left` and `up_left`, so five directions are rendered for eight
facings. An animation needs no edit to gain them:

- a per-direction map (`root.tx: {right: …, down: …}`) that doesn't name a diagonal gives it the
  **mean of its two neighbours** (`down_right` = `down` and `right`), a neighbour left out of
  the map counting as rest;
- per-direction frame counts that don't name a diagonal take the vertical neighbour's;
- expressions get `side_on` - 1 for `right`, 0.5 on a diagonal, 0 for `down`/`up` - for
  anything written as `dir == 'right'`, so a diagonal can sit halfway (`0.45 + 0.55*side_on`).

Turning it on for an existing character doesn't mean re-rendering what's already approved:
`build --dirs down_right,up_right` renders only those rows and repacks every other direction
from the sheets already in `output/<name>/`, pixel for pixel. It refuses if a kept row is
missing or has a different frame count.

---

## Art style

The game brief:

- 1990s post-apocalyptic survival horror; gritty urban decay; gothic tone; rain; dark/grey world.
- Settings: military base, forest, underground. Enemies include scientist zombies; giant oozing
  tentacles grow through the base.
- **3/4 top-down (oblique axonometric) perspective**, 16-bit pixel art (*Zelda: A Link to the
  Past*, *Stardew Valley*).
- **Limited gothic apocalypse palette**: muted earth tones, rust, olive drab, faded fabrics, worn
  blacks. Colours come from `palettes/apocalypse.yaml`. Add new ramps there, never ad-hoc.
- **Thick solid outlines, flat cel shading, no gradients or dithering.**
- 1990s military gear: olive drab, desert tan, woodland camo, period-accurate equipment.

How the renderer enforces it (all characters share these, so don't change them per model):

- Camera: orthographic, tilted **35°** above the horizon, looking north. Down = facing the camera.
- Light: fixed in screen space, from the upper left and slightly in front, so every
  direction is lit the same way.
- Shading: each material has a 3-colour ramp (shadow, base, highlight), picked by N·L thresholds.
  No blending between them.
- 1 px outline in the warm near-black `outline` colour around the silhouette (`render.outline`;
  `false` drops it), plus darker "selout"
  lines where a nearer part overlaps a farther one (a leg in front of the body).
- Parts marked `far_shade` (limbs) drop one shade when they're on the far side of the body,
  the classic sprite depth cue.

### Readability rules (learned the hard way)

What made the Malinois read at 24 px:

- **Chunky proportions.** A real-proportioned dog was a stick 5 px wide from the front. Fixes:
  `stylize: [0.9, 1.3, 1.0]` (shorter, 30 % wider) and the head bone at `scale: 1.35`. For
  humanoids, use a head about ¼ of the total height.
- **Big, contrasting signature features.** Black ears and mask on a fawn head. When the whole
  head was dark it became a smudge; a fawn forehead between black ears fixed it.
- **Nothing thinner than ~1.3 px.** At 18 px/m that's a radius of about 0.035 m. Thinner
  parts flicker in and out. Small must-see details (eyes, nose, open mouth) get a material
  `priority` > 1 so they win their pixel.
- **Hidden-until-needed parts.** The red mouth sits inside the muzzle and jaw, so it only
  shows when the jaw opens. Check with `rest.png` that it's invisible at rest.
- **Upright parts tip backward with + pitch** (ears, raised arms). Hanging parts swing
  forward with + pitch (legs). See [channels](#channels). Getting this backwards made the
  ears point forward and stick out of the frame.
- **Keep ears and limbs visible head-on.** Ears flattened straight back vanish in the down
  view, so also `roll` them outward ("airplane ears").
- **Frame budget.** A 24×24 frame has 22 px of usable space after the outline. The up/down
  views of a long animal use all of it. Lunges, strides and falls need:
  smaller motion in the foreshortened views (a per-direction `amp` variable), framing
  offsets (`root.tx`/`root.ty` per direction), or a smaller `scale` (`fit` every animation).
  The build warns when a frame touches the edge. Treat that as an error.
- **Death falls must stay compact.** A lying body is as long as the character is tall.
  Roll animals onto their side and recentre them with `root.ty`. Have humanoids crumple to
  their knees rather than fall flat.

---

## How it works

1. **Model**: shapes defined by signed distance fields (ellipsoids, tapered capsules, rounded
   boxes), smoothly blended in groups and attached to a bone hierarchy.
2. **Pose**: each frame evaluates the animation's channel expressions into per-bone
   rotation/translation/scale, and walks the hierarchy (`spritegen/model.py`).
3. **Camera**: an orthographic ray per sub-pixel (8×8 per output pixel) is marched into the
   posed model, rotated to face down/right/up (`spritegen/render.py`).
4. **Shade**: surface normal · screen-space light → 3 bands → the material's ramp; region
   rules paint markings; far-side limbs darken.
5. **Pixelise**: a pixel is filled if ≥ 38 % of its samples hit; its colour is the
   priority-weighted majority. Then the outline and inner lines are added.
6. **Pack**: frames go row-major, 4 per row, directions in order down → right → up; the PNG
   and JSON are written, plus previews (`spritegen/build.py`).

Everything is deterministic: same model file → same pixels.

---

## Model file reference

A `.model` file is YAML. Units are metres.

**Authoring space**: `+x` = the way the character faces, `+y` = the character's **left**,
`+z` = up. The origin is on the ground under the character's centre, the point it turns around
and the sprite's anchor. Feet touch `z = 0`.

### Top level

| key | meaning |
|---|---|
| `name` | output folder name (`output/<name>/`) |
| `description` | free text |
| `palette` | palette file in `palettes/` (without `.yaml`) |
| `include` | optional model file (relative path) this one builds on: its keys are merged underneath, dicts key by key, so a variant can repaint a few `materials` and nothing else (mounted-weapons' `mounted-tank-turret-tan.model`) |
| `outline` | optional `[r, g, b]` to override the palette's outline colour |
| `frame` | `[w, h]` pixels per frame (default `[24, 24]`) |
| `stylize` | `[sx, sy, sz]` stretch applied to the whole model before posing, e.g. `[0.9, 1.3, 1.0]` |
| `camera` | `elevation` (35), `scale` (px per metre or `auto`), `anchor` (`[x, y]` px or `auto`), `fit` (animations that `auto` must fit) |
| `render` | renderer settings, see below (defaults are the house style) |
| `output` | `dir` (`output/{name}`), `sheet_name` (`16x16-{anim}-sheet`), `columns` (4), `directions` (`[down, right, up]`), `eight_directions` (`false`; see [Eight directions](#eight-directions)), `required` (the animations a full build warns about; default idle, walk, run, attack, death) |
| `materials`, `groups`, `bones`, `parts`, `animations` | below |

Unknown top-level keys are ignored, so `x-something: &anchor ...` can hold YAML anchors
for reuse (the Malinois shares its coat markings this way).

### Materials

```yaml
materials:
  coat:  {ramp: fawn}                      # named ramp from the palette
  rust2: {ramp: [[92,44,28], [128,64,38], [158,92,56]]}   # inline ramp (prefer adding to the palette)
  eye:   {color: eye_amber, priority: 4}   # single flat colour; priority wins tiny details their pixel
```

### Groups

Parts in the same group blend smoothly into each other (`k` = blend radius in metres; 0 = hard
edge). Groups then combine in the order listed: the first is the base (usually `body`), and
each later group blends into everything before it with its `join` radius.

```yaml
groups:
  body: {k: 0.08}
  head: {k: 0.035, join: 0.045}
  leg:  {k: 0.0,   join: 0.045}
```

Put parts that must stay crisp (eyes, mouth, a jaw that opens) in their own `k: 0` group so they
don't web together.

### Bones

```yaml
bones:
  - {name: root, pivot: [0, 0, 0]}
  - {name: head, parent: neck, pivot: [0.29, 0, 0.70], scale: 1.35}
  - {name: fl,   parent: spine_front, pivot: [0.16, 0.075, 0.42], mirror: true}
```

- `pivot`: the joint position in authoring space. Rotations happen around it.
- `parent` must appear earlier in the list. `root` (no parent) moves the whole character.
- `scale`: a uniform scale around the pivot, inherited by the children. Use it for
  stylisation, like a big head.
- `mirror: true` creates `<name>_l` (as written, on the left / `+y` side) and `<name>_r`
  (y flipped). Children of a mirrored bone are mirrored too.

### Parts

```yaml
parts:
  - name: chest
    bone: spine_front          # rides on this bone
    group: body                # blend group (default: body)
    mat: fawn                  # base material
    regions:                   # optional markings, later rules win
      - {where: "(z > 0.548) & (x < 0.24)", mat: saddle}
    ellipsoid: {c: [0.16, 0, 0.45], r: [0.15, 0.13, 0.15]}
```

Exactly one shape per part:

| shape | fields |
|---|---|
| `ellipsoid` | `c` centre, `r` radii (axis aligned; add `rot`) |
| `cone` | tapered capsule from `a` (radius `r1`) to `b` (radius `r2`) |
| `box` | `c` centre, `half` half-extents, `radius` corner rounding (add `rot`) |

Optional fields:

- `rot: [pitch, yaw, roll]`: rotate an ellipsoid or box around its centre.
- `squash: {center: [...], scale: [sx, sy, sz]}`: flatten any shape. The Malinois ears are
  cones squashed to `0.85` front to back.
- `mirror: true`: left + right copies (`_l`, `_r`). On a mirrored bone the copies attach to
  the matching side; on an unmirrored bone (eyes on the head) both attach to it.
- `far_shade: true`: one shade darker when on the far side of the body (use on limbs).
- `op: subtract`: carve this shape out of its group (sockets, mouths, holes).
- `regions`: `where` is a numpy expression in the part's **authoring** coordinates, so
  markings stick to the body as it moves. Use `x`, `y`, `z`, `&`, `|`, `~`, parentheses,
  `abs`, `sqrt`, `minimum`, `maximum`. Mirrored parts are evaluated as their left-side
  original, so write the rule once.

### Animations

```yaml
animations:
  run:
    fps: 12
    loop: true
    frames: 8                          # or {down: 4, right: 12, up: 4}
    vars:                              # evaluated in order, usable by later vars/channels
      ph: "tau*f/8"
      amp: "1.0 if dir == 'right' else 0.65"
    pivots:                            # optional per-animation pivot override
      root: [0, 0.13, 0]
    channels:
      fl_l.pitch: "34*amp*sin(ph)"     # one side
      ear.pitch: 16                    # mirrored base name = both sides (yaw/roll/ty mirrored)
      root.tx: {right: -0.03, down: -0.03, up: 0.03}   # per-direction values
```

A channel value is a number, an expression string, or a `{down:, right:, up:}` map
(directions left out keep the rest value).

#### Channels

| channel | unit | positive means |
|---|---|---|
| `pitch` | degrees | +x end tips **up**: nose up; a hanging leg swings **forward**; an upright ear/arm tips **backward**; a jaw pointing forward opens with **negative** pitch |
| `yaw` | degrees | turn toward +y (the character's left) |
| `roll` | degrees | lean toward +y (left). Mirrored channels flip it, so `ear.roll: 16` spreads both ears outward |
| `tx`, `ty`, `tz` | metres | move along the parent's x / y / z |
| `scale` | factor | uniform scale around the pivot, inherited by children |
| `swell` | factor | uniform scale of this bone's own parts only (breathing chest) |

#### Expression variables and helpers

`f` frame index · `n` frames in this direction · `t = f/n` · `dir` (`"down"`, `"right"`, `"up"`, and with
eight directions `"down_right"`, `"up_right"`) · `side_on` (1 right, 0.5 diagonal, 0 down/up) ·
`fps` · your `vars`.

`sin cos tan abs min max sqrt exp pi tau radians degrees`,
`clamp(x, a=0, b=1)`, `smooth(x)` (smoothstep), `lerp(a, b, t)`,
`seq(f, [v0, v1, ...])` (one value per frame, the easiest way to hand-key poses),
`keys(x, [[t0, v0], [t1, v1], ...])` (eased keyframes), `tri(x)` (triangle wave),
`between(x, a, b)` (1 if a ≤ x < b), and Python's `a if cond else b`.

Patterns used by the Malinois:

- Breathing: `spine_front.swell: "1 + 0.04*breath"` with `breath: "0.5 - 0.5*cos(tau*f/4)"`.
- Walk: each leg on `sin(phase - k*tau/4)` (LH, LF, RH, RF), a lower leg tucked on
  `max(0, cos(...))` only while it swings forward, and a barely-moving body.
- Gallop: legs on `sin(phase)`, lower legs fold on `max(0, cos(phase))`, spine flex and body bob.
- Bite: `seq(...)` per channel; contact frame has the jaw shut and the head furthest forward.
- Death: `root.roll` around a side pivot, recentred with `root.ty`, then `root.tz` negative so
  the ground clip swallows the body; the final frame is empty.

### Render settings (defaults = house style)

```yaml
render:
  supersample: 8         # samples per pixel side; 4 is fine for quick drafts
  coverage: 0.38         # fill a pixel when this fraction is covered
  outline: true          # the 1 px silhouette outline; false = the shape's own edge is the edge
  inner_lines: selout    # selout | black | none
  depth_jump: 0.12       # metres of depth step that draws an inner line
  light: [-0.45, 0.65, 0.62]   # screen space: right, up, toward viewer
  bands: [0.05, 0.72]    # N.L thresholds for shadow / highlight
  ground_clip: true      # nothing renders below z = 0
  far_shade: 0.03        # depth behind the body that triggers far_shade
  reach: 2.5             # metres from the origin toward the camera that rays start (and as far behind
                         # that they stop): anything farther out is clipped. Raise it for big props
                         # (the tank turret's barrel needs 6)
```

`outline: false` is for a character whose art needs every pixel more than it needs the house
outline (no character uses it now: the player tried it and blended into the ground). The outline is drawn *outside* the filled shape, so a frame that has one
must keep its art a pixel in from each edge; with it off, the frame-edge check lets the art use
the border too, and the freed pixels go to the art (pinned `scale` up). Pair it with
`inner_lines: none`: selout darkens a shadow pixel to the outline colour, and with no border
those become isolated black specks. Without either, parts separate by value alone, so lean on
contrasting materials (pale skin against a dark vest). The game's ground is green, so a green
character with no outline needs the value contrast even more.

---

## CLI

```bash
python -m spritegen build   models/<name>.model [--anims idle,run] [--workers N] [--no-preview]
                            [--dirs down_right,up_right]   # render only these, keep the rest
python -m spritegen preview models/<name>.model            # rest.png, model.png, turntable.gif
python -m spritegen strip   models/<name>.model <anim>     # all frames of one animation, zoomed
python -m spritegen frame   models/<name>.model --anim death --dir up --frame 3 --zoom 16
python -m spritegen frame   models/<name>.model --yaw 45   # any angle (0 = right, -90 = down)
```

---

## Output format

`output/<name>/16x16-<anim>-sheet.png` is an RGBA PNG with a transparent background. Frames
are packed row-major, `columns` (4) per row, directions in the order down, right, up. The
matching `.json`:

```json
{
  "frames": {
    "idle_down_0": { "frame": { "x": 0, "y": 0, "w": 24, "h": 24 } },
    "idle_down_1": { "frame": { "x": 24, "y": 0, "w": 24, "h": 24 } },
    ...
    "idle_up_3": { "frame": { "x": 72, "y": 96, "w": 24, "h": 24 } }
  },
  "animations": {
    "idle_down": ["idle_down_0", "idle_down_1", "idle_down_2", "idle_down_3"],
    ...
  },
  "meta": {
    "image": "16x16-idle-sheet.png",
    "size": { "w": 96, "h": 120 },
    "scale": 1,
    "fps": 6,
    "loop": true
  }
}
```

`frames` and `meta.image/size/scale` match the game's original hand-written spec exactly.
`animations` (Pixi/Phaser style frame lists) and `meta.fps/loop` are extras a loader can ignore.
The character's ground point is the same pixel in every frame of every sheet (`camera.anchor`,
12, 20.25 for the Malinois), so the sprite never jumps when switching animations.

`output/<name>/preview/` holds the animated GIFs (all directions side by side), the
`*_strip.png` stills, `sheets.png`, `rest.png`, `model.png` and `turntable.gif`. They're for
humans and are not loaded by the game.

---

## Repo layout

```
README.md                 this file: the instructions
CLAUDE.md                 pointer for Claude sessions
requirements.txt
spritegen/                the engine (generic: never put character-specific code here)
  sdf.py                  distance-field shapes and blending
  model.py                .model loader, bones, posing, expressions
  render.py               camera, ray marching, cel shading, pixelising, outlines
  build.py                sheets, JSON, previews
  cli.py                  command line
palettes/apocalypse.yaml  the shared game palette
models/                   one .model per character
output/<name>/            generated sheets, JSON and previews
```

Mounted guns, sentries and the tank and humvee hulls are a separate tool,
`.claude/tools/art/characters/mounted-weapons` (its own `models/`, `scripts/` and `output/`), rendered
through this engine. A relative `output.dir` resolves against the folder holding the model's `models/`.

## Troubleshooting

| symptom | fix |
|---|---|
| `touch the frame edge` warning | the pose leaves the frame: reduce motion in that direction, offset `root.tx/ty` for that direction, or set `camera.scale: auto` with the animation in `camera.fit` |
| a part flickers or vanishes at 1× | make it thicker (≥ ~1.3 px), or give its material `priority` |
| face or head is a dark smudge | more contrast between neighbouring materials; bigger head (`scale` on the head bone) |
| two parts web together | put one in a separate group with `k: 0` |
| a limb bends the wrong way | check the [pitch sign](#channels) for that part's orientation |
| `unknown bone 'x_l_lower'` | mirrored names get the side **appended**: `fl_lower_l` |
| slow builds | `--anims` to build one sheet, `render.supersample: 4` while drafting |
