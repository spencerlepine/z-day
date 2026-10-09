import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { SIM_DT } from '../constants';
import { DebuffType, playerDebuffs } from '../entities/traits/Debuffs';
import { BuffType } from '../entities/traits/Buffs';
import { player } from '../entities/actors/Player';
import { ENEMY_TYPES, EnemyType } from '../entities/actors/EnemyTypes';
import { resolveLoot } from '../entities/items/ItemRegistry';
import { seedSimRandom } from '../Rng';
import { freshDefaultState, gameStore } from '../state/gameStore';
import { applyPlayerBuff, hydratePlayerBuffs } from '../systems/actors/PlayerBuffs';
import { tickPlayerVitals } from '../systems/actors/PlayerVitals';
import { enemySystem, freshGame } from './contract/fixtures';

/**
 * The sim is a pure function of the save, the `simRandom` seed and the `ControllerFrame` sequence,
 * advanced one `SIM_DT` at a time. `runTick` itself is a closure inside the boot function, so this
 * drives the same per-tick calls it makes. `Math.random` is the cosmetic stream (see Rng.ts): it is
 * pinned to extremes below to prove the state never reads it.
 */

const persisted = () => {
  const live = gameStore.getState() as unknown as Record<string, unknown>;
  // The start map and position are random per new game (see freshNewGameState), not sim output.
  const keys = Object.keys(freshDefaultState()).filter((k) => k !== 'currentMap' && k !== 'playerPosition');
  return JSON.stringify(keys.map((k) => [k, live[k]]));
};

const LOOTER = Object.keys(ENEMY_TYPES).find((t) => ENEMY_TYPES[t as EnemyType].lootTable.length > 0) as EnemyType;

/** A scripted run from a fresh game: vitals ticks, a buff, a hit, and a loot roll every 20 ticks. */
function scriptedRun(seed: number, ticks = 600): string {
  freshGame();
  seedSimRandom(seed);
  hydratePlayerBuffs();
  const system = enemySystem();
  const loot: string[] = [];
  for (let t = 0; t < ticks; t++) {
    if (t === 30) applyPlayerBuff({ type: BuffType.STRENGTH, durationSeconds: 5 });
    if (t === 60) system.damagePlayer(7, player.centerX, player.centerY, { source: 'script' });
    if (t % 20 === 0) loot.push(JSON.stringify(resolveLoot(LOOTER)));
    tickPlayerVitals(SIM_DT, t % 100 > 50, t === 90 ? 1 : 0, system);
  }
  return persisted() + loot.join('|');
}

describe('the simulation is a pure function of its inputs', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('the same seed and tick script end in the identical save and rolls', () => {
    expect(scriptedRun(7)).toBe(scriptedRun(7));
  });

  it('the seed is what decides the rolls', () => {
    expect(scriptedRun(7)).not.toBe(scriptedRun(8));
  });

  it('the state never depends on the cosmetic stream', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    const low = scriptedRun(7);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    expect(scriptedRun(7)).toBe(low);
  });

  it('timers are dt-driven: zero ticks change nothing, however long the wall clock runs', () => {
    freshGame();
    applyPlayerBuff({ type: BuffType.STRENGTH, durationSeconds: 5 });
    const before = persisted();
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    expect(persisted()).toBe(before);
  });

  it('a buff lasts exactly its duration in ticks and then stops', () => {
    freshGame();
    applyPlayerBuff({ type: BuffType.STRENGTH, durationSeconds: 2 });
    const active = () => gameStore.getState().activeBuffs.length;
    for (let i = 0; i < 119; i++) tickPlayerVitals(SIM_DT, false, 0, null);
    expect(active()).toBe(1);
    for (let i = 0; i < 3; i++) tickPlayerVitals(SIM_DT, false, 0, null);
    expect(active()).toBe(0);
  });

  it('a bleed bills the same total whether ticked one dt at a time or in coarse steps', () => {
    const run = (step: number) => {
      freshGame();
      const system = enemySystem();
      const hp = gameStore.getState().health;
      playerDebuffs.apply({ type: DebuffType.BLEED, durationSeconds: 2 });
      for (let t = 0; t < 10; t += step) tickPlayerVitals(step, false, 0, system);
      return hp - gameStore.getState().health;
    };
    const fine = run(SIM_DT);
    expect(fine).toBeGreaterThan(0);
    expect(run(0.25)).toBe(fine);
  });
});
