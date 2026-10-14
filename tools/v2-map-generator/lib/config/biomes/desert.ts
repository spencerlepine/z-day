// Desert — sand, with gravel flats and rock outcrops.
import type { Biome } from './index.ts';
import { DRY } from '../props.ts';

export default {
  id: 'desert',
  climate: { temp: 0.9, moisture: 0.1, mountainous: 0.6 },
  dirt: 0.03,
  ground: [
    { material: 'sand', base: true },
    { material: 'gravel', patches: { scale: 36, coverage: 0.1 } },
    { material: 'rock', patches: { scale: 20, coverage: 0.05 } },
  ],
  props: [
    { block: 6, chance: 0.1, on: DRY, objects: { 'cactus-saguaro-large': 2, 'cactus-saguaro-medium': 3, 'cactus-dead': 1, 'oak-tree-medium-dead': 1, 'prunus-tree-large-dead': 0.5 } },
    { block: 4, chance: 0.1, on: DRY, objects: { 'cactus-saguaro-small': 3, 'cactus-barrel-variation-*': 3, 'cactus-prickly-pear-variation-*': 3, 'oak-tree-small-dead': 0.5 } },
    { block: 4, chance: 0.1, on: DRY, objects: { 'rock-medium-*': 3, 'rock-large-*': 3, 'rock-cluster-*': 2, 'bush-dead-*': 2, 'yucca-variation-*': 3, 'agave': 2 } },
    { block: 3, chance: 0.15, on: DRY, objects: { 'tumbleweed': 1, 'tall-grass-dry': 2 } },
  ],
} satisfies Biome;
