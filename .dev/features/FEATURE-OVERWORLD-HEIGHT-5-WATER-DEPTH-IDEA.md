# Feature: water ledges (sunken water with a visible bank)

You are extending Z-Day's **ledges**: the art and map-generation feature that makes the flat 2D
overworld read as raised ground. Version 1 (sloped banks, multi-level terraces, holes, stairs) and
**vertical cliffs** are shipped and approved. This task **adds** sunken water: water whose surface
sits below the ground round it, behind a visible bank. Everything that exists must keep working and
look exactly the same.

**Assume the vertical-cliff feature is already implemented.** Read how it actually landed, in the
code and in `tools/ledge-tile-generator/README.md`, before you design anything. The cliff summary
below is the plan it was built from, and the code wins where they differ.

Read `AGENTS.md` (project rules), `tools/ledge-tile-generator/README.md`, the docblock at the top of
`tools/seed-map-generator/lib/plateaus.mjs` and `tools/ground-tile-generator/README.md` before you start.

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
"Previews" below). Extend it for water banks.

### Checkpoints

1. **Proof of concept:** whole-scene renders (no keyed pieces yet). STOP for approval of the look.
2. **Pieces:** keyed bank and edge pieces cut from the model, a full non-shipping build. Show the
   human `sheet-4x.png` (colliders in red) and patches assembled from the pieces over the **real
   water tiles**: every shore, corner, depth and shore material. Iterate until the human signs off.
   STOP.
3. **Ship and map generation**, only after sign-off on checkpoint 2:
   - `--ship` the sheet (and any new ground sheet) into `src/assets`;
   - wire sunken water into the map generator, and add `verify-maps` checks;
   - generate into a **sandbox** directory, render the chunks that got sunken water, and show them.
     STOP.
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

## What exists and how it works (v1 ledges; cliffs and water below)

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
- **At v1:** one material (`grass-dirt`), about 730 of its 1024 slots used. Cliffs have added more
  since, so check the lock.
- **Gids are append-only.** Maps store gids, so an existing piece must never change gid.
  `slot_edges` keeps every lock slot:
  - if an art change splits a slot's keys, the slot keeps the majority (or canonical) content and
    the rest get new slots;
  - a slot whose keys all now draw nothing is **retired**: kept as a blank tile, `"retired": true`;
  - new content gets new slots at the end;
  - only `--ship` writes the lock.
- Never delete the lock if any **committed** map stores ledge gids. Check
  `git show HEAD:src/assets/maps/<id>.json` for gids 8001–10048.
- **If new pieces could overflow the block** (cliffs may already have taken more room), plan where
  their gids go before you ship:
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

### Vertical cliffs (already implemented; check the code)
A second ledge class. A **vertical cliff** goes straight up and down instead of sloping. A cliff N
levels high is a column of rows, top to bottom:
1. a **ledge edge** (exactly one): the grass or dirt brow and hang, as v1;
2. zero or more **wall fillers**: flat vertical brown low-poly rock that tiles with itself;
3. an optional **ground bump** (at most one, at the bottom): a rounded fillet where wall meets ground.

So N = edge + (N − 1 − b) walls + b bumps, with b ∈ {0, 1}. North-facing walls get no cliff art.
They stay the frayed grass edge. Corners wrap round seamlessly, colliders follow the v1 rules, and
stairs climb cliffs.

Before you design anything, find out:
- how cliffs are keyed;
- where their pieces live (material block or sheet, gid range);
- how `plateaus.mjs` and `CONFIG.plateaus` place them;
- what `verify-maps` checks.

### Water today
- **The sheet:** the `water` ground sheet, `src/assets/sprites/tiles/ground/16x16-water.png`. Its
  entry in `src/assets/sprites/tiles/ground/tilesets.json` has `firstgid` 1061, `liquid`,
  `colliders` and `animations`, with frames in `16x16-water-frames.png`.
- **Layout:** like every ground sheet, a 15-tile edge layout (`Tile` in `lib/tiles.mjs`): 8 edges and
  corners around `CENTER`, 4 inner corners, 2 slashes. Centre variants are in row 3
  (`CENTER_VARIANT_TILES`), and each sheet gets 20 gids.
- **Drawn by** `tools/ground-tile-generator/`.
- **Solid:** water is the one solid ground. Every water tile has a collider, the edge tiles narrowed
  to the water half.
- `swamp-water` is a skin (`applyWaterSkin`): same layout, other pixels.
- **Placed by the map generator as `Material.WATER`:**
  - lakes come from `lib/biome.mjs` (`CONFIG.biome.lakes`);
  - rivers come from `lib/river.mjs` (`riverCourse`, `layRiver`, `sealRiver`);
  - the ground overlay (`lib/ground-overlay.mjs`) cleans it (`enforceWaterMinWidth`,
    `chamferSquareShoreCorners`, `fordAcrossWater`) and resolves it to edge tiles;
  - `markWaterOccupied` keeps things off it;
  - `verify-maps` checks river fords and banks.
- Today water is flat and level with the ground: its edge is the ground's ragged edge.

---

## The new feature: sunken water

A new kind of water edge: **sunken water**. The water surface sits a little below the ground round
it, so its edge shows a short bank (a half-height ledge) and the water reads as having depth.

### Rules
- **Water only goes down.** The surface is always below the surrounding ground, never above.
- **The perspective illusion, as for the ledges:**
  - only the **south-facing** bank shows. That's the shore on the water's north side, which faces
    the camera;
  - **north-facing banks show nothing.** The shore on the water's south side is just the ground's
    frayed edge over the water;
  - east and west banks follow the ledges' side-wall rules.
- **The bank** is brown low-poly rock and dirt in the ledge style, at **half** a ledge level's
  height. It's most likely a v1 hole (`levels` < 0) with a half-height `HEIGHT`, so reuse the hole
  machinery rather than writing a second model.
- **Seamless with the ground round it:** the bank's top edge blends into grass, sand or dirt with the
  same kind of frays the ledges use. That's a palette per shore material: a `MATERIALS` entry. Its
  gids need room; see "Gids and the lock".
- **Multi-level water cliffs:** a bank several levels tall, from the land edge down to the water,
  built from the vertical-cliff pieces (edge, wall fillers, optional bump), with water at the foot.
- **Colliders:**
  - the bank is solid, so the player can never walk down into the water;
  - water stays solid as it is today;
  - otherwise the ledge collider rules: one plain box per cell from y = 0, and no depth-sorting
    except the north-edge walk-behind.
- **No paint over the water.** Pieces must leave the water's surface transparent, so the real,
  animated water tiles show through. The generator puts the full water tile under every sunken water
  cell, the way `finishHoleFloors` puts full dirt under a hole's floor. That also keeps the water
  sheet's own ragged edge tiles out from under the banks.

### Reuse; don't redraw
- **Reuse the water.** The water **fill**, its centre variants and its **animations** are reused or
  shared exactly as they are. Only the **edge** pieces are new. This adds new ledge types to water; it
  doesn't make a new water.
- **Keep every existing gid.** Existing water and every existing gid stay unchanged. New sheets and
  pieces are appended: `pieces.lock.json` for ledge pieces, and a new 20-gid ground block if a
  ground sheet is added.
- **Decide which tool owns which part, and explain why.** The likely split:
  - `tools/ledge-tile-generator/` draws the banks, edges and cliff rows;
  - `tools/ground-tile-generator/` stays the owner of the water fill and animation.
- **Flat water stays.** Lakes and rivers that aren't sunken keep today's look. Say which bodies of
  water become sunken: config per area type or biome, ponds only, or rivers too.

### Phase 1: proof of concept (checkpoint 1)
Render whole scenes (not keyed pieces yet) into `tools/ledge-tile-generator/output/` at 1x and 3x,
over the real water tiles:
- a sunken pond with a half-height bank: south-facing bank visible, north side frayed only, side
  banks;
- the bank meeting grass, sand and dirt shores;
- convex and concave shore corners;
- a water cliff 2 and 3 levels tall, down to the water;
- the water fill animated as it is today, its frames reused. An animated GIF or a strip of frames is
  fine.

Look at each image yourself and fix seams before reporting. Then STOP and give the human:
- the image paths;
- the piece list (bank edges, corners, cliff rows) and which tool generates each;
- how the water fill and animations are shared with the existing water;
- the collider plan;
- the gid plan;
- anything that didn't work.

### Phase 2: pieces and preview sheets (checkpoint 2, iterate)
- Cut keyed pieces from the model, and add sunken-water shapes to the random families.
- Extend the patch previews: compose a water scene from the pieces over the **real** water and shore
  ground tiles, as the map generator will lay them.
- Full non-shipping build. Show `sheet-4x.png` and the assembled patches.
- Iterate until the human signs off. **No `--ship` yet.**

### Phase 3: ship and map generation (checkpoint 3), after sign-off only
1. Run `--ship`, plus the ground tool if it changed. Check that the lock only grew, and that
   `npm test` and the asset-usage test pass.
2. Map generator:
   - decide where sunken water is planned (lakes, ponds, a new pass) and keep `Material.WATER` as the
     surface, so every existing water rule (occupancy, fords, `markWaterOccupied`, skins) still
     applies;
   - lay the bank pieces through the same key lookup `plateaus.mjs` uses;
   - put the full water tile under sunken cells after the ground overlay (as `finishHoleFloors`
     does);
   - add config to `CONFIG`;
   - keep edits to shared files targeted.
3. `verify-maps.mjs`: sunken water is never enterable from the bank. Rivers that cross a chunk still
   have their ford or crossing, or say why sunken rivers are excluded. No north-facing bank art
   appears.
4. Sandbox generate and verify. Render the chunks that got sunken water, crop and zoom them, look at
   them, and show the human. STOP.

### Phase 4: finish
- Coordinate one full generation, then run `npm run build`.
- Delete the sandbox scripts.
- Update the ledge tool README, the ground tool README if it changed, the seed-map-generator README and
  the `AGENTS.md` lines, if a rule changed.
- `git add` only your files.
- Report:
  - files touched;
  - gid ranges used;
  - log lines;
  - verify result;
  - anything left open.
- **Sound:** `AGENTS.md` requires every feature to ship with its sounds. If sunken water adds
  anything audible (it likely doesn't), follow that rule.
