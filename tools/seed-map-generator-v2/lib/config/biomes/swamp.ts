// Swamp — bog, swamp-water pools, dead-grass hummocks.
import type { Biome } from './index.ts';

export default {
  id: 'swamp',
  climate: { temp: 0.7, moisture: 0.9, mountainous: 0.2 },
  dirt: 0.06,
  ground: [
    { material: 'bog', base: true },
    { material: 'swamp-water', patches: { scale: 22, coverage: 0.22 } },
    { material: 'dead-grass', patches: { scale: 18, coverage: 0.1 } },
  ],
} satisfies Biome;
