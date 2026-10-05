import { describe, it, expect } from 'vitest';
import { Direction } from '../entities/Direction';
import {
  aimCone, clampToCone, isInCone, MOUNTED_WEAPON_DEFS, MountedWeaponDef, MountedWeaponId,
} from '../entities/world/MountedWeaponRegistry';

const DEG = Math.PI / 180;
const BASE = MOUNTED_WEAPON_DEFS[MountedWeaponId.FIFTY_CAL];
const coned = (facing: MountedWeaponDef['_directionFacing'], size: number): MountedWeaponDef =>
  ({ ...BASE, _directionFacing: facing, _coneDegreeSize: size });
/** Same direction, whatever turn each angle is written in. */
const expectAngle = (actual: number, expected: number) =>
  expect(Math.cos(actual - expected)).toBeCloseTo(1, 9);

describe('mounted weapon aim cone', () => {
  it('is null (a full turn) without _coneDegreeSize, which leaves every angle alone', () => {
    expect(aimCone(BASE)).toBeNull();
    expect(clampToCone(2.5, null)).toBe(2.5);
    expect(isInCone(-3, null)).toBe(true);
  });

  it('centres on _directionFacing in screen angles: north is up the screen (y-down)', () => {
    expect(aimCone(coned(Direction.UP, 60))!.centre).toBeCloseTo(-90 * DEG);
    expect(aimCone(coned(Direction.RIGHT, 60))!.centre).toBeCloseTo(0);
    expect(aimCone(coned(Direction.DOWN, 90))!.halfWidth).toBeCloseTo(45 * DEG);
  });

  it('lets a placement facing override the def', () => {
    expect(aimCone(coned(Direction.UP, 60), Direction.LEFT)!.centre).toBeCloseTo(Math.PI);
  });

  it('clamps an angle to the nearer edge and keeps angles inside', () => {
    const cone = aimCone(coned(Direction.UP, 60))!;
    expectAngle(clampToCone(-80 * DEG, cone), -80 * DEG);
    expectAngle(clampToCone(0, cone), -60 * DEG);
    expectAngle(clampToCone(Math.PI, cone), -120 * DEG);
    expectAngle(clampToCone(89 * DEG, cone), -60 * DEG);
    expectAngle(clampToCone(91 * DEG, cone), -120 * DEG);
  });

  it('wraps across +-180 for a west-facing cone', () => {
    const cone = aimCone(coned(Direction.LEFT, 90))!;
    expectAngle(clampToCone(-170 * DEG, cone), -170 * DEG);
    expect(isInCone(170 * DEG, cone)).toBe(true);
    expect(isInCone(-130 * DEG, cone)).toBe(false);
    expectAngle(clampToCone(10 * DEG, cone), 135 * DEG);
    expectAngle(clampToCone(-10 * DEG, cone), -135 * DEG);
  });

  it('counts a row exactly on the cone edge as inside', () => {
    expect(isInCone(-60 * DEG, aimCone(coned(Direction.UP, 60))!)).toBe(true);
  });
});
