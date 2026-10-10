// Lake — one big body of water: a sand shore, tapering to grass at the biome's edge.
import type { Biome } from './index.ts';

export default {
  id: 'lake',
  climate: { temp: 0.3, moisture: 0.85, mountainous: 0 },
  dirt: 0.02,
  // Rivers start at each lake cell's center and snake out across other biomes. Any key here overrides
  // RIVERS in ./index.ts for this biome (e.g. `riversPerLake: [2, 3]`).
  riverSource: {},
  ground: [
    { material: 'water', base: true },
    // Shore: the sand's outer edge wanders between 6 and 28 tiles from the biome edge (over ~45-tile
    // stretches), against the grass's 10 — so the beach is wide in places, a thin strip in others, and
    // where it falls under 10 the grass runs right down to the water.
    { material: 'sand', border: { within: [6, 28], scale: 45 } },
    { material: 'grass', border: { within: 10 } },
  ],
} satisfies Biome;
