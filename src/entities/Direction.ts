/**
 * Direction — the four-way facing every entity uses, plus the conversions between a
 * facing and the geometry it implies.
 *
 * Lives in its own module because it is genuinely shared: the player, enemies, dogs, and
 * the interactable facing checks all use it. It previously sat in `Enemy.ts`, which meant
 * `PlayerSystem` and `InteractableSystem` imported the enemy module purely to name a
 * direction.
 *
 * Left is a first-class facing but has no dedicated art anywhere in the game — every
 * sprite sheet omits a `left` row and mirrors the `right` one instead. `animationRow`
 * and `applyDirectionalMirror` are the two halves of that trick; use them together.
 */

/** Facing used to pick an animation row. Left reuses the right-facing art mirrored. */
export enum Direction {
  DOWN = 'down',
  UP = 'up',
  LEFT = 'left',
  RIGHT = 'right',
}

/** Faces an entity along its dominant axis of travel. */
export function facingFromVelocity(nx: number, ny: number): Direction {
  if (Math.abs(nx) > Math.abs(ny)) {
    return nx > 0 ? Direction.RIGHT : Direction.LEFT;
  }
  return ny > 0 ? Direction.DOWN : Direction.UP;
}

/**
 * The direction whose animation row should be played for `direction`. Left maps to right,
 * because no sheet ships left-facing art — pair this with `applyDirectionalMirror`, which
 * flips the resulting frame.
 */
export function animationRow(direction: Direction): Direction {
  return direction === Direction.LEFT ? Direction.RIGHT : direction;
}

/** Flips a sprite horizontally for left-facing entities (no dedicated left art). */
export function applyDirectionalMirror(
  sprite: { scale: { x: number }; anchor: { x: number } },
  direction: Direction,
) {
  sprite.scale.x = direction === Direction.LEFT ? -1 : 1;
  sprite.anchor.x = direction === Direction.LEFT ? 1 : 0;
}

/**
 * Screen-space angle (radians) a facing points along, matching the y-down world axis:
 * UP is -PI/2 and DOWN is +PI/2. Used to aim un-targeted shots and throws along the
 * direction the player is looking.
 */
export function angleFromDirection(direction: Direction): number {
  switch (direction) {
    case Direction.UP: return -Math.PI / 2;
    case Direction.DOWN: return Math.PI / 2;
    case Direction.LEFT: return Math.PI;
    case Direction.RIGHT: return 0;
  }
}

/** Unit vector a facing points along. Zero on the axis the facing doesn't move along. */
export function vectorFromDirection(direction: Direction): { x: number; y: number } {
  switch (direction) {
    case Direction.UP: return { x: 0, y: -1 };
    case Direction.DOWN: return { x: 0, y: 1 };
    case Direction.LEFT: return { x: -1, y: 0 };
    case Direction.RIGHT: return { x: 1, y: 0 };
  }
}
