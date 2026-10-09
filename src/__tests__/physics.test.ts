import { describe, it, expect } from 'vitest';
import { Physics } from '../components/Physics';
import type { AABB } from '../components/Physics';
import { CollisionWorld, MAX_RESOLVE_STEP } from '../components/CollisionWorld';
import type { MapChunk, MapSystem } from '../systems/world/MapSystem';
import {
	ACTOR_BLOCKS,
	ACTOR_MASS,
	ActorKind,
	BodyRule,
	SEPARATION,
	bodyRuleFor,
} from '../entities/actors/ActorCollision';

// A one-tile wall between two entities pressed against it from either side.
const wall = { x: 16, y: 0, width: 16, height: 16 };

describe('Physics.segmentIntersects', () => {
	it('blocks a segment that crosses the box', () => {
		expect(Physics.segmentIntersects(10, 8, 38, 8, wall)).toBe(true);
	});

	it('clears a segment that runs alongside the box', () => {
		expect(Physics.segmentIntersects(0, 20, 40, 20, wall)).toBe(false);
	});

	it('clears a segment that stops short of the box', () => {
		expect(Physics.segmentIntersects(0, 8, 12, 8, wall)).toBe(false);
	});

	it('counts a graze along an edge, so diagonal wall corners seal', () => {
		expect(
			Physics.segmentIntersects(0, 32, 32, 0, {
				x: 0,
				y: 0,
				width: 16,
				height: 16,
			}),
		).toBe(true);
	});

	it('handles axis-aligned segments', () => {
		expect(Physics.segmentIntersects(24, -10, 24, 30, wall)).toBe(true);
		expect(Physics.segmentIntersects(40, -10, 40, 30, wall)).toBe(false);
	});
});

describe('Physics.minimumTranslation', () => {
	const box = { x: 0, y: 0, width: 12, height: 14 };

	it('is zero for boxes that do not overlap', () => {
		expect(
			Physics.minimumTranslation(box, { x: 12, y: 0, width: 16, height: 16 }),
		).toEqual({ x: 0, y: 0 });
	});

	it('pushes out along the shallower axis, back the way the box came in', () => {
		// Overlaps 1 px on X (box right edge 12 vs collider left 11) and 14 px on Y.
		expect(
			Physics.minimumTranslation(box, { x: 11, y: -10, width: 16, height: 40 }),
		).toEqual({ x: -1, y: 0 });
		// Overlaps 2 px on Y (box bottom 14 vs collider top 12) and the whole width on X.
		expect(
			Physics.minimumTranslation(box, { x: -10, y: 12, width: 40, height: 16 }),
		).toEqual({ x: 0, y: -2 });
	});
});

describe('Physics.depenetrate', () => {
	it('frees a box wedged in the seam between two tiles with one combined shift', () => {
		const tiles = [
			{ x: 16, y: 0, width: 16, height: 16 },
			{ x: 32, y: 0, width: 16, height: 16 },
		];
		// Overlaps the first tile by 1 px from the left; the push lands it clear of both.
		const shift = Physics.depenetrate(
			{ x: 5, y: 0, width: 12, height: 14 },
			tiles,
			16,
		);
		expect(shift).toEqual({ x: -1, y: 0 });
	});

	it('caps each axis at maxShift', () => {
		const shift = Physics.depenetrate(
			{ x: 20, y: 0, width: 12, height: 14 },
			[{ x: 0, y: -10, width: 64, height: 40 }],
			16,
		);
		expect(Math.abs(shift.x)).toBeLessThanOrEqual(16);
		expect(Math.abs(shift.y)).toBeLessThanOrEqual(16);
	});
});

/**
 * A CollisionWorld over a stub MapSystem whose "map" is a fixed list of collider boxes.
 * Only `getCollidersInRect` is exercised by `resolve`, so that is the whole stub.
 */
function worldWith(tiles: AABB[]): CollisionWorld {
	const mapSystem = {
		getCollidersInRect(
			_chunk: MapChunk,
			x: number,
			y: number,
			w: number,
			h: number,
			out: AABB[],
		) {
			out.length = 0;
			const rect = { x, y, width: w, height: h };
			for (const t of tiles) if (Physics.intersects(rect, t)) out.push(t);
			return out;
		},
	} as unknown as MapSystem;
	const world = new CollisionWorld(mapSystem);
	world.setActiveChunk({} as MapChunk);
	return world;
}

describe('CollisionWorld.resolve', () => {
	// A 6 px building base — the thinnest collider in the world — with a body to its left.
	const base = { x: 40, y: 0, width: 6, height: 32 };
	const body = { x: 20, y: 8, width: 12, height: 14 };

	it('stops a 20 px step at the face of a 6 px collider instead of tunnelling', () => {
		const world = worldWith([base]);
		const moved = world.resolve(body, { x: 20, y: 0 }, []);
		// Body's right edge is at 32; the face is at 40, so 8 px is all it may travel.
		expect(moved.y).toBe(0);
		expect(moved.x).toBeGreaterThan(0);
		expect(moved.x).toBeLessThanOrEqual(8);
		expect(body.x + moved.x + body.width).toBeLessThanOrEqual(base.x);
		// And it got most of the way — slicing didn't swallow the step.
		expect(moved.x).toBeGreaterThanOrEqual(8 - MAX_RESOLVE_STEP);
	});

	it('leaves an ordinary small step exactly as the single-test resolve would', () => {
		const world = worldWith([base]);
		const velocity = { x: 1.5, y: -0.75 };
		expect(world.resolve(body, velocity, [])).toEqual(
			Physics.resolveCollision(body, velocity, [base]),
		);
		// And blocked the same way when pressed against the face.
		const pressed = { ...body, x: base.x - body.width };
		expect(world.resolve(pressed, { x: 2, y: 0 }, [])).toEqual({ x: 0, y: 0 });
	});

	it('pushes a box that is 1 px inside a collider back out on the next resolve', () => {
		const world = worldWith([base]);
		const wedged = { ...body, x: base.x - body.width + 1 };
		const moved = world.resolve(wedged, { x: 0, y: 0 }, []);
		expect(moved).toEqual({ x: -1, y: 0 });
		expect(Physics.intersects({ ...wedged, x: wedged.x + moved.x }, base)).toBe(
			false,
		);
	});

	it('depenetrates against dynamic colliders too, and exposes it directly', () => {
		const world = worldWith([]);
		const crate = { x: 30, y: 0, width: 16, height: 16 };
		world.registerColliderProvider('test', () => [crate]);
		world.refresh();
		const wedged = { ...body, x: crate.x - body.width + 1 };
		expect(world.depenetrate(wedged)).toEqual({ x: -1, y: 0 });
		expect(world.resolve(wedged, { x: 0, y: 0 }, [])).toEqual({ x: -1, y: 0 });
	});

	it('still skips an extra body the mover already overlaps, so two bodies walk apart', () => {
		const world = worldWith([]);
		const other = { x: 26, y: 8, width: 12, height: 14 }; // overlaps `body` by 6 px
		// Overlapping body: not depenetrated, not blocking — walking away is allowed in full.
		expect(world.resolve(body, { x: -2, y: 0 }, [], [other])).toEqual({
			x: -2,
			y: 0,
		});
		// Walking further *into* it is allowed too (the skip is for the whole step)...
		expect(world.resolve(body, { x: 2, y: 0 }, [], [other])).toEqual({
			x: 2,
			y: 0,
		});
		// ...but a body that starts apart can never walk into it, even with a long step.
		const apart = { ...body, x: 0 };
		const moved = world.resolve(apart, { x: 20, y: 0 }, [], [other]);
		expect(moved.x).toBeLessThanOrEqual(other.x - apart.width);
		expect(moved.x).toBeGreaterThan(0);
	});
});

/** Registers a fixed list of boxes as the bodies of one kind and refreshes the world. */
function withBodies(
	world: CollisionWorld,
	kind: ActorKind,
	boxes: AABB[],
): void {
	world.registerBodyProvider(kind, (sink) => {
		for (const b of boxes) sink.add(b, b.x, b.y, b.width, b.height);
	});
	world.refresh();
}

describe('ActorCollision matrix', () => {
	it('walls the player and the boss against each other, and nothing else hard', () => {
		expect(bodyRuleFor(ActorKind.PLAYER, ActorKind.BOSS)).toBe(BodyRule.HARD);
		expect(bodyRuleFor(ActorKind.BOSS, ActorKind.PLAYER)).toBe(BodyRule.HARD);
		for (const mover of Object.values(ActorKind)) {
			for (const other of Object.values(ActorKind)) {
				const pair = [mover, other].sort().join('/');
				if (pair === 'boss/player') continue;
				expect(ACTOR_BLOCKS[mover][other]).not.toBe(BodyRule.HARD);
			}
		}
	});

	it('separates the player softly from a crowd, except while rolling', () => {
		expect(bodyRuleFor(ActorKind.PLAYER, ActorKind.ENEMY)).toBe(BodyRule.SOFT);
		expect(bodyRuleFor(ActorKind.PLAYER, ActorKind.DOG)).toBe(BodyRule.SOFT);
		expect(
			bodyRuleFor(ActorKind.PLAYER, ActorKind.ENEMY, { rolling: true }),
		).toBe(BodyRule.NONE);
		// The roll is an exception for the player against ordinary enemies only.
		expect(
			bodyRuleFor(ActorKind.PLAYER, ActorKind.BOSS, { rolling: true }),
		).toBe(BodyRule.HARD);
		expect(
			bodyRuleFor(ActorKind.PLAYER, ActorKind.DOG, { rolling: true }),
		).toBe(BodyRule.SOFT);
		expect(
			bodyRuleFor(ActorKind.ENEMY, ActorKind.PLAYER, { rolling: true }),
		).toBe(BodyRule.SOFT);
	});

	it('gives rodents, crows and deer an all-NONE row and column, and crowds a SOFT diagonal', () => {
		for (const kind of Object.values(ActorKind)) {
			for (const ambient of [
				ActorKind.RODENT,
				ActorKind.CROW,
				ActorKind.BAT,
				ActorKind.DEER,
			]) {
				expect(ACTOR_BLOCKS[ambient][kind]).toBe(BodyRule.NONE);
				expect(ACTOR_BLOCKS[kind][ambient]).toBe(BodyRule.NONE);
			}
		}
		expect(ACTOR_BLOCKS[ActorKind.ENEMY][ActorKind.ENEMY]).toBe(BodyRule.SOFT);
		expect(ACTOR_BLOCKS[ActorKind.DOG][ActorKind.DOG]).toBe(BodyRule.SOFT);
	});

	it('ranks mass boss > player > dog > enemy', () => {
		expect(ACTOR_MASS[ActorKind.BOSS]).toBeGreaterThan(
			ACTOR_MASS[ActorKind.PLAYER],
		);
		expect(ACTOR_MASS[ActorKind.PLAYER]).toBeGreaterThan(
			ACTOR_MASS[ActorKind.DOG],
		);
		expect(ACTOR_MASS[ActorKind.DOG]).toBeGreaterThan(
			ACTOR_MASS[ActorKind.ENEMY],
		);
		expect(SEPARATION.maxPushPerFrame).toBeLessThanOrEqual(MAX_RESOLVE_STEP);
	});
});

describe('CollisionWorld actor bodies', () => {
	const playerBox = { x: 0, y: 0, width: 12, height: 14 };

	it('bodiesFor(PLAYER) returns the boss only, rolling or not, and never the mover itself', () => {
		const world = worldWith([]);
		const boss = { x: 40, y: 0, width: 28, height: 30 };
		withBodies(world, ActorKind.PLAYER, [playerBox]);
		withBodies(world, ActorKind.ENEMY, [
			{ x: 20, y: 0, width: 12, height: 14 },
		]);
		withBodies(world, ActorKind.DOG, [{ x: 0, y: 20, width: 14, height: 10 }]);
		withBodies(world, ActorKind.BOSS, [boss]);
		const buf: AABB[] = [];
		// Pooled snapshots carry their owner, so compare the box fields rather than whole objects.
		expect(world.bodiesFor(ActorKind.PLAYER, playerBox, buf)).toMatchObject([
			boss,
		]);
		expect(
			world.bodiesFor(ActorKind.PLAYER, playerBox, buf, { rolling: true }),
		).toMatchObject([boss]);
		// And the boss, moving, is walled by the player's body alone.
		expect(world.bodiesFor(ActorKind.BOSS, boss, buf)).toMatchObject([
			playerBox,
		]);
		expect(
			world.bodiesFor(
				ActorKind.ENEMY,
				{ x: 20, y: 0, width: 12, height: 14 },
				buf,
			),
		).toEqual([]);
	});

	it('splits a soft push between two overlapping bodies in inverse-mass proportion', () => {
		const world = worldWith([]);
		const enemy = { x: 8, y: 0, width: 12, height: 14 }; // 4 px into the player on X
		withBodies(world, ActorKind.PLAYER, [playerBox]);
		withBodies(world, ActorKind.ENEMY, [enemy]);
		const onPlayer = world.separation(ActorKind.PLAYER, playerBox, playerBox, {
			x: 0,
			y: 0,
		});
		const onEnemy = world.separation(ActorKind.ENEMY, enemy, enemy, {
			x: 0,
			y: 0,
		});
		// Player mass 3, enemy mass 1: the enemy takes three quarters of the correction.
		expect(onPlayer.x).toBeLessThan(0);
		expect(onEnemy.x).toBeGreaterThan(0);
		expect(onEnemy.x / -onPlayer.x).toBeCloseTo(
			ACTOR_MASS[ActorKind.PLAYER] / ACTOR_MASS[ActorKind.ENEMY],
		);
		expect(onPlayer.x).toBeCloseTo(-4 * 0.25 * SEPARATION.strength);
		expect(onPlayer.y).toBe(0);
		// Rolling: the push on the player vanishes; the enemy still yields.
		expect(
			world.separation(
				ActorKind.PLAYER,
				playerBox,
				playerBox,
				{ x: 0, y: 0 },
				{ rolling: true },
			),
		).toEqual({ x: 0, y: 0 });
	});

	it("clamps the push to maxPushPerFrame and skips the mover's own body", () => {
		const world = worldWith([]);
		const a = { x: 0, y: 0, width: 24, height: 40 };
		const b = { x: 4, y: 0, width: 24, height: 40 }; // 20 px deep on X
		withBodies(world, ActorKind.ENEMY, [a, b]);
		const push = world.separation(ActorKind.ENEMY, a, a, { x: 0, y: 0 });
		expect(push.x).toBe(-SEPARATION.maxPushPerFrame);
		expect(push.y).toBe(0);
		// Two equal masses, equal and opposite.
		expect(world.separation(ActorKind.ENEMY, b, b, { x: 0, y: 0 })).toEqual({
			x: SEPARATION.maxPushPerFrame,
			y: 0,
		});
	});

	it("excludes the mover's own body by identity, so a mover that has stepped since refresh() is not pushed by its own snapshot", () => {
		// The body lists are a snapshot from refresh(); an actor that then steps no longer matches
		// its snapshot by value. A value-equality self test re-found that snapshot as a second
		// enemy pressed against the mover and shoved it 2 px along its heading every frame it
		// moved — six times a shambler's wander speed, and a facing flip on every wander arrival.
		const world = worldWith([]);
		const a = { x: 0, y: 0, width: 12, height: 14 };
		withBodies(world, ActorKind.ENEMY, [a]);
		const stepped = { x: a.x + 0.4, y: a.y, width: a.width, height: a.height };
		expect(
			world.separation(ActorKind.ENEMY, a, stepped, { x: 0, y: 0 }),
		).toEqual({ x: 0, y: 0 });
		expect(world.bodiesFor(ActorKind.ENEMY, a, [])).toEqual([]);
		// Two bodies at an identical box are still two bodies: each is pushed by the other.
		const twin = { x: 0, y: 0, width: 12, height: 14 };
		withBodies(world, ActorKind.ENEMY, [twin]);
		expect(world.separation(ActorKind.ENEMY, a, a, { x: 0, y: 0 }).x).not.toBe(
			0,
		);
	});

	it('a push that would enter a wall is zeroed by resolve', () => {
		const wallFace = { x: 12, y: -10, width: 16, height: 40 }; // flush against the player's right edge
		const world = worldWith([wallFace]);
		withBodies(world, ActorKind.ENEMY, [
			{ x: -8, y: 0, width: 12, height: 14 },
		]); // pushes the player +x
		const push = world.separation(ActorKind.PLAYER, playerBox, playerBox, {
			x: 0,
			y: 0,
		});
		expect(push.x).toBeGreaterThan(0);
		const hard = world.bodiesFor(ActorKind.PLAYER, playerBox, []);
		expect(
			world.resolve(playerBox, { x: push.x, y: push.y }, [], hard),
		).toEqual({ x: 0, y: 0 });
	});

	it('a player surrounded by six soft bodies still moves', () => {
		const world = worldWith([]);
		const p = { x: 20, y: 20, width: 12, height: 14 };
		withBodies(world, ActorKind.PLAYER, [p]);
		withBodies(world, ActorKind.ENEMY, [
			{ x: 10, y: 20, width: 12, height: 14 },
			{ x: 30, y: 20, width: 12, height: 14 },
			{ x: 20, y: 8, width: 12, height: 14 },
			{ x: 20, y: 32, width: 12, height: 14 },
			{ x: 10, y: 8, width: 12, height: 14 },
			{ x: 30, y: 32, width: 12, height: 14 },
		]);
		const velocity = { x: 2, y: 0 };
		const push = world.separation(ActorKind.PLAYER, p, p, { x: 0, y: 0 });
		velocity.x += push.x;
		velocity.y += push.y;
		const hard = world.bodiesFor(ActorKind.PLAYER, p, []);
		expect(hard).toEqual([]);
		const moved = world.resolve(p, velocity, [], hard);
		expect(moved.x).toBeGreaterThan(0);
		expect(Math.hypot(moved.x, moved.y)).toBeGreaterThan(1);
	});
});

/**
 * A CollisionWorld whose map is an open grid with no tile colliders, so only the dynamic
 * colliders registered on it can block a line.
 */
function openWorldWithDynamic(
	boxes: AABB[],
	width = 40,
	height = 40,
): CollisionWorld {
	const grid = new Uint8Array(width * height);
	const mapSystem = {
		getCollidersInRect(
			_c: MapChunk,
			_x: number,
			_y: number,
			_w: number,
			_h: number,
			out: AABB[],
		) {
			out.length = 0;
			return out;
		},
		getSolidGrid: () => grid,
		getProjectileSolidGrid: () => grid,
	} as unknown as MapSystem;
	const world = new CollisionWorld(mapSystem);
	world.setActiveChunk({ width, height } as MapChunk);
	world.registerColliderProvider('test', () => boxes);
	world.refresh();
	return world;
}

describe('segment tests pre-filtered by bounding box', () => {
	const onTheLine = { x: 100, y: 92, width: 16, height: 16 }; // straddles y=100 between x 50..200
	const besideTheLine = { x: 120, y: 104, width: 16, height: 16 }; // inside the segment's x-range, 4 px below
	const farAway = { x: 400, y: 400, width: 16, height: 16 };
	const ends = [50, 100, 200, 100] as const;

	it('isSegmentClear gives the same verdict as testing every collider', () => {
		expect(openWorldWithDynamic([farAway]).isSegmentClear(...ends)).toBe(true);
		expect(
			openWorldWithDynamic([besideTheLine, farAway]).isSegmentClear(...ends),
		).toBe(true);
		expect(
			openWorldWithDynamic([farAway, onTheLine]).isSegmentClear(...ends),
		).toBe(false);
		// Closed intervals: a box whose top edge is exactly on the line still blocks it, and so
		// does one whose left face sits exactly on the far endpoint.
		expect(
			openWorldWithDynamic([
				{ x: 120, y: 100, width: 16, height: 16 },
			]).isSegmentClear(...ends),
		).toBe(false);
		expect(
			openWorldWithDynamic([
				{ x: 200, y: 92, width: 16, height: 16 },
			]).isSegmentClear(...ends),
		).toBe(false);
	});

	it('hasLineOfSight with includeDynamic matches, hairline and swept', () => {
		const hairline = { includeDynamic: true };
		const swept = { includeDynamic: true, halfExtent: 4 };
		expect(
			openWorldWithDynamic([farAway]).hasLineOfSight(...ends, hairline),
		).toBe(true);
		expect(
			openWorldWithDynamic([onTheLine, farAway]).hasLineOfSight(
				...ends,
				hairline,
			),
		).toBe(false);
		// 4 px below a hairline: the ray threads past it, the 8 px grenade box does not.
		expect(
			openWorldWithDynamic([besideTheLine]).hasLineOfSight(...ends, hairline),
		).toBe(true);
		expect(
			openWorldWithDynamic([besideTheLine]).hasLineOfSight(...ends, swept),
		).toBe(false);
		// Without includeDynamic nothing dynamic blocks at all.
		expect(openWorldWithDynamic([onTheLine]).hasLineOfSight(...ends)).toBe(
			true,
		);
		// A collider just past the far end is still caught: the march overshoots by up to one step.
		expect(
			openWorldWithDynamic([
				{ x: 201, y: 92, width: 16, height: 16 },
			]).hasLineOfSight(...ends, hairline),
		).toBe(false);
	});
});
