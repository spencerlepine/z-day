// The forest field: one world noise, thresholded by the biome's `cover`, so forests join across biome
// borders (cover blends over FOREST.blend like the props' tables do). 0 = no forest, 1 = solid core.
import { noise, smoothstep } from '../biome/noise.ts';
import { sampleBiome } from '../biome/voronoi.ts';
import { FOREST } from '../config/forest.ts';

const field = () => noise('forest');
let n: ReturnType<typeof field> | null = null;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

// Forest density at world tile (x, y).
function forestDensity(x: number, y: number): number {
  const s = sampleBiome(x, y);
  const own = s.biome.forest?.cover ?? 0;
  let cover = own;
  if (s.neighbor) {
    const t = 0.5 * (1 - smoothstep(clamp(s.borderDist / FOREST.blend)));
    cover = own + ((s.neighbor.forest?.cover ?? 0) - own) * t;
  }
  if (cover <= 0) return 0;
  n ??= field();
  return clamp((n.field(x, y, FOREST.scale) - (1 - cover)) / (cover * 0.5));
}

export { forestDensity };
