# Indoor rooms v2 — Phase 14 of 15: Room spawn data (tier, overrides, spawn tables, bosses, themed hostile tables)

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–13 are done. The shared context at the bottom is the same in every phase doc.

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
- **Phases 8–13** — links and arrival, floors and floor decals, wall decals, ledges, furniture/decor with sleepable beds, the room spawn point, containers, and the final reachability check. Room maps are complete as maps; `floorCells` is on every room map (phase 2).

## Your task

Give every room map the spawn data the game reads, from the room YAML: `difficulty`, an optional `spawn` override, `spawnTables` (ambient and hostile), and `boss` where a room should hold one. Add room-only themed hostile tables. This phase is **content + generator**; the game-side changes (ambient systems honouring the list, cleared rooms staying cleared, the indoor cap on `floorCells`) are phase 15.

The brief (hostile mobs): VERY IMPORTANT to balance this. There is currently a pretty low limit for how many enemies can spawn in a room; the logic is in the game source (`/Users/notspencer/workplace/z-day/src`). See how the existing game balancing spawn tables for the overworld spawn in certain locations by preference. The spawn location is one part of this; the other half is the mob cap count. Persistence matters too (phase 15). Most of that logic is probably in the game today, but it needs to be wired up in the content YAML where possible.

The brief (passive mobs): spawn tables and settings like the overworld (deer?!).

### Deliverables

1. **Room YAML fields** (add to `content/data/world/rooms/_common.yaml` and every room, keeping comments; `content.test.ts` checks them):

   | Field | Meaning | Where it lands |
   |---|---|---|
   | `difficulty` | The room's tier, which drives the cap, pacing and mix | Room map `difficulty` |
   | `spawn` | `{ maxEnemies, tier }` override, for rooms that need a fixed count (a safe player bunker, a boss antechamber) | Room map `spawn` (`MapSpawnOverride`) |
   | `spawnTables` | Hostile and ambient tables the room may roll | Room map, once the game reads it |
   | `boss` | Boss id for the v1 boss rooms | Room map `boss` (`MapBoss`) |

   `difficulty` may be empty (`''`) to mean "derive" (below). Defaults: `spawn: null`, `spawnTables: []`, `boss: ''`. `content.test.ts` checks that every `spawnTables` entry names a table in `content/data/spawn-tables/`, every `boss` names a boss in `content/data/bosses/`, and `difficulty` is a tier name or empty.
2. **Generator** writes `difficulty`, `spawn`, `spawnTables` and `boss` onto each room map (the map's root room decides; on a multi-zone map take the root's values, and merge the zones' `spawnTables`). Check `lib/types.ts` / the game's `GameMap` type for `spawn`, `boss`, `spawnTables`; add `spawnTables` to the map types if missing (the game reads it in phase 15).
3. **Fill the data**: ambient tables per room, hostile themed tables per room, tiers by the default rule plus v1's fixed template tiers.
4. **Themed room-only hostile tables** in `content/data/spawn-tables/`.
5. **Remove** nothing from the game yet: bats keep their `mapPrefixes` until phase 15 makes the ambient systems read the list.
6. **Balance report** (no tuning change yet; see below).

### Passive mob spawns: what the game does today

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

**Problems for v2 rooms:**
- **Bats can never spawn in a v2 room.** Their `mapPrefixes` are v1 map ids (the haunted house `012-001`, the Old Mine `004-004`, Vesper Mine `013-`). v2 rooms get new ids, so no prefix matches.
- **Every room gets rodents.** Rodents have no gate, so a lab, a church and a bank all roll them at 0.8.

**Proposal (passive):**
- **Rooms name their ambient tables.** Add `spawnTables: []` to `content/data/world/rooms/_common.yaml`, like biomes. Fill it from the v1 room types: rodents in cellars, basements, sewers, barns, kitchens and shanties; bats in the haunted church levels, mines, caves and the belfry. No deer or crows indoors.
- **The generator writes the list onto each room map**, so the game reads it from the map JSON as it already reads `difficulty`.
- **The ambient systems honour the list** (the spawn-tables TODO; phase 15). A room's list replaces `mapPrefixes` for bats, and the v1-era prefixes are removed.

Update the "rooms pointing here" TODO in `content/data/spawn-tables/_common.yaml` to describe the new field.

### Hostile mob spawns: where it lives now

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

**Where they spawn.** `AiShared.pickSpawnPositions`: open tiles in the player's walking region, `spawnRing` 6-14 tiles away, each passing a clearance test for that body. Indoors there is no camera check: the climb out of the ground is the arrival. There is no location preference indoors; the overworld's ring spawns off camera instead. (The map's `zones` RLE now gives the game a way to prefer `alcove`/`tunnel` for hostiles and `kitchen`/`basement` for rodents later; not part of this phase.)

**Authored spawns.** A map JSON's `boss` (`MapBoss`: id, type, tile) and placed enemies spawn before the tier gate, so they work on a safe map too.

### What the rooms need: tier, themes, bosses

**Tier.** v1 gave rooms their chunk's tier, and its templates set their own: `sewers` hostile, `mine` dangerous, `vent-crawl` nightmare. A simple default is the area's tier plus one per two layers deep. The deep lab, mine and haunted chains then end at nightmare.

Implement the default in the generator (area tier from the area's map/YAML; tier order safe < moderate < dangerous < hostile < nightmare < hell; `+ floor((depth - 1) / 2)` steps, capped at nightmare unless the YAML says otherwise). The YAML `difficulty` pins a room; set it on the v1 template rooms (sewers hostile, mine dangerous, vent crawl nightmare). A safe player bunker gets `spawn: { maxEnemies: 0 }` or tier `safe`.

**Themed mixes.** Add hostile wave tables limited to rooms, so themed zombies finally spawn: lab zombies in the radar-domes lab and military-base bunker levels, prison zombies in the prison, skele and crawler zombies in the haunted crypt levels. A room's `spawnTables` would select them. Until the game reads that list, `mapPrefixes` on the generated room ids does the same.

Room map ids are the root room ids (`radar-domes-lab-l2`, `prison-holding-cells`, …), so `mapPrefixes` like `radar-domes-lab`, `military-base-bunker`, `military-base-lab`, `prison-`, `graveyard-` select them today. Use `mapPrefixes` **and** list the tables in the rooms' `spawnTables`, so phase 15 can drop the prefixes. Copy the shape of the existing `zombies-<tier>.yaml` tables; the new tables use a chance < 1 or weights so the tier mix still shows up. Check the mobs' YAML for any role/tier flags they need.

**Bosses.** v1 put several bosses in rooms (the boss lair, the Motherlode, the sewers). Today every boss is on an overworld area (`overworld.yaml` `boss`, e.g. `mad-scientist-boss`, `mutant-plant-boss`). Decide per boss whether it moves into its room; `MapBoss` on a room map already works.

Moving a boss is a design decision for the user. In this phase, add the `boss` field and the generator wiring (a boss tile on the room's `arena` zone, else its largest zone, clear of links), but do **not** move any boss off the overworld. Put a per-boss proposal (which room, why) in the report.

### Balance before tuning

With one enemy per 50 tiles, most v1-sized rooms (zones of 5x4 to 13x9) hold 1-2 enemies. Big network maps (the 58x47 flooded mine, the 61x42 haunted church) hit the tier's `maxEnemies` instead. Decide the indoor density per tier in `enemy-spawning.yaml` before adding rooms.

Today's cap counts `width × height`, including rock and void (`src/entities/actors/EnemyTypes.ts:60`, `INDOOR_TILES_PER_ENEMY` 50). A 56×44 cave would get 49 enemies before the tier cap. Phase 15 switches the game to `floorCells / 50`.

For this phase: produce a balance table from `scripts/check-rooms.ts` (or a throwaway script): per map, its tier, `w×h`, `floorCells`, the cap today (`w×h / 50`, then the tier's `maxEnemies`) and the cap on `floorCells / 50`. Summarise by plan kind and tier, and propose an indoor density per tier for `enemy-spawning.yaml`. Do not change `enemy-spawning.yaml` in this phase; phase 15 applies the change once the user signs off on the numbers.

### Out of scope here

Game-side code (`src/`): the ambient systems reading `spawnTables`, `roomClearedAt`, the `floorCells` cap (phase 15). Moving bosses. Changing `enemy-spawning.yaml` numbers.

### Phase checks

- `npm test` at the root passes, including the new `content.test.ts` checks for the room spawn fields and the new themed tables.
- `scripts/check-rooms.ts` prints per map: tier (and whether derived or pinned), `spawnTables`, `boss`; and writes the balance table.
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
