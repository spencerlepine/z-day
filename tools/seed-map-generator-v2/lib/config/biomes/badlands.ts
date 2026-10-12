// Badlands / Mesa / Canyon — steep clay mesas and dry gulches.
// TODO(art): no clay ground sheet yet — dirt stands in for clay. No props until the clay art lands
// (then: dry scrub, rock spires). See MAP-V2-MISSING-BIOMES.md.
import type { Biome } from './index.ts';
import { placeholder } from '../forest.ts';

export default {
  id: 'badlands',
  climate: { temp: 0.82, moisture: 0.05, mountainous: 0.8 },
  dirt: 0.05,
  depth: { stairs: 'stone' },
  ground: [
    { material: 'dirt', base: true },
    { material: 'rock', patches: { scale: 26, coverage: 0.15 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.1 } },
  ],
  forest: { cover: 0.08, ...placeholder() },
} satisfies Biome;
