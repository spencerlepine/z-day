# Indoor rooms v2 — Phase 8 of 15: Links, slots, arrival, stair alignment, `joins`, hallways, building doors

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–7 are done. The shared context at the bottom is the same in every phase doc.

## What earlier phases left you

- **Phase 1** — `lib/rooms/load.ts` groups the 438 YAML rooms into about 200 **maps**: one per storey of a building or per underground level. A **map root** is a room whose `entry` is anything but `doorway`; a map's **zones** are its root plus every room reached from it through `doorway` links at the same `depth`, each keeping its YAML entry (art, props, decals, containers) and already past its `chance` roll. Map id = root room id; the other zone ids live on as zone labels in the map's `zones` RLE. Each map has a derived `storey` (written to `GameMap.storey`), its entry link mapped to a game interactable id by `lib/rooms/links.ts` and tagged wall or floor, and its `joins` as extra link requests. `Door.type` in `lib/types.ts` covers every id in `content/data/world/props/{doors,hatches,ladders,stairs}.yaml`. Rooms have `plan`, `planParams`, `near`, `storey`.
- **Phase 2** — `lib/rooms/plan.ts` (the `Plan`, `planKind`, reroll/fallback), `lib/rooms/verify.ts`, the `box` builder, the `ring` wall painter, wall skin (`skinInteriorWalls`, `splitWallDecals`), the room layers (`LAYER_NAMES` + `wall-decor`, `wall-spill`, `wall-spill-w`, `wall-spill-e`), `floorCells` on each map, and `scripts/check-rooms.ts` (builds every plan in memory, runs verify, prints stats, exits non-zero on a violation). Floors are a stand-in centre tile per map.
- **Phase 3** — `lib/rooms/division.ts` (houses, clinics with corridor spines, loops) and building storeys: storeys of one building share a footprint, and the stair/ladder/hatch spot linking storey *s* and *s±1* is reserved (`slots` kind `floor`, cell + 2 approach cells) at the same building-relative `(x, y)` on both maps.
- **Phase 4** — `lib/rooms/network.ts` (v1 lattice for sewers and vents) and the `mass` wall painter with shaped re-draws and `wall-spill`; shared `fillThinWalls` (3-row rock rule).
- **Phases 5–7** — `lib/rooms/bsp.ts` (crypts, bunkers, labs, boss lairs), `lib/rooms/cave.ts` (caves, river, lake; liquid cells in their own zone), `lib/rooms/mine.ts` (tunneler; floor slots at dead ends and stope centres; rail cells recorded on the plan for the decor pass).

Every map now builds with its own kind, or a recorded fallback. Every later pass reads only the `Plan`, never the algorithm:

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

**Zones: the contract with later passes.** Every plan writes `zone` per cell, and `zones[]` with `id` and `role`.
- **Division zones** carry the YAML room id. Their props, floors, decals and containers come from that room's entry.
- **Generated roles** (`tunnel`, `junction`, `alcove`, `chamber`, `stope`, `arena`, `gallery`, `vault`) match the `zone:` values the room YAML props already use: tunnel 203, junction 375, alcove 222, arena 36 rules.

Furniture (`lib/rooms/furniture.ts`), floors and containers read only `zoneOf(i)` and the zone rects, exactly as v1's `placeZoneFurniture` did. The map JSON also carries the zone RLE, which the spawn tables can use later: hostile spawns prefer `alcove`/`tunnel`, rodents prefer `kitchen`/`basement`. On a generated-role map the art (floors, props, decals, containers) comes from the root room's YAML entry, filtered by each rule's `zone:` against the cell's role.

**The commit → flood-fill → undo guard.** Every pass that adds solids (masses, floor links, furniture, ledges, containers) commits a change, flood-fills the floor from the entry, and undoes the change if the floor is no longer one region. `verify.ts` runs the final `assertRoomConnected` BFS.

## Your task

Fill in `lib/rooms/links.ts` (phase 1 created it with the entry-name table): place every map's links on its plan's slots, write arrival, line up stairs between storeys, give `joins` their own slots, stamp hallway openings, and link overworld buildings to their rooms. Replace the stand-in link placement phase 2 kept from `lib/indoor.ts` (the way back at the top centre, a `cellar_hatch` in the lower middle, `stairs_up` top right). Same-storey `link` rooms that got no doors (the old `indoor.ts` TODO) are covered here.

Each map's links are: the way back to its parent (the root's `entry`), one link per child map (each child root's `entry`, seen from this side), and one per `joins` entry (on the shared map, and on each map it is joined from).

### Links, slots and arrival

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

  `Door.type` in `lib/types.ts` widens to the full id list in `content/data/world/props/{doors,hatches,ladders,stairs}.yaml` (done in phase 1; check).

The doors are decided first in v1 (the north-wall slots fixed before any wall is painted, so walls are drawn around them). In v2 the builders already reserved the slots and the painters ran on the plan; check that the wall painters draw `wall_run_north_end_east/west` beside a used door slot (the band closes on the cut side), and that a pier column is never a door column. If the painters run before link placement, reorder so slot choice comes first and painting after, matching v1's order (doors decided first).

Floor-link placement order, as in v1: after per-zone floors and before ledges and furniture. Floor links use the commit → flood → undo guard.

**Passage deeper in.** v1's `openPerimeterPassage` cut a south or side opening with a `doorway` threshold for some links (plan `slots` kind `south`). Port it for links whose slot kind is `south`.

### Stairs line up between storeys

The stair (or ladder, or hatch) linking storey *s* to *s±1* sits at the same building-relative `(x, y)` on both maps. The ground floor picks the spot, and the storey above or below plans around it: that cell and its 2 approach cells are pre-reserved (`slots` kind `floor`) before division runs (phase 3 does the reserving). Stair runs face south, east or west, never north (the v1 art rule); arrival is 2 cells before the near end, facing away from the flight, as v1's `stairFootprint` did.

A building with ≥ 3 storeys has a **stair core** (phase 3): one 3×3 block at the same spot on every storey, holding the up and down stairs, so the player climbs in one place. Put both stairs in it.

Verify check 4 (storey alignment): the paired stair or hatch cells of storeys *s* and *s±1* share building-relative coordinates. Make it a hard check now that the links are real.

### `joins`

`joins` (many ways into one shared map: `{ from: room id or '' = overworld, entry, chance }`) add extra **link slots** to that root's plan; they never create another map. Roll each join's `chance` per world (`seeded(`${root.id}:join:${i}`)`). Examples: four mine adits into the quarry galleries (phase 7 started one tunneler per join from its own slot), the vent ducts from every bunker level. Each join puts one link on the shared map and its partner on the `from` map (or the overworld when `from` is `''`).

### Hallways

**Hallways** are door types `hallway_north` and `hallway_south` (`content/data/world/props/doors.yaml`), the YAML entries `hallway-north` / `hallway-south`. They are drawn by stamping the material's `-ext` opening pieces into the wall and putting a clear threshold on the floor cell. The `-ext` sheet is `indoor-rooms-<material>-ext.json` (in `content/art/world/indoor/interior-walls/`), with the openings `opening_corridor`, `opening_dark`, `opening_light`, `opening_south_fade`, plus `_tall_top` / `_tall_foot` for a 2-high wall. Hallway art is still default grayscale (a `TODO(art)` in the rooms `_common.yaml`); draw what exists.

### Building → room doors

**Nothing links a building to its room yet.** Every `content/data/world/buildings/*.yaml` entry has `enters: null`. The overworld door into a room is the one `lib/area.ts` makes for the first `ROOMS` entry whose `door` is the area (phase 1 moved this onto the loaded maps).

Make the overworld door come from data: a depth-1 root with `parent: ''` is entered from its `area`'s overworld. Fill `enters` on the building entries whose building should lead into a room (the building art's door then becomes the room's entry), and have `lib/area.ts` put the door on that building. Find how `enters` is typed and read today (`lib/config/buildings.ts`, the buildings `_common.yaml`) before changing it. Rooms whose area places no matching building keep a door the way phase 1 placed it; list them in the report.

If filling `enters` across every building is larger than this phase can verify, do the wiring plus the buildings for one area group, and list the rest as follow-up in the report.

### Out of scope here

Floor and wall decals (phases 9, 10; link decals and fronting mats come with furniture, phase 12), ledges (11), furniture (12).

### Phase checks

- `scripts/check-rooms.ts`: every map has all its links placed; every link's approach cell is reached; storey alignment holds; no violations.
- Print 2 maps with links marked: a two-storey house with a cellar (three maps, stairs aligned), and the quarry galleries (4 join slots).
- Checking the overworld door placement may need `lib/area.ts` to run. Do it for one area in memory (a throwaway script), not by regenerating the map set.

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
