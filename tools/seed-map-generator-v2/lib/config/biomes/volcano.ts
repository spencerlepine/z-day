// Volcano / Lava / Obsidian — scorched volcanic peak.
// TODO(art): no lava or obsidian sheets yet — dirt + rock stand in. No props until the art lands
// (then: lava pools, obsidian shards, scorched trunks). See MAP-V2-MISSING-BIOMES.md.
import type { Biome } from './index.ts';
import { placeholder } from '../forest.ts';

export default {
  id: 'volcano',
  climate: { temp: 1, moisture: 0.02, mountainous: 1 },
  dirt: 0.03,
  depth: { stairs: 'stone' },
  ground: [
    { material: 'dirt', base: true },
    { material: 'rock', patches: { scale: 22, coverage: 0.25 } },
    { material: 'gravel', patches: { scale: 18, coverage: 0.08 } },
  ],
  forest: { cover: 0.05, ...placeholder() },
} satisfies Biome;
