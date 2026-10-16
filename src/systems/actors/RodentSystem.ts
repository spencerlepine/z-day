/**
 * RodentSystem — spawning and the (very small) AI state machine for ambient rodents.
 *
 * The simplest AI system in the game, and deliberately so. Rodents are decoration: they add
 * movement to an otherwise static room and nothing more. Compared to DogSystem this file has
 * no combat, no target acquisition, no taming, and no persistence — what's left is wander,
 * bolt when the player gets close, wander again.
 *
 * Three consequences worth not undoing:
 *  - **Nothing can interact with a rodent.** It is not registered as a collider provider on
 *    CollisionWorld (so it never blocks the player and never catches a melee swing or a
 *    projectile), it is not in any target list, and it has no health. See Rodent.ts.
 *  - **Ephemeral.** Rodents are re-rolled on every chunk change and never saved, like wild
 *    dogs. Nothing here touches gameStore.
 *  - **The camera cull carries more weight here than elsewhere**, since there are several per
 *    map and none of them affect gameplay: an off-camera rodent is skipped entirely.
 *
 * Spawn placement, the wander leg, the escape route (search, following, jitter, stall),
 * stepping with speed-scaled animation and footsteps, the interval peep, the camera cull, the
 * weighted type roll, and debug-overlay build/teardown are all shared with EnemySystem and
 * DogSystem via AiShared — none of it is reimplemented here.
 *
 * On the "should spawn-per-chunk + tick + cull be shared?" question: three systems now have
 * that skeleton, but each fills it differently (the enemy spawns in difficulty-scaled waves,
 * the dog restores persisted tames and rolls wild ones, the rodent rolls a flat count), and
 * the mechanics inside the skeleton are *already* shared through AiShared. Extracting the
 * remaining ~15 lines of loop would mean a base class parameterised by every difference,
 * which is why it isn't done here. A fourth ambient mob that spawns exactly like this one
 * would be the point to revisit.
 *
 * The mobs themselves are content: the system drives every `passive-mobs/` entry whose aiType is
 * `rodent`, so adding a rodent is adding a YAML file. Behaviour tuning is RODENT_AI_CONFIG
 * (`ai-types/rodent.yaml`), per-type stats are each mob's own `stats`, and the spawn odds are the
 * `ambient-rodents` spawn table. There are no tuning numbers in this file.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { AABB } from '../../components/Physics';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { ActorKind } from '../../entities/actors/ActorCollision';
import { Direction } from '../../entities/Direction';
import { player } from '../../entities/actors/Player';
import { Rodent, RodentState } from '../../entities/actors/Rodent';
import type { RodentTypeDef } from '../../entities/actors/RodentTypes';
import { RODENT_AI_CONFIG } from '../../content/aiTypes';
import { passiveMobsById } from '../../content/passiveMobs';
import {
	rollSpawnCount,
	SPAWN_TABLES,
	spawnTableActive,
} from '../../content/spawnTables';
import {
	buildIsSolid,
	createDebugOverlays,
	destroyAgentDisplay,
	FleeEvent,
	isNearCamera,
	pickClearWanderTarget,
	pickFleeRoute,
	pickSpawnPositions,
	playTestingScatterPosition,
	playDirectionalAnimation,
	resetPathState,
	rollWanderPause,
	rollWeighted,
	playerCenter,
	stepAgent,
	StepOptions,
	tickFleeRoute,
	tickIntervalSound,
	tickWanderLeg,
	WanderLegEvent,
	spawnMoment,
	tableSpawnFieldFor,
} from './AiShared';
import { PLAY_TESTING_MAP_ID } from '../../RunMode';
import { AnimationSystem, FRAME_DURATION } from '../render/AnimationSystem';
import { MapChunk, MapSystem } from '../world/MapSystem';
import type { MobSave } from '../../state/globalStore';
import { SoundSystem } from '../audio/SoundSystem';
import { simRandom } from '../../Rng';

/**
 * AnimationSystem set-name prefix for one rodent type's sets. Per *type* rather than per
 * system, because unlike the dog each rodent has its own sheet folder.
 */
function animPrefix(typeName: string): string {
	return `rodent_${typeName}_`;
}

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`). */
enum RodentAnim {
	IDLE = 'idle',
	RUN = 'run',
}

/** Every rodent type by mob id: the `passive-mobs/` entries driven by the rodent AI. */
const RODENT_TYPES = passiveMobsById<RodentTypeDef>('rodent');

// Rolled on every map, on the tiles whose biome lists it (a room allows it whole).
const SPAWN_TABLE = SPAWN_TABLES['ambient-rodents'];
const SPAWN_WEIGHTS = SPAWN_TABLE.entries.map((e) => ({
	type: e.mobId,
	weight: e.weight,
}));

/** Debug overlay colours — yellow, so a rodent's startle ring reads apart from the dog's cyan. */
const DEBUG_STARTLE_COLOR = 0xffdd44;
const DEBUG_HITBOX_COLOR = 0xffdd44;

export class RodentSystem {
	private rodents: Rodent[] = [];
	private animationSystem: AnimationSystem;
	private mapSystem: MapSystem;
	private collisionWorld: CollisionWorld;
	private camera: Camera;
	private soundSystem: SoundSystem;
	private worldContainer: Container;
	private nextId = 0;
	private assetsLoaded = false;

	private currentChunkRef: MapChunk | null = null;
	/** Reused scratch buffer for the per-rodent tile-collider broadphase query. */
	private tileColliderBuf: AABB[] = [];
	/** The one `StepOptions` every rodent steps through; `step` rewrites its per-rodent fields. */
	private stepOpts: StepOptions;

	constructor(
		animationSystem: AnimationSystem,
		mapSystem: MapSystem,
		collisionWorld: CollisionWorld,
		camera: Camera,
		soundSystem: SoundSystem,
		worldContainer: Container,
	) {
		this.animationSystem = animationSystem;
		this.mapSystem = mapSystem;
		this.collisionWorld = collisionWorld;
		this.camera = camera;
		this.soundSystem = soundSystem;
		this.worldContainer = worldContainer;
		// No `bodies`: a rodent collides with walls and nothing else — see the class docblock.
		this.stepOpts = {
			collisionWorld,
			buf: this.tileColliderBuf,
			animationSystem,
			setPrefix: '',
			animation: RodentAnim.RUN,
			gait: { speed: 1, frameDuration: FRAME_DURATION },
			walkSound: null,
			walkSoundInterval: RODENT_AI_CONFIG.walkSoundInterval,
			soundSystem,
		};
	}

	async init() {
		// Concurrent: every set registers under its own key, so serializing them only adds
		// round trips to boot. Each type brings its own folder, hence the nested loop.
		await Promise.all(
			Object.entries(RODENT_TYPES).flatMap(([typeName, typeDef]) =>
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
	 * Clears any existing rodents and rolls this chunk's population. The one choke point for
	 * populating a chunk, so a future transition path gets rodents by calling this and nothing
	 * else. Nothing is restored from a save beyond a `saved` room snapshot — see `RoomMobSnapshots`.
	 */
	spawnForChunk(chunk: MapChunk, saved: readonly MobSave[] | null = null) {
		this.clearAll();
		if (!this.assetsLoaded) return;

		this.currentChunkRef = chunk;
		// A transition spawns mid-frame, after the new map's interactables but before the next
		// frame's refresh — so without this, placement would dodge the *previous* map's crates.
		this.collisionWorld.refresh();
		// DEV TESTING: one of every rodent type, all on the spawn tile.
		if (chunk.id === PLAY_TESTING_MAP_ID) {
			for (const type of Object.keys(RODENT_TYPES)) {
				const pos = playTestingScatterPosition(RODENT_TYPES[type].stats);
				this.spawnSingleRodent(type, pos.x, pos.y);
			}
			return;
		}

		if (saved) {
			for (const mob of saved) {
				if (mob.kind === ActorKind.RODENT && RODENT_TYPES[mob.type])
					this.spawnSingleRodent(mob.type, mob.x, mob.y);
			}
			return;
		}
		if (!spawnTableActive(SPAWN_TABLE, spawnMoment())) return;
		if (simRandom() > SPAWN_TABLE.chance) return;
		this.spawnBatch(chunk, rollSpawnCount(SPAWN_TABLE.count));
	}

	/**
	 * Places the rodents through the shared spawn picker (`AiShared.pickSpawnPositions`): open
	 * tiles in the player's walking region, outside the safety radius, each clearance-tested —
	 * against crates too, since a rodent is blocked by them when it moves and one spawned inside
	 * a crate was wedged for good. Types are rolled before placement so each test measures the
	 * hitbox of the rodent that will actually be placed; this matters *more* for a rodent-sized
	 * body, not less, since a neighbour's sub-tile collider reaching a pixel into an open tile
	 * is a large fraction of a 6px box.
	 */
	private spawnBatch(chunk: MapChunk, count: number) {
		if (count <= 0) return;
		const types: string[] = [];
		for (let i = 0; i < count; i++) types.push(this.pickRandomType());

		const positions = pickSpawnPositions(
			tableSpawnFieldFor(
				this.mapSystem,
				this.collisionWorld,
				chunk,
				playerCenter(),
				SPAWN_TABLE.id,
			),
			{ x: player.centerX, y: player.centerY },
			count,
			RODENT_AI_CONFIG.spawnSafetyRadius,
			(i) => RODENT_TYPES[types[i]].stats,
		);
		positions.forEach((pos, i) =>
			this.spawnSingleRodent(types[i], pos.x, pos.y),
		);
		debugRuntime.log(
			`[DEBUG] rodents spawned: ${positions.length}/${count} on ${chunk.id}`,
		);
	}

	private spawnSingleRodent(typeName: string, x: number, y: number): Rodent {
		const typeDef = RODENT_TYPES[typeName];
		const id = `rodent_${this.nextId++}`;
		const rodent = new Rodent(id, typeName, typeDef, x, y);

		const idleSet = this.animationSystem.getSet(
			`${animPrefix(typeName)}${RodentAnim.IDLE}`,
		);
		rodent.sprite = new Sprite(
			idleSet?.textures[`${RodentAnim.IDLE}_${Direction.DOWN}_0`],
		);
		rodent.sprite.x = rodent.x - rodent.hitboxOffsetX;
		rodent.sprite.y = rodent.y - rodent.hitboxOffsetY;
		this.worldContainer.addChild(rodent.sprite);

		createDebugOverlays(rodent, this.worldContainer, DEBUG_HITBOX_COLOR, [
			{
				radiusTiles: typeDef.stats.startleRadius,
				color: DEBUG_STARTLE_COLOR,
				alpha: 0.3,
			},
		]);

		// A rodent never pops the "!" — it has nothing to be alert *about*, and an icon over a
		// harmless mob would advertise a threat that doesn't exist. The Graphics exists only
		// because the shared AiActor teardown removes one unconditionally; it is never drawn.
		rodent.alertIcon = new Graphics();
		rodent.alertIcon.visible = false;
		this.worldContainer.addChild(rodent.alertIcon);

		this.pickWanderTarget(rodent);
		this.rodents.push(rodent);
		return rodent;
	}

	clearAll() {
		for (const rodent of this.rodents) {
			destroyAgentDisplay(rodent, this.worldContainer, this.animationSystem);
		}
		this.rodents = [];
		this.currentChunkRef = null;
	}

	/** Every rodent as a room snapshot entry. */
	snapshotMobs(): MobSave[] {
		return this.rodents.map((r) => ({
			kind: ActorKind.RODENT,
			type: r.typeName,
			x: r.x,
			y: r.y,
			health: null,
		}));
	}

	/** Every live rodent. Read-only view for the radar; `rodents` stays private. */
	getRodents(): Rodent[] {
		return this.rodents;
	}

	/** Advances every on-screen rodent's AI, movement, and animation. */
	update(dt: number) {
		const colliders = this.collisionWorld.actorColliders;

		for (const rodent of this.rodents) {
			if (!isNearCamera(rodent, this.camera)) continue;

			switch (rodent.state) {
				case RodentState.WANDER:
					this.updateWander(rodent, dt);
					break;
				case RodentState.SCURRY:
					this.updateScurry(rodent, dt, colliders);
					break;
			}

			rodent.syncSpriteToPosition();
			// The occasional idle peep, re-rolled after each one so a nest doesn't chorus.
			rodent.peepTimer = tickIntervalSound(
				rodent.peepTimer,
				dt,
				rodent.typeDef.sounds.peepIntervalRange,
				rodent.typeDef.sounds.peepSound,
				rodent,
				this.soundSystem,
			);
		}
	}

	/**
	 * Wanders to a random nearby spot with a frozen pause between legs, bolting the moment the
	 * player comes inside the startle radius.
	 *
	 * No pathfinding on a wander leg: the target is a short hop away and was checked to be
	 * reachable in a straight line when it was picked (`pickClearWanderTarget`), and a leg that
	 * still bumps into something ends there (`WanderLegEvent.BLOCKED`) in an ordinary pause.
	 * Pathing is reserved for the escape route, where the rodent has a reason to round a wall
	 * rather than hug it.
	 */
	private updateWander(rodent: Rodent, dt: number) {
		if (this.isPlayerTooClose(rodent)) {
			this.startle(rodent);
			return;
		}

		if (rodent.wanderPauseTimer > 0) {
			rodent.wanderPauseTimer -= dt;
			playDirectionalAnimation(
				this.animationSystem,
				rodent,
				animPrefix(rodent.typeName),
				RodentAnim.IDLE,
				dt,
			);
			return;
		}

		const speed =
			rodent.typeDef.stats.speed * TILE_SIZE * rodent.wanderLegSpeedFactor;
		const event = tickWanderLeg(
			rodent,
			dt,
			speed,
			RODENT_AI_CONFIG.wander,
			(nx, ny, stepSpeed) => this.step(rodent, nx, ny, stepSpeed, dt),
		);
		if (event === WanderLegEvent.MOVING) return;
		this.pickWanderTarget(rodent);
		this.rollWanderPause(rodent);
		if (event === WanderLegEvent.BLOCKED) {
			playDirectionalAnimation(
				this.animationSystem,
				rodent,
				animPrefix(rodent.typeName),
				RodentAnim.IDLE,
				dt,
			);
		}
	}

	/** True when the player is inside this rodent's startle radius. Its whole perception. */
	private isPlayerTooClose(rodent: Rodent): boolean {
		return (
			rodent.distanceTo(player.centerX, player.centerY) <=
			rodent.typeDef.stats.startleRadius * TILE_SIZE
		);
	}

	/**
	 * Bolts along a shared escape route (`AiShared.tickFleeRoute`) away from the player at
	 * scurry speed for `flee.totalDuration`, then settles back into wandering. The search, the
	 * following, the jitter and the re-pick on arrival or stall are the same mechanics a fleeing
	 * dog or enemy uses; what is the rodent's here is only how long it runs.
	 */
	private updateScurry(rodent: Rodent, dt: number, colliders: readonly AABB[]) {
		rodent.stateTimer += dt;

		if (rodent.stateTimer >= RODENT_AI_CONFIG.flee.totalDuration) {
			// Still inside the startle radius when the burst ends (cornered, or the player kept pace):
			// bolt again on a fresh route rather than settling and re-startling next frame — which
			// re-fired the squeak every burst. The transition alone is silent; only `startle` squeaks.
			if (this.isPlayerTooClose(rodent)) {
				this.transition(rodent, RodentState.SCURRY);
				return;
			}
			this.settle(rodent);
			return;
		}

		const chunk = this.currentChunkRef;
		if (!chunk) {
			playDirectionalAnimation(
				this.animationSystem,
				rodent,
				animPrefix(rodent.typeName),
				RodentAnim.IDLE,
				dt,
			);
			return;
		}

		const { flee, pathing } = RODENT_AI_CONFIG;
		const speed = rodent.typeDef.stats.speed * TILE_SIZE * flee.speedFactor;
		const event = tickFleeRoute(
			rodent,
			dt,
			speed,
			flee,
			pathing,
			() =>
				pickFleeRoute(
					rodent,
					chunk,
					buildIsSolid(this.mapSystem, chunk, colliders),
					this.mapSystem.getComponentGrid(chunk),
					player.centerX,
					player.centerY,
					flee.search,
					pathing.maxExpansions,
				),
			(nx, ny, stepSpeed) => this.step(rodent, nx, ny, stepSpeed, dt),
		);
		// Cornered with no reachable escape tile: freeze rather than grind a wall.
		if (event === FleeEvent.BOXED_IN || event === FleeEvent.ARRIVED) {
			playDirectionalAnimation(
				this.animationSystem,
				rodent,
				animPrefix(rodent.typeName),
				RodentAnim.IDLE,
				dt,
			);
		}
	}

	/** Enters SCURRY — the escape route is searched on its first frame — and, if the type has one, squeaks. */
	private startle(rodent: Rodent) {
		this.transition(rodent, RodentState.SCURRY);
		this.playSound(rodent, rodent.typeDef.sounds.scurrySound);
	}

	/** Leaves SCURRY for a fresh wander leg. */
	private settle(rodent: Rodent) {
		this.pickWanderTarget(rodent);
		this.rollWanderPause(rodent);
		this.transition(rodent, RodentState.WANDER);
	}

	/**
	 * One frame of movement along a unit heading, with facing, speed-scaled run animation and
	 * footstep (`AiShared.stepAgent`); returns the pixels actually covered.
	 */
	private step(
		rodent: Rodent,
		nx: number,
		ny: number,
		speed: number,
		dt: number,
	): number {
		const opts = this.stepOpts;
		opts.setPrefix = animPrefix(rodent.typeName);
		opts.gait = rodent.typeDef.stats.run;
		opts.walkSound = rodent.typeDef.sounds.walkSound;
		return stepAgent(rodent, nx, ny, speed, dt, opts);
	}

	/**
	 * Plays a positional sound, or nothing at all for a silent type. Every rodent sound is
	 * nullable today — see the TODO on `RodentSounds` — so the null case is the normal one
	 * rather than an error.
	 */
	private playSound(rodent: Rodent, sound: string | null) {
		if (!sound) return;
		this.soundSystem.playAt(sound, rodent.centerX, rodent.centerY);
	}

	private transition(rodent: Rodent, newState: RodentState) {
		rodent.state = newState;
		rodent.stateTimer = 0;
		// An unsearched route either way: entering SCURRY is what makes its first frame search.
		resetPathState(rodent);
		rodent.pathTimer = 0;
	}

	/** Starts a wander leg toward a spot the rodent can walk straight to (see AiShared). */
	private pickWanderTarget(rodent: Rodent) {
		pickClearWanderTarget(rodent, RODENT_AI_CONFIG.wander, this.collisionWorld);
	}

	private rollWanderPause(rodent: Rodent) {
		rodent.wanderPauseTimer = rollWanderPause(rodent, RODENT_AI_CONFIG.wander);
	}

	private pickRandomType(): string {
		return rollWeighted(SPAWN_WEIGHTS);
	}
}
