// Forest — forest floor with grassy clearings (trees come with props).
import type { Biome } from './index.ts';

export default {
  id: 'forest',
  climate: { temp: 0.45, moisture: 0.65, mountainous: 0.7 },
  dirt: 0.12,
  depth: { stairs: 'log' },
  ground: [
    { material: 'forest-floor', base: true },
    { material: 'grass', patches: { scale: 36, coverage: 0.15 } },
  ],
} satisfies Biome;
