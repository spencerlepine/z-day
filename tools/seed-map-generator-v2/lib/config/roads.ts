// Roads (lib/roads/): paths and roads over the finished terrain (biome + depth). They obey it: a road
// keeps to one level and changes level only on a stair, crosses water only as a ford or a bridge, and
// never touches ledge / cliff / pond art. Tiles unless noted.
//
// Tiers (index = tier):
//   0 natural   the way the land itself leads from biome to biome; nothing drawn (cleared for props later)
//   1 path      a dirt footpath, along a natural route
//   2 track     an unpaved road, along a natural route
//   3 road      paved, routed on its own: straight runs, cuts through woods, bridges water
//   4 highway   a wide paved road, rare
const ROADS = {
  // `materials`: one picked per route (the first is the usual one). `edge`: up to that many tiles added to
  // the width here and there along a slow noise, so the edges bump. `wobble`: tiles the road drifts to
  // either side of its line, slowly, so a long straight is never ruler-straight. `clear`: tiles kept clear
  // either side of the road's half width (lib/roads/reserve.ts) — no building or prop goes there.
  tiers: [
    { name: 'natural', materials: [], width: 2, edge: 0, wobble: 0, clear: 3, bridge: null },
    { name: 'path', materials: ['dirt-path', 'dirt-path', 'gravel-path'], width: 2, edge: 0, wobble: 0, clear: 1.5, bridge: 'dock-plank' },
    { name: 'track', materials: ['gravel-path', 'dirt-road'], width: 3, edge: 0, wobble: 0, clear: 1.5, bridge: 'dock-plank' },
    { name: 'road', materials: ['paved-road'], width: 4, edge: 1.4, wobble: 1.2, clear: 2, bridge: 'sidewalk' },
    { name: 'highway', materials: ['paved-road'], width: 6, edge: 1.6, wobble: 1.5, clear: 2, bridge: 'sidewalk' },
  ] as { name: string; materials: string[]; width: number; edge: number; wobble: number; clear: number; bridge: string | null }[],
  edgeScale: 7, // tiles per bump of `edge`; `wobble` swings over ~5× that

  // The natural network: biome cells (not `skipBiomes`) that share at least `minBorder` tiles of border
  // are neighbours; a spanning tree over them joins every cell, then each other neighbour pair gets a
  // link with `loopChance`. A link is walked by 1, 2 or 3 routes (by weight), each a different way.
  network: { skipBiomes: ['lake'], minBorder: 24, minCellTiles: 400, loopChance: 0.3, routes: [0.7, 0.24, 0.06] },

  // Where a route starts and ends. It starts on a road already in its cell (`joinChance`), else near the
  // cell's point. It crosses into the next cell at a border tile (the least detour of `crossings` random
  // ones), then ends
  // `reach` of the way from that border to the next cell's point (< 0.3 barely gets in, > 1 goes past),
  // `spread` × cellSize off that line to either side.
  ends: { joinChance: 0.6, crossings: 3, startSpread: 0.3, reach: [0.12, 1.25], spread: 0.45 },

  // Walking cost per tile (natural routes): 1, plus `wander` × a noise field ~`scale` tiles across (so
  // routes meander along easy ground), plus `edge` within `edgeDist` of blocked ground (so they keep off
  // ledges and pond rims). A tile already on a road costs × `reuse` (routes merge into trunks), one within
  // `nearDist` of a road × `near` (so they never run alongside one); a tile within `avoidDist` of an
  // earlier route of the same link × `avoid` (its other routes go another way). Water is a ford: `water` per tile, and a route
  // with a run over `maxFord` is dropped.
  cost: { wander: 5, scale: 22, edge: 3, edgeDist: 2, reuse: 0.4, near: 1.8, nearDist: 4, avoid: 3, avoidDist: 14, water: 14, maxFord: 4, foundation: 12 },

  // Margin round water: land within `small` tiles of a stream / pond, or `large` of open water over
  // `largeWidth` across, costs up to `cost` more per tile, most at the edge. Routes keep that far off, and
  // a road beside a river follows its bends at about that distance.
  shore: { small: 6, large: 16, largeWidth: 12, cost: 9 },

  // Junctions: a route only starts on an existing road (and a branch only leaves one) at least `spacing`
  // tiles from every other junction and route end. A branch never comes within `branchClear` of any other
  // road, past its first few tiles.
  junctions: { spacing: 45, branchClear: 10 },

  // Shape: each leg of a route (start → border, border → end) bows through a waypoint `at` of the way
  // along it, pushed `amp` × its length to one side; then its grid steps are pulled into straight chords
  // of up to `chord` tiles, so it curves at any angle instead of in 45° steps.
  bends: { at: [0.3, 0.7], amp: [0.06, 0.22], chord: 10 },

  // Upgrading natural routes: each becomes tier 0/1/2 by `weights`; an upgraded one is drawn over its
  // whole length, or with `partialChance` over only a stretch of it (`partial` of its length, from one end).
  upgrade: { weights: [0.35, 0.45, 0.2], partialChance: 0.35, partial: [0.3, 0.7] },

  // Branches: each drawn route sprouts up to `max` dead-end paths (tier 1) with `chance` each, from
  // somewhere along its middle, heading `angle` radians off it for `length` tiles; dropped if it walks over
  // `detour` × the straight distance.
  branches: { chance: 0.35, max: 2, angle: [0.7, 1.9], length: [18, 55], detour: 1.8 },

  // Area connections (lib/roads/areas.ts): every overworld link between two areas gets a route, from a
  // walkable tile near a random point of one area's inner part (`inset` trimmed off each side; `tries`
  // points tried) to one of the other's. Its tier by `tiers` weights — mostly natural (invisible).
  areas: { inset: 0.2, tries: 6, tiers: [0.6, 0.3, 0.1] },

  // Paved roads and highways, rare: `count` of them (by weight: 0, 1, 2), each joining two cells at least
  // `minSpan` × cellSize apart. Only along the grid's axes (never diagonal), with `turn` added per corner,
  // so they run in long straights; never on stairs. Water is a bridge (`water` per tile, so they go round
  // lakes and bridge rivers; longest `maxBridge`); a pair that fails is dropped and another tried, up to
  // `attempts` in all. `highwayChance` of them are highways.
  paved: { count: [0, 0.8, 0.2], minSpan: 2.2, wander: 0.4, turn: 60, water: 8, maxBridge: 14, attempts: 8, highwayChance: 0.25 },
};

export { ROADS };
