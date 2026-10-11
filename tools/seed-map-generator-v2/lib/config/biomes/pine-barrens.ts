// Pine Barrens — sandy, acid soil under sparse pines.
import type { Biome } from './index.ts';

export default {
  id: 'pine-barrens',
  climate: { temp: 0.55, moisture: 0.25, mountainous: 0.2 },
  dirt: 0.08,
  ground: [
    { material: 'dead-grass', base: true },
    { material: 'sand', patches: { scale: 28, coverage: 0.2 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.05 } },
  ],
  props: [
    { block: 7, chance: 0.25, objects: { 'fir-tree-medium-variation-*': 3, 'hemlock-tree-medium-variation-*': 2, 'fir-tree-small-variation-*': 2, 'fir-tree-medium-dead': 1 } },
    { block: 4, chance: 0.15, objects: { 'bush-dead-*': 2, 'bramble-*': 2, 'fir-stump-small': 1, 'rock-medium-*': 1 } },
    { block: 3, chance: 0.25, objects: { 'tall-grass-dry': 3, 'reeds-dry': 1 } },
  ],
} satisfies Biome;
