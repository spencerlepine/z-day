// Rocky / Snow — snowfields broken by rock.
import type { Biome } from './index.ts';

export default {
  id: 'rocky-snow',
  climate: { temp: 0.05, moisture: 0.45, mountainous: 0.9 },
  dirt: 0.02,
  depth: { stairs: 'stone' },
  ground: [
    { material: 'snow', base: true },
    { material: 'rock', patches: { scale: 26, coverage: 0.15 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.05 } },
  ],
  props: [
    { block: 4, chance: 0.12, objects: { 'rock-medium-*': 3, 'rock-large-*': 3, 'rock-cluster-2-*': 1 } },
  ],
} satisfies Biome;
