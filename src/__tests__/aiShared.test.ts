import { describe, it, expect } from 'vitest';
import { followPath, hasStalled, jitterHeading, rollWeighted } from '../systems/actors/AiShared';
import type { AiActorAgent, PathAgent } from '../systems/actors/AiShared';

const TILE_SIZE = 16;

/** Minimal PathAgent standing at a given centre, with the hitbox the real entities use. */
function agentAt(centerX: number, centerY: number, path: { col: number; row: number }[] | null): PathAgent {
  const w = 12;
  const h = 14;
  return { x: centerX - w / 2, y: centerY - h / 2, hitboxW: w, hitboxH: h, path,
    get centerX() { return this.x + w / 2; }, get centerY() { return this.y + h / 2; } };
}

describe('followPath', () => {
  it('steers to the centre of the next waypoint tile', () => {
    const agent = agentAt(0, 0, [{ col: 3, row: 2 }]);
    const step = followPath(agent, 2, { x: 999, y: 999 });
    expect(step.x).toBe(3 * TILE_SIZE + TILE_SIZE / 2);
    expect(step.y).toBe(2 * TILE_SIZE + TILE_SIZE / 2);
    expect(step.arrived).toBe(false);
  });

  it('falls back to the ultimate goal when no route is held', () => {
    for (const path of [null, []]) {
      const step = followPath(agentAt(0, 0, path), 2, { x: 40, y: 50 });
      expect(step).toEqual({ x: 40, y: 50, arrived: false });
    }
  });

  it('consumes a waypoint once inside the tolerance', () => {
    // Standing exactly on the centre of tile (3,2).
    const agent = agentAt(3 * TILE_SIZE + 8, 2 * TILE_SIZE + 8, [{ col: 3, row: 2 }, { col: 4, row: 2 }]);
    followPath(agent, 2, { x: 0, y: 0 });
    expect(agent.path).toEqual([{ col: 4, row: 2 }]);
  });

  it('reports arrival only when the last waypoint is consumed', () => {
    const agent = agentAt(3 * TILE_SIZE + 8, 2 * TILE_SIZE + 8, [{ col: 3, row: 2 }, { col: 4, row: 2 }]);
    expect(followPath(agent, 2, { x: 0, y: 0 }).arrived).toBe(false);

    const last = agentAt(4 * TILE_SIZE + 8, 2 * TILE_SIZE + 8, [{ col: 4, row: 2 }]);
    expect(followPath(last, 2, { x: 0, y: 0 }).arrived).toBe(true);
    expect(last.path).toEqual([]);
  });
});

describe('jitterHeading', () => {
  it('holds the deflection between re-rolls rather than re-rolling per frame', () => {
    const state = { timer: 0, angle: 0.5 };
    const a = jitterHeading(1, 0, 0.01, 1, 0.3, state);
    const b = jitterHeading(1, 0, 0.01, 1, 0.3, state);
    expect(a).toEqual(b);
    expect(state.angle).toBe(0.5);
  });

  it('re-rolls once the interval elapses, within the max angle', () => {
    const state = { timer: 0, angle: 0 };
    jitterHeading(1, 0, 1.5, 1, 0.3, state);
    expect(state.timer).toBe(0);
    expect(Math.abs(state.angle)).toBeLessThanOrEqual(0.3);
  });

  it('preserves the magnitude of a unit heading', () => {
    const state = { timer: 0, angle: 0.4 };
    const { nx, ny } = jitterHeading(1, 0, 0, 1, 0.3, state);
    expect(Math.hypot(nx, ny)).toBeCloseTo(1, 10);
  });
});

describe('hasStalled', () => {
  /** Minimal AiActorAgent, only the fields the stall detector touches. */
  function stallAgent(x: number, y: number) {
    return { x, y, stuckTimer: 0, stuckLastX: x, stuckLastY: y } as unknown as AiActorAgent;
  }

  it('does not report before the timeout window elapses', () => {
    const agent = stallAgent(0, 0);
    expect(hasStalled(agent, 0.1, 0.4, 1)).toBe(false);
  });

  it('reports a stall when the agent barely moved over the window', () => {
    const agent = stallAgent(0, 0);
    agent.x = 0.2;
    expect(hasStalled(agent, 0.5, 0.4, 1)).toBe(true);
  });

  it('does not report when the agent made real progress', () => {
    const agent = stallAgent(0, 0);
    agent.x = 30;
    expect(hasStalled(agent, 0.5, 0.4, 1)).toBe(false);
  });

  it('re-baselines after each window, so one stall does not latch', () => {
    const agent = stallAgent(0, 0);
    agent.x = 0.1;
    expect(hasStalled(agent, 0.5, 0.4, 1)).toBe(true);
    expect(agent.stuckLastX).toBe(0.1);
    expect(agent.stuckTimer).toBe(0);
    agent.x = 50;
    expect(hasStalled(agent, 0.5, 0.4, 1)).toBe(false);
  });
});

describe('rollWeighted', () => {
  it('only ever returns a declared entry', () => {
    const entries = [{ type: 'a', weight: 0.5 }, { type: 'b', weight: 0.3 }, { type: 'c', weight: 0.2 }];
    for (let i = 0; i < 200; i++) {
      expect(['a', 'b', 'c']).toContain(rollWeighted(entries));
    }
  });

  it('always returns the sole entry', () => {
    expect(rollWeighted([{ type: 'only', weight: 1 }])).toBe('only');
  });
});
