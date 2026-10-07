import { describe, expect, it } from 'vitest';
import { TILE_SIZE } from '../constants';
import { ItemId } from '../entities/items/ItemId';
import { ITEM_REGISTRY } from '../entities/items/ItemRegistry';
import { DEBUFF_DEFS, DebuffSet, DebuffType } from '../entities/traits/Debuffs';
import { StatMultiplier } from '../entities/traits/StatMultiplier';
import { VFX_SHEET_PATHS, VfxEffect } from '../entities/VfxEffect';
import { DistanceEmitter, launchSpeedFor, RateEmitter } from '../systems/feedback/Emitters';
import { ParticlePool } from '../systems/feedback/ParticlePool';
import { fireLayout } from '../systems/gameplay/FireLayout';
import { marchRay, RayStop } from '../systems/gameplay/RayMarch';
import { jitterSpray } from '../systems/gameplay/SprayCone';
import { frameIndexAt } from '../systems/render/SheetFrames';
import { existsSync } from 'fs';
import { join } from 'path';
import { createRng } from '../Rng';

/**
 * The Pixi-free half of the weapon VFX pass: the spray cone, the trail emitters and pool, the
 * extinguisher's slow, the molotov's flame layout and the self-clocked sheet frames.
 */

const FLAME = ITEM_REGISTRY[ItemId.FLAMETHROWER].metadata!;
const EXTINGUISHER = ITEM_REGISTRY[ItemId.FIRE_EXTINGUISHER].metadata!;
const deg = (d: number) => (d * Math.PI) / 180;

describe('spray cone jitter', () => {
  it('always stays within its half-angle, and only ever shortens the reach', () => {
    const cone = { halfAngle: deg(FLAME._sprayConeDegrees!), lengthJitter: FLAME._sprayLengthJitter! };
    const range = FLAME._maxRange! * TILE_SIZE;
    const rand = createRng(3);
    for (let i = 0; i < 2000; i++) {
      const { angle, rangePx } = jitterSpray(1, range, cone, null, rand);
      expect(Math.abs(angle - 1)).toBeLessThanOrEqual(cone.halfAngle + 1e-12);
      expect(rangePx).toBeLessThanOrEqual(range);
      expect(rangePx).toBeGreaterThanOrEqual(range * (1 - cone.lengthJitter) - 1e-9);
    }
  });

  it('reaches both edges of the cone', () => {
    const cone = { halfAngle: deg(10), lengthJitter: 0 };
    expect(jitterSpray(0, 50, cone, null, () => 0).angle).toBeCloseTo(-deg(10));
    expect(jitterSpray(0, 50, cone, null, () => 1).angle).toBeCloseTo(deg(10));
  });

  it('keeps a locked-on tick landing at its widest waver and shortest blip', () => {
    for (const meta of [FLAME, EXTINGUISHER]) {
      const radius = meta._impactRadius! * TILE_SIZE;
      const range = meta._maxRange! * TILE_SIZE;
      const cone = { halfAngle: deg(meta._sprayConeDegrees!), lengthJitter: meta._sprayLengthJitter! };
      for (let dist = 4; dist <= range - 2; dist += 2) {
        for (const r of [0, 1]) {
          const { angle, rangePx } = jitterSpray(0, range, cone, { distPx: dist, keepWithinPx: radius * 0.7 }, () => r);
          const { hitIndices } = marchRay({
            startX: 0, startY: 0, dirX: Math.cos(angle), dirY: Math.sin(angle), maxRange: rangePx, step: 4,
            impactRadius: radius, piercing: true, targets: [{ centerX: dist, centerY: 0 }],
            canHit: () => true, stopAt: () => RayStop.NONE,
          });
          expect(hitIndices, `${ItemId.FLAMETHROWER} ${dist}px rand ${r}`).toEqual([0]);
        }
      }
    }
  });
});

describe('trail emission', () => {
  it('spaces distance-emitted particles evenly whatever the frame step', () => {
    for (const step of [0.7, 3, 11, 40]) {
      const points: number[] = [];
      const emitter = new DistanceEmitter(3);
      emitter.start(0, 0, (x) => points.push(x));
      for (let x = step; x <= 120 + 1e-9; x += step) emitter.moveTo(x, 0, (px) => points.push(px));
      for (let i = 1; i < points.length; i++) expect(points[i] - points[i - 1]).toBeCloseTo(3);
      expect(points.length).toBe(Math.floor((Math.floor(120 / step) * step) / 3) + 1);
    }
  });

  it('emits a held spray at its rate, carrying the fraction', () => {
    const emitter = new RateEmitter(70);
    let total = 0;
    for (let i = 0; i < 600; i++) total += emitter.advance(1 / 60);
    expect(total).toBeGreaterThanOrEqual(699);
    expect(total).toBeLessThanOrEqual(700);
  });

  it('launches a dragged particle fast enough to drift exactly its distance', () => {
    const drag = 2.5, life = 0.5, dist = 40;
    let v = launchSpeedFor(dist, life, drag), x = 0;
    for (let t = 0; t < life; t += 1e-4) { x += v * 1e-4; v *= Math.exp(-drag * 1e-4); }
    expect(x).toBeCloseTo(dist, 0);
  });
});

describe('particle pool', () => {
  it('never exceeds its cap, recycling the oldest live particle', () => {
    let made = 0;
    const pool = new ParticlePool(5, () => ({ n: made++ }));
    const got = [];
    for (let i = 0; i < 12; i++) got.push(pool.acquire());
    expect(pool.liveCount).toBe(5);
    expect(made).toBe(5);
    expect(got.slice(0, 5).every((g) => !g.recycled)).toBe(true);
    // The sixth took the first: oldest out.
    expect(got[5].recycled).toBe(true);
    expect(got[5].item).toBe(got[0].item);
  });

  it('reuses released items before allocating', () => {
    let made = 0;
    const pool = new ParticlePool(10, () => ({ done: false, n: made++ }));
    for (let i = 0; i < 4; i++) pool.acquire().item.done = i % 2 === 0;
    pool.releaseWhere((p) => p.done);
    expect(pool.liveCount).toBe(2);
    pool.acquire(); pool.acquire();
    expect(made).toBe(4);
    pool.releaseAll();
    expect(pool.liveCount).toBe(0);
  });
});

describe('extinguisher slow', () => {
  it('is the extinguisher’s `_debuff`, a speed multiplier with no damage', () => {
    expect(EXTINGUISHER._debuff?.type).toBe(DebuffType.SLOWED);
    expect(DEBUFF_DEFS[DebuffType.SLOWED].multipliers?.[StatMultiplier.SPEED]).toBeLessThan(1);
  });

  it('resolves on read, refreshes rather than stacks, bills nothing, and expires', () => {
    const set = new DebuffSet();
    const def = DEBUFF_DEFS[DebuffType.SLOWED];
    const slow = def.multipliers![StatMultiplier.SPEED]!;
    expect(set.multiplier(StatMultiplier.SPEED)).toBe(1);

    set.apply({ type: DebuffType.SLOWED });
    expect(set.multiplier(StatMultiplier.SPEED)).toBe(slow);
    expect(set.multiplier(StatMultiplier.ATTACK)).toBe(1);

    // A held spray: re-applied every 0.2 s for 3 s — still one slow, never a freeze, never a tick.
    for (let t = 0; t < 3; t += 0.2) {
      expect(set.update(0.2)).toEqual([]);
      set.apply({ type: DebuffType.SLOWED });
      expect(set.multiplier(StatMultiplier.SPEED)).toBe(slow);
      expect(set.active.length).toBe(1);
    }

    // Spray stops: it runs out on its own clock.
    set.update(def.durationSeconds - 0.05);
    expect(set.multiplier(StatMultiplier.SPEED)).toBe(slow);
    set.update(0.1);
    expect(set.multiplier(StatMultiplier.SPEED)).toBe(1);
    expect(set.isEmpty).toBe(true);
  });
});

describe('molotov flame layout', () => {
  const SPREAD = 5, GAP = 4;

  it('scatters a small cluster: inside its spread, never stacked, smaller than the damage radius', () => {
    const radius = ITEM_REGISTRY[ItemId.MOLOTOV].metadata!._burnRadius! * TILE_SIZE;
    for (let roll = 0; roll < 200; roll++) {
      const points = fireLayout(4, SPREAD, GAP, 0.4);
      expect(points.length).toBeGreaterThanOrEqual(1);
      expect(points.length).toBeLessThanOrEqual(4);
      for (const p of points) {
        expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(SPREAD + 1);
        expect(Math.hypot(p.x, p.y)).toBeLessThan(radius);
      }
      for (let a = 0; a < points.length; a++) {
        for (let b = a + 1; b < points.length; b++) {
          expect(Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y)).toBeGreaterThanOrEqual(GAP);
        }
      }
    }
  });

  it('is different every time it is rolled', () => {
    const key = () => JSON.stringify(fireLayout(4, SPREAD, GAP, 0.4));
    const seen = new Set(Array.from({ length: 20 }, key));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('goes out edge first, the centre last', () => {
    const points = fireLayout(4, SPREAD, GAP, 0.4);
    expect(points[0]).toEqual({ x: 0, y: 0, endEarly: 0 });
    for (const p of points) {
      expect(p.endEarly).toBeGreaterThanOrEqual(0);
      expect(p.endEarly).toBeLessThanOrEqual(0.4);
    }
  });

  it('still shows one flame with no spread', () => {
    expect(fireLayout(4, 0, GAP, 0.4)).toEqual([{ x: 0, y: 0, endEarly: 0 }]);
  });
});

describe('self-clocked sheet frames', () => {
  it('plays a one-shot to its last frame, then ends', () => {
    expect(frameIndexAt(10, 12, 0, false)).toBe(0);
    expect(frameIndexAt(10, 12, 9 / 12 + 0.001, false)).toBe(9);
    expect(frameIndexAt(10, 12, 10 / 12, false)).toBeNull();
  });

  it('wraps a loop, from a random start frame', () => {
    expect(frameIndexAt(8, 10, 0, true, 5)).toBe(5);
    expect(frameIndexAt(8, 10, 0.35, true, 5)).toBe(0);
  });
});

describe('vfx sheets', () => {
  it('names a sheet that exists for every effect', () => {
    for (const effect of Object.values(VfxEffect)) {
      expect(existsSync(join(__dirname, '..', 'assets', VFX_SHEET_PATHS[effect]))).toBe(true);
    }
  });
});
