// Ashland — grey ash plains, burnt snags.
import type { Biome } from './index.ts';
import { dead } from '../forest.ts';

export default {
  id: 'ashland',
  climate: { temp: 0.88, moisture: 0.45, mountainous: 0.3 },
  dirt: 0.08,
  ground: [
    { material: 'ash', base: true },
    { material: 'dead-grass', patches: { scale: 26, coverage: 0.06 } },
  ],
  forest: { cover: 0.15, ...dead(['oak', 'hemlock', 'fir']) },
  props: [
    { block: 4, chance: 0.15, objects: { 'bush-dead-*': 2, 'log-*': 1, 'rock-medium-*': 1 } },
    { block: 3, chance: 0.1, objects: { 'tall-grass-dry': 1 } },
  ],
} satisfies Biome;
