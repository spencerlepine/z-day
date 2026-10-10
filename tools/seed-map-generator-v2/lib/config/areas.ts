import type { AreaConfig } from '../types.ts';

// Overworld areas. Only each area's size is fixed; an area with `x`/`y` (its top-left corner in world
// tiles) stays put, every other one is placed by lib/layout.ts, sprawling out from the ones before it.
// The world origin (0,0) is the Log Cabin area's center. Each area's spawn is a seeded tile on land
// (lib/spawn.ts).
const AREAS: AreaConfig[] = [
  { id: '001_overworld', name: 'Log Cabin', x: -50, y: -50, width: 100, height: 100 },
  { id: '002_overworld', name: 'Area 2', width: 100, height: 100 },
  { id: '003_overworld', name: 'Area 3', width: 100, height: 100 },
  { id: '004_overworld', name: 'Area 4', width: 100, height: 100 },
  { id: '005_overworld', name: 'Area 5', width: 100, height: 100 },
  { id: '006_overworld', name: 'Area 6', width: 100, height: 100 },
  { id: '007_overworld', name: 'Area 7', width: 100, height: 100 },
  { id: '008_overworld', name: 'Area 8', width: 100, height: 100 },
  { id: '009_overworld', name: 'Area 9', width: 100, height: 100 },
  { id: '010_overworld', name: 'Area 10', width: 100, height: 100 },
];

// Layout tuning (randomness comes from WORLD_SEED, lib/config/seed.ts). Each placed area sits off a
// side of an earlier one, `gap` tiles out.
const LAYOUT = {
  touchChance: 0.4, // chance the gap is 0 (edges touch)
  maxGap: 60, // otherwise the gap is 1..maxGap tiles
  attempts: 500, // candidate spots tried per area before giving up
  // Indoor rooms, same rules on their own plane per depth. A cluster's entry room is dropped near the
  // center of what it is entered from, up to `entryJitter` tiles off (widening if crowded).
  indoor: { touchChance: 0.6, maxGap: 8, entryJitter: 10 },
};

// Terrain painted past the outermost areas so the full-screen map doesn't border the edge. Each side
// (N/E/S/W) rolls its own 15..25 tiles from WORLD_SEED.
const PADDING = { min: 15, max: 25 };

export { AREAS, LAYOUT, PADDING };
