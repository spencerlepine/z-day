// Taiga — snowy conifer forest.
import { SOIL } from '../props.ts';
import type { Biome } from './index.ts';

export default {
  id: 'taiga',
  climate: { temp: 0.15, moisture: 0.65, mountainous: 0.5 },
  dirt: 0.06,
  depth: { stairs: 'log' },
  ground: [
    { material: 'forest-floor', base: true },
    { material: 'snow', patches: { scale: 34, coverage: 0.2 } },
    { material: 'grass', patches: { scale: 30, coverage: 0.05 } },
  ],
  props: [
    { block: 8, chance: 0.35, on: SOIL, objects: { 'fir-tree-cluster-large-*': 3, 'fir-tree-cluster-medium-*': 3, 'fir-tree-trio-medium-*': 2 } },
    { block: 5, chance: 0.35, on: SOIL, objects: { 'fir-tree-medium-variation-*': 4, 'fir-tree-small-variation-*': 2, 'fir-tree-medium-dead': 1, 'fir-stump-small': 1 } },
    { block: 4, chance: 0.15, objects: { 'rock-medium-*': 2, 'rock-mossy-*': 1, 'log-*': 2, 'bush-dense-*': 1 } },
    { block: 3, chance: 0.25, objects: { 'fern-clump-*': 2, 'tall-grass-dry': 1, 'mushroom-cluster-variation-*': 1 } },
  ],
} satisfies Biome;
