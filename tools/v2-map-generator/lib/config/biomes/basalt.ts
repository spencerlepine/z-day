// Basalt / Rocky — dark volcanic rock flats.
// TODO(art): no basalt ground sheet yet (recolor of `rock`) — dirt + rock stand in. No props until
// the basalt art lands. See MAP-V2-MISSING-BIOMES.md.
import type { Biome } from './index.ts';
import { placeholder } from '../forest.ts';

export default {
  id: 'basalt',
  climate: { temp: 0.95, moisture: 0.3, mountainous: 0.7 },
  dirt: 0.04,
  depth: { stairs: 'stone' },
  ground: [
    { material: 'dirt', base: true },
    { material: 'rock', patches: { scale: 24, coverage: 0.25 } },
  ],
  forest: { cover: 0.06, ...placeholder() },
} satisfies Biome;
