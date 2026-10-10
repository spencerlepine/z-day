// Value noise + fractal sums, pure functions of (WORLD_SEED, salt, x, y) via `hashAt`.
import { hashAt, saltId } from '../random.ts';

const smoothstep = (t: number): number => t * t * (3 - 2 * t);

// Smooth noise in [0,1) under salt id `id`: the 4 surrounding lattice corners, smoothstep-blended.
function valueNoise(id: number, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothstep(x - x0);
  const ty = smoothstep(y - y0);
  const top = hashAt(id, x0, y0) * (1 - tx) + hashAt(id, x0 + 1, y0) * tx;
  const bottom = hashAt(id, x0, y0 + 1) * (1 - tx) + hashAt(id, x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

// One named noise field, built once per (salt, octaves) and reused:
//   fbm(x, y)               fractal value noise in [0,1), each octave 2× finer, ½ as strong, own salt
//   field(x, y, scale)      fbm at world tile (x, y) for features ~`scale` tiles across, as a
//                           PERCENTILE in [0,1] — fbm bunches around 0.5, so the field is sampled once on
//                           a fixed lattice and ranked: "coverage 10%" really covers ~10%.
export interface Noise {
  fbm: (x: number, y: number) => number;
  field: (x: number, y: number, scale: number) => number;
}
const fields = new Map<string, Noise>();
function noise(salt: string, octaves = 4): Noise {
  const key = `${salt}/${octaves}`;
  if (fields.has(key)) return fields.get(key)!;
  const ids = Array.from({ length: octaves }, (_, o) => saltId(`${salt}#${o}`));
  const fbm = (x: number, y: number): number => {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (const id of ids) {
      sum += valueNoise(id, x * f, y * f) * amp;
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  };
  let ranks: number[] | null = null;
  const percentile = (v: number): number => {
    if (!ranks) {
      ranks = [];
      for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) ranks.push(fbm(i * 0.731, j * 0.731));
      ranks.sort((a, b) => a - b);
    }
    let lo = 0;
    let hi = ranks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ranks[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo / ranks.length;
  };
  const n: Noise = { fbm, field: (x: number, y: number, scale: number) => percentile(fbm(x / scale, y / scale)) };
  fields.set(key, n);
  return n;
}

export { smoothstep, valueNoise, noise };
