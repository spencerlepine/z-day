// Plains — open grassland: dry patches, gravel, the odd small pond.
import type { Biome } from './index.ts';

export default {
  id: 'plains',
  climate: { temp: 0.55, moisture: 0.4, mountainous: 0.3 }, // center in climate space, 0..1 each
  dirt: 0.08, // share of the biome's land left bare dirt (never on water)
  // Ground recipe, applied in order — a later rule paints over an earlier one:
  //   base                    fills the whole biome
  //   patches { scale, coverage }  noise blobs ~`scale` tiles across covering `coverage` of the biome
  //   border { within }       tiles less than `within` tiles from the biome's edge (lakes' shores);
  //                           `within: [min, max]` + `scale` lets the distance itself wander between
  //                           min and max over stretches ~`scale` tiles long
  ground: [
    { material: 'grass', base: true },
    { material: 'dead-grass', patches: { scale: 40, coverage: 0.14 } },
    { material: 'gravel', patches: { scale: 20, coverage: 0.04 } },
    { material: 'water', patches: { scale: 40, coverage: 0.03 } },
  ],
} satisfies Biome;
