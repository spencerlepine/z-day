# Indoor rooms v2 — Phase 2 of 15: Plan model, verify, `box` builder, `ring` wall painter, room layers

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phase 1 is done. The shared context at the bottom is the same in every phase doc.

## What phase 1 left you

`lib/rooms/load.ts` turns the 438 YAML rooms into about 200 **maps**: one per storey of a building or per underground level. Each map has an id (= its root room's id), area, depth, `storey`, the root room, an ordered list of **zones** (the root plus every room reached from it by `doorway` at the same depth, each keeping its full YAML entry, each already past its `chance` roll), its parent map, its entry link (already mapped to a game interactable id by `lib/rooms/links.ts`, and tagged wall or floor), and its `joins` as extra link requests. The YAML now has `plan`, `planParams`, `near`, `storey` on every room. The placeholder `lib/indoor.ts` `buildRoom` still draws each map as a 25x25 wood floor.

## Your task

Build the common **plan model** every later builder outputs, the plan **verify**, the **reroll/fallback** loop, `planKind`, the `box` builder (v1's box room, ported), and the `ring` wall painter with the wall skin. Extend the room maps' layers with the wall layers. When this phase is done, **every map draws as a box room** with real walls, whatever its inferred kind.

Deliverables:
1. `lib/rooms/plan.ts`: the `Plan` types, `planKind(root)`, and the build loop (reroll, then fallback).
2. `lib/rooms/verify.ts`: the plan invariants and per-map stats.
3. *`lib/rooms/box.ts`*: the `box` builder.
4. *`lib/rooms/paint-ring.ts`*: the `ring` painter, writing template gids, then the skin to the rolled material.
5. `LAYER_NAMES` for room maps extended with `wall-decor`, `wall-spill`, `wall-spill-w`, `wall-spill-e`.
6. `lib/indoor.ts` `buildRoom` (or its replacement) builds each map from its plan.
7. *`scripts/check-rooms.ts`* (+ an npm script such as `check:rooms` in the maps `package.json`): builds every map's plan **in memory** (no files written), runs `verify.ts`, prints stats (count per `stats.kind`, fallbacks, attempts) and exits non-zero on a violation. Later phases use it as their fast proof instead of regenerating the map set.

Thresholds and knobs live in `lib/config/rooms.ts` (they can move to YAML `planParams` later).

### Which algorithm builds a map (`planKind`)

The optional field `plan: '' | division | box | bsp | cave | mine | network` (added in phase 1). Empty means "infer", which is what all 438 rooms do today:

| Inferred when the root… | `plan` | Rooms today |
|---|---|---|
| has a `size` and ≥ 2 zones | `division` | houses, two-storey houses, clinics, barracks, offices, motels, mess halls, shops… |
| has a `size` and 1 zone | `box` | sheds, cellars, vaults, adit huts: v1's box room (ring + piers + columns), ported as is |
| `size: null` and the entry or a wall sheet is `mine-*` / `shored-earth`, or the v1 comment says `network mines-*`, `mine`, `mine-deep` | `mine` | quarry-mines adits, galleries, workings, flooded, motherlode; secret-mineshaft; rock-caves mine-deep; log-cabin cellar tunnel |
| `size: null` and the entry is `cave-mouth` / `rope-hole` / `dirt-hole` into a rock or ice map, or the room id ends in `cave`, `cavern`, `lake`, `river`, `cenote` or `hollow` | `cave` | rock-caves cave and underground river, glacier ice cavern and frozen lake, quarry cave, hidden-temple cenote, the-hollow |
| `size: null` and the walls are `crypt-stone` / `ossuary-bone` / `gothic-stone` / `bunker-*` / `clinical`, or the room is an arena or boss lair | `bsp` | haunted church, crypt, catacombs; bunker L1, lab L2/L3; power-plant galleries; facility hall; every boss arena |
| `size: null` with `sewer-brick*` or `duct-steel` walls | `network` | sewers, sewers-main, pipe-city hub, sludge galleries, vent crawl, tram platform: the v1 lattice, which reads right for man-made pipe systems, ported as is |

The inference lives in one function (`planKind(root)`), and an explicit `plan:` in the YAML always wins. That gives authors an escape hatch without touching code.

The "v1 comment says …" test reads the comment line above the room in its YAML file. If the loader does not keep comments, record that hint some other way (for example a small explicit list in `lib/config/rooms.ts`), and say which in the report. `check-rooms` prints the inferred kind per map so the table can be checked against the "Rooms today" column.

**Until a kind's builder exists, it builds as `box`.** Phases 3–7 add `division`, `network`, `bsp`, `cave`, `mine`. Record the inferred kind and the kind actually built in `stats.kind` so the swap is visible. For a `size: null` root, size the stand-in box from the lower bound of the kind's size target (table below), clamped to 7 ≤ W ≤ 31 and 5 ≤ H ≤ 20. For a multi-zone map, size the box from the sum of its zones' floor targets and label every floor cell with the root zone; the other zones are listed in `zones[]` but own no cells until phase 3.

### The common plan model

Every algorithm outputs the same `Plan`, and every later pass (walls, floors, ledges, furniture, links, containers, spawn) reads only the `Plan`, never the algorithm:

```ts
type Cell = 0 /*VOID*/ | 1 /*ROCK*/ | 2 /*WALL thin*/ | 3 /*FLOOR*/ | 4 /*LIQUID*/;
interface Plan {
  w: number; h: number;
  cell: Uint8Array;              // the mask; WALL is a 1-cell building wall, ROCK is solid mass (caves, mines, crypts)
  zone: Int16Array;              // index into zones, -1 = none
  zones: { id: string; role: string; rect: Rect }[];   // id = YAML room id or a generated role ('tunnel', 'chamber', 'alcove', 'stope', 'corridor', …)
  walls: 'ring' | 'mass';        // which painter draws it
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
- `floorCells` within the kind's target band (thresholds below).

**Reroll, then fall back.** A builder that fails an invariant reruns on `seeded(`${root.id}:plan:${attempt}`)`, up to 8 attempts. After that it falls back one step: `cave → bsp`, `mine → network`, `division → box`, `bsp → network`. The fallback is recorded in `stats.kind`, and verify warns. Generation never throws for content, as with the area layer's degrade chain.

`box` is the end of the `division` chain and `network` the end of the others, so `box` and `network` must always succeed. Until phase 4 ports `network`, the chain ends at `box`.

**Seeds:** every builder draws only from `seeded(`${root.id}:<builder>:<attempt>`)` and `hashAt`, so changing one room never moves another, as with the area layers. Find the existing `seeded` / `hashAt` helpers in `lib/random.ts` and reuse them.

### Validation (`lib/rooms/verify.ts`, every run)

Build the checks below that apply now; phases 4–8 and 12 make the rest bite (the mass rule, storey alignment, placed solids).
1. Floor is one 4-connected region from the entry slot, counting placed solids (v1 `assertRoomConnected`).
2. Every link's approach cell is reached; every doorway gap is open.
3. Junction rule (ring) / 3-row rock rule (mass): no `WALL` cell whose neighbourhood needs a missing piece, and no vertical rock run under 3 between floors.
4. Storey alignment: the paired stair or hatch cells of storeys *s* and *s±1* share building-relative coordinates.
5. `floorCells` within the kind's band; the zone areas of a division plan within ±1 cell of their targets.
6. Stats per map (`attempts`, `kind`, fallback taken, `floorCells`, `zones`) are written to `stats`. A fallback is a warning, never a failure.

Also write `floorCells` onto the map. (The game's indoor enemy cap is `width × height / INDOOR_TILES_PER_ENEMY` (50, `src/entities/actors/EnemyTypes.ts:60`), which counts rock and void; phase 15 switches the game to `floorCells / 50`. You only write the field here.)

### Two hard art constraints from v1

Every builder here and later must respect these (`.dev/seed-map-generator/lib/tiles.mjs:447-451`, `networks.mjs:396-415`):
1. **Junction rule.** There is no piece for a wall band that turns north. A horizontal interior wall cannot corner into a vertical one, and the perimeter cannot jog mid-run. The pieces that do exist:
   - a vertical wall hanging off a horizontal band above it (`pier_tee_from_band`);
   - a vertical wall landing on the south perimeter (`pier_*` → `wall_run_south_tee`);
   - a horizontal wall starting at the west or east perimeter (`wall_run_north` with `wall_run_north_end_east/west` on its cut end).

   Every other junction must stop at least 1 cell short, **and that gap is the doorway**. v1 authored every floorplan around this; v2's algorithms build it in.
2. **Rock thickness rule.** Wherever rock separates two floors vertically, it needs at least 3 rows (a cap row plus 2 face rows), or the mass art cannot draw it. v1's `fillThinWalls` turns any thinner vertical run of rock into floor. Interior walls are never taller than 2 rows (`config/interiors.mjs:36`), or they hide the player.

### The `box` builder (v1's box room, ported as is)

Port v1's box room from `.dev/seed-map-generator/lib/interiors.mjs` `generateInteriorRoom`: the size roll from the root's `size` ranges, the north wall depth (`northDepth`; `tallNorthWallChance` 0.5 unless the type fixes it), the one-tile ring, then 1–2 random vertical piers with a gap and an optional side room (`paintRoomInterior`), and free-standing columns (`paintColumns`). Output it as a `Plan` with `walls: 'ring'`: the ring and piers are `WALL` cells, the inside is `FLOOR`, outside is `VOID`.

Box rooms are what v1 built for sheds, cellars, vaults and adit huts.

Rules to keep:
- A pier column is never a door column, or the pier blocks the tile in front of the door.
- Interior walls never go above 2 rows tall, or they hide the player.
- Doors are decided first: the north-wall slots for the way back and any wall links are fixed before any wall is painted, so the walls are drawn around them. Until phase 8, reserve the entry's slot nearest the top centre (3 columns of plain north wall with walkable floor 2 rows below) and keep today's `lib/indoor.ts` behaviour for other links (floor links on a floor cell), moved onto the plan's floor so the build keeps working.

### Walls: the art

Every material is one 10x10 sheet, `content/art/world/indoor/interior-walls/indoor-rooms-<material>.json`, with the same piece in the same slot (gid = firstgid + row * 10 + col). The grayscale template `indoor-rooms.json` names the 50 pieces:

| Family | Pieces | Use |
|---|---|---|
| `wall_*` | `wall_run_north`, `wall_west_run` / `wall_east_run` (+ `_alt`), `wall_run_south`, corner pieces (`wall_west_north_end`, `wall_east_south_end`, ...), `wall_run_north_end_east/west` beside a door slot, `wall_run_south_tee`, `wall_south_opening_jamb_west/east` | The perimeter ring |
| `face_*` | `face_fill`, `face_end` (+ `_east`, `_west`, `_alt`) | The face rows under a 2-high north wall |
| `pier_*` | `pier_north_cap`, `pier_run`, `pier_tee_from_band`, `pier_corner_*_to_south`, `pier_face_start/end` | Interior partitions one cell wide |
| `mass_*` | `mass_cap_north*`, `mass_west/east/interior`, `mass_face_start*` | A block of wall standing in the floor; network rock |
| `column_head` | with the floor cell below | Free-standing column |
| `floor_*` | `floor_plain_a/b`, `floor_edge_*` | The template floor under part-transparent walls |
| `void_fill` | | Beyond the walls |

**Overflow sheets.** `indoor-rooms-<material>-ext.json` holds baked decor variants that overflowed the 1000-gid block, plus the hallway openings (`opening_corridor`, `opening_dark`, `opening_light`, `opening_south_fade`, with `_tall_top` / `_tall_foot`). (Shaped re-draws for caves, mines, sewers and crypts are for the `mass` painter, phase 4. Hallway openings are placed in phase 8.)

**How v1 connected the pieces.** Walls are a mask first, art second. v1 painted everything with template gids, then moved each gid onto the material sheet at the end (`skinInteriorWalls`). Corners go first so no run overwrites one. A cell beside a door slot takes the `_end_east/west` piece so the band closes on the cut side. A tall north wall stacks `face_fill` rows down to `face_end`. The side runs roll `_alt` per cell (`sideRunAltChance` 0.5). Nibble walls (`lib/nibble-walls.mjs`) are pre-baked per-room patches keyed by a layout hash, so they cannot be reused for new layouts. v2 should treat them as optional (skip them).

**Half-corners.** The interior sheets have no half corners. Rounded and stepped corners come from the shaped re-draws (phase 4) and the nibble patches.

**Rules to keep:**
- A pier column is never a door column, or the pier blocks the tile in front of the door.
- Interior walls never go above 2 rows tall, or they hide the player.
- `partitions` (cage, glass) replace the material only on interior partitions, chosen once per room.
- A wall cell takes the material of the floor zone it faces (`houses.mjs` `houseWallMaterials`), so seams fall on cell edges.

### The `ring` painter

Used for `division` and `box` plans. Port v1's `paintRoomPerimeter`, `paintHouseLayout` and `paintRoomInterior`, but driven by the plan's `WALL` cells instead of authored pier/partition lists.
- The perimeter: a one-tile ring, corners first, then runs.
- A vertical run of `WALL` from a band down is `pier_tee_from_band` → `pier_run` … → `wall_run_south_tee`, or `pier_north_cap` under a gap.
- A horizontal run is `wall_run_north` with `_end_east`/`_end_west` on its cut end, plus a `face_end` row under it when `northDepth = 1`.
- Each wall cell takes the material of the zone it faces (`houseWallMaterials`, checking the cell below first), so seams fall on cell edges between zones with different YAML walls.
- A `column_head` sits with the floor cell below it.

Both painters (this one and phase 4's `mass`) write template gids. `skinInteriorWalls` moves them onto the rolled material sheet last (the material is rolled per zone from `walls.sheets` weights; `partitions` rolled once per room), and `splitWallDecals` moves decals onto `wall-decor` (no decals yet; phase 10 adds them, but put the split in place). The room maps therefore need `LAYER_NAMES` + `wall-decor`, `wall-spill`, `wall-spill-w`, `wall-spill-e`. The game already draws all four (`MapSystem`); `wall-decor` is drawn over the `structures` tile in the same cell, `wall-spill*` is what a shaped wall paints on the floor beside it.

Write which layer the walls go on by following what v1 and the game's `MapSystem` expect (the `structures` layer for wall tiles). The tilesets the room map references must include the material sheets it uses.

### Floors for now

Real flooring is phase 9. For now fill every `FLOOR` cell with the centre tile of the first zone's highest-weight `floor.sheets` entry if it is a registered ground sheet in `content/art/world/tilesets.json`, else keep today's `wood-plank` centre tile.

### Recommended thresholds (starting values; in `lib/config/rooms.ts`)

The full table belongs to the builders that use it; the rows below give the stand-in box sizes and the bands verify checks.

| Plan | Size target (cells) | Accept band |
|---|---|---|
| `box` | the root's `size` ranges plus ring and `northDepth`; 7 ≤ W ≤ 31, 5 ≤ H ≤ 20 | floor within the root's `size` ranges |
| `division` house | Σ zones × 1.12; aspect 1.2–1.6; W 9–18, H 7–14 | zones ±1 cell of target |
| `division` clinic, hospital, office | Σ zones × 1.12; aspect 1.6–2.6; W 14–31 | every zone touches the spine |
| `division` barracks, mess | Σ zones × 1.1; aspect 1.3–2.0 | |
| `bsp` crypt / church under | 38–46 × 30–36 | floorShare 0.28–0.45 |
| `bsp` catacombs | 44–52 × 36–44 | 0.25–0.42 |
| `bsp` bunker, lab | 36–44 × 28–36 | 0.30–0.48 |
| `bsp` boss lair, arena | 40–50 × 32–40 | arena ≥ 200 cells |
| `cave` | 44–56 × 34–44 | floorShare 0.36–0.55, chamber ≥ 120 |
| `cave` river / lake | 52–60 × 36–44 | as cave |
| `mine` galleries / workings | 44–56 × 36–46 | floorShare 0.18–0.28 |
| `mine` adit / raise | 16–20 × 16–20 | 0.15–0.30 |
| `network` | v1 table (`CONFIG.networks`) | v1 |

While a kind builds as its stand-in box, check the box band, not the kind's band.

### Out of scope here

The other builders (phases 3–7), the `mass` painter and wall shapes (phase 4), real link placement (phase 8), floors and decals (9, 10), ledges (11), furniture (12), containers (13), spawn data (14).

### Phase checks

- `scripts/check-rooms.ts` runs over every map with no violations; it reports each map's inferred kind and that all of them built as `box` with walls.
- Spot-check 2–3 maps by printing the plan mask as ASCII (in the throwaway or behind a flag): ring closed, corners right, piers off door columns, no wall over 2 rows.
- No regeneration of the map set is needed for this phase.

---

# Shared context (the same in every phase doc)

Everything below is repeated in every phase doc so each one stands alone. The phase-specific work is above.

## The project

Update the v2 map generation tool to build real indoor rooms: `/Users/notspencer/workplace/z-day/.claude/tools/data/maps` (paths below that start with `lib/` or `scripts/` are relative to this folder).

All indoor rooms are sealed off. They just have a floor and walls. And then the indoor rooms can have transition doors and stairs to the other places. The rooms are one tile high or two tiles high at most.

Here we generate the shape of the room and we connect all of the walls and the corner pieces seamlessly, then we can just populate it with objects.

1. Walls (seamless corners), + half-corners and rough walls for cave variation
  1b. Wall Decals - art, windows, ...
2. Flooring
  2b. Floor decals - carpet, puddle, ...
3. Ledges (1/2 high, full height), add water, voids, ground peaks/valleys to an indoor room
4. Objects (world objects w/ hitboxes) - furniture, beds, etc
5. Props (world objects w/ no hitboxes, decorative)

The master design doc is `/Users/notspencer/workplace/z-day/.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`. This phase doc already carries the parts of it this phase needs; open the master only to check something outside this phase.

## All phases (run in order, one at a time)

Each phase assumes every earlier phase is done. Module names in *italics* are suggestions; the others are named by the master doc.

| # | Phase | Main output |
|---|---|---|
| 1 | Load the room YAML: map roots, zones, storeys, link ids | `lib/rooms/load.ts`; `plan` / `planParams` / `near` / `storey` in `_common.yaml`; `ROOMS` retired |
| 2 | Plan model, verify, reroll/fallback, `box` builder, `ring` wall painter, wall skin, room layers | `lib/rooms/plan.ts`, `lib/rooms/verify.ts`, *`lib/rooms/box.ts`*, *`lib/rooms/paint-ring.ts`*, *`scripts/check-rooms.ts`*; every map draws as a box room |
| 3 | Recursive division (houses, clinics) and building storey footprints | `lib/rooms/division.ts` |
| 4 | `network` port (sewers, vents) and the `mass` wall painter with wall shapes | `lib/rooms/network.ts`, *`lib/rooms/paint-mass.ts`* |
| 5 | BSP trees (crypts, bunkers, labs, boss lairs) | `lib/rooms/bsp.ts` |
| 6 | Cellular automata (caves) | `lib/rooms/cave.ts` |
| 7 | Tunneling (mines) | `lib/rooms/mine.ts` |
| 8 | Links, slots, arrival, stair alignment, `joins`, hallways, building → room doors | `lib/rooms/links.ts` |
| 9 | Flooring, rugs, floor decals (restore the `decals` lists first) | *`lib/rooms/floors.ts`*, *`lib/rooms/floor-decals.ts`* |
| 10 | Wall decals | *`lib/rooms/wall-decals.ts`* |
| 11 | Indoor ledges | *`lib/rooms/ledges.ts`* |
| 12 | Furniture (objects with hitboxes), decor (no hitboxes), sleepable beds | `lib/rooms/furniture.ts` |
| 13 | Chests / loot containers | `lib/rooms/containers.ts` |
| 14 | Room spawn data: tier, overrides, spawn tables, bosses, themed hostile tables, `floorCells` | room YAML + room map fields |
| 15 | Game side: ambient systems honour room `spawnTables`, cleared rooms stay cleared, indoor cap from `floorCells` | `src/` changes |

## Where things stood before phase 1 (researched 2026-10-15)

Earlier phases replace parts of this; the table above says which.

**The v2 room builder is a placeholder.** `lib/indoor.ts` `buildRoom` makes every room 25x25, fills `ground-base` with the centre tile of `wood-plank`, and draws no walls, decals, ledges or objects. It places the way back in the middle of the top edge, a `cellar_hatch` down in the lower middle and `stairs_up` top right. Doors carry a `facing`, and the game's `arrivalTile` lands the player from it.

**The room list is still hand-written code.** `lib/config/indoors.ts` `ROOMS` lists 19 dev rooms (log cabin, farmhouse, bunker, sewer, shack) with `door` / `stairs` / `link` / `exits`. `lib/layout.ts` `layoutIndoor` places them on a preview plane, and `lib/build.ts` step 8 builds one map per room. Same-storey `link` rooms get no doors yet (`indoor.ts` TODO).

**The content is ready but unread.** `content/data/world/rooms/*.yaml` holds 438 rooms across 8 group files: every v1 room type, nested as v1 nested it, with each room's art by category. Schema: `content/data/world/rooms/_common.yaml`. Every v1 type, link and layer is documented in `.dev/features/map-v2/V1-ROOMS.md`. No generator code reads these files yet.

**Nothing links a building to its room.** Every `content/data/world/buildings/*.yaml` entry has `enters: null`. The overworld door into a room is the one `lib/area.ts` makes for the first `ROOMS` entry whose `door` is the area.

**The game is ready for rooms.** `MapSystem` already draws the `wall-decor` layer (wall decals over the `structures` tile in the same cell) and the three `wall-spill*` layers (what a shaped wall paints on the floor beside it). The v2 generator's `LAYER_NAMES` (`lib/tiles.ts`) has only the six ground/objects/structures layers, so room maps must add these.

## Inputs: what a room's YAML gives the builder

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

`parent: ''` means the room is entered from its `area`'s overworld. Art not drawn yet is a `sprite-placeholder` path with a `# TODO(art)` note. The builder should draw the placeholder, not skip the room.

## The v1 reference

The v1 generator is `/Users/notspencer/workplace/z-day/.dev/seed-map-generator` (code in `lib/*.mjs`, tuning in `lib/config/*.mjs`). It is the reference for every port in these phases. The rendered v1 maps are at commit `4a522cb`.

## The pipeline v1 ran for one room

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

v2 keeps these v1 parts unchanged:
- the **commit → flood-fill → undo** guard (masses, floor links, furniture) and the final `assertRoomConnected` BFS;
- the north-wall **door slots decided before any wall is painted**, with arrival two cells in, facing down;
- the **mask-first, art-last** wall painting (`classify` → piece → `skinInteriorWalls`).

## Rules every phase keeps

- **Seeds.** Every pass and builder draws only from its own `seeded(...)` stream (and `hashAt`), so changing one room or adding a pass never moves another.
- **Never throw for content.** A builder that fails rerolls, then falls back; a fallback or a missing art key is a warning, never a failure (as with the area layer's degrade chain).
- **Placeholders draw.** Art not drawn yet is drawn as its placeholder; the room is never skipped.
- **Junction rule (ring plans).** There is no piece for a wall band that turns north: every interior wall junction except `pier_tee_from_band`, a vertical wall landing on the south perimeter (`wall_run_south_tee`), and a horizontal wall starting at the west or east perimeter must stop at least 1 cell short, and that gap is the doorway.
- **Rock thickness rule (mass plans).** Rock that separates two floors vertically needs at least 3 rows (cap row plus 2 face rows), or the mass art cannot draw it. Interior walls are never taller than 2 rows, or they hide the player.

## Done when (every phase)

This is code-logic work only.
1. Type check passes: `cd .claude/tools/data/maps && npm run typecheck`, and `npx tsc --noEmit` at the repo root.
2. Lint passes: `cd .claude/tools/data/maps && npm run lint` (and `npm run lint` at the root if `src/` or `content/` TypeScript changed).
3. Unit tests pass: `npm test` at the repo root (this runs `content/content.test.ts` and the game tests; vitest excludes `.claude/**`, so the map tool has no vitest suite).
4. The phase's own checks (listed in the phase section) pass. Where the phase says so, prove the generator logic in memory (for example with `scripts/check-rooms.ts` once phase 2 adds it, or a throwaway `node` script in `$CLAUDE_JOB_DIR/tmp`) instead of regenerating maps.

Do **not** regenerate the whole map set (`npm run regen:maps`, `npm run release`, `npm run build:maps`) unless this phase says it is required. Do **not** run any end-to-end, browser or UI testing.

Report at the end: what changed (files), the commands run and their result, anything left undone, and any decision you made that a later phase must know about.
