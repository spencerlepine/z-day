// Autumn Wood — a broadleaf wood turned orange and red.
// TODO(art): needs recolored (autumn) oak/prunus tree sheets — until then the ground renders but no
// props are placed. See MAP-V2-MISSING-BIOMES.md.
import type { Biome } from './index.ts';
import { placeholder } from '../forest.ts';

export default {
  id: 'autumn-wood',
  climate: { temp: 0.35, moisture: 0.55, mountainous: 0.4 },
  dirt: 0.1,
  depth: { stairs: 'log' },
  ground: [
    { material: 'forest-floor', base: true },
    { material: 'dead-grass', patches: { scale: 32, coverage: 0.15 } },
    { material: 'grass', patches: { scale: 36, coverage: 0.08 } },
  ],
  forest: { cover: 0.55, ...placeholder() },
} satisfies Biome;
