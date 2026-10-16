/**
 * BatSystem — spawning and the AI state machine for ambient bats.
 *
 * CrowSystem's sibling, and deliberately the same file: the same states, the same straight
 * flights, the same visual altitude — read CrowSystem's header for why each works the way it does.
 * Three things differ:
 *
 *   HANGING ──(sat long enough)──► FLYING ──(lands)──► HANGING
 *      │                             │  └──(chains, skipPauseChance)──► FLYING
 *      └──(player within startleRadius)──► FLEEING ──(lands)──► HANGING
 *
 * - **A bat roosts against a solid, not on open ground.** Every landing pick passes
 *   `perchReachPx`, so the shared `pickLandingSpot` slides the spot flush against the nearest
 *   collider along `perchSlides` — only up the screen, so a wall's south face — and the wall must be
 *   `perchDepthPx` deep there. On arrival the spot must still be clear *and* still under one (`touchesSolid`): a crate pushed away
 *   since is re-picked, as a crow re-picks an occupied spot.
 * - **It can't fly over walls.** A bat is under a ceiling: every landing pick passes `flightClear`,
 *   so its straight line to the roost is free of colliders, and a flight that finds one in its way
 *   (a crate set down) re-picks. With no clear roost to flee to it stays put — it never leaves the map.
 * - **Where it spawns.** Only the haunted house and the mines (`spawnTableAllows`) — never an
 *   overworld, unlike the crow.
 *
 * The fly sheet draws the bat at the same height as the hanging idle, so unlike the crow there is
 * no sheet lift to cancel: altitude 0 is the roost's height, and a take-off climbs from there.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import type { AABB } from '../../components/Physics';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { ActorKind } from '../../entities/actors/ActorCollision';
import { Direction, facingFromVelocity } from '../../entities/Direction';
import {
	randomInRange,
	rollWithPersonality,
} from '../../entities/actors/AiConfig';
import { player } from '../../entities/actors/Player';
import { Bat, BatState } from '../../entities/actors/Bat';
import { BatAnim, type BatTypeDef } from '../../entities/actors/BatTypes';
import { BAT_AI_CONFIG } from '../../content/aiTypes';
import { passiveMobsById } from '../../content/passiveMobs';
import {
	rollSpawnCount,
	SPAWN_TABLES,
	spawnTableActive,
	spawnTableAllows,
} from '../../content/spawnTables';
import {
	componentNear,
	createDebugOverlays,
	destroyAgentDisplay,
	isNearCamera,
	LandingField,
	LandingSearch,
	pickLandingSpot,
	pickSpawnPositions,
	playTestingScatterPosition,
	playDirectionalAnimation,
	rollWeighted,
	playerCenter,
	tickIntervalSound,
	touchesSolid,
	spawnMoment,
	tableSpawnFieldFor,
} from './AiShared';
import { PLAY_TESTING_MAP_ID } from '../../RunMode';
import { groundTestFor } from './CrowSystem';
import { AnimationSystem } from '../render/AnimationSystem';
import { MapChunk, MapSystem } from '../world/MapSystem';
import type { MobSave } from '../../state/globalStore';
import { SoundSystem } from '../audio/SoundSystem';
import { cosmeticRandom, simRandom } from '../../Rng';

/** Every bat type by mob id: the `passive-mobs/` entries driven by the bat AI. */
const BAT_TYPES = passiveMobsById<BatTypeDef>('bat');

// Where bats live (`mapPrefixes`, the biome's list) is part of the table; this is the one every map asks.
const SPAWN_TABLE = SPAWN_TABLES['ambient-bats'];
const SPAWN_WEIGHTS = SPAWN_TABLE.entries.map((e) => ({
	type: e.mobId,
	weight: e.weight,
}));

/** AnimationSystem set-name prefix for one bat type's sets. */
function animPrefix(typeName: string): string {
	return `bat_${typeName}_`;
}

/** Entity-layer depth of a bat in the air — see CrowSystem's AIRBORNE_DEPTH. */
const AIRBORNE_DEPTH = Number.MAX_SAFE_INTEGER;

/** Shadow under an airborne bat: a flat dark ellipse that shrinks as it climbs. */
const SHADOW_COLOR = 0x000000;
const SHADOW_ALPHA = 0.28;
const SHADOW_RADIUS_X = 3;
const SHADOW_RADIUS_Y = 1.25;
/** Fraction of its size the shadow loses at cruise altitude. */
const SHADOW_SHRINK_AT_CRUISE = 0.35;

/** Debug overlay colours — teal, apart from the crow's violet and the rodent's yellow. */
const DEBUG_STARTLE_COLOR = 0x55ddcc;
const DEBUG_HITBOX_COLOR = 0x55ddcc;

/** The four facings a bat can spawn looking along. */
const SPAWN_FACINGS = [
	Direction.DOWN,
	Direction.UP,
	Direction.LEFT,
	Direction.RIGHT,
];

/** How much more one axis of a move must dominate the other before the bat's facing turns to it. */
const FACING_HYSTERESIS = 1.2;

/** Seconds a hanging bat with nowhere to flee waits before looking again. */
const STARTLE_RETRY_SECONDS = 0.5;

/** Max seconds a freshly spawned bat's idle animation is advanced, so a colony doesn't breathe in step. */
const SPAWN_ANIMATION_DESYNC_SECONDS = 2;

/** Tiles from a spawn tile a bat may look for a solid to hang off, before its perch reach. */
const SPAWN_SEARCH_TILES: [number, number] = [0, 1.5];
/** Samples tried around each spawn tile before that bat is dropped. */
const SPAWN_SEARCH_ATTEMPTS = 12;

export class BatSystem {
	private bats: Bat[] = [];
	private animationSystem: AnimationSystem;
	private mapSystem: MapSystem;
	private collisionWorld: CollisionWorld;
	private camera: Camera;
	private soundSystem: SoundSystem;
	private worldContainer: Container;
	private entityLayer: Container;
	private nextId = 0;
	private assetsLoaded = false;
	/** The current chunk's landing rules; null when nothing is spawned (before load, or no bats here). */
	private landingField: LandingField | null = null;

	constructor(
		animationSystem: AnimationSystem,
		mapSystem: MapSystem,
		collisionWorld: CollisionWorld,
		camera: Camera,
		soundSystem: SoundSystem,
		worldContainer: Container,
		entityLayer: Container,
	) {
		this.animationSystem = animationSystem;
		this.mapSystem = mapSystem;
		this.collisionWorld = collisionWorld;
		this.camera = camera;
		this.soundSystem = soundSystem;
		this.worldContainer = worldContainer;
		this.entityLayer = entityLayer;
	}

	async init() {
		await Promise.all(
			Object.entries(BAT_TYPES).flatMap(([typeName, typeDef]) =>
				typeDef.animations.map((anim) =>
					this.animationSystem.load(
						`${animPrefix(typeName)}${anim}`,
						`${typeDef.sprite}${anim}.json`,
					),
				),
			),
		);
		this.assetsLoaded = true;
	}

	/**
	 * Clears any existing bats and rolls this chunk's colony — only where the `ambient-bats` spawn table allows (`spawnTableAllows`). A `saved` room snapshot replaces the roll, each bat back on its roost
	 * if that is still against something.
	 */
	spawnForChunk(chunk: MapChunk, saved: readonly MobSave[] | null = null) {
		this.clearAll();
		if (!this.assetsLoaded) return;
		const savedBats =
			saved?.filter(
				(mob) => mob.kind === ActorKind.BAT && BAT_TYPES[mob.type],
			) ?? null;
		if (
			chunk.id !== PLAY_TESTING_MAP_ID &&
			!savedBats?.length &&
			!spawnTableAllows(SPAWN_TABLE, chunk)
		)
			return;

		// A transition spawns mid-frame, before the next frame's refresh — without this the
		// clearance tests would see the previous map's crates.
		this.collisionWorld.refresh();
		const hasGround = groundTestFor(chunk);
		const field: LandingField = {
			width: chunk.width,
			height: chunk.height,
			componentGrid: this.mapSystem.getComponentGrid(chunk),
			isBoxClear: (box) => this.collisionWorld.isBoxClear(box, true),
			hasGround,
		};
		this.landingField = field;

		// DEV TESTING: one of every bat type, all on the spawn tile.
		if (chunk.id === PLAY_TESTING_MAP_ID) {
			for (const type of Object.keys(BAT_TYPES)) {
				const pos = playTestingScatterPosition(BAT_TYPES[type].stats);
				this.spawnSingleBat(type, pos.x, pos.y);
			}
			return;
		}

		if (saved) {
			for (const mob of savedBats ?? []) {
				const box = {
					x: mob.x,
					y: mob.y,
					width: BAT_TYPES[mob.type].stats.hitboxW,
					height: BAT_TYPES[mob.type].stats.hitboxH,
				};
				if (
					field.isBoxClear(box) &&
					touchesSolid(
						field,
						box,
						BAT_AI_CONFIG.landing.perchSlides,
						BAT_AI_CONFIG.landing.perchDepthPx,
					)
				)
					this.spawnSingleBat(mob.type, mob.x, mob.y);
			}
			return;
		}
		if (!spawnTableActive(SPAWN_TABLE, spawnMoment())) return;
		if (simRandom() > SPAWN_TABLE.chance) return;
		const count = rollSpawnCount(SPAWN_TABLE.count);
		const types: string[] = [];
		for (let i = 0; i < count; i++) types.push(rollWeighted(SPAWN_WEIGHTS));

		// The shared picker for the spread, then each one slid onto a roost near its tile.
		const spawnField = tableSpawnFieldFor(
			this.mapSystem,
			this.collisionWorld,
			chunk,
			playerCenter(),
			SPAWN_TABLE.id,
		);
		const positions = pickSpawnPositions(
			{
				...spawnField,
				openTiles: spawnField.openTiles.filter((t) => hasGround(t.col, t.row)),
			},
			{ x: player.centerX, y: player.centerY },
			count,
			BAT_AI_CONFIG.spawnSafetyRadius,
			(i) => BAT_TYPES[types[i]].stats,
		);
		const region = componentNear(field, player.centerX, player.centerY);
		let placed = 0;
		positions.forEach((pos, i) => {
			const stats = BAT_TYPES[types[i]].stats;
			const roost = pickLandingSpot(
				field,
				{ x: pos.x + stats.hitboxW / 2, y: pos.y + stats.hitboxH / 2 },
				stats,
				{
					legTiles: SPAWN_SEARCH_TILES,
					attempts: SPAWN_SEARCH_ATTEMPTS,
					region,
					avoid: {
						x: player.centerX,
						y: player.centerY,
						radiusPx: BAT_AI_CONFIG.spawnSafetyRadius * TILE_SIZE,
					},
					perchReachPx: BAT_AI_CONFIG.landing.perchReachTiles * TILE_SIZE,
					perchSlides: BAT_AI_CONFIG.landing.perchSlides,
					perchDepthPx: BAT_AI_CONFIG.landing.perchDepthPx,
					flightClear: true,
				},
			);
			if (!roost) return;
			this.spawnSingleBat(types[i], roost.x, roost.y);
			placed++;
		});
		debugRuntime.log(`[DEBUG] bats spawned: ${placed}/${count} on ${chunk.id}`);
	}

	private spawnSingleBat(typeName: string, x: number, y: number) {
		const typeDef = BAT_TYPES[typeName];
		const bat = new Bat(`bat_${this.nextId++}`, typeName, typeDef, x, y);
		bat.direction =
			SPAWN_FACINGS[Math.floor(simRandom() * SPAWN_FACINGS.length)];
		if (this.landingField) {
			const box = { x, y, width: bat.hitboxW, height: bat.hitboxH };
			bat.perchSide = this.perchSideOf(this.landingField, box);
			bat.perchLiftPx = this.perchLiftOf(this.landingField, box, typeDef);
		}

		const idleSet = this.animationSystem.getSet(
			`${animPrefix(typeName)}${BatAnim.IDLE}`,
		);
		bat.sprite = new Sprite(
			idleSet?.textures[`${BatAnim.IDLE}_${Direction.DOWN}_0`],
		);
		this.entityLayer.addChild(bat.sprite);

		const shadow = new Graphics();
		shadow.ellipse(0, 0, SHADOW_RADIUS_X, SHADOW_RADIUS_Y);
		shadow.fill({ color: SHADOW_COLOR, alpha: SHADOW_ALPHA });
		shadow.visible = false;
		this.worldContainer.addChild(shadow);
		bat.shadow = shadow;

		createDebugOverlays(bat, this.worldContainer, DEBUG_HITBOX_COLOR, [
			{
				radiusTiles: typeDef.stats.startleRadius,
				color: DEBUG_STARTLE_COLOR,
				alpha: 0.3,
			},
		]);

		// Never drawn; the shared teardown removes one unconditionally, as on the crow.
		bat.alertIcon = new Graphics();
		bat.alertIcon.visible = false;
		this.worldContainer.addChild(bat.alertIcon);

		this.playAnimation(
			bat,
			BatAnim.IDLE,
			cosmeticRandom() * SPAWN_ANIMATION_DESYNC_SECONDS,
		);
		this.syncDisplay(bat);
		this.bats.push(bat);
	}

	clearAll() {
		for (const bat of this.bats) this.destroyBat(bat);
		this.bats = [];
		this.landingField = null;
	}

	/** Every bat, as a room snapshot entry. */
	snapshotMobs(): MobSave[] {
		return this.bats.map((b) => ({
			kind: ActorKind.BAT,
			type: b.typeName,
			x: b.x,
			y: b.y,
			health: null,
		}));
	}

	/** Every live bat. Read-only view; `bats` stays private. */
	getBats(): readonly Bat[] {
		return this.bats;
	}

	/** Advances every bat's AI, flight and animation. */
	update(dt: number) {
		const field = this.landingField;
		if (!field) return;

		for (const bat of this.bats) {
			if (!isNearCamera(bat, this.camera)) continue;

			switch (bat.state) {
				case BatState.HANGING:
					this.updateHanging(bat, field, dt);
					break;
				case BatState.FLYING:
				case BatState.FLEEING:
					this.updateFlight(bat, field, dt);
					break;
			}

			this.syncDisplay(bat);
			const { sounds } = bat.typeDef;
			bat.squeakTimer = tickIntervalSound(
				bat.squeakTimer,
				dt,
				sounds.squeakIntervalRange,
				sounds.squeakSound,
				bat,
				this.soundSystem,
				sounds.squeakPitchVariation,
			);
		}
	}

	// ---------------------------------------------------------------------------------------
	// States
	// ---------------------------------------------------------------------------------------

	/** Hangs and idles; flies off once the sit is up, or bolts if the player comes close. */
	private updateHanging(bat: Bat, field: LandingField, dt: number) {
		bat.startleRetry -= dt;
		if (bat.startleRetry <= 0 && this.isPlayerTooClose(bat)) {
			if (this.startle(bat, field)) return;
			bat.startleRetry = STARTLE_RETRY_SECONDS;
		}
		this.playAnimation(bat, BatAnim.IDLE, dt);
		bat.hangTimer -= dt;
		if (bat.hangTimer > 0) return;
		if (!this.beginFreeFlight(bat, field)) bat.hangTimer = this.rollHang(bat);
	}

	/** One frame of a flight toward `wanderTarget` — CrowSystem.updateFlight. */
	private updateFlight(bat: Bat, field: LandingField, dt: number) {
		const { flee, perch } = BAT_AI_CONFIG;
		bat.repickTimer -= dt;
		// A free flight looks for a wall every few seconds, and takes the first it finds.
		if (!bat.landsAtEnd) {
			bat.perchSearchTimer -= dt;
			if (bat.perchSearchTimer <= 0) {
				bat.perchSearchTimer = perch.searchSeconds;
				this.seekPerch(bat, field);
			}
		}
		const dx = bat.wanderTargetX - bat.baseX;
		const dy = bat.wanderTargetY - bat.baseY;
		const dist = Math.hypot(dx, dy);
		if (dist <= BAT_AI_CONFIG.wander.arrivalTolerance) {
			this.arrive(bat, field);
			return;
		}

		const factor =
			bat.state === BatState.FLEEING
				? flee.speedFactor
				: bat.wanderLegSpeedFactor;
		// Clamped so it never overshoots the target.
		const stepPx = Math.min(
			bat.typeDef.stats.flySpeed * TILE_SIZE * factor * dt,
			dist,
		);
		const baseX = bat.baseX + (dx / dist) * stepPx;
		const baseY = bat.baseY + (dy / dist) * stepPx;
		// The weave swings off the line; where a swing would hit something it is halved, then dropped.
		// The line itself was clear when picked, but a crate set down on it since is a wall like any
		// other: hold still and pick another route rather than pass through it.
		const next = [1, 0.5, 0]
			.map((scale) => this.weavePosition(bat, baseX, baseY, scale))
			.find((p) =>
				field.isBoxClear({
					x: p.x,
					y: p.y,
					width: bat.hitboxW,
					height: bat.hitboxH,
				}),
			);
		if (!next) {
			if (
				bat.repickTimer <= 0 &&
				!this.seekPerch(bat, field) &&
				!this.beginFreeFlight(bat, field)
			) {
				bat.landsAtEnd = false;
				bat.repickTimer = BAT_AI_CONFIG.perch.repickSeconds;
			}
			this.playAnimation(bat, BatAnim.FLY, dt);
			return;
		}
		// Faces the way it is actually moving, so it turns with the swings; but not while the move is
		// near-diagonal, where the dominant axis flips frame to frame.
		const moveX = next.x - bat.x;
		const moveY = next.y - bat.y;
		if (
			Math.abs(moveX) > Math.abs(moveY) * FACING_HYSTERESIS ||
			Math.abs(moveY) > Math.abs(moveX) * FACING_HYSTERESIS
		) {
			bat.direction = facingFromVelocity(moveX, moveY);
		}
		bat.baseX = baseX;
		bat.baseY = baseY;
		bat.x = next.x;
		bat.y = next.y;
		this.climb(
			bat,
			dt,
			bat.landsAtEnd ? dist - stepPx : Infinity,
			bat.landsAtEnd ? bat.targetLiftPx : 0,
		);
		this.playAnimation(bat, BatAnim.FLY, dt);
	}

	/** Where the bat is when its line position is (`baseX`, `baseY`): that, swung sideways by `scale` of the weave. */
	private weavePosition(
		bat: Bat,
		baseX: number,
		baseY: number,
		scale: number,
	): { x: number; y: number } {
		const legX = bat.wanderTargetX - bat.legStartX;
		const legY = bat.wanderTargetY - bat.legStartY;
		const legLen = Math.hypot(legX, legY);
		if (bat.weaveAmp === 0 || scale === 0 || legLen === 0)
			return { x: baseX, y: baseY };
		const progress = Math.min(
			1,
			Math.hypot(baseX - bat.legStartX, baseY - bat.legStartY) / legLen,
		);
		// Sideways = a quarter turn from the line; the sine's envelope is zero at both ends.
		const swing =
			bat.weaveAmp *
			scale *
			Math.sin(Math.PI * progress) *
			Math.sin(2 * Math.PI * bat.weaveCycles * progress);
		return {
			x: baseX - (legY / legLen) * swing,
			y: baseY + (legX / legLen) * swing,
		};
	}

	/**
	 * The end of a flight. A free one flies on to another random spot (or, with nowhere to go, circles
	 * in place and looks again shortly); one bound for a roost hangs there — unless the player has come
	 * too close (escape instead), or the roost is no longer clear and under a wall (a crate moved),
	 * in which case it looks for another.
	 */
	private arrive(bat: Bat, field: LandingField) {
		if (!bat.landsAtEnd) {
			if (bat.repickTimer > 0) return;
			if (!this.beginFreeFlight(bat, field) && !this.seekPerch(bat, field))
				bat.repickTimer = BAT_AI_CONFIG.perch.repickSeconds;
			return;
		}
		// The flight ends within `arrivalTolerance` of the roost, not on it — and a roost is a spot
		// flush against a wall, so a pixel short is a pixel of air between the bat and the wall.
		bat.x = bat.wanderTargetX;
		bat.y = bat.wanderTargetY;
		if (this.isPlayerTooClose(bat) && this.startle(bat, field)) return;
		const { perchSlides, perchDepthPx } = BAT_AI_CONFIG.landing;
		const box = { x: bat.x, y: bat.y, width: bat.hitboxW, height: bat.hitboxH };
		if (!(
			field.isBoxClear(box) &&
			touchesSolid(field, box, perchSlides, perchDepthPx)
		)) {
			if (!this.seekPerch(bat, field)) {
				bat.landsAtEnd = false;
				bat.perchSearchTimer = BAT_AI_CONFIG.perch.searchSeconds;
			}
			return;
		}
		bat.perchSide = this.perchSideOf(field, box);
		bat.perchLiftPx = bat.targetLiftPx;
		bat.flightHeading = null;
		bat.altitude = 0;
		bat.hangTimer = this.rollHang(bat);
		this.transition(bat, BatState.HANGING);
		this.playAnimation(bat, BatAnim.IDLE, 0);
	}

	// ---------------------------------------------------------------------------------------
	// Transitions
	// ---------------------------------------------------------------------------------------

	/**
	 * Squeaks, flaps, and escapes away from the player: to a roost if one is reachable, otherwise out
	 * into the air (a free flight, looking for a wall as it goes). Returns false, changing nothing, when
	 * there is nowhere to go at all: a bat can't leave the map through the walls, so it stays put.
	 */
	private startle(bat: Bat, field: LandingField): boolean {
		const { flee } = BAT_AI_CONFIG;
		const away = Math.atan2(
			bat.centerY - player.centerY,
			bat.centerX - player.centerX,
		);
		const aimed = { heading: away, coneHalfAngle: flee.coneHalfAngle };
		const roosts = this.landingSearch(
			bat,
			field,
			flee.legTiles,
			flee.targetAttempts,
		);
		const open = this.freeSearch(
			bat,
			field,
			flee.legTiles,
			flee.targetAttempts,
		);
		const roost =
			pickLandingSpot(field, batCentre(bat), bat, { ...roosts, ...aimed }) ??
			pickLandingSpot(field, batCentre(bat), bat, roosts);
		const spot =
			roost ??
			pickLandingSpot(field, batCentre(bat), bat, { ...open, ...aimed }) ??
			pickLandingSpot(field, batCentre(bat), bat, open);
		if (!spot) return false;

		const { sounds } = bat.typeDef;
		this.playSound(bat, sounds.takeoffSound);
		this.playSound(bat, sounds.squeakSound, sounds.squeakPitchVariation);
		// That squeak was this interval's — don't follow it with another a moment later.
		bat.squeakTimer = randomInRange(sounds.squeakIntervalRange);
		this.flyTo(bat, spot, BatState.FLEEING, roost !== null, field);
		return true;
	}

	/** Starts an unhurried flight to a random clear spot in the air. False, changing nothing, when none qualified. */
	private beginFreeFlight(bat: Bat, field: LandingField): boolean {
		const { wander } = BAT_AI_CONFIG;
		const search = this.freeSearch(
			bat,
			field,
			wander.legTiles,
			wander.targetAttempts,
		);
		// Onward, within a wide cone of the way it was going; anywhere only if that finds nothing.
		const spot =
			(bat.flightHeading === null
				? null
				: pickLandingSpot(field, batCentre(bat), bat, {
						...search,
						heading: bat.flightHeading,
						coneHalfAngle: wander.turnHalfAngle,
					})) ?? pickLandingSpot(field, batCentre(bat), bat, search);
		if (!spot) return false;
		if (bat.state === BatState.HANGING)
			bat.perchSearchTimer = BAT_AI_CONFIG.perch.searchSeconds;
		this.flyTo(bat, spot, BatState.FLYING, false, field);
		return true;
	}

	/**
	 * Heads for a wall to hang from, if one is reachable from here along a clear line. False, changing
	 * nothing, when none is: the bat flies on as it was.
	 */
	private seekPerch(bat: Bat, field: LandingField): boolean {
		const { perch } = BAT_AI_CONFIG;
		const spot = pickLandingSpot(
			field,
			batCentre(bat),
			bat,
			this.landingSearch(bat, field, perch.legTiles, perch.attempts),
		);
		if (!spot) return false;
		this.flyTo(
			bat,
			spot,
			bat.state === BatState.FLEEING ? BatState.FLEEING : BatState.FLYING,
			true,
			field,
		);
		return true;
	}

	private flyTo(
		bat: Bat,
		spot: { x: number; y: number },
		state: BatState,
		landsAtEnd: boolean,
		field: LandingField,
	) {
		// Take-off starts from the height it hung at, and eases down or up to cruise from there.
		if (bat.state === BatState.HANGING) bat.altitude = bat.perchLiftPx;
		// A fresh pace for every flight: random within the bound, and forgotten once it lands.
		if (state !== BatState.FLEEING)
			bat.wanderLegSpeedFactor = randomInRange(
				BAT_AI_CONFIG.wander.speedFactor,
			);
		bat.flightHeading = Math.atan2(spot.y - bat.y, spot.x - bat.x);
		bat.baseX = bat.legStartX = bat.x;
		bat.baseY = bat.legStartY = bat.y;
		const { weave } = BAT_AI_CONFIG;
		bat.weaveAmp =
			state === BatState.FLEEING
				? 0
				: (simRandom() < 0.5 ? -1 : 1) * randomInRange(weave.amplitudePx);
		bat.weaveCycles = randomInRange(weave.cycles);
		bat.wanderTargetX = spot.x;
		bat.wanderTargetY = spot.y;
		bat.landsAtEnd = landsAtEnd;
		bat.targetLiftPx = landsAtEnd
			? this.perchLiftOf(
					field,
					{ x: spot.x, y: spot.y, width: bat.hitboxW, height: bat.hitboxH },
					bat.typeDef,
				)
			: 0;
		if (bat.state !== state) this.transition(bat, state);
	}

	private transition(bat: Bat, state: BatState) {
		bat.state = state;
		bat.stateTimer = 0;
	}

	// ---------------------------------------------------------------------------------------
	// Helpers
	// ---------------------------------------------------------------------------------------

	/** A free flight's spot: the crow's landing rules (grounded, in the player's region, clear of them), no wall needed. */
	private freeSearch(
		bat: Bat,
		field: LandingField,
		legTiles: LandingSearch['legTiles'],
		attempts: number,
	): LandingSearch {
		const clearanceTiles =
			bat.typeDef.stats.startleRadius +
			BAT_AI_CONFIG.landing.playerClearanceTiles;
		return {
			legTiles,
			attempts,
			region: componentNear(field, player.centerX, player.centerY),
			avoid: {
				x: player.centerX,
				y: player.centerY,
				radiusPx: clearanceTiles * TILE_SIZE,
			},
			flightClear: true,
		};
	}

	/** A roost's spot: a free one that is also flush under a wall, `perchDepthPx` deep. */
	private landingSearch(
		bat: Bat,
		field: LandingField,
		legTiles: LandingSearch['legTiles'],
		attempts: number,
	): LandingSearch {
		const { landing } = BAT_AI_CONFIG;
		return {
			...this.freeSearch(bat, field, legTiles, attempts),
			perchReachPx: landing.perchReachTiles * TILE_SIZE,
			perchSlides: landing.perchSlides,
			perchDepthPx: landing.perchDepthPx,
		};
	}

	/** Which side wall the roost `box` leans on, or null when it touches neither (or both, in a gap too narrow to tell). */
	private perchSideOf(field: LandingField, box: AABB): 'east' | 'west' | null {
		const east = !field.isBoxClear({ ...box, x: box.x + 1 });
		const west = !field.isBoxClear({ ...box, x: box.x - 1 });
		return east === west ? null : east ? 'east' : 'west';
	}

	/**
	 * Px to slide a hanging bat's sprite so its art, not its hitbox, meets the side wall. The profile
	 * is drawn left of the hitbox (and the mirrored one right of it), so unslid it floats short of
	 * the wall it hangs on. Front and back views already fill the hitbox.
	 */
	private perchShiftX(bat: Bat): number {
		const span = bat.typeDef.stats.hangArtSpanX[bat.direction];
		if (!span || !bat.perchSide) return 0;
		const { hitboxOffsetX, hitboxW } = bat.typeDef.stats;
		return bat.perchSide === 'east'
			? hitboxOffsetX + hitboxW - span[1]
			: hitboxOffsetX - span[0];
	}

	/**
	 * Eases `altitude` toward cruise at the climb rate; over the last `descentTiles` of a flight to a
	 * roost it tracks distance instead, down to `floorPx` — the height the bat hangs at there — on arrival.
	 * `remainingPx` is Infinity for a free flight.
	 */
	private climb(bat: Bat, dt: number, remainingPx: number, floorPx: number) {
		const { cruiseAltitudePx, climbPxPerSecond, descentTiles } =
			BAT_AI_CONFIG.flight;
		const cruise = Math.max(cruiseAltitudePx, floorPx);
		const descentPx = descentTiles * TILE_SIZE;
		const cap =
			cruise > floorPx
				? Math.min(
						cruise,
						floorPx + ((cruise - floorPx) * remainingPx) / descentPx,
					)
				: cruise;
		const step = climbPxPerSecond * dt;
		if (bat.altitude < cap) bat.altitude = Math.min(cap, bat.altitude + step);
		else
			bat.altitude =
				remainingPx <= descentPx ? cap : Math.max(cap, bat.altitude - step);
	}

	/**
	 * How far up a wall's face to draw a bat hanging under it: `hangHeightFraction` of the room the wall
	 * face has above the art. The wall is measured no deeper than `wallFacePx`, so a tall (2+ tile) wall
	 * and a 1-tile one both put the bat on the brick face, never up on the ceiling cap. A wall barely
	 * deeper than the art gives 0 (the bat sits along its bottom edge).
	 */
	private perchLiftOf(
		field: LandingField,
		box: AABB,
		typeDef: BatTypeDef,
	): number {
		const { hangHeightFraction, wallFacePx } = BAT_AI_CONFIG.landing;
		const x = Math.floor(box.x + box.width / 2);
		let depth = 0;
		while (
			depth < wallFacePx &&
			!field.isBoxClear({
				x,
				y: Math.floor(box.y) - 1 - depth,
				width: 1,
				height: 1,
			})
		)
			depth++;
		return Math.round(
			Math.max(0, depth - typeDef.stats.hangArtAbovePx) * hangHeightFraction,
		);
	}

	/** True when the player is inside this bat's startle radius — its whole perception. */
	private isPlayerTooClose(bat: Bat): boolean {
		return (
			bat.distanceTo(player.centerX, player.centerY) <=
			bat.typeDef.stats.startleRadius * TILE_SIZE
		);
	}

	/** Seconds to hang on a roost, biased by disposition. */
	private rollHang(bat: Bat): number {
		const { wander } = BAT_AI_CONFIG;
		return rollWithPersonality(
			wander.pause,
			1 - bat.wanderSeed,
			wander.personalityWeight,
		);
	}

	private playAnimation(bat: Bat, anim: BatAnim, dt: number) {
		playDirectionalAnimation(
			this.animationSystem,
			bat,
			animPrefix(bat.typeName),
			anim,
			dt,
			BAT_AI_CONFIG.frameDurations[anim],
		);
	}

	/** Places the sprite (lifted by altitude), its depth, the shadow and the debug overlays. */
	private syncDisplay(bat: Bat) {
		bat.syncSpriteToPosition();
		const airborne = bat.state !== BatState.HANGING;
		if (airborne) {
			bat.sprite.y -= bat.altitude;
			bat.sprite.zIndex = AIRBORNE_DEPTH;
		} else {
			bat.sprite.x += this.perchShiftX(bat);
			bat.sprite.y -= bat.perchLiftPx;
		}

		const shadow = bat.shadow;
		if (!shadow) return;
		const { cruiseAltitudePx, shadowMinAltitudePx } = BAT_AI_CONFIG.flight;
		shadow.visible = airborne && bat.altitude > shadowMinAltitudePx;
		if (!shadow.visible) return;
		shadow.x = bat.centerX;
		shadow.y = bat.y + bat.hitboxH;
		shadow.scale.set(
			1 -
				SHADOW_SHRINK_AT_CRUISE * Math.min(1, bat.altitude / cruiseAltitudePx),
		);
	}

	private playSound(bat: Bat, sound: string | null, pitchVariation = 0) {
		if (!sound) return;
		this.soundSystem.playAt(sound, bat.centerX, bat.centerY, pitchVariation);
	}

	private destroyBat(bat: Bat) {
		destroyAgentDisplay(bat, this.worldContainer, this.animationSystem, [
			bat.shadow,
		]);
	}
}

function batCentre(bat: Bat): { x: number; y: number } {
	return { x: bat.centerX, y: bat.centerY };
}
