import type { AreaConfig } from '../types.ts';

// Overworld areas. Only each area's size is fixed; an area with `x`/`y` (its top-left corner in world
// tiles) stays put, every other one is placed by lib/layout.ts, sprawling out from the ones before it.
// The world origin (0,0) is the Log Cabin area's center. Each area's spawn is a seeded tile on land
// (lib/spawn.ts).
// Names come from MAP-V2-MISSING-AREAS.md. Ids 003/004/006/009 keep their indoor rooms
// (lib/config/indoors.ts): Farmhouse, Sewer Entrance, Bunker, Shack. Placement step 2 (each area on a
// biome that matches its buildings) is TODO — for now layout sprawls them as before.
const AREAS: AreaConfig[] = [
  // Wilderness / start
  { id: '001_overworld', name: 'Log Cabin', x: -50, y: -50, width: 100, height: 100 },
  { id: '002_overworld', name: 'Stone Ruins', width: 100, height: 100 },
  { id: '011_overworld', name: 'Secret Mineshaft', width: 80, height: 80 },
  { id: '012_overworld', name: 'Hidden Temple', width: 100, height: 100 },
  { id: '013_overworld', name: 'Ranger Station', width: 80, height: 80 },
  // Farm / rural
  { id: '003_overworld', name: 'Farm', width: 120, height: 120 },
  { id: '014_overworld', name: 'Abandoned Farm', width: 120, height: 120 },
  { id: '015_overworld', name: 'Hedge Maze', width: 80, height: 80 },
  { id: '016_overworld', name: 'Botanical Gardens', width: 100, height: 100 },
  { id: '017_overworld', name: 'Prison', width: 120, height: 120 },
  { id: '018_overworld', name: 'Asylum', width: 100, height: 100 },
  // Spooky
  { id: '019_overworld', name: 'Graveyard', width: 120, height: 120 },
  // Rail / industrial
  { id: '007_overworld', name: 'Train Yard', width: 120, height: 100 },
  { id: '010_overworld', name: 'Radio Tower', width: 80, height: 80 },
  { id: '020_overworld', name: 'Nuclear Power Plant', width: 140, height: 140 },
  { id: '021_overworld', name: 'Construction Zone', width: 100, height: 100 },
  { id: '022_overworld', name: 'Industrial Wasteland', width: 140, height: 140 },
  { id: '023_overworld', name: 'Warehouse District', width: 120, height: 120 },
  { id: '009_overworld', name: 'Junkyard', width: 100, height: 100 },
  { id: '024_overworld', name: 'Oil Field', width: 120, height: 120 },
  // Dry / mining / western
  { id: '025_overworld', name: 'Quarry Mines', width: 120, height: 120 },
  { id: '008_overworld', name: 'Western Town', width: 120, height: 120 },
  { id: '026_overworld', name: 'Glacier Caves', width: 100, height: 100 },
  { id: '027_overworld', name: 'Rock Caves', width: 80, height: 80 },
  // Military
  { id: '006_overworld', name: 'Military Base', width: 120, height: 120 },
  { id: '028_overworld', name: 'Military Barracks', width: 100, height: 100 },
  { id: '029_overworld', name: 'Motorpool', width: 80, height: 80 },
  { id: '030_overworld', name: 'Military Airfield', width: 160, height: 120 },
  { id: '031_overworld', name: 'Radar Domes', width: 80, height: 80 },
  // Town / city
  { id: '032_overworld', name: 'Highway', width: 200, height: 60 },
  { id: '033_overworld', name: 'Highway Graveyard', width: 120, height: 80 },
  { id: '005_overworld', name: 'Suburbs', width: 140, height: 140 },
  { id: '034_overworld', name: 'Downtown', width: 140, height: 140 },
  { id: '035_overworld', name: 'Hospital', width: 100, height: 100 },
  { id: '036_overworld', name: 'Downtown Ruins', width: 140, height: 140 },
  { id: '004_overworld', name: 'Gotham City', width: 140, height: 140 },
  { id: '037_overworld', name: 'Trailer Park', width: 100, height: 100 },
  { id: '038_overworld', name: 'Roadside Motel', width: 80, height: 80 },
  { id: '039_overworld', name: 'Airport', width: 160, height: 120 },
  // Water / port
  { id: '040_overworld', name: 'Harbor', width: 140, height: 140 },
  { id: '041_overworld', name: 'Container Yard', width: 100, height: 100 },
  { id: '042_overworld', name: 'Ocean Island', width: 60, height: 60 },
  { id: '043_overworld', name: 'Broken Bridge', width: 100, height: 60 },
  { id: '044_overworld', name: 'Lake Docks', width: 80, height: 80 },
  { id: '045_overworld', name: 'Pump House', width: 60, height: 60 },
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
