# interior-wall-smoothing

Bakes the nibble and bevel wall looks for mass-wall rooms.

## Nibble walls

On a mass wall's silhouette (caves, mines, the church and catacombs, sewers, bunker levels) every convex 90-degree corner
loses an 8x8 block and every concave corner gains one, so 16px staircases become 8px steps. A mass-wall room rolls it
(`CONFIG.interiorMaterials.nibble`, `chance`, `chanceByRoom`); the rest stay on the 16px grid.

```bash
cd .claude/tools/art/world/structures/interior-walls/smoothing
PY="$(git rev-parse --show-toplevel)/.claude/tools/art/characters/body-sheets/.venv/bin/python"   # the shared venv
$PY bake-nibble.py [map-id ...]   # sheets + patches, then regenerate maps
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v1`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 bake-nibble.py --preview-only 012-001_room
```

- `bands.py` models the wall as bands of the floor (`networks.mjs` `classify`): face rows by distance down to floor, the lip,
  cap within 16px, void beyond. Pixels whose class a nibble does not change are copied from the flat tiles; the rest are drawn
  from the material's own tiles. Only the 16px cells that end up different become tiles.
- `bake-nibble.py` writes one sheet per room `indoor-nibble-<map id>` (gid `20,000,001 + 1000*k`, `rooms.lock.json`
  append-only) and `patches/<map id>.json` (`layoutHash`, `structure {cell: tile}`, `floorFrom` floor copied under carved
  corners, `fills` the cells that gain a block). It keeps square corners within 2 cells of doors, links, the spawn, props and
  special pieces, and drops any fill that would cut floor off from the spawn.
- `tools/v2-map-generator/lib/nibble-walls.mjs` rolls the look, checks the layout hash, and applies a patch as the last pass:
  fill cells that now hold furniture, a link or liquid, or a fill that would disconnect the room, skip it for that room.
  `NIBBLE_OFF=1` rolls none (for rebaking from plain maps). A room with nibble walls draws no wall shape.
- `layout.py` reads a committed room back to its template layout (decor, weathered twins, wall shapes and nibble tiles all
  collapse), so a bake gives the same result from a plain or a nibbled map. `layout_hash` must match `layoutHash` in the `.mjs`.
- Colliders: wall tiles keep their piece's `solid`; a fill tile gets boxes of its blocks (nudged to y >= 1 so it depth-sorts).
  The game's path grid blocks a whole cell for any solid tile, which is why fills are connectivity-guarded.

## Bevel (a second look on top of the nibble)

The nibble's 90-degree step corners chamfered (`bevel.py`): the visible wall silhouette (the flat tiles' own face and cap art, not
the black void) is opened then closed with a diamond of radius 3, which cuts every convex corner and fills every inside corner at
45 degrees, and the two pixels in from every edge get a lit north-west / shaded south-east rim (flat tone steps, no fills in
the square tiles). Where a corner is cut beside floor, floor shows (`floorFrom`); an inside-corner sliver on bare floor is a
non-solid tile on the `wall-spill` layer (`patch.spill`). Pixels near doors, links, the spawn, props and special pieces
are left as the nibble drew them so they still join the door art. `bake-nibble.py` bakes both looks (`--style nibble|bevel`):
sheets `indoor-bevel-<map id>` and `patches/<map id>.bevel.json`. A nibble room rolls the bevel with `nibble.bevel` (`bevelByRoom`).

**Rebaking.** A bake reads the committed maps back to their template layout, which needs the sheets those maps use. Bake from
plain maps: `NIBBLE_OFF=1 node generate-maps.mjs`, then `bake-nibble.py`, then `node generate-maps.mjs`.
