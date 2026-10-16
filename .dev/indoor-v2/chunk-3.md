# Indoor rooms v2 — Phase 3 of 15: Recursive division (houses, clinics) and building storeys

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–2 are done. The shared context at the bottom is the same in every phase doc.

## What earlier phases left you

- **Phase 1** — `lib/rooms/load.ts` groups the 438 YAML rooms into about 200 **maps** (one per storey of a building or per underground level). Map id = root room id. A map's **zones** are the root plus every room reached from it by `doorway` at the same depth; each zone keeps its YAML entry (its `size` is its floor target, `{ width: [min, max], height: [min, max] }`) and has passed its `chance` roll. Each map has a derived `storey` (stairs-up/ladder-up +1; stairs-down, trapdoor, hatches, holes, `mine-*` except `mine-adit` −1; door/doorway/bulkhead/adit/cave-mouth/wall-vent/drift 0), its entry link (game id, wall or floor), and its `joins`. Rooms have `plan`, `planParams`, `near`, `storey` fields.
- **Phase 2** — `lib/rooms/plan.ts` (the `Plan` model, `planKind`, reroll/fallback), `lib/rooms/verify.ts`, the `box` builder, the `ring` wall painter (template gids, then skin to the rolled material), the extra wall layers, and `scripts/check-rooms.ts` (builds every plan in memory, runs verify, prints stats). Every map currently builds as a `box`; kinds without a builder build as a stand-in box, recorded in `stats.kind`.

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

Invariants verify asserts: one 4-connected floor region reached from the entry slot; the junction rule (ring plans) already satisfied; at least as many legal slots as the map has links (root entry + children + `joins`); `floorCells` within the kind's band. A failing builder reruns on `seeded(`${root.id}:plan:${attempt}`)` up to 8 times, then falls back `division → box` (a warning, never a throw).

## Your task

Write `lib/rooms/division.ts`: the `division` builder for multi-zone buildings with a `size` (houses, two-storey houses, clinics, barracks, offices, motels, mess halls, shops), with the corridor spine and building storey footprints. Do **houses first, then clinics** (the spine). Wire it into `planKind`'s dispatch so `division` maps stop building as a stand-in box. Output plans use `walls: 'ring'`; the phase 2 `ring` painter draws them.

### Building storeys

**Building stories:** Attic (Story N+), Ground floor (Story 0), Basement (Story N-).

**One building, one footprint.** A building's storeys share an outline, so they read as the same house:
1. **Ground floor (0)** is planned first. Its outer rectangle `W×H` comes from its zones (Footprint, below).
2. **Upper storeys (+1…)** reuse `W` exactly and `H` within ±1, and are re-divided for their own zones.
3. **The attic (topmost `ladder-up` storey of a house, barn or church)** uses `W × round(0.6·H)`. It has `northDepth 0`, no partitions (a single `box` zone), and the long sides are drawn with the `mass` painter, one cell thick, so the roof slope reads as a low wall. (The `mass` painter arrives in phase 4: plan the attic now, and draw its long sides with the `ring` painter until then. Note this in the report.)
4. **The basement (−1)** reuses `W×H` or shrinks to its own zones' area, whichever is smaller. It always gets `northDepth 0`.

"A building" is a ground-floor map plus the maps reached from it (and from each other) by storey-changing links, walking the phase 1 map graph. This applies to building maps (box and division). Underground networks, caves, mines and BSP maps are not footprint-bound.

**Stairs line up between storeys.** The stair (or ladder, or hatch) linking storey *s* to *s±1* sits at the same building-relative `(x, y)` on both maps. The ground floor picks the spot, and the storey above or below plans around it: that cell and its 2 approach cells are pre-reserved (`slots` kind `floor`) before division runs. Stair runs face south, east or west, never north (the v1 art rule); arrival is 2 cells before the near end, facing away from the flight, as v1's `stairFootprint` did. (Phase 8 places the link objects on these slots and writes arrival; this phase reserves and aligns the spots, and verify check 4 — storey alignment — starts to bite here.)

**Hospitals and other multi-storey buildings.** The YAML has no upper hospital floors today; the only level change is the morgue (`stairs-down`). To get the hospital with several floors, author the storeys as rooms. The generator needs no special case:
```yaml
- { id: hospital-ward-2f, entry: stairs-up, parent: hospital-clinic-corridor, depth: 2, size: { width: [10, 12], height: [8, 9] }, … }   # ward floor
- { id: hospital-ward-2f-corridor, entry: doorway, parent: hospital-ward-2f, … }      # its zones, as on the ground floor
- { id: hospital-ward-2f-isolation, entry: doorway, parent: hospital-ward-2f-corridor, … }
```
A building with ≥ 3 storeys gets a **stair core**: one 3×3 block at the same spot on every storey, holding the up and down stairs, so the player climbs in one place. The corridor spine (4.2) always touches it.

Authoring new hospital storeys is not part of this phase; the generator must just handle them when they appear.

### Recursive division (`plan: division`) — houses, clinics, offices, barracks

Open room walls (more like man-made buildings - residential houses, hospitals, buildings): https://en.wikipedia.org/wiki/Maze_generation_algorithm#Recursive_division_method

The algorithm is the maze-generation *recursive division* method adapted to floorplans. It splits a rectangle with a wall, leaves one gap in that wall, and recurses into both halves. A maze divides until every chamber is 1 cell wide; a floorplan divides until **every chamber is one YAML zone**, and the split positions are chosen so each chamber gets the area its zone asks for (a slice-and-dice treemap).

**What v1 did instead (for context).** v1 had none of the four algorithms. Buildings were a wall ring plus either a hand-authored floorplan (`lib/houses.mjs`: 157 plans over 69 kinds, picked from a list and mirrored E–W 50% of the time) or 1–2 random vertical piers with a gap (`paintRoomInterior`). The floorplans are not migrated; the shape is procedural now. v1's floorplans are still a good reference for what a plausible layout of a given kind looks like, and every one of them was authored around the junction rule.

**4.1 Footprint.**
- `area = Σ zone floor targets × 1.12` (slack for interior walls). Each target is `rand(size.width) × rand(size.height)` on `seeded(`${zone}:size`)`.
- Building classes set the aspect: house 1.2–1.6, clinic/hospital/office/barracks 1.6–2.6 (long buildings), mess hall/warehouse 1.3–2.0.
- `W×H` = the floor rectangle plus the 1-cell ring and `northDepth` face rows. Clamp to 7 ≤ W ≤ 31 and 5 ≤ H ≤ 20 (v1's floorplan limits).
- The ground floor of a multi-storey building also reserves the stair spot here (Building storeys, above).

The building class comes from the root (its area/room id, v1 type comment, or wall material); keep the class lookup in one place in `lib/config/rooms.ts`.

**4.2 Corridor spine (hospital, office, school, motel, barracks; any plan with ≥ 5 zones).**
- If a zone's role is `corridor` or `hall` (the YAML `hospital-clinic-corridor` is `[2,2]×[9,10]`), it becomes a **spine**: a straight band of width 2 (or 3 if `W ≥ 22`).
- The spine runs E–W across the middle (or N–S when `H > W`). It touches the entry zone and the stair core.
- Division then runs separately on the two sides of the spine. Every zone on a side gets a doorway onto the spine, so the hallway reads as a hallway, and no room is reached through another room.
- Houses with a `hall` zone get a short spine from the front door instead.

A zone's role comes from its id suffix (`…-corridor`, `…-hall`, `…-kitchen`, `…-bathroom`, …). Keep that mapping in one function.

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

The front door column is the entry's north-wall slot, which (as in phase 2) is decided before any wall: the overworld entry takes the slot nearest the top centre.

**4.4 Loops.** A tree of single gaps makes every house a dead-end tree. After division, each interior wall segment between two non-adjacent-in-tree zones gets a second doorway with `loopChance` (house 0.15, clinic/hospital 0.3, barracks 0.2), on the condition that it doesn't land on a door column, a stair cell or a pier junction. This gives the "run in a circle round the kitchen" loop the area layer asks of streets.

**4.5 What it guarantees by construction.**
- Connectivity: a spanning tree of gaps.
- The junction rule: horizontal walls stop short of vertical ones.
- No room behind another room on a spine side.
- Zone sizes within ±1 cell of the YAML targets.

Only furniture can break connectivity later, and the v1 commit/flood/undo guard catches that.

Every cut gap goes into `plan.doorways`, so later passes keep the gap and its approach cells clear.

### Zones: the contract with later passes

Every plan writes `zone` per cell, and `zones[]` with `id` and `role`. **Division zones carry the YAML room id.** Their props, floors, decals and containers come from that room's entry. Furniture, floors and containers read only `zoneOf(i)` and the zone rects, exactly as v1's `placeZoneFurniture` did. The map JSON also carries the zone RLE (same encoding as the area `zones-tag.ts` export); write it if phase 2 did not.

### How the `ring` painter draws your walls (phase 2, for reference)

- A vertical run of `WALL` from a band down is `pier_tee_from_band` → `pier_run` … → `wall_run_south_tee`, or `pier_north_cap` under a gap.
- A horizontal run is `wall_run_north` with `_end_east`/`_end_west` on its cut end, plus a `face_end` row under it when `northDepth = 1`.
- Each wall cell takes the material of the zone it faces (`houseWallMaterials`, checking the cell below first), so seams fall on cell edges between zones with different YAML walls.
- `partitions` (cage, glass) replace the material only on interior partitions, chosen once per room.
- A pier column is never a door column. Interior walls never go above 2 rows tall.

If a division output needs a piece the painter does not handle, fix the builder (the junction rule), not the painter.

### Thresholds (in `lib/config/rooms.ts`)

| Plan | Size target (cells) | Shape knobs | Accept band |
|---|---|---|---|
| `division` house | Σ zones × 1.12; aspect 1.2–1.6; W 9–18, H 7–14 | doorway 1, `loopChance` 0.15, split jitter ±1, min zone 3 (hall/bath 2) | zones ±1 cell of target |
| `division` clinic, hospital, office | Σ zones × 1.12; aspect 1.6–2.6; W 14–31 | spine width 2 (3 if W ≥ 22), doorway 2, `loopChance` 0.3 | every zone touches the spine |
| `division` barracks, mess | Σ zones × 1.1; aspect 1.3–2.0 | doorway 2, `loopChance` 0.2 | |
| attic | W × 0.6H | single zone, mass long sides | |

`planParams` on the root overrides these knobs. **Reroll budget:** 8 attempts, then fallback `division → box`. **Seeds:** draw only from `seeded(`${root.id}:division:${attempt}`)` (and `seeded(`${zone}:size`)` for the targets), so changing one room never moves another.

Extend verify for division plans: zone areas within ±1 cell of their targets; on spine plans every zone touches the spine; storey alignment of reserved stair spots.

### Out of scope here

Placing the link objects and arrival (phase 8), floors and decals (9, 10), furniture (12). The `mass` painter (phase 4).

### Phase checks

- `scripts/check-rooms.ts`: every `division` map builds as `division` (count the fallbacks; a few are fine, many mean a bug), no violations.
- Print 3 plans as ASCII: a small house, a two-storey house (both storeys, same W, stairs at the same spot), and the clinic (spine, every zone opening onto it). Check by eye that walls meet only at legal junctions.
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
