# Roads Spec: Settlement Roads (extension to BIOMES_SPEC.md and RIVERS_SPEC.md)

**Audience:** AI coding agents. This extends the working generator (hash, noise, warped jittered-grid Voronoi, climate biomes, prop blending, lake-owned rivers with a lazy segment index). Reuse its modules and conventions. Do not rewrite or restructure it. Read `sampleBiome`, `cell()`, the river generator, and its bucket index first. Roads deliberately copy the river architecture.

## Goal
Some land cells host a **settlement** at their feature point. Neighboring settlements are linked by wandering roads. Roads cross biome borders freely and **bridge** over rivers and short stretches of lake. A road only overrides the ground tile and suppresses props. It never changes biome or river data.

## Hard constraints
- Same as before: Node.js + TypeScript strict, **zero dependencies**, no `Math.random`/`Date`, **pure function of `(seed, x, y)`**, identical output regardless of query order.
- **No global graph passes** (no world-wide MST, no A*, no flood fills at generation time). Edges are decided locally from nearby settlement cells only.
- Data-driven: settlements are enabled per biome via `BiomeDef.settlement`. No `if (biome === 'meadow')` in code.
- Extend the JSON schema; don't break existing fields.

## Concept
1. A cell is a **settlement** if its biome has `settlement` and `hash01(cell, SALT_SETTLE) < settlement.chance`.
2. Candidate edges link settlements within `maxLinkDist = linkFactor * cellSize`. They are pruned with a **Relative Neighborhood Graph** test, which keeps roads sparse and planar-ish without a global pass.
3. Each kept edge becomes a **wandering polyline** between the two feature points, indexed in buckets like river segments.
4. A tile is road if it lies within half the local width of any road polyline. Where that tile is also water (river or lake), it becomes a **bridge**.
Everything runs in **warped coordinates** (the same `wx, wy` the biome and river lookups use), so road endpoints land exactly on settlement cell points.

## Algorithm

**1. Settlements.** Salts: `SALT_SETTLE`, `SALT_TIER`, `SALT_ROAD`, `SALT_ROAD_WANDER`, `SALT_ROAD_EDGE`. `tier` (0 hamlet, 1 village, 2 town) comes from `hash01(cell, SALT_TIER)` against `tierWeights`. Tier sets plaza radius and road width.

**2. Edge candidates (per settlement A).** Look at the 7x7 block of cells around A's cell (cached `cell()`). For every other settlement B with `|A-B| <= maxLinkDist`:
- **Canonical owner:** the edge is generated only by the lexicographically smaller `(cx, cy)` of the pair, so it exists exactly once whichever side asks.
- **RNG prune:** drop the edge if any settlement C (from the 7x7 block around A) satisfies `max(|A-C|, |B-C|) < |A-B|`. Ties keep the edge. Every settlement with any neighbor in range keeps at least its nearest-neighbor edge.

**3. Path (wander).** Straight line from A to B, sampled every `stepLen` tiles:
```
L = |B-A|; n = max(2, round(L / stepLen)); dir = (B-A)/L; perp = (-dir.y, dir.x)
amp = min(wanderMax, wanderFrac * L)
for i in 0..n:  t = i/n
  off = (vn(seed, SALT_ROAD_WANDER, i * wanderFreq, edgeKey & 0xffff) - 0.5) * 2 * amp * sin(PI * t)
  p_i = A + dir * L * t + perp * off              // sin(PI*t) pins both endpoints exactly
width = [1.5, 2, 3][max(tierA, tierB)]
```
`edgeKey = hash32(seed, hash(A), hash(B), SALT_ROAD)` with A, B in canonical order.

**4. Water check (reject, don't pathfind).** Walk the polyline at 1-tile steps. `isWater(wx, wy)` = nearest cell's biome is water (`BiomeDef.water`) OR `riverAt(wx, wy)`. Reject the edge if the water fraction exceeds `maxWaterFrac` or the longest consecutive water run exceeds `maxBridgeLen`. Roads depend on rivers and never the reverse, so there is no cycle.

**5. Spatial index with lazy generation.** Same as rivers: `roadBuckets: Map<string, Segment[]>`, `bucketSize` 16, segment `{ax, ay, bx, by, wa, wb, angle}`, inserted into every bucket its bounding box (padded by `maxWidth/2 + edgeAmp + 1`) overlaps. `ensureRoads(bx, by)` loops settlement cells within `R = ceil(linkFactor) + 2` cells of the bucket, generates the edges they own (steps 2 to 4), and inserts the survivors. Track `generated` sets. Reset **all** caches (cells, river buckets, road buckets, generated sets) together on seed change.

**6. Tile query (warped space).**
```
roadAt(wx, wy): ensureRoads(bucketOf(wx, wy))
  best = Infinity; angle = 0
  for seg in roadBuckets.get(bucketOf(wx, wy)) ?? []:
    t = clamp(dot(p-a, b-a) / |b-a|^2, 0, 1); d = |p - (a + t*(b-a))|
    v = d - lerp(seg.wa, seg.wb, t) / 2;  if v < best: best = v; angle = seg.angle
  best += (vn(seed, SALT_ROAD_EDGE, wx * edgeFreq, wy * edgeFreq) - 0.5) * 2 * edgeAmp
  return { road: best <= 0, dist: best, angle }
```
**Plaza:** if the tile's own cell is a settlement and `|(wx,wy) - (px,py)| <= plazaRadius[tier] + edgeNoise`, the tile is plaza.

**7. Integration (order matters).** In `sampleBiome`, after biome and river:
1. `ground = biome.groundTileId`; if river, `ground = riverGroundTileId` (existing).
2. `water = isLakeBiome || river`.
3. If `roadAt.road`: surface = `water ? BRIDGE : ROAD`, ground = `water ? bridgeGroundTileId : (biome.roadGroundTileId ?? cfg.roadGroundTileId)`.
4. Else if plaza and not water: surface = `PLAZA`, ground = `cfg.plazaGroundTileId`.
5. Add to `BiomeSample`: `surface: 0 | 1 | 2 | 3` (none, road, bridge, plaza), `roadAngle`, `roadDist`.
**Never change** `biomeIndex`, `borderDist`, `neighborBiomeIndex`, or the `river` flag. Props: `samplePropAt` returns `null` when `surface !== 0` or `roadDist <= roadClearance`. Refactor `sampleBiome` into a warp step plus `sampleAtWarped(wx, wy)`, so the road generator can call the biome lookup in warped space without warping twice.

## Types (adapt names to the codebase)
```ts
interface SettlementDef { chance: number }                    // BiomeDef.settlement
// BiomeDef additions: settlement?: SettlementDef; roadGroundTileId?: number; water?: boolean
interface RoadConfig {
  roadGroundTileId: number; bridgeGroundTileId: number; plazaGroundTileId: number;
  linkFactor: number; stepLen: number; wanderFrac: number; wanderMax: number; wanderFreq: number;
  maxWaterFrac: number; maxBridgeLen: number; roadClearance: number;
  tierWeights: [number, number, number]; plazaRadius: [number, number, number]; roadWidth: [number, number, number];
  edgeAmp: number; edgeFreq: number; bucketSize: number;
}
```

## Starting values (tiles unless noted; expose in config, tune later)
| Param | Default | Param | Default |
| --- | --- | --- | --- |
| settlement.chance | meadow 0.30, forest 0.12, sand 0.08, lake none | wanderFrac / wanderMax | 0.12 / 6 |
| linkFactor | 2.2 (x cellSize) | wanderFreq (per step) | 0.2 |
| stepLen | 3 | maxWaterFrac | 0.3 |
| tierWeights | [0.6, 0.3, 0.1] | maxBridgeLen | 8 |
| plazaRadius | [2.5, 3.5, 5] | roadClearance | 1 |
| roadWidth | [1.5, 2, 3] | edgeAmp / edgeFreq | 0.35 / 0.4 |
| bucketSize | 16 | | |

Invariants: `roadWidth` min `>= 1.5` (4-connected roads at any angle), `edgeAmp < minWidth / 2`, `plazaRadius max <= cellSize / 2` (so only the tile's own cell can claim it), and `maxLinkDist` fits the 7x7 block (`linkFactor <= 2.4`).

## JSON output
Keep existing fields. Add a `surface` layer (0 none, 1 road, 2 bridge, 3 plaza; same shape/format as the existing layers). Add `settlements: [{x, y, tier, biome}]` in **tile** coordinates. Because settlement points live in warped space, resolve each to the in-map tile whose warped center is nearest the point (search a box around the point), then emit it. Ground layer already holds the road, bridge, and plaza tile ids.

## Acceptance tests (write these)
1. **Determinism:** same seed gives byte-identical JSON; different seeds differ.
2. **Order independence (critical):** sample a region in row, reverse, and random order, each with a **cold cache**. The `surface` layer must be identical. This also proves the roads-to-rivers dependency stays lazy-safe.
3. **Edge symmetry:** for random settlement pairs, `edgeExists(A, B) === edgeExists(B, A)`, and each kept edge is generated exactly once.
4. **Graph shape:** average settlement degree is roughly 1.5 to 3; every settlement with a neighbor in range has at least one road; road crossings are rare (count them).
5. **Connectivity and bridges:** at least 99% of road tiles are 4-connected to a plaza (exempt components touching the map border). Bridges appear only on water tiles. No road covers lake-biome ground except as a bridge. The longest bridge run is `<= maxBridgeLen` plus the road width.
6. **Seamless land:** `biomeIndex` and the river mask match a roads-disabled run of the same seed.
7. **Coverage:** on a 512x512 map for several seeds, roads are roughly 0.5 to 3% of tiles, settlements are 1 to 4% of cells, and at least one bridge appears.
8. **Visual:** render a debug PNG per seed. Look for spaghetti (lower `linkFactor`), dead-straight roads (raise `wanderFrac`), and settlements with no roads (raise `linkFactor` or `chance`).

## Pitfalls and non-goals
- Do not build a world-wide road graph or run pathfinding. Reject bad edges instead. A rejected edge is correct behavior.
- Do not skip the canonical-owner rule. Without it, edges are generated twice or not at all depending on which side is queried first.
- Do not compute roads in unwarped tile space. Endpoints would miss the settlement points.
- Do not let the plaza overwrite water. Do not let a road alter biome, river, or border data. Only ground and props change.
- Not in v1: junction and corner autotiling, road hierarchy beyond width, buildings and NPC placement, fords, roads avoiding cliffs or elevation, long causeways across lakes, signposts. `surface` and `roadAngle` are exposed so these can be added later.