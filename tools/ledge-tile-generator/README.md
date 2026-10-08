# ledge-tile-generator

Draws the `ledges` object sheet — plateau edges and stairs, the overworld's height illusion: raised
ground one to three levels high, vertical cliffs, and holes with dirt floors — into
`src/assets/sprites/tiles/objects/static/16x16-ledges.png` + `ledges.json`, and the edge pieces'
keys into `ledges.keys.json` beside this README (the map generator reads it; the game bundles every
object-sheet JSON, so the keys stay out of the sheet).

```bash
cd tools/ledge-tile-generator
python3 generate-ledge-tiles.py           # to output/ only, for looking at
python3 generate-ledge-tiles.py --ship    # into src/assets (then regenerate the maps)
LEDGE_SHAPES=150 LEDGE_LEVEL_MAPS=150 LEDGE_CLIFF_MAPS=150 python3 generate-ledge-tiles.py   # quick iteration (defaults 1500 / 1200 / 1200)
```

Needs numpy and pillow. A full run takes about seven minutes. Look at `output/patch-3x.png` (every
turn and stair, assembled from the sheet exactly as the map generator places it),
`output/levels-patch-3x.png` (a three-level hill with a stacked cliff and a two-deep hole, the same
way), `output/logs-patch-3x.png` (every log stair, the same way), `output/cliffs-patch-3x.png` (cliffs of every height, with and without the bump, stepped, on a
slope hill, under a terrace, and their stairs, the same way), `output/sheet-4x.png` (every piece,
colliders in red) and `output/cliffs-sheet-4x.png` (the cliff pieces alone) after any change; every
material's patches on its own ground are `output/materials/<material>-{patch,levels,cliffs}-3x.png`.

## How it works

The world is flat: a plateau is art plus colliders, and the game knows nothing about height.

- **Edge pieces are cut from renders, not drawn.** `heightfield.py` models a whole plateau as a 3D
  rocky bank — a rounded footprint, a bank whose steepness depends on which way it faces, boulders
  along every south- and side-facing edge and round every corner — and renders it in the game's
  projection with real normals. `outline.py` renders ~1500 random plateaus (`random_shape`) and cuts
  them into 16 px cells.
- **A piece's key is the 5×5 cell mask around it** (`cell_key`). The map generator computes the same
  key and finds the piece by it in `ledges.keys.json` (`keys` per piece, `emptyKeys` for cells that
  draw nothing).
  `add_shape` fails the build if one key ever draws two ways. Geometry is snapped to 1/64 px and
  ties broken by local rules, because floating-point noise or loop order would otherwise make a cell
  depend on things outside its window.
- **Levels.** `heightfield.render_levels` draws a whole LEVEL map ({cell: level}, negative for
  holes): level k is the single-level bank of the cells at k or above, lifted k-1 levels and shifted
  as far south, so every level stays on its cells. A hole is the ground round it raised, so its north
  rim is a cliff and its south rim a frayed edge; its floor is dirt, and edges belonging to a dirt
  surface are drawn in the dirt ground's colours. A floor cell's ground is the full dirt tile (the map generator's
  `finishHoleFloors`), so pieces paint no floor inside one: anything there would sort over the player. Each level sits inside the one below on all eight
  sides (`level_problems`): a terrace, or — where it runs on to the row the level below hangs its face
  from — a stacked cliff. A multi-level cell's key is `level_key`: 25 letters, each cell's level from
  the window's lowest, upper case grass, lower case a hole's floor. Single-level cells keep their int
  `keys`, so maps placed before levels existed are untouched.
- **Vertical cliffs** (`heightfield.cliff_heights`, `outline.random_cliff_map`): a sheer wall that rises
  1-3 levels at once, its south face as many rows tall, marked in a level map by `cliffs`
  ({cell: bump}, every cell of its top and of anything built on it). It is drawn as one bank from the
  level above its base: the top's rounded outline lifted and moved as far south, so the top stays on
  its cells and the wall hangs straight down below every south-facing edge, corners and all. A side's
  wall is an 8 px band of the top's own edge, the north edge the same grass rim and fray as a slope's.
  The wall's flat slabs are drawn on screen, 16-periodic, so a row tiles along the face and down it.
  The BUMP is a heap of small boulders along the foot of the south face (2+ rows), wrapping its
  corners. A cliff stands on one level all round (`cliff_problems`): the ground, or a slope hill it
  sits inside with room for its face; a slope terrace may stand on its top. A cell with a cliff in a
  window 5 wide from 4 rows above to 2 below is keyed by `cliff_key` (the face hangs past a 5x5
  window): `level_key` letters for that window, ':', then per cell '.', 'c' or 'b' (a cliff with the
  bump). Cliff pieces have their own block of gids after the material's and their own lock. The map
  generator places only cliffs with the bump; the bare-footed and one-row pieces are in the sheet but unused.
- **Stairs are drawn by hand** (`stair_s`, `stair_side`): stone (towns), dirt and log (the wilds: a log
  stair is the dirt stair with thin logs set into the earth for its steps, their sawn ends at its sides), south,
  east and west — never north. A stair replaces its cells' edge pieces outright; its kerbs are the
  border against the rock, so it needs no join pieces. A south stair climbing a stacked cliff adds a
  `-cont` row per level past the first — and up a cliff, one per cliff row past the first; one leading
  up to a hole's floor is `-to-floor`. Side stairs climb one level (a stacked side wall is a wide
  sloped band, with no side stair art), so a cliff gets them only when it is one row tall.
- **Sunken water** (`sunken.py`, its own sheet `water-ledges`): a pond whose surface lies below the ground
  round it. It is a hole (`render_levels`) whose floor is the map's real water: a half-height slope bank
  (`heightfield.SUNKEN`, swapped in by `heightfield.profile`), or a vertical cliff 2-3 rows tall with the
  bump at the waterline (`render_levels(walled=...)`: the hole's surroundings drawn as one cliff). Only the
  north shore shows rock; the south shore is the shore ground's frayed edge over the water. Pieces leave a
  water cell's open surface transparent, so the water tiles and their animation show through (the map
  generator puts the full water tile under every sunken cell); a shore's top reaching into a water cell is
  painted in the shore's colour, open water reaching into a shore cell in the water's flat colour. A cell is
  keyed by `water_key`: the pond's kind (`b`, `B2`, `B3`), ':', then '~' / '.' per cell of its window (5x5,
  or the cliff window). One block of the sheet per shore palette (`SHORES`: grass, sand, dirt, forest
  floor). The family (`noise_pond`) is made the way the map generator makes ponds — noise, then opened with
  its rounded 4x4 stamp — so the keys cover real ponds; one the sheet lacks leaves that pond flat.
  `python3 sunken.py [--ship]` (about 14 minutes; `LEDGE_WATER_MAPS=60` for a quick look); look at
  `output/water-patch-<shore>-3x.png`, `water-patch-anim-3x.gif` and `water-sheet-4x.png`.
- **Edge styles** (`heightfield.EDGE`, a material's `edge`): how the top's edge is drawn. `fray` (the
  default) is grass — the clumps past a north edge and the brow hanging over the rock. The others
  (`heightfield.EDGES`) are tables per px along the edge, 16-periodic so they tile: a north lip and its
  bites, loose stones past it, the hang, breaks in the brow, vines or icicles down a south face, moss,
  puddles at the foot (`rough` sand/gravel/dirt, `angular` rock, `slumped` mud, `drift` snow, `cinder`
  ash, `overgrown` grass). Their extras are the material's `accent` ramp (`a0`, `a1`). The whole family is
  rendered once per style (in parallel); `restyle` keeps the `fray` slots, names, keys and colliders and
  takes only the pixels, so every sheet has the same pieces and the map generator swaps by name. What a
  style draws stays inside the fray's reach and the cell it starts in: the build fails if a style splits
  a slot or draws in a cell the fray leaves empty; a slot it draws as nothing is blank.
- **Colliders** are one plain box per cell, from y 0 (so no ledge tile depth-sorts) to its lowest rock
  pixel; a cell with only a sliver of rock gets none. A pure north-edge cell's box starts 1 px down,
  which makes it walk-behind: a player north of it is drawn behind the edge.

## Rules

- Never edit the PNG or JSON; edit the model or palette and rebuild with `--ship`.
- **Cliff facing.** A cliff piece (and a water piece drawn purely for a 2-3 row cliff) carries `bulletOutward`, a compass
  point away from the raised ground, derived from its keys by `bullet_outward.py` (the generators call it). The game
  lets a bullet past only when it heads that way, so a shot from the plateau flies out over the cliff and one from the
  ground stops on it. `python3 bullet_outward.py` stamps it onto the shipped sheets without a rebuild. Edge pieces and
  half-height water banks carry `bulletCanPenetrate` instead and never stop a bullet.
- **Gids are append-only.** Each edge piece's slot is fixed in `pieces.lock.json` (cliff pieces' in
  `cliff-pieces.lock.json`, from gid 9057: their block, 9025-10048, starts with 32 kept for hand-drawn
  cliff pieces); stair pieces are in `PIECES` order. Commit the lock files and `ledges.keys.json` with the sheet. Only `--ship` writes the
  lock. Deleting it renumbers every edge gid, so do it only before maps that store them are committed.
  A slot whose keys all come to draw nothing is retired (`"retired": true`): kept as a blank tile, so
  its gid stays valid.
- A new material is a new `MATERIALS` entry, not a redraw. The `ledges` sheet's range (8001-10048) is
  full, so a later material names a sheet of its own (`sheet`, `firstgid`: same layout, its edge block
  then its cliff block, same locks), 2048 gids each: `forest-floor` 16001-18048, `sand` 19001-21048,
  `gravel` 22001-24048, `dirt` 25001-27048, `dead-grass` 28001-30048, `rock` 31001-33048, `mud` (on
  `bog`) 34001-36048, `snow` 37001-39048, `ash` 40001-42048, `grass-overgrown` 43001-45048, each
  `ledges-<name>`. A new material's `top.base` is its ground's centre colour. The map
  generator places `grass-dirt`; a plateau that rolls a ground of its own (`ground` per area type or
  room) stands in a patch of it and is drawn in its material, one on grass may be `grass-overgrown`, and
  every piece standing on an underlay ground in `CONFIG.plateaus.grounds` (forest floor, desert sand) is
  redrawn in that ground's material (`skinPlateaus`, once the underlay is final).
- `water-ledges` owns gids 11001-15096 (512 per shore palette, `water-pieces.lock.json`); its keys are
  `water-ledges.keys.json`. Its rules (`water_problems`) and key are mirrored in
  `tools/seed-map-generator/lib/sunken-water.mjs`.
- The shape rules (`problems`, `cliff_problems`), the keys and the families (`random_shape`,
  `random_cliff_map`) are mirrored in
  `tools/seed-map-generator/lib/plateaus.mjs` — change both together. A key the sheet lacks drops a
  placement there rather than shipping a hole.
