// Dense Forest — near-impassable wall of conifers (world-border style).
import { SOIL } from '../props.ts';
import type { Biome } from './index.ts';

export default {
  id: 'dense-forest',
  climate: { temp: 0.4, moisture: 0.8, mountainous: 0.3 },
  dirt: 0.08,
  depth: { stairs: 'log' },
  ground: [
    { material: 'forest-floor', base: true },
    { material: 'grass', patches: { scale: 30, coverage: 0.05 } },
  ],
  props: [
    { block: 8, chance: 0.75, on: SOIL, objects: { 'fir-tree-cluster-large-*': 3, 'hemlock-tree-cluster-large-*': 3, 'fir-tree-trio-large-*': 2, 'hemlock-tree-trio-large-*': 2 } },
    { block: 6, chance: 0.6, on: SOIL, objects: { 'fir-tree-cluster-medium-*': 3, 'hemlock-tree-cluster-medium-*': 3, 'fir-tree-pair-medium-*': 2, 'hemlock-tree-pair-medium-*': 2 } },
    { block: 5, chance: 0.4, on: SOIL, objects: { 'fir-tree-small-variation-*': 2, 'hemlock-tree-small-variation-*': 2, 'fir-tree-medium-variation-*': 2, 'hemlock-tree-medium-variation-*': 2 } },
    { block: 3, chance: 0.4, objects: { 'fern-clump-*': 3, 'mushroom-cluster-variation-*': 1, 'tall-grass-variation-*': 1 } },
  ],
} satisfies Biome;
