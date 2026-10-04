/**
 * RayMarch — the hitscan march behind every bullet and spray (`CombatSystem.castRay`), as a pure
 * function so the rules can be tested without Pixi or a loaded chunk.
 *
 * The caller supplies the world as one probe (`stopAt`) and the targets as a list; this walks the
 * ray in `step`-pixel samples and reports where it stopped and what it hit. What a stop *means* — a
 * tracer, impact dust, a ricochet sound, a tank cooking off — stays with the caller.
 */

/** What `stopAt` found at a sample point. */
export enum RayStop {
  /** Nothing — keep marching. */
  NONE = 'none',
  /** The ray ends here without striking a surface (map edge, a shootable that claimed it). */
  END = 'end',
  /** The ray struck something solid — a wall or a collider. */
  BLOCKED = 'blocked',
}

export interface RayTarget {
  centerX: number;
  centerY: number;
}

export interface RayMarchParams<T extends RayTarget> {
  startX: number;
  startY: number;
  /** Unit direction. */
  dirX: number;
  dirY: number;
  /** Pixels the ray may travel. */
  maxRange: number;
  /** Pixels advanced per sample. */
  step: number;
  /** A target whose centre comes within this many pixels of a sample is hit. */
  impactRadius: number;
  /** Keep going through hit targets (shotgun, spray) rather than stopping at the first. */
  piercing: boolean;
  targets: readonly T[];
  /** Whether a target can be hit at all (e.g. not still spawning). */
  canHit: (target: T) => boolean;
  /** The world at a sample point. Checked before targets, so a wall shields what stands behind it. */
  stopAt: (x: number, y: number) => RayStop;
}

export interface RayMarchResult {
  /** Pixels from the start to where the ray ended. */
  dist: number;
  /** Whether it ended on something solid (`RayStop.BLOCKED`). */
  blocked: boolean;
  /** Indices into `targets` that were hit, highest first — safe to damage-and-remove in order. */
  hitIndices: number[];
}

/**
 * The widest angle (radians, either side) a ray may be turned off the line to a target `distPx`
 * away and still pass within `offsetPx` of its centre. Point-blank, anything goes (π/2).
 */
export function maxOnTargetJitter(distPx: number, offsetPx: number): number {
  if (distPx <= offsetPx) return Math.PI / 2;
  return Math.asin(offsetPx / distPx);
}

export function marchRay<T extends RayTarget>(p: RayMarchParams<T>): RayMarchResult {
  const hit = new Set<number>();
  const { targets } = p;
  let dist = 0;
  let blocked = false;

  while (dist < p.maxRange) {
    dist += p.step;
    const rx = p.startX + p.dirX * dist;
    const ry = p.startY + p.dirY * dist;

    const stop = p.stopAt(rx, ry);
    if (stop === RayStop.BLOCKED) { blocked = true; break; }
    if (stop === RayStop.END) break;

    for (let i = targets.length - 1; i >= 0; i--) {
      if (hit.has(i)) continue;
      const target = targets[i];
      if (!p.canHit(target)) continue;
      const dx = target.centerX - rx;
      const dy = target.centerY - ry;
      if (Math.sqrt(dx * dx + dy * dy) <= p.impactRadius) {
        hit.add(i);
        if (!p.piercing) break;
      }
    }

    if (!p.piercing && hit.size > 0) break;
  }

  return { dist, blocked, hitIndices: Array.from(hit).sort((a, b) => b - a) };
}
