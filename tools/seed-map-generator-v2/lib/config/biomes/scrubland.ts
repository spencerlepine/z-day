// Scrubland / Chaparral — faded grass, thorny dead scrub.
import type { Biome } from './index.ts';

export default {
  id: 'scrubland',
  climate: { temp: 0.72, moisture: 0.22, mountainous: 0.25 },
  dirt: 0.1,
  ground: [
    { material: 'dead-grass', base: true },
    { material: 'sand', patches: { scale: 26, coverage: 0.08 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.06 } },
  ],
  props: [
    { block: 4, chance: 0.25, objects: { 'bush-dead-*': 3, 'bramble-*': 3, 'bush-low-small': 1, 'oak-tree-small-dead': 1, 'rock-medium-*': 1 } },
    { block: 3, chance: 0.3, objects: { 'tall-grass-dry': 3, 'reeds-dry': 1 } },
  ],
} satisfies Biome;
