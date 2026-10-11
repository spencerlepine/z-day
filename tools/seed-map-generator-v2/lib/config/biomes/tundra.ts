// Tundra / Mountain Forest — frozen dead grass dusted with snow, scattered firs and hemlocks.
// (No tundra ground sheet exists; reuses dead-grass + snow patches.)
import type { Biome } from './index.ts';

export default {
  id: 'tundra',
  climate: { temp: 0.08, moisture: 0.3, mountainous: 0.35 },
  dirt: 0.05,
  ground: [
    { material: 'dead-grass', base: true },
    { material: 'snow', patches: { scale: 30, coverage: 0.25 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.05 } },
  ],
  props: [
    { block: 6, chance: 0.12, objects: { 'fir-tree-medium-variation-*': 3, 'hemlock-tree-medium-variation-*': 2, 'fir-tree-medium-dead': 1 } },
    { block: 4, chance: 0.12, objects: { 'fir-tree-small-variation-*': 2, 'fir-tree-small-dead': 1, 'rock-medium-*': 2, 'bush-dead-*': 1 } },
    { block: 3, chance: 0.15, objects: { 'tall-grass-dry': 2, 'reeds-dry': 1 } },
  ],
} satisfies Biome;
