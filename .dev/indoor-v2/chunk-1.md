# Indoor rooms v2 — Phase 1 of 15: Load the room YAML (map roots, zones, storeys, link ids)

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. The phases run in order; this is the first. The shared context at the bottom is the same in every phase doc.

## Your task

Write `lib/rooms/load.ts` (in `.claude/tools/data/maps`). It reads the room YAML, builds map roots and zone groups, derives each map's storey, and maps every YAML `entry` name to a game link id. Then replace `lib/config/indoors.ts`'s hard-coded `ROOMS` and the `001-001_room` id scheme with it. Also add the four new optional fields to the room schema.

No shape work happens here: until phase 2 lands, the existing placeholder builder (`lib/indoor.ts` `buildRoom`, 25x25 wood floor) may keep drawing each map. The build must keep running end to end.

### Deliverables

1. `lib/rooms/load.ts`:
   - reads every `content/data/world/rooms/*.yaml` (not `_common.yaml`);
   - groups rooms into **maps** by the rule in "From 438 YAML rooms to maps" below;
   - rolls each zone's `chance` per world on `seeded(`${zone.id}:exists`)` and leaves out zones that fail;
   - derives each map's `storey` (table below), honouring an explicit `storey:` in the YAML;
   - maps every `entry` name to a game interactable id (link table below), in one table (the master doc puts that table in `lib/rooms/links.ts`; create that file now with just the table, phase 8 fills in the rest);
   - exposes, per map: id (= root id), area, depth, storey, root room, ordered zone list (each zone keeps its full YAML entry), parent map id, entry link, and the `joins` as extra link requests.
2. Replace `ROOMS` (`lib/config/indoors.ts`) as the room list. `lib/layout.ts` `layoutIndoor`, `lib/build.ts` step 8 and `lib/area.ts` (the overworld door into a room) read the loaded maps instead. Delete `ROOMS` and the `001-001_room` id scheme once nothing reads them.
3. `storey` is written onto each map (`GameMap.storey`) and replaces `layout.ts`'s inference from `door`/`stairs`. Check whether `GameMap` (in `lib/types.ts` and the game's map type in `src/`) already has `storey`; add it if not.
4. The schema additions and their content test (section "YAML additions").

### From 438 YAML rooms to maps

The YAML has one entry per v1 *zone*, so most entries are not maps of their own. **207 rooms enter by `doorway`**: they are the kitchen, hall and bathroom of one house, or the exam rooms off one clinic corridor. Building each of them as a separate 25×25 map (what `lib/indoor.ts` does today) loses the house.

**Rule: one map per storey of a building, or per underground level.**
- A **map root** is a room whose `entry` is anything but `doorway`: `door` from the overworld or a parent room, `stairs-*`, `ladder-*`, hatches, holes, `mine-*`, `cave-mouth`, `wall-vent`, …
- A map's **zones** are its root plus every room reached from it through `doorway` links, transitively, at the same `depth`. Each zone keeps its own YAML entry for art, props, decals and containers. The zone's `size` is its floor target. Its `chance` is rolled per world (`seeded(`${zone.id}:exists`)`), and a zone that fails the roll is left out of the plan.
- The map id is the root's id (`suburbs-two-story-kitchen`). Ids of the other zones live on as zone labels in the map's `zones` RLE (same encoding as the area `zones-tag.ts` export), so props, floors and the spawn tables can still target them by id.
- `joins` (many ways into one shared map) add extra **link slots** to that root's plan; they never create another map.

This turns 438 rooms into about 200 maps. That count is the generator's real workload, and it is the right size for v1's `maxTotal`-style budgets, if those are ever needed.

Decide and document what happens when a root fails its own `chance` roll: the whole map, and every map reached only through it, is left out of that world. A child whose parent map is missing is dropped too.

### Storeys: derived from `entry`, not `depth`

`depth` counts layers (stairs-up and stairs-down are both +1), so the storey sign has to be derived:

| entry | storey change |
|---|---|
| `stairs-up`, `ladder-up` | +1 (an upstairs, a loft, an attic, a belfry) |
| `stairs-down`, `trapdoor`, `cellar-door`, `cellar-hatch`, `ladder-down`, `hole`, `bunker-stairs-down`, `bunker-hatch`, `manhole`, `grate-hole`, `dirt-hole`, `rope-hole`, `mine-*` (except `mine-adit`) | −1 |
| `door`, `doorway`, `bunker-bulkhead`, `mine-adit`, `cave-mouth`, `wall-vent`, `mine-drift` | 0 (same storey; `door` off the overworld is storey 0) |

`storey` is written onto each map (`GameMap.storey`) and replaces `layout.ts`'s inference from `door`/`stairs`.

The schema (`_common.yaml`) also lists entries this table does not name: `hallway-north`, `hallway-south`, `hatch`, `vent-shaft`. Look each up in `.dev/features/map-v2/V1-ROOMS.md`, put it in the table in code, and list your choices in the report. (`hallway-*` are same-storey wall links; see phase 8.)

### Entry names → game link ids

The YAML `entry` names map to game interactable ids in one table (`lib/rooms/links.ts`). For example:
- `mine-drift` → `doorway`
- `bunker-stairs-down` → `stairs_down` (steel style)
- `dirt-hole` → `ladder_hole_dirt`
- `grate-hole` → `ladder_hole_grate`
- `rope-hole` → `mine_rope_descent`
- `cellar-door` → `doorway` + `stairs_up` back

`Door.type` in `lib/types.ts` widens to the full id list in `content/data/world/props/{doors,hatches,ladders,stairs}.yaml`. Every `entry` name the schema allows must map to an id that exists in those files; check this in code (a missing id is a load-time error, since it is a code-table bug, not content).

### Which link is wall vs floor

Phase 8 places them, but the loader should already tag each link so later phases need not re-derive it:
- **Wall links** (door, doorway, bunker-bulkhead, mine-drift, wall-vent, mine-adit, hallway-north, hallway-south) need a north-wall slot.
- **Floor links** (stairs, ladders, hatches, holes, winzes) go on a floor cell.

### YAML additions (`content/data/world/rooms/_common.yaml`)

```yaml
plan: ''          # '' = infer | division | box | bsp | cave | mine | network
planParams: null  # overrides for that builder's knobs, e.g. { fill: 0.5 } on one cave
near: []          # division only: room ids this zone should share a wall (and a doorway) with
storey: null      # null = derive from entry; set to pin an odd case
```

The schema header says every room lists every field in `_common.yaml` and `content/content.test.ts` enforces it, so add the four fields (with these defaults) to all 438 rooms too. Do it with a careful script that keeps the files' comments and formatting (the `# TODO(art)` notes are content); check the diff.

`content.test.ts` checks that `plan` is `''` or one of the six (`division`, `box`, `bsp`, `cave`, `mine`, `network`), and that a root with an explicit `plan: division` has `size` on every zone. (Phase 3 covers inferred division roots in the generator's own verify.)

### Out of scope here

Shape building and wall art (phase 2 on), link placement and arrival (phase 8), spawn data (phase 14). Do not touch `content/data/world/buildings/*.yaml` `enters` yet (phase 8).

### Phase checks

- A throwaway script (in `$CLAUDE_JOB_DIR/tmp`, run with `node`) loads the rooms and prints: map count (expect about 200), maps per storey, and any room the grouping could not place. Every room is either a root or a zone of exactly one map.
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
