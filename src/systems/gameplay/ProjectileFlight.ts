/**
 * ProjectileFlight — the timing rules of `ThrowableSystem` that need no Pixi: a rocket's flat,
 * contact-fused flight and the lingering state shared by the molotov's fire zone and the burning
 * flare. Kept pure so the rules can be tested; the sprites, sounds and damage stay in the system.
 */

/** Pixels a flat projectile advances per contact check — under an enemy's half-width, so it can't tunnel. */
export const FLAT_FLIGHT_SUBSTEP = 4;

/** Where a flat flight stands after a frame. */
export enum FlatFlightResult {
  FLYING = 'flying',
  /** Touched a target (`hasContact`); the projectile sits at the contact point. */
  CONTACT = 'contact',
  /** The next step would enter something solid; the projectile sits at its last clear point. */
  BLOCKED = 'blocked',
  /** Reached `maxDist`; the projectile sits exactly on its target point. */
  ARRIVED = 'arrived',
}

/** One sine of a flat flight's sideways weave: `amp` px off the line, `freq` radians per px travelled. */
export interface WobbleWave {
  amp: number;
  freq: number;
  phase: number;
}

/** Two summed sines of sideways offset from the straight line, plus the line's own position. */
export interface FlatWobble {
  /** Where the straight line stands — `x`/`y` are this plus the sideways offset. */
  baseX: number;
  baseY: number;
  waves: [WobbleWave, WobbleWave];
}

/** Sideways offset at `dist` px travelled; 0 at launch, so the round leaves the muzzle on the line. */
export function wobbleOffset(w: FlatWobble, dist: number): number {
  let offset = 0;
  for (const { amp, freq, phase } of w.waves) offset += amp * (Math.sin(dist * freq + phase) - Math.sin(phase));
  return offset;
}

export interface FlatFlight {
  x: number;
  y: number;
  /** Unit heading. */
  dirX: number;
  dirY: number;
  /** Pixels per second — constant, no ease-out. */
  speed: number;
  distTraveled: number;
  maxDist: number;
  /** Optional sideways weave; absent flies dead straight. */
  wobble?: FlatWobble;
}

/**
 * Advances a flat projectile by one frame in `FLAT_FLIGHT_SUBSTEP`-px steps, stopping at the first
 * step that is solid or touches a target, or at `maxDist`. Mutates `f`'s position and distance.
 * Solid is checked before contact, so a target behind a wall is never reached through it.
 */
export function advanceFlatFlight(
  f: FlatFlight,
  dt: number,
  isSolid: (x: number, y: number) => boolean,
  hasContact: (x: number, y: number) => boolean,
): FlatFlightResult {
  let remaining = f.speed * dt;
  while (remaining > 0) {
    if (f.distTraveled >= f.maxDist) return FlatFlightResult.ARRIVED;
    const step = Math.min(FLAT_FLIGHT_SUBSTEP, remaining, f.maxDist - f.distTraveled);
    remaining -= step;
    let nx: number;
    let ny: number;
    if (f.wobble) {
      f.wobble.baseX += f.dirX * step;
      f.wobble.baseY += f.dirY * step;
      const side = wobbleOffset(f.wobble, f.distTraveled + step);
      nx = f.wobble.baseX - f.dirY * side;
      ny = f.wobble.baseY + f.dirX * side;
    } else {
      nx = f.x + f.dirX * step;
      ny = f.y + f.dirY * step;
    }
    if (isSolid(nx, ny)) return FlatFlightResult.BLOCKED;
    f.x = nx;
    f.y = ny;
    f.distTraveled += step;
    if (hasContact(nx, ny)) return FlatFlightResult.CONTACT;
    if (f.distTraveled >= f.maxDist) return FlatFlightResult.ARRIVED;
  }
  return FlatFlightResult.FLYING;
}

/** A landed throwable that stays on the ground for a while: a molotov's fire, a burning flare. */
export interface Linger {
  /** Seconds since it landed. */
  timer: number;
  /** Seconds toward the next tick. */
  burnTickTimer: number;
  /** Seconds between ticks; 0 means it never ticks (the flare does no damage). */
  burnTickRate: number;
  /** Seconds it lingers before it is gone. */
  burnDuration: number;
}

/**
 * Advances a linger by `dt`. `tick` is whether a damage tick falls due this frame (at most one per
 * frame); `expired` whether its duration has run out. Dt-driven, so a pause freezes both.
 */
export function advanceLinger(z: Linger, dt: number): { tick: boolean; expired: boolean } {
  z.timer += dt;
  let tick = false;
  if (z.burnTickRate > 0) {
    z.burnTickTimer += dt;
    if (z.burnTickTimer >= z.burnTickRate) {
      z.burnTickTimer -= z.burnTickRate;
      tick = true;
    }
  }
  return { tick, expired: z.timer >= z.burnDuration };
}
