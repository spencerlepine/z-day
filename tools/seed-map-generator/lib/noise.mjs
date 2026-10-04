// Value noise and the rotated ground noise built on it (its permutation draws from `rng`).

import { rng } from './rng.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Value noise
// ─────────────────────────────────────────────────────────────────────────────
function createNoise2D() {
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  function hash(x, y) {
    return perm[(perm[((x % 256) + 256) % 256] + ((y % 256) + 256) % 256) & 255] / 255;
  }

  function lerp(a, b, t) {
    const s = t * t * (3 - 2 * t);
    return a + (b - a) * s;
  }

  return function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const v00 = hash(ix, iy);
    const v10 = hash(ix + 1, iy);
    const v01 = hash(ix, iy + 1);
    const v11 = hash(ix + 1, iy + 1);
    return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
  };
}

export const noise = createNoise2D();

// Rotation applied before sampling noise for ground materials. Value noise is built
// on an integer lattice, so its iso-contours — and therefore every blob outline
// traced from a threshold — tend to run along the X and Y axes, which is what makes
// untreated patches look square. Sampling in a rotated frame tilts those contours
// off-grid so no long edge lines up with the tile grid. The angle is deliberately
// irrational-ish (not 30/45/60°) so the contours never re-align with the axes.
const NOISE_ROTATION = 0.4014; // ~23°
const NOISE_COS = Math.cos(NOISE_ROTATION);
const NOISE_SIN = Math.sin(NOISE_ROTATION);

/**
 * Two-octave rotated value noise in [0,1].
 *
 * The second octave, at double frequency and half weight, adds fine wobble to the
 * outline so a boundary never follows a single smooth contour for long. Combined
 * with the rotation above, this is what breaks up long straight edges — a single
 * octave of axis-aligned noise produces exactly the blocky, squared-off blobs this
 * replaces.
 */
export function groundNoise(x, y, frequency, offset) {
  const rx = (x * NOISE_COS - y * NOISE_SIN) * frequency + offset;
  const ry = (x * NOISE_SIN + y * NOISE_COS) * frequency + offset;
  return noise(rx, ry) * (2 / 3) + noise(rx * 2 + 13.7, ry * 2 + 7.3) * (1 / 3);
}
