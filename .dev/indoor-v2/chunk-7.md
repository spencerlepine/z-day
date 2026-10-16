# Indoor rooms v2 — Phase 7 of 15: Tunneling (mines, adits, shafts)

> One scoped slice of the master design doc `.dev/indoor-v2/INDOOR-V2-MASTER-DOC-BACKUP.md`, made standalone: everything this phase needs is in this file. Phases run in order; this phase assumes phases 1–6 are done. The shared context at the bottom is the same in every phase doc.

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
- **Phase 5** — `lib/rooms/bsp.ts` (crypts, bunkers, labs, boss lairs).
- **Phase 6** — `lib/rooms/cave.ts` (cellular automata caves, rivers, lakes; liquid cells in their own zone).

## Your task

Write `lib/rooms/mine.ts`: the `plan: mine` builder (an agent-based tunneler). Wire it into `planKind`'s dispatch so `mine` maps stop building as a stand-in `network`. Output plans use `walls: 'mass'`.

`mine` is inferred when the root has `size: null` and the entry or a wall sheet is `mine-*` / `shored-earth`, or the v1 comment says `network mines-*`, `mine`, `mine-deep`. Rooms today: quarry-mines adits, galleries, workings, flooded, motherlode; secret-mineshaft; rock-caves mine-deep; log-cabin cellar tunnel. (Floor plan types from the brief: Mines → Tunneling Algorithms.)

Background: v1 had no tunneler. v1 mines were lattice networks (now `lib/rooms/network.ts`, the mine fallback); the rendered v1 Vesper Mine (58×47, commit `4a522cb`) reads as a street grid, not a mine. v1's flooded mine was a network with a `channel` (a 1-cell dry ledge along 3-wide tunnels); the v1 flooded mine map was 58x47.

### Tunneling (`plan: mine`)

Mines are dug, not grown. Long straight drifts follow a vein, branch off at right angles, and open into stopes where the ore was. An **agent-based tunneler** produces that look; a lattice cannot.

1. **Canvas** from the target (galleries/workings 44–56 × 36–46; adit 16–20 × 16–20; shaft/raise 12–16 × 14–18). All `ROCK`.
2. **Agents.**
   - One tunneler starts at the entry slot (an adit or drift on the north wall, or a ladder/winze landing).
   - Each `joins` entry adds one more tunneler from its own slot spread along the north and side walls. The quarry galleries get 4 (one per adit), so the shared map really is reached from 4 places.
   - Each agent has `{ x, y, dir, width, life, sinceTurn }`.
3. **Step** (per agent, round-robin, `seeded(`${id}:tunnel`)`):
   - Carve a `width×width` brush. Width is 2 for drifts, or 3 for the first agent of a `galleries` / `workings` map (the main haulage way).
   - If `sinceTurn ≥ minStraight` (5): turn 90° with `turnChance` (0.12). Never reverse, and never turn toward the canvas margin.
   - With `branchChance` (0.06, at most 6 branches per map), spawn a child agent perpendicular, at `width` 2 and `life × 0.6`.
   - With `stopeChance` (0.04, after 8 steps), carve a stope: a 5–8 × 4–6 room off the drift's side, joined by a 2-cell crosscut. It gets `role: stope`; the motherlode's crystal cavern is one large stope (14–18 × 10–14).
   - Hitting carved floor that is not your own last 4 cells: **join** with `joinChance` (0.35), which makes a loop and kills the agent. Otherwise stop 3 cells short (the rock rule) and turn.
   - `life` −1 per step (30–60 at start); dead-end tips become `alcove`.
4. **Termination.** Stop when every agent is dead or `floorShare ≥ 0.28`. Restart a dead agent from a random drift cell while `floorShare < 0.18`.
5. **Features.**
   - **Rails** (`mine-rail` decor) along every straight drift ≥ 8 cells, on the 3-wide haulage way only.
   - **Winze, ladder-hole and ore-pass** floor slots go at dead ends and stope centres, so the way down is always at the end of something.
   - The **flooded** variant fills the lowest 30% of drift cells (by y) with `LIQUID`, leaving a 1-cell dry ledge along one side wherever the drift is 3 wide (`channel`, as v1's flooded network did).
6. **Clean-up.** Apply the 3-row rock rule and v1's `bevel` on the inside of turns (1 cell) for the `rough-damaged` and `rocky-low-poly` shapes.

Zones: `tunnel` (drift), `junction` (3+ directions meet), `alcove`, `stope`, `shaft` (the landing under a winze or ladder). These are the zone names the YAML props already use.

Notes for this phase:
- The flooded variant must stay one connected region: the dry ledge is what connects it where the drift is 3 wide. Where a flooded drift is only 2 wide, leave it dry, or reroll if the map splits.
- Rails: the plan has no decor layer. Record the rail cells on the plan (for example a `rails` cell list or a `features` field) and draw them on `ground-decor` in the furniture/decor pass (phase 12). Find the `mine-rail` sheet under `content/art/world/indoor/decor` (or wherever v1's mine rails were drawn) and note it in the report.
- The floor slots at dead ends and stope centres are `slots` of kind `floor`; phase 8 assigns the map's floor links to them.
- Use v1's `bevel` from `.dev/seed-map-generator/lib/networks.mjs` (or wherever it lives).

### Thresholds (in `lib/config/rooms.ts`)

| Plan | Size target (cells) | Shape knobs | Accept band |
|---|---|---|---|
| `mine` galleries / workings | 44–56 × 36–46 | minStraight 5, turn 0.12, branch 0.06 (≤ 6), stope 0.04 (5–8 × 4–6), join 0.35, life 30–60, width 2 (main 3) | floorShare 0.18–0.28 |
| `mine` adit / raise | 16–20 × 16–20 | one agent, life 14–22, stope 0.1 | 0.15–0.30 |

`planParams` on the root overrides these knobs. **Reroll budget:** 8 attempts, then fallback `mine → network`. **Seeds:** draw only from `seeded(`${root.id}:mine:${attempt}`)` (the tunnel stream) and `hashAt`.

### Out of scope here

Link objects and arrival (phase 8), floors and liquid art (phase 9), drawing the rails (phase 12).

### Phase checks

- `scripts/check-rooms.ts`: every `mine` map builds as `mine` (fallbacks counted), no violations, floorShare inside each band. All maps now build with their own kind except recorded fallbacks: print the final count per kind.
- Print as ASCII: the quarry galleries (4 entry tunnelers), an adit, the flooded mine, the motherlode. Check long straight drifts, right-angle branches, stopes off drifts, floor slots at dead ends.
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
