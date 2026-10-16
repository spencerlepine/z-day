# Area Placement Spec: Terrain-First + Clear Markers

**Audience:** AI coding agents working on `.claude/tools/data/maps`. Companion to
`content/data/world/areas/*.yaml` (what each area contains) and `MAP-V2-BIOMES-DESIGN.md` (how terrain generates).

## Problem

Areas used to be laid out by random sprawl _before_ any terrain existed, then the terrain was painted
under them — so an area could land mostly on a lake, a cliff field, or any other unbuildable ground.
An area is a playable pocket of buildings and structures: it must target **open** ground. Elevation does
NOT matter — buildings may sit on plateau tops, valley floors, anywhere a flat same-level patch exists.
Only water, ledge/cliff art cells, and stairs are unbuildable.

## Measured supply (2026-10-10, current seed, 1558x1116 world)

84% of tiles are buildable; non-overlapping same-level clear squares: 1991x 20², 673x 30², 324x 40²,
97x 60², 33x 80². Largest building sprite is 13x17 cells (`buildings-city-grocery`); most are <= 6x10.
**Conclusion: no biome/depth threshold tuning is needed — supply far exceeds demand.** Re-measure with
`scripts/render-areas.ts --stats` after terrain changes.

## Pipeline inversion

Old: layout areas → bounds → terrain/biome → depth → roads → props → slice areas.
New:

1. **bounds** — estimated from total area demand (`lib/config/area-content.ts`): world square around the
   origin sized so areas fill ~`FILL` of it, plus seeded padding.
2. **grid + depth** — unchanged, now computed before any area exists.
3. **openings** (`lib/areas/openings.ts`) — scan the finished terrain for **clear markers**: axis-aligned
   squares (sizes 64/48/32/24/16/12) that are same-level, land-floored, liquid-free, ledge-art-free and
   stair-free. Greedy, non-overlapping, deterministic (no RNG — pure function of the terrain).
4. **placement** (`lib/areas/place.ts`) — each area claims markers:
   - Areas sorted by demand, biggest first; pinned areas (Log Cabin) keep their x/y.
   - A candidate rect is centred on a marker that fits the area's largest chunk; scored by
     **biome fit** (share of claimed markers whose biome is in the area's `fits` list), **chunk
     satisfaction**, and a **near-water bonus** for docks/harbors. Deterministic tie-break.
   - The claimed markers become the area's **foundations** — the rects buildings will be stamped into.
     An area may hold several split chunks (e.g. cabin clusters threaded through forest).
5. **links** — minimum spanning tree over placed area centres replaces the old sprawl tree; roads and
   indoor layout consume it as before.
6. **roads → props → slice** — props keep off foundations, so they stay clear for buildings.

## Demand config (`lib/config/area-content.ts`)

Per area: `chunks: [{size, count}]` (how many clear squares of each size it needs), `fits: [biomes]`,
`nearWater?: true`, and `buildings: []` — the TODO hook. When the building list for an area is filled
in, the stamper (TODO in `lib/area.ts`) packs them into that area's foundations. Chunk budgets are
derived from the building lists in `content/data/world/areas/*.yaml` and the sheet footprints.

## Still TODO (left as code TODOs)

- Building stamping into foundations (waiting on per-area building lists).
- Roads may still cut through a foundation; the stamper must avoid road tiles (or reserve should grow).
- Area-internal paths between an area's own chunks (need not join the terrain roads).
- Hole-less area borders (MAP-V2-TODO.md item 5).
- Indoor rooms: out of scope entirely.
