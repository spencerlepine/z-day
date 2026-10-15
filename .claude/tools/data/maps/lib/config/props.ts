// Biome props (lib/props/): trees, bushes, rocks, logs, ground cover — the static world objects each
// biome scatters over its land. Which props a biome gets, and how thick, is its `props` table
// (content/data/biomes/*.yaml), and the object sheets they come from are its `sheets`; this file is the
// engine's tunables. Tiles unless noted.
const PROPS = {
  blendWidth: 8, // props of the neighbouring biome reach this far over a border; must be <= 0.25 * WORLD.cellSize
  ring: 1, // free tiles kept round every blocking prop (no two blocking props touch, so paths stay open)
  stairClear: 3, // kept clear round stairs, so a landing is never blocked
  // The stand-in for an object whose art is not drawn yet (its sheet is listed by a biome but does not exist,
  // or nothing in the biome's sheets matches its name): a 1x1 blocking tree the game draws as the shared
  // placeholder sprite. Always in the catalog, so no biome needs to list its sheet.
  placeholder: { sheet: 'placeholder-trees', object: 'placeholder-tree' },
};

// Ground materials (lib/config/biomes/index.ts MATERIAL_ORDER) a prop may stand on, for the biome tables.
const SOIL = ['grass', 'dead-grass', 'forest-floor', 'dirt'];
const WET_SOIL = ['bog', 'dead-grass', 'dirt'];
const DRY = ['sand', 'gravel', 'rock', 'dirt'];

export { PROPS, SOIL, WET_SOIL, DRY };
