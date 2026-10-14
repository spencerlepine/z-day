// Swamp — bog, swamp-water pools, dead-grass hummocks.
import type { Biome } from './index.ts';
import { WET_SOIL } from '../props.ts';

export default {
  id: 'swamp',
  climate: { temp: 0.7, moisture: 0.9, mountainous: 0.2 },
  dirt: 0.06,
  ground: [
    { material: 'bog', base: true },
    { material: 'swamp-water', patches: { scale: 22, coverage: 0.22 } },
    { material: 'dead-grass', patches: { scale: 18, coverage: 0.1 } },
  ],
  forest: {
    cover: 0.3,
    on: WET_SOIL,
    trees: {
      edge: { 'oak-tree-small-dead': 1, 'hemlock-tree-small-dead': 1, 'prunus-stump-small': 1 },
      mid: { 'swamp-tree-medium-dead*': 3, 'swamp-tree-large-dead*': 2, 'hemlock-tree-medium-dead': 1 },
      core: { 'swamp-tree-large-dead*': 4, 'swamp-tree-medium-dead*': 3, 'hemlock-tree-large-dead': 1, 'oak-tree-large-dead': 1 },
    },
    fill: { 'swamp-tree-medium-dead*': 2, 'prunus-stump-small': 1 },
  },
  props: [
    { block: 4, chance: 0.2, on: WET_SOIL, objects: { 'prunus-stump-small': 1, 'log-*': 4, 'bush-dead-*': 2, 'rock-mossy-*': 1 } },
    { block: 3, chance: 0.4, objects: { 'mushroom-cluster-swamp': 2, 'tall-grass-dry': 2, 'fern-clump-*': 1, 'puddle-small-*': 0.5 } },
    { block: 3, chance: 0.5, shore: 2, canCross: false, objects: { 'cattails-*': 3, 'reeds-*': 3 } },
    { block: 3, chance: 0.25, water: true, canCross: false, objects: { 'lily-pad-*': 3 } },
  ],
} satisfies Biome;
