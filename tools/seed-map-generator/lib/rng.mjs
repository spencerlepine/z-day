// The one seeded random stream every phase draws from, in a fixed order. Never construct a second.

import { CONFIG } from './config.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Seeded PRNG (mulberry32)
// ─────────────────────────────────────────────────────────────────────────────
export function createRng(seed) {
  let s = seed | 0;
  const next = function () {
    s |= 0; s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  next.state = () => s;
  next.restore = (state) => { s = state; };
  return next;
}

export const rngSeed = CONFIG.seed ?? Math.floor(Math.random() * 0xFFFFFFFF);
export const rng = createRng(rngSeed);

export function randInt(min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function randFloat(min, max) {
  return rng() * (max - min) + min;
}

export function pick(arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function weightedPick(items, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}
