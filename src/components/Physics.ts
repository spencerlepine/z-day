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

    return { x: resolvedVx, y: resolvedVy };
  }
}
