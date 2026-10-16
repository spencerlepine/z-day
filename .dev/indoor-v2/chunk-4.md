# Indoor rooms v2 — Phase 4 of 15: `network` port (sewers, vents) and the `mass` wall painter

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–3 are done. The shared context at the bottom is the same in every phase doc.

## What earlier phases left you

- **Phase 1** — `lib/rooms/load.ts` groups the 438 YAML rooms into about 200 **maps** (one per storey of a building or per underground level), map id = root room id, with zones (each keeps its YAML entry), derived `storey`, entry link (game id, wall or floor) and `joins`. Rooms have `plan`, `planParams`, `near`, `storey`.
- **Phase 2** — `lib/rooms/plan.ts` (`Plan`, `planKind`, reroll/fallback), `lib/rooms/verify.ts`, the `box` builder, the `ring` wall painter (template gids, then `skinInteriorWalls` to the rolled material, then `splitWallDecals`), the room layers (`LAYER_NAMES` + `wall-decor`, `wall-spill`, `wall-spill-w`, `wall-spill-e`), and `scripts/check-rooms.ts` (in-memory build + verify + stats). Kinds without a builder build as a stand-in box.
- **Phase 3** — `lib/rooms/division.ts` (houses, clinics with a corridor spine), building storey footprints, aligned stair spots. The attic's long sides are drawn by the `ring` painter as a stand-in for `mass`.

The `Plan` every builder returns:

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

Invariants verify asserts: one 4-connected floor region (LIQUID counts as floor only for liquid zones) reached from the entry slot; the junction rule (ring) or the rock thickness rule (mass) already satisfied; at least as many legal slots as the map has links (root entry + children + `joins`); `floorCells` within the kind's band. A failing builder reruns on `seeded(`${root.id}:plan:${attempt}`)` up to 8 times, then falls back: `cave → bsp`, `mine → network`, `division → box`, `bsp → network`.

## Your task

1. Port v1's network builder as `lib/rooms/network.ts` (`plan: network`): sewers, sewers-main, pipe-city hub, sludge galleries, vent crawl, tram platform. Inferred when the root has `size: null` with `sewer-brick*` or `duct-steel` walls.
2. Write the `mass` wall painter (*`lib/rooms/paint-mass.ts`*), used by `bsp`, `cave`, `mine` and `network` plans, including the shaped re-draws (rough cave walls) and `wall-spill`.
3. `network` becomes the end of the fallback chain for `cave`, `mine` and `bsp`. Until phases 5–7 add their builders, those kinds build as a stand-in `network` (not `box`), recorded in `stats.kind`.
4. Switch the attic's long sides (phase 3) to the `mass` painter, one cell thick, so the roof slope reads as a low wall.

### Network (`plan: network`) — sewers, vents, pipe hubs

Port v1's `growGraph` + `carveNetwork` + `classify` unchanged into `lib/rooms/network.ts`, with the per-network table from `CONFIG.networks` moved into YAML (`planParams` on the root). Man-made pipe grids should look like a grid; that was v1 working as designed.

Background: in v1 **every underground map was the same lattice network** (`.dev/seed-map-generator/lib/networks.mjs` `growGraph` + `carveNetwork`, entry `generateNetworkRoom`). Sewers, mines, caves, crypts and labs all came out as 2–3-wide straight tunnels on a 10–14-cell grid, with square chambers at junctions. That is wrong for caves and mines (phases 6, 7 replace it there) but right for sewers and vents, so this port keeps it.

Moving `CONFIG.networks` into YAML: put each network's table on its root room as `planParams` (the field exists from phase 1). Keep the values unchanged. The network's zone roles are the ones v1's `classify` produced (`tunnel`, `junction`, chamber); the room YAML props already target `tunnel` (203 rules) and `junction` (375 rules), so keep those names.

Mines also used v1's flooded network (a `channel` 1-cell dry ledge along 3-wide drifts); phase 7 rebuilds it in the tunneler. Keep the network port faithful anyway: `mine → network` is the mine fallback.

### Painting walls from the plan: the `mass` painter

Two painters, chosen by `plan.walls`. `ring` (phase 2) draws `division` and `box`. **`mass`** (`bsp`, `cave`, `mine`, `network`): v1's `classify` → `paintWalls`.
- Rock directly above floor is `END`, two above is `START`, and within `rockDepth` of anything visible is `CAP`; everything else is `VOID` (`void_fill`).
- Pieces come from the `mass_*` / `face_*` / `pier_*` families.
- Then the room's rolled shape (`--rough-damaged`, `--rocky-low-poly`, …) swaps pieces by v1's `contextKey` tables, and `wall-spill` is added.

Both painters write template gids. `skinInteriorWalls` moves them onto the rolled material sheet last, and `splitWallDecals` moves decals onto `wall-decor`.

**Rock thickness rule.** Wherever rock separates two floors vertically, it needs at least 3 rows (a cap row plus 2 face rows), or the mass art cannot draw it. v1's `fillThinWalls` turns any thinner vertical run of rock into floor. Port `fillThinWalls` as a shared helper here: the bsp, cave and mine builders all call it in their clean-up, and verify checks "no vertical rock run under 3 between floors" on every mass plan. Interior walls are never taller than 2 rows (`config/interiors.mjs:36`), or they hide the player.

### The wall art the `mass` painter uses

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

**Overflow and shapes.** `indoor-rooms-<material>-ext.json` holds baked decor variants that overflowed the 1000-gid block, plus the hallway openings (`opening_corridor`, `opening_dark`, `opening_light`, `opening_south_fade`, with `_tall_top` / `_tall_foot`). Cave, mine, sewer and crypt materials also ship shaped re-draws: `indoor-rooms-<material>--<shape>.json` (`rounded-top`, `rough-damaged`, `bevel-chamfer`, `bumpy-varying`, `rocky-low-poly`). Their context tiles are in `indoor-wall-extras-<material>--<shape>.json`, and v1 picked them by `contextKey` in `lib/wall-shapes.mjs` from the art tool's `shape-tables/<shape>.json`. The rough cave walls the checklist asks for are these shapes.

The shape is rolled per room from the room YAML's `walls.shapes` weights (`{}` = flat only; the flat sheet is `flat-90`), and the context sheets come from `walls.extras`. The shape tables live under the art tool (`.claude/tools/art/...`, find `shape-tables/<shape>.json`); read them at build time rather than copying them into the map tool.

**Half-corners.** The interior sheets have no half corners. Rounded and stepped corners come from the shapes above and the nibble patches. Nibble walls (`lib/nibble-walls.mjs`) are pre-baked per-room patches keyed by a layout hash, so they cannot be reused for new layouts; v2 treats them as optional (skip them).

**`wall-spill`.** A shaped wall paints onto the floor beside it; those tiles go on `wall-spill`, `wall-spill-w` and `wall-spill-e` (the game already draws them). Follow v1's `wall-shapes.mjs` for which spill goes on which layer.

A missing context key never fails the build: fall back to the flat piece for that cell and count it in the map's stats as a warning.

### Thresholds (in `lib/config/rooms.ts`)

| Plan | Size target (cells) | Shape knobs | Accept band |
|---|---|---|---|
| `network` | v1 table (`CONFIG.networks`) | unchanged | v1 |

**Reroll budget:** 8 attempts. `network` is the end of its chain, so it must always produce a plan. **Seeds:** draw only from `seeded(`${root.id}:network:${attempt}`)` and `hashAt`, so changing one room never moves another.

### Out of scope here

The `bsp`, `cave`, `mine` builders (phases 5–7), link placement (phase 8), wall decals (phase 10).

### Phase checks

- `scripts/check-rooms.ts`: every `network` map builds as `network` with no violations; mass-rule check passes on every mass plan.
- Print one sewer plan as ASCII and its classify result (`END`/`START`/`CAP`/`VOID`), and compare the shape to the v1 sewers (lattice of 2–3-wide tunnels, square chambers at junctions).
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
