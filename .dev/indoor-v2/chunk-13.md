# Indoor rooms v2 — Phase 13 of 15: Chests / loot containers (and the room spawn point)

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–12 are done. The shared context at the bottom is the same in every phase doc.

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
- **Phase 8** — `lib/rooms/links.ts` places every link, writes `facing`/`arrival`, aligns stairs between storeys, handles `joins`, stamps hallway openings, and wires buildings to rooms.
- **Phase 9** — per-zone floors, liquid floors, rugs, floor decals. The map's skin is rolled once and stored on the built map.
- **Phase 10** — wall decals on `wall-decor`, lore pin positions recorded.
- **Phase 11** — indoor ledges, placed before furniture.
- **Phase 12** — `lib/rooms/furniture.ts`: props on `objects`, decor on `ground-decor`, every placed bed sleepable and reachable (checked from the entry arrival tile until the spawn exists).

## Your task

1. **Spawn.** Port v1's `findRoomSpawn` (pipeline step 9): spiral out from the middle to the nearest clear floor. Write it on the room map where the game expects a spawn point (check how area maps and the old placeholder room maps carry one). Switch phase 12's bed reachability check to start from the spawn.
2. **Containers.** Port `placeRoomContainers` as `lib/rooms/containers.ts` (pipeline step 10, against walls only), reading each room's YAML `containers` weights.
3. **Reachability.** The final `assertRoomConnected` (pipeline step 11) in `verify.ts`: every floor cell and every door's approach is reachable from the spawn, counting every placed solid (furniture, ledges, containers).

Own seeded streams: `seeded(`${room.id}:spawn`)` if needed, `seeded(`${room.id}:containers`)`.

### Chests / Loot: the brief

We need to place chests and loot inside of the rooms. Game balance matters less for these. Maybe the loot tables give rarer items. We don't need to be too picky about the game balance.

Look at how the overworld places chests, and create a lightweight, similar pattern. Do not write elaborate unit tests validating the loot tables for indoors.

Existing outdoor chests: `/Users/notspencer/workplace/z-day/.claude/tools/data/maps` (`lib/areas/props.ts`, `lib/areas/supply.ts`).

### How loot works today

**Containers.** A container is an interactable whose type has a loot table. Types: `content/data/containers/chests.yaml` (wooden chest, tall cabinets, metal box, ammo and supply stacks, toolbox, first aid kit) and the breakables in `content/data/world/props/breakables.yaml` (crates, barrels, cardboard box pile). Each names a loot table in `content/data/loot-tables/*.yaml`.

**Loot tables.** Each entry is `{ itemId, chance, minQuantity, maxQuantity, minDifficulty }`. `minDifficulty` gates an entry to maps at or above a tier, so the same table yields better items deeper in. A room map carries its own `difficulty`, so tier gating already works indoors with no new tables. For rarer indoor loot, add higher-tier entries to the existing tables, or give rooms a deeper tier than their area. (Room tiers are phase 14; this phase only places containers.)

**Overworld placement.** `lib/areas/props.ts` places each area YAML `interactables` rule (`types`, `count`, `at` sites), then `lib/areas/supply.ts` tops the area up to its tier's region floor from `content/data/balance/targets.yaml`. It counts expected food minutes, healing, bandages, ammo, a crowbar and weapons, using `lib/config/balance.ts`. Rooms don't need this top-up: they are bonus loot on top of an area that already meets its floor.

### How v1 placed containers in rooms

v1 used `.dev/seed-map-generator/lib/containers.mjs` `placeRoomContainers`, with only the `INTERIOR_WALL` site:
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

Port `placeRoomContainers` as `lib/rooms/containers.ts`, reading each room's YAML `containers` weights (already migrated from v1's `containerTypes`; values are container or `world/props` ids → weight). The four rules reuse what `lib/areas/props.ts` already checks outdoors (route check, lane, keep-out). No balance floor and no loot-table tests: `content.test.ts` already checks container ids and loot-table references.

Notes:
- On a multi-zone map, each zone's own `containers` weights apply to candidates in that zone. Port v1's `CONFIG.containers.sites` counts and `containerZones` weights (alcoves 3, nave 0, …) into `lib/config/rooms.ts`; generated roles (`alcove`, `vault`, `arena`/`nave`) use them.
- Write containers the way area maps write them (same interactable shape, facing, frames), so the game needs no change. Map id = the root room id, so ids are `<root id>_container_NNN`.
- Keep off `plan.doorways` and their approach cells, link footprints, approaches and arrivals, hallway thresholds, ledge faces and stairs, and the furniture lanes from phase 12.

### Out of scope here

Room tiers / difficulty and loot-table changes (phase 14 sets room `difficulty`). Supply top-up indoors (not wanted).

### Phase checks

- `scripts/check-rooms.ts` runs clean and prints per map: spawn tile, containers placed, candidates rejected per rule. The final connectivity check passes on every map (every floor cell and every door approach reachable from the spawn).
- Container ids are stable: building the same seed twice gives the same ids.
- No loot-table unit tests. No regeneration of the map set is needed for this phase.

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
