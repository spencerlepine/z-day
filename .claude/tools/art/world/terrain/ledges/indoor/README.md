# interior-ledge-generator

Draws the indoor half-height ledges — raised platforms, indents, liquid pools and tall drops (pits to a lower floor,
bottomless voids) for interior rooms — into one object sheet per interior material,
`content/art-v2/world/shared/cliffs-ledges/indoor-ledges-<material>.png` + `indoor-ledges-<material>.json`, beside
the `indoor-rooms-<material>` room sheets, and every piece's keys into `indoor-ledges.keys.json` beside this README
(the map generator reads it; the game bundles every object-sheet JSON, so the keys stay out of the sheets). A fork
of `.claude/tools/art/world/terrain/ledges/outdoor`, maintained separately. Design: `.dev/features/INTERIOR-HALF-HEIGHT-LEDGE.md`.

```bash
cd .claude/tools/art/world/terrain/ledges/indoor
python3 generate-interior-ledges.py                  # every material, to output/ only, for looking at
python3 generate-interior-ledges.py concrete         # just these (mockups too)
python3 generate-interior-ledges.py --ship           # sheets into content/art-v2/world/shared/cliffs-ledges + pieces.lock.json + the keys file
python3 generate-interior-ledges.py --shadows-enabled false
LEDGE_MAPS=40 python3 generate-interior-ledges.py    # quick iteration (default 1500 per family)
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 generate-interior-ledges.py --preview-only concrete
```

Needs numpy and pillow, and `.claude/tools/art/world/structures/interior-walls` beside it (imported read-only). A full run takes about
three and a half minutes on 16 cores. Look at, in `output/`: `room-<material>-3x.png` (a factory-scale room),
`corners-3x.png` (every corner style), `elevation-3x.png`, `indent-3x.png`, `multilayer-3x.png` (pyramid rings),
`cliffs-3x.png`, `liquid-3x.png`, `sheet-<material>-4x.png` (every piece, colliders red, walk-behind blue) and
`materials-3x.png` (every interior material: the 1:1 check). All of them are assembled from the cut sheets by key,
exactly as the map generator places pieces, over the material's real room art and the real liquid tiles.

## How it works

- **One level is 8 px.** A face starts at its higher cell's mid-line and hangs 8 px per level dropped: a half
  ledge is 8 px of walkable top over 8 px of face in one tile; a cliff of 2N levels hangs N rows. Tops stay on
  their cells (the north edge on the cell boundary), so pieces tile on the grid; levels nest one cell apart, so
  stacked rings read 8 face / 8 flat / 8 face / 8 flat. Tops and floors are transparent: the room's floor shows.
- **Pieces are cut from renders, not drawn** (as the outdoor tool). `halfledge.py` draws a whole placement per
  level — styled footprint, faces, outline and lip, cast shadows, waterlines, void — and `outline.py` cuts it into
  cells keyed by their window: `cell_key` (25-bit 5x5 mask, the outdoor key), `level_key` (letters, upper case
  floor, lower case liquid), `cliff_key` near a cliff (5 wide, 4 up, 2 down, then markers `c` pit, `v` void, `u`
  raised block). `add_map` fails the build if one key ever draws two ways.
- **Corner styles** (`halfledge.STYLES`): `square` (90°), `chamfer`, `round`, `bevel`, `rough`. Every style is a
  render of the same families, so a slot is the same piece in every style (slots are grouped by what they draw in
  all of them). Each material ships the styles that suit it (`STYLES_BY_MATERIAL`, `square` first). Where the
  lower side is a liquid or a void a style only adds, as coping stone, never carves.
- **Materials are the interior tool's.** `skin.py` runs `interior-wall-generator`'s `paint()` over synthetic
  template cells (a cap cell, `face_fill`, `face_end`) to get each material's face texture by column and depth, its
  cap, outline and baseboard. Nothing of the room art is redrawn; a new interior material needs a `FIRSTGIDS` entry
  here (the build fails without one) and a style list if the default doesn't suit. See-through walls borrow a solid
  face (`skin.FACE_FROM`).
- **Colliders come from the level map**, not the pixels (`outline.cell_boxes`), so every style collides alike: a
  face from y 8 (and through every cell a cliff hangs over), north edges from y 1 (walk-behind), 5 px side strips,
  a corner box at a concave corner, a void cell whole. Stairs have none: they are the only way between levels.
  Half pieces never stop a bullet (`bulletCanPenetrate` on the object); cliff pieces carry `bulletOutward`
  (`bullet_outward.py`, forked); void tiles let bullets fly over.
- **Safety railing** (`fence.py`): every cliff piece with a drop edge has a RAILED twin — its pixels plus a waist-high
  railing along its drop sides, inside the collider strip they already have, so the twin keeps the piece's collider
  and bullet rule and the map generator just swaps gids. Steel with a safety-yellow top rail, timber (mines, wood
  rooms) or black iron (crypts, stone) by material (`fence.kind_of`). Look at `output/railed-3x.png`.
- **Stairs are drawn by hand** (`stairs.py`): south (rim piece, `-cont` per extra wall row, `-foot` / `-foot-pit`
  on a cliff), east and west (one level) — never north — in the material's cap and face colours.

## Rules

- Never edit the PNG or JSON; edit the model or the styles and rebuild with `--ship`.
- **Gids are append-only.** `indoor-ledges-<material>` owns `FIRSTGIDS[material]` .. +9,999 (from 6,000,001, one
  10,000 range per material, in the interior tool's material order). Per style, in the material's own order, a
  span of 1536: 512 half tiles (stairs at 0-31, edge pieces from 32), then 1024 cliff tiles; after every style's span,
  per style a 1024-tile railed block (the cliff slots' railed twins, slot for slot). Edge and cliff slots
  are pinned in `pieces.lock.json`; stairs are `stairs.PIECES` order (append only). Only `--ship` writes the lock.
  A slot whose keys all come to draw nothing is retired (kept blank). Commit the lock and the keys file with the
  sheets.
- The shape rules (`outline.problems`), the keys and the families are mirrored in
  `tools/v2-map-generator/lib/indoor-ledges.mjs` — change both together. A key the sheets lack drops a placement
  there rather than shipping a hole.

## In the map generator

`tools/v2-map-generator/lib/indoor-ledges.mjs` reads `indoor-ledges.keys.json` and the room material's sheet JSON,
rolls placements (`CONFIG.interiorLedges`, `lib/config/interiors.mjs`: per house kind, else large rooms of the
industrial / bunker / mine / sewer materials; network levels by name, where tunnels mostly take a raised `step`),
looks every drawn cell's piece up by key — dropping any placement
with a key the sheets lack — lays edge pieces on `objects`, stairs on `decor`, a pool's liquid ground tile on the
base layer, a tall drop's railed twins when it rolls `railChance`, and keeps the room's floor one connected region.
It runs in `generateInteriorRoom` before a house's furniture, which then routes round it, and in `generateNetworkRoom`
once the level's walls are skinned.
