// Forest — forest floor with grassy clearings (trees come with props).
import type { Biome } from './index.ts';
import { SOIL } from '../props.ts';

export default {
  id: 'forest',
  climate: { temp: 0.45, moisture: 0.65, mountainous: 0.7 },
  dirt: 0.12,
  depth: { stairs: 'log' },
  ground: [
    { material: 'forest-floor', base: true },
    { material: 'grass', patches: { scale: 36, coverage: 0.15 } },
  ],
  props: [
    { block: 8, chance: 0.45, on: SOIL, objects: { 'fir-tree-cluster-large-*': 3, 'hemlock-tree-cluster-large-*': 3, 'fir-tree-cluster-medium-*': 2, 'hemlock-tree-cluster-medium-*': 2, 'fir-tree-trio-large-*': 2, 'hemlock-tree-trio-large-*': 2 } },
    { block: 6, chance: 0.4, on: SOIL, objects: { 'fir-tree-large-variation-*': 3, 'hemlock-tree-large-variation-*': 3, 'fir-tree-medium-variation-*': 3, 'hemlock-tree-medium-variation-*': 3, 'fir-tree-pair-medium-*': 2, 'hemlock-tree-pair-medium-*': 2, 'fir-tree-large-dead': 0.5, 'hemlock-tree-large-dead': 0.5 } },
    { block: 4, chance: 0.3, on: SOIL, objects: { 'fir-tree-small-variation-*': 3, 'hemlock-tree-small-variation-*': 3, 'fir-tree-small-dead': 1, 'hemlock-tree-small-dead': 1, 'fir-stump-small': 1, 'hemlock-stump-small': 1, 'fir-tree-pair-small-*': 1, 'hemlock-tree-pair-small-*': 1 } },
    { block: 4, chance: 0.2, objects: { 'rock-mossy-*': 3, 'rock-medium-*': 1, 'log-*': 3, 'bush-dense-*': 2, 'bramble-*': 2, 'bush-low-small': 1 } },
    { block: 3, chance: 0.5, objects: { 'tall-grass-variation-*': 2, 'fern-clump-*': 5, 'mushroom-cluster-variation-*': 1, 'tall-grass-dry': 1, 'puddle-small-*': 0.3 } },
  ],
} satisfies Biome;
