// Biome props (lib/props/): trees, bushes, rocks, logs, ground cover — the static world objects each
// biome scatters over its land. Which props a biome gets, and how thick, is its `props` table
// (content/data/biomes/*.yaml); this file is the engine's tunables. Tiles unless noted.
const PROPS = {
  blendWidth: 8, // props of the neighbouring biome reach this far over a border; must be <= 0.25 * WORLD.cellSize
  ring: 1, // free tiles kept round every blocking prop (no two blocking props touch, so paths stay open)
  stairClear: 3, // kept clear round stairs, so a landing is never blocked
  // Object sheets (static/<name>.json) the biome tables draw from; their gids come from the sheets.
  sheets: [
    'fir-trees', 'hemlock-trees', 'oak-trees', 'prunus-trees', 'swamp-trees', 'shrubs', 'boulders', 'logs', 'ground-cover',
    'desert-flora', 'placeholder-trees',
  ],
};

// Ground materials (lib/config/biomes/index.ts MATERIAL_ORDER) a prop may stand on, for the biome tables.
const SOIL = ['grass', 'dead-grass', 'forest-floor', 'dirt'];
const WET_SOIL = ['bog', 'dead-grass', 'dirt'];
const DRY = ['sand', 'gravel', 'rock', 'dirt'];

export { PROPS, SOIL, WET_SOIL, DRY };
