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
