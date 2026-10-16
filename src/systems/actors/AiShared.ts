/**
 * AiShared — the mechanics every pathing NPC system shares.
 *
 * Extractions of logic that EnemySystem, DogSystem and RodentSystem had each written
 * separately. They operate on the structural `PathAgent` / `AiActorAgent` shapes rather than
 * concrete entity classes, so `Enemy`, `Dog` and `Rodent` all participate without any of them
 * importing another.
 *
 * What lives here: route search and following, the wander leg, flee-route search and
 * following, a flyer's landing-spot pick, collision-resolved stepping with speed-scaled animation and footsteps, sprint
 * speed, heading jitter, stall detection, interval sounds, the alert icon, directional
 * animation, the camera cull, weighted type rolls, spawn placement, and debug-overlay
 * build/teardown.
 *
 * **Nothing here makes a behavioural decision.** Every helper returns an event or a result —
 * `WanderLegEvent.BLOCKED`, `FleeEvent.ARRIVED`, `RepathResult.UNREACHABLE` — and the owning
 * system decides what that *means*: the enemy drops to IDLE on a blocked leg, the dog pauses.
 * That boundary is what lets three systems share mechanics while remaining different animals.
 *
 * **No tuning numbers either.** Every threshold is read from a config block the caller passes
 * (`entities/actors/AiConfig.ts` declares the shapes; each `*_AI_CONFIG` holds an instance), so
 * changing how far a zombie wanders is a data edit in `EnemyTypes.ts`, never an edit here.
 *
 * Changing anything here changes the enemy, the dog, the rodent and the crow. Add a parameter
 * rather than special-casing one caller.
 */
import { findPath, SOLID_COMPONENT } from '../../components/Pathfinding';
import { PLAY_TESTING_SPAWN } from '../../RunMode';
import { Container, Graphics, Sprite } from 'pixi.js';
import { CollisionWorld } from '../../components/CollisionWorld';
import { AABB, Physics, Translation } from '../../components/Physics';
import type { ActorKind } from '../../entities/actors/ActorCollision';
import {
	ALERT_ICON_COOLDOWN,
	ALERT_ICON_VISIBLE_DURATION,
	debugRuntime,
	TILE_SIZE,
} from '../../constants';
import {
	animationRow,
	applyDirectionalMirror,
	Direction,
	facing8FromAngle,
	facingFromVelocity,
} from '../../entities/Direction';
import { HeadingJitter, PathStatus, PathStep } from '../../entities/Entity';
import {
	randomInRange,
	rollWithPersonality,
	type FleeConfig,
	type FleeSearchConfig,
	type GaitConfig,
	type PathingConfig,
	type Range,
	type WanderConfig,
} from '../../entities/actors/AiConfig';
import type { SprintConfig, StaminaPool } from '../../entities/traits/Stamina';
import { positionAlertIcon } from '../feedback/AlertIcon';
import { AnimationSystem } from '../render/AnimationSystem';
import { MapChunk, MapSystem } from '../world/MapSystem';
import { simRandom } from '../../Rng';
import { player } from '../../entities/actors/Player';
import { biomeAllowsSpawnTable } from '../../content/biomes';
import type { SpawnMoment } from '../../content/spawnTables';
import { isSleepTime } from '../../entities/world/SleepRegistry';
import { weatherRuntime } from '../../entities/world/Weather';
import { globalStore } from '../../state/globalStore';

/**
 * Minimum surface a pathing NPC must expose to use these helpers. `Enemy`, `Dog` and `Rodent`
 * all satisfy it structurally.
 */
export interface PathAgent {
	x: number;
	y: number;
	readonly centerX: number;
	readonly centerY: number;
	hitboxW: number;
	hitboxH: number;
	path: PathStep[] | null;
}

/** Anything that can play a sound at a world position — `SoundSystem`, or a test stub. */
export interface PositionalSoundPlayer {
	playAt: (
		sound: string,
		x: number,
		y: number,
		pitchVariation?: number,
	) => void;
}

// ---------------------------------------------------------------------------------------
// Route search
// ---------------------------------------------------------------------------------------

/**
 * Builds the `isSolid` predicate A* needs for a chunk: static solid tiles plus one
 * blocked tile per dynamic collider (interactables, placed objects), so routes bend
 * around crates and fences the same way they bend around walls.
 */
export function buildIsSolid(
	mapSystem: MapSystem,
	chunk: MapChunk,
	colliders: readonly AABB[],
): (col: number, row: number) => boolean {
	const solidGrid = mapSystem.getSolidGrid(chunk);
	const gridWidth = chunk.width;
	const blockedTiles = new Set<number>();
	for (const c of colliders) {
		blockedTiles.add(
			Math.floor(c.y / TILE_SIZE) * gridWidth + Math.floor(c.x / TILE_SIZE),
		);
	}
	return (col: number, row: number) =>
		solidGrid[row * gridWidth + col] === 1 ||
		blockedTiles.has(row * gridWidth + col);
}

/** Component id of a tile, or `SOLID_COMPONENT` for one that is solid or off the grid. */
function componentAt(
	grid: Int32Array,
	width: number,
	col: number,
	row: number,
): number {
	const height = grid.length / width;
	if (col < 0 || col >= width || row < 0 || row >= height)
		return SOLID_COMPONENT;
	return grid[row * width + col];
}

/**
 * Whether two tiles are *known* to lie in different walkable regions. Only a verdict when both
 * sides are open cells of the static grid: an agent standing in a cell the grid calls solid (the
 * open half of a tile with a sub-tile collider) still has to be allowed to search, as it always
 * was, and a solid goal is refused by `findPath` itself on its first line.
 */
function crossComponent(
	grid: Int32Array,
	width: number,
	col1: number,
	row1: number,
	col2: number,
	row2: number,
): boolean {
	const a = componentAt(grid, width, col1, row1);
	const b = componentAt(grid, width, col2, row2);
	return a !== SOLID_COMPONENT && b !== SOLID_COMPONENT && a !== b;
}

/**
 * A* from the agent's tile to the tile under a world point, with the two guards every actor
 * route search needs: a goal in another connected region is refused before any search runs
 * (that search would flood the whole region proving the obvious), and the search itself is
 * capped at `maxExpansions`. Null means "no route for now" — the caller's `repathIfDue` turns
 * that into a back-off.
 */
export function findRoute(
	agent: PathAgent,
	goalX: number,
	goalY: number,
	chunk: MapChunk,
	componentGrid: Int32Array,
	isSolid: (col: number, row: number) => boolean,
	maxExpansions: number,
): PathStep[] | null {
	const startCol = Math.floor(agent.centerX / TILE_SIZE);
	const startRow = Math.floor(agent.centerY / TILE_SIZE);
	const goalCol = Math.floor(goalX / TILE_SIZE);
	const goalRow = Math.floor(goalY / TILE_SIZE);
	if (
		crossComponent(
			componentGrid,
			chunk.width,
			startCol,
			startRow,
			goalCol,
			goalRow,
		)
	)
		return null;
	return findPath(
		startCol,
		startRow,
		goalCol,
		goalRow,
		chunk.width,
		chunk.height,
		isSolid,
		{ maxExpansions },
	);
}

/**
 * Picks and paths to an escape tile: samples angles in a cone pointing away from
 * (`awayFromX`, `awayFromY`) — straight-back first, then progressively wider — at the full
 * flee distance then shorter fallbacks, and returns the first route A* can actually find.
 *
 * Candidates in another connected region are skipped before searching: each of those used to
 * be a full flood, and a cornered agent tried up to 28 of them per pick. With `playable`
 * (`MapSystem.getPlayableMask`), so is any candidate outside it — an agent never flees out of
 * the map through a forest opening.
 */
export function pickFleeRoute(
	agent: PathAgent,
	chunk: MapChunk,
	isSolid: (col: number, row: number) => boolean,
	componentGrid: Int32Array,
	awayFromX: number,
	awayFromY: number,
	search: FleeSearchConfig,
	maxExpansions: number,
	playable?: Uint8Array,
): PathStep[] | null {
	const awayAngle = Math.atan2(
		agent.centerY - awayFromY,
		agent.centerX - awayFromX,
	);
	const startCol = Math.floor(agent.centerX / TILE_SIZE);
	const startRow = Math.floor(agent.centerY / TILE_SIZE);
	// Break ties between the mirrored samples so agents don't all veer the same way.
	const flip = simRandom() < 0.5 ? 1 : -1;

	for (const distScale of search.distanceFallbacks) {
		const dist = search.distanceTiles * distScale;
		for (const sample of search.angleSamples) {
			const angle = awayAngle + sample * flip * search.coneHalfAngle;
			const col = Math.round(startCol + Math.cos(angle) * dist);
			const row = Math.round(startRow + Math.sin(angle) * dist);
			if (col < 0 || col >= chunk.width || row < 0 || row >= chunk.height)
				continue;
			if (isSolid(col, row)) continue;
			if (playable && !playable[row * chunk.width + col]) continue;
			if (
				crossComponent(componentGrid, chunk.width, startCol, startRow, col, row)
			)
				continue;
			const path = findPath(
				startCol,
				startRow,
				col,
				row,
				chunk.width,
				chunk.height,
				isSolid,
				{ maxExpansions },
			);
			if (path && path.length > 0) return path;
		}
	}
	return null;
}

// ---------------------------------------------------------------------------------------
// Movement
// ---------------------------------------------------------------------------------------

/**
 * Applies a velocity to an agent, resolving against the whole world — static tiles in the
 * swept box plus every dynamic obstacle. `buf` is the caller's reused scratch array, which
 * keeps this allocation-free on the hot path.
 *
 * `bodies` are the actor bodies solid to *this* mover — which bodies block whom is the
 * caller's rule, not this helper's.
 */
export function moveWithCollision(
	agent: PathAgent,
	vx: number,
	vy: number,
	collisionWorld: CollisionWorld,
	buf: AABB[],
	bodies?: readonly AABB[],
) {
	const box: AABB = {
		x: agent.x,
		y: agent.y,
		width: agent.hitboxW,
		height: agent.hitboxH,
	};
	const resolved = collisionWorld.resolve(
		box,
		{ x: vx, y: vy },
		buf,
		bodies,
		true,
	);
	agent.x += resolved.x;
	agent.y += resolved.y;
}

/**
 * Facing helpers now live in `entities/Direction.ts` alongside the enum, since the
 * player needs them too and it is not an AI agent. Re-exported here so the AI systems
 * can keep taking all their movement helpers from one import.
 */
export {
	applyDirectionalMirror,
	facingFromVelocity,
} from '../../entities/Direction';

/**
 * Seconds per frame that plays a gait's sheet at the cadence `speedPx` calls for. A sheet drawn
 * for 1.6 tiles/s shown while moving at 0.8 holds each frame twice as long, so the feet keep
 * pace with the ground. Undefined (the global cadence) when not moving at all.
 */
export function gaitFrameDuration(
	gait: GaitConfig,
	speedPx: number,
): number | undefined {
	if (speedPx <= 0) return undefined;
	return gait.frameDuration * ((gait.speed * TILE_SIZE) / speedPx);
}

/** Everything one frame of stepping needs besides the heading and speed. */
export interface StepOptions {
	collisionWorld: CollisionWorld;
	/** The caller's reused tile-collider scratch buffer. */
	buf: AABB[];
	/** Actor bodies solid to this mover this frame — the caller's rule. */
	bodies?: readonly AABB[];
	animationSystem: AnimationSystem;
	/** Animation-set prefix for this agent's sheets (`enemy_shambler_`, `dog_stray_tamed_`). */
	setPrefix: string;
	/** Movement animation to play (`run`, `walk`). */
	animation: string;
	/** How that animation was authored, so its cadence tracks `speedPx`. */
	gait: GaitConfig;
	walkSound: string | null;
	walkSoundInterval: number;
	soundSystem: PositionalSoundPlayer;
	/** Face the nearest of eight directions rather than four — only for a type with diagonal art. */
	eightWay?: boolean;
}

/**
 * One frame of movement along a unit heading: face it, move with collision, play the gait at
 * a speed-scaled cadence, tick the footstep. Returns the pixels actually covered, which is how
 * a caller tells a step that landed from one that walked into something.
 *
 * The dog and the rodent each had this as a `step()`; the enemy inlined the four calls in five
 * places and never scaled its cadence, so a sprinting sprinter skated and a half-speed wander
 * moonwalked. `opts` is meant to be a reused object the caller mutates per call, not a literal
 * allocated per frame.
 */
export function stepAgent(
	agent: AiActorAgent & { id: string },
	nx: number,
	ny: number,
	speedPx: number,
	dt: number,
	opts: StepOptions,
): number {
	agent.direction = opts.eightWay
		? facing8FromAngle(nx, ny)
		: facingFromVelocity(nx, ny);
	const fromX = agent.x;
	const fromY = agent.y;
	moveWithCollision(
		agent,
		nx * speedPx * dt,
		ny * speedPx * dt,
		opts.collisionWorld,
		opts.buf,
		opts.bodies,
	);
	playDirectionalAnimation(
		opts.animationSystem,
		agent,
		opts.setPrefix,
		opts.animation,
		dt,
		gaitFrameDuration(opts.gait, speedPx),
	);
	tickWalkSound(
		agent,
		dt,
		opts.walkSound,
		opts.walkSoundInterval,
		opts.soundSystem,
	);
	return Math.hypot(agent.x - fromX, agent.y - fromY);
}

/**
 * Movement speed for one frame of committed pursuit, sprinting if the type declares a `sprint`
 * and has the breath for it — and **draining the pool as a side effect**, so call it exactly
 * once per frame in which the agent actually moves, after any arrival early-return: an agent
 * standing at its stand-off distance is not running and must not be charged for it.
 *
 * Walking pace still bills `movementDrainPerSecond` through `upkeep`, which can wear a type
 * down but never stagger it. A type with no sprint or no pool gets `base` and pays nothing.
 * `base` is the caller's: the enemy folds its speed buff in, the dog passes its plain speed.
 */
export function sprintSpeed(
	stamina: StaminaPool | null,
	sprint: SprintConfig | undefined,
	base: number,
	dt: number,
): number {
	if (!sprint || !stamina || !stamina.canExert) {
		stamina?.upkeep(dt);
		return base;
	}
	stamina.drain(sprint.drainPerSecond * dt);
	return base * sprint.speedMultiplier;
}

/**
 * Whether an agent could walk a straight line to a point without meeting geometry or any of
 * `bodies` — the gate for closing a gap directly when no route is held. An actor whose last
 * search found no route must not steer straight at its goal through whatever is in the way: it
 * grinds there until the next search, and against a body it can't pass it never arrives.
 */
export function canSteerDirect(
	agent: PathAgent,
	toX: number,
	toY: number,
	collisionWorld: CollisionWorld,
	bodies?: readonly AABB[],
): boolean {
	if (!collisionWorld.isSegmentClear(agent.centerX, agent.centerY, toX, toY))
		return false;
	for (const blocker of collisionWorld.actorBlockers) {
		if (
			Physics.segmentIntersects(agent.centerX, agent.centerY, toX, toY, blocker)
		)
			return false;
	}
	if (bodies) {
		for (const body of bodies) {
			if (
				Physics.segmentIntersects(agent.centerX, agent.centerY, toX, toY, body)
			)
				return false;
		}
	}
	return true;
}

// ---------------------------------------------------------------------------------------
// Actor bodies
// ---------------------------------------------------------------------------------------

/** The four numbers a contact test needs; `Entity` and `player` both have them. */
export interface Body {
	readonly centerX: number;
	readonly centerY: number;
	readonly hitboxW: number;
	readonly hitboxH: number;
}

/**
 * The daylight between two bodies, in pixels: the larger of the two per-axis gaps between their
 * hitbox edges. Zero when they touch, negative while they overlap (by the shallower axis's depth).
 *
 * This is the test for "has this body arrived against that one". A centre-to-centre distance can't
 * express it — a 12x14 zombie touches a 14x10 player at 13 px face-on and at 17.7 px corner to
 * corner — and a tolerance tight enough for the face-on case parks the enemy *inside* the player
 * whenever it comes in at an angle. Negative counts as arrived too, so a body the soft separation
 * is still easing out of an overlap doesn't step back in and fight it.
 */
export function contactGap(a: Body, b: Body): number {
	const gapX = Math.abs(a.centerX - b.centerX) - (a.hitboxW + b.hitboxW) / 2;
	const gapY = Math.abs(a.centerY - b.centerY) - (a.hitboxH + b.hitboxH) / 2;
	return Math.max(gapX, gapY);
}

/**
 * The scratch one system needs to apply the actor body rules (`entities/actors/ActorCollision.ts`)
 * without allocating: the mover's own box, the HARD bodies `CollisionWorld.bodiesFor` fills and
 * the SOFT push `CollisionWorld.separation` fills. One per system, rewritten per actor per frame.
 */
export interface BodyScratch {
	box: AABB;
	hard: AABB[];
	push: Translation;
}

export function createBodyScratch(): BodyScratch {
	return {
		box: { x: 0, y: 0, width: 0, height: 0 },
		hard: [],
		push: { x: 0, y: 0 },
	};
}

/** Writes the agent's current hitbox into `scratch.box` and returns it. */
function agentBox(agent: PathAgent, scratch: BodyScratch): AABB {
	const box = scratch.box;
	box.x = agent.x;
	box.y = agent.y;
	box.width = agent.hitboxW;
	box.height = agent.hitboxH;
	return box;
}

/**
 * The actor bodies solid to this agent this frame — `bodiesFor` for its kind, in the reused
 * scratch. What `stepAgent` resolves against (`StepOptions.bodies`) and what `canSteerDirect`
 * refuses to steer through. Valid until the next `refresh()`.
 */
export function hardBodiesFor(
	agent: PathAgent,
	kind: ActorKind,
	world: CollisionWorld,
	scratch: BodyScratch,
): readonly AABB[] {
	return world.bodiesFor(kind, agent, scratch.hard);
}

/**
 * Applies this frame's soft-separation push to an agent overlapping another body, through
 * `resolve` so it obeys walls and the agent's HARD bodies like any other movement. A no-op — two
 * overlap passes and nothing else — for the overwhelmingly common agent that overlaps nothing.
 *
 * Deliberately **separate from `stepAgent`, and called once per agent per frame whatever it is
 * doing**, rather than folded into the step velocity: the bodies that most need prising apart are
 * the ones that have *stopped* — a horde parked at contact around the player, a dog parked on its
 * target — and those don't step. Folding the push into the step would leave exactly the stacked
 * sprites it exists to remove. The cost of a second `resolve` is paid only while actually
 * overlapping, which is a few frames.
 */
export function separateFromBodies(
	agent: PathAgent,
	kind: ActorKind,
	world: CollisionWorld,
	buf: AABB[],
	scratch: BodyScratch,
): void {
	const box = agentBox(agent, scratch);
	const push = world.separation(kind, agent, box, scratch.push);
	if (push.x === 0 && push.y === 0) return;
	const hard = world.bodiesFor(kind, agent, scratch.hard);
	const moved = world.resolve(box, push, buf, hard, true);
	agent.x += moved.x;
	agent.y += moved.y;
}

// ---------------------------------------------------------------------------------------
// Spawn placement
// ---------------------------------------------------------------------------------------

/** The player's centre, world px: where `spawnFieldFor` looks on a streamed map. */
export const playerCenter = () => ({ x: player.centerX, y: player.centerY });

/** Tiles each side of `around` that a streamed chunk's open tiles are listed for. */
const SPAWN_WINDOW_TILES = 40;

/**
 * Every walkable tile of the chunk's playable area (`MapSystem.getPlayableMask` — never past a
 * forest opening's trigger), excluding tiles occupied by interactables. The streamed overworld is far
 * too big to list whole, so there it is the tiles within SPAWN_WINDOW_TILES of `around` (world px), which
 * is also all a spawn ever wants: near the player.
 */
export function getOpenTiles(
	mapSystem: MapSystem,
	chunk: MapChunk,
	around: { x: number; y: number },
): PathStep[] {
	const open: PathStep[] = [];
	const { width, height } = chunk;
	let [minCol, maxCol, minRow, maxRow] = [0, width - 1, 0, height - 1];
	if (chunk.streamed) {
		const col = Math.floor(around.x / TILE_SIZE);
		const row = Math.floor(around.y / TILE_SIZE);
		minCol = Math.max(0, col - SPAWN_WINDOW_TILES);
		maxCol = Math.min(width - 1, col + SPAWN_WINDOW_TILES);
		minRow = Math.max(0, row - SPAWN_WINDOW_TILES);
		maxRow = Math.min(height - 1, row + SPAWN_WINDOW_TILES);
	}
	const playable = mapSystem.getPlayableMask(chunk);

	const occupied = new Set<number>();
	if (chunk.interactables) {
		for (const obj of chunk.interactables) {
			for (let dy = 0; dy < (obj.height ?? 1); dy++) {
				for (let dx = 0; dx < (obj.width ?? 1); dx++)
					occupied.add((obj.y + dy) * width + obj.x + dx);
			}
		}
	}

	for (let row = minRow; row <= maxRow; row++) {
		for (let col = minCol; col <= maxCol; col++) {
			const idx = row * width + col;
			if (occupied.has(idx) || !playable[idx]) continue;
			let solid = false;
			for (const layer of chunk.layers) {
				if (layer.data[idx] && mapSystem.isTileSolid(layer.data[idx])) {
					solid = true;
					break;
				}
			}
			if (!solid) open.push({ col, row });
		}
	}
	return open;
}

/**
 * Top-left corner that centres a hitbox of the given size inside a tile.
 *
 * Spawning at the raw tile origin leaves the hitbox flush against the tile's top-left edge,
 * a pixel from the neighbouring tile's collider. Centring buys clearance on all four sides,
 * which matters more the smaller the body.
 *
 * It only supplies the *position*. The clearance test itself is `CollisionWorld.isBoxClear`,
 * and a small body still needs it — see that method for why a tile-solidity test isn't enough.
 */
export function tileCenteredSpawnPosition(
	col: number,
	row: number,
	hitboxW: number,
	hitboxH: number,
): { x: number; y: number } {
	return {
		x: col * TILE_SIZE + (TILE_SIZE - hitboxW) / 2,
		y: row * TILE_SIZE + (TILE_SIZE - hitboxH) / 2,
	};
}

/** Fisher-Yates shuffle on a copy, used to randomise spawn-tile pick order. */
export function shuffled<T>(items: readonly T[]): T[] {
	const out = items.slice();
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(simRandom() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/**
 * What `pickSpawnPositions` needs to know about a chunk, as plain data so a test can build one
 * from an ASCII map. `spawnFieldFor` assembles it from the live systems.
 */
export interface SpawnField {
	width: number;
	height: number;
	openTiles: readonly PathStep[];
	/** `MapSystem.getComponentGrid` — walking regions over static solidity. */
	componentGrid: Int32Array;
	/** The clearance test a body must pass, static and dynamic obstacles both. */
	isBoxClear: (box: AABB) => boolean;
}

export function spawnFieldFor(
	mapSystem: MapSystem,
	collisionWorld: CollisionWorld,
	chunk: MapChunk,
	around: { x: number; y: number },
): SpawnField {
	return {
		width: chunk.width,
		height: chunk.height,
		openTiles: getOpenTiles(mapSystem, chunk, around),
		componentGrid: mapSystem.getComponentGrid(chunk),
		isBoxClear: (box) => collisionWorld.isBoxClear(box, true),
	};
}

/**
 * `spawnFieldFor`, held to the tiles whose biome lists `tableId` in its `spawnTables`
 * (`content/data/biomes/`): how every ambient system honours the biome's list. Only the streamed
 * overworld has biomes; a room's field is returned whole, as a room allows every table.
 */
export function tableSpawnFieldFor(
	mapSystem: MapSystem,
	collisionWorld: CollisionWorld,
	chunk: MapChunk,
	around: { x: number; y: number },
	tableId: string,
): SpawnField {
	const field = spawnFieldFor(mapSystem, collisionWorld, chunk, around);
	if (!chunk.streamed) return field;
	return {
		...field,
		openTiles: field.openTiles.filter((t) =>
			biomeAllowsSpawnTable(mapSystem.overworld.biomeAt(t.col, t.row), tableId),
		),
	};
}

/** The time of day and the weather a spawn table's `phases` / `weather` read now (`spawnTableActive`). */
export function spawnMoment(): SpawnMoment {
	return {
		night: isSleepTime(globalStore.getState().timeOfDay),
		weather: weatherRuntime.here,
	};
}

/**
 * The walking region a world point is in: its own tile's, or failing that (a cell the static grid
 * calls solid, because of a sub-tile collider) the first open neighbour's. `SOLID_COMPONENT`
 * when nothing nearby is open.
 */
export function componentNear(
	field: Pick<SpawnField, 'width' | 'componentGrid'>,
	x: number,
	y: number,
): number {
	const col = Math.floor(x / TILE_SIZE);
	const row = Math.floor(y / TILE_SIZE);
	for (const [dc, dr] of [
		[0, 0],
		[0, -1],
		[1, 0],
		[0, 1],
		[-1, 0],
	]) {
		const id = componentAt(
			field.componentGrid,
			field.width,
			col + dc,
			row + dr,
		);
		if (id !== SOLID_COMPONENT) return id;
	}
	return SOLID_COMPONENT;
}

/**
 * Chooses up to `count` tile-centred positions to spawn bodies at: open tiles in the same
 * walking region as `origin` (the player), outside `safetyRadiusTiles` of it on both axes,
 * shuffled, and each passing the field's clearance test for the body that will stand there.
 *
 * Returns fewer than `count` when the pool runs out — a short wave, never a wedged spawn.
 * `maxRadiusTiles` keeps spawns within that many tiles of `origin` when any such tile exists.
 * `hitboxFor(i)` is the body of the i-th result, so a caller that rolls types before placing
 * (the dog, the rodent) tests the box of the one actually placed.
 *
 * Three spawners had this loop, and only two of them tested clearance: wave enemies were put
 * at the raw tile origin, which is exactly the placement AGENTS.md → Collision says wedges a
 * body next to a sub-tile collider. The region filter is new to all three — roughly half the
 * starting map's open tiles lie across the river from the spawn, and an enemy there can never
 * arrive, only cost a flooding search every time it notices the player.
 */
export function pickSpawnPositions(
	field: SpawnField,
	origin: { x: number; y: number },
	count: number,
	safetyRadiusTiles: number,
	hitboxFor: (i: number) => { hitboxW: number; hitboxH: number },
	maxRadiusTiles = Infinity,
): { x: number; y: number }[] {
	const placed: { x: number; y: number }[] = [];
	if (count <= 0 || field.openTiles.length === 0) return placed;

	const originCol = Math.floor(origin.x / TILE_SIZE);
	const originRow = Math.floor(origin.y / TILE_SIZE);
	const region = componentNear(field, origin.x, origin.y);
	const reachable =
		region === SOLID_COMPONENT
			? field.openTiles
			: field.openTiles.filter(
					(t) =>
						componentAt(field.componentGrid, field.width, t.col, t.row) ===
						region,
				);
	const isSafe = (t: PathStep) =>
		Math.abs(t.col - originCol) > safetyRadiusTiles ||
		Math.abs(t.row - originRow) > safetyRadiusTiles;
	const isNear = (t: PathStep) =>
		Math.abs(t.col - originCol) <= maxRadiusTiles &&
		Math.abs(t.row - originRow) <= maxRadiusTiles;

	// Prefer reachable-and-safe-and-near; on a map with nowhere that is all three, degrade one
	// rule at a time rather than silently skipping the spawn.
	let pool: readonly PathStep[] = reachable.filter(
		(t) => isSafe(t) && isNear(t),
	);
	if (pool.length === 0) pool = reachable.filter(isSafe);
	if (pool.length === 0) pool = reachable;
	if (pool.length === 0) pool = field.openTiles.filter(isSafe);
	if (pool.length === 0) pool = field.openTiles;

	// A tile that rejects one body stays in the pool: a smaller body placed later may still fit.
	const candidates = shuffled(pool);
	while (placed.length < count) {
		const { hitboxW, hitboxH } = hitboxFor(placed.length);
		let found = -1;
		let pos = { x: 0, y: 0 };
		for (let i = 0; i < candidates.length; i++) {
			const tile = candidates[i];
			pos = tileCenteredSpawnPosition(tile.col, tile.row, hitboxW, hitboxH);
			if (
				field.isBoxClear({
					x: pos.x,
					y: pos.y,
					width: hitboxW,
					height: hitboxH,
				})
			) {
				found = i;
				break;
			}
		}
		if (found < 0) break;
		candidates.splice(found, 1);
		placed.push(pos);
	}
	return placed;
}

/**
 * What `pickLandingSpot` needs to know about a chunk — `SpawnField` minus the open-tile list
 * (a flyer samples points rather than enumerating tiles), plus a ground test.
 */
export interface LandingField {
	width: number;
	height: number;
	/** `MapSystem.getComponentGrid` — walking regions over static solidity. */
	componentGrid: Int32Array;
	/** The clearance test a body must pass, static and dynamic obstacles both. */
	isBoxClear: (box: AABB) => boolean;
	/**
	 * Whether a tile has ground drawn on it. The static grid calls an empty cell open, and past a
	 * map's grass margin every cell is empty — a body set down there would stand on the void.
	 */
	hasGround: (col: number, row: number) => boolean;
}

export interface LandingSearch {
	/** [min, max] tiles from the flyer's centre to the spot's. */
	legTiles: Range;
	/** Random samples tried before giving up. */
	attempts: number;
	/** Aim the samples along this heading (radians, y-down) — absent means any direction. */
	heading?: number;
	/** Half-angle (radians) of the cone around `heading`. Ignored without a heading. */
	coneHalfAngle?: number;
	/**
	 * Walking region (`componentNear`) every tile under the spot must belong to — the player's,
	 * so a bird never settles somewhere the player could never reach or see it from.
	 * `SOLID_COMPONENT` lifts the rule.
	 */
	region: number;
	/** A point the spot's centre must stay clear of — the player, so it doesn't land beside them. */
	avoid?: { x: number; y: number; radiusPx: number };
	/**
	 * A flyer that perches *against* something (a bat hanging off a wall, a tree, a crate) rather
	 * than on open ground: each sample is slid up to this many px in each of the four directions
	 * until it is flush against a collider (`flushAgainstSolid`), and a sample with nothing that
	 * close is rejected. Absent means open ground will do.
	 */
	perchReachPx?: number;
	/** The slide directions `perchReachPx` may use; absent means all four. See `PerchSlide`. */
	perchSlides?: readonly PerchSlide[];
	/** How far the solid it leans on must extend beyond the contact (`perchDepthOk`); absent means any depth. */
	perchDepthPx?: number;
	/**
	 * The straight flight from the flyer to the spot must be clear of colliders along its whole
	 * length (`isFlightClear`), for a flyer that is indoors under a ceiling and can't pass over a
	 * wall. Absent means nothing is in the way of something airborne.
	 */
	flightClear?: boolean;
}

/**
 * A random spot a flying body can come down on, as the body's top-left corner, or null when no
 * sample qualified.
 *
 * The flyer's counterpart of `pickClearWanderTarget`: it has no line-of-sight test because
 * nothing between here and there is in the way of something airborne, and every rule is about
 * the spot itself instead — on the map, every tile under the box grounded and in `region`,
 * outside `avoid`, and the box clear of colliders (dynamic ones included, so not on a crate).
 * With `perchReachPx` the sample is first slid flush against a collider, and the rules apply there.
 * With `flightClear` the straight line there must be free of colliders too.
 */
export function pickLandingSpot(
	field: LandingField,
	from: { x: number; y: number },
	body: { hitboxW: number; hitboxH: number },
	search: LandingSearch,
): { x: number; y: number } | null {
	const mapW = field.width * TILE_SIZE;
	const mapH = field.height * TILE_SIZE;
	for (let attempt = 0; attempt < search.attempts; attempt++) {
		const angle =
			search.heading === undefined
				? simRandom() * Math.PI * 2
				: search.heading + (simRandom() * 2 - 1) * (search.coneHalfAngle ?? 0);
		const dist = randomInRange(search.legTiles) * TILE_SIZE;
		const cx = from.x + Math.cos(angle) * dist;
		const cy = from.y + Math.sin(angle) * dist;
		const sampled: AABB = {
			x: cx - body.hitboxW / 2,
			y: cy - body.hitboxH / 2,
			width: body.hitboxW,
			height: body.hitboxH,
		};
		const box =
			search.perchReachPx === undefined
				? sampled
				: flushAgainstSolid(
						field,
						sampled,
						search.perchReachPx,
						search.perchSlides,
						search.perchDepthPx,
					);
		if (!box) continue;
		// Off-map positions have no colliders and would read as "clear".
		if (
			box.x < 0 ||
			box.y < 0 ||
			box.x + box.width > mapW ||
			box.y + box.height > mapH
		)
			continue;
		if (
			search.avoid &&
			Math.hypot(
				box.x + box.width / 2 - search.avoid.x,
				box.y + box.height / 2 - search.avoid.y,
			) < search.avoid.radiusPx
		)
			continue;
		if (!isGroundedIn(field, box, search.region)) continue;
		if (!field.isBoxClear(box)) continue;
		if (search.flightClear && !isFlightClear(field, from, box)) continue;
		return { x: box.x, y: box.y };
	}
	return null;
}

/** Px between the boxes `isFlightClear` tests along a flight; under the thinnest hitbox, so no wall is stepped over. */
const FLIGHT_STEP_PX = 3;

/**
 * Whether a body flying in a straight line from centre `from` to the box `to` (its end position)
 * never overlaps a collider: its box, the size of `to`, is tested every `FLIGHT_STEP_PX` along the way.
 */
export function isFlightClear(
	field: Pick<LandingField, 'isBoxClear'>,
	from: { x: number; y: number },
	to: AABB,
): boolean {
	const x0 = from.x - to.width / 2;
	const y0 = from.y - to.height / 2;
	const steps = Math.ceil(Math.hypot(to.x - x0, to.y - y0) / FLIGHT_STEP_PX);
	for (let i = 1; i < steps; i++) {
		const t = i / steps;
		if (
			!field.isBoxClear({
				x: x0 + (to.x - x0) * t,
				y: y0 + (to.y - y0) * t,
				width: to.width,
				height: to.height,
			})
		)
			return false;
	}
	return true;
}

/**
 * A 1 px step `flushAgainstSolid` slides along, as [dx, dy] (y-down). The step names the solid's
 * face that ends up touched, from the other side: sliding up the screen ([0, -1]) meets a solid's
 * south face, sliding down ([0, 1]) its north face.
 */
export type PerchSlide = readonly [number, number];
export const ALL_PERCH_SLIDES: readonly PerchSlide[] = [
	[0, -1],
	[1, 0],
	[0, 1],
	[-1, 0],
];

/**
 * `box` slid in a straight line (the `slides` tried in random order) until the next 1 px
 * would put it inside a collider, or null when no collider is within `reachPx` along any of `slides`
 * or `box` itself isn't clear. The result is clear and touches a collider on the side it slid to,
 * which is `depthPx` deep there (`perchDepthOk`).
 */
export function flushAgainstSolid(
	field: Pick<LandingField, 'isBoxClear'>,
	box: AABB,
	reachPx: number,
	slides: readonly PerchSlide[] = ALL_PERCH_SLIDES,
	depthPx = 0,
): AABB | null {
	if (!field.isBoxClear(box)) return null;
	const first = Math.floor(simRandom() * slides.length);
	for (let i = 0; i < slides.length; i++) {
		const [dx, dy] = slides[(first + i) % slides.length];
		for (let d = 1; d <= reachPx; d++) {
			if (!field.isBoxClear({ ...box, x: box.x + dx * d, y: box.y + dy * d })) {
				const flush = {
					...box,
					x: box.x + dx * (d - 1),
					y: box.y + dy * (d - 1),
				};
				// Too shallow a ledge to hang off (a sliver at a wall's edge): try the next direction.
				if (perchDepthOk(field, flush, [dx, dy], depthPx)) return flush;
				break;
			}
		}
	}
	return null;
}

/** Whether a clear box has a collider 1 px off one of `slides`' sides, `depthPx` deep — still perched against it. */
export function touchesSolid(
	field: Pick<LandingField, 'isBoxClear'>,
	box: AABB,
	slides: readonly PerchSlide[] = ALL_PERCH_SLIDES,
	depthPx = 0,
): boolean {
	return slides.some(
		(slide) =>
			!field.isBoxClear({ ...box, x: box.x + slide[0], y: box.y + slide[1] }) &&
			perchDepthOk(field, box, slide, depthPx),
	);
}

/**
 * Whether the solid a box touches on its `slide` side keeps going for `depthPx` beyond the contact,
 * across the side's width: probed at the near edge and `depthPx` out, at both ends and the middle of
 * the side. A box hanging under a wall must have 8 px of wall above its top, not the wall's last pixel.
 */
export function perchDepthOk(
	field: Pick<LandingField, 'isBoxClear'>,
	box: AABB,
	slide: PerchSlide,
	depthPx: number,
): boolean {
	if (depthPx <= 0) return true;
	const [dx, dy] = slide;
	for (const t of [0, 0.5, 1]) {
		for (const d of [1, depthPx]) {
			const x =
				dx === 0
					? box.x + t * (box.width - 1)
					: dx > 0
						? box.x + box.width - 1 + d
						: box.x - d;
			const y =
				dy === 0
					? box.y + t * (box.height - 1)
					: dy > 0
						? box.y + box.height - 1 + d
						: box.y - d;
			if (
				field.isBoxClear({
					x: Math.floor(x),
					y: Math.floor(y),
					width: 1,
					height: 1,
				})
			)
				return false;
		}
	}
	return true;
}

/** Every tile a box touches has ground and, unless `region` is `SOLID_COMPONENT`, lies in it. */
function isGroundedIn(field: LandingField, box: AABB, region: number): boolean {
	const col0 = Math.floor(box.x / TILE_SIZE);
	const row0 = Math.floor(box.y / TILE_SIZE);
	const col1 = Math.floor((box.x + box.width - 1) / TILE_SIZE);
	const row1 = Math.floor((box.y + box.height - 1) / TILE_SIZE);
	for (let row = row0; row <= row1; row++) {
		for (let col = col0; col <= col1; col++) {
			if (!field.hasGround(col, row)) return false;
			if (
				region !== SOLID_COMPONENT &&
				componentAt(field.componentGrid, field.width, col, row) !== region
			)
				return false;
		}
	}
	return true;
}

// ---------------------------------------------------------------------------------------
// The AiActor surface and the per-frame helpers on it
// ---------------------------------------------------------------------------------------

/**
 * The runtime surface an `AiActor` exposes to the helpers below — the mixin's fields plus
 * the `Entity` basics. Structural rather than a class type, so `Enemy`, `Dog` and `Rodent`
 * all satisfy it without any of them importing another.
 */
export interface AiActorAgent extends PathAgent {
	pathTimer: number;
	pathStatus: PathStatus;
	pathBackoff: number;
	direction: Direction;
	sprite: Sprite;
	hitboxOffsetX: number;
	hitboxOffsetY: number;
	debugBox: Graphics | null;
	debugRadius: Graphics | null;
	alertIcon: Graphics;
	alertIconTimer: number;
	alertIconCooldown: number;
	jitter: HeadingJitter;
	stuckTimer: number;
	stuckLastX: number;
	stuckLastY: number;
	wanderTargetX: number;
	wanderTargetY: number;
	wanderSeed: number;
	wanderLegSpeedFactor: number;
	walkSoundTimer: number;
}

/**
 * Picks an entry from a weight table. Weights are relative — they needn't sum to 1; the first
 * entry is the fallback if rounding leaves the roll unmatched.
 *
 * Shared because every AI system had a byte-identical `pickRandomType`.
 */
export function rollWeighted<T>(
	entries: ReadonlyArray<{ type: T; weight: number }>,
): T {
	let total = 0;
	for (const entry of entries) total += entry.weight;
	const r = simRandom() * total;
	let cumulative = 0;
	for (const entry of entries) {
		cumulative += entry.weight;
		if (r <= cumulative) return entry.type;
	}
	return entries[0].type;
}

/**
 * Counts down an interval sound's timer and plays the sound when it lapses, returning the new
 * timer — the next interval, re-rolled from `range` so a group never chorus. A null `sound` is
 * a silent type: the timer still cycles, so wiring a sound in later needs no other change.
 *
 *   enemy.idleSoundTimer = tickIntervalSound(enemy.idleSoundTimer, dt, ...)
 *
 * The idle growl, the dog's bark and the rodent's peep were the same six lines three times.
 * `pitchVariation` is `SoundSystem.playAt`'s: a ± rate jitter so one sample reads as several voices.
 */
export function tickIntervalSound(
	timer: number,
	dt: number,
	range: Range,
	sound: string | null,
	agent: PathAgent,
	soundSystem: PositionalSoundPlayer,
	pitchVariation = 0,
): number {
	timer -= dt;
	if (timer > 0) return timer;
	if (sound)
		soundSystem.playAt(sound, agent.centerX, agent.centerY, pitchVariation);
	return randomInRange(range);
}

// ---------------------------------------------------------------------------------------
// Wander
// ---------------------------------------------------------------------------------------

/** The things a wander target must be clear of. `CollisionWorld` satisfies it. */
export interface WanderClearance {
	readonly chunk: MapChunk | null;
	isBoxClear(box: AABB, includeDynamic?: boolean): boolean;
	isSegmentClear(
		fromX: number,
		fromY: number,
		toX: number,
		toY: number,
	): boolean;
}

export interface WanderTargetOptions {
	/** A body the agent cannot walk through (the player, for the dog): no target in or behind it. */
	excludeBody?: AABB;
	/** Keep the target within `radiusPx` of a point — the tamed dog's leash to its owner. */
	leash?: { x: number; y: number; radiusPx: number };
	/**
	 * Keep the target's centre on a tile of this mask (`MapSystem.getPlayableMask`, width = the
	 * chunk's) — so a wild actor never picks a leg out through a forest opening.
	 */
	playable?: Uint8Array;
}

/**
 * Whether an agent's box overlaps one of the map's exits (`MapSystem.getExitBoxes`) — the moment a
 * wild actor that strayed into a forest opening has left the map, and its owner removes it.
 */
export function isLeavingMap(
	agent: { x: number; y: number; hitboxW: number; hitboxH: number },
	exits: readonly AABB[],
): boolean {
	for (const e of exits) {
		if (
			agent.x < e.x + e.width &&
			agent.x + agent.hitboxW > e.x &&
			agent.y < e.y + e.height &&
			agent.y + agent.hitboxH > e.y
		)
			return true;
	}
	return false;
}

/**
 * Points the agent at a random nearby spot it can walk straight to, and rolls the leg's speed.
 * Returns false if none of `cfg.targetAttempts` samples was clear, in which case the target is
 * where the agent already stands — the leg arrives at once and the owner pauses, rather than
 * grinding toward somewhere it was never going to reach.
 *
 * Sampled as an angle and a distance from the agent's *centre*, with the distance drawn from
 * `cfg.legTiles` and biased by the agent's disposition. The old target was uniform in a square
 * around the top-left corner, which made diagonals 41% longer than cardinals and allowed legs a
 * pixel long. A target is clear when the body fits there (`isBoxClear`, dynamic obstacles
 * included), nothing solid lies on the line to it (`isSegmentClear` — wandering steers straight,
 * with no A*, so a spot behind a wall is one it can only grind against), it is on the map, and
 * it respects the caller's body exclusion, leash and playable mask.
 */
export function pickClearWanderTarget(
	agent: AiActorAgent,
	cfg: WanderConfig,
	world: WanderClearance,
	opts: WanderTargetOptions = {},
): boolean {
	resetStallDetector(agent);
	agent.wanderLegSpeedFactor = rollWithPersonality(
		cfg.speedFactor,
		agent.wanderSeed,
		cfg.personalityWeight,
	);

	const chunk = world.chunk;
	const fromX = agent.centerX;
	const fromY = agent.centerY;
	if (chunk) {
		const mapW = chunk.width * TILE_SIZE;
		const mapH = chunk.height * TILE_SIZE;
		for (let attempt = 0; attempt < cfg.targetAttempts; attempt++) {
			const angle = simRandom() * Math.PI * 2;
			const dist =
				rollWithPersonality(
					cfg.legTiles,
					agent.wanderSeed,
					cfg.personalityWeight,
				) * TILE_SIZE;
			const toX = fromX + Math.cos(angle) * dist;
			const toY = fromY + Math.sin(angle) * dist;
			const box: AABB = {
				x: toX - agent.hitboxW / 2,
				y: toY - agent.hitboxH / 2,
				width: agent.hitboxW,
				height: agent.hitboxH,
			};
			// Off-map positions have no colliders and would read as "clear".
			if (
				box.x < 0 ||
				box.y < 0 ||
				box.x + box.width > mapW ||
				box.y + box.height > mapH
			)
				continue;
			if (
				opts.leash &&
				Math.hypot(toX - opts.leash.x, toY - opts.leash.y) > opts.leash.radiusPx
			)
				continue;
			if (
				opts.playable &&
				!opts.playable[
					Math.floor(toY / TILE_SIZE) * chunk.width +
						Math.floor(toX / TILE_SIZE)
				]
			)
				continue;
			if (!world.isBoxClear(box, true)) continue;
			if (!world.isSegmentClear(fromX, fromY, toX, toY)) continue;
			if (opts.excludeBody) {
				if (Physics.intersects(box, opts.excludeBody)) continue;
				if (Physics.segmentIntersects(fromX, fromY, toX, toY, opts.excludeBody))
					continue;
			}
			agent.wanderTargetX = box.x;
			agent.wanderTargetY = box.y;
			return true;
		}
	}
	agent.wanderTargetX = agent.x;
	agent.wanderTargetY = agent.y;
	return false;
}

/**
 * Seconds to stand before the next leg, biased by disposition (a lazy agent pauses longer), or
 * zero with `cfg.skipPauseChance` so some legs run straight into the next.
 */
export function rollWanderPause(
	agent: AiActorAgent,
	cfg: WanderConfig,
): number {
	if (simRandom() < cfg.skipPauseChance) return 0;
	return rollWithPersonality(
		cfg.pause,
		1 - agent.wanderSeed,
		cfg.personalityWeight,
	);
}

/** What one frame of a wander leg did. The owning system decides what each means. */
export enum WanderLegEvent {
	/** Stepped toward the target. */
	MOVING = 'moving',
	/** Within `arrivalTolerance` of the target — the leg is over. */
	ARRIVED = 'arrived',
	/** The step covered less than `blockedFraction` of what it tried — something is in the way. */
	BLOCKED = 'blocked',
}

/**
 * One frame of walking toward `wanderTarget`: reports arrival, otherwise steps through the
 * caller's `step` (which returns pixels covered) and reports whether the step landed.
 *
 * The step is clamped so it never overshoots the target: overshooting by a fraction of a
 * pixel flipped the heading — and the facing — every frame. `speedPx` should already include
 * `agent.wanderLegSpeedFactor`.
 *
 * The dog was the only one of the three wanderers to end a leg on a bump; the enemy and the
 * rodent ground against a wall until something else moved them. Both now get the dog's rule.
 */
export function tickWanderLeg(
	agent: AiActorAgent,
	dt: number,
	speedPx: number,
	cfg: WanderConfig,
	step: (nx: number, ny: number, speedPx: number) => number,
): WanderLegEvent {
	const dx = agent.wanderTargetX - agent.x;
	const dy = agent.wanderTargetY - agent.y;
	const dist = Math.hypot(dx, dy);
	if (dist < cfg.arrivalTolerance) return WanderLegEvent.ARRIVED;
	if (dt <= 0 || speedPx <= 0) return WanderLegEvent.MOVING;

	const stepPx = Math.min(speedPx * dt, dist);
	const moved = step(dx / dist, dy / dist, stepPx / dt);
	return moved < stepPx * cfg.blockedFraction
		? WanderLegEvent.BLOCKED
		: WanderLegEvent.MOVING;
}

// ---------------------------------------------------------------------------------------
// Route following
// ---------------------------------------------------------------------------------------

/**
 * Resolves the world point an agent should currently steer toward, consuming waypoints as
 * it arrives at them.
 *
 * Returns the next waypoint's centre when a route is held, or `fallback` (the ultimate
 * goal) when there is none — which is what lets an agent close the final gap directly once
 * its path runs out. `arrived` reports that the last waypoint was just consumed, so a
 * caller that needs to re-target on arrival (fleeing) can.
 */
export function followPath(
	agent: PathAgent,
	tolerance: number,
	fallback: { x: number; y: number },
): { x: number; y: number; arrived: boolean } {
	if (!agent.path || agent.path.length === 0) {
		return { x: fallback.x, y: fallback.y, arrived: false };
	}

	const waypoint = agent.path[0];
	const targetX = waypoint.col * TILE_SIZE + TILE_SIZE / 2;
	const targetY = waypoint.row * TILE_SIZE + TILE_SIZE / 2;

	if (
		Math.abs(targetX - agent.centerX) < tolerance &&
		Math.abs(targetY - agent.centerY) < tolerance
	) {
		agent.path.shift();
		return { x: targetX, y: targetY, arrived: agent.path.length === 0 };
	}
	return { x: targetX, y: targetY, arrived: false };
}

/** What `repathIfDue` did this frame. */
export enum RepathResult {
	/** A search ran and found a route; `agent.path` holds it. */
	SEARCHED = 'searched',
	/** Not due — the agent keeps following whatever it already holds. */
	SKIPPED = 'skipped',
	/** A search ran and found nothing; the next attempt is `agent.pathBackoff` seconds away. */
	UNREACHABLE = 'unreachable',
}

/** The two timings a route search is gated on — the half of `PathingConfig` the gate reads. */
export type RepathConfig = Pick<
	PathingConfig,
	'pathRecalcInterval' | 'pathUnreachableBackoff'
>;

/**
 * Ticks the repath clock and runs `search` only when a search is actually due:
 *
 * - **`pathStatus === NONE`** — nothing has been searched for this goal yet, so search now.
 *   The clock is *not* reset: the owning system seeds `pathTimer` to a random phase when it
 *   enters a chase, and keeping that phase through the first search is what desyncs a group
 *   alerted on the same frame from the second search on.
 * - **`pathTimer >= pathRecalcInterval`** while FOUND — the ordinary re-search of a moving goal.
 * - **`pathTimer >= pathBackoff`** while UNREACHABLE — the retry, where each consecutive failure
 *   doubles the wait up to the cap (0.5 → 1 → 2 → 2 …) and the first success clears it.
 *
 * Before this gate every caller re-searched whenever `path === null`, and a goal with no route
 * leaves it null — so the one kind of search that floods the whole walkable region was the one
 * that ran on every frame. `search` is a thunk rather than goal coordinates so a caller can
 * build whatever `isSolid` it needs (the dog treats the player's body as solid) without paying
 * for it on the frames nothing runs.
 */
export function repathIfDue(
	agent: AiActorAgent,
	dt: number,
	cfg: RepathConfig,
	search: () => PathStep[] | null,
): RepathResult {
	agent.pathTimer += dt;
	const wait =
		agent.pathStatus === PathStatus.UNREACHABLE
			? agent.pathBackoff
			: cfg.pathRecalcInterval;
	const scheduled = agent.pathTimer >= wait;
	if (agent.pathStatus !== PathStatus.NONE && !scheduled)
		return RepathResult.SKIPPED;
	if (scheduled) agent.pathTimer = 0;

	const path = search();
	if (path === null) {
		const [first, cap] = cfg.pathUnreachableBackoff;
		agent.path = null;
		agent.pathStatus = PathStatus.UNREACHABLE;
		agent.pathBackoff =
			agent.pathBackoff === 0 ? first : Math.min(agent.pathBackoff * 2, cap);
		// The back-off counts from the failure, whatever phase the clock was at.
		agent.pathTimer = 0;
		return RepathResult.UNREACHABLE;
	}
	agent.path = path;
	agent.pathStatus = PathStatus.FOUND;
	agent.pathBackoff = 0;
	return RepathResult.SEARCHED;
}

/**
 * Forgets the current route and marks it as never searched, so the next `repathIfDue` searches
 * at once. `pathTimer` is deliberately left alone — pass `seedInterval` to re-roll it to a random
 * phase instead, which is what a chase entry does so a group doesn't repath in step.
 */
export function resetPathState(agent: AiActorAgent, seedInterval = 0) {
	agent.path = null;
	agent.pathStatus = PathStatus.NONE;
	agent.pathBackoff = 0;
	if (seedInterval > 0) agent.pathTimer = simRandom() * seedInterval;
}

/**
 * The stall check for an agent following a route. A route is computed against a snapshot —
 * the goal moves, and so does whatever the route threaded past — so an agent that stops making
 * headway is wedged on something the route didn't foresee. Marking the route stale makes the
 * next frame re-search from where it actually stands, instead of grinding until
 * `pathRecalcInterval`. Returns whether it did.
 *
 * Only a route it *holds* is dropped. A stall with no route is the UNREACHABLE case already on
 * its back-off, and resetting that would retry the flooding search on every stall window.
 */
export function stallRepath(
	agent: AiActorAgent,
	dt: number,
	cfg: PathingConfig,
): boolean {
	if (!hasStalled(agent, dt, cfg.stuckTimeout, cfg.stuckMinTravel))
		return false;
	if (agent.pathStatus !== PathStatus.FOUND) return false;
	resetPathState(agent);
	return true;
}

/**
 * Whether `dist` counts as inside `radius`, with a wider exit than entry: an actor already
 * engaged stays engaged until `radius × loseFactor`, one that isn't engages only inside
 * `radius` itself.
 *
 * Detecting and losing at one radius put an actor sitting on it into a different state every
 * frame — path dropped and re-searched, spot sound re-fired, facing and gait flipped. The gap
 * between the two radii is the hysteresis that stops that; a one-frame excursion past the
 * detection radius no longer costs anything.
 */
export function withinHysteresis(
	dist: number,
	radius: number,
	loseFactor: number,
	engaged: boolean,
): boolean {
	return dist <= (engaged ? radius * loseFactor : radius);
}

// ---------------------------------------------------------------------------------------
// Flee
// ---------------------------------------------------------------------------------------

/** What one frame of fleeing did. The owning system decides when fleeing starts and ends. */
export enum FleeEvent {
	/** No escape route is held and none is due to be searched for yet — standing. */
	BOXED_IN = 'boxed_in',
	/** Stepped along the route. */
	MOVING = 'moving',
	/** Reached the escape tile; the next tick searches for a fresh one. */
	ARRIVED = 'arrived',
	/** Stopped making progress; the route was dropped and the next tick searches afresh. */
	STALLED = 'stalled',
}

/**
 * One frame of running along an escape route: searches when one is needed (through
 * `repathIfDue`, so a cornered agent retries on a back-off rather than every frame), follows
 * it with a jittered heading through the caller's `step`, and re-targets on arrival or stall.
 *
 * `search` is the caller's `pickFleeRoute` thunk — it knows what to flee from and what counts
 * as solid. `speedPx` is the flee speed, `cfg.speedFactor` already applied by the caller.
 *
 * The enemy, the dog and the rodent each had this as ~45 lines, and they had drifted: the
 * enemy re-picked every frame while its first pick kept failing, the other two on an interval.
 */
export function tickFleeRoute(
	agent: AiActorAgent,
	dt: number,
	speedPx: number,
	cfg: FleeConfig,
	pathing: PathingConfig,
	search: () => PathStep[] | null,
	step: (nx: number, ny: number, speedPx: number) => void,
): FleeEvent {
	if (!agent.path || agent.path.length === 0) {
		// A route walked to its end is finished, not unreachable: search again at once.
		if (agent.pathStatus === PathStatus.FOUND) resetPathState(agent);
		const result = repathIfDue(agent, dt, pathing, search);
		if (
			result !== RepathResult.SEARCHED ||
			!agent.path ||
			agent.path.length === 0
		)
			return FleeEvent.BOXED_IN;
		resetStallDetector(agent);
	}

	const waypoint = followPath(agent, pathing.waypointArrivalTolerance, {
		x: agent.centerX,
		y: agent.centerY,
	});
	if (waypoint.arrived) return FleeEvent.ARRIVED;

	const dx = waypoint.x - agent.centerX;
	const dy = waypoint.y - agent.centerY;
	const len = Math.hypot(dx, dy) || 1;
	const { nx, ny } = jitterHeading(
		dx / len,
		dy / len,
		dt,
		cfg.jitterInterval,
		cfg.jitterMaxAngle,
		agent.jitter,
	);
	step(nx, ny, speedPx);

	if (hasStalled(agent, dt, cfg.stuckTimeout, cfg.stuckMinTravel)) {
		resetPathState(agent);
		return FleeEvent.STALLED;
	}
	return FleeEvent.MOVING;
}

// ---------------------------------------------------------------------------------------
// Heading jitter and stall detection
// ---------------------------------------------------------------------------------------

/**
 * Rotates a unit heading by a small re-rolled deflection, so travel reads as organic
 * rather than laser-straight. The angle is re-rolled every `interval` seconds and held in
 * between, which is what makes it look like a decision rather than per-frame noise.
 *
 * Used by the enemy's chase wobble and by every flee jitter. Note the enemy chase wobble
 * keeps its own `wobble` pair rather than sharing `jitter`, so a flee can't leave a stale
 * deflection behind for the next chase.
 */
export function jitterHeading(
	nx: number,
	ny: number,
	dt: number,
	interval: number,
	maxAngle: number,
	state: HeadingJitter,
): { nx: number; ny: number } {
	state.timer += dt;
	if (state.timer >= interval) {
		state.timer = 0;
		state.angle = (simRandom() - 0.5) * 2 * maxAngle;
	}
	const cos = Math.cos(state.angle);
	const sin = Math.sin(state.angle);
	return { nx: nx * cos - ny * sin, ny: nx * sin + ny * cos };
}

/**
 * Wall-hug detector. Returns true once per `timeout` window in which the agent travelled
 * less than `minTravel` pixels — meaning it is wedged against geometry its path assumed
 * clear, and should re-route.
 *
 * Needed because jitter (or a corner) can push an agent into a collider the A* route
 * considered passable, and without this the agent grinds against it until the state times
 * out. Resets its own baseline, so the caller only has to react to `true`.
 */
export function hasStalled(
	agent: AiActorAgent,
	dt: number,
	timeout: number,
	minTravel: number,
): boolean {
	agent.stuckTimer += dt;
	if (agent.stuckTimer < timeout) return false;

	const travelled = Math.hypot(
		agent.x - agent.stuckLastX,
		agent.y - agent.stuckLastY,
	);
	agent.stuckTimer = 0;
	agent.stuckLastX = agent.x;
	agent.stuckLastY = agent.y;
	return travelled < minTravel;
}

/** Re-baselines the stall detector. Call when starting a fresh leg. */
export function resetStallDetector(agent: AiActorAgent) {
	agent.stuckTimer = 0;
	agent.stuckLastX = agent.x;
	agent.stuckLastY = agent.y;
}

// ---------------------------------------------------------------------------------------
// Alert icon, animation, footsteps, cull
// ---------------------------------------------------------------------------------------

/**
 * Pops the "!" icon, unless it is still on cooldown. The cooldown is what stops the icon
 * re-firing every time an agent re-engages after a wander leg.
 */
export function triggerAlertIcon(agent: AiActorAgent) {
	if (agent.alertIconCooldown > 0) return;
	agent.alertIconTimer = ALERT_ICON_VISIBLE_DURATION;
	agent.alertIconCooldown = ALERT_ICON_COOLDOWN;
}

/**
 * Ticks both alert-icon timers and positions/shows the icon. `clearance` is the gap above
 * the hitbox: the enemy passes its health bar's height so the two never overlap, the dog a
 * flat gap since it has no bar.
 */
export function tickAlertIcon(
	agent: AiActorAgent,
	dt: number,
	clearance: number,
) {
	if (agent.alertIconCooldown > 0) agent.alertIconCooldown -= dt;
	if (agent.alertIconTimer > 0) {
		agent.alertIconTimer -= dt;
		positionAlertIcon(
			agent.alertIcon,
			agent.x,
			agent.y,
			agent.hitboxW,
			clearance,
		);
		agent.alertIcon.visible = true;
	} else {
		agent.alertIcon.visible = false;
	}
}

/**
 * Plays `animation` for the agent's current facing, applies the resulting frame, and
 * mirrors the sprite for a left-facing agent.
 *
 * The direction suffix and the left-mirror are resolved here because no sprite sheet in the
 * game ships a `left` row — see `animationRow`. `frameDuration` overrides the global
 * cadence, used to scale a run animation to actual ground speed.
 */
export function playDirectionalAnimation(
	animationSystem: AnimationSystem,
	agent: AiActorAgent & { id: string },
	setPrefix: string,
	animation: string,
	dt: number,
	frameDuration?: number,
) {
	animationSystem.play(
		agent.id,
		`${animation}_${animationRow(agent.direction)}`,
		`${setPrefix}${animation}`,
	);
	const tex = animationSystem.update(agent.id, dt, frameDuration);
	if (tex) agent.sprite.texture = tex;
	applyDirectionalMirror(agent.sprite, agent.direction);
}

/**
 * Plays a footstep on a fixed interval, if this agent type has a walk sound at all.
 * A null `sound` is the "this type is silent" case, not an error.
 */
export function tickWalkSound(
	agent: AiActorAgent,
	dt: number,
	sound: string | null,
	interval: number,
	soundSystem: PositionalSoundPlayer,
) {
	if (!sound) return;
	agent.walkSoundTimer += dt;
	if (agent.walkSoundTimer >= interval) {
		agent.walkSoundTimer = 0;
		soundSystem.playAt(sound, agent.centerX, agent.centerY);
	}
}

/**
 * Performance cull: whether an agent is close enough to the camera to be worth simulating.
 *
 * The margin is a full viewport width on every side rather than a strict frustum test, so
 * off-screen agents keep closing in on the player instead of freezing until they pop into
 * view — a strict test makes enemies visibly "wake up" at the screen edge.
 */
export function isNearCamera(
	agent: PathAgent,
	camera: {
		viewportWidth: number;
		isVisible: (x: number, y: number, w: number, h: number) => boolean;
	},
): boolean {
	const margin = camera.viewportWidth;
	return camera.isVisible(
		agent.x - margin,
		agent.y - margin,
		agent.hitboxW + margin * 2,
		agent.hitboxH + margin * 2,
	);
}

// ---------------------------------------------------------------------------------------
// Debug overlays and teardown
// ---------------------------------------------------------------------------------------

/** One labelled debug circle: a radius in tiles plus how to stroke it. */
export interface DebugRadiusSpec {
	radiusTiles: number;
	color: number;
	alpha: number;
}

/**
 * Builds an agent's debug overlays — a hitbox outline and a set of concentric range circles
 * — and registers them with the debug runtime so the overlay toggle drives them.
 *
 * Both AI systems built these by hand in their spawn methods with the same six-line
 * incantation per shape, and both had to remember the matching `debugRuntime.deregister`
 * in teardown. `destroyAgentDisplay` is the other half.
 */
export function createDebugOverlays(
	agent: AiActorAgent,
	worldContainer: Container,
	hitboxColor: number,
	radii: ReadonlyArray<DebugRadiusSpec>,
) {
	const radius = new Graphics();
	for (const spec of radii) {
		radius.circle(
			agent.hitboxW / 2,
			agent.hitboxH / 2,
			spec.radiusTiles * TILE_SIZE,
		);
		radius.stroke({ color: spec.color, width: 0.5, alpha: spec.alpha });
	}
	radius.x = agent.x;
	radius.y = agent.y;
	worldContainer.addChild(radius);
	debugRuntime.register(radius);
	agent.debugRadius = radius;

	const box = new Graphics();
	box.rect(0, 0, agent.hitboxW, agent.hitboxH);
	box.stroke({ color: hitboxColor, width: 0.5 });
	box.x = agent.x;
	box.y = agent.y;
	worldContainer.addChild(box);
	debugRuntime.register(box);
	agent.debugBox = box;
}

/**
 * Removes every display object an agent owns and releases its animation state.
 *
 * The `animationSystem.reset` is not optional: agent ids are unique per spawn and never
 * reused, so a missed reset leaks one animation state per spawn for the life of the
 * session — which on the dog meant a leak on every single chunk transition.
 *
 * `extras` covers display objects only some agent types have (the enemy's health bar).
 */
export function destroyAgentDisplay(
	agent: AiActorAgent & { id: string },
	worldContainer: Container,
	animationSystem: AnimationSystem,
	extras: ReadonlyArray<Container | null> = [],
) {
	// From its own parent, not from `worldContainer`: the enemy's sprite lives in the
	// depth-sorted entity layer while the rest of its display objects don't.
	agent.sprite.removeFromParent();
	for (const g of [agent.debugBox, agent.debugRadius]) {
		if (!g) continue;
		worldContainer.removeChild(g);
		debugRuntime.deregister(g);
	}
	// From its own parent too: the dog's "!" is depth-sorted in the entity layer, an enemy's isn't.
	agent.alertIcon.removeFromParent();
	// From their own parents, like the sprite: the enemy's bar and name sit in the entity layer.
	for (const g of extras) g?.removeFromParent();
	animationSystem.reset(agent.id);
}

/**
 * DEV TESTING: the pixel position that centres a `stats`-sized hitbox on the play-testing map's
 * spawn tile, where every dev-spawned mob (`RunMode.ts`) is placed.
 */
export function playTestingSpawnPosition(
	stats: { hitboxW: number; hitboxH: number },
	tile: { x: number; y: number } = PLAY_TESTING_SPAWN,
): { x: number; y: number } {
	return {
		x: tile.x * TILE_SIZE + (TILE_SIZE - stats.hitboxW) / 2,
		y: tile.y * TILE_SIZE + (TILE_SIZE - stats.hitboxH) / 2,
	};
}

let scatterIndex = 0;

/**
 * DEV TESTING: like `playTestingSpawnPosition`, but each call takes the next tile of the 5x5
 * square around the spawn, so the passive mobs of every system stand apart instead of stacked.
 */
export function playTestingScatterPosition(stats: {
	hitboxW: number;
	hitboxH: number;
}): { x: number; y: number } {
	const i = scatterIndex++ % 25;
	return playTestingSpawnPosition(stats, {
		x: PLAY_TESTING_SPAWN.x + ((i * 2) % 5) - 2,
		y: PLAY_TESTING_SPAWN.y + ((3 * i + Math.floor(i / 5)) % 5) - 2,
	});
}
