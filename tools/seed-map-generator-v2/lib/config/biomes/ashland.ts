// Ashland — grey ash plains, burnt snags.
import type { Biome } from './index.ts';

export default {
  id: 'ashland',
  climate: { temp: 0.88, moisture: 0.45, mountainous: 0.3 },
  dirt: 0.08,
  ground: [
    { material: 'ash', base: true },
    { material: 'dead-grass', patches: { scale: 26, coverage: 0.06 } },
  ],
  props: [
    { block: 6, chance: 0.12, objects: { 'oak-tree-large-dead': 2, 'hemlock-tree-large-dead': 2, 'fir-tree-medium-dead': 2, 'oak-tree-medium-dead': 2 } },
    { block: 4, chance: 0.15, objects: { 'bush-dead-*': 2, 'oak-tree-small-dead': 1, 'fir-tree-small-dead': 1, 'log-*': 1, 'rock-medium-*': 1, 'oak-stump-small': 1 } },
    { block: 3, chance: 0.1, objects: { 'tall-grass-dry': 1 } },
  ],
} satisfies Biome;
