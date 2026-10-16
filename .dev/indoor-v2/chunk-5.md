# Indoor rooms v2 — Phase 5 of 15: BSP trees (crypts, church undergrounds, bunkers, labs, boss lairs)

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–4 are done. The shared context at the bottom is the same in every phase doc.

## What earlier phases left you

- **Phase 1** — `lib/rooms/load.ts` groups the 438 YAML rooms into about 200 **maps** (one per storey of a building or per underground level), map id = root room id, with zones (each keeps its YAML entry), derived `storey`, entry link (game id, wall or floor) and `joins`. Rooms have `plan`, `planParams`, `near`, `storey`.
- **Phase 2** — `lib/rooms/plan.ts` (`Plan`, `planKind`, reroll/fallback), `lib/rooms/verify.ts`, the `box` builder, the `ring` wall painter (template gids, then `skinInteriorWalls` to the rolled material, then `splitWallDecals`), the room layers (`LAYER_NAMES` + `wall-decor`, `wall-spill`, `wall-spill-w`, `wall-spill-e`), and `scripts/check-rooms.ts` (in-memory build + verify + stats).
- **Phase 3** — `lib/rooms/division.ts` (houses, clinics with a corridor spine), building storey footprints, aligned stair spots.
- **Phase 4** — `lib/rooms/network.ts` (v1 lattice port for sewers and vents, per-network table in the root's `planParams`), the `mass` wall painter (`classify` → `END`/`START`/`CAP`/`VOID` → `mass_*`/`face_*`/`pier_*` pieces → shaped re-draw by `contextKey` → `wall-spill`), and a shared `fillThinWalls` helper (3-row rock rule). Kinds without a builder yet build as a stand-in `network`, recorded in `stats.kind`.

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

**Invariants every builder must hand back** (asserted in `lib/rooms/verify.ts`):
- one 4-connected floor region (LIQUID counts as floor only for liquid zones), reached from the entry slot;
- the junction rule (ring plans) or the rock thickness rule (mass plans), already satisfied;
- at least as many legal slots as the map has links (root entry + children + `joins`);
- `floorCells` within the kind's target band.

**Reroll, then fall back.** A builder that fails an invariant reruns on `seeded(`${root.id}:plan:${attempt}`)`, up to 8 attempts. After that it falls back one step: `cave → bsp`, `mine → network`, `division → box`, `bsp → network`. The fallback is recorded in `stats.kind`, and verify warns. Generation never throws for content.

**Seeds:** every builder draws only from `seeded(`${root.id}:<builder>:<attempt>`)` and `hashAt`, so changing one room never moves another, as with the area layers.

**The rock thickness rule.** Wherever rock separates two floors vertically, it needs at least 3 rows (a cap row plus 2 face rows), or the mass art cannot draw it. `fillThinWalls` (v1's, ported in phase 4) turns any thinner vertical run of rock into floor. Interior walls are never taller than 2 rows, or they hide the player.

**How the `mass` painter draws your plan** (phase 4): rock directly above floor is `END`, two above is `START`, and within `rockDepth` of anything visible is `CAP`; everything else is `VOID` (`void_fill`). Pieces come from the `mass_*` / `face_*` / `pier_*` families, then the room's rolled shape (`--rough-damaged`, `--rocky-low-poly`, `--bevel-chamfer`, …) swaps pieces by v1's `contextKey` tables, and `wall-spill` is added. Your builder outputs `ROCK` / `FLOOR` / `LIQUID` cells with `walls: 'mass'`; it never picks pieces.

**Zones: the contract with later passes.** Every plan writes `zone` per cell, and `zones[]` with `id` and `role`. Generated roles (`tunnel`, `junction`, `alcove`, `chamber`, `stope`, `arena`, `gallery`, `vault`) match the `zone:` values the room YAML props already use: tunnel 203, junction 375, alcove 222, arena 36 rules. Furniture, floors and containers read only `zoneOf(i)` and the zone rects, exactly as v1's `placeZoneFurniture` did. The map JSON carries the zone RLE, which the spawn tables can use later: hostile spawns prefer `alcove`/`tunnel`.

**North-wall slots on mass plans.** Wall links (door, doorway, bunker-bulkhead, mine-drift, wall-vent, mine-adit) need a north-wall slot: 3 columns of plain north wall (START over END on mass plans) with walkable floor 2 rows below. Mass plans use v1's `slotCandidates`, and a plan with too few slots rerolls. The entry from the overworld always takes the slot nearest the top centre. (Phase 8 places the link objects; your builder must leave enough legal slots.)

## Your task

Write `lib/rooms/bsp.ts`: the `plan: bsp` builder. Wire it into `planKind`'s dispatch so `bsp` maps stop building as a stand-in `network`. Output plans use `walls: 'mass'`.

`bsp` is inferred when the root has `size: null` and the walls are `crypt-stone` / `ossuary-bone` / `gothic-stone` / `bunker-*` / `clinical`, or the room is an arena or boss lair. Rooms today: haunted church, crypt, catacombs; bunker L1, lab L2/L3; power-plant galleries; facility hall; every boss arena. (Floor plan types from the brief: church underground → BSP Trees.)

Background: v1 had no BSP. Every underground v1 map was the same lattice network (now `lib/rooms/network.ts`), so crypts and labs read as street grids. The rendered v1 maps at commit `4a522cb` show it; the v1 haunted church was 61x42.

### BSP trees (`plan: bsp`)

Binary space partitioning gives the "chambers joined by corridors" dungeon look: rooms of varied size, every one off a passage, all in a solid rock mass.

1. **Canvas** sized from the kind's target (thresholds below), e.g. crypt 38–46 × 30–36. All `ROCK`.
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

The church nave mask: find `arena.mask` in v1's config (`.dev/seed-map-generator/lib/config/`, the haunted church) and port it as data.

A BSP map with several YAML zones (for example a bunker level with doorway zones): assign each YAML zone to a chamber (largest zones to largest chambers; the root zone to the chamber holding the entry slot) and keep the generated roles for the rest. Write the YAML id as the zone `id` and the generated role as its `role`.

### Thresholds (in `lib/config/rooms.ts`)

| Plan | Size target (cells) | Shape knobs | Accept band |
|---|---|---|---|
| `bsp` crypt / church under | 38–46 × 30–36 | minLeaf 10×8, ratio 0.38–0.62, maxDepth 5, fill 0.55–0.9, corridor 2, chamfer 1–2, `extraLoops` 0.15 | floorShare 0.28–0.45 |
| `bsp` catacombs | 44–52 × 36–44 | as crypt; gallery when aspect > 2.2, niches every 2–3 | 0.25–0.42 |
| `bsp` bunker, lab | 36–44 × 28–36 | minLeaf 11×9, corridor 3, no chamfer, `extraLoops` 0.2 | 0.30–0.48 |
| `bsp` boss lair, arena | 40–50 × 32–40 | arena = largest leaf + 1 neighbour, ≥ 18×12 | arena ≥ 200 cells |

`planParams` on the root overrides these knobs. **Reroll budget:** 8 attempts, then fallback `bsp → network`. **Seeds:** draw only from `seeded(`${root.id}:bsp:${attempt}`)` and `hashAt`.

The chamfers need the room's shape to be `bevel-chamfer` (crypt) to draw well. If a crypt/catacomb room's `walls.shapes` does not offer it, chamfer anyway; the mass painter falls back to flat pieces where a key is missing.

### Out of scope here

Link objects and arrival (phase 8), loot (phase 13), bosses on room maps (phase 14).

### Phase checks

- `scripts/check-rooms.ts`: every `bsp` map builds as `bsp` (fallbacks counted), no violations, floorShare inside each band.
- Print as ASCII: the crypt, a bunker level, a boss arena. Check chambers off corridors, a single big arena, chamfered crypt corners, no rock run under 3 rows between floors.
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
