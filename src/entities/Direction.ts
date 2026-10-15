/**
 * Direction — the facing every entity uses, plus the conversions between a facing and the
 * geometry it implies.
 *
 * **Four-way for everyone but the player, the deer and eight-way enemies.** Only those have
 * diagonal art (their sheets are built with `output.eight_directions` in
 * `.claude/tools/art/characters/body-sheets`). The player's diagonal comes from `facing8FromVector` (two
 * held keys), the deer's from `facing8FromAngle` (`StepOptions.eightWay`), and an enemy's the same
 * way when every sheet in its folder has the diagonal rows (`EnemySystem.init`). Every other AI facing comes from
 * `facingFromVelocity`, which stays four-way, so an enemy, dog or crow can never be asked for a
 * diagonal row its sheet doesn't have. Give a type diagonal art before pointing an eight-way
 * helper at it.
 *
 * Lives in its own module because it is genuinely shared: the player, enemies, dogs, and
 * the interactable facing checks all use it. It previously sat in `Enemy.ts`, which meant
 * `PlayerSystem` and `InteractableSystem` imported the enemy module purely to name a
 * direction.
 *
 * Left is a first-class facing but has no dedicated art anywhere in the game — every
 * sprite sheet omits a `left` row and mirrors the `right` one instead, and the player's
 * `down_left` / `up_left` mirror `down_right` / `up_right` the same way. `animationRow`
 * and `applyDirectionalMirror` are the two halves of that trick; use them together.
 */

/**
 * Facing used to pick an animation row. Every left-hand facing reuses its right-hand
 * counterpart's art mirrored. The values are the sheets' row names (`walk_down_right_0`).
 */
export enum Direction {
	DOWN = 'down',
	UP = 'up',
	LEFT = 'left',
	RIGHT = 'right',
	DOWN_LEFT = 'down_left',
	DOWN_RIGHT = 'down_right',
	UP_LEFT = 'up_left',
	UP_RIGHT = 'up_right',
}

/** The mirrored right-hand row each left-hand facing plays. */
const MIRRORED_ROW: Partial<Record<Direction, Direction>> = {
	[Direction.LEFT]: Direction.RIGHT,
	[Direction.DOWN_LEFT]: Direction.DOWN_RIGHT,
	[Direction.UP_LEFT]: Direction.UP_RIGHT,
};

/** True for the three facings drawn as their right-hand counterpart mirrored. */
export function isLeftFacing(direction: Direction): boolean {
	return direction in MIRRORED_ROW;
}

/** Faces an entity along its dominant axis of travel. Four-way only — see the header. */
export function facingFromVelocity(nx: number, ny: number): Direction {
	if (Math.abs(nx) > Math.abs(ny)) {
		return nx > 0 ? Direction.RIGHT : Direction.LEFT;
	}
	return ny > 0 ? Direction.DOWN : Direction.UP;
}

/**
 * How far off an axis a vector can point and still count as that axis alone: 30 degrees either
 * side, so a diagonal takes only the 30 degrees between 30 and 60. As a ratio of minor to major.
 */
export const CARDINAL_CONE_TAN = Math.tan(Math.PI / 6);

/** The sign of each axis of `x, y`, with the minor one dropped while the vector is inside the cardinal cone. */
export function axisSigns(x: number, y: number): { sx: number; sy: number } {
	const ax = Math.abs(x);
	const ay = Math.abs(y);
	return {
		sx: ax < ay * CARDINAL_CONE_TAN ? 0 : Math.sign(x),
		sy: ay < ax * CARDINAL_CONE_TAN ? 0 : Math.sign(y),
	};
}

/**
 * Eight-way facing from an input vector: a diagonal when both axes are held and the vector points
 * well off an axis (see `CARDINAL_CONE_TAN`), otherwise the one axis it leans on. Held arrow keys
 * are exact, a thumb on the stick never is. The player's facing; nothing else should use it (see the header).
 */
export function facing8FromVector(x: number, y: number): Direction {
	const { sx, sy } = axisSigns(x, y);
	if (sy > 0)
		return sx > 0
			? Direction.DOWN_RIGHT
			: sx < 0
				? Direction.DOWN_LEFT
				: Direction.DOWN;
	if (sy < 0)
		return sx > 0
			? Direction.UP_RIGHT
			: sx < 0
				? Direction.UP_LEFT
				: Direction.UP;
	return sx < 0 ? Direction.LEFT : Direction.RIGHT;
}

/** The eight facings in angle order from RIGHT, turning clockwise on screen (y down). */
const FACINGS_BY_OCTANT: Direction[] = [
	Direction.RIGHT,
	Direction.DOWN_RIGHT,
	Direction.DOWN,
	Direction.DOWN_LEFT,
	Direction.LEFT,
	Direction.UP_LEFT,
	Direction.UP,
	Direction.UP_RIGHT,
];

/**
 * Eight-way facing nearest to an arbitrary vector — its angle snapped to the closest 45°.
 * Unlike `facing8FromVector`, which reads only the signs of held keys, this one is for aiming at
 * a point (a mounted gun turning toward its cursor) or along a heading (a deer's travel). Only
 * types with diagonal art may use it, as above.
 */
export function facing8FromAngle(x: number, y: number): Direction {
	const octant = Math.round(Math.atan2(y, x) / (Math.PI / 4));
	return FACINGS_BY_OCTANT[(octant + 8) % 8];
}

/**
 * The direction whose animation row should be played for `direction`. A left-hand facing
 * maps to its right-hand counterpart, because no sheet ships left-facing art — pair this
 * with `applyDirectionalMirror`, which flips the resulting frame.
 */
export function animationRow(direction: Direction): Direction {
	return MIRRORED_ROW[direction] ?? direction;
}

/** Flips a sprite horizontally for left-facing entities (no dedicated left art). */
export function applyDirectionalMirror(
	sprite: { scale: { x: number }; anchor: { x: number } },
	direction: Direction,
) {
	const left = isLeftFacing(direction);
	sprite.scale.x = left ? -1 : 1;
	sprite.anchor.x = left ? 1 : 0;
}

/**
 * Screen-space angle (radians) a facing points along, matching the y-down world axis:
 * UP is -PI/2 and DOWN is +PI/2. Used to aim un-targeted shots and throws along the
 * direction the player is looking.
 */
export function angleFromDirection(direction: Direction): number {
	switch (direction) {
		case Direction.UP:
			return -Math.PI / 2;
		case Direction.DOWN:
			return Math.PI / 2;
		case Direction.LEFT:
			return Math.PI;
		case Direction.RIGHT:
			return 0;
		case Direction.DOWN_LEFT:
			return (3 * Math.PI) / 4;
		case Direction.DOWN_RIGHT:
			return Math.PI / 4;
		case Direction.UP_LEFT:
			return (-3 * Math.PI) / 4;
		case Direction.UP_RIGHT:
			return -Math.PI / 4;
	}
}

/** Unit vector a facing points along. A diagonal is normalized, so it is still unit length. */
export function vectorFromDirection(direction: Direction): {
	x: number;
	y: number;
} {
	switch (direction) {
		case Direction.UP:
			return { x: 0, y: -1 };
		case Direction.DOWN:
			return { x: 0, y: 1 };
		case Direction.LEFT:
			return { x: -1, y: 0 };
		case Direction.RIGHT:
			return { x: 1, y: 0 };
		case Direction.DOWN_LEFT:
			return { x: -Math.SQRT1_2, y: Math.SQRT1_2 };
		case Direction.DOWN_RIGHT:
			return { x: Math.SQRT1_2, y: Math.SQRT1_2 };
		case Direction.UP_LEFT:
			return { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };
		case Direction.UP_RIGHT:
			return { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
	}
}
