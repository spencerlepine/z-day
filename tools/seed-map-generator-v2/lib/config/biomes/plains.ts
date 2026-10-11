// Plains — open grassland: dry patches, gravel, the odd small pond.
import type { Biome } from './index.ts';
import { SOIL } from '../props.ts';

export default {
  id: 'plains',
  climate: { temp: 0.55, moisture: 0.4, mountainous: 0.3 }, // center in climate space, 0..1 each
  dirt: 0.08, // share of the biome's land left bare dirt (never on water)
  // Ground recipe, applied in order — a later rule paints over an earlier one:
  //   base                    fills the whole biome
  //   patches { scale, coverage }  noise blobs ~`scale` tiles across covering `coverage` of the biome
  //   border { within }       tiles less than `within` tiles from the biome's edge (lakes' shores);
  //                           `within: [min, max]` + `scale` lets the distance itself wander between
  //                           min and max over stretches ~`scale` tiles long
  ground: [
    { material: 'grass', base: true },
    { material: 'dead-grass', patches: { scale: 40, coverage: 0.14 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.04 } },
    { material: 'water', patches: { scale: 40, coverage: 0.03 } },
  ],
  props: [
    { block: 8, chance: 0.12, on: ['grass', 'dead-grass'], objects: { 'oak-tree-medium-variation-*': 3, 'oak-tree-large-variation-*': 2, 'prunus-tree-medium-variation-*': 2, 'oak-tree-pair-medium-*': 1, 'oak-tree-cluster-small-*': 1, 'prunus-tree-large-variation-*': 1 } },
    { block: 4, chance: 0.1, on: SOIL, objects: { 'oak-tree-small-variation-*': 3, 'prunus-tree-small-variation-*': 2, 'oak-tree-small-dead': 1, 'oak-stump-small': 1, 'bush-dense-*': 2, 'bush-low-small': 2, 'bush-dead-*': 1 } },
    { block: 4, chance: 0.08, objects: { 'rock-medium-*': 2, 'rock-large-*': 2, 'rock-cluster-*': 1, 'log-small-*': 1, 'log-horizontal-*': 1 } },
    { block: 3, chance: 0.3, objects: { 'tall-grass-variation-*': 3, 'tall-grass-dry': 2, 'puddle-small-*': 0.3 } },
  ],
} satisfies Biome;
