# Task: Wall-shape variations for indoor rooms (bevels → rough → rocky caves)

## Goal

Extend `tools/interior-wall-generator` so a material can output its interior wall set in more **shapes** than the
current flat, hard-90°-edge v1 art: bevels, chamfers, rounded top corners, rough/damaged edges, bulging walls, and
low-poly rocky walls with footings that spill onto the floor. Shapes are opt-in per material; the existing v1 art stays
the default and is not changed.

You'll work in five phases with **two hard stops for human approval**:

0. Remove the template's hard 1px border outlines from the generated walls. **STOP** for sign-off.
1. Prototype and mockups (lots of them, 3 versions of each proposal).
2. **STOP** and wait for sign-off.
3. Generate the full sprite sheets for the approved shapes.
4. Integrate into the v1 map generator.

**Read "Lessons from the first attempt" before you write any code.** A first attempt at this task was reverted. That
section says why, and what the human wants instead.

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

## Lessons from the first attempt (read this first)

The first attempt was reverted. Don't repeat it.

### What went wrong

- **The template's 1px outline is a dev artifact, and the generator paints it into every material.** The grayscale
  template draws a dark `#3A3A50` outline round every piece so its seams were visible while it was being drawn. `paint()`
  turns every OUTLINE pixel into `mat['outline'][0]`, so every shipped wall has a hard near-black 1px line round the cap,
  between the cap and the face, and down every stripe wall. Corner and end pieces come out as **full 1px squares**,
  which look worst of all. See the current `output/mockups/<material>-rooms-3x.png` for any material. This has to be
  fixed first (Phase 0), and nothing later may bring it back.
- **The shapes were squeezed inside the template's silhouette.** Every shape was a class-map edit of the template
  piece. The template's pixel silhouette was the limit, and the 1px cell edge was locked to the template so joins
  couldn't change. The results:
  - Rounding and chips were drawn as **dark outline-coloured pixels inside the cell** (negative space). There was no
    depth and no sense of a rounded or broken surface. They read as black specks on a flat wall.
  - Corners on the locked cell edge could only be "rounded" by filling a dark wedge inside a square frame.
  - Footings were squeezed into the bottom 3-5 face rows of the wall's own cell, far smaller than the ~10px cliff
    foot, and they showed no depth.
  - Bulges couldn't bulge, because nothing could leave the cell.

### What the human wants instead

- **Shapes may change the silhouette.** They don't have to stay within the bounds of the current art. A shape may
  extend the wall past the template's pixels and **out of its cell onto the neighbouring floor cell**. Bulges bulge
  outward, and footings spill out onto the floor in front of the wall like the cliff foot.
- **Hitboxes may grow** to match. Bumpy and rocky walls may get larger colliders. Keep every room connected and
  walkable: `assertRoomConnected` / `assertNetworkConnected` in the map generator, and the `verify-maps.mjs` flood checks.
- **Show shape with depth, not with dark pixels.** Roundness, bevels, chips and facets must read through cel shading
  in 3/4 view: lit top and left planes, shaded right and front planes, highlight edges, and a contact shadow where the
  wall meets the floor. Never draw a shape by painting outline-coloured pixels as negative space.
- **Subtle edges, never hard frames.** Wall pieces may have a subtle edge shade (a darker step of the material's own
  ramp). They must never have a uniform hard 1px outline everywhere, and corners must never be 1px squares.
- **Seamless joins are still mandatory**, but a shape defines its **own** connection profile, applied the same way
  across all its pieces. It is not locked to the template's edge pixels. Doors, openings, jambs and ledges must still
  join every shape. Regenerate them per shape where they need to match.

### Feedback on the first attempt's versions

Use this to steer the new mockups:

- `rounded-top`: the direction the human liked was version A (radius-2 rounding on convex corners only, subtle).
  - On south-wall and bottom-corner pieces it rounded the **top** corners. Pieces at the bottom must round at the
    **bottom**.
  - Acceptable only once the hard border outline is gone.
- `bevel-chamfer`: the direction the human liked was version C: a full bevel frame, with the north-west edges lit and
  the south-east edges on the cap and face strongly darkened.
- `rough-damaged`: **all three versions were rejected.** They drew chips as black negative-space pixels. Redo it so
  chips and breaks read as broken stone with depth: lit and shaded facets and exposed broken faces in 3/4 view. Decals
  must still read on it.
- `bumpy-varying` and `rocky-low-poly`: rejected because they stayed inside the tile. Redo them so they bump outward
  past the tile, with footings spilling onto the floor and larger hitboxes where needed.

### Findings that still hold (verify them before relying on them)

- **The silhouette check.** `paint.check` (`paint.py`, near the end) only compares alpha with the template's EMPTY
  mask. `weather.check` also locks the 2px cell margin and the OUTLINE pixels, so Phase 0 and the shapes must update
  that check deliberately rather than work around it.
- **Shading comes from OUTLINE positions.** `paint()` derives the under-cap shade, the base shadow, the `rough` cap rim
  and the rock scree from where OUTLINE pixels sit, through the `Cell` helpers in `template.py` (`is_face_base`,
  `is_under_cap`). Removing the painted outline must keep reading the template's classes for those positions. It only
  changes what colour those pixels get.
- **Collision comes only from JSON.** The game builds collision from each gid's `solid` entry in the sheet JSON, never
  from pixels. `TilesetSystem.ts` `getDepthBaseline` turns on walk-behind sorting for any box with y > 0.
- **What sits under a wall.** In the map generator, perimeter wall cells have no floor under them, so the dark void
  shows through. Interior walls (piers, partitions) have floor under them (`interiors.mjs`, the base-layer floor fill).
- **Doors.** `tools/door-generator/generate-doors.py` crops each shipped `wall_run_north` and draws a casing over
  columns 3-12, from row 5 down. Mapgen builds the frame name `doors-indoor-<material>-*` (`lib/door-art.mjs`), and
  `verify-maps.mjs` fails if a frame is missing.
- **Ledges.** `tools/interior-ledge-generator` calls `paint()` on synthetic cells, so a Phase 0 change to `paint()`
  changes the ledges too. Regenerate them and check the joins. It also hard-fails if `MATERIALS` gains a name with no
  ledge sheet, so **shapes must not be new `MATERIALS` entries.**
- **The map generator keys many tables on the material string.** Decor weights, `noDecor`, `windowless`, partitions,
  door frames, ledge `sheetOf` and infection all use it, so carry the shape as a **separate `wallShape` field**. The
  skin maps `firstgid + (gid - base.firstgid)`, so a shaped sheet must keep the base index layout for the pieces it
  shares, and new pieces (overhangs, footings) go in free slots.
- **Map RNG.** Don't add draws to the existing salted RNG streams (`skinInteriorWalls`, the material roll), or every v1
  map changes. Use a new salt for shape rolls.
- **Sheet discovery.** `wallDecalSplit` and the verify-maps decal check pick up any `indoor-rooms-*.json`, and
  `-ext.json` is special-cased, so a shape id must never end in `ext`.
- **Gids.** The highest occupied gid is 6437680 (`indoor-ledges-mine-crystal`). 6440001+ is the ledge sheets' 10000
  stride. The previous proposal was shaped sheets from 7000001, ext sheets at firstgid + 2000000. Re-check this
  before you use it.
- **Reusable art.** `tools/ledge-tile-generator/heightfield.py` `rubble()` is the cliff foot: vectorised numpy domes
  with an oblique 1:1 projection. Copy the maths rather than import it, because it pulls in the ledge modules.
  `objgen` is an SDF raymarcher (ellipsoid, cone and box only; about 1-2 s per object; YAML-driven). **Don't run
  `models/cave-entrances/cave-entrances-gen.py`: it rewrites `palettes/objects.yaml`.**
- **Tiling.** A per-piece function that only sees (x, y) inside the cell repeats every 16px along a run. If that shows,
  give a shape 2-3 interchangeable variants of a run piece for the map generator to pick between.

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

To do this, give each shape its own connection profile, used consistently by every piece of that shape, so a shaped
piece meets its neighbours seamlessly. The profile doesn't have to match the template's edge pixels. Shapes may extend
past the template's silhouette and out of the cell (see "Lessons from the first attempt"). Add a build-time check
that every shaped piece meets its neighbours on its profile.

**Silhouettes and colliders: resolve this explicitly.** The README says the build fails if a painted piece's
silhouette differs from the template's by a single pixel. Shapes break that on purpose. Before you write the shape
code, propose:

- how each shaped piece gets its own validated silhouette;
- how art that leaves the wall's cell is placed: overhang or footing pieces in the neighbouring floor cell, which
  layer they go on, and how they depth-sort against the player;
- the larger colliders, which the human has approved for bumpy and rocky walls, and how rooms stay connected and
  doors stay reachable with them.

Present the proposal at the checkpoint.

### 5. 2D vs 3D drawing

- Draw simple shapes (bevels, chamfers, rounded corners, chips, brick/indent lines) straight in pixel art in the paint
  pipeline. Extend that pipeline where a shape needs to: it can paint pixels the template leaves EMPTY, and pieces
  beyond the template's. Shape is shown with cel shading, never with outline-coloured negative space.
- Bulges and rocky low-poly shapes may be easier as geometry. You may model them in 3D and render them with lighting,
  either by borrowing from `objgen` or by adding a small shared renderer step that writes into the wall generator's
  pipeline. Keep `objgen/` generic: change it only for features every object benefits from, and document them in its
  README. Rendered output must still come out in the material's palette and the shared 3/4 axonometric camera and light.

## Constraints

- Gids are append-only. Never move a shipped gid. Shaped sheets get **new** gid blocks (take the next free thousand
  after the highest existing block). Never delete `pieces.lock.json` / lock files.
- Never hand-edit generated PNG/JSON. Edit the template, palettes or recipes, then rerun.
- Never hand-edit `src/assets/maps/*.json`. Regenerate them.
- **Never edit the template art** (`source/16x16-indoor-rooms.png`, `source/32x32-walls-palette.*`). Its outline is
  correct for authoring. Phase 0 changes only what the generator outputs.
- Phase 0 intentionally changes the output of every material. After Phase 0 is approved and shipped, that output is
  the new `flat-90` baseline. From then on, don't change `flat-90` output: diff a full regen of every material against
  the post-Phase-0 baseline and confirm it is byte-identical.
- Mockups and previews go in `tools/interior-wall-generator/output/mockups/shapes/` (or `.dev/assets/`), **never**
  `src/assets/`. `assetUsage.test.ts` fails on unreferenced files there.
- Reuse existing on-theme art before drawing new art (e.g. cliff foot rocks, cave-entrance rock models).
- Python: use `tools/character-sprite-generator/.venv/bin/python`. System `python3` is 3.7 and the decor painters need 3.9+.
- Keep the diff scoped: extend the tool, don't refactor unrelated legacy code.

## Phase 0: Remove the hard border outline (do this first)

The template's OUTLINE class must stop coming out as a hard 1px line in the generated walls.

1. Read everything in "Read first" and "Lessons from the first attempt". Render a "before" set first:
   `<material>-rooms-3x.png` for at least `crypt-stone`, `mine-rock`, `drywall`, `concrete` and `sewer-brick`. Copy it to
   `.dev/assets/outline-cleanup/before/`.
2. Change how `paint.py` (and `weather.py` / the checks where needed) colours OUTLINE pixels. Keep reading the
   template's classes; don't edit the template. Guidelines:
   - **Joins between wall pieces:** no line at all where two wall pieces meet, so a run, corner or tee reads as one
     continuous wall. The cap is continuous across a corner post, and corners are never a 1px square.
   - **The cap/face boundary:** a subtle step in the material's own ramp, e.g. the cap's lip highlight over the
     under-cap shade. Not a near-black line.
   - **Wall against floor or void:** at most a subtle darker edge shade of the material's own colour, or the contact
     shadow. Decide per edge type and show the result.
   - **Edges that need a 1px darker step** to stay readable may keep one, in a shade derived from the neighbouring
     material colour, never a uniform outline colour.
3. Keep everything the outline positions drive working: the under-cap shade, base shadow, `rough` rim and scree. Keep
   the silhouette checks, updated so they validate the new rule. Keep the shadow flag (`--shadows-enabled false`).
4. Regenerate every material (`output/` only, no `--ship` yet). Make "after" mockups to compare with the "before" set
   in `.dev/assets/outline-cleanup/after/`: the same rooms, plus the door strip from `tools/door-generator`, the interior
   ledges from `tools/interior-ledge-generator`, and wall decals. Look at them at 1x and 3x. Check every corner, tee,
   end post, pier, 2-high mass wall, door, north opening and south jamb, on dark and light materials.
5. **STOP.** Report each before/after PNG as its own absolute path, one per line, with what changed per edge type.
   Wait for sign-off.
6. After approval, ship it: walls `--ship` for every material, then doors, ledges and decals (`--ship`) so they match.
   Then run `npm run build` and render a couple of interiors (`node render-chunk.mjs <map-id>`). This output becomes the
   `flat-90` baseline for the rest of the task.

## Phase 1: Prototype and mockups

1. Re-read "Lessons from the first attempt". Shapes may leave the cell and change the silhouette. Show depth through
   shading, never through dark negative-space pixels.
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

- The hard border outline is gone from every shipped wall, door and ledge (Phase 0, approved).
- Approved shapes are shipped for their materials. `flat-90` output is byte-identical to the post-Phase-0 baseline.
- Doors, openings, hallways and ledges join every shipped shape with no seams.
- Decals appear only on `flat-90` / `rough-damaged` walls.
- v1 maps are regenerated, `verify-maps.mjs` and `npm run build` pass.
- Final report: what shipped (materials × shapes, gid blocks), files changed, absolute paths to before/after renders of
  a few affected interiors (one per line), and anything skipped or still open. The human reviews it all by hand.
