# Task: Wall-shape variations for indoor rooms (bevels → rough → rocky caves)

## Goal

Extend `tools/interior-wall-generator` so a material can output its interior wall set in more **shapes** than the
current flat, hard-90°-edge v1 art: bevels, chamfers, rounded top corners, rough/damaged edges, bulging walls, and
low-poly rocky walls with footings that spill onto the floor. Shapes are opt-in per material; the existing v1 art stays
the default and is not changed.

You'll work in four phases with **one hard stop for human approval**:

1. Prototype and mockups (lots of them, 3 versions of each proposal).
2. **STOP** and wait for sign-off.
3. Generate the full sprite sheets for the approved shapes.
4. Integrate into the v1 map generator.

## Background

The interior wall system works well in game. Walls, floors, ledges and 2-high walls are seamless: every corner joins
every other, and walls join the door and hallway art on all four facings (N/S/E/W). Rooms have **no ceilings**, only
walls and floors. Floors are finished and out of scope.

Instead of hand-drawing each sheet, the walls are generated. The grayscale template (`source/16x16-indoor-rooms.png` +
`.json`) defines every piece's shape, and each material re-skins it with colours and textures. A separate tool
renders the wall decals that are overlaid on walls. The decals were designed for flat walls and have never been tried
on any other shape.

All v1 pieces are perfectly flat with 90° edges. This task adds shape variety on top of the **existing** materials and
themes. It does not add new materials.

## Read first (required)

- `AGENTS.md` (repo root): build rules, the "Maps & generated content" section, and the art reuse / 3/4 perspective rules.
- `tools/interior-wall-generator/README.md` in full: template-as-source-of-truth, the silhouette check, gid blocks,
  weathered twins, decor slots, and how `seed-map-generator` skins rooms.
- `tools/interior-wall-generator/{template.py,materials.py,paint.py,generate-interior-walls.py,mockup.py}`.
- `tools/wall-decal-generator/README.md`: decals are matted overlays drawn over a `base` wall piece.
- `tools/door-generator/README.md`: `doors-indoor-<material>-*` is drawn **on the material's `wall_run_north` piece**,
  so a reshaped wall changes what its door needs to match.
- `tools/interior-ledge-generator/README.md`: it imports interior-wall-generator read-only and renders over each
  material's room art.
- `tools/object-tile-generator/CLAUDE.md` + `README.md`: the low-poly 3D → pixel-art pipeline (`objgen`).
  `sheets/cave-entrances.sheet.yaml` and `models/cave-entrances/` are the closest existing example of low-poly rocky
  geometry rendered in the cliff colours.
- `tools/ledge-tile-generator/`: makes the outdoor cliffs in the reference screenshot below. Its cliff foot is the art to
  borrow from for rocky footings.
- Map generator, v1: `tools/seed-map-generator/` (`lib/interiors.mjs` `skinInteriorWalls`, `lib/tiles.mjs`,
  `lib/config.mjs` `CONFIG.interiorMaterials`, `lib/config/interiors/{mines,sacred}.mjs`, `lib/config/mines.mjs`).

## Reference art

Folder: `/home/spenlep/workplace/z-day/.dev/tmp/bumpy-walls-concept-art/`

These are loose, rough references for wall shape and shading only. **Don't copy their art style.** Fall back on them
only if the intent below is unclear.

- `existing-cliff-bottom-piece-art.png` is **the most important one.** It's an in-game screenshot of our own outdoor
  cliff. Look at the row of rounded stones along its foot. The wall doesn't meet the ground at a hard 90°. Instead the
  base bulges out onto the ground in a bevelled, rocky footing, and that adds depth. This is the idea for the cave
  walls: small footings, and on the bumpiest shapes medium-sized ones.
- `corner-roundedness.png`: subtle rounding / chamfer on wall-top corners and pilaster notches.
- `walls-dungeon-ref.webp`, `dungeon.jpg`, `dungeon-seamless-stairs.png`, `thins-walls-and-debris.webp`,
  `texture-brick.png`: bevelled stone and brick walls.
- `detailed-full-map-area-bumpy-rock-walls.jpg`, `textured-underwater-tiles.jpg`: bumpy, organic rock walls.
- `tldrawFile.png`, `tldrawFile (1).png`: the human's own sketches.

No reference exists for the rocky interior walls. Prototype them and iterate with the human.

## What to build

### 1. A shape ladder

Define the shapes as an ordered ladder of rising bumpiness and noise. Start at the smoothest and work up, getting each
rung right before the next. Suggested rungs (rename, split or merge them if it helps):

| # | Shape id (suggested) | Look |
|---|---|---|
| 0 | `flat-90` | the existing v1 art, unchanged; the default for every material |
| 1 | `rounded-top` | subtle rounding on the cap's corners instead of pixel-perfect 90° |
| 2 | `bevel-chamfer` | bevelled / chamfered edges and corners, with shading that sells the bevel |
| 3 | `rough-damaged` | subtly chipped, uneven edges; still reads as a built wall |
| 4 | `bumpy-varying` | bulging, uneven wall faces of varying depth |
| 5 | `rocky-low-poly` | low-poly faceted rock with footings spilling onto the floor, like the cliff foot |

### 2. Per-material shape lists

Each material gets a simple list of the shapes it outputs. Leaving the list out means `['flat-90']`, so nothing changes
for materials that don't opt in. The code must stay material-agnostic: a shape works on any material's palette and
texture (dirt, sand, stone, brick, concrete…) with no per-material shape code. A rough starting point to refine:

- brick / stone (`sewer-brick`, `sewer-brick-arch`, `stone`, `gothic-stone`, `crypt-stone`): `bevel-chamfer`, `rough-damaged`
- concrete (`concrete`, `concrete-shelled`, `concrete-scorched`, `bunker-concrete`): `flat-90`, `rough-damaged`
- drywall / wood / wallpaper / everything domestic: `flat-90` only (no change)
- rock / cave (`mine-rock`, `mine-wet-rock`, `mine-crystal`, `tunnel-rock`, `shored-earth`, `ossuary-bone`):
  `rough-damaged`, `bumpy-varying`, `rocky-low-poly`

Target settings are caves, mines, sewers, the catacombs under the haunted church, and other underground or ruined spaces.

### 3. Decals are limited to predictable shapes

Allow wall decals and baked decor only on `flat-90` and `rough-damaged`. The other shapes are too bumpy for flat
overlays to read correctly. Enforce this in code: a decor/decal roll never lands on a disallowed shape. Make sure the
map generator's decor rolls respect it too.

### 4. Seamless joins are mandatory

Every shape must join seamlessly:

- with itself: every corner and tee, and 1-high and 2-high walls (`face_fill` / `face_end` stacking);
- with the door art (`tools/door-generator`, indoor doors on `wall_run_north`) and the hallway / opening pieces
  (`opening_*`, `wall_south_opening_jamb_*`) on all four facings;
- with the interior ledges (`tools/interior-ledge-generator`) where they meet the walls.

To do this, keep each piece's cell-edge connection profile identical to the template's, so a shaped piece still meets
its neighbours at the cell edges. All of the shape variation goes on inside the cell.

**Known conflict, resolve it explicitly.** The README says the build fails if a painted piece's silhouette differs from
the template's by a single pixel. Rungs 0–3 can probably keep that rule. Rungs 4–5 can't, because bulges and floor
footings change the silhouette. Before you write the code, propose how shaped pieces get their own validated
silhouettes and colliders. A footing on the floor side must not block movement unless the human agrees. Present the
proposal at the checkpoint.

### 5. 2D vs 3D drawing

- Draw simple shapes (bevels, chamfers, rounded corners, chips, brick/indent lines) straight in pixel art inside the
  existing paint pipeline.
- Bulges and rocky low-poly shapes may be easier as geometry. You may model them in 3D and render them with lighting,
  either by borrowing from `objgen` or by adding a small shared renderer step that writes into the wall generator's
  pipeline. Keep `objgen/` generic: change it only for features every object benefits from, and document them in its
  README. Rendered output must still come out in the material's palette and the shared 3/4 axonometric camera and light.

## Constraints

- Gids are append-only. Never move a shipped gid. Shaped sheets get **new** gid blocks (take the next free thousand
  after the highest existing block). Never delete `pieces.lock.json` / lock files.
- Never hand-edit generated PNG/JSON. Edit the template, palettes or recipes, then rerun.
- Never hand-edit `src/assets/maps/*.json`. Regenerate them.
- Don't change `flat-90` output. Diff a full regen of every existing material and confirm it is byte-identical.
- Mockups and previews go in `tools/interior-wall-generator/output/mockups/shapes/` (or `.dev/assets/`), **never**
  `src/assets/`. `assetUsage.test.ts` fails on unreferenced files there.
- Reuse existing on-theme art before drawing new art (e.g. cliff foot rocks, cave-entrance rock models).
- Python: use `tools/character-sprite-generator/.venv/bin/python`. System `python3` is 3.7 and the decor painters need 3.9+.
- Keep the diff scoped: extend the tool, don't refactor unrelated legacy code.

## Phase 1: Prototype and mockups

1. Read everything in "Read first".
2. For **each shape rung**, make **3 distinct versions** (A/B/C) so the human can steer between ideas. Show each version:
   - on at least two contrasting materials from its target list (e.g. `crypt-stone` + `mine-rock`);
   - as a labelled piece sheet at 4x, plus an assembled room at 3x using the existing `mockup.py` floorplans (corners,
     tees, 2-high wall, a north door, a south opening, a hallway);
   - for `flat-90` and `rough-damaged`, with a few decals applied, to check the decal rule visually;
   - for rocky / bumpy versions, beside a crop of `existing-cliff-bottom-piece-art.png` for comparison.
3. Also render one ladder overview: a single material at every rung, side by side.
4. Look at every PNG yourself at 1x and 3x before you show it. Fix seams, broken corners and wrong perspective first.

## Phase 2: STOP for human approval

Stop here. Don't generate full sheets or touch the map generator until the human signs off. Report:

- every preview PNG as its own **absolute path**, one per line, grouped by rung and version. No globs like
  `.../shapes/*.png`;
- one line per version saying what it does differently;
- your proposal for the silhouette/collider conflict (Section 4) and the gid allocation for the shaped sheets;
- the proposed per-material shape lists;
- any open questions.

Then iterate on the human's feedback, regenerating mockups (still 3 versions where they ask for alternatives), until
they approve the rungs, the chosen version of each, and the per-material lists.

## Phase 3: Full sprite sheets (after approval only)

- Generate full sheets for every approved material × shape, including weathered twins. Include decor rows only for
  decal-allowed shapes.
- Regenerate the dependent art that must match: indoor doors (`tools/door-generator`) and, if the walls they render over
  changed, the interior ledges and wall decals.
- Ship with each tool's `--ship` flag. Update each touched tool's README (shapes, gid blocks, the decal rule, any new
  validation).
- `npm run build` must pass.

## Phase 4: Integrate into the v1 map

Map generator: `tools/seed-map-generator/` (v1, **not** `seed-map-generator-v2`).

- Add a shape choice next to the material choice (`CONFIG.interiorMaterials`, per-room `interiorWalls`, the mines /
  sacred interior configs) so caves, mines, sewers and catacombs roll their approved shapes. Every other room keeps
  `flat-90`.
- Respect the decal rule in decor rolls.
- Regenerate and verify: `node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs`, then
  `npm run build`.
- Render a few affected interiors (`node render-chunk.mjs <map-id>`) and look at them.

## Done when

- Approved shapes are shipped for their materials. `flat-90` output is byte-identical to before.
- Doors, openings, hallways and ledges join every shipped shape with no seams.
- Decals appear only on `flat-90` / `rough-damaged` walls.
- v1 maps are regenerated, `verify-maps.mjs` and `npm run build` pass.
- Final report: what shipped (materials × shapes, gid blocks), files changed, absolute paths to before/after renders of
  a few affected interiors (one per line), and anything skipped or still open. The human reviews it all by hand.
