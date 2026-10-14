// Dense Forest — near-impassable wall of conifers (world-border style).
import { SOIL } from '../props.ts';
import type { Biome } from './index.ts';
import { living } from '../forest.ts';

export default {
  id: 'dense-forest',
  climate: { temp: 0.4, moisture: 0.8, mountainous: 0.3 },
  dirt: 0.08,
  depth: { stairs: 'log' },
  ground: [
    { material: 'forest-floor', base: true },
    { material: 'grass', patches: { scale: 30, coverage: 0.05 } },
  ],
  forest: { cover: 0.75, ...living(['fir', 'hemlock']) },
  props: [
    { block: 3, chance: 0.4, objects: { 'fern-clump-*': 3, 'mushroom-cluster-variation-*': 1, 'tall-grass-variation-*': 1 } },
  ],
} satisfies Biome;
