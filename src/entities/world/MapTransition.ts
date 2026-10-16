/**
 * MapTransition — the geometry of map-to-map travel, as pure functions over map data.
 *
 * A transition is a door instance with a `destination` that the player is overlapping: a 1×1 door
 * tile, a DOORWAY threshold, or an `AREA_EXIT` rectangle across a trail opening. `transitionZoneOf`
 * turns any of them into one tile rectangle, so the game loop asks a single question of all three.
 *
 * Arrival is the other half. A map has one `spawnX`/`spawnY`, but a player walking out of chunk A's
 * east trail should come in on chunk B's trail back to A, not in B's middle. So `arrivalTile` finds the
 * destination's door back to the map just left and lands the player beside it: on its pinned `arrival`
 * tile, else one step out from its front (`facing`, from its type in content/data/world/props or the
 * instance), else on the nearest open tile beside a link with no front (a hatch, a hole). Nothing is
 * baked across maps: each door describes only its own side, and the lookup is by `destination`.
 *
 * And the playable area. A forest opening joins the walking region to the woods past its trigger, so
 * "walkable from the spawn" no longer means "inside" (nor does it past a wall chunk's door, which is
 * not a tile): `playableMask` floods from the spawn with every transition as a wall, which is what
 * spawns, wander and flee targets are held to.
 */
import { Direction } from '../Direction';
import {
	type Facing,
	INTERACTABLE_DEFS,
	type MapInteractable,
} from './InteractableRegistry';

/** A transition rectangle, in tiles. */
export interface TransitionZone {
	x: number;
	y: number;
	width: number;
	height: number;
	destination: string;
	/**
	 * Set on a door that had to be opened (smashed or unlocked) to become a transition, as opposed to
	 * a threshold or exit, open from the start. Opening one is what discovers it for the map markers.
	 */
	opened?: boolean;
	/** Padded by `DOOR_GRACE` when tested against the player: a wall door, not a hatch, ladder or exit. */
	grace?: boolean;
	/** Tiles the trigger is shrunk by on every side, so the player must stand well on it: stairs, whose art is larger than a door's. */
	inset?: number;
}

/**
 * How far, in tiles, a wall door's trigger reaches past its tile: to each side (into the wall, which
 * is static) and below (the side the player approaches from). Not above: nothing walks in from there.
 * Below stays short of the arrival tile, two down, so landing never re-triggers the door.
 */
export const DOOR_GRACE = { side: 0.375, below: 0.5 };

/** The tile rectangle `door` transitions to `destination` from. Doors without a size are one tile. */
export function transitionZoneOf(
	door: MapInteractable,
	destination: string,
): TransitionZone {
	return {
		x: door.x,
		y: door.y,
		width: door.width ?? 1,
		height: door.height ?? 1,
		destination,
	};
}

/** Whether a pixel box (the player's hitbox) overlaps a zone's tiles. Touching edges do not count. */
export function overlapsZone(
	box: { x: number; y: number; width: number; height: number },
	zone: Pick<
		TransitionZone,
		'x' | 'y' | 'width' | 'height' | 'grace' | 'inset'
	>,
	tileSize: number,
): boolean {
	const g = zone.grace ? DOOR_GRACE : { side: 0, below: 0 };
	const i = zone.inset ?? 0;
	const zx = (zone.x - g.side + i) * tileSize;
	const zy = (zone.y + i) * tileSize;
	return (
		box.x < zx + (zone.width + 2 * g.side - 2 * i) * tileSize &&
		box.x + box.width > zx &&
		box.y < zy + (zone.height + g.below - 2 * i) * tileSize &&
		box.y + box.height > zy
	);
}

/** The way a player faces after landing beside a door that faces `facing`: away from it, into the map. */
const FACING_DIRECTION: Record<Facing, Direction> = {
	north: Direction.UP,
	south: Direction.DOWN,
	east: Direction.RIGHT,
	west: Direction.LEFT,
};
const FACING_STEP: Record<Facing, { dx: number; dy: number }> = {
	north: { dx: 0, dy: -1 },
	south: { dx: 0, dy: 1 },
	east: { dx: 1, dy: 0 },
	west: { dx: -1, dy: 0 },
};
/** Neighbours in search order: below first (the side doors and floor links are walked off), then the sides, then above. */
const SEARCH_STEPS = [
	FACING_STEP.south,
	FACING_STEP.east,
	FACING_STEP.west,
	FACING_STEP.north,
];
/** How far from a front-less link (a hatch, a hole) the open-tile search looks before giving up on the spawn. */
const ARRIVAL_SEARCH_RADIUS = 6;

/**
 * The tile a player arriving on `map` from `fromMapId` lands on, through `map`'s door back to `fromMapId`:
 * - its `arrival` when the instance pins one (an area exit's trail, a hand-placed door);
 * - else one step out from its front (`facing`, the instance's or its type's), just clear of its trigger
 *   (and of a wall door's `DOOR_GRACE`), so walking north into a building lands you north of the door
 *   inside, and walking south out of it lands you south of the front door;
 * - else, for a link with no front (a floor hatch, trapdoor, hole, floor stairs, a threshold), the nearest
 *   tile beside it that `isOpen` and clear of its trigger, below it first;
 * - else the map's spawn (no door back, a fresh game).
 * `isOpen(x, y)` (walkable, in tiles) moves a blocked front tile to the nearest open one; without it (the
 * overworld before its tiles stream in) the front tile is returned as is.
 */
export function arrivalTile(
	map: {
		spawnX: number;
		spawnY: number;
		width?: number;
		height?: number;
		interactables?: readonly MapInteractable[];
	},
	fromMapId: string | null,
	isOpen?: (x: number, y: number) => boolean,
): { x: number; y: number; facing?: Direction } {
	const back = fromMapId
		? map.interactables?.find((it) => it.destination === fromMapId)
		: undefined;
	const spawn = { x: map.spawnX, y: map.spawnY };
	if (!back) return spawn;
	if (back.arrival)
		return {
			x: back.arrival.x,
			y: back.arrival.y,
			...(back.arrivalFacing ? { facing: back.arrivalFacing } : {}),
		};
	const def = INTERACTABLE_DEFS[back.type];
	const facing = back.facing ?? def?.facing;
	const zone = {
		...transitionZoneOf(back, fromMapId!),
		...(def?.wallDoor ? { grace: true } : {}),
		...(def?.triggerInset ? { inset: def.triggerInset } : {}),
	};
	const inBounds = (x: number, y: number) =>
		x >= 0 &&
		y >= 0 &&
		(map.width === undefined || x < map.width) &&
		(map.height === undefined || y < map.height);
	// A tile the player can stand on without touching the trigger they came through.
	const clear = (x: number, y: number) =>
		inBounds(x, y) && !overlapsZone({ x, y, width: 1, height: 1 }, zone, 1);
	const usable = (x: number, y: number) =>
		clear(x, y) && (!isOpen || isOpen(x, y));
	// Breadth-first from `from` for the nearest usable tile.
	const nearest = (from: { x: number; y: number }, radius: number) => {
		const seen = new Set([`${from.x},${from.y}`]);
		let ring = [from];
		for (let r = 0; r <= radius && ring.length; r++) {
			const hit = ring.find((t) => usable(t.x, t.y));
			if (hit) return hit;
			const next: { x: number; y: number }[] = [];
			for (const t of ring)
				for (const { dx, dy } of SEARCH_STEPS) {
					const n = { x: t.x + dx, y: t.y + dy };
					const key = `${n.x},${n.y}`;
					if (!seen.has(key) && inBounds(n.x, n.y)) {
						seen.add(key);
						next.push(n);
					}
				}
			ring = next;
		}
		return undefined;
	};
	if (facing) {
		const { dx, dy } = FACING_STEP[facing];
		// Out from the middle of the side that faces that way, until clear of the (padded) trigger.
		let x =
			dx > 0
				? zone.x + zone.width - 1
				: dx < 0
					? zone.x
					: zone.x + Math.floor((zone.width - 1) / 2);
		let y =
			dy > 0
				? zone.y + zone.height - 1
				: dy < 0
					? zone.y
					: zone.y + Math.floor((zone.height - 1) / 2);
		do {
			x += dx;
			y += dy;
		} while (inBounds(x, y) && !clear(x, y));
		const at =
			!isOpen || usable(x, y)
				? { x, y }
				: nearest({ x, y }, ARRIVAL_SEARCH_RADIUS);
		return at ? { ...at, facing: FACING_DIRECTION[facing] } : spawn;
	}
	const at = nearest({ x: back.x, y: back.y }, ARRIVAL_SEARCH_RADIUS);
	return at ? { ...at, facing: Direction.DOWN } : spawn;
}

/** Every transition on a map — doors, thresholds and exits — as tile rectangles. */
export function transitionZonesOf(
	interactables: readonly MapInteractable[] | undefined,
): TransitionZone[] {
	return (interactables ?? [])
		.filter((it) => it.destination)
		.map((it) => transitionZoneOf(it, it.destination!));
}

/**
 * A map's exits — its `invisible` transitions (area exits), the rectangles that hand a player on and
 * past which the map is not playable. Thresholds and doors are not exits in this sense: they sit in a
 * wall, with nothing walkable behind them.
 */
export function exitZonesOf(
	interactables: readonly MapInteractable[] | undefined,
): TransitionZone[] {
	return (interactables ?? [])
		.filter((it) => it.destination && INTERACTABLE_DEFS[it.type]?.invisible)
		.map((it) => transitionZoneOf(it, it.destination!));
}

/**
 * The playable area as a per-tile mask: every tile 4-connected to `start` (the spawn) over tiles
 * `isSolid` calls open, with every tile of a `walls` rectangle (the map's transitions) a wall. Tile-level, which is the
 * conservative side: a 4-connected run of open tiles is wide enough for any body, so a band the
 * pixel-level flood proves shut is shut here too.
 */
export function playableMask(
	width: number,
	height: number,
	start: { x: number; y: number },
	isSolid: (index: number) => boolean,
	walls: readonly Pick<TransitionZone, 'x' | 'y' | 'width' | 'height'>[],
): Uint8Array {
	const mask = new Uint8Array(width * height);
	const wall = new Uint8Array(width * height);
	for (const e of walls) {
		for (let y = Math.max(0, e.y); y < Math.min(height, e.y + e.height); y++) {
			for (let x = Math.max(0, e.x); x < Math.min(width, e.x + e.width); x++)
				wall[y * width + x] = 1;
		}
	}
	if (start.x < 0 || start.y < 0 || start.x >= width || start.y >= height)
		return mask;
	const queue = [start.y * width + start.x];
	mask[queue[0]] = 1;
	for (let q = 0; q < queue.length; q++) {
		const i = queue[q];
		const x = i % width;
		for (const n of [
			x > 0 ? i - 1 : -1,
			x < width - 1 ? i + 1 : -1,
			i - width,
			i + width,
		]) {
			if (n < 0 || n >= mask.length || mask[n] || wall[n] || isSolid(n))
				continue;
			mask[n] = 1;
			queue.push(n);
		}
	}
	return mask;
}
