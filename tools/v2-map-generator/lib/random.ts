// Seeded randomness. The ONLY source of randomness in the generator, both derived from WORLD_SEED
// (lib/config/seed.ts):
//
//   seeded(scope)       a stream, for sequential choices (layout: place area 1, then area 2, …).
//                       Each scope is independent, so a new scope never shifts an existing one's rolls.
//   hashAt(salt, x, y)  a pure roll in [0,1) for one position — same seed/salt/x/y, same value, in any
//                       order. For anything spatial (biomes, noise, props): no stream to keep in order,
//                       and any tile can be computed on its own.
//
// Give every step its own scope / salt string (e.g. 'layout:indoor', 'biome:plains:gravel').
import crypto from 'crypto';

import { WORLD_SEED } from './config/seed.ts';

// mulberry32 over a 32-bit state: the same state always gives the same sequence.
export interface Random {
  next: () => number;
  int: (min: number, max: number) => number;
  pick: <T>(list: T[]) => T;
}

function createRandom(state: number): Random {
  let s = state >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1)); // inclusive
  const pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)];
  return { next, int, pick };
}

// The random stream for `scope`, seeded from WORLD_SEED + scope.
function seeded(scope: string): Random {
  const digest = crypto.createHash('sha256').update(`${WORLD_SEED}:${scope}`).digest();
  return createRandom(digest.readUInt32LE(0));
}

// 32-bit FNV-1a of a string.
function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// murmur3 body round + finalizer: mixes one 32-bit word into `h`.
function mix(h: number, k: number): number {
  k = Math.imul(k, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  h ^= Math.imul(k, 0x1b873593);
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}
function fmix(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const SEED32 = fnv1a(WORLD_SEED);

// A salt string → its 32-bit id, already mixed with WORLD_SEED. Resolve once for hot loops.
const saltIds = new Map<string, number>();
function saltId(salt: string): number {
  let id = saltIds.get(salt);
  if (id === undefined) saltIds.set(salt, (id = mix(SEED32, fnv1a(salt))));
  return id;
}

// The pure roll in [0,1) for integer position (x, y) under `salt` (a string, or a `saltId`).
function hashAt(salt: string | number, x: number, y: number): number {
  const id = typeof salt === 'number' ? salt : saltId(salt);
  return fmix(mix(mix(id, x | 0), y | 0)) / 4294967296;
}

export { seeded, hashAt, saltId };
