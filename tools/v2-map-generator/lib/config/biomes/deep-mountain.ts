// Deep Mountain — very steep bare rock. Meant to be inaccessible to the player.
// TODO(world): enforce inaccessibility (no stairs/routes in) when area borders are built (TODO item 5).
import type { Biome } from './index.ts';

export default {
  id: 'deep-mountain',
  climate: { temp: 0.15, moisture: 0.1, mountainous: 1 },
  dirt: 0.02,
  depth: { stairs: 'stone' },
  ground: [
    { material: 'rock', base: true },
    { material: 'gravel', patches: { scale: 24, coverage: 0.1 } },
  ],
  props: [
    { block: 4, chance: 0.15, objects: { 'rock-large-*': 3, 'rock-cluster-*': 2 } },
  ],
} satisfies Biome;
