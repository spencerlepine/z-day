// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { SIM_DT } from '../../constants';
import { getWorldTick } from '../../contract/Events';
import { meta } from '../../contract/meta';
import { advanceWorldTime, FixedStepClock, MAX_CATCH_UP_TICKS } from '../../FixedStep';
import { PLAYER_INITIAL_HUNGER } from '../../entities/actors/PlayerConfig';
import { gameStore } from '../../state/gameStore';
import { getWorldClock } from '../../state/globalStore';
import { tickPlayerVitals } from '../../systems/actors/PlayerVitals';

/** Animation-frame timestamps (ms) from 0 through `totalMs`, spaced by `gap()`. */
function frames(totalMs: number, gap: () => number): number[] {
  const out = [0];
  let t = 0;
  while (t < totalMs) {
    t = Math.min(totalMs, t + gap());
    out.push(t);
  }
  return out;
}

/** Deterministic 7–40 ms gaps. */
function unevenGaps(): () => number {
  let seed = 12345;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return 7 + (seed / 2 ** 31) * 33;
  };
}

const PATTERNS: Record<string, () => number[]> = {
  '30 Hz': () => frames(1000, () => 1000 / 30),
  '60 Hz': () => frames(1000, () => 1000 / 60),
  '144 Hz': () => frames(1000, () => 1000 / 144),
  'uneven 7–40 ms': () => frames(1000, unevenGaps()),
};

/** Total ticks a clock runs over a run of animation frames. */
function ticksFor(stamps: number[]): number {
  const clock = new FixedStepClock();
  return stamps.reduce((sum, t) => sum + clock.advance(t), 0);
}

describe('fixed step', () => {
  it('meta reports 60 ticks per second', () => {
    expect(meta().tick_rate).toBe(60);
    expect(SIM_DT).toBe(1 / 60);
  });

  it('one tick advances world time by exactly SIM_DT', () => {
    const clock = getWorldClock();
    const tick = getWorldTick();
    advanceWorldTime();
    expect(getWorldClock() - clock).toBeCloseTo(SIM_DT, 12);
    expect(getWorldTick()).toBe(tick + 1);
  });

  for (const [name, stamps] of Object.entries(PATTERNS)) {
    it(`runs 60 ticks over 1 s of ${name} frames`, () => {
      const ticks = ticksFor(stamps());
      expect(Math.abs(ticks - 60)).toBeLessThanOrEqual(1);
    });
  }

  it('caps catch-up at 3 ticks per frame', () => {
    const clock = new FixedStepClock();
    clock.advance(0);
    expect(MAX_CATCH_UP_TICKS).toBe(3);
    expect(clock.advance(5000)).toBe(3);
    // The stall's backlog is dropped, not paid off over the next frames.
    expect(clock.advance(5000 + 1000 / 60)).toBe(1);
  });

  it('a frame shorter than a tick runs none, and the time is kept', () => {
    const clock = new FixedStepClock();
    clock.advance(0);
    expect(clock.advance(7)).toBe(0);
    expect(clock.advance(14)).toBe(0);
    expect(clock.advance(21)).toBe(1);
  });

  describe('hunger over 600 ticks', () => {
    beforeEach(() => {
      gameStore.setState({ hunger: PLAYER_INITIAL_HUNGER, activeDebuffs: [], activeBuffs: [] });
    });

    /** Drives `tickPlayerVitals` by whatever ticks `gaps` buys until 600 have run; returns the drain. */
    function drainUnder(gap: () => number): number {
      const clock = new FixedStepClock();
      const before = gameStore.getState().hunger;
      let ticks = 0;
      let t = 0;
      clock.advance(t);
      while (ticks < 600) {
        t += gap();
        const n = Math.min(clock.advance(t), 600 - ticks);
        for (let i = 0; i < n; i++) tickPlayerVitals(SIM_DT, false, 0, null);
        ticks += n;
      }
      return before - gameStore.getState().hunger;
    }

    it('drains the same under every frame timing', () => {
      const gaps: (() => number)[] = [() => 1000 / 30, () => 1000 / 60, () => 1000 / 144, unevenGaps(), () => 400];
      const drains = gaps.map((gap) => {
        gameStore.setState({ hunger: PLAYER_INITIAL_HUNGER });
        return drainUnder(gap);
      });
      expect(drains[0]).toBeGreaterThan(0);
      for (const d of drains) expect(d).toBe(drains[0]);
    });
  });
});
