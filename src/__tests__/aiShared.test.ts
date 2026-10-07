import { describe, it, expect } from 'vitest';
import {
  followPath, hasStalled, jitterHeading, repathIfDue, RepathResult, resetPathState, rollWeighted, withinHysteresis,
} from '../systems/actors/AiShared';
import type { AiActorAgent, PathAgent, RepathConfig } from '../systems/actors/AiShared';
import { PathStatus } from '../entities/Entity';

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

describe('repathIfDue', () => {
  const cfg: RepathConfig = { pathRecalcInterval: 0.5, pathUnreachableBackoff: [0.5, 2] };
  const FRAME = 1 / 60;
  const ROUTE = [{ col: 1, row: 0 }];

  /** Minimal AiActorAgent, only the path-state fields the gate touches. */
  function pathAgent(pathTimer = 0) {
    return { path: null, pathTimer, pathStatus: PathStatus.NONE, pathBackoff: 0 } as unknown as AiActorAgent;
  }

  /** Drives the gate for `seconds` of frames, returning how many searches ran. */
  function run(agent: AiActorAgent, seconds: number, search: () => typeof ROUTE | null): number {
    let searches = 0;
    const frames = Math.round(seconds / FRAME);
    for (let i = 0; i < frames; i++) {
      repathIfDue(agent, FRAME, cfg, () => { searches++; return search(); });
    }
    return searches;
  }

  it('searches an unsearched goal at once and stores the route', () => {
    const agent = pathAgent();
    expect(repathIfDue(agent, FRAME, cfg, () => ROUTE)).toBe(RepathResult.SEARCHED);
    expect(agent.path).toEqual(ROUTE);
    expect(agent.pathStatus).toBe(PathStatus.FOUND);
  });

  it('re-searches a reachable goal at the interval, not per frame', () => {
    const agent = pathAgent();
    // One immediate search, then one per 0.5s: 1 + 4 over a little more than two seconds
    // (the slack keeps the 2.0s search clear of frame-time rounding).
    expect(run(agent, 2.1, () => ROUTE)).toBe(5);
  });

  it('searches an unreachable goal once, then only after a geometric back-off', () => {
    const agent = pathAgent();
    expect(repathIfDue(agent, FRAME, cfg, () => null)).toBe(RepathResult.UNREACHABLE);
    expect(agent.pathStatus).toBe(PathStatus.UNREACHABLE);
    expect(agent.path).toBeNull();
    expect(agent.pathBackoff).toBe(0.5);

    // Nothing for the next back-off window — in particular, not every frame. Each window is
    // probed with a little slack, since the frames left over after a search carry into the next.
    expect(run(agent, 0.35, () => null)).toBe(0);
    // Second search ~0.5s in; the wait doubles.
    expect(run(agent, 0.3, () => null)).toBe(1);
    expect(agent.pathBackoff).toBe(1);
    // Third ~1s later; capped at 2s from then on.
    expect(run(agent, 0.7, () => null)).toBe(0);
    expect(run(agent, 0.3, () => null)).toBe(1);
    expect(agent.pathBackoff).toBe(2);
    expect(run(agent, 1.7, () => null)).toBe(0);
    expect(run(agent, 0.3, () => null)).toBe(1);
    expect(agent.pathBackoff).toBe(2);
  });

  it('clears the back-off on the first success', () => {
    const agent = pathAgent();
    repathIfDue(agent, FRAME, cfg, () => null);
    run(agent, 0.6, () => null);
    expect(agent.pathBackoff).toBe(1);
    run(agent, 1.2, () => ROUTE);
    expect(agent.pathStatus).toBe(PathStatus.FOUND);
    expect(agent.pathBackoff).toBe(0);
  });

  it('keeps the seeded clock phase through the first search, so a group desyncs', () => {
    const early = pathAgent(0.1);
    const late = pathAgent(0.4);
    repathIfDue(early, 0, cfg, () => ROUTE);
    repathIfDue(late, 0, cfg, () => ROUTE);
    // Both searched immediately (NONE), but the next scheduled search differs by the seed.
    expect(early.pathTimer).toBeCloseTo(0.1);
    expect(late.pathTimer).toBeCloseTo(0.4);
    expect(repathIfDue(early, 0.15, cfg, () => ROUTE)).toBe(RepathResult.SKIPPED);
    expect(repathIfDue(late, 0.15, cfg, () => ROUTE)).toBe(RepathResult.SEARCHED);
  });

  it('resetPathState marks the goal unsearched and re-seeds only when asked', () => {
    const agent = pathAgent();
    repathIfDue(agent, FRAME, cfg, () => null);
    agent.pathTimer = 0.3;
    resetPathState(agent);
    expect(agent.pathStatus).toBe(PathStatus.NONE);
    expect(agent.pathBackoff).toBe(0);
    expect(agent.pathTimer).toBe(0.3);
    resetPathState(agent, 0.5);
    expect(agent.pathTimer).toBeGreaterThanOrEqual(0);
    expect(agent.pathTimer).toBeLessThan(0.5);
  });
});

describe('withinHysteresis', () => {
  const radius = 100;
  const factor = 1.5;

  it('engages only inside the detection radius', () => {
    expect(withinHysteresis(radius, radius, factor, false)).toBe(true);
    expect(withinHysteresis(radius * 1.2, radius, factor, false)).toBe(false);
  });

  it('keeps an engaged actor engaged out to the lose radius', () => {
    expect(withinHysteresis(radius * 1.2, radius, factor, true)).toBe(true);
    expect(withinHysteresis(radius * 1.5, radius, factor, true)).toBe(true);
    expect(withinHysteresis(radius * 1.51, radius, factor, true)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------
// Step 5 — shared wander / flee / step mechanics
// ---------------------------------------------------------------------------------------
import {
  contactGap, FleeEvent, gaitFrameDuration, pickClearWanderTarget, rollWanderPause, sprintSpeed, tickFleeRoute,
  tickIntervalSound, tickWanderLeg, WanderLegEvent,
} from '../systems/actors/AiShared';
import type { WanderClearance } from '../systems/actors/AiShared';
import type { FleeConfig, PathingConfig, WanderConfig } from '../entities/actors/AiConfig';
import { DEFAULT_FLEE_SEARCH } from '../entities/actors/AiConfig';
import { StaminaPool } from '../entities/traits/Stamina';
import type { MapChunk } from '../systems/world/MapSystem';
import type { AABB } from '../components/Physics';
import { createRng } from '../Rng';

/** A full AiActorAgent stand-in: every field the wander / flee / stall helpers touch. */
function actorAt(x: number, y: number, w = 12, h = 14): AiActorAgent {
  return {
    x, y, hitboxW: w, hitboxH: h, hitboxOffsetX: 0, hitboxOffsetY: 0,
    get centerX() { return this.x + w / 2; },
    get centerY() { return this.y + h / 2; },
    path: null, pathTimer: 0, pathStatus: PathStatus.NONE, pathBackoff: 0,
    jitter: { timer: 0, angle: 0 },
    stuckTimer: 0, stuckLastX: x, stuckLastY: y,
    wanderTargetX: x, wanderTargetY: y, wanderSeed: 0.5, wanderLegSpeedFactor: 1,
    walkSoundTimer: 0, alertIconTimer: 0, alertIconCooldown: 0,
  } as unknown as AiActorAgent;
}

const WANDER: WanderConfig = {
  legTiles: [1, 3], pause: [1, 3], speedFactor: [0.4, 0.6], skipPauseChance: 0,
  personalityWeight: 0.5, arrivalTolerance: 1, blockedFraction: 0.5, targetAttempts: 8,
};

describe('tickWanderLeg', () => {
  it('reports ARRIVED within the arrival tolerance without stepping', () => {
    const agent = actorAt(100, 100);
    agent.wanderTargetX = 100.5;
    agent.wanderTargetY = 100;
    let stepped = false;
    expect(tickWanderLeg(agent, 1 / 60, 20, WANDER, () => { stepped = true; return 0; })).toBe(WanderLegEvent.ARRIVED);
    expect(stepped).toBe(false);
  });

  it('reports MOVING when the step covered its distance, and clamps the step to the target', () => {
    const agent = actorAt(100, 100);
    agent.wanderTargetX = 102;
    agent.wanderTargetY = 100;
    const dt = 0.1;
    let askedSpeed = 0;
    const event = tickWanderLeg(agent, dt, 100, WANDER, (nx, ny, speed) => {
      askedSpeed = speed;
      expect(nx).toBeCloseTo(1);
      expect(ny).toBeCloseTo(0);
      return speed * dt;
    });
    expect(event).toBe(WanderLegEvent.MOVING);
    // 100px/s × 0.1s would overshoot a 2px gap, so the speed is cut to land exactly on it.
    expect(askedSpeed * dt).toBeCloseTo(2);
  });

  it('reports BLOCKED when the step moved less than blockedFraction of what it tried', () => {
    const agent = actorAt(100, 100);
    agent.wanderTargetX = 150;
    agent.wanderTargetY = 100;
    const dt = 1 / 60;
    const tried = 20 * dt;
    expect(tickWanderLeg(agent, dt, 20, WANDER, () => tried * 0.49)).toBe(WanderLegEvent.BLOCKED);
    expect(tickWanderLeg(agent, dt, 20, WANDER, () => tried * 0.51)).toBe(WanderLegEvent.MOVING);
  });
});

describe('pickClearWanderTarget', () => {
  const chunk = { width: 40, height: 40 } as MapChunk;
  /** A world with one solid box; everything else is open and in bounds. */
  function worldWith(solid: AABB[]): WanderClearance {
    const hits = (box: AABB) => solid.some((s) =>
      box.x < s.x + s.width && box.x + box.width > s.x && box.y < s.y + s.height && box.y + box.height > s.y);
    return {
      chunk,
      isBoxClear: (box) => !hits(box),
      isSegmentClear: (x0, y0, x1, y1) => {
        // Sample the segment; good enough for a test world of axis-aligned boxes.
        for (let t = 0; t <= 1; t += 0.02) {
          if (hits({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, width: 0.01, height: 0.01 })) return false;
        }
        return true;
      },
    };
  }

  it('samples targets between legTiles[0] and legTiles[1] tiles from the centre, never inside a solid', () => {
    const wall: AABB = { x: 20 * TILE_SIZE, y: 0, width: TILE_SIZE, height: 40 * TILE_SIZE };
    const world = worldWith([wall]);
    const rand = createRng(2);
    for (let i = 0; i < 200; i++) {
      const agent = actorAt(16 * TILE_SIZE, 16 * TILE_SIZE);
      agent.wanderSeed = rand();
      if (!pickClearWanderTarget(agent, WANDER, world)) continue;
      const toX = agent.wanderTargetX + agent.hitboxW / 2;
      const toY = agent.wanderTargetY + agent.hitboxH / 2;
      const distTiles = Math.hypot(toX - agent.centerX, toY - agent.centerY) / TILE_SIZE;
      expect(distTiles).toBeGreaterThanOrEqual(WANDER.legTiles[0] - 1e-9);
      expect(distTiles).toBeLessThanOrEqual(WANDER.legTiles[1] + 1e-9);
      // Not inside the wall, and not on its far side either (the straight line crosses it).
      expect(world.isBoxClear({ x: agent.wanderTargetX, y: agent.wanderTargetY, width: 12, height: 14 })).toBe(true);
      expect(toX).toBeLessThan(wall.x);
    }
  });

  it('rolls a per-leg speed factor inside the configured range', () => {
    const agent = actorAt(200, 200);
    pickClearWanderTarget(agent, WANDER, worldWith([]));
    expect(agent.wanderLegSpeedFactor).toBeGreaterThanOrEqual(0.4);
    expect(agent.wanderLegSpeedFactor).toBeLessThanOrEqual(0.6);
  });

  it('keeps a leashed target inside the leash radius', () => {
    const leash = { x: 200, y: 200, radiusPx: 1.5 * TILE_SIZE };
    for (let i = 0; i < 100; i++) {
      const agent = actorAt(194, 193);
      if (!pickClearWanderTarget(agent, WANDER, worldWith([]), { leash })) continue;
      const toX = agent.wanderTargetX + 6;
      const toY = agent.wanderTargetY + 7;
      expect(Math.hypot(toX - leash.x, toY - leash.y)).toBeLessThanOrEqual(leash.radiusPx + 1e-9);
    }
  });

  it('never picks a target in or behind an excluded body', () => {
    // A body spanning the whole map's height, so every target east of it is behind it.
    const body: AABB = { x: 230, y: 0, width: 14, height: 40 * TILE_SIZE };
    for (let i = 0; i < 100; i++) {
      const agent = actorAt(200, 200);
      if (!pickClearWanderTarget(agent, WANDER, worldWith([]), { excludeBody: body })) continue;
      expect(agent.wanderTargetX + agent.hitboxW).toBeLessThanOrEqual(body.x);
    }
  });

  it('falls back to standing still when nothing is clear, so the leg arrives at once', () => {
    const everywhere: WanderClearance = { chunk, isBoxClear: () => false, isSegmentClear: () => true };
    const agent = actorAt(200, 200);
    expect(pickClearWanderTarget(agent, WANDER, everywhere)).toBe(false);
    expect(agent.wanderTargetX).toBe(200);
    expect(agent.wanderTargetY).toBe(200);
    expect(tickWanderLeg(agent, 1 / 60, 20, WANDER, () => 0)).toBe(WanderLegEvent.ARRIVED);
  });

  it('refuses a target off the map', () => {
    const tiny = { chunk: { width: 2, height: 2 } as MapChunk, isBoxClear: () => true, isSegmentClear: () => true };
    // Standing in a 2×2-tile map with legs of 1–3 tiles: every sample lands outside it.
    const agent = actorAt(10, 9);
    expect(pickClearWanderTarget(agent, { ...WANDER, legTiles: [2.5, 3] }, tiny)).toBe(false);
  });
});

describe('rollWanderPause', () => {
  it('stays inside the pause range and biases a lazy agent longer than a restless one', () => {
    const lazy = actorAt(0, 0);
    lazy.wanderSeed = 0;
    const restless = actorAt(0, 0);
    restless.wanderSeed = 1;
    const cfg = { ...WANDER, personalityWeight: 1 };
    // With the whole roll decided by personality the two are deterministic.
    expect(rollWanderPause(lazy, cfg)).toBe(3);
    expect(rollWanderPause(restless, cfg)).toBe(1);
    for (let i = 0; i < 50; i++) {
      const p = rollWanderPause(actorAt(0, 0), WANDER);
      expect(p).toBeGreaterThanOrEqual(1);
      expect(p).toBeLessThanOrEqual(3);
    }
  });

  it('skips the pause with skipPauseChance', () => {
    expect(rollWanderPause(actorAt(0, 0), { ...WANDER, skipPauseChance: 1 })).toBe(0);
  });
});

describe('tickFleeRoute', () => {
  const FLEE: FleeConfig = {
    totalDuration: 6, speedFactor: 1, jitterInterval: 0.25, jitterMaxAngle: 0,
    stuckTimeout: 0.3, stuckMinTravel: 1, search: DEFAULT_FLEE_SEARCH,
  };
  const PATHING: PathingConfig = {
    pathRecalcInterval: 0.5, pathUnreachableBackoff: [0.5, 2], maxExpansions: 1200,
    waypointArrivalTolerance: 2, stuckTimeout: 0.25, stuckMinTravel: 4,
  };
  const FRAME = 1 / 60;
  const ROUTE = () => [{ col: 10, row: 5 }];

  /** A step that actually moves the agent along the heading. */
  const walk = (agent: AiActorAgent) => (nx: number, ny: number, speed: number) => {
    agent.x += nx * speed * FRAME;
    agent.y += ny * speed * FRAME;
  };

  it('searches on the first tick and then follows the route', () => {
    const agent = actorAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    let searches = 0;
    const search = () => { searches++; return ROUTE(); };
    expect(tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, walk(agent))).toBe(FleeEvent.MOVING);
    expect(searches).toBe(1);
    expect(agent.x).toBeGreaterThan(5 * TILE_SIZE);
    // Holding a route: no further searches while it is being followed.
    tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, walk(agent));
    expect(searches).toBe(1);
  });

  it('re-picks on arrival', () => {
    // Standing on the route's only waypoint already, so the first tick searches and arrives.
    const agent = actorAt(10 * TILE_SIZE + 2, 5 * TILE_SIZE + 1);
    let searches = 0;
    const search = () => { searches++; return ROUTE(); };
    expect(tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, walk(agent))).toBe(FleeEvent.ARRIVED);
    expect(searches).toBe(1);
    expect(agent.path).toEqual([]);
    expect(agent.pathStatus).toBe(PathStatus.FOUND);
    // The next tick finds the route consumed and searches again at once — not on the interval.
    tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, walk(agent));
    expect(searches).toBe(2);
  });

  it('re-picks on a stall', () => {
    const agent = actorAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    let searches = 0;
    const search = () => { searches++; return ROUTE(); };
    const wedged = () => { /* a step that goes nowhere */ };
    let stalled = false;
    for (let t = 0; t < FLEE.stuckTimeout + FRAME * 2 && !stalled; t += FRAME) {
      stalled = tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, wedged) === FleeEvent.STALLED;
    }
    expect(stalled).toBe(true);
    expect(searches).toBe(1);
    // The route is dropped as unsearched, so the next tick searches at once.
    expect(agent.pathStatus).toBe(PathStatus.NONE);
    tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, wedged);
    expect(searches).toBe(2);
  });

  it('stands boxed in and retries a failed search on the back-off, not per frame', () => {
    const agent = actorAt(5 * TILE_SIZE, 5 * TILE_SIZE);
    let searches = 0;
    const search = () => { searches++; return null; };
    expect(tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, walk(agent))).toBe(FleeEvent.BOXED_IN);
    for (let i = 0; i < 20; i++) tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, walk(agent));
    expect(searches).toBe(1);
    for (let i = 0; i < 12; i++) tickFleeRoute(agent, FRAME, 60, FLEE, PATHING, search, walk(agent));
    expect(searches).toBe(2);
    expect(agent.x).toBe(5 * TILE_SIZE);
  });
});

describe('gaitFrameDuration', () => {
  const gait = { speed: 1.6, frameDuration: 1 / 12 };

  it('plays at the authored cadence at the authored speed', () => {
    expect(gaitFrameDuration(gait, 1.6 * TILE_SIZE)).toBeCloseTo(1 / 12);
  });

  it('scales the cadence with actual speed: half speed holds each frame twice as long', () => {
    expect(gaitFrameDuration(gait, 0.8 * TILE_SIZE)).toBeCloseTo(2 / 12);
    expect(gaitFrameDuration(gait, 3.2 * TILE_SIZE)).toBeCloseTo(0.5 / 12);
  });

  it('leaves the cadence to the default when not moving', () => {
    expect(gaitFrameDuration(gait, 0)).toBeUndefined();
  });
});

describe('sprintSpeed', () => {
  const sprint = { speedMultiplier: 1.5, drainPerSecond: 30 };

  it('returns the base speed and drains nothing for a type with no sprint or no pool', () => {
    expect(sprintSpeed(null, sprint, 40, 0.1)).toBe(40);
    const pool = new StaminaPool({ max: 100, regenPerSecond: 10, regenDelay: 0.5, exhaustionDuration: 1 });
    expect(sprintSpeed(pool, undefined, 40, 0.1)).toBe(40);
    expect(pool.current).toBe(100);
  });

  it('multiplies the speed and drains the pool while it can exert', () => {
    const pool = new StaminaPool({ max: 100, regenPerSecond: 10, regenDelay: 0.5, exhaustionDuration: 1 });
    expect(sprintSpeed(pool, sprint, 40, 0.1)).toBe(60);
    expect(pool.current).toBeCloseTo(97);
  });

  it('drops to the base speed once the pool is spent', () => {
    const pool = new StaminaPool({ max: 10, regenPerSecond: 10, regenDelay: 0.5, exhaustionDuration: 1 });
    sprintSpeed(pool, sprint, 40, 1);
    expect(pool.current).toBe(0);
    expect(sprintSpeed(pool, sprint, 40, 0.1)).toBe(40);
  });
});

describe('tickIntervalSound', () => {
  const agent = actorAt(30, 40);

  it('counts down without playing until the timer lapses', () => {
    const played: string[] = [];
    const sounds = { playAt: (s: string) => { played.push(s); } };
    expect(tickIntervalSound(1, 0.4, [4, 8], 'growl', agent, sounds)).toBeCloseTo(0.6);
    expect(played).toEqual([]);
  });

  it('plays at the agent and re-rolls the next interval from the range', () => {
    const played: [string, number, number][] = [];
    const sounds = { playAt: (s: string, x: number, y: number) => { played.push([s, x, y]); } };
    const next = tickIntervalSound(0.1, 0.2, [4, 8], 'growl', agent, sounds);
    expect(played).toEqual([['growl', agent.centerX, agent.centerY]]);
    expect(next).toBeGreaterThanOrEqual(4);
    expect(next).toBeLessThanOrEqual(8);
  });

  it('keeps cycling silently for a type with no sound', () => {
    const sounds = { playAt: () => { throw new Error('must not play'); } };
    const next = tickIntervalSound(0, 0.1, [4, 8], null, agent, sounds);
    expect(next).toBeGreaterThanOrEqual(4);
  });
});

describe('contactGap', () => {
  // A 12x14 zombie and a 14x10 player: the pair the chase arrival test is about.
  const player = { centerX: 100, centerY: 100, hitboxW: 14, hitboxH: 10 };
  const zombieAt = (cx: number, cy: number) => ({ centerX: cx, centerY: cy, hitboxW: 12, hitboxH: 14 });

  it('is zero when the boxes touch face-on, whichever side', () => {
    expect(contactGap(zombieAt(100 + 13, 100), player)).toBe(0);  // right: half-widths 6 + 7
    expect(contactGap(zombieAt(100 - 13, 100), player)).toBe(0);
    expect(contactGap(zombieAt(100, 100 + 12), player)).toBe(0);  // below: half-heights 7 + 5
    expect(contactGap(zombieAt(100, 100 - 12), player)).toBe(0);
  });

  it('is zero at a corner-to-corner touch, where the centre distance is far more than face-on', () => {
    const corner = zombieAt(113, 112);
    expect(contactGap(corner, player)).toBe(0);
    expect(Math.hypot(13, 12)).toBeGreaterThan(17); // what a centre tolerance would have had to allow
  });

  it('is positive daylight when apart and negative depth when overlapping', () => {
    expect(contactGap(zombieAt(118, 100), player)).toBe(5);
    expect(contactGap(zombieAt(110, 100), player)).toBe(-3);
    expect(contactGap(zombieAt(110, 109), player)).toBe(-3); // overlapping 3 on both axes
  });

  it('parks a chaser outside the other box: arrived only once the boxes touch or overlap', () => {
    const gapPx = 1;
    const playerBox = { x: 93, y: 95, width: 14, height: 10 };
    // Walk a zombie in from the right along several headings; the first "arrived" position
    // must have its box no deeper than the tolerance into the player's.
    for (const angle of [0, 0.4, Math.PI / 4, 1.2, Math.PI / 2]) {
      let arrivedAt: ReturnType<typeof zombieAt> | null = null;
      for (let r = 40; r >= 0; r -= 0.25) {
        const z = zombieAt(100 + Math.cos(angle) * r, 100 + Math.sin(angle) * r);
        if (contactGap(z, player) <= gapPx) { arrivedAt = z; break; }
      }
      expect(arrivedAt).not.toBeNull();
      const box = { x: arrivedAt!.centerX - 6, y: arrivedAt!.centerY - 7, width: 12, height: 14 };
      const overlapX = Math.min(box.x + box.width, playerBox.x + playerBox.width) - Math.max(box.x, playerBox.x);
      const overlapY = Math.min(box.y + box.height, playerBox.y + playerBox.height) - Math.max(box.y, playerBox.y);
      // Not inside the player: the shallower axis overlaps by at most the step resolution.
      expect(Math.min(overlapX, overlapY)).toBeLessThanOrEqual(0.25);
      // And it is genuinely at contact, not short of it.
      expect(contactGap(arrivedAt!, player)).toBeGreaterThanOrEqual(-0.25);
    }
  });
});
