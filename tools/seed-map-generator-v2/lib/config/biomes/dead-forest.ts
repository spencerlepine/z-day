// Dead Forest — a burnt, grey wood of snags and deadfall.
import type { Biome } from './index.ts';

export default {
  id: 'dead-forest',
  climate: { temp: 0.62, moisture: 0.6, mountainous: 0.3 },
  dirt: 0.15,
  ground: [
    { material: 'dead-grass', base: true },
    { material: 'forest-floor', patches: { scale: 30, coverage: 0.1 } },
  ],
  props: [
    { block: 6, chance: 0.4, objects: { 'oak-tree-large-dead': 2, 'hemlock-tree-large-dead': 2, 'fir-tree-large-dead': 2, 'oak-tree-medium-dead': 2, 'hemlock-tree-medium-dead': 2, 'prunus-tree-medium-dead': 1 } },
    { block: 4, chance: 0.3, objects: { 'oak-tree-small-dead': 2, 'fir-tree-small-dead': 2, 'oak-stump-small': 2, 'hemlock-stump-small': 2, 'log-*': 3, 'bush-dead-*': 2 } },
    { block: 3, chance: 0.2, objects: { 'tall-grass-dry': 2, 'mushroom-cluster-variation-*': 1, 'reeds-dry': 1 } },
  ],
} satisfies Biome;
