# Feature: vertical cliffs (a new ledge class)

You are extending Z-Day's **ledges**: the art and map-generation feature that makes the flat 2D
overworld read as raised ground. Version 1 (sloped banks, multi-level terraces, holes, stairs) is
shipped and approved. This task **adds** a second kind of ledge, the **vertical cliff**. Everything
in v1 must keep working and look exactly the same.

Read `AGENTS.md` (project rules), `tools/ledge-tile-generator/README.md` and the docblock at the
top of `tools/seed-map-generator/lib/plateaus.mjs` before you start.

---

## How you work on this task: preview first, ship only on sign-off

The human checks every look by eye, and the images are how bugs get caught before anything ships.
So work in rounds:

1. Render demo PNGs into `tools/ledge-tile-generator/output/`, at 1x and 3x (4x for sheets).
2. **Look at every image yourself first.** Zoom into seams, corners and the joins between cells, and
   fix what you find.
3. STOP and give the human the image paths, plus a short list of what each image shows and what you
   changed since the last round.
4. Iterate until the human explicitly signs off. Expect several rounds.

**Nothing goes into `src/assets/`, and the map generator isn't touched, until the human has signed
off on the tile sheet.** `--ship` is the import step: never run it before sign-off.

Previews must be **assembled from the cut 16×16 pieces**, placed exactly as the map generator will
place them, not just whole-scene renders. A whole render hides the bugs that matter: a cell whose
key draws two ways, a seam between pieces, a missing piece. v1 has this machinery already (see
"Previews" below). Extend it for cliffs.

### Checkpoints

1. **Proof of concept:** whole-scene renders of the cliff model (no keyed pieces yet). STOP for
   approval of the look.
2. **Pieces:** keyed pieces cut from the model, a full non-shipping build. Show the human:
   - `sheet-4x.png` (every piece, colliders in red);
   - patches assembled from the pieces: every height, corner and stair case, and cliffs meeting
     slopes.

   Iterate until the human signs off. STOP.
3. **Ship and map generation**, only after sign-off on checkpoint 2:
   - `--ship` the sheet into `src/assets`;
   - wire cliffs into the map generator, and add `verify-maps` checks;
   - generate into a **sandbox** directory (not `src/assets/maps`), render the chunks that got
     cliffs, and show them. STOP.
4. **Full generation** (coordinated, see "Other sessions"), `npm run build`, final report.

---

## Hard rules for this repo

- **Git:**
  - Never `git commit`, `git push`, `git stash`, `git reset`, `git checkout -- <file>`, or switch
    branches.
  - `git add` only files you created or changed. Never `git add -A` or `git add .`.
  - If something needs restoring, rebuild it from its generator. Don't use git to restore it.
- **Other sessions may be editing at the same time:**
  - Re-read a file right before you edit it, and make targeted edits.
  - Never rewrite shared files whole (`config.mjs`, `room.mjs`, `verify-maps.mjs`, READMEs).
  - Never revert changes you didn't make.
- **Maps:**
  - Maps are generated. Never hand-edit `src/assets/maps/*.json`.
  - The generator deletes and rewrites the whole folder.
- **Reference images** are style references only. Never copy them into `src/assets/`.
- **Build gates** (`npm run build` = `tsc && npm test && vite build`):
  - `noUnusedLocals`;
  - `src/__tests__/assetUsage.test.ts`: every file under `src/assets/` must be referenced, and any
    string that looks like an asset path must exist. A sheet `description` containing something
    like `foo.json` trips it, so describe files without paths.

---

## v1: what exists and how it works

### The idea
The world is flat. A plateau is just art plus colliders, and the game knows nothing about height.
The camera looks down at a 3/4 angle from the south:
- **South-facing faces** are seen fully: rocky banks with boulders.
- **East/west sides** are seen at an angle.
- **North-facing drops** face away, so they're drawn as **only the grass ending**: a frayed grass
  edge, never rock or brown. That's a fixed design rule.

### The tool: `tools/ledge-tile-generator/` (Python 3, numpy and pillow)

| File | Role |
|---|---|
| `heightfield.py` | the 3D model, described below |
| `outline.py` | shape rules, random shape families, cutting renders into keyed 16 px pieces, colliders |
| `generate-ledge-tiles.py` | palettes, hand-drawn stairs, sheet assembly, lock and slots, previews, `--ship` |
| `pieces.lock.json` | pins each edge piece's slot, which is its gid (see "Gids and the lock") |
| `ledges.keys.json` | edge piece keys for the map generator. Written by `--ship`, committed, never bundled. |
| `output/` | previews (not shipped) |

```bash
cd tools/ledge-tile-generator
python3 generate-ledge-tiles.py                                         # full build into output/ only (~7 min)
LEDGE_SHAPES=60 LEDGE_LEVEL_MAPS=60 python3 generate-ledge-tiles.py     # quick iteration (~1 min; defaults 1500/1200)
python3 generate-ledge-tiles.py --ship                                  # the import: writes the sheet into src/assets + the lock + keys
```

`--ship` writes:
- `src/assets/sprites/tiles/objects/static/16x16-ledges.png` and `ledges.json`;
- `tools/ledge-tile-generator/ledges.keys.json` and `pieces.lock.json`.

The game finds the sheet with no extra code: `TilesetSystem.ts` loads every object-sheet JSON in
that folder through an eager `import.meta.glob`, and maps list the sheet by name in `tilesets`.
Because that JSON is **bundled into the game**:
- it is written compact;
- it holds **no keys**;
- only the hand pieces and the named plain pieces carry a `description`.

**The 3D model** (`heightfield.py`):
- **Footprint:** a plateau's footprint is the cell mask's outline. Corners are rounded
  (`outline.round_corners`, `ROUND = 8` px), and south-facing edges are pushed down `FOOT = 14` px,
  so the face hangs in the row below the top.
- **Bank:** a bank runs from that outline up to the top, `HEIGHT = 10` screen px. Its steepness
  depends on which way it faces: `SLOPE_SOUTH`, `SLOPE_SIDE`, `SLOPE_NORTH`.
- **Boulders:** boulder domes sit on cell boundaries along south and side runs and at corners
  (`ROCK_SOUTH`, `ROCK_SIDE`). There are none on north edges, and none beside corners that face
  north.
- **Projection:** painter's projection, with screen = (x, y − z). Tones come from real normals
  against `LIGHT`.
- **Detail:** crevices between rocks and outlines (`O`). The south brow is ragged (`BROW_HANG`), and
  the grass hangs over the rock. North slopes are drawn as the top's grass (`NORTH_FACING`), with
  `NORTH_FRAY` clumps bulging past the edge. The cast shadow is `sh`, translucent.
- **Pixels** are colour **keys** (`t0/t1/t2` top grass, `p*` the dirt ground, `e0..e4` earth,
  `s0..s3` stone, `O` outline, `sh` shadow). `MATERIALS` maps keys to RGB, so a palette is a swap,
  not a redraw.

**Multi-level** (`level_heights`, `render_levels`, `draw_heights`):
- The input is a level map `{(x, y): level}`, with negative levels for holes.
- Level k is drawn as the single-level bank of the cells at k or above, lifted (k−1)·HEIGHT and
  shifted the same distance south, so each level stays on its own cells.
- Levels are counted up from the lowest. A hole is the ground round it raised, so its north rim is
  a cliff and its south rim a frayed edge.
- Each level must sit inside the one below on all eight sides (`level_problems`). That gives a
  terrace, or a **stacked cliff** where a level runs on to the row the level below hangs its face
  from.
- `MAX_RAISE = 3`, `MAX_DEPTH = 2`, `MAX_LEVELS = 6`.
- **Hole floors** are dirt. Edges belonging to a dirt surface are drawn in the dirt ground's colours.
  The map generator gives every hole floor cell the full dirt ground tile (`finishHoleFloors`), so
  pieces **paint nothing inside floor cells**. Anything painted there would sort over the player
  (see the depth rule below).

**Cutting into pieces** (`outline.py`):
- Each cell of a render is a candidate piece, keyed by its **5×5 neighbourhood**:
  - single level: `cell_key`, a 25-bit int;
  - multi-level: `level_key`, 25 letters, each cell's level relative to the window's minimum.
    Upper case is grass and lower case a hole's dirt floor.
- The pieces are enumerated by rendering many random shapes (`random_shape`, `random_level_map`)
  through `enumerate_pieces`, `enumerate_levels`, `add_shape` and `add_levels`.
- **The build fails if one key ever draws two ways.** That is a locality bug: a cell's pixels must
  depend only on its 5×5 window.
- The v1 fixes for locality:
  - geometry snapped to 1/64 px;
  - order-independent tie-breaking (nearest-edge ties, rock placement);
  - **no non-local post-passes**. A spike-trim pass had to be removed because of this.
- Keys whose cell draws nothing go in `emptyKeys` / `emptyLevelKeys`.

**Colliders** (`outline.cell_boxes`):
- One plain box per cell. It runs from **y = 0** down to the cell's lowest rock pixel.
- A cell with under `MIN_SOLID = 24` px of rock gets no box.

**Depth rule:** a tile whose box starts below y = 0 depth-sorts against actors (`getDepthBaseline`).
- Every ledge box starts at y = 0, so ledges never sort, **except**:
  - a pure north-edge cell, whose box starts at y = 1;
  - a cell holding only north-edge tufts, which gets a 1 px strip at y = 15.
- Those are **walk-behind**: a player north of them is drawn behind the edge.
- **Everything opaque in a walk-behind piece covers the player.** Keep such pieces to the tufts and
  outline only.

**Stairs** are drawn by hand (`stair_s`, `stair_s_cont`, `stair_side`, `rough_steps`, `fray`,
`trail_edge`):
- **Styles:** `stone` (towns) and `dirt` (the wilds, made of rough clods).
- **Facings:** south, east and west, never north.
- **Kerbs:** `KERB = 4`. A kerb is the border against the rock.
- **Replacement:** a stair replaces its cells' edge pieces outright.
- **Names:**
  - `stair-s-{w,mid,e}`, `stair-{e,w}-{n,mid,s}`, and the same with `dirt-` in front;
  - `dirt-stair-s-*-to-dirt` (dirt variants leading up to dirt);
  - `*-cont`: one extra row per level for a south stair climbing a stacked cliff;
  - `*-to-floor`: a south stair leading up to a hole's floor.
- Side stairs climb one level only.
- The hand pieces live in `PIECES`, in **append-only** order.

### Gids and the lock
- **Sheet layout:** `FIRSTGID = 8001`, `COLUMNS = 8`, `BLOCK = 1024` gids per material, and
  `MAX_TILES = 2048`. That reserves 8001–10048; the next sheet, `barriers`, starts at 10101.
- **Within a material's block:** stair pieces come first. Edge pieces start at `AUTO_BASE = 64`, in
  `pieces.lock.json` slot order.
- **Today:** one material (`grass-dirt`). About 730 of its 1024 slots are used.
- **Gids are append-only.** Maps store gids, so an existing piece must never change gid.
  `slot_edges` keeps every lock slot:
  - if an art change splits a slot's keys, the slot keeps the majority (or canonical) content and
    the rest get new slots;
  - a slot whose keys all now draw nothing is **retired**: kept as a blank tile, `"retired": true`;
  - new content gets new slots at the end;
  - only `--ship` writes the lock.
- Never delete the lock if any **committed** map stores ledge gids. Check
  `git show HEAD:src/assets/maps/<id>.json` for gids 8001–10048.
- **If cliffs could overflow the block**, plan where their gids go before you ship:
  - a second material block (9025–10048), or
  - a new sheet with its own `firstgid` in a free range. Check every sheet's `firstgid` in
    `tools/object-tile-generator/README.md` and `src/assets/sprites/tiles/objects/static/*.json`.

### Previews (`generate-ledge-tiles.py`)
- `output/patch-3x.png`: `test_patch()` and `compose()`. Every single-level turn and stair,
  assembled from the cut sheet exactly as the map generator places it.
- `output/levels-patch-3x.png`: `level_scene()` and `compose_levels()`. A three-level hill with a
  stacked cliff, and a two-deep hole, assembled from pieces.
- `output/sheet-4x.png`: every piece, colliders in red.
- The log line `stairs NOT exercised: [...]` lists stair pieces no patch uses. Add scenes so the new
  pieces are exercised.

### The map generator: `tools/seed-map-generator/` (Node)

**`lib/plateaus.mjs`** (all ledge logic):
- **Reads:** `ledges.json` (names and gids) and `tools/ledge-tile-generator/ledges.keys.json`.
- **Exports:**
  - `cellKey`, `levelKey`, `keyedCells`: these mirror `outline.py` exactly, so change both together;
  - `shapeProblems`, `levelProblems`: the shape rules, also mirrored;
  - `randomShape`, `rollLevels`, `growLevels`;
  - `placePlateaus`, `finishHoleFloors`.
- **Placement:**
  - each plateau rolls its levels once;
  - its shapes are grown and checked;
  - every cell's piece is looked up by level key (falling back to the binary key);
  - an attempt is dropped, never shipped with a hole, if the sheet lacks a key.
- **Stairs:** one per step between levels, placed by `stairCandidates` and `stairFootprint`. Each
  stair records its cells, approach, landing and front.
- **Ground:** grass round the plateau, a hole's floor as dirt (via `planStructureGround`).
- **Randomness:** an own rng stream (`seedSalt`).
- **Logging:** one line per map, e.g.
  `002_overworld: 2/2 plateau(s) — 3-level plateau (120 cells), 2-wide s 3-level dirt stair; … (attempts dropped: …)`.

**`lib/config.mjs`**, `CONFIG.plateaus`:
- top level: `material`, `seedSalt`, `attempts`, `positions`, `minCells`, `margin`, `approach`;
- per area type in `areas[AreaType.*]`:
  - `count`, `size {w, h}`, `parts`, `cutChance`;
  - `levels {height: weight}`, `holeChance`, `holeDepth`;
  - `facings`, `stairs.length`, `stairStyle` (`'dirt'` / `'stone'`).
- Right now that's FIELD, FOREST and TOWN.

**`lib/room.mjs`:**
- `placePlateaus` runs as **step 4b**, before walled compounds, so later passes respect plateaus.
- `finishHoleFloors` runs as **step 8a**, right after `generateGroundOverlay` and before the centre
  variants.
- `...plateaus.sheets` goes into the map's `tilesets`.

**`verify-maps.mjs`, "Plateaus" section:**
- ledge gids are exempt from the generic collider checks;
- every plateau or hole group has a stair;
- every stair faces S, E or W;
- per stair, using a pixel flood with the real colliders:
  - with every stair blocked, its landing and its approach never meet;
  - with the stairs open, the approach reaches the landing.

**`render-chunk.mjs <mapId> --shrink 1 --out <dir>`** renders a map to PNG, which is how you look at
real output.

Commands:
```bash
cd tools/seed-map-generator
node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs   # the full chain (writes src/assets/maps)
```

**Sandbox runs.** These never touch the real maps or race another session. Make temporary scripts in
`tools/seed-map-generator/` (relative imports need that) and delete them when done:
- `.sandbox-gen.mjs`:
  ```js
  import { CONFIG } from './lib/config.mjs';
  import { fileURLToPath } from 'url';
  CONFIG.outputDir = '/tmp/ledge/maps';
  process.argv[1] = fileURLToPath(new URL('./generate-maps.mjs', import.meta.url));
  await import('./generate-maps.mjs');
  ```
  Generation only runs when `argv[1]` names `generate-maps.mjs`, hence the override.
- `.sandbox-render.mjs`: a copy of `render-chunk.mjs` with
  `const MAPS_DIR = '/tmp/ledge/maps';`.
- `.sandbox-verify.mjs`: a copy of `verify-maps.mjs` with the same swap.

Create `/tmp/ledge/maps` first.

### Other sessions
Another Claude session may own full map generation and be editing `config.mjs`, `room.mjs`, props
and so on.
- Find out with `ListAgents` and message it (`SendMessage`).
- Don't run the real chain while it might be mid-run. Ask it to do **one** full generation that
  covers your change, or ask the human.
- The full chain deletes and rewrites `src/assets/maps/`. `world-minimap.json` goes missing mid-run,
  and `npm test` fails until `gen-minimap` finishes.

### v1 lessons (bugs we hit; don't repeat them)
- **Key collisions:** float noise, tie order, and any non-local pass. Keep every pixel a function of
  the 5×5 window.
- **Quick-run name collisions:** quick runs skip slots they never draw, so new slot names are
  numbered past every name the lock holds.
- **Ground edge tiles under a piece:** the ground overlay's edge tiles carry their own grass fray,
  and the ground sheets can't be changed. Fix seams **inline in the pieces** or by choosing the
  ground tile in the generator (`finishHoleFloors`), never by editing ground art.
- **Painted pixels in a walk-behind cell cover the player.** A hole's floor paint did exactly that
  until it moved to the ground.
- **Colliders:** colliders poking past the art were simplified to one box per cell.
- **North edges:** they must be only frayed grass that flows naturally, like the south brow. No
  brown lip.

---

## The new feature: vertical cliffs

The v1 ledges are **sloped** banks: an incline with low-poly boulders showing the angle. A
**vertical cliff** goes straight up and down and tiles vertically into walls of any height.

### Pieces (south-facing and side-facing walls only)
A cliff N levels high is a column of rows, top to bottom:
1. **Ledge edge** (always exactly one): the top of the cliff, with the same grass (or dirt) brow and
   ragged hang as v1.
2. **Wall filler** (zero or more): flat vertical rock in the same brown low-poly style as the v1
   rocks, but flatter, with no slope. It must tile seamlessly with itself and with the edge above.
3. **Ground bump** (optional, at most one, always the bottom row): a small rounded fillet where the
   wall meets the ground, so the base isn't a hard 90° corner.

Height N = edge + (N − 1 − b) walls + b bumps, with b ∈ {0, 1}. For example:
- N=1: edge
- N=2: edge + wall, or edge + bump
- N=3: edge + wall + bump, or edge + wall + wall

**North-facing walls get no cliff art.** They stay v1's frayed grass edge.

### Constraints
- **Corners:** convex and concave corners wrap round seamlessly, rounded and chunky like v1. No
  diagonals.
- **Cliffs meeting slopes:** cliffs and sloped ledges should be able to meet where one plateau, or
  two neighbours, use each. If they can't, say why and propose the rule.
- **Colliders and depth:** as in v1. One plain box per cell from y = 0, and the north-edge
  walk-behind rule is unchanged. A cliff face several rows tall is solid all the way down.
- **Locality:** pieces stay tileable, and a key never draws two ways. If a cliff needs to be in the
  key (cliff vs slope, or height), extend the key format the same way `level_key` extended
  `cell_key`. Keep old keys working, so already-placed maps stay valid.
- **Gids:** append-only through `pieces.lock.json`. Never renumber existing pieces; plan the block
  (see "Gids and the lock").
- **Stairs** must still work, including against a cliff face several rows tall. Use `-cont` rows or
  new pieces, and say which.
- **Palette** is a swap (grass top / dirt top), not a redraw.
- **v1 must stay pixel-identical** where no cliff is used. Compare `patch-3x.png` and
  `levels-patch-3x.png` against the shipped look before and after.

### Phase 1: proof of concept (checkpoint 1)
Render whole scenes (not keyed pieces yet) into `tools/ledge-tile-generator/output/` at 1x and 3x:
- cliffs 1, 2 and 3 high, with and without the ground bump;
- a south face and side walls, with convex and concave corners;
- a cliff next to a sloped ledge;
- a stair climbing a 2-high cliff.

STOP and give the human:
- the image paths;
- the piece list per height;
- how the cliff fits the 3D model: a new bank profile in `heights`/`bank`, a new level kind, or
  something else;
- what's unresolved.

### Phase 2: pieces and preview sheets (checkpoint 2, iterate)
- Cut keyed pieces from the cliff model. Add cliff shapes to the random families so enumeration
  covers every case the map generator can make.
- Extend `test_patch` / `level_scene` (or add a `cliff_scene` + compose) so the previews assemble
  from the pieces: every height, bump or no bump, corners, cliff–slope meetings, and stairs on
  cliffs.
- Keep the `NOT exercised` list empty for the new pieces.
- Full non-shipping build. Show `sheet-4x.png` and the assembled patches.
- Iterate until the human signs off. **No `--ship` yet.**

### Phase 3: ship and map generation (checkpoint 3), after sign-off only
1. Run `python3 generate-ledge-tiles.py --ship`. Then check:
   - the lock only grew (existing slots kept);
   - `git diff --stat` on the lock looks sane;
   - `npm test` passes.
2. Map generator:
   - mirror any key or shape-rule changes in `lib/plateaus.mjs`;
   - add cliff config to `CONFIG.plateaus` (which area types get cliffs, heights, bump chance);
   - place cliff stairs.
   - Keep edits to shared files targeted.
3. `verify-maps.mjs`: extend the Plateaus checks so cliffs are covered. Every cliff plateau is
   climbable only by its stairs, and no north-facing cliff art appears.
4. Sandbox generate and verify. Render the chunks that got cliffs (`.sandbox-render.mjs`), crop and
   zoom them, look at them, and show the human. STOP.

### Phase 4: finish
- Coordinate one full generation, then run `npm run build`.
- Delete the sandbox scripts.
- Update the ledge tool README, the seed-map-generator README (its `plateaus.mjs` row, pass table and
  verify bullet) and the `AGENTS.md` ledge line, if a rule changed.
- `git add` only your files.
- Report:
  - files touched;
  - gid range used;
  - plateau and cliff log lines;
  - verify result;
  - anything left open.
