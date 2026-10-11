// Mountain Pass — a grassy ground-level corridor through the high country.
// TODO(world): ring it with trees/cliffs once area borders are built (TODO item 5).
import type { Biome } from './index.ts';

export default {
  id: 'mountain-pass',
  climate: { temp: 0.22, moisture: 0.42, mountainous: 0.1 },
  dirt: 0.06,
  ground: [
    { material: 'grass', base: true },
    { material: 'gravel', patches: { scale: 24, coverage: 0.08 } },
    { material: 'dead-grass', patches: { scale: 30, coverage: 0.1 } },
  ],
  props: [
    { block: 6, chance: 0.15, objects: { 'fir-tree-medium-variation-*': 3, 'hemlock-tree-medium-variation-*': 2 } },
    { block: 4, chance: 0.1, objects: { 'rock-medium-*': 2, 'rock-large-*': 2, 'bush-dense-*': 1 } },
    { block: 3, chance: 0.2, objects: { 'tall-grass-variation-*': 3, 'tall-grass-dry': 1 } },
  ],
} satisfies Biome;
