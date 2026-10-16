# Indoor rooms v2 — Phase 11 of 15: Indoor ledges (raised platforms, indents, pits, pools)

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–10 are done. The shared context at the bottom is the same in every phase doc.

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
- **Phase 10** — wall decals on `wall-decor`, with lore pin positions recorded on the built map.

## Your task

Port v1's indoor ledges: checklist item "3. Ledges (1/2 high, full height), add water, voids, ground peaks/valleys to an indoor room". Suggested module: *`lib/rooms/ledges.ts`*, reusing the outdoor depth code in `lib/depth/` for the art lookup and painting.

The brief: this is a pretty complex feature. Drawing the flat ground tiles is easy, and then building on top of that to add ledges. And cliffs is pretty hard. Luckily, the logic and how to connect the tiles seamlessly was already figured out in the v1 map generation (`/Users/notspencer/workplace/z-day/.dev/seed-map-generator`), and it was implemented for the indoor rooms in v1. If some code can't be found, look at the outdoor code: the floor and cliff-ledge tiles follow the same exact pattern as the outdoor ones — it's just different art.

Pipeline position (v1 order): ledges run **after floor links, before furniture** (and before the spawn and containers), on their own seeded stream (`seeded(`${room.id}:ledges`)`).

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

**Which rooms roll ledges.** A room rolls by its network, its house kind (warehouse, factory, power plant), or for large rooms (150+ floor cells) of certain materials. The room YAML `ledges` already holds the resolved rule per room (`chance`, `count`, `shapes`, `liquid`, `railChance`) and the sheet. So v2 needs no eligibility logic: roll `ledges.chance` per room (0 = none).

Room YAML `ledges` fields: `sheet` (`/art/world/shared/cliffs-ledges/indoor-ledges-<material>.json`, matching the walls), `chance` per room, `count: [min, max]`, `shapes` (elevation | indent | pool | pit | bay | block | step → weight), `liquid` (what fills pools: water, sewer-sludge, radioactive-sludge → weight), `railChance` (safety railing on tall drops).

**Placement rules:**
- One or two per eligible room.
- After floor links and furniture, before the spawn and containers.
- A margin of 1 cell of plain floor round each, so a ledge stands 2 cells clear of walls.
- Only where the room's floor stays one connected region, checked by `connected` before and after.

(The second rule says "after floor links and furniture" while v1's pipeline ran ledges after floor links and **before** furniture. Follow the pipeline: before furniture, so furniture places around the ledges and the ledge placement does not have to dodge furniture.)

Ledges must also keep off `plan.doorways`, link footprints and their approach cells, and arrival tiles. A placement that would break connectivity is undone (commit → flood → undo).

**The art.** `content/art/world/shared/cliffs-ledges/indoor-ledges-<material>.json`, 44 materials. Each ships some of the corner styles `square`, `chamfer`, `round`, `bevel` and `rough` (concrete has square, chamfer and rough; log has square and bevel), each with its `-cliffs` and `-railed` variants. v1 rolled styles by weight (`square: 3, chamfer: 1.5, round: 1, bevel: 1.5, rough: 1.5`) from those a sheet ships. The half pieces (stairs first) are a 512-piece block per style and the cliff pieces a 1024-piece block. Every material lists the same slots, so a style or material swaps by gid.

### The outdoor counterpart in v2

The outdoor ledge code is `.claude/tools/data/maps/lib/depth/`:
- `art.ts`: key lookups computed the same way as `outline.py` `level_key` / `cliff_key`.
- `ledges.ts`: piece index from the keys file.
- `legal.ts`: shapes the art can draw.
- `paint.ts`: resolve, flatten anything without a key, paint.
- `stairs.ts`.

The indoor port can reuse `art.ts` and `ledges.ts` with the indoor keys file and sheets, and `paint.ts`'s resolve-or-flatten loop. Only the placement (v1's shape rolls) is indoor-specific. Parameterise the existing modules (keys file, sheet) rather than copying them; keep the outdoor behaviour unchanged.

Which layers ledge art and colliders go on: follow what the outdoor depth painter writes and what the game reads for outdoor ledges, so the game needs no change. Pool liquid cells take the rolled liquid's ground (see Art gaps).

### Art gaps

- `indoor-ledges-temple-stone`, `-ice`, `-padded` and `-boxcar-plank` (placeholders in the room YAML).
- The `sewer-sludge` and `radioactive-sludge` liquids need ground sheets.

Draw the placeholders; a key the placeholder sheet lacks drops that placement with a warning in stats.

### Out of scope here

Furniture (phase 12), containers (13). Outdoor ledge behaviour must not change.

### Phase checks

- `scripts/check-rooms.ts` runs clean and prints per map: ledges rolled, placed, dropped (missing key), undone (connectivity).
- The outdoor depth code is unchanged in behaviour: if it is refactored for reuse, prove it with a throwaway script that runs the outdoor ledge paint for one area before and after and compares the output, rather than regenerating the map set.
- Spot-check a warehouse room (raised platform with stairs facing S/E/W, never N; 2 cells clear of walls) and a room with a pool.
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
