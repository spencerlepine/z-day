// Ocean — open water with a sandy shore, grass at the biome's rim. Rivers run inland from it (estuaries).
// TODO(world): become the world border ring (with the lone-tree island) once area placement is
// biome-aware; for now it generates like a bigger lake wherever its climate cell lands.
import type { Biome } from './index.ts';

export default {
  id: 'ocean',
  climate: { temp: 0.05, moisture: 0.98, mountainous: 0 },
  dirt: 0.01,
  riverSource: {},
  ground: [
    { material: 'water', base: true },
    { material: 'sand', border: { within: [4, 14], scale: 50 } },
    { material: 'grass', border: { within: 6 } },
  ],
} satisfies Biome;
