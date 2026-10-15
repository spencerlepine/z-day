/**
 * DeerSystem — spawning, the AI state machine, and the damage choke point for deer.
 *
 * RodentSystem's shape (wander, bolt from the player, wander again) for an animal that lives in
 * the woods and can be shot:
 *
 *   WANDER (walk a leg ↔ pause: idle or graze) ──(player within startleRadius, or hit)──► FLEE
 *   FLEE ──(flee.totalDuration, player clear)──► WANDER
 *
 * - **Passive.** A deer never attacks and never reacts to zombies or the dog; its whole
 *   perception is the player's distance, plus being hurt. Nothing hostile targets it either: it
 *   is in none of `EnemySystem`'s or `DogSystem`'s lists, and it has no body in the
 *   `ACTOR_BLOCKS` table.
 * - **Killable, through one door.** `damageDeer` is the only way to hurt a deer — resistance,
 *   hit flash and bar, damage number, blood, the hurt cry and bolt, and on a kill the death
 *   sheet, the despawn and the loot drop. The player's attacks call it beside `damageEnemy`
 *   (melee, hitscan, blasts, burns, barbwire); don't hand-roll that sequence at a call site.
 * - **Forest only.** Spawns are held to forest-floor tiles (`MapSystem.getForestMask`), as a
 *   herd around a leader; wander and flee legs may leave the trees.
 * - **Eight-way.** The sheets carry diagonal rows, so movement faces the nearest 45°
 *   (`StepOptions.eightWay`).
 * - **Ephemeral.** Re-rolled on every chunk change and never saved, like rodents.
 *
 * Behaviour tuning is DEER_AI_CONFIG (`ai-types/deer.yaml`); per-type stats are each mob's own `stats` (`passive-mobs/`), the herd odds the `deer-herds` spawn table and the loot each mob's `lootTableId`.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { AABB } from '../../components/Physics';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { ActorKind } from '../../entities/actors/ActorCollision';
import { Direction } from '../../entities/Direction';
import { type FleeSearchConfig } from '../../entities/actors/AiConfig';
import { Deer, DeerState } from '../../entities/actors/Deer';
import { DeerAnim, type DeerTypeDef } from '../../entities/actors/DeerTypes';
import { DEER_AI_CONFIG } from '../../content/aiTypes';
import { LOOT_TABLES, lootEntries } from '../../content/lootTables';
import { passiveMobsById } from '../../content/passiveMobs';
import {
	rollSpawnCount,
	type SpawnEntry,
	SPAWN_TABLES,
} from '../../content/spawnTables';
import { biomeAllowsSpawnTable } from '../../content/biomes';
import { player } from '../../entities/actors/Player';
import {
	type LootDrop,
	resolveLootTable,
} from '../../entities/items/ItemRegistry';
import {
	DamageType,
	DEFAULT_DAMAGE_TYPE,
} from '../../entities/traits/DamageType';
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
	SpawnField,
	spawnFieldFor,
	playerCenter,
	stepAgent,
	StepOptions,
	tickFleeRoute,
	tickIntervalSound,
	tickWanderLeg,
	WanderLegEvent,
} from './AiShared';
import { PLAY_TESTING_MAP_ID } from '../../RunMode';
import { AnimationSystem } from '../render/AnimationSystem';
import { BAR_STYLES, drawBar, placeBar } from '../feedback/BarRenderer';
import { BLOOD_CHANCE, type BloodSystem } from '../feedback/BloodSystem';
import type { DamageNumberSystem } from '../feedback/DamageNumberSystem';
import type { DeathAnimationSystem } from '../feedback/DeathAnimationSystem';
import { MapChunk, MapSystem } from '../world/MapSystem';
import type { MobSave } from '../../state/globalStore';
import { SoundSystem } from '../audio/SoundSystem';
import { ContractEventType, emit } from '../../contract/Events';
import { cosmeticRandom, simRandom } from '../../Rng';

/** AnimationSystem set-name prefix for one deer type's sets. */
function animPrefix(typeName: string): string {
	return `deer_${typeName}_`;
}

/** The sheets this system plays. `death` is DeathAnimationSystem's. */
const LIVE_ANIMS = [DeerAnim.IDLE, DeerAnim.WALK, DeerAnim.RUN, DeerAnim.EAT];

/** Every deer type by mob id: the `passive-mobs/` entries driven by the deer AI. */
const DEER_TYPES = passiveMobsById<DeerTypeDef>('deer');

// TODO_PENDING: biomes and rooms will name their spawn tables; until then every forested map rolls this one.
const SPAWN_TABLE = SPAWN_TABLES['deer-herds'];
const weightsOf = (entries: readonly SpawnEntry[]) =>
	entries.map((e) => ({
		type: e.mobId,
		weight: e.weight,
		needs: e.needsMobId,
	}));
const LEADER_WEIGHTS = weightsOf(SPAWN_TABLE.entries);
const FOLLOWER_WEIGHTS = weightsOf(SPAWN_TABLE.followers);

/** The eight facings a deer can spawn looking along. */
const SPAWN_FACINGS = Object.values(Direction);

/** Max seconds a freshly spawned deer's animation is advanced, so a herd doesn't breathe in step. */
const SPAWN_ANIMATION_DESYNC_SECONDS = 2;

/** World px between the pop-up health bar and the head — the dog's. */
const HEALTH_BAR_GAP = 1;
/** zIndex fraction that sorts the bar just in front of its own deer's sprite. */
const HEALTH_BAR_DEPTH_BIAS = 0.5;

/** Debug overlay colours — green, apart from the rodent's yellow and the crow's violet. */
const DEBUG_STARTLE_COLOR = 0x66dd66;
const DEBUG_HITBOX_COLOR = 0x66dd66;

/** What `damageDeer` needs to know about a hit beyond its size. */
export interface DeerDamageOptions {
	crit?: boolean;
	damageType?: DamageType;
}

/** Scatters a kill's loot. `ItemSystem` satisfies it; injected so `actors/` needn't import it. */
export interface LootDropper {
	dropLoot(drops: LootDrop[], centerX: number, centerY: number): void;
}

export class DeerSystem {
	private deer: Deer[] = [];
	private animationSystem: AnimationSystem;
	private mapSystem: MapSystem;
	private collisionWorld: CollisionWorld;
	private camera: Camera;
	private soundSystem: SoundSystem;
	private worldContainer: Container;
	private entityLayer: Container;
	private damageNumbers: DamageNumberSystem | null = null;
	private bloodSystem: BloodSystem | null = null;
	private deathAnimations: DeathAnimationSystem | null = null;
	private lootDropper: LootDropper | null = null;
	private nextId = 0;
	private assetsLoaded = false;

	private currentChunkRef: MapChunk | null = null;
	/** Reused scratch buffer for the per-deer tile-collider broadphase query. */
	private tileColliderBuf: AABB[] = [];
	/** The one `StepOptions` every deer steps through; `step` rewrites its per-deer fields. */
	private stepOpts: StepOptions;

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
		// No `bodies`: a deer collides with walls and nothing else — see the docblock.
		this.stepOpts = {
			collisionWorld,
			buf: this.tileColliderBuf,
			animationSystem,
			setPrefix: '',
			animation: DeerAnim.WALK,
			gait: Object.values(DEER_TYPES)[0].stats.walk,
			walkSound: null,
			walkSoundInterval: DEER_AI_CONFIG.walkSoundInterval,
			soundSystem,
			eightWay: true,
		};
	}

	setDamageNumberSystem(damageNumbers: DamageNumberSystem) {
		this.damageNumbers = damageNumbers;
	}

	setBloodSystem(bloodSystem: BloodSystem) {
		this.bloodSystem = bloodSystem;
	}

	setDeathAnimationSystem(deathAnimations: DeathAnimationSystem) {
		this.deathAnimations = deathAnimations;
	}

	setLootDropper(lootDropper: LootDropper) {
		this.lootDropper = lootDropper;
	}

	async init() {
		await Promise.all(
			Object.entries(DEER_TYPES).flatMap(([typeName, typeDef]) =>
				LIVE_ANIMS.map((anim) =>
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
	 * Clears any existing deer and rolls this chunk's herd. The one choke point for populating a
	 * chunk, as on every actor system. Outdoor maps with forest floor only, and on the overworld only in biomes listing `deer-herds`. A `saved` room snapshot
	 * replaces the roll — see `RoomMobSnapshots`.
	 */
	spawnForChunk(chunk: MapChunk, saved: readonly MobSave[] | null = null) {
		this.clearAll();
		if (!this.assetsLoaded || chunk.indoor) return;

		this.currentChunkRef = chunk;
		// A transition spawns mid-frame, before the next frame's refresh — without this the
		// clearance tests would dodge the previous map's crates.
		this.collisionWorld.refresh();
		// DEV TESTING: one of every deer type, all on the spawn tile.
		if (chunk.id === PLAY_TESTING_MAP_ID) {
			for (const type of Object.keys(DEER_TYPES)) {
				const pos = playTestingScatterPosition(DEER_TYPES[type].stats);
				this.spawnSingleDeer(type, pos.x, pos.y);
			}
			return;
		}

		if (saved) {
			for (const mob of saved) {
				if (mob.kind !== ActorKind.DEER || !DEER_TYPES[mob.type]) continue;
				const deer = this.spawnSingleDeer(mob.type, mob.x, mob.y);
				if (mob.health !== null) deer.health = mob.health;
			}
			return;
		}
		const forest = this.mapSystem.getForestMask(chunk);
		// On the overworld, only where the biome lists the herd table (the forest biomes, content/data/biomes/).
		const biomeOk = (t: { col: number; row: number }) =>
			!chunk.streamed ||
			biomeAllowsSpawnTable(
				this.mapSystem.overworld.biomeAt(t.col, t.row),
				SPAWN_TABLE.id,
			);
		const field = spawnFieldFor(
			this.mapSystem,
			this.collisionWorld,
			chunk,
			playerCenter(),
		);
		const forestField = {
			...field,
			openTiles: field.openTiles.filter(
				(t) => forest[t.row * chunk.width + t.col] && biomeOk(t),
			),
		};
		if (forestField.openTiles.length === 0) return;
		if (simRandom() > SPAWN_TABLE.chance) return;
		this.spawnHerd(forestField, chunk);
	}

	/**
	 * One herd: a leader placed anywhere in the forest, then the rest around it — through the
	 * shared spawn picker both times, so every member is clearance-tested and outside the safety
	 * radius. A fawn only joins a herd that has a doe.
	 */
	private spawnHerd(field: SpawnField, chunk: MapChunk) {
		const size = rollSpawnCount(SPAWN_TABLE.count);
		const types: string[] = [rollWeighted(LEADER_WEIGHTS)];
		for (let i = 1; i < size; i++) {
			// A follower that needs another mob (a fawn, a doe) is only on offer once the herd has one.
			types.push(
				rollWeighted(
					FOLLOWER_WEIGHTS.filter((w) => !w.needs || types.includes(w.needs)),
				),
			);
		}

		const origin = { x: player.centerX, y: player.centerY };
		const { spawnSafetyRadius } = DEER_AI_CONFIG;
		const [leader] = pickSpawnPositions(
			field,
			origin,
			1,
			spawnSafetyRadius,
			() => DEER_TYPES[types[0]].stats,
		);
		if (!leader) return;
		this.spawnSingleDeer(types[0], leader.x, leader.y);

		const leaderCol = Math.floor(leader.x / TILE_SIZE);
		const leaderRow = Math.floor(leader.y / TILE_SIZE);
		const near = field.openTiles.filter(
			(t) =>
				Math.abs(t.col - leaderCol) <= DEER_AI_CONFIG.herdSpreadTiles &&
				Math.abs(t.row - leaderRow) <= DEER_AI_CONFIG.herdSpreadTiles &&
				(t.col !== leaderCol || t.row !== leaderRow),
		);
		const followers = types.slice(1);
		const positions = pickSpawnPositions(
			{ ...field, openTiles: near },
			origin,
			followers.length,
			spawnSafetyRadius,
			(i) => DEER_TYPES[followers[i]].stats,
		);
		positions.forEach((pos, i) =>
			this.spawnSingleDeer(followers[i], pos.x, pos.y),
		);
		debugRuntime.log(
			`[DEBUG] deer spawned: ${1 + positions.length}/${size} on ${chunk.id}`,
		);
	}

	private spawnSingleDeer(typeName: string, x: number, y: number): Deer {
		const typeDef = DEER_TYPES[typeName];
		const deer = new Deer(`deer_${this.nextId++}`, typeName, typeDef, x, y);
		deer.direction =
			SPAWN_FACINGS[Math.floor(simRandom() * SPAWN_FACINGS.length)];

		const idleSet = this.animationSystem.getSet(
			`${animPrefix(typeName)}${DeerAnim.IDLE}`,
		);
		deer.sprite = new Sprite(
			idleSet?.textures[`${DeerAnim.IDLE}_${Direction.DOWN}_0`],
		);
		// Depth-sorted by feet against the player, walls and trees, like the dog.
		this.entityLayer.addChild(deer.sprite);

		createDebugOverlays(deer, this.worldContainer, DEBUG_HITBOX_COLOR, [
			{
				radiusTiles: typeDef.stats.startleRadius,
				color: DEBUG_STARTLE_COLOR,
				alpha: 0.3,
			},
		]);

		// Never drawn — a deer has nothing to be alert *about* that a "!" should advertise. Exists
		// only because the shared teardown removes one unconditionally.
		deer.alertIcon = new Graphics();
		deer.alertIcon.visible = false;
		this.entityLayer.addChild(deer.alertIcon);

		deer.healthBar = new Graphics();
		deer.healthBar.visible = false;
		this.entityLayer.addChild(deer.healthBar);

		this.pickWanderTarget(deer);
		this.playPauseAnimation(
			deer,
			cosmeticRandom() * SPAWN_ANIMATION_DESYNC_SECONDS,
		);
		deer.syncSpriteToPosition();
		this.deer.push(deer);
		return deer;
	}

	clearAll() {
		for (const deer of this.deer) this.destroyDisplay(deer);
		this.deer = [];
		this.currentChunkRef = null;
	}

	/** Every deer as a room snapshot entry. */
	snapshotMobs(): MobSave[] {
		return this.deer.map((d) => ({
			kind: ActorKind.DEER,
			type: d.typeName,
			x: d.x,
			y: d.y,
			health: d.health,
		}));
	}

	/** Every live deer. Read-only view for hit tests; `deer` stays private. */
	getDeer(): readonly Deer[] {
		return this.deer;
	}

	/** Advances every on-screen deer's AI, movement, and animation. */
	update(dt: number) {
		const colliders = this.collisionWorld.actorColliders;

		for (const deer of this.deer) {
			if (!isNearCamera(deer, this.camera)) continue;

			switch (deer.state) {
				case DeerState.WANDER:
					this.updateWander(deer, dt);
					break;
				case DeerState.FLEE:
					this.updateFlee(deer, dt, colliders);
					break;
			}

			deer.syncSpriteToPosition();
			deer.updateFlash(dt);
			this.drawHealthBar(deer, dt);
			// Undisturbed only: a bolting deer is busy.
			if (deer.state === DeerState.WANDER) {
				deer.bleatTimer = tickIntervalSound(
					deer.bleatTimer,
					dt,
					deer.typeDef.sounds.bleatIntervalRange,
					deer.typeDef.sounds.bleatSound,
					deer,
					this.soundSystem,
				);
			}
		}
	}

	/**
	 * The one way to hurt a deer. Owns the whole sequence — resistance, flash and bar, damage
	 * number, blood, and either the hurt cry and a bolt or, on a kill, the death sheet, the
	 * despawn and the loot. Returns whether the hit killed. A kill splices the array, so callers
	 * iterating `getDeer()` walk it backwards.
	 */
	damageDeer(
		deer: Deer,
		amount: number,
		opts: DeerDamageOptions = {},
	): boolean {
		if (deer.isDead || amount <= 0) return false;
		amount = Math.round(
			amount * deer.buffs.damageTaken(opts.damageType ?? DEFAULT_DAMAGE_TYPE),
		);
		const killed = deer.takeDamage(amount);

		this.damageNumbers?.spawnOnEnemy(
			deer.centerX,
			deer.centerY,
			amount,
			opts.crit ?? false,
		);
		if (this.bloodSystem && cosmeticRandom() < BLOOD_CHANCE) {
			this.bloodSystem.spawnOnEnemy(
				deer.centerX,
				deer.centerY,
				deer.sprite.zIndex + 1,
			);
		}

		if (killed) {
			this.kill(deer);
			return true;
		}
		// Keyed on the deer so a burst of hits re-triggers the cry rather than stacking it.
		this.soundSystem.playAtOnce(
			deer.typeDef.sounds.hurtSound,
			deer.centerX,
			deer.centerY,
			deer.id,
		);
		if (deer.state !== DeerState.FLEE) this.startle(deer);
		return false;
	}

	/** Every deer within `radius` px of a point takes `damage` — the blast / burn-zone sweep. */
	damageDeerInRadius(
		x: number,
		y: number,
		radius: number,
		damage: number,
		damageType = DEFAULT_DAMAGE_TYPE,
	) {
		for (let i = this.deer.length - 1; i >= 0; i--) {
			const deer = this.deer[i];
			if (Math.hypot(deer.centerX - x, deer.centerY - y) <= radius)
				this.damageDeer(deer, damage, { damageType });
		}
	}

	private kill(deer: Deer) {
		this.playSound(deer, deer.typeDef.sounds.deathSound);
		// Before the teardown, while the deer still knows where it stood and which way it faced.
		this.deathAnimations?.play(deer);
		const index = this.deer.indexOf(deer);
		if (index >= 0) this.deer.splice(index, 1);
		this.destroyDisplay(deer);
		const loot = deer.typeDef.lootTableId
			? LOOT_TABLES[deer.typeDef.lootTableId]
			: null;
		if (loot && simRandom() < loot.dropChance) {
			this.lootDropper?.dropLoot(
				resolveLootTable(lootEntries(loot), loot.maxDrops),
				deer.centerX,
				deer.centerY,
			);
		}
		emit(ContractEventType.ANIMAL_KILLED, { animal_type: deer.typeName });
		debugRuntime.log(`[DEBUG] deer killed: ${deer.id} (${deer.typeName})`);
	}

	/**
	 * Walks to a random nearby spot with a pause between legs — idling or grazing — bolting the
	 * moment the player comes inside the startle radius. No pathing on a leg: the target was
	 * checked to be straight-line reachable when it was picked, as on the rodent.
	 */
	private updateWander(deer: Deer, dt: number) {
		if (this.isPlayerTooClose(deer)) {
			this.startle(deer);
			return;
		}

		if (deer.wanderPauseTimer > 0) {
			deer.wanderPauseTimer -= dt;
			this.playPauseAnimation(deer, dt);
			return;
		}

		const speed =
			deer.typeDef.stats.speed * TILE_SIZE * deer.wanderLegSpeedFactor;
		const event = tickWanderLeg(
			deer,
			dt,
			speed,
			DEER_AI_CONFIG.wander,
			(nx, ny, stepSpeed) =>
				this.step(deer, nx, ny, stepSpeed, dt, DeerAnim.WALK),
		);
		if (event === WanderLegEvent.MOVING) return;
		this.pickWanderTarget(deer);
		this.rollWanderPause(deer);
		if (event === WanderLegEvent.BLOCKED) this.playPauseAnimation(deer, dt);
	}

	/** True when the player is inside this deer's startle radius. */
	private isPlayerTooClose(deer: Deer): boolean {
		return (
			deer.distanceTo(player.centerX, player.centerY) <=
			deer.typeDef.stats.startleRadius * TILE_SIZE
		);
	}

	/**
	 * Gallops along a shared escape route (`AiShared.tickFleeRoute`) away from the player for
	 * `flee.totalDuration`, then settles into wandering — or bolts again on a fresh route if the
	 * player is still too close. Cornered, it takes any open direction (`corneredSearch`).
	 */
	private updateFlee(deer: Deer, dt: number, colliders: readonly AABB[]) {
		deer.stateTimer += dt;

		if (deer.stateTimer >= DEER_AI_CONFIG.flee.totalDuration) {
			if (this.isPlayerTooClose(deer)) {
				this.transition(deer, DeerState.FLEE);
				return;
			}
			this.settle(deer);
			return;
		}

		const chunk = this.currentChunkRef;
		if (!chunk) {
			this.playAnimation(deer, DeerAnim.IDLE, dt);
			return;
		}

		const { flee, pathing, corneredSearch } = DEER_AI_CONFIG;
		const speed = deer.typeDef.stats.runSpeed * TILE_SIZE * flee.speedFactor;
		const search = (cfg: FleeSearchConfig) =>
			pickFleeRoute(
				deer,
				chunk,
				buildIsSolid(this.mapSystem, chunk, colliders),
				this.mapSystem.getComponentGrid(chunk),
				player.centerX,
				player.centerY,
				cfg,
				pathing.maxExpansions,
				this.mapSystem.getPlayableMask(chunk),
			);
		const event = tickFleeRoute(
			deer,
			dt,
			speed,
			flee,
			pathing,
			() => search(flee.search) ?? search(corneredSearch),
			(nx, ny, stepSpeed) =>
				this.step(deer, nx, ny, stepSpeed, dt, DeerAnim.RUN),
		);
		// Cornered with no reachable escape tile: stand rather than grind a wall.
		if (event === FleeEvent.BOXED_IN || event === FleeEvent.ARRIVED)
			this.playAnimation(deer, DeerAnim.IDLE, dt);
	}

	/** Enters FLEE — the route is searched on its first frame — with the alarm snort and hooves. */
	private startle(deer: Deer) {
		this.transition(deer, DeerState.FLEE);
		this.playSound(deer, deer.typeDef.sounds.snortSound);
		this.playSound(deer, deer.typeDef.sounds.hoovesSound);
	}

	private settle(deer: Deer) {
		this.pickWanderTarget(deer);
		this.rollWanderPause(deer);
		this.transition(deer, DeerState.WANDER);
	}

	/** One frame of eight-way movement with the gait's speed-scaled animation (`AiShared.stepAgent`). */
	private step(
		deer: Deer,
		nx: number,
		ny: number,
		speed: number,
		dt: number,
		anim: DeerAnim.WALK | DeerAnim.RUN,
	): number {
		const opts = this.stepOpts;
		opts.setPrefix = animPrefix(deer.typeName);
		opts.animation = anim;
		opts.gait =
			anim === DeerAnim.RUN ? deer.typeDef.stats.run : deer.typeDef.stats.walk;
		return stepAgent(deer, nx, ny, speed, dt, opts);
	}

	private playAnimation(deer: Deer, anim: DeerAnim, dt: number) {
		playDirectionalAnimation(
			this.animationSystem,
			deer,
			animPrefix(deer.typeName),
			anim,
			dt,
			DEER_AI_CONFIG.frameDurations[anim],
		);
	}

	/** The pause between legs: grazing or standing alert, as rolled with the pause. */
	private playPauseAnimation(deer: Deer, dt: number) {
		this.playAnimation(deer, deer.grazing ? DeerAnim.EAT : DeerAnim.IDLE, dt);
	}

	/** Shows the bar for a moment after a hit, over the top of the drawn art — as the dog's does. */
	private drawHealthBar(deer: Deer, dt: number) {
		if (deer.healthBarTimer > 0) deer.healthBarTimer -= dt;
		const shown = deer.healthBarTimer > 0;
		deer.healthBar.visible = shown;
		if (!shown) return;
		const headAboveHitbox = Math.max(
			0,
			deer.hitboxOffsetY -
				this.animationSystem.headroom(
					`${animPrefix(deer.typeName)}${DeerAnim.IDLE}`,
				),
		);
		const barW = deer.hitboxW;
		const { width, height } = drawBar(
			deer.healthBar,
			barW,
			deer.healthFraction,
			BAR_STYLES.health,
		);
		placeBar(
			deer.healthBar,
			deer.centerX - width / 2,
			deer.y - headAboveHitbox - HEALTH_BAR_GAP - height,
		);
		deer.healthBar.zIndex = deer.sprite.zIndex + HEALTH_BAR_DEPTH_BIAS;
	}

	private playSound(deer: Deer, sound: string | null) {
		if (!sound) return;
		this.soundSystem.playAt(sound, deer.centerX, deer.centerY);
	}

	private transition(deer: Deer, newState: DeerState) {
		deer.state = newState;
		deer.stateTimer = 0;
		// An unsearched route either way: entering FLEE is what makes its first frame search.
		resetPathState(deer);
		deer.pathTimer = 0;
	}

	/** Never a leg out through a forest opening — a deer stays on the map it was rolled for. */
	private pickWanderTarget(deer: Deer) {
		const chunk = this.currentChunkRef;
		pickClearWanderTarget(deer, DEER_AI_CONFIG.wander, this.collisionWorld, {
			playable: chunk ? this.mapSystem.getPlayableMask(chunk) : undefined,
		});
	}

	private rollWanderPause(deer: Deer) {
		deer.wanderPauseTimer = rollWanderPause(deer, DEER_AI_CONFIG.wander);
		deer.grazing = simRandom() < DEER_AI_CONFIG.grazeChance;
	}

	private destroyDisplay(deer: Deer) {
		destroyAgentDisplay(deer, this.worldContainer, this.animationSystem, [
			deer.healthBar,
		]);
	}
}
