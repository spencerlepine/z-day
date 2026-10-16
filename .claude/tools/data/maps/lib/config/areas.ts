import type { AreaConfig } from '../types.ts';
import { AREA_ENTRIES } from './area-content.ts';
import { readContent, text } from './content.ts';

// Overworld areas: one per map in content/data/maps/overworld.yaml, in that file's order. Only each map's
// size is fixed; a map with a `position` (its top-left corner in world tiles) stays put, every other one
// is placed by lib/layout.ts, sprawling out from the ones before it. The world origin (0,0) is the Log
// Cabin area's center. Each area's spawn is a seeded tile on land (lib/spawn.ts). A map's name is its
// area's (`nameKey` in content/data/world/areas/*.yaml, text in content/locales/en.yaml).
// Indoor rooms hang off an area by its `area` id (content/data/world/rooms, lib/rooms/load.ts). Placement
// step 2 (each area on a biome that matches its buildings) is TODO.
interface MapEntry {
  id: string;
  area: string;
  size: { width: number; height: number };
  position?: { x: number; y: number };
  boss?: MapBoss;
}

// A map's one boss (`boss` in content/data/maps/overworld.yaml): which boss, and the circle (map tiles) it stands in.
interface MapBoss {
  bossId: string;
  zone: { x: number; y: number; radius: number };
}
const OVERWORLD = readContent<{ maps: MapEntry[] }>('maps/overworld.yaml').maps;

const AREAS: AreaConfig[] = OVERWORLD.map((map) => {
  const nameKey = AREA_ENTRIES.get(map.area)?.nameKey;
  if (!nameKey) throw new Error(`maps/overworld.yaml: ${map.id} has unknown area ${map.area}`);
  return {
    id: map.id,
    name: text(nameKey),
    ...(map.position ? { x: map.position.x, y: map.position.y } : {}),
    width: map.size.width,
    height: map.size.height,
  };
});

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

// Each area's overworld map id (`suburbs` → `005_overworld`), the first map an area appears on: the map an
// indoor room of that area (content/data/world/rooms, lib/rooms/load.ts) is entered from.
const MAP_OF_AREA = new Map<string, string>();
for (const map of OVERWORLD) if (!MAP_OF_AREA.has(map.area)) MAP_OF_AREA.set(map.area, map.id);

// Each overworld map's boss, by map id; a map with none is absent.
const BOSS_OF = new Map(OVERWORLD.filter((m) => m.boss).map((m) => [m.id, m.boss!]));

export { AREAS, BOSS_OF, LAYOUT, MAP_OF_AREA, PADDING };
export type { MapBoss };
