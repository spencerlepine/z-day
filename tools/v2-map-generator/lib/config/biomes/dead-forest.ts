// Dead Forest — a burnt, grey wood of snags and deadfall.
import type { Biome } from './index.ts';
import { dead } from '../forest.ts';

export default {
  id: 'dead-forest',
  climate: { temp: 0.62, moisture: 0.6, mountainous: 0.3 },
  dirt: 0.15,
  ground: [
    { material: 'dead-grass', base: true },
    { material: 'forest-floor', patches: { scale: 30, coverage: 0.1 } },
  ],
  forest: { cover: 0.45, ...dead(['oak', 'hemlock', 'fir']) },
  props: [
    { block: 4, chance: 0.3, objects: { 'log-*': 3, 'bush-dead-*': 2 } },
    { block: 3, chance: 0.2, objects: { 'tall-grass-dry': 2, 'mushroom-cluster-variation-*': 1, 'reeds-dry': 1 } },
  ],
} satisfies Biome;
