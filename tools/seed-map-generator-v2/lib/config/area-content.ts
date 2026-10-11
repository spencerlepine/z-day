// What each area needs from the terrain (MAP-V2-AREAS-DESIGN.md). An area claims `chunks` clear
// markers — same-level open squares (lib/areas/openings.ts) — as its building foundations.
//   chunks     squares it needs, biggest first: { size, count } (tiles per side)
//   fits       biomes whose terrain matches its buildings (MAP-V2-MISSING-AREAS.md "Fits" column);
//              empty/omitted = any biome
//   nearWater  prefers foundations beside water (docks, harbors, pump houses)
//   buildings  TODO(user): the building list to stamp into the foundations (lib/area.ts) — names from
//              src/assets/sprites/tiles/objects/static/buildings-*.json. Empty until each area is built out.
export interface AreaChunk {
  size: number;
  count: number;
}

export interface AreaContent {
  chunks: AreaChunk[];
  fits?: string[];
  nearWater?: boolean;
  buildings: string[];
}

// How much of the world square the areas should fill — lower = roomier world, more biome between areas.
const FILL = 0.28;

const CONTENT: Record<string, AreaContent> = {
  // Wilderness / start
  '001_overworld': { chunks: [{ size: 16, count: 2 }], fits: ['forest'], buildings: [] },
  '002_overworld': { chunks: [{ size: 24, count: 1 }], fits: ['forest', 'plains', 'meadow'], buildings: [] },
  '011_overworld': { chunks: [{ size: 16, count: 1 }], fits: ['forest', 'stone', 'deep-mountain'], buildings: [] },
  '012_overworld': { chunks: [{ size: 24, count: 1 }], fits: ['dense-forest', 'forest'], buildings: [] },
  '013_overworld': { chunks: [{ size: 16, count: 1 }], fits: ['forest', 'taiga'], buildings: [] },
  // Farm / rural
  '003_overworld': { chunks: [{ size: 32, count: 1 }, { size: 16, count: 2 }], fits: ['plains', 'meadow'], buildings: [] },
  '014_overworld': { chunks: [{ size: 32, count: 1 }, { size: 16, count: 1 }], fits: ['plains', 'meadow', 'dead-forest'], buildings: [] },
  '015_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['plains', 'meadow'], buildings: [] },
  '016_overworld': { chunks: [{ size: 24, count: 2 }], fits: ['forest', 'swamp', 'plains'], buildings: [] },
  '017_overworld': { chunks: [{ size: 48, count: 1 }], fits: ['plains', 'scrubland'], buildings: [] },
  '018_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['forest', 'urban', 'dead-forest'], buildings: [] },
  // Spooky
  '019_overworld': { chunks: [{ size: 32, count: 1 }, { size: 16, count: 1 }], fits: ['dead-forest', 'autumn-wood'], buildings: [] },
  // Rail / industrial
  '007_overworld': { chunks: [{ size: 48, count: 1 }], fits: ['plains', 'forest', 'urban'], buildings: [] },
  '010_overworld': { chunks: [{ size: 16, count: 1 }], fits: ['forest', 'stone', 'mountain-pass'], buildings: [] },
  '020_overworld': { chunks: [{ size: 48, count: 1 }, { size: 24, count: 1 }], fits: ['plains', 'lake', 'urban'], nearWater: true, buildings: [] },
  '021_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['urban', 'plains', 'meadow'], buildings: [] },
  '022_overworld': { chunks: [{ size: 48, count: 1 }, { size: 24, count: 1 }], fits: ['urban', 'ashland'], buildings: [] },
  '023_overworld': { chunks: [{ size: 48, count: 1 }], fits: ['urban', 'plains', 'meadow'], buildings: [] },
  '009_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['urban', 'scrubland'], buildings: [] },
  '024_overworld': { chunks: [{ size: 32, count: 2 }], fits: ['desert', 'scrubland', 'badlands'], buildings: [] },
  // Dry / mining / western
  '025_overworld': { chunks: [{ size: 32, count: 2 }], fits: ['badlands', 'stone', 'deep-mountain'], buildings: [] },
  '008_overworld': { chunks: [{ size: 48, count: 1 }], fits: ['badlands', 'desert', 'scrubland'], buildings: [] },
  '026_overworld': { chunks: [{ size: 24, count: 1 }], fits: ['rocky-snow', 'tundra'], buildings: [] },
  '027_overworld': { chunks: [{ size: 16, count: 2 }], fits: ['stone', 'deep-mountain', 'rocky-snow'], buildings: [] },
  // Military
  '006_overworld': { chunks: [{ size: 32, count: 1 }, { size: 16, count: 1 }], fits: ['mountain-pass', 'stone', 'tundra'], buildings: [] },
  '028_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['mountain-pass', 'plains'], buildings: [] },
  '029_overworld': { chunks: [{ size: 24, count: 1 }], fits: ['mountain-pass', 'plains'], buildings: [] },
  '030_overworld': { chunks: [{ size: 64, count: 1 }, { size: 24, count: 1 }], fits: ['plains', 'meadow', 'savanna'], buildings: [] },
  '031_overworld': { chunks: [{ size: 16, count: 2 }], fits: ['stone', 'mountain-pass', 'rocky-snow'], buildings: [] },
  // Town / city
  '032_overworld': { chunks: [{ size: 24, count: 2 }], fits: ['plains', 'urban', 'savanna'], buildings: [] },
  '033_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['plains', 'urban'], buildings: [] },
  '005_overworld': { chunks: [{ size: 48, count: 1 }, { size: 24, count: 2 }], fits: ['urban', 'plains', 'meadow'], buildings: [] },
  '034_overworld': { chunks: [{ size: 64, count: 1 }, { size: 32, count: 1 }], fits: ['urban', 'plains', 'meadow'], buildings: [] },
  '035_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['urban', 'plains', 'meadow'], buildings: [] },
  '036_overworld': { chunks: [{ size: 48, count: 1 }], fits: ['urban', 'ashland'], buildings: [] },
  '004_overworld': { chunks: [{ size: 64, count: 1 }, { size: 24, count: 1 }], fits: ['urban', 'plains', 'meadow'], buildings: [] },
  '037_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['desert', 'plains', 'scrubland'], buildings: [] },
  '038_overworld': { chunks: [{ size: 24, count: 1 }], fits: ['plains', 'desert', 'scrubland'], buildings: [] },
  '039_overworld': { chunks: [{ size: 64, count: 1 }, { size: 24, count: 1 }], fits: ['plains', 'meadow', 'savanna'], buildings: [] },
  // Water / port
  '040_overworld': { chunks: [{ size: 48, count: 1 }], fits: ['ocean', 'lake'], nearWater: true, buildings: [] },
  '041_overworld': { chunks: [{ size: 32, count: 1 }], fits: ['ocean', 'lake', 'urban'], nearWater: true, buildings: [] },
  '042_overworld': { chunks: [{ size: 12, count: 1 }], fits: ['ocean', 'lake'], nearWater: true, buildings: [] },
  '043_overworld': { chunks: [{ size: 24, count: 1 }], fits: ['lake', 'ocean'], nearWater: true, buildings: [] },
  '044_overworld': { chunks: [{ size: 16, count: 1 }], fits: ['lake'], nearWater: true, buildings: [] },
  '045_overworld': { chunks: [{ size: 12, count: 1 }], fits: ['lake'], nearWater: true, buildings: [] },
};

export { CONTENT, FILL };
