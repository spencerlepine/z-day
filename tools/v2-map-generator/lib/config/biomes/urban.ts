// Urban — generic city ground: big dirt / gravel / packed-dirt / grass patches for roads and
// buildings to work around (areas bring the actual city).
import type { Biome } from './index.ts';
import { living } from '../forest.ts';

export default {
  id: 'urban',
  climate: { temp: 0.6, moisture: 0.48, mountainous: 0.05 },
  dirt: 0.1,
  ground: [
    { material: 'dirt', base: true },
    { material: 'gravel', patches: { scale: 30, coverage: 0.2 } },
    { material: 'packed-dirt', patches: { scale: 26, coverage: 0.15 } },
    { material: 'grass', patches: { scale: 30, coverage: 0.15 } },
  ],
  forest: { cover: 0.06, ...living(['prunus']) },
  props: [
    { block: 4, chance: 0.08, objects: { 'bush-dead-*': 2, 'bramble-*': 1, 'rock-medium-*': 1 } },
    { block: 3, chance: 0.15, objects: { 'tall-grass-dry': 2, 'tall-grass-variation-*': 1 } },
  ],
} satisfies Biome;
