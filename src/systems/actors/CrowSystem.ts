/**
 * CrowSystem — spawning and the AI state machine for ambient crows.
 *
 * RodentSystem's sibling, and deliberately the same kind of file: decoration only, nothing can
 * interact with a crow, nothing about one is persisted, and an off-camera crow is skipped. What
 * differs is that a crow **flies**, and that one fact reshapes the state machine:
 *
 *   PERCHED ──(sat long enough)──► FLYING ──(lands)──► PERCHED
 *      │                             │  └──(chains, skipPauseChance)──► FLYING
 *      └──(player within startleRadius)──► FLEEING ──(lands)──► PERCHED
 *                                      └──► DEPARTING ──(out of view)──► removed
 *
 * - **Airborne means nothing is in the way.** A flight is a straight line to a landing spot
 *   picked up front (`AiShared.pickLandingSpot`) — over walls, water and crates — so there is
 *   no pathing, no stall detection and no way for a crow to be wedged. Every ground rule is
 *   applied once, to the spot: grounded, in the player's walking region, clear of colliders, and
 *   clear of the player. A spot that has since been occupied (a crate placed on it) is re-picked
 *   on arrival rather than landed on.
 * - **A flight always has somewhere to end.** The target is landable when it is picked, and a
 *   chained flight that can't find a next spot simply lands on the one it reached. An escape
 *   that finds no spot at all leaves the map instead (DEPARTING), which can't fail: it is a
 *   straight line out at constant speed, removed once off-screen or after `departMaxSeconds`.
 *   Departing crows are therefore ticked *ahead* of the camera cull — a frozen one would never
 *   be removed.
 * - **Only a crow on the ground (or about to be) can be startled.** One already in the air is
 *   leaving anyway, and a landing beside the player turns into a fresh escape rather than a
 *   touch-down followed by a bolt.
 * - **Altitude is visual.** `Crow.x/y` stay on the ground point below the bird; `altitude` lifts
 *   the sprite and spreads a shadow under it. Airborne, the sprite outranks every depth in the
 *   entity layer, so it draws over walls and the player; perched, it y-sorts like anything else.
 *
 * Spawn placement, the landing pick, interval caws, directional animation, the camera cull,
 * the weighted type roll and debug overlays are AiShared's — none of it is reimplemented here.
 * Behaviour tuning is CROW_AI_CONFIG (`ai-types/crow.yaml`); per-type stats are each mob's own `stats` (`passive-mobs/`), the odds the `ambient-crows` spawn table.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { ActorKind } from '../../entities/actors/ActorCollision';
import { Direction, facingFromVelocity } from '../../entities/Direction';
import {
	randomInRange,
	rollWithPersonality,
} from '../../entities/actors/AiConfig';
import { player } from '../../entities/actors/Player';
import { Crow, CrowState } from '../../entities/actors/Crow';
import { CrowAnim, type CrowTypeDef } from '../../entities/actors/CrowTypes';
import { CROW_AI_CONFIG } from '../../content/aiTypes';
import { passiveMobsById } from '../../content/passiveMobs';
import {
	rollSpawnCount,
	SPAWN_TABLES,
	spawnTableActive,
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
	spawnMoment,
	tableSpawnFieldFor,
} from './AiShared';
import { PLAY_TESTING_MAP_ID } from '../../RunMode';
import { AnimationSystem } from '../render/AnimationSystem';
import { MapChunk, MapLayerName, MapSystem } from '../world/MapSystem';
import type { MobSave } from '../../state/globalStore';
import { SoundSystem } from '../audio/SoundSystem';
import { cosmeticRandom, simRandom } from '../../Rng';

/** Every crow type by mob id: the `passive-mobs/` entries driven by the crow AI. */
const CROW_TYPES = passiveMobsById<CrowTypeDef>('crow');

// Rolled on every outdoor map, on the tiles whose biome lists it.
const SPAWN_TABLE = SPAWN_TABLES['ambient-crows'];
const SPAWN_WEIGHTS = SPAWN_TABLE.entries.map((e) => ({
	type: e.mobId,
	weight: e.weight,
}));

/** AnimationSystem set-name prefix for one crow type's sets. */
function animPrefix(typeName: string): string {
	return `crow_${typeName}_`;
}

/**
 * Entity-layer depth of a crow in the air. Inside that layer zIndex is a world Y, so the largest
 * safe integer outranks every wall, sprite and walk-behind tile on any map.
 */
const AIRBORNE_DEPTH = Number.MAX_SAFE_INTEGER;

/**
 * Pixels the fly sheet already draws the bird above its ground point (the model's `root.tz`).
 * Cancelled out at low altitude so a take-off starts, and a landing ends, with the feet on the
 * ground rather than with a 2–3 px hop between the idle and fly sheets.
 */
const FLY_SHEET_LIFT_PX = 2.5;

/** Shadow under an airborne crow: a flat dark ellipse that shrinks as the bird climbs. */
const SHADOW_COLOR = 0x000000;
const SHADOW_ALPHA = 0.28;
const SHADOW_RADIUS_X = 3;
const SHADOW_RADIUS_Y = 1.25;
/** Fraction of its size the shadow loses at cruise altitude. */
const SHADOW_SHRINK_AT_CRUISE = 0.35;

/** Debug overlay colours — violet, so a crow's startle ring reads apart from a rodent's yellow. */
const DEBUG_STARTLE_COLOR = 0xbb88ff;
const DEBUG_HITBOX_COLOR = 0xbb88ff;

/** The four facings a crow can spawn looking along. */
const SPAWN_FACINGS = [
	Direction.DOWN,
	Direction.UP,
	Direction.LEFT,
	Direction.RIGHT,
];

/** Max seconds a freshly spawned crow's idle animation is advanced, so a flock doesn't breathe in step. */
const SPAWN_ANIMATION_DESYNC_SECONDS = 2;

export class CrowSystem {
	private crows: Crow[] = [];
	private animationSystem: AnimationSystem;
	private mapSystem: MapSystem;
	private collisionWorld: CollisionWorld;
	private camera: Camera;
	private soundSystem: SoundSystem;
	private worldContainer: Container;
	private entityLayer: Container;
	private nextId = 0;
	private assetsLoaded = false;
	/** The current chunk's landing rules; null when nothing is spawned (indoors, before load). */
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
			Object.entries(CROW_TYPES).flatMap(([typeName, typeDef]) =>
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
	 * Clears any existing crows and rolls this chunk's flock. The one choke point for populating
	 * a chunk, as on every actor system. Outdoor maps only — a crow has no business in a room.
	 * A `saved` room snapshot replaces the roll, each crow perched where it was, if there is ground.
	 */
	spawnForChunk(chunk: MapChunk, saved: readonly MobSave[] | null = null) {
		this.clearAll();
		if (!this.assetsLoaded || chunk.indoor) return;

		// A transition spawns mid-frame, before the next frame's refresh — without this the
		// clearance tests would dodge the previous map's crates.
		this.collisionWorld.refresh();
		const hasGround = groundTestFor(chunk);
		this.landingField = {
			width: chunk.width,
			height: chunk.height,
			componentGrid: this.mapSystem.getComponentGrid(chunk),
			isBoxClear: (box) => this.collisionWorld.isBoxClear(box, true),
			hasGround,
		};

		// DEV TESTING: one of every crow type, all on the spawn tile.
		if (chunk.id === PLAY_TESTING_MAP_ID) {
			for (const type of Object.keys(CROW_TYPES)) {
				const pos = playTestingScatterPosition(CROW_TYPES[type].stats);
				this.spawnSingleCrow(type, pos.x, pos.y);
			}
			return;
		}

		if (saved) {
			for (const mob of saved) {
				if (mob.kind !== ActorKind.CROW || !CROW_TYPES[mob.type]) continue;
				if (
					hasGround(
						Math.floor(mob.x / TILE_SIZE),
						Math.floor(mob.y / TILE_SIZE),
					)
				)
					this.spawnSingleCrow(mob.type, mob.x, mob.y);
			}
			return;
		}
		if (!spawnTableActive(SPAWN_TABLE, spawnMoment())) return;
		if (simRandom() > SPAWN_TABLE.chance) return;
		const count = rollSpawnCount(SPAWN_TABLE.count);
		const types: string[] = [];
		for (let i = 0; i < count; i++) types.push(rollWeighted(SPAWN_WEIGHTS));

		// The shared picker, with the open tiles narrowed to ones that have ground under them —
		// the same rule every landing obeys.
		const field = tableSpawnFieldFor(
			this.mapSystem,
			this.collisionWorld,
			chunk,
			playerCenter(),
			SPAWN_TABLE.id,
		);
		const positions = pickSpawnPositions(
			{
				...field,
				openTiles: field.openTiles.filter((t) => hasGround(t.col, t.row)),
			},
			{ x: player.centerX, y: player.centerY },
			count,
			CROW_AI_CONFIG.spawnSafetyRadius,
			(i) => CROW_TYPES[types[i]].stats,
		);
		positions.forEach((pos, i) => this.spawnSingleCrow(types[i], pos.x, pos.y));
		debugRuntime.log(
			`[DEBUG] crows spawned: ${positions.length}/${count} on ${chunk.id}`,
		);
	}

	private spawnSingleCrow(typeName: string, x: number, y: number) {
		const typeDef = CROW_TYPES[typeName];
		const crow = new Crow(`crow_${this.nextId++}`, typeName, typeDef, x, y);
		crow.direction =
			SPAWN_FACINGS[Math.floor(simRandom() * SPAWN_FACINGS.length)];

		const idleSet = this.animationSystem.getSet(
			`${animPrefix(typeName)}${CrowAnim.IDLE}`,
		);
		crow.sprite = new Sprite(
			idleSet?.textures[`${CrowAnim.IDLE}_${Direction.DOWN}_0`],
		);
		this.entityLayer.addChild(crow.sprite);

		const shadow = new Graphics();
		shadow.ellipse(0, 0, SHADOW_RADIUS_X, SHADOW_RADIUS_Y);
		shadow.fill({ color: SHADOW_COLOR, alpha: SHADOW_ALPHA });
		shadow.visible = false;
		this.worldContainer.addChild(shadow);
		crow.shadow = shadow;

		createDebugOverlays(crow, this.worldContainer, DEBUG_HITBOX_COLOR, [
			{
				radiusTiles: typeDef.stats.startleRadius,
				color: DEBUG_STARTLE_COLOR,
				alpha: 0.3,
			},
		]);

		// Never drawn — a crow has nothing to be alert about. It exists because the shared
		// teardown removes one unconditionally, exactly as on the rodent.
		crow.alertIcon = new Graphics();
		crow.alertIcon.visible = false;
		this.worldContainer.addChild(crow.alertIcon);

		this.playAnimation(
			crow,
			CrowAnim.IDLE,
			cosmeticRandom() * SPAWN_ANIMATION_DESYNC_SECONDS,
		);
		this.syncDisplay(crow);
		this.crows.push(crow);
	}

	clearAll() {
		for (const crow of this.crows) this.destroyCrow(crow);
		this.crows = [];
		this.landingField = null;
	}

	/** Every crow that isn't already leaving, as a room snapshot entry. */
	snapshotMobs(): MobSave[] {
		return this.crows
			.filter((c) => c.state !== CrowState.DEPARTING)
			.map((c) => ({
				kind: ActorKind.CROW,
				type: c.typeName,
				x: c.x,
				y: c.y,
				health: null,
			}));
	}

	/** Every live crow. Read-only view; `crows` stays private. */
	getCrows(): readonly Crow[] {
		return this.crows;
	}

	/** Advances every crow's AI, flight and animation. */
	update(dt: number) {
		const field = this.landingField;
		if (!field) return;

		// Backwards, because a departure that finishes removes its crow mid-loop.
		for (let i = this.crows.length - 1; i >= 0; i--) {
			const crow = this.crows[i];

			// Ahead of the cull: a departing crow frozen off-camera would never be removed.
			if (crow.state === CrowState.DEPARTING) {
				if (this.updateDeparture(crow, dt)) {
					this.destroyCrow(crow);
					this.crows.splice(i, 1);
				}
				continue;
			}
			if (!isNearCamera(crow, this.camera)) continue;

			switch (crow.state) {
				case CrowState.PERCHED:
					this.updatePerched(crow, field, dt);
					break;
				case CrowState.FLYING:
				case CrowState.FLEEING:
					this.updateFlight(crow, field, dt);
					break;
			}

			this.syncDisplay(crow);
			const { sounds } = crow.typeDef;
			crow.cawTimer = tickIntervalSound(
				crow.cawTimer,
				dt,
				sounds.cawIntervalRange,
				sounds.cawSound,
				crow,
				this.soundSystem,
				sounds.cawPitchVariation,
			);
		}
	}

	// ---------------------------------------------------------------------------------------
	// States
	// ---------------------------------------------------------------------------------------

	/** Sits and idles; takes off for somewhere new once the sit is up, or bolts if the player comes close. */
	private updatePerched(crow: Crow, field: LandingField, dt: number) {
		if (this.isPlayerTooClose(crow)) {
			this.startle(crow, field);
			return;
		}
		this.playAnimation(crow, CrowAnim.IDLE, dt);
		crow.perchTimer -= dt;
		if (crow.perchTimer > 0) return;
		// Nowhere to go from here (hemmed in, or the player is standing on every candidate):
		// sit a while longer and try again, rather than retrying every frame.
		if (!this.beginWanderFlight(crow, field))
			crow.perchTimer = this.rollPerch(crow);
	}

	/**
	 * One frame of a flight toward `wanderTarget`: a straight line at flight speed, climbing to
	 * cruise after take-off and descending over the last `descentTiles` of a flight that lands.
	 */
	private updateFlight(crow: Crow, field: LandingField, dt: number) {
		const { flee } = CROW_AI_CONFIG;
		const dx = crow.wanderTargetX - crow.x;
		const dy = crow.wanderTargetY - crow.y;
		const dist = Math.hypot(dx, dy);
		if (dist <= CROW_AI_CONFIG.wander.arrivalTolerance) {
			this.arrive(crow, field);
			return;
		}

		const factor =
			crow.state === CrowState.FLEEING
				? flee.speedFactor
				: crow.wanderLegSpeedFactor;
		// Clamped so it never overshoots: overshooting flips the heading, and the facing, every frame.
		const stepPx = Math.min(
			crow.typeDef.stats.flySpeed * TILE_SIZE * factor * dt,
			dist,
		);
		crow.x += (dx / dist) * stepPx;
		crow.y += (dy / dist) * stepPx;
		crow.direction = facingFromVelocity(dx, dy);
		this.climb(crow, dt, crow.landsAtEnd ? dist - stepPx : Infinity);
		this.playAnimation(crow, CrowAnim.FLY, dt);
	}

	/**
	 * The end of a flight: chain into another if this one wasn't meant to land, otherwise touch
	 * down — unless the player has come too close (escape instead) or the spot has been taken
	 * since it was picked (fly on to another).
	 */
	private arrive(crow: Crow, field: LandingField) {
		if (!crow.landsAtEnd && this.beginWanderFlight(crow, field)) return;
		if (this.isPlayerTooClose(crow)) {
			this.startle(crow, field);
			return;
		}
		if (
			!field.isBoxClear({
				x: crow.x,
				y: crow.y,
				width: crow.hitboxW,
				height: crow.hitboxH,
			}) &&
			this.beginWanderFlight(crow, field, true)
		) {
			return;
		}
		crow.altitude = 0;
		crow.perchTimer = this.rollPerch(crow);
		this.transition(crow, CrowState.PERCHED);
		this.playAnimation(crow, CrowAnim.IDLE, 0);
	}

	/**
	 * A straight line out along `depart`, climbing to cruise. Returns true once the crow should
	 * be removed: out of the camera's view, or `departMaxSeconds` in whatever happens.
	 */
	private updateDeparture(crow: Crow, dt: number): boolean {
		crow.stateTimer += dt;
		const stepPx =
			crow.typeDef.stats.flySpeed *
			TILE_SIZE *
			CROW_AI_CONFIG.flee.speedFactor *
			dt;
		crow.x += crow.departX * stepPx;
		crow.y += crow.departY * stepPx;
		this.climb(crow, dt, Infinity);
		this.playAnimation(crow, CrowAnim.FLY, dt);
		this.syncDisplay(crow);

		if (crow.stateTimer >= CROW_AI_CONFIG.departMaxSeconds) return true;
		const sprite = crow.sprite;
		return !this.camera.isVisible(
			sprite.x - sprite.anchor.x * sprite.texture.width,
			sprite.y,
			sprite.texture.width,
			sprite.texture.height,
		);
	}

	// ---------------------------------------------------------------------------------------
	// Transitions
	// ---------------------------------------------------------------------------------------

	/** Caws, flaps, and escapes — to a perch away from the player, or off the map entirely. */
	private startle(crow: Crow, field: LandingField) {
		const { sounds } = crow.typeDef;
		this.playSound(crow, sounds.takeoffSound);
		this.playSound(crow, sounds.cawSound, sounds.cawPitchVariation);
		// That caw was this interval's — don't follow it with another a moment later.
		crow.cawTimer = randomInRange(sounds.cawIntervalRange);

		const { flee } = CROW_AI_CONFIG;
		const away = Math.atan2(
			crow.centerY - player.centerY,
			crow.centerX - player.centerX,
		);
		if (simRandom() < flee.leaveChance) {
			this.depart(crow, away);
			return;
		}
		const search = this.landingSearch(
			crow,
			field,
			flee.legTiles,
			flee.targetAttempts,
		);
		// Away from the player first; then anywhere at all that's far enough from them; then leave.
		const spot =
			pickLandingSpot(field, crowCentre(crow), crow, {
				...search,
				heading: away,
				coneHalfAngle: flee.coneHalfAngle,
			}) ?? pickLandingSpot(field, crowCentre(crow), crow, search);
		if (!spot) {
			this.depart(crow, away);
			return;
		}
		this.flyTo(crow, spot, CrowState.FLEEING, true);
	}

	/**
	 * Starts an unhurried flight to a random perch nearby. Returns false, changing nothing, when
	 * no spot qualified. `mustLand` forces this flight to end on the ground (a re-pick after the
	 * last spot was taken); otherwise `skipPauseChance` decides whether it chains on.
	 */
	private beginWanderFlight(
		crow: Crow,
		field: LandingField,
		mustLand = false,
	): boolean {
		const { wander } = CROW_AI_CONFIG;
		const spot = pickLandingSpot(
			field,
			crowCentre(crow),
			crow,
			this.landingSearch(crow, field, wander.legTiles, wander.targetAttempts),
		);
		if (!spot) return false;
		crow.wanderLegSpeedFactor = rollWithPersonality(
			wander.speedFactor,
			crow.wanderSeed,
			wander.personalityWeight,
		);
		this.flyTo(
			crow,
			spot,
			CrowState.FLYING,
			mustLand || simRandom() >= wander.skipPauseChance,
		);
		return true;
	}

	private flyTo(
		crow: Crow,
		spot: { x: number; y: number },
		state: CrowState,
		landsAtEnd: boolean,
	) {
		crow.wanderTargetX = spot.x;
		crow.wanderTargetY = spot.y;
		crow.landsAtEnd = landsAtEnd;
		this.transition(crow, state);
	}

	/** Leaves the map for good, roughly along `awayAngle`. */
	private depart(crow: Crow, awayAngle: number) {
		const angle =
			awayAngle + (simRandom() * 2 - 1) * CROW_AI_CONFIG.flee.coneHalfAngle;
		crow.departX = Math.cos(angle);
		crow.departY = Math.sin(angle);
		crow.direction = facingFromVelocity(crow.departX, crow.departY);
		crow.landsAtEnd = false;
		this.transition(crow, CrowState.DEPARTING);
	}

	private transition(crow: Crow, state: CrowState) {
		crow.state = state;
		crow.stateTimer = 0;
	}

	// ---------------------------------------------------------------------------------------
	// Helpers
	// ---------------------------------------------------------------------------------------

	/** The landing rules shared by every pick: the player's region, and well clear of the player. */
	private landingSearch(
		crow: Crow,
		field: LandingField,
		legTiles: LandingSearch['legTiles'],
		attempts: number,
	): LandingSearch {
		const clearanceTiles =
			crow.typeDef.stats.startleRadius +
			CROW_AI_CONFIG.landing.playerClearanceTiles;
		return {
			legTiles,
			attempts,
			region: componentNear(field, player.centerX, player.centerY),
			avoid: {
				x: player.centerX,
				y: player.centerY,
				radiusPx: clearanceTiles * TILE_SIZE,
			},
		};
	}

	/**
	 * Eases `altitude` toward cruise at the climb rate, capped by the descent ramp over the last
	 * `descentTiles` before a landing (`remainingPx` is Infinity for a flight that doesn't land).
	 * A cap below the current altitude takes effect at once, which is what makes the descent
	 * track distance rather than time.
	 */
	private climb(crow: Crow, dt: number, remainingPx: number) {
		const { cruiseAltitudePx, climbPxPerSecond, descentTiles } =
			CROW_AI_CONFIG.flight;
		const cap = Math.min(
			cruiseAltitudePx,
			(cruiseAltitudePx * remainingPx) / (descentTiles * TILE_SIZE),
		);
		crow.altitude = Math.max(
			0,
			Math.min(cap, crow.altitude + climbPxPerSecond * dt),
		);
	}

	/** True when the player is inside this crow's startle radius — its whole perception. */
	private isPlayerTooClose(crow: Crow): boolean {
		return (
			crow.distanceTo(player.centerX, player.centerY) <=
			crow.typeDef.stats.startleRadius * TILE_SIZE
		);
	}

	/** Seconds to sit on a perch, biased by disposition (a lazy crow sits longer). */
	private rollPerch(crow: Crow): number {
		const { wander } = CROW_AI_CONFIG;
		return rollWithPersonality(
			wander.pause,
			1 - crow.wanderSeed,
			wander.personalityWeight,
		);
	}

	private playAnimation(crow: Crow, anim: CrowAnim, dt: number) {
		playDirectionalAnimation(
			this.animationSystem,
			crow,
			animPrefix(crow.typeName),
			anim,
			dt,
			CROW_AI_CONFIG.frameDurations[anim],
		);
	}

	/** Places the sprite (lifted by altitude), its depth, the shadow and the debug overlays. */
	private syncDisplay(crow: Crow) {
		crow.syncSpriteToPosition();
		const airborne = crow.state !== CrowState.PERCHED;
		if (airborne) {
			crow.sprite.y -= crow.altitude - FLY_SHEET_LIFT_PX;
			crow.sprite.zIndex = AIRBORNE_DEPTH;
		}

		const shadow = crow.shadow;
		if (!shadow) return;
		const { cruiseAltitudePx, shadowMinAltitudePx } = CROW_AI_CONFIG.flight;
		shadow.visible = airborne && crow.altitude > shadowMinAltitudePx;
		if (!shadow.visible) return;
		shadow.x = crow.centerX;
		shadow.y = crow.y + crow.hitboxH;
		shadow.scale.set(
			1 -
				SHADOW_SHRINK_AT_CRUISE * Math.min(1, crow.altitude / cruiseAltitudePx),
		);
	}

	private playSound(crow: Crow, sound: string | null, pitchVariation = 0) {
		if (!sound) return;
		this.soundSystem.playAt(sound, crow.centerX, crow.centerY, pitchVariation);
	}

	private destroyCrow(crow: Crow) {
		destroyAgentDisplay(crow, this.worldContainer, this.animationSystem, [
			crow.shadow,
		]);
	}
}

function crowCentre(crow: Crow): { x: number; y: number } {
	return { x: crow.centerX, y: crow.centerY };
}

/**
 * Whether a tile has ground drawn under it: a non-empty `ground-base` cell. A map without that
 * layer counts as grounded everywhere, so the rule can only ever narrow a landing, never forbid
 * every one.
 */
export function groundTestFor(
	chunk: MapChunk,
): (col: number, row: number) => boolean {
	const base = chunk.layers.find((l) => l.name === MapLayerName.GROUND_BASE);
	if (!base) return () => true;
	return (col, row) =>
		col >= 0 &&
		row >= 0 &&
		col < chunk.width &&
		row < chunk.height &&
		base.data[row * chunk.width + col] !== 0;
}
