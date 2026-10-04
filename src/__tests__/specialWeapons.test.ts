import { describe, expect, it } from 'vitest';
import { TILE_SIZE } from '../constants';
import { ItemId } from '../entities/items/ItemId';
import { ITEM_REGISTRY, ThrowType, WeaponType } from '../entities/items/ItemRegistry';
import { WeaponHeat } from '../entities/items/WeaponHeat';
import { advanceFlatFlight, advanceLinger, FlatFlightResult } from '../systems/gameplay/ProjectileFlight';
import { marchRay, maxOnTargetJitter, RayStop } from '../systems/gameplay/RayMarch';

/**
 * The gameplay rules of the spray weapons, the rocket and the flare, tested through the pure
 * pieces `CombatSystem` and `ThrowableSystem` drive them with — tuned from the real item metadata,
 * so a retune that breaks a promise (the stream stops at a wall, the lockout can't be dodged by
 * holstering) fails here.
 */

const FLAMETHROWER = ITEM_REGISTRY[ItemId.FLAMETHROWER].metadata!;
const EXTINGUISHER = ITEM_REGISTRY[ItemId.FIRE_EXTINGUISHER].metadata!;

/** A flamethrower tick fired east from (0, 8) across an open strip, with a wall where asked. */
function sprayEast(enemyXs: number[], wallCol: number | null = null) {
  const targets = enemyXs.map((x) => ({ centerX: x, centerY: 8 }));
  const result = marchRay({
    startX: 0, startY: 8, dirX: 1, dirY: 0,
    maxRange: FLAMETHROWER._maxRange! * TILE_SIZE,
    step: 4,
    impactRadius: FLAMETHROWER._impactRadius! * TILE_SIZE,
    piercing: true,
    targets,
    canHit: () => true,
    stopAt: (x) => (wallCol !== null && Math.floor(x / TILE_SIZE) === wallCol ? RayStop.BLOCKED : RayStop.NONE),
  });
  return { ...result, hitXs: result.hitIndices.map((i) => targets[i].centerX).sort((a, b) => a - b) };
}

describe('spray weapons', () => {
  it('are SPRAY weapons with no ammo, and only the flamethrower overheats', () => {
    for (const meta of [FLAMETHROWER, EXTINGUISHER]) {
      expect(meta._weaponType).toBe(WeaponType.SPRAY);
      expect(meta._ammoType).toBeUndefined();
    }
    expect(FLAMETHROWER._overheat).toBeDefined();
    expect(EXTINGUISHER._overheat).toBeUndefined();
  });

  it('keeps the extinguisher a nuisance: shorter, and a small fraction of the flame per second', () => {
    const dps = (m: typeof FLAMETHROWER) => m.attackStat! / m.attackCooldown!;
    expect(EXTINGUISHER._maxRange!).toBeLessThan(FLAMETHROWER._maxRange!);
    expect(dps(EXTINGUISHER)).toBeLessThanOrEqual(dps(FLAMETHROWER) * 0.2);
  });

  it('pierces: every enemy along the stream is hit', () => {
    const { hitXs, blocked } = sprayEast([16, 28, 40]);
    expect(hitXs).toEqual([16, 28, 40]);
    expect(blocked).toBe(false);
  });

  it('stops at a wall, sparing what stands behind it', () => {
    const { hitXs, blocked } = sprayEast([12, 40], 2);
    expect(hitXs).toEqual([12]);
    expect(blocked).toBe(true);
  });

  it('respects its range', () => {
    const rangePx = FLAMETHROWER._maxRange! * TILE_SIZE;
    const radiusPx = FLAMETHROWER._impactRadius! * TILE_SIZE;
    // Just inside the reach, and past the last sample's hit radius.
    const { hitXs, dist } = sprayEast([rangePx - 2, rangePx + radiusPx + 8]);
    expect(hitXs).toEqual([rangePx - 2]);
    expect(dist).toBeLessThanOrEqual(rangePx + 4);
  });

  it('wavers the flame in a tighter cone than the extinguisher’s cloud', () => {
    expect(FLAMETHROWER._sprayConeDegrees!).toBeGreaterThan(0);
    expect(FLAMETHROWER._sprayConeDegrees!).toBeLessThan(EXTINGUISHER._sprayConeDegrees!);
  });

  it('keeps an auto-aimed tick on its target at the widest jitter, at every distance in reach', () => {
    for (const meta of [FLAMETHROWER, EXTINGUISHER]) {
      const radius = meta._impactRadius! * TILE_SIZE;
      const range = meta._maxRange! * TILE_SIZE;
      // As CombatSystem: the target's centre, jitter capped at 0.7 of the hit radius.
      for (let dist = 4; dist <= range - 2; dist += 2) {
        const half = maxOnTargetJitter(dist, radius * 0.7);
        for (const angle of [-half, half]) {
          const { hitIndices } = marchRay({
            startX: 0, startY: 0, dirX: Math.cos(angle), dirY: Math.sin(angle),
            maxRange: range, step: 4, impactRadius: radius, piercing: true,
            targets: [{ centerX: dist, centerY: 0 }], canHit: () => true, stopAt: () => RayStop.NONE,
          });
          expect(hitIndices, `${dist}px at ${angle.toFixed(2)} rad`).toEqual([0]);
        }
      }
    }
  });

  it('stops at the first enemy when not piercing (a bullet)', () => {
    const targets = [{ centerX: 16, centerY: 8 }, { centerX: 30, centerY: 8 }];
    const { hitIndices } = marchRay({
      startX: 0, startY: 8, dirX: 1, dirY: 0, maxRange: 100, step: 4, impactRadius: 4,
      piercing: false, targets, canHit: () => true, stopAt: () => RayStop.NONE,
    });
    expect(hitIndices).toEqual([0]);
  });
});

describe('overheat from item metadata', () => {
  const DT = 1 / 60;

  /** Holds the trigger: one tick per `attackCooldown`, gauge cooled first each frame, as in CombatSystem. */
  function holdTrigger(heat: WeaponHeat, seconds: number): { overheatedAt: number | null } {
    const gauge = heat.gaugeFor(ItemId.FLAMETHROWER)!;
    let cooldown = 0;
    for (let t = 0; t < seconds; t += DT) {
      heat.update(DT);
      cooldown -= DT;
      if (cooldown <= 0 && gauge.canFire) {
        cooldown = FLAMETHROWER.attackCooldown!;
        if (gauge.addShot()) return { overheatedAt: t };
      }
    }
    return { overheatedAt: null };
  }

  it('gives a gauge only to a weapon that declares `_overheat`, one per item id', () => {
    const heat = new WeaponHeat();
    expect(heat.gaugeFor(ItemId.FIRE_EXTINGUISHER)).toBeNull();
    expect(heat.gaugeFor(null)).toBeNull();
    expect(heat.gaugeFor(ItemId.FLAMETHROWER)).toBe(heat.gaugeFor(ItemId.FLAMETHROWER));
  });

  it('locks the flamethrower out after about three seconds of held fire', () => {
    const heat = new WeaponHeat();
    const { overheatedAt } = holdTrigger(heat, 10);
    expect(overheatedAt).not.toBeNull();
    expect(overheatedAt!).toBeGreaterThan(2.5);
    expect(overheatedAt!).toBeLessThan(3.5);
    expect(heat.gaugeFor(ItemId.FLAMETHROWER)!.canFire).toBe(false);
  });

  it('stays locked for at least two seconds, then rearms', () => {
    const heat = new WeaponHeat();
    holdTrigger(heat, 10);
    const gauge = heat.gaugeFor(ItemId.FLAMETHROWER)!;
    let lockedFor = 0;
    while (!gauge.canFire && lockedFor < 20) {
      heat.update(DT);
      lockedFor += DT;
    }
    expect(lockedFor).toBeGreaterThanOrEqual(2);
    expect(gauge.canFire).toBe(true);
  });

  it('keeps cooling while holstered — nothing but `update` is needed', () => {
    const heat = new WeaponHeat();
    const gauge = heat.gaugeFor(ItemId.FLAMETHROWER)!;
    for (let i = 0; i < 10; i++) gauge.addShot();
    const hot = gauge.heat;
    // Swapped out: no shots, only the per-frame cool every gauge gets.
    for (let t = 0; t < 2; t += DT) heat.update(DT);
    expect(gauge.heat).toBeLessThan(hot);
  });

  it('resets to cold (chunk transition, new game)', () => {
    const heat = new WeaponHeat();
    holdTrigger(heat, 10);
    heat.reset();
    const gauge = heat.gaugeFor(ItemId.FLAMETHROWER)!;
    expect(gauge.heat).toBe(0);
    expect(gauge.canFire).toBe(true);
  });
});

describe('rocket flight', () => {
  const ROCKET = ITEM_REGISTRY[ItemId.AMMO_ROCKET].metadata!;
  const LAUNCHER = ITEM_REGISTRY[ItemId.ROCKET_LAUNCHER].metadata!;

  const flight = (maxDist: number) => ({
    x: 0, y: 0, dirX: 1, dirY: 0, speed: LAUNCHER._throwSpeed! * TILE_SIZE, distTraveled: 0, maxDist,
  });

  /** Flies until something other than FLYING comes back, at 60 fps. */
  function fly(f: ReturnType<typeof flight>, isSolid: (x: number) => boolean, hasContact: (x: number) => boolean) {
    for (let frame = 0; frame < 600; frame++) {
      const result = advanceFlatFlight(f, 1 / 60, (x) => isSolid(x), (x) => hasContact(x));
      if (result !== FlatFlightResult.FLYING) return result;
    }
    return FlatFlightResult.FLYING;
  }

  it('is a launcher round that blasts', () => {
    expect(LAUNCHER._weaponType).toBe(WeaponType.LAUNCHER);
    expect(LAUNCHER._ammoType).toBe(ItemId.AMMO_ROCKET);
    expect(ROCKET._throwType).toBe(ThrowType.ROCKET);
    expect(ROCKET._blastRadius!).toBeGreaterThan(0);
  });

  it('detonates on contact, short of its target point', () => {
    const f = flight(200);
    const result = fly(f, () => false, (x) => x >= 80);
    expect(result).toBe(FlatFlightResult.CONTACT);
    expect(f.x).toBeGreaterThanOrEqual(80);
    expect(f.x).toBeLessThan(80 + 4);
  });

  it('detonates at its target point when nothing is in the way', () => {
    const f = flight(150);
    expect(fly(f, () => false, () => false)).toBe(FlatFlightResult.ARRIVED);
    expect(f.x).toBeCloseTo(150);
  });

  it('stops short of a wall, outside it', () => {
    const f = flight(200);
    expect(fly(f, (x) => x >= 64, () => false)).toBe(FlatFlightResult.BLOCKED);
    expect(f.x).toBeLessThan(64);
  });

  it('meets a wall before a target standing behind it', () => {
    const f = flight(200);
    expect(fly(f, (x) => x >= 64, (x) => x >= 66)).toBe(FlatFlightResult.BLOCKED);
  });
});

describe('flare', () => {
  const FLARE = ITEM_REGISTRY[ItemId.FLARE].metadata!;

  it('is the flare gun’s ammo and a hand throw, and does no damage', () => {
    expect(ITEM_REGISTRY[ItemId.FLARE_GUN].metadata!._ammoType).toBe(ItemId.FLARE);
    expect(FLARE._throwType).toBe(ThrowType.FLARE);
    expect(FLARE._weaponType).toBe(WeaponType.THROWABLE);
    expect(FLARE.attackStat).toBeUndefined();
    expect(FLARE._blastRadius).toBeUndefined();
  });

  it('burns for its duration without ever ticking, then expires', () => {
    // As ThrowableSystem.spawnFlare sets it up: the molotov's linger, with no tick rate.
    const linger = { timer: 0, burnTickTimer: 0, burnTickRate: 0, burnDuration: FLARE._burnDuration! };
    let ticks = 0;
    let expiredAt: number | null = null;
    for (let t = 0; expiredAt === null && t < 60; t += 1 / 60) {
      const { tick, expired } = advanceLinger(linger, 1 / 60);
      if (tick) ticks++;
      if (expired) expiredAt = linger.timer;
    }
    expect(ticks).toBe(0);
    expect(expiredAt).not.toBeNull();
    expect(expiredAt!).toBeGreaterThanOrEqual(FLARE._burnDuration!);
    expect(expiredAt!).toBeLessThan(FLARE._burnDuration! + 0.05);
  });

  it('shares the linger with the molotov, which does tick', () => {
    const linger = { timer: 0, burnTickTimer: 0, burnTickRate: 0.3, burnDuration: 2 };
    let ticks = 0;
    for (let i = 0; i < 120; i++) if (advanceLinger(linger, 1 / 60).tick) ticks++;
    expect(ticks).toBe(6);
  });
});
