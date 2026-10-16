# Indoor rooms v2 — Phase 15 of 15: Game side — room spawn tables, cleared rooms stay cleared, indoor cap from `floorCells`

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–14 are done. The shared context at the bottom is the same in every phase doc.

## What earlier phases left you

- **Phases 1–13** — the map generator (`.claude/tools/data/maps`) builds about 200 real room maps from `content/data/world/rooms/*.yaml`: one per storey of a building or per underground level, map id = root room id (`suburbs-two-story-kitchen`, `radar-domes-lab-l2`, …), with walls, floors, decals, ledges, furniture, beds, containers, links and a spawn point. Each room map carries `storey`, `floorCells` (walkable floor cells, excluding rock and void) and a `zones` RLE (zone ids and roles: YAML room ids like `…-kitchen`, or generated roles `tunnel`, `junction`, `alcove`, `chamber`, `stope`, `arena`, `gallery`, `vault`).
- **Phase 14** — every room YAML has `difficulty`, `spawn` (`{ maxEnemies, tier }` override), `spawnTables` (ambient and hostile tables the room may roll) and `boss`; the generator writes them onto each room map. Ambient lists are filled (rodents in cellars, basements, sewers, barns, kitchens and shanties; bats in the haunted church levels, mines, caves and the belfry; no deer or crows indoors). New room-only themed hostile tables (lab, prison, skele, crawler zombies) select their rooms by `mapPrefixes` on room ids **and** are listed in the rooms' `spawnTables`. Phase 14's report holds a balance table (per map: tier, `w×h`, `floorCells`, cap today, cap on `floorCells / 50`) and a proposed indoor density per tier.

The generated map JSON in the repo may not be regenerated yet; write the game code so it works with maps that lack `spawnTables` / `floorCells` (fall back to today's behaviour).

## Your task

Game-side changes in `src/` (and `content/config/enemy-spawning.yaml`):
1. **The ambient systems honour a map's `spawnTables`** (the spawn-tables TODO). A room's list replaces `mapPrefixes` for bats; remove the v1-era bat prefixes. Rodents roll only where allowed.
2. **Hostile waves honour a room's `spawnTables`**, so the themed tables are selected by the list; then drop the themed tables' `mapPrefixes`.
3. **Cleared rooms stay cleared**: add `roomClearedAt` persistence.
4. **The indoor cap counts floor, not area**: `floorCells / INDOOR_TILES_PER_ENEMY`.
5. **Indoor density per tier** in `enemy-spawning.yaml`: needs the user's sign-off (below).
6. Unit tests for the new logic, following the existing test patterns in `src/__tests__` (or next to the systems).

### Passive mob spawns: what the game does today

**One source of truth.** Every spawn, passive or hostile, comes from `content/data/spawn-tables/*.yaml`, loaded by `src/content/spawnTables.ts`. Schema: `content/data/spawn-tables/_common.yaml`. An ambient table's entries point at `content/data/passive-mobs/`. Each table is rolled once per map by that mob's own system, with `chance` (odds the map gets it) and `count` (how many).

| Table | Mob | Odds | Count | Where it can roll |
|---|---|---|---|---|
| `ambient-rodents` | rat, mouse | 0.8 | 3 | Every map, rooms included |
| `ambient-bats` | brown bat | 0.6 | 2-4 | Only maps whose id starts with `012-001`, `004-004` or `013-` |
| `ambient-crows` | carrion crow | 0.75 | 2-4 | Never indoors (`CrowSystem` returns on `chunk.indoor`) |
| `deer-herds` | doe, buck, fawn | 0.6 | 1-3 | Outdoors on forest floor only (`DeerSystem`) |
| `wild-dogs` | stray dog | 1 | 2 | |

**Biome lists.** A biome names the tables allowed in it (`spawnTables` in `content/data/biomes/*.yaml`). Only `DeerSystem` and the hostile waves honour that list today. The rodent, bat, crow and dog systems still roll their table on every map (spawn-tables TODO).

**Problems for v2 rooms:**
- **Bats can never spawn in a v2 room.** Their `mapPrefixes` are v1 map ids (the haunted house `012-001`, the Old Mine `004-004`, Vesper Mine `013-`). v2 rooms get new ids, so no prefix matches.
- **Every room gets rodents.** Rodents have no gate, so a lab, a church and a bank all roll them at 0.8.

**The fix:**
- A map's allowed tables = the room map's `spawnTables` indoors, or its biome's `spawnTables` outdoors. Put this lookup in one place (next to how `DeerSystem` and the hostile waves read the biome list today) and have the rodent, bat, crow and dog systems use it.
- A room's list replaces `mapPrefixes` for bats, and the v1-era prefixes are removed.
- No deer or crows indoors (crows already return on `chunk.indoor`; keep it).
- Outdoors, honouring the biome list for rodents, crows and dogs changes overworld behaviour. Check each biome's `spawnTables` lists those tables where they spawn today before switching, and add them where missing so the overworld does not lose rodents, crows or dogs. Say in the report what changed outdoors.

### How a room spawns hostiles today

All of this is in `src/systems/actors/EnemySystem.ts` `spawnForChunk`; rooms take the non-streamed branch.

| What | Source of truth | Loaded by |
|---|---|---|
| Caps, wave pacing, ring, night scaling, room density, cleared delay | `content/config/enemy-spawning.yaml` | `src/content/enemySpawning.ts` |
| Which mob spawns | `content/data/spawn-tables/zombies-<tier>.yaml`, `forest-bears.yaml`, `swamp-lurkers.yaml`, and phase 14's themed room tables | `src/content/spawnTables.ts` |
| Mob stats, roles, loot, sounds | `content/data/hostile-mobs/*.yaml` (17 mobs) | `src/content/enemies.ts` |
| Bosses | `content/data/bosses/*.yaml` (11 bosses), placed by `content/data/maps/overworld.yaml` `boss` | `src/content/enemies.ts` |
| Room mob snapshots | `ROOM_MOB_SNAPSHOT_TTL` in `src/state/globalStore.ts`, `src/systems/world/RoomMobSnapshots.ts` | |

**The tier.** It's the map's `spawn.tier`, else its `difficulty`.

**The cap.** `enemy-spawning.yaml` `tiers.<tier>.maxEnemies` (moderate 6, dangerous 12, hostile 20, nightmare 35, hell 99; safe 0). It's cut to one enemy per `indoorTilesPerEnemy` (50) tiles of the room, so an 8x8 cellar holds 1 and a 24x16 hall 7. A map's `spawn.maxEnemies` replaces both.

**The budget.** Indoors the cap is also the whole spawn budget for a visit, so a room can be cleared. `nightCapMultiplier` (1.25) scales it at night.

**Pacing.** `initialCount` spawn at once on entry, already risen if the room was next door to the last one. Then `batch` every `interval` seconds while under the caps, with `nearbyCap` keeping company near the player.

**Which mob.** Each spawn rolls `rollWaveMob` with the room's tier and no biome. A room "allows every table", so every wave table whose `tiers` include the room's tier and whose `mapPrefixes` match can roll. Chance-1 tables (the `zombies-<tier>` mixes) pool their entries by weight; chance <1 tables (bears) are tried first.

Change: a room that has a `spawnTables` list allows the tier's general tables plus the themed tables it lists (a themed table rolls only in rooms that list it). Then remove the themed tables' `mapPrefixes`. A room with no list keeps today's behaviour.

**Where they spawn.** `AiShared.pickSpawnPositions`: open tiles in the player's walking region, `spawnRing` 6-14 tiles away, each passing a clearance test for that body. Indoors there is no camera check: the climb out of the ground is the arrival. There is no location preference indoors. (Preferring `alcove`/`tunnel` zones for hostiles and `kitchen`/`basement` for rodents from the map's `zones` RLE is a possible follow-up, not part of this phase.)

**Authored spawns.** A map JSON's `boss` (`MapBoss`: id, type, tile) and placed enemies spawn before the tier gate, so they work on a safe map too.

### The cap from `floorCells`

The game's indoor enemy cap is `width × height / INDOOR_TILES_PER_ENEMY` (50, `src/entities/actors/EnemyTypes.ts:60`), which counts rock and void. A 56×44 cave would get 49 enemies before the tier cap. Switching the game to `floorCells / 50` keeps the existing tuning meaningful for mass plans. Use `floorCells` when the map has it, else `width × height` as today. Check whether `INDOOR_TILES_PER_ENEMY` and `enemy-spawning.yaml`'s `indoorTilesPerEnemy` are the same value read twice; make one the source of truth if so.

### Balance: indoor density per tier (needs the user)

The brief calls this VERY IMPORTANT: there is currently a pretty low limit for how many enemies can spawn in a room. With one enemy per 50 tiles, most v1-sized rooms (zones of 5x4 to 13x9) hold 1-2 enemies. Big network maps (the 58x47 flooded mine, the 61x42 haunted church) hit the tier's `maxEnemies` instead. Decide the indoor density per tier in `enemy-spawning.yaml` before adding rooms.

Phase 14 reported a balance table and a proposed density per tier. **Ask the user to confirm the numbers before changing `enemy-spawning.yaml`** (show the proposal, the resulting cap for a few typical rooms per tier, and today's values). If the user is not available, leave the numbers unchanged, implement the rest, and list the decision as open in the report. If the change needs a per-tier field (for example `tiers.<tier>.indoorTilesPerEnemy`), add it to the YAML, its loader (`src/content/enemySpawning.ts`) and its schema/content test.

### Persistence

The brief: even when you spawn the enemies, the game needs persistence. If you leave and enter the room, those mobs stay there. If the player kills the mobs, they don't respawn in the room for quite a while.

**Mobs stay where they were.** `RoomMobSnapshots` saves a room's mobs into `globalStore.roomMobs` on every count change, every `ROOM_MOB_SNAPSHOT_TTL` (30) seconds while inside, and on the way out. Coming back within 30 world-clock seconds restores them where they stood. The adjacent room is prewarmed: its fresh roll arrives already risen.

**Clearing holds off waves.** Clearing a room in place, or coming back to one left cleared, holds the next wave for `roomClearedRespawnDelay` (900 s).

**The gap: a cleared room refills after 30 seconds.** The cleared delay is only applied when a snapshot is restored, and a snapshot older than 30 s is dropped (and pruned from the save). So a player who clears a room, leaves, and returns more than 30 s later finds it re-rolled with a fresh initial batch.

**The fix has a pattern to copy.** Static enemies now keep `globalStore.staticEnemyKills`: a saved world-clock stamp per kill. `EnemySystem` holds the spot empty until the table's `respawnDelay` has passed. Rooms can do the same:
- Add a saved `roomClearedAt: Record<mapId, worldClock>`, stamped when a room's wave count drops to zero with its budget spent.
- `spawnForChunk` skips the initial batch and starts the countdown while `now - roomClearedAt < roomClearedRespawnDelay`, whether or not a snapshot survives.
- The 30 s snapshot TTL stays as is: it only decides whether mobs reappear exactly where they stood.

Follow `staticEnemyKills` for how the field is saved, loaded, migrated (old saves without it) and pruned. Clear a room's stamp once its delay has passed and it has re-rolled.

### Out of scope here

Moving bosses into rooms (a user decision; phase 14 proposed it). Zone-preferred spawn positions. Regenerating maps. Any browser or UI testing.

### Phase checks

- Root `npx tsc --noEmit`, `npm run lint` and `npm test` pass, with new unit tests for: the allowed-tables lookup (room list, biome list, no list), bats gated by a room list instead of prefixes, themed hostile tables only in rooms that list them, `roomClearedAt` (cleared → leave → return after 30 s but before 900 s → no initial batch; after 900 s → fresh roll; old saves load), and the cap from `floorCells` with the `width × height` fallback.
- No regeneration of the map set and no end-to-end testing.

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
