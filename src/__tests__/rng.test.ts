import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { createRng, mixSeed, seedSimRandom, simRandom } from '../Rng';
import { gameStore } from '../state/gameStore';
import { freshDefaultGlobalState, globalStore } from '../state/globalStore';
import { scanSource } from './sourceScan';

/**
 * The seeded sim stream (Rng.ts): what makes a world reproducible from its save while every new
 * world still differs — and the build guard that keeps raw `Math.random` from leaking back into
 * gameplay, where it would make the sim depend on the cosmetics.
 */

const draws = (rand: () => number, n = 8) => Array.from({ length: n }, rand);

describe('createRng', () => {
  it('replays the same sequence from the same seed', () => {
    expect(draws(createRng(42))).toEqual(draws(createRng(42)));
  });

  it('gives a different sequence for a different seed', () => {
    expect(draws(createRng(42))).not.toEqual(draws(createRng(43)));
  });

  it('stays in [0, 1) and spreads across it', () => {
    const rand = createRng(1);
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 10_000; i++) {
      const v = rand();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      buckets[Math.floor(v * 10)]++;
    }
    for (const count of buckets) expect(count).toBeGreaterThan(800);
  });
});

describe('the sim stream', () => {
  it('seedSimRandom restarts it', () => {
    seedSimRandom(5);
    const first = draws(simRandom);
    seedSimRandom(5);
    expect(draws(simRandom)).toEqual(first);
  });

  it('a resume point changes the stream, so a reload does not replay the opening rolls', () => {
    expect(mixSeed(5, 0)).not.toBe(mixSeed(5, 120.5));
    expect(mixSeed(5, 120.5)).toBe(mixSeed(5, 120.5));
  });
});

describe('the world seed', () => {
  beforeEach(() => gameStore.getState().clearSave());

  it('is minted fresh for every new world, so no two new games play alike', () => {
    const seeds = new Set(Array.from({ length: 20 }, () => freshDefaultGlobalState().worldSeed));
    expect(seeds.size).toBeGreaterThan(1);
    for (const seed of seeds) expect(Number.isInteger(seed)).toBe(true);
  });

  it('a new game replaces the seed and reseeds the stream from it', () => {
    const before = globalStore.getState().worldSeed;
    gameStore.getState().clearSave();
    const world = globalStore.getState();
    expect(world.worldSeed).not.toBe(before);
    const expected = draws(createRng(mixSeed(world.worldSeed, 0)));
    expect(draws(simRandom)).toEqual(expected);
  });

  it('loading the same world twice resumes the same rolls', () => {
    const snapshot = { ...freshDefaultGlobalState(), worldSeed: 777, worldClock: 42 };
    globalStore.getState().replaceGlobalSave(snapshot);
    const first = draws(simRandom);
    simRandom(); // play on a little
    globalStore.getState().replaceGlobalSave(snapshot);
    expect(draws(simRandom)).toEqual(first);
  });
});

describe('Math.random guard', () => {
  const found = scanSource(/\b(Math\.random)\b/g);

  it('finds the uses it is meant to police', () => {
    expect(found.get('Rng.ts')?.get('Math.random')).toBeGreaterThan(0);
  });

  it('allows Math.random only inside Rng.ts', () => {
    const outside = [...found.keys()].filter((file) => file !== 'Rng.ts');
    expect(outside, 'Use simRandom (gameplay reads it back or the save stores it) or cosmeticRandom (drawn/heard only) from Rng.ts').toEqual([]);
  });
});
