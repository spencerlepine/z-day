 Feature: DEER (buck, child, doe)
 Non-Player-Character

 Sprite already created here: tools/character-sprite-generator/models/deer-{doe,buck,fawn}.model
 (models finished; sheets NOT built yet - see "Sprites: build and import" below)

  -> Similar to rodent/crow AI, it's completely passive
  -> does not react to zombies
  -> can react to player like crow, and enter a short "flee" mode, with realistic but simple path-finding away to random safe spot
  -> Wandering through the wild, spawns randomly in forest biomes
  -> Player can shoot and kill this too (like dog can die from grenade), deer can take ANY damage like an enemy, same system
  -> Deer has loot table to drop meat (don't need to finalize the loot table if there's not good items existing for it, just drop spam or some exsiting item for now)
  -> 8-directional sprite
    -> idle, walk, run, eat grass, death
  -> sound effects


---

## Sprites: build and import

The art work is done: three deer models are authored and tuned in `tools/character-sprite-generator`.
What's left is compute (a full render) and wiring the sheets into the game. Read
`tools/character-sprite-generator/README.md` (and its CLAUDE.md) before touching the generator.

### What exists (uncommitted as of 2026-10-03)

| file | what |
|---|---|
| `tools/character-sprite-generator/models/deer-doe.model` | the base: rig, materials, all five animations. Header has the readability notes |
| `tools/character-sprite-generator/models/deer-buck.model` | doe + small forked antlers (own `antler` group) + thicker neck. Same bones/animations |
| `tools/character-sprite-generator/models/deer-fawn.model` | doe at `scale: 8.6` (0.63x), head scale 1.95, warmer `fawn` coat, two rows of white spots |
| `tools/character-sprite-generator/palettes/apocalypse.yaml` | new ramps `deer_coat`, `deer_dark`, `deer_white`, `antler` |
| `tools/character-sprite-generator/spritegen/{build,model}.py` + README | new generic `output.required` key: the animations a full build warns about (deer use `[idle, walk, run, eat, death]` instead of the house `attack`) |

All three share: 32x32 frames, ground anchor `(16, 26)`, house outline, camera elevation 35,
and `output.eight_directions: true`. Rendered rows are `down, right, up, down_right, up_right`;
the game mirrors `right`/`down_right`/`up_right` for the three left facings
(`src/entities/Direction.ts`, `animationRow` + `applyDirectionalMirror`).

| sheet | frames per direction | fps | loop | notes |
|---|---|---|---|---|
| `32x32-idle-sheet` | down 4, right 12, up 4 (diagonals take the vertical's 4) | 6 | yes | breath, tail flick, ear swivel, glance |
| `32x32-walk-sheet` | 8 | 8 | yes | 4-beat walk, head nods |
| `32x32-run-sheet` | 8 | 12 | yes | bounding gallop, white tail flag up: the flee animation |
| `32x32-eat-sheet` | 12 | 6 | yes | head down, crop, tug, lift to chew. One loop = 2 s, ends head-up so it can cut to idle/run |
| `32x32-death-sheet` | 8 | 10 | no | topples onto its side, sinks into the ground; **last frame is empty** |

Sizes: the doe is life-size beside the Malinois (13.7 px/m, ~19 px nose to tail side-on); the
buck is the same plus ~2 px of antler; the fawn is ~12 px long.

### Step 1: build the sheets (the compute part)

Each model renders 208 frames at 8x8 supersampling. On this 2-core host that took **well over
20 min per model** (it got starved by other processes and was stopped unfinished), so run them
one at a time on an idle machine, or with more cores:

```bash
cd tools/character-sprite-generator
source .venv/bin/activate          # `python` is not on PATH here; the venv provides it
python -m spritegen build models/deer-doe.model
python -m spritegen build models/deer-buck.model
python -m spritegen build models/deer-fawn.model
```

Each must finish with **zero warnings** (no frame-edge warnings, no missing-animation
warning). `output/deer-*/preview/` currently holds draft images from tuning; the build
overwrites them.

### Step 2: verify before importing

Look at every `output/deer-<name>/preview/<anim>_strip.png` and `preview/sheets.png`, plus
`python -m spritegen preview models/deer-<name>.model` -> `rest.png` at 1x/3x. Expectations
and the parts that were **not** strip-checked yet:

- **Doe**: all five animations were strip-checked at draft quality (supersample 4), with no
  edge hits, *before* the ears were shortened. Re-check that the shorter ears look right in
  `idle` (ear swivel) and `death` (ears folded by `ear.roll`/`ear.yaw`, no stray ear pixel left
  above the sinking body).
- **Buck**: only the rest pose was checked. Check `death` (antlers must sink fully by frame 7;
  if a stray antler pixel survives, raise the last `down` values in its death `vars`) and
  `eat` (antlers must not clip the frame with the head down).
- **Fawn**: only the rest pose was checked. At 8.6 px/m the legs are near the 1.3 px minimum;
  check they don't flicker out in `walk`/`run`. The spots should stay visible on the flank.
- If a frame touches the edge: adjust that direction's `root.tx`/`root.ty` in the animation
  (see the doe's `death` for the per-direction pattern; a `down_right:` key overrides the
  diagonal's default mean of `down` and `right`).
- The three files share one `animations` block. **Tune it in the doe, then copy it into the
  buck and fawn** so all three stay in step.

When happy, commit `models/deer-*.model` together with `output/deer-*/` (generator rule), plus
the palette/engine/README changes. Note: a staged change to `tools/character-sprite-generator/.gitignore`
now ignores `output/` entirely, which contradicts that rule. Decide which wins: `git add -f
output/deer-*` or drop the outputs from the commit (the game copies live in `src/assets`).

### Step 3: import into the game

Follow the crow and dog layout (`src/entities/actors/CrowTypes.ts`, `DogTypes.ts`). A sprite
folder holds `<anim>.json` + the PNG its `meta.image` names, and the systems load
`` `${typeDef.sprite}${anim}.json` `` (see `CrowSystem.ts:144`, `RodentSystem.ts:146`).

```bash
for v in doe buck fawn; do
  dst=src/assets/sprites/characters/deer/$v; mkdir -p $dst
  for a in idle walk run eat death; do
    cp tools/character-sprite-generator/output/deer-$v/32x32-$a-sheet.png $dst/
    cp tools/character-sprite-generator/output/deer-$v/32x32-$a-sheet.json $dst/$a.json   # meta.image already = 32x32-$a-sheet.png
  done
done
```

Then, in code:

- `DeerTypes.ts`: `DeerType { DOE, BUCK, FAWN }` -> `sprite: '/sprites/characters/deer/<v>/'`,
  `DeerAnim { IDLE, WALK, RUN, EAT, DEATH }`, frame durations from the fps above (idle 1/6,
  walk 1/8, run 1/12, eat 1/6, death 1/10), spawn weights (e.g. doe-heavy, fawns near a doe).
  Hitbox: measure on the 32x32 cell around anchor (16, 26), like the crow's comment does.
- **Eight-way facing.** `Direction.ts` says AI facings are four-way (`facingFromVelocity`) and
  only the player has diagonal art. The deer has diagonal rows, so it is the second type
  allowed an eight-way facing: snap its velocity to the nearest 45 degrees (the existing
  octant helper next to `facing8FromVector`) and update that file's header to say deer have
  diagonal art too. Mirror left facings with `animationRow` + `applyDirectionalMirror`.
- Death plays once and ends on an empty frame: drop loot and remove the entity after it
  (or hold the last frame), don't loop it.
- `eat` is a looping idle variant: play it during wander pauses; any startle cuts straight to
  `run` (the loop ends head-up, so cutting at a loop boundary looks cleanest).
- Sounds: put files under `src/assets/sfx/voice/deer/` with a `<name>-license.txt` sidecar
  beside each one (title, author, license + URL, source URL, changes), like
  `sfx/voice/crow/`. Anything not CC0 also gets a line in `src/ui/screens/CreditsScreenUI.ts`.
  Suggested set: snort/blow (startle), hoof thumps (flee), a bleat (fawn), a hit/death bleat.
- Import the art in the **same change** as the code that loads it: there is an asset-usage
  test, and unreferenced PNG/JSON files will fail it.
- Tests: mirror `src/__tests__/crow.test.ts` / `aiConfig.test.ts` for the new type.

