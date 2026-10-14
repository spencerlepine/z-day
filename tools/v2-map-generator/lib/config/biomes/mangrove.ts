// Mangrove — tidal swamp forest: bog threaded with swamp-water channels, a sandy fringe at the edge.
import { WET_SOIL } from '../props.ts';
import type { Biome } from './index.ts';

export default {
  id: 'mangrove',
  climate: { temp: 0.8, moisture: 0.95, mountainous: 0 },
  dirt: 0.03,
  ground: [
    { material: 'bog', base: true },
    { material: 'swamp-water', patches: { scale: 24, coverage: 0.3 } },
    { material: 'sand', border: { within: [2, 6], scale: 30 } },
  ],
  forest: {
    cover: 0.45,
    on: WET_SOIL,
    trees: {
      edge: { 'oak-tree-small-dead': 1, 'hemlock-tree-small-dead': 1, 'prunus-stump-small': 1 },
      mid: { 'swamp-tree-medium-dead*': 3, 'swamp-tree-large-dead*': 2, 'hemlock-tree-medium-dead': 1 },
      core: { 'swamp-tree-large-dead*': 4, 'swamp-tree-medium-dead*': 3, 'hemlock-tree-large-dead': 1, 'oak-tree-large-dead': 1 },
    },
    fill: { 'swamp-tree-medium-dead*': 2, 'prunus-stump-small': 1 },
  },
  props: [
    { block: 4, chance: 0.25, on: WET_SOIL, objects: { 'log-*': 3, 'bush-dense-*': 1, 'rock-mossy-*': 1, 'prunus-stump-small': 1 } },
    { block: 3, chance: 0.6, shore: 2, canCross: false, objects: { 'reeds-variation-*': 4, 'cattails-variation-*': 3, 'fern-clump-*': 1 } },
    { block: 3, chance: 0.3, water: true, canCross: false, objects: { 'lily-pad-*': 3 } },
  ],
} satisfies Biome;
