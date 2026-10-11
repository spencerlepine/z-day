// Savanna — dry grassland with lone flat-topped trees.
import type { Biome } from './index.ts';

export default {
  id: 'savanna',
  climate: { temp: 0.8, moisture: 0.35, mountainous: 0.15 },
  dirt: 0.08,
  ground: [
    { material: 'dead-grass', base: true },
    { material: 'grass', patches: { scale: 34, coverage: 0.25 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.03 } },
  ],
  props: [
    { block: 10, chance: 0.15, objects: { 'oak-tree-medium-variation-*': 3, 'oak-tree-large-variation-*': 2, 'oak-tree-medium-dead': 1 } },
    { block: 4, chance: 0.08, objects: { 'bush-dead-*': 2, 'bush-low-small': 1, 'rock-medium-*': 1, 'oak-stump-small': 1 } },
    { block: 3, chance: 0.35, objects: { 'tall-grass-dry': 3, 'tall-grass-variation-*': 1 } },
  ],
} satisfies Biome;
