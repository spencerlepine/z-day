// Forest — forest floor with grassy clearings (trees come with props).
import type { Biome } from './index.ts';
import { living } from '../forest.ts';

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
  forest: { cover: 0.5, ...living(['fir', 'hemlock']) },
  props: [
    { block: 4, chance: 0.2, objects: { 'rock-mossy-*': 3, 'rock-medium-*': 1, 'log-*': 3, 'bush-dense-*': 2, 'bramble-*': 2, 'bush-low-small': 1 } },
    { block: 3, chance: 0.5, objects: { 'tall-grass-variation-*': 2, 'fern-clump-*': 5, 'mushroom-cluster-variation-*': 1, 'tall-grass-dry': 1, 'puddle-small-*': 0.3 } },
  ],
} satisfies Biome;
