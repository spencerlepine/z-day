/**
 * Physics — AABB collision detection and velocity resolution.
 *
 * Collision is handled via bounding box intersection tests.
 * resolveCollision() tests X and Y axes independently:
 *  - If moving along X would intersect a collider, X velocity is zeroed
 *  - If moving along Y would intersect a collider, Y velocity is zeroed
 * This allows sliding along walls when moving diagonally.
 */
export interface AABB {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Maximum pixels the ghost-path nudge will shift the entity to clear a corner. */
const NUDGE_MAX = 3;

/**
 * Passes `depenetrate` makes before giving up on a frame. Each pass frees the box from
 * everything it overlaps at that moment; a second is needed only when the first push lands
 * it in a neighbour. Three covers a tile seam and a corner; anything still overlapping after
 * that comes out next frame.
 */
const DEPENETRATE_PASSES = 3;

/** The smallest shift that separates two overlapping boxes. */
export interface Translation {
  x: number;
  y: number;
}

export class Physics {
  /** True if two axis-aligned boxes overlap. Edge-touching boxes do not count. */
  static intersects(a: AABB, b: AABB): boolean {
    return (
      a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y
    );
  }

  /**
   * True if the segment (x0,y0)→(x1,y1) touches `box`. Slab test with closed intervals, so a
   * segment grazing an edge or passing exactly through the corner two boxes share counts as a
   * hit — a hairline can't slip between two wall tiles that meet diagonally.
   */
  static segmentIntersects(x0: number, y0: number, x1: number, y1: number, box: AABB): boolean {
    let tMin = 0;
    let tMax = 1;
    const axes: ReadonlyArray<readonly [number, number, number, number]> = [
      [x0, x1 - x0, box.x, box.x + box.width],
      [y0, y1 - y0, box.y, box.y + box.height],
    ];
    for (const [origin, delta, lo, hi] of axes) {
      if (delta === 0) {
        if (origin < lo || origin > hi) return false;
        continue;
      }
      let t0 = (lo - origin) / delta;
      let t1 = (hi - origin) / delta;
      if (t0 > t1) [t0, t1] = [t1, t0];
      tMin = Math.max(tMin, t0);
      tMax = Math.min(tMax, t1);
      if (tMin > tMax) return false;
    }
    return true;
  }

  /**
   * Minimum-translation vector: the shortest shift of `box` that leaves it edge-touching
   * `collider` rather than inside it. Zero if they don't overlap. Always along one axis —
   * the one with the shallower penetration — so a body one pixel into a wall's face comes
   * straight back out of that face rather than sliding along it.
   *
   * Ties go to X, which only matters for a box exactly as deep on both axes (a corner hit);
   * any consistent choice is fine, since the next call separates the other axis if needed.
   */
  static minimumTranslation(box: AABB, collider: AABB): Translation {
    if (!Physics.intersects(box, collider)) return { x: 0, y: 0 };
    const pushLeft = box.x + box.width - collider.x;
    const pushRight = collider.x + collider.width - box.x;
    const pushUp = box.y + box.height - collider.y;
    const pushDown = collider.y + collider.height - box.y;
    const dx = pushLeft <= pushRight ? -pushLeft : pushRight;
    const dy = pushUp <= pushDown ? -pushUp : pushDown;
    return Math.abs(dx) <= Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: dy };
  }

  /**
   * Shift that frees `box` from every collider it currently overlaps, each axis capped at
   * `maxShift` pixels. Pure — returns the offset rather than moving anything.
   *
   * Pushing out of one collider can land inside its neighbour (a box wedged in the seam
   * between two wall tiles), so this makes a handful of passes, re-testing from the shifted
   * position each time, and stops as soon as a pass finds nothing. The cap means a box buried
   * deeper than `maxShift` comes out over several calls rather than teleporting — a mover
   * calls this every frame, so that is a short slide, not a stuck body.
   */
  static depenetrate(box: AABB, colliders: readonly AABB[], maxShift: number): Translation {
    const cur: AABB = { ...box };
    for (let pass = 0; pass < DEPENETRATE_PASSES; pass++) {
      let moved = false;
      for (const c of colliders) {
        const mtv = Physics.minimumTranslation(cur, c);
        if (mtv.x === 0 && mtv.y === 0) continue;
        cur.x += mtv.x;
        cur.y += mtv.y;
        moved = true;
      }
      if (!moved) break;
    }
    return {
      x: Math.max(-maxShift, Math.min(maxShift, cur.x - box.x)),
      y: Math.max(-maxShift, Math.min(maxShift, cur.y - box.y)),
    };
  }

  /**
   * Returns the movement actually allowed this frame.
   *
   * Each axis is tested independently against the entity's would-be position, so
   * running diagonally into a wall keeps the unblocked axis moving — the entity
   * slides along the surface instead of stopping dead. `extraColliders` is a second
   * list (entity-level obstacles like crates or placed barbwire) tested with the
   * same rules as the static tile colliders.
   */
  static resolveCollision(
    entity: AABB,
    velocity: { x: number; y: number },
    colliders: AABB[],
    extraColliders?: AABB[]
  ): { x: number; y: number } {
    const nextX: AABB = { ...entity, x: entity.x + velocity.x };
    const nextY: AABB = { ...entity, y: entity.y + velocity.y };

    let resolvedVx = velocity.x;
    let resolvedVy = velocity.y;

    const blockAgainst = (list: AABB[]): boolean => {
      for (const collider of list) {
        if (resolvedVx !== 0 && Physics.intersects(nextX, collider)) {
          resolvedVx = 0;
        }
        if (resolvedVy !== 0 && Physics.intersects(nextY, collider)) {
          resolvedVy = 0;
        }
        // Fully blocked — no later collider can change the result.
        if (resolvedVx === 0 && resolvedVy === 0) return true;
      }
      return false;
    };

    if (blockAgainst(colliders)) return { x: 0, y: 0 };
    if (extraColliders && blockAgainst(extraColliders)) return { x: 0, y: 0 };

    // Ghost pathing: nudge around corners when one axis is blocked
    const allColliders = extraColliders ? colliders.concat(extraColliders) : colliders;
    if (resolvedVx === 0 && velocity.x !== 0 && resolvedVy !== 0) {
      const nudge = Physics.tryCornerNudge(entity, velocity.x, 'x', resolvedVy, allColliders);
      if (nudge !== 0) return { x: velocity.x, y: nudge };
    } else if (resolvedVy === 0 && velocity.y !== 0 && resolvedVx !== 0) {
      const nudge = Physics.tryCornerNudge(entity, velocity.y, 'y', resolvedVx, allColliders);
      if (nudge !== 0) return { x: nudge, y: velocity.y };
    }

    return { x: resolvedVx, y: resolvedVy };
  }

  /**
   * Ghost-path corner nudge. When one axis is blocked, check if a small perpendicular
   * shift (up to NUDGE_MAX px) would free the blocked axis. Returns the nudge amount
   * on the free axis (replacing the original free-axis velocity), or 0 if no nudge helps.
   *
   * @param entity       Current entity AABB
   * @param blockedVel   The velocity on the blocked axis
   * @param blockedAxis  Which axis is blocked ('x' or 'y')
   * @param freeVel      The velocity on the free axis (determines nudge direction)
   * @param colliders    All colliders to test against
   */
  private static tryCornerNudge(
    entity: AABB,
    blockedVel: number,
    blockedAxis: 'x' | 'y',
    freeVel: number,
    colliders: AABB[]
  ): number {
    const freeAxis = blockedAxis === 'x' ? 'y' : 'x';
    const sign = Math.sign(freeVel);

    // Try increasing nudge amounts until we find one that clears
    for (let nudge = 1; nudge <= NUDGE_MAX; nudge++) {
      const shifted: AABB = { ...entity, [freeAxis]: entity[freeAxis] + nudge * sign };
      // Check the shifted position itself doesn't collide
      let shiftBlocked = false;
      for (const c of colliders) {
        if (Physics.intersects(shifted, c)) { shiftBlocked = true; break; }
      }
      if (shiftBlocked) break; // Can't nudge further in this direction

      // Now test if the blocked axis is free from the shifted position
      const test: AABB = { ...shifted, [blockedAxis]: shifted[blockedAxis] + blockedVel };
      let stillBlocked = false;
      for (const c of colliders) {
        if (Physics.intersects(test, c)) { stillBlocked = true; break; }
      }
      if (!stillBlocked) {
        // Return minimum nudge needed (use nudge amount as the free-axis velocity)
        return nudge * sign;
      }
    }
    return 0;
  }
}
