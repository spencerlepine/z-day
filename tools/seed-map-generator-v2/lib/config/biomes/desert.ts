// Desert — sand, with gravel flats and rock outcrops.
import type { Biome } from './index.ts';

export default {
  id: 'desert',
  climate: { temp: 0.9, moisture: 0.1, mountainous: 0.6 },
  dirt: 0.03,
  ground: [
    { material: 'sand', base: true },
    { material: 'gravel', patches: { scale: 36, coverage: 0.1 } },
    { material: 'rock', patches: { scale: 20, coverage: 0.05 } },
  ],
} satisfies Biome;
