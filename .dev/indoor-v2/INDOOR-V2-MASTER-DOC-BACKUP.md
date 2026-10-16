## Map V2 Interior Rooms Completion

Update this map generation tool to build real indoor rooms: /Users/notspencer/workplace/z-day/.claude/tools/data/maps

 All indoor rooms are sealed off.  They just have a floor and walls.And then the indoor rooms can have transition doors and stairs to the other places.  The rooms are one tile high or two tiles high at most.

 Here we generate the shape of the room and we connect all of the walls and the corner  pieces seamlessly, then we can just populate it with objects.

 1. Walls (seamless corners), + half-corners and rough walls for cave variation
  1b. Wall Decals - art, windows, ...
 2. Flooring
  2b. Floor decals - carpet, puddle, ...
 3. Ledges (1/2 high, full height), add water, voids, ground peaks/valleys to an indoor room
 4. Objects (world objects w/ hitboxes) - furniture, beds, etc
 5. Props (world objects w/ no hitboxes, decorative)

### Where things stand today (researched 2026-10-15)

**The v2 room builder is a placeholder.** `lib/indoor.ts` `buildRoom` makes every room 25x25, fills `ground-base` with the centre tile of `wood-plank`, and draws no walls, decals, ledges or objects. It places the way back in the middle of the top edge, a `cellar_hatch` down in the lower middle and `stairs_up` top right. Doors carry a `facing`, and the game's `arrivalTile` lands the player from it.

**The room list is still hand-written code.** `lib/config/indoors.ts` `ROOMS` lists 19 dev rooms (log cabin, farmhouse, bunker, sewer, shack) with `door` / `stairs` / `link` / `exits`. `lib/layout.ts` `layoutIndoor` places them on a preview plane, and `lib/build.ts` step 8 builds one map per room. Same-storey `link` rooms get no doors yet (`indoor.ts` TODO).

**The content is ready but unread.** `content/data/world/rooms/*.yaml` holds 438 rooms across 8 group files: every v1 room type, nested as v1 nested it, with each room's art by category. Schema: `content/data/world/rooms/_common.yaml`. Every v1 type, link and layer is documented in `.dev/features/map-v2/V1-ROOMS.md`. No generator code reads these files yet.

**Nothing links a building to its room.** Every `content/data/world/buildings/*.yaml` entry has `enters: null`. The overworld door into a room is the one `lib/area.ts` makes for the first `ROOMS` entry whose `door` is the area.

**The game is ready for rooms.** `MapSystem` already draws the `wall-decor` layer (wall decals over the `structures` tile in the same cell) and the three `wall-spill*` layers (what a shaped wall paints on the floor beside it). The v2 generator's `LAYER_NAMES` (`lib/tiles.ts`) has only the six ground/objects/structures layers, so room maps must add these.

### Inputs: what a room's YAML gives the builder

Each room in `content/data/world/rooms/*.yaml` names, per category, the art it draws from:

| Field | What it holds | Feeds |
|---|---|---|
| `depth`, `parent`, `entry`, `chance`, `joins` | The fixed nesting: the layer, the room entered from, the link type, odds the room exists, extra ways into a shared map | Room graph, doors, stairs, hatches |
| `size` | Floor cells inside the walls as `[min, max]` ranges from the v1 floorplans; `null` for networks and caves | Shape step |
| `skins` | Condition weights (abandoned, ransacked, rotted, overgrown, ...) | Every pass that swaps art by skin |
| `walls.sheets` / `shapes` / `extras` / `partitions` / `northDepth` | Material sheet weights, shaped re-draws, overflow sheets, cage or glass partitions, a 1- or 2-high north wall | 1. Walls |
| `wallDecals` | `wall-decals.json`, chance per plain north-run cell, kind weights, `lore` pins | 1b. Wall decals |
| `floor.sheets` / `rugs` / `rugChance` | Floor PNG weights, rug PNGs | 2. Flooring |
| `floorDecals` | Decal sheet, chance per cell, kind weights | 2b. Floor decals |
| `ledges` | Ledge sheet, chance, count, shapes, liquid, railing | 3. Ledges |
| `props` | One rule per object: sheet, object, chance, `at`, zone, skin swaps | 4. Objects |
| `decor` | Same shape, for walk-through objects | 5. Props |
| `containers` | Container id weights | Chests / Loot |

Art not drawn yet is a `sprite-placeholder` path with a `# TODO(art)` note. The builder should draw the placeholder, not skip the room.

### The pipeline v1 ran for one room

v1 built a room in `.dev/seed-map-generator/lib/interiors.mjs` `generateInteriorRoom` (a box room) or `lib/networks.mjs` `generateNetworkRoom` (tunnels, junctions, chambers). The order matters, because later passes test against earlier ones:

1. **Size and north wall.** Roll the size; a room's north wall is 1 or 2 rows (`northDepth`, `tallNorthWallChance` 0.5 unless the type fixes it).
2. **Doors decided first.** The way back and any wall links (`rollLevels`) fix their north-wall columns before any wall is painted, so the walls are drawn around the slots.
3. **Perimeter.** `paintRoomPerimeter`: a one-tile ring, corners first, then runs, with the floor inside.
4. **Layout.** Piers and a side room (`paintRoomInterior`), free-standing columns (`paintColumns`), a house floorplan's partitions (`lib/houses.mjs` `paintHouseLayout`), and mass walls in tall rooms (`paintMasses`).
5. **Floors and floor links.** Per-zone floors (`lib/floors.mjs` `paintZoneFloors`), then floor links (trapdoor, hole, stair well) on cells that keep the floor connected.
6. **Ledges** (`lib/indoor-ledges.mjs`), after floor links, before furniture.
7. **Furniture** (`lib/furniture.mjs` `placeZoneFurniture`), then fronting mats and link decals.
8. **Passage deeper in.** `openPerimeterPassage` cuts a south or side opening with a `doorway` threshold.
9. **Spawn.** `findRoomSpawn` spirals out from the middle to the nearest clear floor.
10. **Containers** (`lib/containers.mjs` `placeRoomContainers`), against walls only.
11. **Reachability.** `assertRoomConnected`: every floor cell and every door's approach is reachable from the spawn, or generation fails.
12. **Skin last.** `skinInteriorWalls` moves every template gid onto the material sheet and rolls decor, then `splitWallDecals` moves decals to `wall-decor`. Shaped walls add `wall-spill`, and `nibble-walls.mjs` may round corners.

The v2 builder should keep this order. Each pass should own a seeded stream (`seeded(`${room.id}:<pass>`)`) so adding a pass never moves another, as the area layers already do.

### 1. Walls

**The art.** Every material is one 10x10 sheet, `content/art/world/indoor/interior-walls/indoor-rooms-<material>.json`, with the same piece in the same slot (gid = firstgid + row * 10 + col). The grayscale template `indoor-rooms.json` names the 50 pieces:

| Family | Pieces | Use |
|---|---|---|
| `wall_*` | `wall_run_north`, `wall_west_run` / `wall_east_run` (+ `_alt`), `wall_run_south`, corner pieces (`wall_west_north_end`, `wall_east_south_end`, ...), `wall_run_north_end_east/west` beside a door slot, `wall_run_south_tee`, `wall_south_opening_jamb_west/east` | The perimeter ring |
| `face_*` | `face_fill`, `face_end` (+ `_east`, `_west`, `_alt`) | The face rows under a 2-high north wall |
| `pier_*` | `pier_north_cap`, `pier_run`, `pier_tee_from_band`, `pier_corner_*_to_south`, `pier_face_start/end` | Interior partitions one cell wide |
| `mass_*` | `mass_cap_north*`, `mass_west/east/interior`, `mass_face_start*` | A block of wall standing in the floor; network rock |
| `column_head` | with the floor cell below | Free-standing column |
| `floor_*` | `floor_plain_a/b`, `floor_edge_*` | The template floor under part-transparent walls |
| `void_fill` | | Beyond the walls |

**Overflow and shapes.** `indoor-rooms-<material>-ext.json` holds baked decor variants that overflowed the 1000-gid block, plus the hallway openings (`opening_corridor`, `opening_dark`, `opening_light`, `opening_south_fade`, with `_tall_top` / `_tall_foot`). Cave, mine, sewer and crypt materials also ship shaped re-draws: `indoor-rooms-<material>--<shape>.json` (`rounded-top`, `rough-damaged`, `bevel-chamfer`, `bumpy-varying`, `rocky-low-poly`). Their context tiles are in `indoor-wall-extras-<material>--<shape>.json`, and v1 picked them by `contextKey` in `lib/wall-shapes.mjs` from the art tool's `shape-tables/<shape>.json`. The rough cave walls the checklist asks for are these shapes.

**How v1 connected the pieces.** Walls are a mask first, art second. v1 painted everything with template gids, then moved each gid onto the material sheet at the end (`skinInteriorWalls`). Corners go first so no run overwrites one. A cell beside a door slot takes the `_end_east/west` piece so the band closes on the cut side. A tall north wall stacks `face_fill` rows down to `face_end`. The side runs roll `_alt` per cell (`sideRunAltChance` 0.5). Nibble walls (`lib/nibble-walls.mjs`) are pre-baked per-room patches keyed by a layout hash, so they cannot be reused for new layouts. v2 should treat them as optional.

**Half-corners.** The interior sheets have no half corners. Rounded and stepped corners come from the shapes above and the nibble patches.

**Hallways** are door types `hallway_north` and `hallway_south` (`content/data/world/props/doors.yaml`). They are drawn by stamping the material's `-ext` opening pieces into the wall and putting a clear threshold on the floor cell.

**Rules to keep:**
- A pier column is never a door column, or the pier blocks the tile in front of the door.
- Interior walls never go above 2 rows tall, or they hide the player.
- `partitions` (cage, glass) replace the material only on interior partitions, chosen once per room.
- A wall cell takes the material of the floor zone it faces (`houses.mjs` `houseWallMaterials`), so seams fall on cell edges.

### 1b. Wall decals

**The art.** One overlay sheet, `content/art/world/indoor/interior-wall-decals/wall-decals.json`. Tile names are `<base piece>_<kind>` (e.g. `wall_run_north_window_boarded`, `face_fill_pipe`), 458 kinds over 15 base pieces. A decal is drawn on the `wall-decor` layer over the matching base piece in the same cell.

**How v1 placed them:**
- Each plain north-run cell rolls `wallDecals.chance`, then a kind by weight.
- The YAML weights already fold in the v1 type's weights, its zone multipliers, and the material's multipliers (a bunker grows pipes, not posters).
- Windowless materials never roll `window_*`. Cage and glass walls take no decals.
- `lore` pins are placed once per room on chosen columns: plot clues, signs, door trims.
- A tall wall's lower face row has its own low roll (`lowChance` 0.15, vent or crack).
- Kinds in `decor.continueDown` (pipes, tall windows, chains, roll-up doors) carry on into the `face_end_<kind>` tile below.
- A room's wall shape may forbid decals: only `flat-90` and `rough-damaged` carry them (`shapes.decals`).

**v2 needs:** the decal kind lists from the YAML, the base-piece lookup from `wall-decals.json`, and the `wall-decor` layer on room maps.

### 2. Flooring

**The art.** Every floor is a registered ground sheet in `content/art/world/tilesets.json` (36 interior floors, 5 columns x 4 rows). v2's ground helpers (`lib/tiles.ts` `groundGid`, `Piece`, `CENTER_VARIANTS`) already address them.

**How v1 laid floors** (`lib/floors.mjs` `paintZoneFloors`):
- Each zone rolls one material from its weights, and each cell rolls a centre variant by the skin's weights (`variants`, e.g. `[0.42, 0.2, 0.16, 0.12, 0.1]` for plain then variants 1-4).
- A door slot's cell takes the zone below it.
- Liquid floors (the boathouse slip) are their own material and block placement.

**Rugs** are rectangles from RECTS sheets (`rug-braided`, `rug-red`, ...): the largest that fits inside the zone, nearest its middle, off every passage, built from the 15-piece corner/edge/centre layout.

**Art gaps:**
- `packed-dirt` and `dock-plank` existed in v1 (`src/assets/sprites/tiles/ground/16x16-*.png` at commit `93459128^`) and in the art tool's `variants/`, but were never shipped to `content/art/world/indoor/interior-floors`. 60 rooms use `packed-dirt` and currently draw the placeholder. Regenerating them with `.claude/tools/art/world/terrain/ground` fixes this.
- `rock`, `swamp-water`, `sewer-sludge` and `radioactive-sludge` floors have no art yet.

### 2b. Floor decals

**The art.** 43 registered ground sheets in `content/art/world/indoor/interior-floor-decor` (`cabin-floor-decals`, `floor-litter`, `bunker-wayfinding`, ...). Multi-cell decals are named `<kind>_<col>_<row>` (`bear_skin_0_0` ... `bear_skin_2_1`).

**Blocker.** v1 found each decal's cell by name from a `decals` list on the sheet's `tilesets.json` entry: 39 sheets had one. The current `content/art/world/tilesets.json` has no `decals` lists, so v2 cannot address decals by kind. The ground art tool still writes them (`generate-ground-tiles.py`: "names land in tilesets.json as `decals`"). The migration to `content/art` dropped them. Restore them first.

**How v1 laid them.** All on `ground-overlay`, except scattered decals on `ground-decor`; each kept off passages and earlier passes:

| Pass | What | Example |
|---|---|---|
| Decals | Each open floor cell rolls `chance`, then a kind by weight times the zone's multiplier | Stains, glass, litter |
| Stamps | One multi-cell decal per zone, whole on open floor | Bear-skin rug, standing water |
| Doormat | A 3x1 mat inside the front door | Storefront entry mat |
| Runner | A 1x3 carpet runner down the front door's column | Church aisle |
| Lines | Painted stall or walkway lines | Garage bays, barracks hall |
| Thresholds / sills | A 3x1 strip across a doorway or under a wall pin | Armory hazard strip, lab blast-door sill |
| Liquid edge | The `_0` cells along a floor cell whose south neighbour is liquid | Dock lip over the boathouse slip |

The room YAML's `floorDecals` keeps the scatter and stamp passes (sheet, chance, kinds). The other passes are listed in `V1-ROOMS.md` by floor set; v2 can add them as needed.

### 3. Ledges

See **Cliffs / Ledges** below.

### 4. Objects (with hitboxes) and 5. Props (no hitboxes)

See **Place Objects** below. The room YAML splits them already: `props` collide (`objects` layer), `decor` is walk-through (`ground-decor` layer). That follows v1's `walkable` flag and the `indoor/decor` sheet folder.

## Algorithms

**Building stories:**
Attic (Story N+)
Ground floor (Story 0)
Basement (Story N-)

**Floor plan types**
Open room walls (more like man-made buildings - residential houses, hospitals, buildings): https://en.wikipedia.org/wiki/Maze_generation_algorithm#Recursive_division_method
church underground -> BSP Trees
Dungeons/caves -> Cellular Automata
Mines -> Tunneling Algorithms

### What v1 actually did (researched 2026-10-16)

v1 had **none** of these four algorithms. Grepping `.dev/seed-map-generator/lib` for `cellular|automat|bsp|subdivid|recursive|random walk` finds only comments.
- **Buildings** were a wall ring plus either a hand-authored floorplan (`lib/houses.mjs`: 157 plans over 69 kinds, picked from a list and mirrored E–W 50% of the time) or 1–2 random vertical piers with a gap (`paintRoomInterior`).
- **Every underground map was the same lattice network** (`lib/networks.mjs` `growGraph` + `carveNetwork`). Sewers, mines, caves, crypts and labs all came out as 2–3-wide straight tunnels on a 10–14-cell grid, with square chambers at junctions. Caves (`desert-cave`, Quarry Cave) were lattice networks with rock walls. The rendered v1 maps at commit `4a522cb` confirm this: the Desert Cave (28×31) and Vesper Mine (58×47) read as street grids, not as caves or mines.

v1 earned its keep elsewhere, and v2 should keep these parts unchanged:
- the **commit → flood-fill → undo** guard (masses, floor links, furniture) and the final `assertRoomConnected` BFS;
- the north-wall **door slots decided before any wall is painted**, with arrival two cells in, facing down;
- the **mask-first, art-last** wall painting (`classify` → piece → `skinInteriorWalls`);
- the art-driven layout rules below.

**Two hard art constraints from v1** that every algorithm here must respect (`lib/tiles.mjs:447-451`, `networks.mjs:396-415`):
1. **Junction rule.** There is no piece for a wall band that turns north. A horizontal interior wall cannot corner into a vertical one, and the perimeter cannot jog mid-run. The pieces that do exist:
   - a vertical wall hanging off a horizontal band above it (`pier_tee_from_band`);
   - a vertical wall landing on the south perimeter (`pier_*` → `wall_run_south_tee`);
   - a horizontal wall starting at the west or east perimeter (`wall_run_north` with `wall_run_north_end_east/west` on its cut end).
 -> /Users/notspencer/workplace/z-day/.dev/seed-map-generator

   Every other junction must stop at least 1 cell short, **and that gap is the doorway**. v1 authored every floorplan around this; v2's algorithms build it in.
2. **Rock thickness rule.** Wherever rock separates two floors vertically, it needs at least 3 rows (a cap row plus 2 face rows), or the mass art cannot draw it. v1's `fillThinWalls` turns any thinner vertical run of rock into floor. Interior walls are never taller than 2 rows (`config/interiors.mjs:36`), or they hide the player.

### 0. From 438 YAML rooms to maps

The YAML has one entry per v1 *zone*, so most entries are not maps of their own. **207 rooms enter by `doorway`**: they are the kitchen, hall and bathroom of one house, or the exam rooms off one clinic corridor. Building each of them as a separate 25×25 map (what `lib/indoor.ts` does today) loses the house.

**Rule: one map per storey of a building, or per underground level.**
- A **map root** is a room whose `entry` is anything but `doorway`: `door` from the overworld or a parent room, `stairs-*`, `ladder-*`, hatches, holes, `mine-*`, `cave-mouth`, `wall-vent`, …
- A map's **zones** are its root plus every room reached from it through `doorway` links, transitively, at the same `depth`. Each zone keeps its own YAML entry for art, props, decals and containers. The zone's `size` is its floor target. Its `chance` is rolled per world (`seeded(`${zone.id}:exists`)`), and a zone that fails the roll is left out of the plan.
- The map id is the root's id (`suburbs-two-story-kitchen`). Ids of the other zones live on as zone labels in the map's `zones` RLE (same encoding as the area `zones-tag.ts` export), so props, floors and the spawn tables can still target them by id.
- `joins` (many ways into one shared map) add extra **link slots** to that root's plan; they never create another map.

This turns 438 rooms into about 200 maps. That count is the generator's real workload, and it is the right size for v1's `maxTotal`-style budgets, if those are ever needed.

### 1. Which algorithm builds a map

Add one optional field to `_common.yaml`: `plan: '' | division | box | bsp | cave | mine | network`. Empty means "infer", which is what all 438 rooms do today:

| Inferred when the root… | `plan` | Rooms today |
|---|---|---|
| has a `size` and ≥ 2 zones | `division` | houses, two-storey houses, clinics, barracks, offices, motels, mess halls, shops… |
| has a `size` and 1 zone | `box` | sheds, cellars, vaults, adit huts: v1's box room (ring + piers + columns), ported as is |
| `size: null` and the entry or a wall sheet is `mine-*` / `shored-earth`, or the v1 comment says `network mines-*`, `mine`, `mine-deep` | `mine` | quarry-mines adits, galleries, workings, flooded, motherlode; secret-mineshaft; rock-caves mine-deep; log-cabin cellar tunnel |
| `size: null` and the entry is `cave-mouth` / `rope-hole` / `dirt-hole` into a rock or ice map, or the room id ends in `cave`, `cavern`, `lake`, `river`, `cenote` or `hollow` | `cave` | rock-caves cave and underground river, glacier ice cavern and frozen lake, quarry cave, hidden-temple cenote, the-hollow |
| `size: null` and the walls are `crypt-stone` / `ossuary-bone` / `gothic-stone` / `bunker-*` / `clinical`, or the room is an arena or boss lair | `bsp` | haunted church, crypt, catacombs; bunker L1, lab L2/L3; power-plant galleries; facility hall; every boss arena |
| `size: null` with `sewer-brick*` or `duct-steel` walls | `network` | sewers, sewers-main, pipe-city hub, sludge galleries, vent crawl, tram platform: the v1 lattice, which reads right for man-made pipe systems, ported as is |

The inference lives in one function (`planKind(root)`), and an explicit `plan:` in the YAML always wins. That gives authors an escape hatch without touching code.

### 2. The common plan model

Every algorithm outputs the same `Plan`, and every later pass (walls, floors, ledges, furniture, links, containers, spawn) reads only the `Plan`, never the algorithm:

```ts
type Cell = 0 /*VOID*/ | 1 /*ROCK*/ | 2 /*WALL thin*/ | 3 /*FLOOR*/ | 4 /*LIQUID*/;
interface Plan {
  w: number; h: number;
  cell: Uint8Array;              // the mask; WALL is a 1-cell building wall, ROCK is solid mass (caves, mines, crypts)
  zone: Int16Array;              // index into zones, -1 = none
  zones: { id: string; role: string; rect: Rect }[];   // id = YAML room id or a generated role ('tunnel', 'chamber', 'alcove', 'stope', 'corridor', …)
  walls: 'ring' | 'mass';        // which painter draws it (section 9)
  northDepth: 0 | 1;             // from the root's walls.northDepth
  slots: Slot[];                 // north-wall link slots and floor-link spots, each { x, y, kind: 'wall'|'floor'|'south', zone }
  doorways: Point[][];           // cut gaps; later passes keep them and their approach cells clear
  stats: { floorCells: number; attempts: number; kind: string };
}
```

**Invariants every builder must hand back** (asserted in `lib/rooms/verify.ts`):
- one 4-connected floor region (LIQUID counts as floor only for liquid zones), reached from the entry slot;
- the junction rule (ring plans) or the rock thickness rule (mass plans), already satisfied;
- at least as many legal slots as the map has links (root entry + children + `joins`);
- `floorCells` within the kind's target band (section 13).

**Reroll, then fall back.** A builder that fails an invariant reruns on `seeded(`${root.id}:plan:${attempt}`)`, up to 8 attempts. After that it falls back one step: `cave → bsp`, `mine → network`, `division → box`, `bsp → network`. The fallback is recorded in `stats.kind`, and verify warns. Generation never throws for content, as with the area layer's degrade chain.

### 3. Building storeys

**Storey comes from `entry`, not `depth`.** `depth` counts layers (stairs-up and stairs-down are both +1), so the storey sign has to be derived:

| entry | storey change |
|---|---|
| `stairs-up`, `ladder-up` | +1 (an upstairs, a loft, an attic, a belfry) |
| `stairs-down`, `trapdoor`, `cellar-door`, `cellar-hatch`, `ladder-down`, `hole`, `bunker-stairs-down`, `bunker-hatch`, `manhole`, `grate-hole`, `dirt-hole`, `rope-hole`, `mine-*` (except `mine-adit`) | −1 |
| `door`, `doorway`, `bunker-bulkhead`, `mine-adit`, `cave-mouth`, `wall-vent`, `mine-drift` | 0 (same storey; `door` off the overworld is storey 0) |

`storey` is written onto each map (`GameMap.storey`) and replaces `layout.ts`'s inference from `door`/`stairs`.

**One building, one footprint.** A building's storeys share an outline, so they read as the same house:
1. **Ground floor (0)** is planned first. Its outer rectangle `W×H` comes from its zones (section 4.1).
2. **Upper storeys (+1…)** reuse `W` exactly and `H` within ±1, and are re-divided for their own zones.
3. **The attic (topmost `ladder-up` storey of a house, barn or church)** uses `W × round(0.6·H)`. It has `northDepth 0`, no partitions (a single `box` zone), and the long sides are drawn with the `mass` painter, one cell thick, so the roof slope reads as a low wall.
4. **The basement (−1)** reuses `W×H` or shrinks to its own zones' area, whichever is smaller. It always gets `northDepth 0`.

**Stairs line up between storeys.** The stair (or ladder, or hatch) linking storey *s* to *s±1* sits at the same building-relative `(x, y)` on both maps. The ground floor picks the spot, and the storey above or below plans around it: that cell and its 2 approach cells are pre-reserved (`slots` kind `floor`) before division runs. Stair runs face south, east or west, never north (the v1 art rule); arrival is 2 cells before the near end, facing away from the flight, as v1's `stairFootprint` did.

**Hospitals and other multi-storey buildings.** The YAML has no upper hospital floors today; the only level change is the morgue (`stairs-down`). To get the hospital with several floors, author the storeys as rooms. The generator needs no special case:
```yaml
- { id: hospital-ward-2f, entry: stairs-up, parent: hospital-clinic-corridor, depth: 2, size: { width: [10, 12], height: [8, 9] }, … }   # ward floor
- { id: hospital-ward-2f-corridor, entry: doorway, parent: hospital-ward-2f, … }      # its zones, as on the ground floor
- { id: hospital-ward-2f-isolation, entry: doorway, parent: hospital-ward-2f-corridor, … }
```
A building with ≥ 3 storeys gets a **stair core**: one 3×3 block at the same spot on every storey, holding the up and down stairs, so the player climbs in one place. The corridor spine (section 4.2) always touches it.

### 4. Recursive division (`plan: division`) — houses, clinics, offices, barracks

The algorithm is the maze-generation *recursive division* method adapted to floorplans. It splits a rectangle with a wall, leaves one gap in that wall, and recurses into both halves. A maze divides until every chamber is 1 cell wide; a floorplan divides until **every chamber is one YAML zone**, and the split positions are chosen so each chamber gets the area its zone asks for (a slice-and-dice treemap).

**4.1 Footprint.**
- `area = Σ zone floor targets × 1.12` (slack for interior walls). Each target is `rand(size.width) × rand(size.height)` on `seeded(`${zone}:size`)`.
- Building classes set the aspect: house 1.2–1.6, clinic/hospital/office/barracks 1.6–2.6 (long buildings), mess hall/warehouse 1.3–2.0.
- `W×H` = the floor rectangle plus the 1-cell ring and `northDepth` face rows. Clamp to 7 ≤ W ≤ 31 and 5 ≤ H ≤ 20 (v1's floorplan limits).
- The ground floor of a multi-storey building also reserves the stair spot here (section 3).

**4.2 Corridor spine (hospital, office, school, motel, barracks; any plan with ≥ 5 zones).**
- If a zone's role is `corridor` or `hall` (the YAML `hospital-clinic-corridor` is `[2,2]×[9,10]`), it becomes a **spine**: a straight band of width 2 (or 3 if `W ≥ 22`).
- The spine runs E–W across the middle (or N–S when `H > W`). It touches the entry zone and the stair core.
- Division then runs separately on the two sides of the spine. Every zone on a side gets a doorway onto the spine, so the hallway reads as a hallway, and no room is reached through another room.
- Houses with a `hall` zone get a short spine from the front door instead.

**4.3 Division.** `divide(rect, zones)`, where `zones` is an ordered list:
1. **Order.** The entry zone comes first, then a BFS over an adjacency-preference graph. Defaults below; a `near: [ids]` YAML field can override.
   - `kitchen↔living`, `living↔hall`, `hall↔bedroom|bathroom|kids`, `landing↔bedroom|kids|bathroom`;
   - `waiting↔corridor`, `corridor↔exam|surgery|pharmacy|radiology|er`;
   - `bunks↔office|supply|showers`.
2. **Axis.** Split the longer side, or the shorter one when `long/short < 1.25` (random). **Prefer vertical splits at the top level.** A vertical wall running the full height uses only legal junctions: `pier_tee_from_band` under the north wall, `wall_run_south_tee` at the south. Horizontal walls come later, inside a column, where each starts at the perimeter side or stops short of a vertical wall.
3. **Group split.** Cut the ordered list into two contiguous groups whose area ratio best matches a split position. The entry zone's group goes to the half holding the front door column; the stair zone's group goes to the half holding the stair spot.
4. **Position.** `split = round(rect.len × areaShare) ± jitter(1)`. Clamp so both halves keep each zone's minimum (3 floor cells, or 2 for `corridor` / `hall` / `bathroom` / `closet` roles). Never put a vertical wall on or next to a door column or a reserved stair cell.
5. **Wall + gap.** Draw the dividing wall (`WALL`, 1 cell; a horizontal wall gets a face row below it when `northDepth = 1`). Then cut **exactly one doorway** in it:
   - A **horizontal wall** whose end meets a vertical wall stops 1–2 cells short of that vertical wall (the junction rule), and that shortfall *is* the doorway. Otherwise the doorway is centred on the overlap of the two zones' walls.
   - A **vertical wall** gets its gap 1 cell inside the shared edge of the two zones that should connect (adjacency graph first), never in the top `1 + northDepth` rows.
   - Doorway width: 1 for houses, 2 for clinics, hospitals, barracks and warehouses (stretchers and crowds).
6. **Recurse** into both halves until each holds one zone. The leaf rectangle (minus walls) is that zone's floor.

**4.4 Loops.** A tree of single gaps makes every house a dead-end tree. After division, each interior wall segment between two non-adjacent-in-tree zones gets a second doorway with `loopChance` (house 0.15, clinic/hospital 0.3, barracks 0.2), on the condition that it doesn't land on a door column, a stair cell or a pier junction. This gives the "run in a circle round the kitchen" loop the area layer asks of streets.

**4.5 What it guarantees by construction.**
- Connectivity: a spanning tree of gaps.
- The junction rule: horizontal walls stop short of vertical ones.
- No room behind another room on a spine side.
- Zone sizes within ±1 cell of the YAML targets.

Only furniture can break connectivity later, and the v1 commit/flood/undo guard catches that.

### 5. BSP trees (`plan: bsp`) — crypts, church undergrounds, bunkers, labs, boss lairs

Binary space partitioning gives the "chambers joined by corridors" dungeon look: rooms of varied size, every one off a passage, all in a solid rock mass.

1. **Canvas** sized from the kind's target (section 13), e.g. crypt 38–46 × 30–36. All `ROCK`.
2. **Partition.** Recursively split the canvas while `leaf.w ≥ 2·minLeaf.w` or `leaf.h ≥ 2·minLeaf.h` (crypt `minLeaf` 10×8), up to `maxDepth` 5.
   - Split the longer axis at `ratio ∈ [0.38, 0.62]` (`seeded(`${id}:bsp`)`).
   - Stop early with chance 0.15 below depth 3, so some chambers stay large.
3. **Chambers.** In each leaf, carve a rectangle inset 1–2 cells from the leaf edge, covering `fill ∈ [0.55, 0.9]` of the leaf, at least 4×3.
   - Crypt and catacomb chambers chamfer their corners at 45° (1–2 cells; the shaped `crypt-stone--bevel-chamfer` art draws them).
   - A leaf whose aspect exceeds 2.2 becomes a **gallery**: a 3-wide burial corridor with niches (`alcove` cells every 2–3 cells along both long walls).
4. **Corridors.** Walk the tree bottom-up and join each pair of sibling subtrees. Pick the two closest chambers across the split, and carve an L-shaped corridor of `corridorWidth` (crypt 2, bunker/lab 3) between facing walls.
   - Corridors run straight from a chamber's wall to the turn, so the 3-row rock rule holds at the bend; the turn is chamfered for crypts.
   - This yields a spanning tree. Then add `extraLoops` (0.15 × leaf count) corridors between random non-sibling chambers whose path crosses no third chamber.
5. **Special leaves.**
   - The **nave / arena**: in a boss lair, an arena or the haunted church, the largest leaf merges with one neighbour into a single big room and gets `role: arena`. The church nave keeps v1's authored mask option (`arena.mask`) for its cross shape.
   - **Dead ends** (chambers with one corridor) become `alcove` / `vault` roles, where loot and the `door` slots of the child rooms (`vesper-family-vault`, `ossuary`) go.
6. **Clean-up.** v1's `fillThinWalls` enforces the 3-row rock rule, then the floor is cropped to its bounds plus a 2-cell margin.

Roles written to `zone`: `chamber`, `gallery`, `corridor` (`tunnel` for the existing YAML props), `alcove`, `arena`/`nave`, `vault`. The room YAML's props already target `tunnel`, `junction`, `alcove` and `arena`, so `corridor` cells carry the `tunnel` role and corridor crossings the `junction` role.

### 6. Cellular automata (`plan: cave`) — natural caves

Caves should be the most organic maps: lumpy chambers, pinches, pillars, no straight lines.

1. **Canvas** sized from the target (cave 44–56 × 34–44; frozen lake, river and cenote bigger in their long axis).
2. **Seed.** `cell = hashAt(seed:cave, x, y) < fill ? ROCK : FLOOR`, with `fill = 0.47`. The outer 2-cell border is forced to `ROCK`.
3. **Shape (two phases, 7 iterations).** `N1` = rock count in the 3×3 window, `N2` = in the 5×5:
   - iterations 1–4: `ROCK if N1 ≥ 5 or N2 ≤ 2`. The `N2 ≤ 2` term plants pillars inside big open areas, so they don't become empty halls.
   - iterations 5–7: `ROCK if N1 ≥ 5`, which smooths the walls.
4. **Regions.** Flood-fill floor regions.
   - Regions under `minRegion` (40 cells) are filled to rock.
   - The rest are **joined, not dropped**: from each region's floor cell nearest the main region, run a short biased drunk-walk tunnel (70% of steps toward the target, width 2) until it touches the main region.
   - The joins are the cave's narrow passages and become `tunnel` cells; this keeps more of the cave than "keep the largest region" does.
5. **Art fit.**
   - Apply the 3-row rock rule (`fillThinWalls`).
   - Remove rock specks under 4 cells, and grow any pillar to at least 2×3 so `mass_*` art can draw it.
   - Widen any floor choke under 2 cells: dilate it by one cell where the rock behind is ≥ 4 thick.
6. **Water (by root role).**
   - `underground-river`: a noise-driven channel 2–3 wide crossing the long axis, as `LIQUID`, with 2 shallow fords left as floor so the map stays connected.
   - `frozen-lake` / `cenote`: the largest chamber's lowest 40% (by y) becomes `LIQUID` (ice or water), ringed by 2 cells of shore.
7. **Zones by clearance.**
   - A distance transform from rock gives each floor cell's clearance. Clearance ≥ 3 inside a region of ≥ 60 cells is `chamber` (`cavern`).
   - Clearance ≤ 1 runs are `tunnel`.
   - Floor cells with exactly one floor neighbour after 2 erosion passes are `alcove`.
8. **Accept** only if `0.36 ≤ floorShare ≤ 0.55`, the largest chamber is ≥ 120 cells, and there are enough north-wall slots (a 3-wide START-over-END face, v1's `slotCandidates`). Otherwise reroll.

### 7. Tunneling (`plan: mine`) — mines, adits, shafts

Mines are dug, not grown. Long straight drifts follow a vein, branch off at right angles, and open into stopes where the ore was. An **agent-based tunneler** produces that look; a lattice cannot.

1. **Canvas** from the target (galleries/workings 44–56 × 36–46; adit 16–20 × 16–20; shaft/raise 12–16 × 14–18). All `ROCK`.
2. **Agents.**
   - One tunneler starts at the entry slot (an adit or drift on the north wall, or a ladder/winze landing).
   - Each `joins` entry adds one more tunneler from its own slot spread along the north and side walls. The quarry galleries get 4 (one per adit), so the shared map really is reached from 4 places.
   - Each agent has `{ x, y, dir, width, life, sinceTurn }`.
3. **Step** (per agent, round-robin, `seeded(`${id}:tunnel`)`):
   - Carve a `width×width` brush. Width is 2 for drifts, or 3 for the first agent of a `galleries` / `workings` map (the main haulage way).
   - If `sinceTurn ≥ minStraight` (5): turn 90° with `turnChance` (0.12). Never reverse, and never turn toward the canvas margin.
   - With `branchChance` (0.06, at most 6 branches per map), spawn a child agent perpendicular, at `width` 2 and `life × 0.6`.
   - With `stopeChance` (0.04, after 8 steps), carve a stope: a 5–8 × 4–6 room off the drift's side, joined by a 2-cell crosscut. It gets `role: stope`; the motherlode's crystal cavern is one large stope (14–18 × 10–14).
   - Hitting carved floor that is not your own last 4 cells: **join** with `joinChance` (0.35), which makes a loop and kills the agent. Otherwise stop 3 cells short (the rock rule) and turn.
   - `life` −1 per step (30–60 at start); dead-end tips become `alcove`.
4. **Termination.** Stop when every agent is dead or `floorShare ≥ 0.28`. Restart a dead agent from a random drift cell while `floorShare < 0.18`.
5. **Features.**
   - **Rails** (`mine-rail` decor) along every straight drift ≥ 8 cells, on the 3-wide haulage way only.
   - **Winze, ladder-hole and ore-pass** floor slots go at dead ends and stope centres, so the way down is always at the end of something.
   - The **flooded** variant fills the lowest 30% of drift cells (by y) with `LIQUID`, leaving a 1-cell dry ledge along one side wherever the drift is 3 wide (`channel`, as v1's flooded network did).
6. **Clean-up.** Apply the 3-row rock rule and v1's `bevel` on the inside of turns (1 cell) for the `rough-damaged` and `rocky-low-poly` shapes.

Zones: `tunnel` (drift), `junction` (3+ directions meet), `alcove`, `stope`, `shaft` (the landing under a winze or ladder). These are the zone names the YAML props already use.

### 8. Network (`plan: network`) — sewers, vents, pipe hubs

Port v1's `growGraph` + `carveNetwork` + `classify` unchanged into `lib/rooms/network.ts`, with the per-network table from `CONFIG.networks` moved into YAML (`planParams` on the root). Man-made pipe grids should look like a grid; that was v1 working as designed.

### 9. Painting walls from the plan

Two painters, chosen by `plan.walls`:

- **`ring`** (`division`, `box`): port v1's `paintRoomPerimeter`, `paintHouseLayout` and `paintRoomInterior`, but driven by the plan's `WALL` cells instead of authored pier/partition lists.
  - A vertical run of `WALL` from a band down is `pier_tee_from_band` → `pier_run` … → `wall_run_south_tee`, or `pier_north_cap` under a gap.
  - A horizontal run is `wall_run_north` with `_end_east`/`_end_west` on its cut end, plus a `face_end` row under it when `northDepth = 1`.
  - Each wall cell takes the material of the zone it faces (`houseWallMaterials`, checking the cell below first), so seams fall on cell edges between zones with different YAML walls.
- **`mass`** (`bsp`, `cave`, `mine`, `network`): v1's `classify` → `paintWalls`.
  - Rock directly above floor is `END`, two above is `START`, and within `rockDepth` of anything visible is `CAP`; everything else is `VOID` (`void_fill`).
  - Pieces come from the `mass_*` / `face_*` / `pier_*` families.
  - Then the room's rolled shape (`--rough-damaged`, `--rocky-low-poly`, …) swaps pieces by v1's `contextKey` tables, and `wall-spill` is added.

Both painters write template gids. `skinInteriorWalls` moves them onto the rolled material sheet last, and `splitWallDecals` moves decals onto `wall-decor`. The room maps therefore need `LAYER_NAMES` + `wall-decor`, `wall-spill`, `wall-spill-w`, `wall-spill-e`.

### 10. Links, slots and arrival

- **Wall links** (door, doorway, bunker-bulkhead, mine-drift, wall-vent, mine-adit) need a north-wall slot: 3 columns of plain north wall (START over END on mass plans) with walkable floor 2 rows below.
  - Ring plans make slots wherever the north wall is plain.
  - Mass plans use v1's `slotCandidates`, and a plan with too few slots rerolls.
  - The entry from the overworld always takes the slot nearest the top centre.
- **Floor links** (stairs, ladders, hatches, holes, winzes) go on a floor cell in their zone where the footprint and 2 approach cells are open and **the floor stays connected** (v1's brute-force flood per candidate; fine at these sizes). They keep 2 cells (Chebyshev) from every other link.
- **Arrival:** wall links land 2 cells in, facing down. Floor stairs land 2 cells before the near end, facing away. Every link writes `facing` (the game derives the arrival tile from it), plus an explicit `arrival` when the cell has no open tile in that direction.
- The YAML `entry` names map to game interactable ids in one table (`lib/rooms/links.ts`). For example:
  - `mine-drift` → `doorway`
  - `bunker-stairs-down` → `stairs_down` (steel style)
  - `dirt-hole` → `ladder_hole_dirt`
  - `grate-hole` → `ladder_hole_grate`
  - `rope-hole` → `mine_rope_descent`
  - `cellar-door` → `doorway` + `stairs_up` back

  `Door.type` in `lib/types.ts` widens to the full id list in `content/data/world/props/{doors,hatches,ladders,stairs}.yaml`.

### 11. Zones: the contract with later passes

Every plan writes `zone` per cell, and `zones[]` with `id` and `role`.
- **Division zones** carry the YAML room id. Their props, floors, decals and containers come from that room's entry.
- **Generated roles** (`tunnel`, `junction`, `alcove`, `chamber`, `stope`, `arena`, `gallery`, `vault`) match the `zone:` values the room YAML props already use: tunnel 203, junction 375, alcove 222, arena 36 rules.

Furniture (`lib/rooms/furniture.ts`), floors and containers read only `zoneOf(i)` and the zone rects, exactly as v1's `placeZoneFurniture` did. The map JSON also carries the zone RLE, which the spawn tables can use later: hostile spawns prefer `alcove`/`tunnel`, rodents prefer `kitchen`/`basement`.

### 12. Validation (`lib/rooms/verify.ts`, every run)

1. Floor is one 4-connected region from the entry slot, counting placed solids (v1 `assertRoomConnected`).
2. Every link's approach cell is reached; every doorway gap is open.
3. Junction rule (ring) / 3-row rock rule (mass): no `WALL` cell whose neighbourhood needs a missing piece, and no vertical rock run under 3 between floors.
4. Storey alignment: the paired stair or hatch cells of storeys *s* and *s±1* share building-relative coordinates.
5. `floorCells` within the kind's band; the zone areas of a division plan within ±1 cell of their targets.
6. Stats per map (`attempts`, `kind`, fallback taken, `floorCells`, `zones`) are written to `stats`. A fallback is a warning, never a failure.

Also write `floorCells` onto the map. The game's indoor enemy cap is `width × height / INDOOR_TILES_PER_ENEMY` (50, `src/entities/actors/EnemyTypes.ts:60`), which counts rock and void. A 56×44 cave would get 49 enemies before the tier cap. Switching the game to `floorCells / 50` keeps the existing tuning meaningful for mass plans.

### 13. Recommended thresholds (starting values; all live in `lib/config/rooms.ts` and can move to YAML `planParams`)

| Plan | Size target (cells) | Shape knobs | Accept band |
|---|---|---|---|
| `division` house | Σ zones × 1.12; aspect 1.2–1.6; W 9–18, H 7–14 | doorway 1, `loopChance` 0.15, split jitter ±1, min zone 3 (hall/bath 2) | zones ±1 cell of target |
| `division` clinic, hospital, office | Σ zones × 1.12; aspect 1.6–2.6; W 14–31 | spine width 2 (3 if W ≥ 22), doorway 2, `loopChance` 0.3 | every zone touches the spine |
| `division` barracks, mess | Σ zones × 1.1; aspect 1.3–2.0 | doorway 2, `loopChance` 0.2 | |
| attic | W × 0.6H | single zone, mass long sides | |
| `bsp` crypt / church under | 38–46 × 30–36 | minLeaf 10×8, ratio 0.38–0.62, maxDepth 5, fill 0.55–0.9, corridor 2, chamfer 1–2, `extraLoops` 0.15 | floorShare 0.28–0.45 |
| `bsp` catacombs | 44–52 × 36–44 | as crypt; gallery when aspect > 2.2, niches every 2–3 | 0.25–0.42 |
| `bsp` bunker, lab | 36–44 × 28–36 | minLeaf 11×9, corridor 3, no chamfer, `extraLoops` 0.2 | 0.30–0.48 |
| `bsp` boss lair, arena | 40–50 × 32–40 | arena = largest leaf + 1 neighbour, ≥ 18×12 | arena ≥ 200 cells |
| `cave` | 44–56 × 34–44 | fill 0.47, 4 + 3 iterations, minRegion 40, join width 2, min pillar 2×3, min choke 2 | floorShare 0.36–0.55, chamber ≥ 120 |
| `cave` river / lake | 52–60 × 36–44 | river width 2–3 with 2 fords; lake = 40% of largest chamber | as cave |
| `mine` galleries / workings | 44–56 × 36–46 | minStraight 5, turn 0.12, branch 0.06 (≤ 6), stope 0.04 (5–8 × 4–6), join 0.35, life 30–60, width 2 (main 3) | floorShare 0.18–0.28 |
| `mine` adit / raise | 16–20 × 16–20 | one agent, life 14–22, stope 0.1 | 0.15–0.30 |
| `network` | v1 table (`CONFIG.networks`) | unchanged | v1 |

**Reroll budget:** 8 attempts, then fallback (section 2). **Seeds:** every builder draws only from `seeded(`${root.id}:<builder>:<attempt>`)` and `hashAt`, so changing one room never moves another, as with the area layers.

### 14. YAML additions (`content/data/world/rooms/_common.yaml`)

```yaml
plan: ''          # '' = infer (section 1) | division | box | bsp | cave | mine | network
planParams: null  # overrides for that builder's knobs (section 13), e.g. { fill: 0.5 } on one cave
near: []          # division only: room ids this zone should share a wall (and a doorway) with
storey: null      # null = derive from entry (section 3); set to pin an odd case
```

`content.test.ts` checks that `plan` is one of the six, and that a `division` root has `size` on every zone.

### 15. Implementation order

1. `lib/rooms/load.ts`: read the room YAML; build map roots and zone groups (section 0); derive storeys; map `entry` names to game link ids. Replace `lib/config/indoors.ts`'s hard-coded `ROOMS` and the `001-001_room` id scheme.
2. `lib/rooms/plan.ts` (types, verify, reroll/fallback), plus `box` (v1 port) and the `mass` + `ring` painters, with `LAYER_NAMES` extended to the wall layers. Every map then draws as a box room.
3. `division.ts` with the spine and storey footprints; houses, then clinics.
4. `bsp.ts`, `cave.ts`, `mine.ts`; port `network.ts`.
5. Links and slots, stair alignment, `joins`.
6. Then the rest of this document in its existing order: floors, decals, ledges, furniture, containers, spawn tables.

## Chests / Loot

We need to place chests and loot inside of the rooms.
I don't really care about the game balancing as much for these. And maybe the loot tables are more rarer items. We don't need to be too picky about the game balance.

Maybe how the overworld places chests, and then we can create a kind of lightweight, similar pattern.But we don't need to make any unit tests that are crazy and validating the loot tables for indoors.

Existing outdoor chests: /Users/notspencer/workplace/z-day/.claude/tools/data/maps

### How loot works today

**Containers.** A container is an interactable whose type has a loot table. Types: `content/data/containers/chests.yaml` (wooden chest, tall cabinets, metal box, ammo and supply stacks, toolbox, first aid kit) and the breakables in `content/data/world/props/breakables.yaml` (crates, barrels, cardboard box pile). Each names a loot table in `content/data/loot-tables/*.yaml`.

**Loot tables.** Each entry is `{ itemId, chance, minQuantity, maxQuantity, minDifficulty }`. `minDifficulty` gates an entry to maps at or above a tier, so the same table yields better items deeper in. A room map carries its own `difficulty`, so tier gating already works indoors with no new tables. For rarer indoor loot, add higher-tier entries to the existing tables, or give rooms a deeper tier than their area.

**Overworld placement.** `lib/areas/props.ts` places each area YAML `interactables` rule (`types`, `count`, `at` sites), then `lib/areas/supply.ts` tops the area up to its tier's region floor from `content/data/balance/targets.yaml`. It counts expected food minutes, healing, bandages, ammo, a crowbar and weapons, using `lib/config/balance.ts`. Rooms don't need this top-up: they are bonus loot on top of an area that already meets its floor.

### How v1 placed containers in rooms

v1 used `lib/containers.mjs` `placeRoomContainers`, with only the `INTERIOR_WALL` site:
- **Candidates** are every reachable floor cell against a wall: the perimeter, a pier or a partition. A free-standing column doesn't count.
- **Facing:** each container faces away from its wall (`normal`). Its frames come from `<prefix>-<closed|open>-<facing>` in the `loot-containers` atlas, with a positional variation.
- **Groups and counts** come from `CONFIG.containers.sites`. A type may scale them (`containers: { interior_wall: 0.8 }`) and weight zones (`containerZones`, e.g. alcoves 3, nave 0).

**Four rules, each checked tile by tile:**
- **Reachable** from the spawn, counting every placed solid.
- **Cuts nothing:** the cell is a simple point, so the walkable cells round it stay one 4-connected piece within its 3x3.
- **Leaves a lane:** walkable tiles straight out from the wall.
- **Keeps off approaches:** a door's approach, every threshold and arrival, pier gaps, and a ring round the spawn.

**Ids** are `<map>_container_NNN`, so save state moves only when containers do.

### Proposal

Port `placeRoomContainers` as `lib/rooms/containers.ts`, reading each room's YAML `containers` weights (already migrated from v1's `containerTypes`). The four rules reuse what `lib/areas/props.ts` already checks outdoors (route check, lane, keep-out). No balance floor and no loot-table tests: `content.test.ts` already checks container ids and loot-table references.

## Place Objects

Let's see how the old V1 map placed items. It worked pretty well: /Users/notspencer/workplace/z-day/.dev/seed-map-generator

### How v1 placed furniture

v1 used `lib/furniture.mjs` `placeZoneFurniture`. Each zone's pieces are tried in order; a piece rolls its `chance`, swaps its object by skin, then takes the first spot its `at` allows:

| `at` | Spot |
|---|---|
| `wall` | Back against a wall above it (north wall or a partition); the row in front of it is its lane |
| `side` | Back against the west or east wall; the column in front is its lane |
| `south` | Front against the south wall (an altar at the end of the nave) |
| `{ beside: id }` | Flush east or west of an earlier piece, against the same wall |
| `{ front: id, gap }` | Free-standing, `gap` rows south of an earlier piece (a coffee table) |
| `{ foot: id }` | In an earlier piece's lane, centred on it (a footlocker at a bunk's end) |
| `{ lore: decor }` | On the floor under a wall decal pin (the serving line under the serving window) |
| `open` | Free-standing, every cell round it open |
| `aisle` | Free-standing with open rows above and below (store shelving) |
| `water` / `shallows` / `shore` | On, beside, or at the edge of liquid floor |
| `across` | Spanning a corridor wall to wall (a tripwire; must be walk-through) |

**Modifiers:**
- `southFirst` scans south to north (a car parked clear of the door).
- `scatter` tries spots in random order (factory machines spread out).
- `doorColumn: off | on` keeps a piece off, or only on, the front door's column (pews either side of the aisle, the altar at its end).
- `clearDoorways` keeps the cells round passages free.

**Invariants:**
- A piece goes down whole or not at all: every cell in its zone, on open floor, off every passage and lane.
- A wall piece keeps its lane open for good.
- After each piece the open floor must still be one region reached from the front door, or the piece is lifted again.
- A piece with `interactable` is placed as an interactable instead of tile art (a 2x2 generator).
- A `walkable` piece goes on the decor layer and never counts against connectivity.

### What the room YAML keeps

- **Per object:** each room's `props` / `decor` keep every v1 piece as `{ sheet, object, chance, at, zone, skins }`. `at` keeps v1's vocabulary (`beside:<id>` etc.).
- **v1 piece ids:** the `id` a `beside` / `front` / `foot` refers to was dropped from the YAML. It needs restoring: an `id: ''` field on props, read from v1's furniture sets.
- **Zones:** v1 zone rects came from floorplans, which are not migrated (the shape is procedural now). The shape step must still label cells with zone names, because `zone` and `at` depend on them.

### Proposal

Port `placeZoneFurniture` as `lib/rooms/furniture.ts`. Reuse the v2 area props layer's route check (`lib/areas/props.ts`, the flood that must lose exactly the object's cells) in place of v1's `floorConnected`. Draw `props` on `objects` and `decor` on `ground-decor`, using the sheet's own footprint and collider. Beds must stay sleepable: see Beds and sleep spots below.

### Beds and sleep spots

Beds are part of this task: every bed a room places must be one the player can sleep in.

**How the game finds a bed.** Sleeping is `src/systems/gameplay/SleepSystem.ts`. A bed is ordinary object art, not an interactable: on map load it scans the layers for the top-left tile of any object named in `content/config/game.yaml` `sleep.spotObjects`. So a bed works only if:
- the generator stamps the whole object from its own sheet, top-left tile included, as the room YAML names it; and
- its object name is in `spotObjects`.

A placed sleeping bag is different: the items `sleepingBag` and `sleepingBagTan` (`content/data/items/tools.yaml`) carry `_sleepSpot: true` and draw their `_placedObject`.

**The sleepable beds.** `spotObjects` now lists 29 objects. All are `-vertical` variants; the rest of `sleep` (`rangePx`, the dusk-to-dawn window, the wake time, the sound) is in the same block.

| Kind | Objects | Sheet |
|---|---|---|
| Sleeping bags | `sleeping-bag`, `sleeping-bag-tan` | `bunker-props` |
| Cots | `cot`, `cot-bare` | `bunker-props` |
| Triage cots | `triage-cot`, `triage-cot-bloodied` | `quonset-props` |
| Beds | `single-bed`, `double-bed`, `narrow-bed`, `kid-bed`, each with its `-ransacked` twin | `cabin-furniture`, `house-furniture`, `trailer-furniture`, `house-upstairs-props` |
| Bunks | `bunk-bed`, `bunk-bed-head-south`, both with `-stripped` twins | `station-furniture` |
| Cell bunks | `cell-bunk`, `cell-bunk-stripped` | `police-props` |
| Hospital beds | `hospital-bed`, `-head-south`, `-stripped`, `-stripped-head-south`, `-bloodied`, `-bloodied-head-south` | `medical-props` |
| Mine bunks | `mine-bunk-pine`, `mine-bunk-pine-stripped`, `mine-bunk-triple` | `mine-camp-props` |

**Left out on purpose:** wrecked beds can't be slept in: `cot-skeleton`, `sleeping-bag-torn`, `triage-cot-collapsed`, `hospital-bed-swallowed` (infection), and the ruins' bare `bed-frame-burnt` / `bed-frame-dusty`.

**Coverage.** Every intact bed object in `content/data/world/rooms/*.yaml` is in `spotObjects`; 50 rooms place at least one. Where a skin swaps a bed (`single-bed-vertical` to `single-bed-ransacked-vertical`), both are listed, so a ransacked bed still sleeps.

**Acceptance for the builder:**
- A placed bed is stamped whole on `objects` from its sheet, so `SleepSystem` finds its top-left tile.
- The tile below or beside a bed stays walkable (furniture `wall` lanes already keep the row in front open), so the player can reach it within `rangePx`.
- A room-level check (or `verify-maps`) confirms every placed `spotObjects` object is reachable from the room's spawn.
- A new bed added to the art or the room YAML is added to `spotObjects` in the same change.

**Planned follow-up** (`game.yaml` TODO): once indoor furniture gets catalogue entries in `content/data/world/props`, `spotObjects` moves to a `sleepSpot` flag on those entries, and `SleepSystem` reads the flag instead of the list. The 29 names above are the entries that get it.

## Cliffs / Ledges

This is a pretty complex feature.Drawing the flat ground tiles is easy, and then building on top of that to add ledges.  And cliffs is pretty hard.  Luckily, I already figured out all of the logic and how to connect the tile seamlessly in the V1 map generation, so we can reference that: /Users/notspencer/workplace/z-day/.dev/seed-map-generator - I'm pretty sure that I implemented those for the indoor rooms in V1.If you can't find all of the code, you can always look at the outdoor code, because for the floor and cliff-ledged tiles,  the follow the same exact pattern as the outdoor ones — it's just different art.

### Found: v1 implemented indoor ledges

The v1 code is `.dev/seed-map-generator/lib/indoor-ledges.mjs` (`placeIndoorLedges`), with config `CONFIG.interiorLedges` in `lib/config/interiors.mjs`.

**The model.** The room stays flat; height is art plus colliders. A placement is a level map: every cell's level, 0 for the floor, one level = 8 px (half a tile). It also has a `liquid` set (a pool's cells, liquid ground under them) and a `cliffs` map (`c` a pit to a lower floor, `v` a bottomless void, `u` a raised block).

**Piece lookup.** Every cell a placement draws into takes the piece whose key holds that cell's key. The key is its 5x5 window as level letters (upper case floor, lower case liquid), or near a cliff the taller cliff window. Keys come from `.claude/tools/art/world/terrain/ledges/indoor/indoor-ledges.keys.json`, whose rules mirror that tool's `outline.py`. A key the sheets lack drops the placement; nothing is forced.

**Stairs** are the only way between levels: south, east or west, never north. They are not solid; ledge faces and edges are. Pools and voids get no stairs. A tall drop may take a safety railing (the railed twins).

**Shapes** (sizes in cells):

| Shape | Size | Notes |
|---|---|---|
| `elevation` | 4-7 x 3-5 | Raised platform; 30% a corner cut, 35% two levels |
| `indent` | 4-7 x 3-5 | Sunk area |
| `pool` | 3-6 x 3-4 | Liquid |
| `pit` | 3-5 x 3-4 | 1-2 rows tall drop |
| `bay` | 4-6 x 3-4 | 1-row drop |
| `block` | 4-7 x 3-4 | Raised block |
| `step` | 3-6 long | A network tunnel's section raised wall to wall, a stair at each end |

**Which rooms roll ledges.** A room rolls by its network, its house kind (warehouse, factory, power plant), or for large rooms (150+ floor cells) of certain materials. The room YAML `ledges` already holds the resolved rule per room (`chance`, `count`, `shapes`, `liquid`, `railChance`) and the sheet.

**Placement rules:**
- One or two per eligible room.
- After floor links and furniture, before the spawn and containers.
- A margin of 1 cell of plain floor round each, so a ledge stands 2 cells clear of walls.
- Only where the room's floor stays one connected region, checked by `connected` before and after.

**The art.** `content/art/world/shared/cliffs-ledges/indoor-ledges-<material>.json`, 44 materials. Each ships some of the corner styles `square`, `chamfer`, `round`, `bevel` and `rough` (concrete has square, chamfer and rough; log has square and bevel), each with its `-cliffs` and `-railed` variants. v1 rolled styles by weight (`square: 3, chamfer: 1.5, round: 1, bevel: 1.5, rough: 1.5`) from those a sheet ships. The half pieces (stairs first) are a 512-piece block per style and the cliff pieces a 1024-piece block. Every material lists the same slots, so a style or material swaps by gid.

### The outdoor counterpart in v2

The outdoor ledge code is `.claude/tools/data/maps/lib/depth/`:
- `art.ts`: key lookups computed the same way as `outline.py` `level_key` / `cliff_key`.
- `ledges.ts`: piece index from the keys file.
- `legal.ts`: shapes the art can draw.
- `paint.ts`: resolve, flatten anything without a key, paint.
- `stairs.ts`.

The indoor port can reuse `art.ts` and `ledges.ts` with the indoor keys file and sheets, and `paint.ts`'s resolve-or-flatten loop. Only the placement (v1's shape rolls) is indoor-specific.

### Art gaps

- `indoor-ledges-temple-stone`, `-ice`, `-padded` and `-boxcar-plank` (placeholders in the room YAML).
- The `sewer-sludge` and `radioactive-sludge` liquids need ground sheets.

## Passive Mob Spawns

Spawn tables and settings like the overworld (deer?!)

### What the game does today

**One source of truth.** Every spawn, passive or hostile, comes from `content/data/spawn-tables/*.yaml`, loaded by `src/content/spawnTables.ts`. Schema: `content/data/spawn-tables/_common.yaml`. An ambient table's entries point at `content/data/passive-mobs/`. Each table is rolled once per map by that mob's own system, with `chance` (odds the map gets it) and `count` (how many).

**The ambient tables:**

| Table | Mob | Odds | Count | Where it can roll |
|---|---|---|---|---|
| `ambient-rodents` | rat, mouse | 0.8 | 3 | Every map, rooms included |
| `ambient-bats` | brown bat | 0.6 | 2-4 | Only maps whose id starts with `012-001`, `004-004` or `013-` |
| `ambient-crows` | carrion crow | 0.75 | 2-4 | Never indoors (`CrowSystem` returns on `chunk.indoor`) |
| `deer-herds` | doe, buck, fawn | 0.6 | 1-3 | Outdoors on forest floor only (`DeerSystem`) |
| `wild-dogs` | stray dog | 1 | 2 | |

**Biome lists.** A biome names the tables allowed in it (`spawnTables` in `content/data/biomes/*.yaml`). Only `DeerSystem` and the hostile waves honour that list today. The rodent, bat, crow and dog systems still roll their table on every map (spawn-tables TODO).

**Rooms have no list.** A room has no biome, and no room points at a table yet ("rooms pointing here" is TODO in the spawn-tables schema).

### Problems for v2 rooms

- **Bats can never spawn in a v2 room.** Their `mapPrefixes` are v1 map ids (the haunted house `012-001`, the Old Mine `004-004`, Vesper Mine `013-`). v2 rooms get new ids, so no prefix matches.
- **Every room gets rodents.** Rodents have no gate, so a lab, a church and a bank all roll them at 0.8.

### Proposal

- **Rooms name their ambient tables.** Add `spawnTables: []` to `content/data/world/rooms/_common.yaml`, like biomes. Fill it from the v1 room types: rodents in cellars, basements, sewers, barns, kitchens and shanties; bats in the haunted church levels, mines, caves and the belfry. No deer or crows indoors.
- **The generator writes the list onto each room map**, so the game reads it from the map JSON as it already reads `difficulty`.
- **The ambient systems honour the list** (the spawn-tables TODO). A room's list replaces `mapPrefixes` for bats, and the v1-era prefixes are removed.

## Hostile Mob Spawns

VERY IMPORTANT to balance this. Currently, I think I set a pretty low limit for how many enemies can spawn in a room. All of this was added to the game, source code, I'm pretty sure: /Users/notspencer/workplace/z-day/src - See how we also implemented the existing game balancing spawn tables for the overworld where  they spawn in certain locations — by preference. The spawn location is one part of this, and then the other half of this is the mob cap count.And then of course, even when you spawn the enemies, we also need some persistence in the game.  So if you leave and enter the room, those mobs stay there. And additionally, we need to make sure that if the player kills the mobs, they don't respond in the room for quite a while. Most of that logic is probably in the game today, but we need to make sure it's wired up in the  content YAML where possible, too.

### Where it lives now

All the numbers and the mob mix are YAML. Only room persistence is still TypeScript.

| What | Source of truth | Loaded by |
|---|---|---|
| Caps, wave pacing, ring, night scaling, room density, cleared delay | `content/config/enemy-spawning.yaml` | `src/content/enemySpawning.ts` |
| Which mob spawns | `content/data/spawn-tables/zombies-<tier>.yaml`, `forest-bears.yaml`, `swamp-lurkers.yaml` | `src/content/spawnTables.ts` |
| Mob stats, roles, loot, sounds | `content/data/hostile-mobs/*.yaml` (17 mobs) | `src/content/enemies.ts` |
| Bosses | `content/data/bosses/*.yaml` (11 bosses), placed by `content/data/maps/overworld.yaml` `boss` | `src/content/enemies.ts` |
| Room mob snapshots | `ROOM_MOB_SNAPSHOT_TTL` in `src/state/globalStore.ts`, `src/systems/world/RoomMobSnapshots.ts` | |

### How a room spawns today

All of this is in `src/systems/actors/EnemySystem.ts` `spawnForChunk`; rooms take the non-streamed branch.

**The tier.** It's the map's `spawn.tier`, else its `difficulty`.

**The cap.** `enemy-spawning.yaml` `tiers.<tier>.maxEnemies` (moderate 6, dangerous 12, hostile 20, nightmare 35, hell 99; safe 0). It's cut to one enemy per `indoorTilesPerEnemy` (50) tiles of the room, so an 8x8 cellar holds 1 and a 24x16 hall 7. A map's `spawn.maxEnemies` replaces both.

**The budget.** Indoors the cap is also the whole spawn budget for a visit, so a room can be cleared. `nightCapMultiplier` (1.25) scales it at night.

**Pacing.** `initialCount` spawn at once on entry, already risen if the room was next door to the last one. Then `batch` every `interval` seconds while under the caps, with `nearbyCap` keeping company near the player.

**Which mob.** Each spawn rolls `rollWaveMob` with the room's tier and no biome. A room "allows every table", so every wave table whose `tiers` include the room's tier and whose `mapPrefixes` match can roll. Chance-1 tables (the `zombies-<tier>` mixes) pool their entries by weight; chance <1 tables (bears) are tried first.

| Tier | Mix |
|---|---|
| moderate | walker 3 |
| dangerous | walker 3, sprinter 1 |
| hostile | walker 2, sprinter 2, soldier 1 |
| nightmare | graveyard 3, tank 2, construction 1 |
| hell | graveyard 2, tank 3, construction 2 |

`forest-bears` and `swamp-lurkers` (chance 0.05 each) are outdoor-only: they need forest floor or swamp water.

Several mobs in `hostile-mobs/` are in no spawn table yet: the lab, prison, skele, crawler, hunchback, lazy, sundried and tundra zombies.

**Where they spawn.** `AiShared.pickSpawnPositions`: open tiles in the player's walking region, `spawnRing` 6-14 tiles away, each passing a clearance test for that body. Indoors there is no camera check: the climb out of the ground is the arrival. There is no location preference indoors; the overworld's ring spawns off camera instead.

**Authored spawns.** A map JSON's `boss` (`MapBoss`: id, type, tile) and placed enemies spawn before the tier gate, so they work on a safe map too.

### Persistence

**Mobs stay where they were.** `RoomMobSnapshots` saves a room's mobs into `globalStore.roomMobs` on every count change, every `ROOM_MOB_SNAPSHOT_TTL` (30) seconds while inside, and on the way out. Coming back within 30 world-clock seconds restores them where they stood. The adjacent room is prewarmed: its fresh roll arrives already risen.

**Clearing holds off waves.** Clearing a room in place, or coming back to one left cleared, holds the next wave for `roomClearedRespawnDelay` (900 s).

**The gap: a cleared room refills after 30 seconds.** The cleared delay is only applied when a snapshot is restored, and a snapshot older than 30 s is dropped (and pruned from the save). So a player who clears a room, leaves, and returns more than 30 s later finds it re-rolled with a fresh initial batch.

**The fix has a pattern to copy.** Static enemies now keep `globalStore.staticEnemyKills`: a saved world-clock stamp per kill. `EnemySystem` holds the spot empty until the table's `respawnDelay` has passed. Rooms can do the same:
- Add a saved `roomClearedAt: Record<mapId, worldClock>`, stamped when a room's wave count drops to zero with its budget spent.
- `spawnForChunk` skips the initial batch and starts the countdown while `now - roomClearedAt < roomClearedRespawnDelay`, whether or not a snapshot survives.
- The 30 s snapshot TTL stays as is: it only decides whether mobs reappear exactly where they stood.

### What the rooms need, in YAML

**Per room in `content/data/world/rooms/*.yaml`:**

| Field | Meaning | Where it lands |
|---|---|---|
| `difficulty` | The room's tier, which drives the cap, pacing and mix | Room map `difficulty` |
| `spawn` | `{ maxEnemies, tier }` override, for rooms that need a fixed count (a safe player bunker, a boss antechamber) | Room map `spawn` (`MapSpawnOverride`) |
| `spawnTables` | Hostile and ambient tables the room may roll | Room map, once the game reads it |
| `boss` | Boss id for the v1 boss rooms | Room map `boss` (`MapBoss`) |

**Tier.** v1 gave rooms their chunk's tier, and its templates set their own: `sewers` hostile, `mine` dangerous, `vent-crawl` nightmare. A simple default is the area's tier plus one per two layers deep. The deep lab, mine and haunted chains then end at nightmare.

**Themed mixes.** Add hostile wave tables limited to rooms, so themed zombies finally spawn: lab zombies in the radar-domes lab and military-base bunker levels, prison zombies in the prison, skele and crawler zombies in the haunted crypt levels. A room's `spawnTables` would select them. Until the game reads that list, `mapPrefixes` on the generated room ids does the same.

**Bosses.** v1 put several bosses in rooms (the boss lair, the Motherlode, the sewers). Today every boss is on an overworld area (`overworld.yaml` `boss`, e.g. `mad-scientist-boss`, `mutant-plant-boss`). Decide per boss whether it moves into its room; `MapBoss` on a room map already works.

**Balance before tuning.** With one enemy per 50 tiles, most v1-sized rooms (zones of 5x4 to 13x9) hold 1-2 enemies. Big network maps (the 58x47 flooded mine, the 61x42 haunted church) hit the tier's `maxEnemies` instead. Decide the indoor density per tier in `enemy-spawning.yaml` before adding rooms.
