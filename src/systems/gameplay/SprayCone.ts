/**
 * SprayCone — how a spray tick (flamethrower, extinguisher) wavers. Pure, so it can be tested.
 *
 * The hit test stays **one ray per tick**; the cone is that ray's direction jittered by a random
 * angle within ± `halfAngle` of the aim, re-rolled every tick, so a held spray sweeps a little
 * rather than drawing a laser line. On top, a length blip: each tick's reach is shortened by up
 * to `lengthJitter` of the full range, so the stream's tip breathes.
 *
 * **Locked on, the waver never costs the hit.** With an auto-aim target, the angle is capped so
 * the ray still passes within `keepWithinPx` of the target's centre (`maxOnTargetJitter`), and
 * the blip never shortens the ray short of it — a held stream on a zombie in reach always lands.
 */
import { maxOnTargetJitter } from './RayMarch';
import { simRandom } from '../../Rng';

export interface SprayConeConfig {
  /** Radians either side of the aim a tick may wander. */
  halfAngle: number;
  /** 0..1: the most a tick's reach is shortened, as a fraction of the full range. */
  lengthJitter: number;
}

/** An auto-aim lock: how far away the target is and how close to its centre the ray must pass. */
export interface SprayLock {
  distPx: number;
  keepWithinPx: number;
}

export function jitterSpray(
  baseAngle: number,
  rangePx: number,
  cone: SprayConeConfig,
  lock: SprayLock | null,
  rand: () => number = simRandom,
): { angle: number; rangePx: number; halfAngle: number } {
  const halfAngle = lock
    ? Math.min(cone.halfAngle, maxOnTargetJitter(lock.distPx, lock.keepWithinPx))
    : cone.halfAngle;
  const angle = baseAngle + (rand() * 2 - 1) * halfAngle;
  let reach = rangePx * (1 - rand() * cone.lengthJitter);
  if (lock) reach = Math.max(reach, Math.min(rangePx, lock.distPx + lock.keepWithinPx));
  return { angle, rangePx: reach, halfAngle };
}
