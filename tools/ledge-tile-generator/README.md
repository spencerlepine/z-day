# ledge-tile-generator

Draws the `ledges` object sheet — plateau edges and stairs, the overworld's height illusion: raised
ground one to three levels high, and holes with dirt floors — into
`src/assets/sprites/tiles/objects/static/16x16-ledges.png` + `ledges.json`, and the edge pieces'
keys into `ledges.keys.json` beside this README (the map generator reads it; the game bundles every
object-sheet JSON, so the keys stay out of the sheet).

```bash
cd tools/ledge-tile-generator
python3 generate-ledge-tiles.py           # to output/ only, for looking at
python3 generate-ledge-tiles.py --ship    # into src/assets (then regenerate the maps)
LEDGE_SHAPES=150 LEDGE_LEVEL_MAPS=150 python3 generate-ledge-tiles.py   # quick iteration (defaults 1500 / 1200)
```

Needs numpy and pillow. A full run takes about six minutes. Look at `output/patch-3x.png` (every
turn and stair, assembled from the sheet exactly as the map generator places it),
`output/levels-patch-3x.png` (a three-level hill with a stacked cliff and a two-deep hole, the same
way) and `output/sheet-4x.png` (every piece, colliders in red) after any change.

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
- **Stairs are drawn by hand** (`stair_s`, `stair_side`): stone (towns) and dirt (the wilds), south,
  east and west — never north. A stair replaces its cells' edge pieces outright; its kerbs are the
  border against the rock, so it needs no join pieces. A south stair climbing a stacked cliff adds a
  `-cont` row per level past the first; one leading up to a hole's floor is `-to-floor`. Side stairs
  climb one level (a stacked side wall is a wide sloped band, with no side stair art).
- **Colliders** are one plain box per cell, from y 0 (so no ledge tile depth-sorts) to its lowest rock
  pixel; a cell with only a sliver of rock gets none. A pure north-edge cell's box starts 1 px down,
  which makes it walk-behind: a player north of it is drawn behind the edge.

## Rules

- Never edit the PNG or JSON; edit the model or palette and rebuild with `--ship`.
- **Gids are append-only.** Each edge piece's slot is fixed in `pieces.lock.json`; stair pieces are in
  `PIECES` order. Commit the lock file and `ledges.keys.json` with the sheet. Only `--ship` writes the
  lock. Deleting it renumbers every edge gid, so do it only before maps that store them are committed.
  A slot whose keys all come to draw nothing is retired (`"retired": true`): kept as a blank tile, so
  its gid stays valid.
- A new material is a new `MATERIALS` entry (its own block of gids), not a redraw.
- The shape rules (`problems`) and the family (`random_shape`) are mirrored in
  `tools/seed-map-generator/lib/plateaus.mjs` — change both together. A key the sheet lacks drops a
  placement there rather than shipping a hole.
