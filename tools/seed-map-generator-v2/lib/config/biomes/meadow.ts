// Grassland / Meadow — open flat grass, thick with tufts, nearly treeless (Plains' flatter cousin).
import type { Biome } from './index.ts';
import { living } from '../forest.ts';

export default {
  id: 'meadow',
  climate: { temp: 0.5, moisture: 0.5, mountainous: 0.05 },
  dirt: 0.04,
  ground: [
    { material: 'grass', base: true },
    { material: 'dead-grass', patches: { scale: 36, coverage: 0.05 } },
    { material: 'water', patches: { scale: 40, coverage: 0.02 } },
  ],
  forest: { cover: 0.08, ...living(['prunus', 'oak']) },
  props: [
    { block: 4, chance: 0.08, objects: { 'bush-dense-*': 2, 'bush-low-small': 2, 'rock-medium-*': 1 } },
    { block: 3, chance: 0.5, objects: { 'tall-grass-variation-*': 5, 'fern-clump-*': 1, 'tall-grass-dry': 1 } },
  ],
} satisfies Biome;
