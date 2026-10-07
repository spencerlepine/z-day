import { describe, it, expect } from 'vitest';
import {
  DEFAULT_FLEE_SEARCH, DEFAULT_PATHING, randomInRange, rollWithPersonality,
} from '../entities/actors/AiConfig';
import { DEFAULT_MAX_EXPANSIONS } from '../components/Pathfinding';
import { ENEMY_AI_CONFIG } from '../entities/actors/EnemyTypes';
import { DOG_AI_CONFIG } from '../entities/actors/DogTypes';
import { RODENT_AI_CONFIG } from '../entities/actors/RodentTypes';
import { CROW_AI_CONFIG } from '../entities/actors/CrowTypes';
import { DEER_AI_CONFIG } from '../entities/actors/DeerTypes';
import { createRng } from '../Rng';

describe('randomInRange', () => {
  it('stays inside the range', () => {
    for (let i = 0; i < 200; i++) {
      const v = randomInRange([2, 5]);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(5);
    }
  });

  it('is the single value of a degenerate range', () => {
    expect(randomInRange([3, 3])).toBe(3);
  });
});

describe('rollWithPersonality', () => {
  it('stays inside the range for any seed and weight', () => {
    const rand = createRng(1);
    for (let i = 0; i < 200; i++) {
      const v = rollWithPersonality([1, 3], rand(), rand());
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(3);
    }
  });

  it('is decided entirely by the seed at weight 1', () => {
    expect(rollWithPersonality([1, 3], 0, 1)).toBe(1);
    expect(rollWithPersonality([1, 3], 1, 1)).toBe(3);
    expect(rollWithPersonality([1, 3], 0.5, 1)).toBe(2);
  });

  it('pulls toward the seed in proportion to the weight', () => {
    let lazy = 0;
    let restless = 0;
    const n = 400;
    for (let i = 0; i < n; i++) {
      lazy += rollWithPersonality([0, 1], 0, 0.5);
      restless += rollWithPersonality([0, 1], 1, 0.5);
    }
    // Random half averages 0.5 → means of 0.25 and 0.75; generous bands for 400 samples.
    expect(lazy / n).toBeLessThan(0.35);
    expect(restless / n).toBeGreaterThan(0.65);
  });
});

describe('the actor configs', () => {
  it('all hand A* the shared budget', () => {
    expect(DEFAULT_PATHING.maxExpansions).toBe(DEFAULT_MAX_EXPANSIONS);
    for (const cfg of [ENEMY_AI_CONFIG, DOG_AI_CONFIG, RODENT_AI_CONFIG]) {
      expect(cfg.pathing.maxExpansions).toBe(DEFAULT_MAX_EXPANSIONS);
      expect(cfg.flee.search).toBe(DEFAULT_FLEE_SEARCH);
    }
    // The deer bolts farther and wider than the default search, but on the same budget.
    expect(DEER_AI_CONFIG.pathing.maxExpansions).toBe(DEFAULT_MAX_EXPANSIONS);
  });

  it('declare sane wander ranges', () => {
    // The crow has no pathing block (it flies), but its perch-and-flight cycle is a WanderConfig.
    for (const { wander } of [ENEMY_AI_CONFIG, DOG_AI_CONFIG, RODENT_AI_CONFIG, CROW_AI_CONFIG, DEER_AI_CONFIG]) {
      expect(wander.legTiles[0]).toBeGreaterThan(0);
      expect(wander.legTiles[0]).toBeLessThanOrEqual(wander.legTiles[1]);
      expect(wander.pause[0]).toBeLessThanOrEqual(wander.pause[1]);
      expect(wander.speedFactor[0]).toBeGreaterThan(0);
      expect(wander.speedFactor[0]).toBeLessThanOrEqual(wander.speedFactor[1]);
      expect(wander.personalityWeight).toBeGreaterThanOrEqual(0);
      expect(wander.personalityWeight).toBeLessThanOrEqual(1);
    }
  });
});
