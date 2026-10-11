// Stone — bare high rock, gravel screes.
import type { Biome } from './index.ts';

export default {
  id: 'stone',
  climate: { temp: 0.3, moisture: 0.15, mountainous: 0.85 },
  dirt: 0.05,
  depth: { stairs: 'stone' },
  ground: [
    { material: 'rock', base: true },
    { material: 'gravel', patches: { scale: 28, coverage: 0.2 } },
  ],
  props: [
    { block: 4, chance: 0.18, objects: { 'rock-medium-*': 3, 'rock-large-*': 3, 'rock-cluster-*': 2 } },
    { block: 3, chance: 0.08, objects: { 'tall-grass-dry': 1 } },
  ],
} satisfies Biome;
