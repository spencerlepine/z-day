# Z-Day biome checklist

Source plan: `.dev/WORLD.md`
Generator: `.claude/tools/data/maps` (one file per biome in `lib/config/biomes/`, registered in `BIOMES` in `lib/config/biomes/index.ts`)

Legend: `[x]` = done, `[ ]` = to do

## Wetlands / Water

- [x] Swamp / Bog (`swamp.ts`)
- [x] Lake (`lake.ts`)
- [x] Mangrove (`mangrove.ts` — swamp-water channels, swamp trees, reeds)
- [x] Ocean (`ocean.ts` — generates as a big lake for now; TODO(world) in the file: become the world border ring + lone-tree island once area placement is biome-aware)

## Mountain / Cold

- [x] Stone (`stone.ts`)
- [x] Deep Mountain (`deep-mountain.ts` — TODO(world): enforce inaccessibility with area borders, item 5)
- [x] Rocky / Snow (`rocky-snow.ts`)
- [x] Tundra / Mountain Forest (`tundra.ts` — reuses dead-grass + snow patches, no new sheet needed)
- [x] Mountain Pass (`mountain-pass.ts` — TODO(world): tree/cliff ring with area borders, item 5)

## Dry / Hot

- [x] Desert / Sand / Sandstone (`desert.ts`)
- [x] Badlands / Mesa / Clay / Canyon (`badlands.ts` — **PENDING ART**: no clay sheet, dirt stands in; no props)
- [x] Savanna (`savanna.ts`)
- [x] Scrubland / Chaparral (`scrubland.ts`)
- [x] Basalt / Rocky (`basalt.ts` — **PENDING ART**: no basalt sheet, dirt + rock stand in; no props)
- [x] Volcano / Lava / Obsidian (`volcano.ts` — **PENDING ART**: no lava/obsidian sheets, dirt + rock stand in; no props)
- [x] Ashland (`ashland.ts`)

## Forest

- [x] Forest (`forest.ts`)
- [x] Grass Plains (`plains.ts`; very flat, fewer props)
- [x] Grassland / Meadow (`meadow.ts`)
- [x] Autumn Wood (`autumn-wood.ts` — **PENDING ART**: needs recolored oak/prunus trees; ground only, no props)
- [x] Dense Forest (`dense-forest.ts`)
- [x] Taiga (`taiga.ts`)
- [x] Pine Barrens (`pine-barrens.ts`)
- [x] Dead Forest (`dead-forest.ts`)

## Urban

- [x] Urban (`urban.ts`)

## Progress

- Done: 25 of 25 — every biome is registered and guaranteed to appear at least once per world
  (coverage pass in `lib/biome/voronoi.ts` `ensureBiomeCoverage`; `index.ts` fails the build if one is missing).
- Pending art (biome generates with placeholder ground, no props; `TODO(art)` in each file):
  - Badlands: clay ground sheet
  - Basalt: basalt ground sheet (recolor of `rock`)
  - Volcano: lava + obsidian sheets
  - Autumn Wood: recolored (autumn) oak/prunus tree sheets
- Known art gap: `snow` and `ash` have ledge sets but NO water/void pond-shore sets, so pond/cliff
  ground patches in those biomes fall back to another material (lib/depth/paint.ts `ok()`).

## Notes for implementer

- `plains.ts` currently covers Plains only. Meadow needs its own biome file and climate placement, so the two don't overlap.
- Unused existing art: ground sheets `snow`, `ash`, `packed-dirt`; ledge sets `ledges-snow`, `ledges-ash`, `ledges-mud`; `fir-trees`, `hemlock-trees` (swamp only uses the dead hemlocks).
- Check `MATERIAL_ORDER` in `lib/config/biomes/index.ts` and add any new ground materials (e.g. `snow`, `ash`, `packed-dirt`) at the right layer.
- Check ledge/depth art coverage before placing new ledge families (see memory: depth art coverage).
- Reuse on-theme existing sprites before drawing new ones.
- Ground sheet gaps (clay, basalt, lava, obsidian, tundra) need new art or recolors of `rock`, `dirt`, `dead-grass`.
