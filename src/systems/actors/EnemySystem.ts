/**
 * EnemySystem — spawning, AI state machine, pathfinding, and death for enemies.
 *
 * Spawn Strategy (numbers in content/config/enemy-spawning.yaml, what spawns in content/data/spawn-tables):
 *  - A room (indoor, or any map that is not streamed) declares a Difficulty; this selects the tier's mix
 *    (its spawn tables), wave pacing and caps. An initial batch spawns on entry, then periodic waves top
 *    up the enemies *near the player* (`nearbyCap`), bounded by a room-wide max. Indoors the waves stop
 *    once the room has spawned its cap's worth, so a room can be cleared, and a room emptied of wave
 *    enemies waits `roomClearedRespawnDelay` before its next wave. A map's `spawn` override replaces
 *    the cap and/or the tier. Enemies spawn on open tiles in a ring around the player (`spawnRing`).
 *  - The streamed overworld keeps a population around the player instead (`startOverworld`): waves
 *    top up the enemies within an active radius to the `overworldCap` of the tier the player stands
 *    on, each spawning off camera on a tile whose own area, biome and ground pick its mob; enemies
 *    left far behind linger, then go; static enemies (the swamp lurkers) come and go with the player.
 *  - At night the caps scale up by `nightCapMultiplier` — same tiers, a little denser.
 *
 * AI State Machine (per enemy): spawning → idle ↔ wander ↔ chase → attack → chase
 *  - idle: waits, transitions to wander after random duration or chase if player is near
 *  - wander: moves to random nearby tile, returns to idle on arrival
 *  - chase: A* pathfinding toward player, recalculated on an interval
 *  - attack: plays attack anim, deals damage, then returns to chase
 *
 * Only enemies near the camera are updated (performance cull).
 *
 * Behaviour tuning (spawn safety, wander range, path interval, timings) lives in
 * ENEMY_AI_CONFIG (EnemyTypes.ts); per-type stats live in each EnemyTypeDef, loaded from
 * content/data/hostile-mobs and bosses (`content/enemies.ts`).
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { AABB } from '../../components/Physics';
import {
	CAMERA_SHAKE_DURATION,
	CAMERA_SHAKE_INTENSITY,
	debugRuntime,
	SIM_DT,
	TILE_SIZE,
} from '../../constants';
import { drawAlertIcon } from '../feedback/AlertIcon';
import {
	applyBuff,
	buffsOf,
	playerBuffs,
	updateEntityBuffs,
} from '../../entities/traits/Buffs';
import { applyDebuff, DebuffType } from '../../entities/traits/Debuffs';
import {
	DamageType,
	DEFAULT_DAMAGE_TYPE,
} from '../../entities/traits/DamageType';
import { ActorKind } from '../../entities/actors/ActorCollision';
import { randomInRange } from '../../entities/actors/AiConfig';
import { Enemy, EnemyState, SubmergePhase } from '../../entities/actors/Enemy';
import { PathStatus } from '../../entities/Entity';
import { Direction, facing8FromAngle } from '../../entities/Direction';
import {
	AbilityKind,
	AbilityReposition,
	DEFAULT_ABILITY_ANIMATION,
	defaultMeleeAbility,
	EnemyAbility,
	holdRangeTiles,
	rollAbilityCooldown,
	selectAbility,
	ThrowAbility,
} from '../../entities/actors/EnemyAbilities';
import type { DialogSceneDef } from '../../entities/world/StoryScenes';
import { isHiddenFrom } from './PlayerCamouflage';
import {
	ENEMY_TYPES,
	enemyAnimAtlasUrl,
	enemySpriteFolders,
} from '../../content/enemies';
import {
	Difficulty,
	ENEMY_AI_CONFIG,
	enemyAnimPrefix,
	type EnemyType,
	type SubmergedConfig,
} from '../../entities/actors/EnemyTypes';
import {
	ENEMY_SPAWNING,
	nightScaledCap,
	type SpawnTierConfig,
} from '../../content/enemySpawning';
import {
	rollWaveGroup,
	SPAWN_TABLES,
	type SpawnSpot,
	spawnTableActive,
} from '../../content/spawnTables';
import {
	ITEM_REGISTRY,
	StatMultiplier,
} from '../../entities/items/ItemRegistry';
import { PLAYER_SOUNDS } from '../../entities/actors/PlayerConfig';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import {
	getWorldClock,
	globalStore,
	type MobSave,
} from '../../state/globalStore';
import { EntityCategory } from '../../contract/Categories';
import { ContractEventType, emit } from '../../contract/Events';
import { enemyContractCategoryOf } from '../../entities/ContractContent';
import { projectileMetadata } from '../../content/projectiles';
import {
	buildIsSolid,
	canSteerDirect,
	contactGap,
	createBodyScratch,
	createDebugOverlays,
	destroyAgentDisplay,
	findRoute,
	hardBodiesFor,
	FleeEvent,
	followPath,
	isNearCamera,
	jitterHeading,
	isLeavingMap,
	pickClearWanderTarget,
	pickFleeRoute,
	pickSpawnPositions,
	playDirectionalAnimation,
	repathIfDue,
	resetPathState,
	resetStallDetector,
	rollWanderPause,
	shuffled,
	spawnMoment,
	tileCenteredSpawnPosition,
	componentNear,
	separateFromBodies,
	spawnFieldFor,
	playerCenter,
	sprintSpeed,
	stallRepath,
	stepAgent,
	StepOptions,
	tickAlertIcon,
	tickFleeRoute,
	tickIntervalSound,
	tickWanderLeg,
	triggerAlertIcon,
	WanderLegEvent,
	playTestingSpawnPosition,
	withinHysteresis,
} from './AiShared';
import { PLAY_TESTING_MAP_ID, playTestingEnemyTile } from '../../RunMode';
import { AnimationSystem, FRAME_DURATION } from '../render/AnimationSystem';
import {
	BAR_STYLES,
	barHeight,
	type BarStyle,
	drawBar,
	placeBar,
} from '../feedback/BarRenderer';
import {
	createWorldText,
	WorldTextSize,
	worldTextStyle,
} from '../../ui/styles/GameText';
import { BLOOD_CHANCE, BloodSystem } from '../feedback/BloodSystem';
import { DamageNumberSystem } from '../feedback/DamageNumberSystem';
import type { DeathAnimationSystem } from '../feedback/DeathAnimationSystem';
import type { DustSystem } from '../feedback/DustSystem';
import type { ItemSystem } from '../gameplay/ItemSystem';
import {
	MapBoss,
	MapChunk,
	MapPlacedEnemy,
	MapSystem,
} from '../world/MapSystem';
import { MusicPriority, MusicSystem } from '../audio/MusicSystem';
import { SoundSystem } from '../audio/SoundSystem';
import { ThrowableSystem, THROWABLE_HITBOX } from '../gameplay/ThrowableSystem';
import { cosmeticRandom, simRandom } from '../../Rng';
import { isSleepTime } from '../../entities/world/SleepRegistry';

// Spawn sheets are a 10-frame emergence (empty → dirt mound → zombie crawls up).
// Hold the enemy in 'spawning' until the full sequence has played before it
// becomes active, so it can't attack while still climbing out of the ground.
const SPAWN_ANIM_FRAMES = 10;
const SPAWN_ANIM_DURATION = SPAWN_ANIM_FRAMES * FRAME_DURATION;

/** The item icon a hostile throw whose projectile has no sprite of its own (a plain grenade lob) is drawn as. */
const HOSTILE_THROW_ICON = 'grenade';

/** Gap in world px between the floating health bar and the sprite below it. */
const HEALTH_BAR_GAP = 1;

/**
 * Added to the enemy's depth for its overhead bar and name. Depths are whole pixels of feet-y,
 * so a fraction draws them straight after their own sprite without passing anything else.
 */
const OVERHEAD_DEPTH_BIAS = 0.5;
/** Gap between a boss's name and the top of its health bar. */
const BOSS_NAME_GAP = 1;

/**
 * White and outlined, so the name reads over anything behind it. **Deliberately not Bunker chrome**
 * (human decision, 2026-10-03): every other world bubble and bar wears the plate, but the boss's name
 * stays this bare white text with its black stroke — no plate, no border, no background.
 */
const BOSS_NAME_STYLE = worldTextStyle({ size: WorldTextSize.SMALL });
BOSS_NAME_STYLE.fontSize = WorldTextSize.SMALL * 0.9;

/**
 * Pixels from the hitbox top up to the health bar's top edge. An ordinary enemy's bar sits on its
 * hitbox; a boss's sits on top of its head, since a boss's sprite towers over its box and a bar
 * at the hitbox would be drawn across its chest. The head is the cell top (`hitboxOffsetY` above
 * the box) less the art's measured transparent headroom, so a differently drawn boss needs no
 * tuning.
 */
function healthBarRise(enemy: Enemy): number {
	const headAboveHitbox = enemy.typeDef.boss
		? Math.max(0, enemy.hitboxOffsetY - enemy.spriteHeadroom)
		: 0;
	return headAboveHitbox + barHeight(healthBarStyle(enemy)) + HEALTH_BAR_GAP;
}

/** A boss gets the taller, ticked bar. */
function healthBarStyle(enemy: Enemy): BarStyle {
	return enemy.typeDef.boss ? BAR_STYLES.boss : BAR_STYLES.health;
}

/**
 * Whether the floating health bar is up. An ordinary enemy shows it briefly after a hit; a boss
 * shows it for the whole fight — from waking until it dies or the player leaves — which is the rule
 * the old screen-anchored boss card used. DORMANT is excluded so the bar arrives with the fight,
 * on the same beat as the battle music, rather than on map entry.
 */
function isHealthBarShown(enemy: Enemy): boolean {
	if (enemy.bossId !== null) return enemy.state !== EnemyState.DORMANT;
	return enemy.healthBarTimer > 0;
}

/** Everything stacked above the hitbox — bar, plus a boss's name — so the alert icon clears it. */
function overheadClearance(enemy: Enemy): number {
	const label = enemy.nameLabel ? enemy.nameLabel.height + BOSS_NAME_GAP : 0;
	return healthBarRise(enemy) + label + HEALTH_BAR_GAP;
}

/** Debug overlay colours — yellow for awareness, red for strike reach and the hitbox. */
const DEBUG_AWARENESS_COLOR = 0xffff00;
const DEBUG_ATTACK_COLOR = 0xff0000;
const DEBUG_HITBOX_COLOR = 0xff0000;

/**
 * The set every movement — wander, chase, flee, shuffle — is drawn with, at a cadence scaled to
 * the actual speed (`EnemyTypeDef.run`). Some folders ship a `walk` sheet, but nothing loads it
 * yet; a type that wants it would pick it here for its wander.
 */
const ENEMY_MOVE_ANIMATION = 'run';
const ENEMY_IDLE_ANIMATION = 'idle';

/** The sheets a `submerged` type's pop-up cycle plays — see `SubmergedConfig`. */
const SUBMERGED_ANIMATIONS = {
	under: 'underwater',
	emerge: 'emerge',
	notice: 'notice',
	surfaced: 'creep',
	throw: 'throw',
	sink: 'plop',
} as const;

// TODO-HUMAN: remove before release. One of every hostile type spread over the 60-70 tile box on the play-testing map, clear of the player.
// Derived from `ENEMY_TYPES` so a new type appears here the moment it is declared. A
// boss is placed by `spawnDevBosses` instead; a `submerged` type is left out, since it can only
// stand on water and the play-testing map has none.
function devTestHostileMobPlacements(chunk: MapChunk): MapPlacedEnemy[] {
	if (chunk.id !== PLAY_TESTING_MAP_ID) return [];
	return Object.keys(ENEMY_TYPES)
		.filter((type) => !ENEMY_TYPES[type].boss && !ENEMY_TYPES[type].submerged)
		.map((type, i) => ({
			id: `dev_${type}`,
			type,
			...playTestingEnemyTile(i),
		}));
}

/**
 * Seconds between persisted writes of a boss's health while it is only auto-healing.
 *
 * Coarse because the save is IndexedDB and the fight is minutes long; the cost of being up to
 * this far out of date is at most this many seconds of regeneration lost on a reload. Damage
 * and leaving the map write immediately, so nothing the player *does* is ever missed.
 */
const BOSS_HEALTH_WRITE_INTERVAL = 2;

/**
 * Every animation set a sprite folder must load: the union of the `animations` of every type that
 * draws from it. Unioned rather than read off one type, because a folder can be shared (every
 * placeholder zombie uses one) and a set missing from the load is a silent animation fallback.
 */
function animationsForFolder(folder: string): string[] {
	const anims = new Set<string>();
	for (const def of Object.values(ENEMY_TYPES))
		if (def.sprite === folder)
			for (const anim of def.animations) anims.add(anim);
	return [...anims];
}

/** Per-hit modifiers for `EnemySystem.damageEnemy`. */
export interface DamageOptions {
	/** Renders the floating damage number as a critical hit. */
	crit?: boolean;
	/**
	 * What kind of harm this is, for the target's resistances to key off. Omit for physical, which
	 * is every gun, blade and ordinary blast — see DamageType.ts.
	 */
	damageType?: DamageType;
	/**
	 * Forces the enemy into CHASE regardless of its awareness radius. Set by attacks that
	 * can land from beyond it — gunfire, explosions, burning ground — so a hit from cover
	 * still draws aggro. Melee doesn't need it; the enemy is already aware at that range.
	 */
	alert?: boolean;
	/**
	 * What landed the hit — a weapon or item id, an affliction, a hazard — reported as the AI
	 * contract's `enemy_killed` source. Omitted reads `unknown`.
	 */
	source?: string;
}

/** What `damagePlayer` reports when a caller names no source. */
const UNKNOWN_DAMAGE_SOURCE = 'unknown';

/** Outcome of a `damageEnemy` call. `enemy` stays valid even when it was killed. */
export interface DamageResult {
	killed: boolean;
	enemy: Enemy;
}

export class EnemySystem {
	private enemies: Enemy[] = [];
	/** The source of the last damage that reached the player — `player_died`'s cause. Runtime only. */
	lastPlayerDamageSource = UNKNOWN_DAMAGE_SOURCE;
	private animationSystem: AnimationSystem;
	private mapSystem: MapSystem;
	private collisionWorld: CollisionWorld;
	private camera: Camera;
	private soundSystem: SoundSystem;
	private worldContainer: Container;

	/**
	 * The depth-sorted stage layer the enemy *sprites* live in, so an enemy draws in front of
	 * the player when its feet are below the player's. Everything else an enemy owns (health
	 * bar, alert icon, debug overlays) stays in `worldContainer` at its previous depth.
	 */
	private entityLayer: Container;
	private bloodSystem: BloodSystem | null = null;
	private throwableSystem: ThrowableSystem | null = null;
	private damageNumbers: DamageNumberSystem | null = null;
	private itemSystem: ItemSystem | null = null;
	private dustSystem: DustSystem | null = null;
	private deathAnimations: DeathAnimationSystem | null = null;
	private musicSystem: MusicSystem | null = null;
	private onDialogScene: ((scene: DialogSceneDef) => void) | null = null;
	private nextId = 0;
	private assetsLoaded = false;
	private playerDead = false;

	private spawnTimer = 0;
	private nextSpawnDelay = 0;
	private currentMaxCount = 0;
	private currentNearbyCap = 0;
	/** Wave enemies this visit may still spawn — finite indoors, see `spawnForChunk`. */
	private spawnBudget = 0;
	/** Whether an indoor room had wave enemies last frame — its drop to none starts the cleared delay. */
	private roomOccupied = false;
	private currentDifficulty = Difficulty.SAFE;
	private currentWaveConfig: SpawnTierConfig | null = null;
	/** On the streamed overworld: the population follows the player (`startOverworld`), not a room's count. */
	private overworld = false;
	/** Seconds to the next `updateStatic` check. */
	private staticCheckTimer = 0;
	private currentChunkRef: MapChunk | null = null;
	/** Reused scratch buffer for the per-enemy tile-collider broadphase query. */
	private tileColliderBuf: AABB[] = [];
	/** Reused scratch for the actor body rules — see `AiShared.BodyScratch`. */
	private bodyScratch = createBodyScratch();
	/**
	 * The one `StepOptions` every enemy steps through, its per-enemy fields rewritten in `step`
	 * rather than a fresh object allocated per enemy per frame.
	 */
	private stepOpts: StepOptions;
	/** Sprite folders whose every set ships diagonal rows, so their types face eight ways (`init`). */
	private eightWayFolders = new Set<string>();
	/**
	 * Seconds of enemy updates so far — the clock `Enemy.throwClearance.checkedAt` is stamped
	 * from. Only ever compared against itself, so it needn't be wall time or persist.
	 */
	private clock = 0;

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
		this.stepOpts = {
			collisionWorld,
			buf: this.tileColliderBuf,
			animationSystem,
			setPrefix: '',
			animation: ENEMY_MOVE_ANIMATION,
			gait: { speed: 1, frameDuration: FRAME_DURATION },
			walkSound: null,
			walkSoundInterval: ENEMY_AI_CONFIG.walkSoundInterval,
			soundSystem,
		};
	}

	setBloodSystem(bloodSystem: BloodSystem) {
		this.bloodSystem = bloodSystem;
	}

	setThrowableSystem(throwableSystem: ThrowableSystem) {
		this.throwableSystem = throwableSystem;
	}

	/** Optional like every other feedback system here: without it, an enemy just vanishes. */
	setDeathAnimationSystem(deathAnimations: DeathAnimationSystem) {
		this.deathAnimations = deathAnimations;
	}

	setDamageNumberSystem(dns: DamageNumberSystem) {
		this.damageNumbers = dns;
	}

	/** Optional — used only for the ground-smash impact puff. */
	setDustSystem(dustSystem: DustSystem) {
		this.dustSystem = dustSystem;
	}

	/**
	 * Injected so an enemy can start a conversation — see `EnemyTypeDef.dialogScene`. The system
	 * hands over the scene and nothing more; whether it has already been played, and everything
	 * about pausing the game for it, belongs to `StoryDirector`.
	 */
	setOnDialogScene(cb: (scene: DialogSceneDef) => void) {
		this.onDialogScene = cb;
	}

	/** Needed so a kill drops loot — see `damageEnemy`, the only caller. */
	setItemSystem(itemSystem: ItemSystem) {
		this.itemSystem = itemSystem;
	}

	/**
	 * Optional — used only for the boss battle track.
	 *
	 * The override lives here rather than in the game loop because the trigger is the boss
	 * *noticing the player*, which is a transition this system already owns; asking the loop to
	 * detect it would mean re-deriving awareness outside the state machine.
	 */
	setMusicSystem(musicSystem: MusicSystem) {
		this.musicSystem = musicSystem;
	}

	/**
	 * Suspends aggro while the player is dead. Enemies already chasing or attacking
	 * drop back to wandering so they don't keep swinging at a corpse.
	 */
	setPlayerDead(dead: boolean) {
		this.playerDead = dead;
		if (dead) {
			for (const enemy of this.enemies) {
				if (
					enemy.state === EnemyState.CHASE ||
					enemy.state === EnemyState.ATTACK
				) {
					enemy.state = EnemyState.WANDER;
					enemy.stateTimer = 0;
					resetPathState(enemy);
					// Drop any half-performed strike, so a swing committed at the moment the player
					// died can't land on the next thing this enemy attacks.
					enemy.activeAbility = null;
				}
				// The fight is over, so the battle track hands back to the map's ambient — the death
				// screen over boss music would read as still being in combat. Outside the state check:
				// a boss that was fleeing or wandering at the moment of death still owns the music.
				if (enemy.bossId !== null) this.endBossMusic(enemy);
			}
		}
	}

	/**
	 * Loads every animation set for every distinct enemy sprite folder. Driven off
	 * ENEMY_TYPES rather than a hand-written list, so registering a new enemy type needs
	 * no change here — its art is picked up from its own `sprite` field.
	 */
	async init() {
		// Loaded concurrently: every set registers under its own key, so there is no ordering
		// between them, and awaiting one sheet at a time made boot a chain of round trips
		// (folders × animations) rather than one batch.
		const loads: Promise<void>[] = [];
		for (const folder of enemySpriteFolders()) {
			const prefix = enemyAnimPrefix(folder);
			// Keyed by folder rather than by type, because two types may share one folder — and
			// `animations` is declared per type, so the sets are unioned per folder here.
			for (const anim of animationsForFolder(folder)) {
				loads.push(
					this.animationSystem.load(
						`${prefix}${anim}`,
						enemyAnimAtlasUrl(folder, anim),
					),
				);
			}
		}
		await Promise.all(loads);
		// A folder is eight-way only if every set it loads has the diagonal rows: a type that faced
		// `down_right` with a four-way idle would freeze on its last frame. Everything else stays
		// four-way, which is every sheet drawn before the generator could render diagonals.
		for (const folder of enemySpriteFolders()) {
			const prefix = enemyAnimPrefix(folder);
			const eightWay = animationsForFolder(folder).every((anim) => {
				const counts = this.animationSystem.getSet(
					`${prefix}${anim}`,
				)?.frameCounts;
				return (
					!!counts?.[`${anim}_${Direction.DOWN_RIGHT}`] &&
					!!counts[`${anim}_${Direction.UP_RIGHT}`]
				);
			});
			if (eightWay) this.eightWayFolders.add(folder);
		}
		this.assetsLoaded = true;
	}

	/**
	 * Clears any existing enemies and starts populating a chunk.
	 *
	 * A room (anything not streamed) runs the room model: an initial batch per its difficulty, then
	 * recurring waves up to the tier's caps; indoors the waves stop once the room has spawned its
	 * budget, so it can be cleared. A SAFE (or difficulty-less) room spawns nothing. A `saved` room
	 * snapshot replaces the initial batch — see `RoomMobSnapshots`; the waves still top it up to the
	 * cap. A `prewarmed` room (adjacent to the last one) rolls its initial batch already risen.
	 *
	 * The streamed overworld runs a population that follows the player instead — see
	 * `startOverworld`. Called once on arriving there, never on crossing between its areas.
	 */
	spawnForChunk(
		chunk: MapChunk,
		saved: readonly MobSave[] | null = null,
		prewarmed = false,
	) {
		this.clearAll();
		if (!this.assetsLoaded) return;

		// Held for every map, not only ones that spawn waves: the boss paths on a SAFE map too.
		this.currentChunkRef = chunk;
		// A transition spawns mid-frame, after the new map's interactables but before the next
		// frame's refresh — so without this, placement would dodge the *previous* map's crates.
		this.collisionWorld.refresh();

		// Before the difficulty gate, deliberately: a boss is authored content, not part of the
		// wave roll, so it stands on a SAFE map exactly as it does on a HELL one. This is also the
		// single choke point that gives every room-transition path boss spawning for free — the
		// same arrangement DogSystem.spawnForChunk uses for tamed dogs.
		this.spawnBoss(chunk);
		this.spawnDevBosses(chunk);

		if (chunk.streamed) {
			this.startOverworld(chunk, saved);
			return;
		}

		// Authored placements are likewise content, not part of the wave roll.
		this.spawnPlaced(chunk);

		const diff = chunk.spawn?.tier ?? chunk.difficulty ?? Difficulty.SAFE;
		const tier = ENEMY_SPAWNING.tiers[diff];
		let maxCount = chunk.spawn?.maxEnemies ?? tier?.maxEnemies ?? 0;
		if (maxCount > 0 && chunk.indoor && chunk.spawn?.maxEnemies === undefined) {
			const roomCap = Math.max(
				1,
				Math.floor(
					(chunk.width * chunk.height) / ENEMY_SPAWNING.indoorTilesPerEnemy,
				),
			);
			maxCount = Math.min(maxCount, roomCap);
		}
		if (maxCount === 0) return;

		this.currentMaxCount = maxCount;
		this.currentNearbyCap = Math.min(tier.nearbyCap, maxCount);
		this.currentDifficulty = diff;
		this.currentWaveConfig = tier;
		// A room holds one cap's worth per visit and then stays cleared; outdoors the waves never end.
		const night = this.isNight();
		this.spawnBudget = chunk.indoor
			? nightScaledCap(maxCount, night)
			: Infinity;

		if (saved) {
			this.reviveSaved(saved);
			this.spawnBudget -= this.waveEnemyCount();
		} else {
			this.spawnBatch(
				chunk,
				Math.min(tier.initialCount, nightScaledCap(maxCount, night)),
				prewarmed,
			);
		}
		this.scheduleNextSpawn(tier);
		// Coming back into a room left cleared holds off its next wave just like clearing it in place.
		if (chunk.indoor && saved && this.waveEnemyCount() === 0)
			this.nextSpawnDelay = ENEMY_SPAWNING.roomClearedRespawnDelay;
		this.roomOccupied = this.waveEnemyCount() > 0;
	}

	/**
	 * The overworld's population: it follows the player rather than filling a room. Waves top up the
	 * live wave enemies within `overworld.activeRadiusTiles` of the player to the `overworldCap` of the
	 * tier they stand in, at that tier's pacing (`updateOverworldWaves`); each one spawns off camera,
	 * already risen, on a tile whose own area, biome and ground pick its mob (`spawnOverworldBatch`).
	 * Enemies left far behind linger, then go (`updateLinger`); static enemies come and go with the
	 * player (`updateStatic`). A `saved` snapshot (a door round trip) puts the population back.
	 */
	private startOverworld(chunk: MapChunk, saved: readonly MobSave[] | null) {
		this.overworld = true;
		this.spawnBudget = Infinity;
		this.staticCheckTimer = 0;
		const tier = ENEMY_SPAWNING.tiers[this.overworldTierAtPlayer()];
		if (saved) this.reviveSaved(saved);
		else
			this.spawnOverworldBatch(
				chunk,
				Math.min(
					tier.initialCount,
					nightScaledCap(tier.overworldCap, this.isNight()),
				),
			);
		// A safe tier has no pacing of its own: the first wave after leaving it waits a full wilderness
		// interval rather than firing the moment the player steps off it.
		this.scheduleNextSpawn(
			tier.interval[1] > 0
				? tier
				: ENEMY_SPAWNING.tiers[ENEMY_SPAWNING.overworld.wildernessTier],
		);
	}

	/**
	 * Plays `seconds` of every emergence still in progress at once. The door path spawns at black,
	 * so this backdates the climb out of the ground to the moment the player hit the door.
	 */
	advanceEmergence(seconds: number) {
		for (const enemy of this.enemies) {
			for (
				let t = 0;
				t < seconds && enemy.state === EnemyState.SPAWNING;
				t += SIM_DT
			)
				this.updateSpawning(enemy, SIM_DT);
		}
	}

	/** Revives every enemy of a room snapshot. */
	private reviveSaved(saved: readonly MobSave[]) {
		for (const mob of saved)
			if (mob.kind === ActorKind.ENEMY) this.reviveEnemy(mob);
	}

	/** Puts a snapshotted enemy back where it stood, already risen — no emergence, no spawn cry. */
	private reviveEnemy(mob: MobSave) {
		const typeName = mob.type as EnemyType;
		if (!ENEMY_TYPES[typeName]) return;
		const enemy = this.createEnemy(typeName, mob.x, mob.y, true);
		if (mob.health !== null) enemy.health = mob.health;
		if (mob.inventory)
			enemy.inventory = mob.inventory.map((entry) => ({ ...entry }));
		this.transition(enemy, EnemyState.IDLE);
	}

	/** Every wave enemy as a room snapshot entry. The boss is left out — it has `bossHealth`. */
	snapshotMobs(): MobSave[] {
		const mobs: MobSave[] = [];
		for (const e of this.enemies) {
			if (e.bossId !== null || e.placementId !== null) continue;
			mobs.push({
				kind: ActorKind.ENEMY,
				type: e.typeName,
				x: e.x,
				y: e.y,
				health: e.health,
				inventory:
					e.inventory.length > 0
						? e.inventory.map((entry) => ({ ...entry }))
						: undefined,
			});
		}
		return mobs;
	}

	private isNight(): boolean {
		return isSleepTime(globalStore.getState().timeOfDay);
	}

	private scheduleNextSpawn(tier: SpawnTierConfig) {
		this.spawnTimer = 0;
		this.nextSpawnDelay = randomInRange(tier.interval);
	}

	/**
	 * Places up to `count` enemies in a room through the shared spawn picker: open tiles in the
	 * player's walking region, outside the safety radius, each clearance-tested for the type that
	 * will stand there. A wave is short when the map runs out of clear tiles — never wedged.
	 *
	 * Types are rolled before placement so the clearance test measures the right hitbox: the
	 * Sand Golem's box is half again a shambler's. A room has no biome or forest, so its tier's mix
	 * is all that rolls (`rollWaveGroup`). A group (a table's `count` over one) fills several of the
	 * wave's slots, its members placed like any other wave enemy; one cut short by the wave's count
	 * arrives short.
	 */
	private spawnBatch(chunk: MapChunk, count: number, risen = false) {
		if (count <= 0) return;
		const spot: SpawnSpot = {
			mapId: chunk.id,
			tier: this.currentDifficulty,
			biome: null,
			forestFloor: false,
			...spawnMoment(),
		};
		const types: EnemyType[] = [];
		for (let i = 0; i < count && types.length < count; i++) {
			// A SAFE map has no table; only the perf harness's debugSpawnMany reaches here on one.
			const group = rollWaveGroup(spot);
			types.push(
				...(group.length > 0
					? group
					: rollWaveGroup({ ...spot, tier: Difficulty.MODERATE })),
			);
		}
		types.length = Math.min(types.length, count);

		const { spawnRing } = ENEMY_SPAWNING;
		const positions = pickSpawnPositions(
			spawnFieldFor(this.mapSystem, this.collisionWorld, chunk, playerCenter()),
			{ x: player.centerX, y: player.centerY },
			types.length,
			spawnRing.min,
			(i) => ENEMY_TYPES[types[i]].stats,
			spawnRing.max,
		);
		positions.forEach((pos, i) => {
			const enemy = this.createEnemy(types[i], pos.x, pos.y, risen);
			if (risen) this.transition(enemy, EnemyState.IDLE);
		});
		this.spawnBudget -= positions.length;
	}

	/** The tier of an overworld tile: its area's, or the wilderness tier between areas. */
	private overworldTierAt(col: number, row: number): Difficulty {
		return (
			this.mapSystem.overworld.areaAt(col, row)?.difficulty ??
			ENEMY_SPAWNING.overworld.wildernessTier
		);
	}

	private overworldTierAtPlayer(): Difficulty {
		return this.overworldTierAt(
			Math.floor(player.centerX / TILE_SIZE),
			Math.floor(player.centerY / TILE_SIZE),
		);
	}

	/**
	 * Places up to `count` overworld wave enemies around the player, each rolled from its own tile's
	 * rules (`rollWaveGroup`: the area's tier, the biome's tables, forest floor), so a ring across a
	 * border spawns both sides' mobs. A candidate tile is within `ringOuterTiles` of the player but
	 * outside the camera by `offCameraMarginTiles`, walkable and loaded (an unstreamed cell is solid),
	 * and in the player's walking region. The enemy arrives risen and idle — the climb out of the
	 * ground would play unseen. Short when no tile qualifies, never wedged.
	 */
	private spawnOverworldBatch(chunk: MapChunk, count: number) {
		if (count <= 0) return;
		const o = ENEMY_SPAWNING.overworld;
		const solid = this.mapSystem.getSolidGrid(chunk);
		const components = this.mapSystem.getComponentGrid(chunk);
		const forest = this.mapSystem.getForestMask(chunk);
		const pcol = Math.floor(player.centerX / TILE_SIZE);
		const prow = Math.floor(player.centerY / TILE_SIZE);
		const region = componentNear(
			{ width: chunk.width, componentGrid: components },
			player.centerX,
			player.centerY,
		);
		const margin = o.offCameraMarginTiles * TILE_SIZE;
		const candidates: { col: number; row: number }[] = [];
		for (
			let row = Math.max(0, prow - o.ringOuterTiles);
			row <= Math.min(chunk.height - 1, prow + o.ringOuterTiles);
			row++
		) {
			for (
				let col = Math.max(0, pcol - o.ringOuterTiles);
				col <= Math.min(chunk.width - 1, pcol + o.ringOuterTiles);
				col++
			) {
				const i = row * chunk.width + col;
				if (solid[i] === 1 || components[i] !== region) continue;
				if (
					this.camera.isVisible(
						col * TILE_SIZE - margin,
						row * TILE_SIZE - margin,
						TILE_SIZE + margin * 2,
						TILE_SIZE + margin * 2,
					)
				)
					continue;
				candidates.push({ col, row });
			}
		}
		// A tile index -> still free to stand on: a group's members take tiles round their leader's.
		const free = new Set(candidates.map((t) => t.row * chunk.width + t.col));
		const place = (type: EnemyType, col: number, row: number): boolean => {
			const i = row * chunk.width + col;
			if (!free.has(i)) return false;
			const { hitboxW, hitboxH } = ENEMY_TYPES[type].stats;
			const pos = tileCenteredSpawnPosition(col, row, hitboxW, hitboxH);
			if (
				!this.collisionWorld.isBoxClear(
					{ x: pos.x, y: pos.y, width: hitboxW, height: hitboxH },
					true,
				)
			)
				return false;
			free.delete(i);
			const enemy = this.createEnemy(type, pos.x, pos.y, true);
			this.transition(enemy, EnemyState.IDLE);
			return true;
		};
		const moment = spawnMoment();
		const spread = ENEMY_SPAWNING.groupSpreadTiles;
		let placed = 0;
		for (const { col, row } of shuffled(candidates)) {
			if (placed >= count) break;
			const [leader, ...rest] = rollWaveGroup({
				mapId: chunk.id,
				tier: this.overworldTierAt(col, row),
				biome: this.mapSystem.overworld.biomeAt(col, row),
				forestFloor: forest[row * chunk.width + col] === 1,
				...moment,
			});
			if (!leader || !place(leader, col, row)) continue;
			placed++;
			// The rest of a group on free tiles within `groupSpreadTiles` of its leader; short when
			// there is no room, or when the wave's count runs out.
			const around: { col: number; row: number }[] = [];
			for (let dy = -spread; dy <= spread; dy++)
				for (let dx = -spread; dx <= spread; dx++)
					if (dx || dy) around.push({ col: col + dx, row: row + dy });
			const spots = shuffled(around);
			for (const type of rest) {
				if (placed >= count) break;
				while (spots.length > 0) {
					const t = spots.pop()!;
					if (place(type, t.col, t.row)) {
						placed++;
						break;
					}
				}
			}
		}
	}

	/** Chebyshev tiles from the player to an enemy's centre. */
	private tilesFromPlayer(enemy: Enemy): number {
		return (
			Math.max(
				Math.abs(enemy.centerX - player.centerX),
				Math.abs(enemy.centerY - player.centerY),
			) / TILE_SIZE
		);
	}

	/** Whether an enemy is part of the wave population: not a boss, not a static placement. */
	private isWaveEnemy(enemy: Enemy): boolean {
		return enemy.bossId === null && enemy.placementId === null;
	}

	/**
	 * One overworld frame of wave pacing. The count is local — live wave enemies within
	 * `activeRadiusTiles` (wildlife aside) — and the cap and pacing are the tier the player stands
	 * on; the map-wide `overworld.maxEnemies` is only a safety ceiling. The timer runs only while
	 * under the cap and carries across an area border, so crossing one never spawns at once.
	 */
	private updateOverworldWaves(dt: number) {
		const chunk = this.currentChunkRef;
		if (!chunk) return;
		const o = ENEMY_SPAWNING.overworld;
		const night = this.isNight();
		const tier = ENEMY_SPAWNING.tiers[this.overworldTierAtPlayer()];
		const cap = nightScaledCap(tier.overworldCap, night);
		const ceiling = nightScaledCap(o.maxEnemies, night);
		let near = 0;
		let total = 0;
		for (const enemy of this.enemies) {
			if (!this.isWaveEnemy(enemy)) continue;
			total++;
			if (
				!enemy.typeDef.wildlife &&
				this.tilesFromPlayer(enemy) <= o.activeRadiusTiles
			)
				near++;
		}
		if (near >= cap || total >= ceiling) return;
		this.spawnTimer += dt;
		if (this.spawnTimer < this.nextSpawnDelay) return;
		const [batchMin, batchMax] = tier.batch;
		const batchSize =
			batchMin + Math.floor(simRandom() * (batchMax - batchMin + 1));
		this.spawnOverworldBatch(
			chunk,
			Math.min(batchSize, cap - near, ceiling - total),
		);
		this.scheduleNextSpawn(tier);
	}

	/**
	 * Lingers then despawns an overworld wave enemy left behind: past `despawnRadiusTiles` its timer
	 * runs, back inside (or chasing the player) it resets, and at `lingerSeconds` it is removed
	 * silently — never while the camera could see it. Returns whether it was removed. Bosses and static
	 * enemies have their own rules and never come here.
	 */
	private updateLinger(enemy: Enemy, index: number, dt: number): boolean {
		const o = ENEMY_SPAWNING.overworld;
		if (
			this.tilesFromPlayer(enemy) <= o.despawnRadiusTiles ||
			enemy.state === EnemyState.CHASE ||
			enemy.state === EnemyState.ATTACK
		) {
			enemy.lingerTimer = 0;
			return false;
		}
		enemy.lingerTimer += dt;
		if (
			enemy.lingerTimer < o.lingerSeconds ||
			this.camera.isVisible(enemy.x, enemy.y, enemy.hitboxW, enemy.hitboxH)
		)
			return false;
		this.removeQuietly(index);
		return true;
	}

	/**
	 * Brings what stands at a fixed spot of the overworld up and down with the player, every
	 * `staticCheckSeconds`: the areas' bosses (`refreshBosses`), and the static enemies
	 * (`chunk.placedEnemies`, from the spawn tables' `placement`): one within `staticRadiusTiles` whose tile
	 * is loaded comes up on its spot at full health, unless it was killed less than its table's
	 * `respawnDelay` ago; one past `staticDespawnTiles` is put away silently. They never count toward
	 * the wave population, linger or despawn by its rules.
	 */
	private updateStatic(dt: number) {
		const chunk = this.currentChunkRef;
		if (!chunk) return;
		this.staticCheckTimer -= dt;
		if (this.staticCheckTimer > 0) return;
		const o = ENEMY_SPAWNING.overworld;
		this.staticCheckTimer = o.staticCheckSeconds;
		this.refreshBosses(chunk);
		if (!chunk.placedEnemies?.length) return;
		const live = new Set<string>();
		for (let i = this.enemies.length - 1; i >= 0; i--) {
			const enemy = this.enemies[i];
			if (enemy.placementId === null) continue;
			if (this.tilesFromPlayer(enemy) > o.staticDespawnTiles)
				this.removeQuietly(i);
			else live.add(enemy.placementId);
		}
		const pcol = player.centerX / TILE_SIZE;
		const prow = player.centerY / TILE_SIZE;
		for (const placement of chunk.placedEnemies) {
			if (live.has(placement.id)) continue;
			if (
				Math.max(
					Math.abs(placement.x + 0.5 - pcol),
					Math.abs(placement.y + 0.5 - prow),
				) > o.staticRadiusTiles
			)
				continue;
			if (this.isStaticDead(placement)) continue;
			// A static table's time and weather hold its mob under until they come round; one already up stays.
			const table = placement.tableId
				? SPAWN_TABLES[placement.tableId]
				: undefined;
			if (table && !spawnTableActive(table, spawnMoment())) continue;
			// Quiet when the ground is wrong: its chunk may simply not have streamed in yet.
			this.placeEnemy(chunk, placement, false);
		}
	}

	/** Whether a static enemy was killed less than its table's `respawnDelay` ago. */
	private isStaticDead(placement: MapPlacedEnemy): boolean {
		const delay = placement.tableId
			? SPAWN_TABLES[placement.tableId]?.placement?.respawnDelay
			: undefined;
		if (delay === undefined) return false;
		const killedAt = globalStore.getState().getStaticEnemyKill(placement.id);
		return killedAt !== null && getWorldClock() - killedAt < delay;
	}

	/**
	 * Spawns this map's authored boss, if it has one and the player hasn't already killed it.
	 *
	 * Three things make it different from a wave spawn, and all three are here rather than in
	 * `createEnemy`: the defeated-forever check, seeding health from the store so walking out and
	 * back can't reset the bar, and starting DORMANT so it can't move before its surroundings
	 * have rendered.
	 */
	private spawnBoss(chunk: MapChunk) {
		const placement: MapBoss | undefined = chunk.boss;
		if (!placement) return;
		if (globalStore.getState().isBossDefeated(placement.id)) return;

		const typeName = placement.type as EnemyType;
		const typeDef = ENEMY_TYPES[typeName];
		if (!typeDef?.boss) {
			console.warn(
				`[EnemySystem] ${chunk.id} declares boss type "${placement.type}", which is not a boss type`,
			);
			return;
		}

		const x = placement.x * TILE_SIZE;
		const y = placement.y * TILE_SIZE;
		// The placement is authored, but a boss hitbox is large and landing a pixel inside a
		// sub-tile collider wedges it permanently — so it is AABB-tested, not tile-tested, exactly
		// as dog and enemy spawns are. `verify-maps.mjs` catches a bad position at generation time;
		// this is the runtime backstop for a tileset whose colliders changed since.
		const { stats } = typeDef;
		if (
			!this.collisionWorld.isBoxClear({
				x,
				y,
				width: stats.hitboxW,
				height: stats.hitboxH,
			})
		) {
			console.warn(
				`[EnemySystem] boss "${placement.id}" placement (${placement.x},${placement.y}) is inside a collider — not spawning`,
			);
			return;
		}
		this.spawnBossAt(placement.id, typeName, x, y);
	}

	/**
	 * Stands a boss up: seeded with its saved health, so walking out and back can't reset the bar,
	 * and DORMANT so it can't move before its surroundings have rendered. Shared by a room's
	 * authored boss and an overworld area's.
	 */
	private spawnBossAt(bossId: string, type: EnemyType, x: number, y: number) {
		const enemy = this.createEnemy(type, x, y);
		enemy.bossId = bossId;
		// Store wins on spawn; the entity wins for the rest of the fight. See `bossHealth` in
		// globalStore for why that split is the load-bearing half of this feature.
		enemy.health =
			globalStore.getState().getBossHealth(bossId) ??
			ENEMY_TYPES[type].stats.health;
		this.transition(enemy, EnemyState.DORMANT);
	}

	/**
	 * Brings each overworld area's boss (`OverworldArea.boss`) up and down with the player: once the
	 * player is within `staticRadiusTiles` of its zone's edge it stands at a random open point of the
	 * zone (a loaded, walkable tile its box clears), unless it is defeated; past `staticDespawnTiles`
	 * it goes, its health written first — the overworld's "leaving the boss's map". Never part of a
	 * wave, the density or the linger rules. Retried every check while no zone tile is in yet.
	 */
	private refreshBosses(chunk: MapChunk) {
		const o = ENEMY_SPAWNING.overworld;
		const pcol = player.centerX / TILE_SIZE;
		const prow = player.centerY / TILE_SIZE;
		for (const area of this.mapSystem.overworld.areas) {
			const boss = area.boss;
			if (!boss) continue;
			const { zone } = boss;
			const reach =
				Math.max(Math.abs(zone.x + 0.5 - pcol), Math.abs(zone.y + 0.5 - prow)) -
				zone.radius;
			const index = this.enemies.findIndex((e) => e.bossId === boss.id);
			if (index >= 0) {
				if (reach > o.staticDespawnTiles) {
					const enemy = this.enemies[index];
					this.persistBossHealth(enemy);
					this.endBossMusic(enemy);
					this.removeQuietly(index);
				}
				continue;
			}
			if (reach > o.staticRadiusTiles) continue;
			if (globalStore.getState().isBossDefeated(boss.id)) continue;
			const typeDef = ENEMY_TYPES[boss.type];
			if (!typeDef?.boss) {
				console.warn(
					`[EnemySystem] ${area.id} names boss type "${boss.type}", which is not a boss type`,
				);
				continue;
			}
			const spot = this.openTileInZone(chunk, zone, typeDef.stats);
			if (spot) this.spawnBossAt(boss.id, boss.type, spot.x, spot.y);
		}
	}

	/** A random walkable, loaded tile of a circle whose box a body fits, as its spawn position; null when none is in yet. */
	private openTileInZone(
		chunk: MapChunk,
		zone: { x: number; y: number; radius: number },
		box: { hitboxW: number; hitboxH: number },
	): { x: number; y: number } | null {
		const solid = this.mapSystem.getSolidGrid(chunk);
		const tiles: { col: number; row: number }[] = [];
		for (let row = zone.y - zone.radius; row <= zone.y + zone.radius; row++)
			for (let col = zone.x - zone.radius; col <= zone.x + zone.radius; col++) {
				if ((col - zone.x) ** 2 + (row - zone.y) ** 2 > zone.radius ** 2)
					continue;
				if (col < 0 || row < 0 || col >= chunk.width || row >= chunk.height)
					continue;
				if (solid[row * chunk.width + col] !== 1) tiles.push({ col, row });
			}
		for (const { col, row } of shuffled(tiles)) {
			const pos = tileCenteredSpawnPosition(col, row, box.hitboxW, box.hitboxH);
			if (
				this.collisionWorld.isBoxClear(
					{ x: pos.x, y: pos.y, width: box.hitboxW, height: box.hitboxH },
					true,
				)
			)
				return pos;
		}
		return null;
	}

	/**
	 * TODO-HUMAN: remove before release. One of every boss type on the play-testing map's spawn
	 * box tile, derived from `ENEMY_TYPES`. A map carries a single authored boss (`chunk.boss`), so these
	 * are spawned directly, each under its own `dev_boss_<type>` id, and start DORMANT like any boss.
	 */
	private spawnDevBosses(chunk: MapChunk) {
		if (chunk.id !== PLAY_TESTING_MAP_ID) return;
		const bosses = Object.keys(ENEMY_TYPES).filter((t) => ENEMY_TYPES[t].boss);
		// Tiles continue after the hostile placements, so a boss never shares one with them.
		const offset = devTestHostileMobPlacements(chunk).length;
		bosses.forEach((type, i) => {
			const { stats } = ENEMY_TYPES[type];
			const pos = playTestingSpawnPosition(
				stats,
				playTestingEnemyTile(offset + i),
			);
			const enemy = this.createEnemy(type, pos.x, pos.y);
			enemy.bossId = `dev_boss_${type}`;
			enemy.health = stats.health;
			this.transition(enemy, EnemyState.DORMANT);
		});
	}

	/**
	 * Spawns a room's authored enemies (`chunk.placedEnemies`, plus the dev test table) at once. The
	 * overworld's come and go with the player instead — see `updateStatic`.
	 */
	private spawnPlaced(chunk: MapChunk) {
		for (const placement of [
			...(chunk.placedEnemies ?? []),
			...devTestHostileMobPlacements(chunk),
		])
			this.placeEnemy(chunk, placement, true);
	}

	/**
	 * Stands one placed enemy on its tile. A `submerged` type must stand on liquid — water is solid,
	 * so the usual clearance test would always refuse it; anything else is held to the ordinary box
	 * test. Returns whether it spawned; `warn` reports a refusal (a room's placement is authored, so a
	 * wrong tile is a bug there).
	 */
	private placeEnemy(
		chunk: MapChunk,
		placement: MapPlacedEnemy,
		warn: boolean,
	): boolean {
		const typeName = placement.type as EnemyType;
		const typeDef = ENEMY_TYPES[typeName];
		if (!typeDef) {
			console.warn(
				`[EnemySystem] ${chunk.id} places unknown enemy type "${placement.type}"`,
			);
			return false;
		}
		const { stats } = typeDef;
		const x = placement.x * TILE_SIZE + (TILE_SIZE - stats.hitboxW) / 2;
		const y = placement.y * TILE_SIZE + (TILE_SIZE - stats.hitboxH) / 2;
		const ok = typeDef.submerged
			? this.mapSystem.isLiquidTile(chunk, placement.x, placement.y)
			: this.collisionWorld.isBoxClear({
					x,
					y,
					width: stats.hitboxW,
					height: stats.hitboxH,
				});
		if (!ok) {
			if (warn)
				console.warn(
					`[EnemySystem] placed enemy "${placement.id}" (${placement.x},${placement.y}) is on the wrong ground — not spawning`,
				);
			return false;
		}
		this.createEnemy(typeName, x, y).placementId = placement.id;
		return true;
	}

	/**
	 * Builds one enemy, its sprite, health bar, alert icon and debug overlays, and registers it.
	 *
	 * Shared by the wave spawner and the boss spawner so the two cannot drift in what an enemy
	 * arrives with — the boss then adjusts only the three things that are actually different.
	 */
	private createEnemy(
		typeName: EnemyType,
		x: number,
		y: number,
		revived = false,
	): Enemy {
		const typeDef = ENEMY_TYPES[typeName];
		const id = `enemy_${this.nextId++}`;
		const enemy = new Enemy(id, typeName, typeDef, x, y);

		const prefix = enemyAnimPrefix(typeDef.sprite);
		const initialTex = revived
			? undefined
			: this.animationSystem.getSet(`${prefix}spawn`)?.textures['spawn_down_0'];
		if (typeDef.submerged) {
			// Lurks from the first frame: no climb out of the ground, and the first emerge is not delayed.
			enemy.sprite = new Sprite(
				this.animationSystem.getSet(`${prefix}${SUBMERGED_ANIMATIONS.under}`)
					?.textures['underwater_down_0'],
			);
			enemy.submergeTimer = typeDef.submerged.resurfaceDelay;
		} else if (initialTex) {
			enemy.sprite = new Sprite(initialTex);
		} else {
			const fallback = this.animationSystem.getSet(`${prefix}idle`)?.textures[
				'idle_down_0'
			];
			enemy.sprite = new Sprite(fallback);
		}
		enemy.sprite.x = enemy.x - enemy.hitboxOffsetX;
		enemy.sprite.y = enemy.y - enemy.hitboxOffsetY;
		enemy.sprite.zIndex = enemy.y + enemy.hitboxH;
		this.entityLayer.addChild(enemy.sprite);

		createDebugOverlays(enemy, this.worldContainer, DEBUG_HITBOX_COLOR, [
			{
				radiusTiles: typeDef.stats.awarenessRadius,
				color: DEBUG_AWARENESS_COLOR,
				alpha: 0.3,
			},
			{
				radiusTiles: typeDef.stats.attackRadius,
				color: DEBUG_ATTACK_COLOR,
				alpha: 0.5,
			},
		]);

		/*
		 * The restock notification. A buff running out is the *only* thing that makes an enemy look at
		 * its inventory again, which is what keeps this off the per-frame path entirely: no enemy asks
		 * "am I still buffed?", it gets told once when it stops being.
		 *
		 * Set here rather than in the Enemy constructor because what to do about an expiry is
		 * behaviour, and behaviour stays in the system — the same division `AiShared` keeps. The
		 * closure holds `enemy`, which lives exactly as long as the buff set does.
		 */
		if (enemy.inventory.length > 0) {
			enemy.buffs.onExpired = () => {
				enemy.restockPending = true;
				enemy.rollItemUseDelay();
			};
		}

		// In the depth-sorted entity layer beside the sprite, not worldContainer — which draws wholly
		// beneath that layer, so a chest or wall in front of the enemy hid its bar. See drawHealthBar.
		enemy.healthBar = new Graphics();
		enemy.healthBar.visible = false;
		this.entityLayer.addChild(enemy.healthBar);

		if (typeDef.boss) {
			// Every facing of the idle set, so the bar holds still as the boss turns rather than bobbing
			// with whichever row happens to be drawn.
			enemy.spriteHeadroom = this.animationSystem.headroom(`${prefix}idle`);
			enemy.nameLabel = createWorldText(typeDef.boss.name, BOSS_NAME_STYLE);
			enemy.nameLabel.anchor.set(0.5, 1);
			enemy.nameLabel.visible = false;
			this.entityLayer.addChild(enemy.nameLabel);
		}

		enemy.alertIcon = new Graphics();
		enemy.alertIcon.visible = false;
		drawAlertIcon(enemy.alertIcon);
		this.worldContainer.addChild(enemy.alertIcon);

		if (typeDef.submerged) {
			enemy.state = EnemyState.IDLE;
		} else if (!revived) {
			this.animationSystem.play(id, 'spawn_down', `${prefix}spawn`);
			this.soundSystem.playAt(
				typeDef.sounds.spawnSound,
				enemy.centerX,
				enemy.centerY,
			);
		}
		this.enemies.push(enemy);
		return enemy;
	}

	/**
	 * The map's live boss, or null. Read by the boss stat card each frame rather than handed to
	 * it once, so the card can never hold a stale reference to a killed boss.
	 */
	getBoss(): Enemy | null {
		return this.enemies.find((e) => e.bossId !== null) ?? null;
	}

	/**
	 * Enemies that count against the difficulty's cap — everything except the boss.
	 *
	 * A boss is authored content and shouldn't quietly cost the room one of its wave slots,
	 * which is what comparing `enemies.length` against the cap would do.
	 */
	private nearbyEnemyCount(): number {
		const reach =
			(ENEMY_SPAWNING.spawnRing.max + ENEMY_SPAWNING.nearbyMarginTiles) *
			TILE_SIZE;
		let count = 0;
		for (const enemy of this.enemies) {
			if (enemy.bossId !== null) continue;
			if (
				Math.abs(enemy.centerX - player.centerX) <= reach &&
				Math.abs(enemy.centerY - player.centerY) <= reach
			)
				count++;
		}
		return count;
	}

	private waveEnemyCount(): number {
		let count = 0;
		for (const enemy of this.enemies)
			if (
				enemy.bossId === null &&
				enemy.placementId === null &&
				!enemy.typeDef.wildlife
			)
				count++;
		return count;
	}

	clearAll() {
		for (const enemy of this.enemies) {
			// Leaving the map is the other guaranteed write point for boss health (damage being the
			// first), so the coarse auto-heal interval can never lose regeneration on a transition.
			// Regeneration then stops entirely until the player comes back, because the entity — the
			// only thing that heals — no longer exists.
			this.persistBossHealth(enemy);
			this.endBossMusic(enemy);
			destroyAgentDisplay(enemy, this.worldContainer, this.animationSystem, [
				enemy.healthBar,
				enemy.nameLabel,
			]);
		}
		this.enemies = [];
		this.overworld = false;
		this.staticCheckTimer = 0;
		this.spawnTimer = 0;
		this.nextSpawnDelay = 0;
		this.currentWaveConfig = null;
		this.currentChunkRef = null;
		this.currentMaxCount = 0;
		this.currentNearbyCap = 0;
		this.spawnBudget = 0;
		this.roomOccupied = false;
	}

	getEnemies(): Enemy[] {
		return this.enemies;
	}

	/** A debug spawn (`debug.enemies.spawn`): already risen and idle, past the difficulty cap. */
	spawnAt(typeName: EnemyType, x: number, y: number): Enemy {
		const enemy = this.createEnemy(typeName, x, y, true);
		this.transition(enemy, EnemyState.IDLE);
		return enemy;
	}

	/**
	 * Test-only: spawns `count` extra enemies on the current chunk, ignoring the
	 * difficulty cap, so the perf harness can measure high enemy counts. Returns the
	 * resulting live enemy count, or -1 if there is no chunk loaded to spawn into.
	 */
	debugSpawnMany(count: number): number {
		if (!this.currentChunkRef || !this.assetsLoaded) return -1;
		if (this.overworld) this.spawnOverworldBatch(this.currentChunkRef, count);
		else this.spawnBatch(this.currentChunkRef, count);
		return this.enemies.length;
	}

	/** True if any enemy is actively engaged — used to block placing items mid-fight. */
	isInCombat(): boolean {
		return this.enemies.some(
			(e) => e.state === EnemyState.CHASE || e.state === EnemyState.ATTACK,
		);
	}

	/**
	 * Advances wave spawning and every on-screen enemy's AI, movement, and animation.
	 *
	 * Dynamic obstacles are read from CollisionWorld rather than passed in — the caller used
	 * to hand-assemble that list, which meant the game loop had to know which systems produce
	 * obstacles and rebuilt two arrays every frame to say so.
	 */
	update(dt: number) {
		if (this.overworld) {
			this.updateOverworldWaves(dt);
			this.updateStatic(dt);
		} else {
			this.updateRoomWaves(dt);
		}

		this.clock += dt;
		const playerCX = player.centerX;
		const playerCY = player.centerY;
		// Dynamic obstacles only. Static tile colliders are broadphase-queried per enemy
		// inside moveWithCollision rather than handed over as one ~600-entry list.
		const colliders = this.collisionWorld.actorColliders as AABB[];

		for (let i = this.enemies.length - 1; i >= 0; i--) {
			const enemy = this.enemies[i];

			// Three things run ahead of the camera cull, deliberately, and all three are cheap
			// early-outs for the ordinary enemy:
			//  - the boss regenerates for as long as the player is on its map, on screen or not and
			//    DORMANT or not. Backing off just out of render range must not be a safe place to heal
			//    up from, so it isn't one for the boss either. Leaving the map removes the entity,
			//    which is what makes health pause there;
			//  - buffs expire on their own clock (`updateEntityBuffs` also pushes this frame's stamina
			//    modifiers into the pool, so the `stamina.update` below clamps against the ceiling the
			//    enemy actually has);
			//  - afflictions keep billing. They go through the same `damageEnemy` every other hit uses,
			//    so a burning zombie gets the floating number, the blood and the hurt cry, and can be
			//    killed by the burn, loot drop and all — and walking away from something you set on
			//    fire must not put it out. A kill despawns the enemy, so the rest of its frame is skipped.
			if (enemy.bossId !== null) this.updateBossHealth(enemy, dt);
			updateEntityBuffs(enemy, dt);
			if (this.tickDebuffs(enemy, i, dt)) continue;

			// Ahead of the cull too: an enemy left far behind is exactly one the cull skips.
			if (
				this.overworld &&
				this.isWaveEnemy(enemy) &&
				this.updateLinger(enemy, i, dt)
			)
				continue;

			// Into a forest opening and past its trigger is out of the map: the enemy has walked off into
			// the woods. Never a boss — it is never removed this way, and can't get there anyway (its exits
			// are walls to it, `bodiesFor`).
			if (
				!enemy.typeDef.boss &&
				this.currentChunkRef &&
				isLeavingMap(enemy, this.mapSystem.getExitBoxes(this.currentChunkRef))
			) {
				this.removeQuietly(i);
				continue;
			}

			if (!isNearCamera(enemy, this.camera)) continue;

			if (enemy.attackCooldownTimer > 0) {
				enemy.attackCooldownTimer -= dt;
			}
			// Frozen mid-shuffle: an enemy committed to repositioning can't attack, so letting the
			// cooldown run there would make it throw the instant it plants and shorten the cadence
			// by however long the shuffle took.
			if (enemy.reposition.remaining <= 0) {
				for (const id in enemy.abilityCooldowns) {
					if (enemy.abilityCooldowns[id] > 0) enemy.abilityCooldowns[id] -= dt;
				}
				if (enemy.abilityRecoveryTimer > 0) enemy.abilityRecoveryTimer -= dt;
			}

			// Below the cull, unlike the buff tick above: drinking is an action, and an enemy off
			// screen doesn't burn its supply.
			this.updateItemUse(enemy, dt);

			// Ahead of the state machine so this frame's sprint drain and ability costs land after
			// the refill, per StaminaPool.update. Holding the breather during ATTACK lets a strike
			// the enemy already paid for finish before it doubles over — the same rule that lets the
			// player's dash land before their own exhaustion freeze.
			enemy.stamina?.update(dt, enemy.state === EnemyState.ATTACK);

			// A winded enemy stands and pants: no pathing, no attacks, no reposition — the one
			// conditional that turns the shared pool into a visible opening for the player. Every
			// type without a `stamina` block has `enemy.stamina === null` and never enters it.
			//
			// The state is deliberately left alone rather than forced to IDLE, so whatever it was
			// doing resumes when it gets its breath back; and everything below the switch (health
			// bar, hit flash, alert icon) still runs, because a staggered enemy is precisely when the
			// player wants to see its health drop.
			if (enemy.typeDef.submerged) {
				this.updateSubmerged(
					enemy,
					enemy.typeDef.submerged,
					dt,
					playerCX,
					playerCY,
				);
			} else if (enemy.stamina?.isExhausted) {
				this.playDirectionalAnimation(enemy, 'idle', dt);
			} else {
				switch (enemy.state) {
					case EnemyState.DORMANT:
						this.updateDormant(enemy);
						break;
					case EnemyState.SPAWNING:
						this.updateSpawning(enemy, dt);
						break;
					case EnemyState.IDLE:
						this.updateIdle(enemy, dt, playerCX, playerCY);
						break;
					case EnemyState.WANDER:
						this.updateWander(enemy, dt, playerCX, playerCY);
						break;
					case EnemyState.CHASE:
						this.updateChase(enemy, dt, playerCX, playerCY, colliders);
						break;
					case EnemyState.ATTACK:
						this.updateAttack(enemy, dt, playerCX, playerCY);
						break;
					case EnemyState.FLEE:
						this.updateFlee(enemy, dt, colliders);
						break;
				}
			}

			// The soft side of the actor body rules, once per enemy per frame whatever it did above:
			// a horde converging on the player — and then *parked* around them — eases itself apart
			// instead of stacking into one sprite. Not while inert: a dormant boss must not move, and
			// an emerging zombie shouldn't slide out of its own spawn mound.
			if (
				enemy.state !== EnemyState.DORMANT &&
				enemy.state !== EnemyState.SPAWNING &&
				!enemy.typeDef.submerged
			) {
				separateFromBodies(
					enemy,
					this.kindOf(enemy),
					this.collisionWorld,
					this.tileColliderBuf,
					this.bodyScratch,
				);
			}

			enemy.updateFlash(dt);
			enemy.syncSpriteToPosition();

			if (enemy.healthBarTimer > 0) enemy.healthBarTimer -= dt;
			const barShown = isHealthBarShown(enemy);
			if (barShown) this.drawHealthBar(enemy);
			enemy.healthBar.visible = barShown;
			if (enemy.nameLabel) enemy.nameLabel.visible = barShown;

			// Clearance is the health bar's slot, so the two never overlap when both are up.
			tickAlertIcon(enemy, dt, overheadClearance(enemy));

			// Silent while it isn't yet allowed to act — a dormant boss growling from behind
			// unrendered walls would announce it before its emergence does.
			if (
				enemy.typeDef.sounds.idleSound &&
				enemy.state !== EnemyState.SPAWNING &&
				enemy.state !== EnemyState.DORMANT
			) {
				enemy.idleSoundTimer = tickIntervalSound(
					enemy.idleSoundTimer,
					dt,
					enemy.typeDef.sounds.idleSoundInterval,
					enemy.typeDef.sounds.idleSound,
					enemy,
					this.soundSystem,
					ENEMY_AI_CONFIG.voicePitchVariation,
				);
			}
		}
	}

	/**
	 * One room frame of wave pacing: waves top up the enemies near the player (`nearbyCap`) under the
	 * room-wide cap, and indoors only until the visit's budget is spent; a room emptied of its wave
	 * enemies waits `roomClearedRespawnDelay` before the next.
	 */
	private updateRoomWaves(dt: number) {
		if (this.currentChunkRef?.indoor) {
			const occupied = this.waveEnemyCount() > 0;
			if (this.roomOccupied && !occupied) {
				this.spawnTimer = 0;
				this.nextSpawnDelay = ENEMY_SPAWNING.roomClearedRespawnDelay;
			}
			this.roomOccupied = occupied;
		}
		const night = this.isNight();
		const maxCount = nightScaledCap(this.currentMaxCount, night);
		const nearbyCap = nightScaledCap(this.currentNearbyCap, night);
		if (
			this.currentWaveConfig &&
			this.currentChunkRef &&
			this.spawnBudget > 0 &&
			this.waveEnemyCount() < maxCount &&
			this.nearbyEnemyCount() < nearbyCap
		) {
			this.spawnTimer += dt;
			if (this.spawnTimer >= this.nextSpawnDelay) {
				const [batchMin, batchMax] = this.currentWaveConfig.batch;
				const batchSize =
					batchMin + Math.floor(simRandom() * (batchMax - batchMin + 1));
				const remaining = Math.min(
					maxCount - this.waveEnemyCount(),
					nearbyCap - this.nearbyEnemyCount(),
					this.spawnBudget,
				);
				this.spawnBatch(this.currentChunkRef, Math.min(batchSize, remaining));
				this.scheduleNextSpawn(this.currentWaveConfig);
			}
		}
	}

	/**
	 * The enemy half of the power-up loop: drink a stimulant from `enemy.inventory` when the buff it
	 * grants isn't already in force.
	 *
	 * **It reuses the item registry rather than an "enemy buff" table.** The tube the Sand Golem drinks
	 * is an ordinary consumable whose `_buff` metadata says what it does, so the player could drink
	 * the same thing and get the same effect — which is the point of routing every buff through an
	 * item. What differs is only the trigger: a key press for the player, this for an enemy.
	 *
	 * The jittered `itemUseTimer` is what stops a doses-immediately refill. The gap after a buff
	 * wears off is deliberate: it's the window where the enemy is fighting at its base numbers, and
	 * without it a permanent buff would just be a stat change with an icon on it.
	 *
	 * Reached only for an enemy that is near the camera and not exhausted-checked at all — an enemy
	 * off screen doesn't burn its supply, and a winded one can still take a swig, which is exactly
	 * what a stimulant is for.
	 */
	private updateItemUse(enemy: Enemy, dt: number) {
		// The early-out that makes this free. False for every enemy that carries nothing, and for a
		// stocked one whose buffs are all still up — it is set at spawn and then only by the
		// `onExpired` notification wired in `createEnemy`.
		if (!enemy.restockPending) return;
		// Nothing it isn't allowed to act on yet: a dormant boss must not move, and drinking is an
		// action. It gets its first dose once it wakes up.
		if (
			enemy.state === EnemyState.DORMANT ||
			enemy.state === EnemyState.SPAWNING
		)
			return;

		if (enemy.itemUseTimer > 0) {
			enemy.itemUseTimer -= dt;
			return;
		}

		for (const entry of enemy.inventory) {
			if (entry.quantity <= 0) continue;
			const buffs = buffsOf(ITEM_REGISTRY[entry.itemId]?.metadata?._buff);
			// Not a stimulant, or one it is already under — that second case is what lets an enemy
			// carrying two different tubes lose one buff and top up only that one. A multi-buff item
			// is skipped only while it is under all of them.
			if (buffs.every((b) => enemy.buffs.has(b.type))) continue;

			entry.quantity--;
			for (const buff of buffs) applyBuff(enemy, buff);
			const sound = ITEM_REGISTRY[entry.itemId]?.metadata?._consumeSound;
			if (sound) this.soundSystem.playAt(sound, enemy.centerX, enemy.centerY);
			enemy.rollItemUseDelay();
			// One item per attempt, and the flag stays up: an enemy holding a stimulant *and* an
			// antitoxin sips them a jitter apart rather than stacking its whole bag in one frame. The
			// pass below that finds nothing left to take is what finally clears the flag.
			return;
		}

		// Nothing usable — out of stock, or everything it carries is already in force. Stop looking
		// until the next expiry says otherwise; without this a Sand Golem that has run its tubes dry would
		// re-scan its inventory forever.
		enemy.restockPending = false;
	}

	/**
	 * Pays out one frame of an enemy's afflictions, and reports whether they killed it — in which
	 * case the caller must skip the rest of the frame for this enemy, since `damageEnemy` has already
	 * despawned it.
	 *
	 * The `DebuffSet` cannot damage anything itself (see Debuffs.ts); it reports what is owed and
	 * this is where an enemy's share is paid.
	 */
	private tickDebuffs(enemy: Enemy, index: number, dt: number): boolean {
		if (enemy.debuffs.isEmpty) return false;
		for (const tick of enemy.debuffs.update(dt)) {
			// `alert` so something set alight from across the room comes looking, the same rule gunfire
			// and explosions follow.
			const result = this.damageEnemy(index, tick.damage, {
				damageType: tick.damageType,
				alert: true,
				source: tick.source ?? tick.type,
			});
			if (result.killed) return true;
		}
		return false;
	}

	/**
	 * The boss activation gate: hold completely still until the player is close enough, then play
	 * the emergence and join the normal state machine.
	 *
	 * Reaching this at all *is* the gate. The per-enemy `isNearCamera` cull above already skips
	 * every enemy outside the shared near-camera window — the same predicate `AiShared` uses to
	 * decide whether AI work is worth doing — so a boss too far away never gets here and cannot
	 * move. That reuse is the point: a third notion of "nearby" would be one more thing to keep in
	 * step with the tile culling that renders the walls the boss would otherwise walk through.
	 *
	 * `dt` is unused because a dormant boss has nothing to advance; its regeneration is ticked by
	 * `updateBossHealth`, before the cull.
	 */
	private updateDormant(enemy: Enemy) {
		this.transition(enemy, EnemyState.SPAWNING);
	}

	/**
	 * Ticks a boss's slow regeneration and writes its health back to the store.
	 *
	 * The entity's `health` is authoritative here and the store is the mirror; `spawnBoss` is the
	 * one place the direction reverses. Writes are on an interval because the store persists to
	 * IndexedDB — see BOSS_HEALTH_WRITE_INTERVAL.
	 */
	private updateBossHealth(enemy: Enemy, dt: number) {
		const rate = enemy.typeDef.boss?.autoHealPerSecond ?? 0;
		if (rate > 0 && enemy.health < enemy.maxHealth) {
			enemy.health = Math.min(enemy.maxHealth, enemy.health + rate * dt);
			enemy.bossHealthWriteTimer += dt;
			if (enemy.bossHealthWriteTimer >= BOSS_HEALTH_WRITE_INTERVAL) {
				this.persistBossHealth(enemy);
			}
		}
	}

	/** Mirrors a boss's live health into the store. A no-op for every ordinary enemy. */
	private persistBossHealth(enemy: Enemy) {
		if (enemy.bossId === null) return;
		enemy.bossHealthWriteTimer = 0;
		globalStore.getState().setBossHealth(enemy.bossId, enemy.health);
	}

	/**
	 * Hands the music layer to the boss battle track. Guarded on the enemy's own flag rather than
	 * on what the music system is playing, so it fires once on the transition instead of every
	 * frame the player stays in range.
	 */
	private startBossMusic(enemy: Enemy) {
		const track = enemy.typeDef.boss?.music;
		if (!track || enemy.bossMusicPlaying) return;
		enemy.bossMusicPlaying = true;
		this.musicSystem?.playOverride(track, MusicPriority.BOSS);
	}

	/** Ends the boss override so the map's ambient track resumes. Idempotent. */
	private endBossMusic(enemy: Enemy) {
		if (!enemy.bossMusicPlaying) return;
		enemy.bossMusicPlaying = false;
		this.musicSystem?.stopOverride();
	}

	private updateSpawning(enemy: Enemy, dt: number) {
		enemy.stateTimer += dt;

		// Once the emergence has fully played, hold on the last frame and go active.
		// (Guard the transition before advancing so the looping animation never wraps
		// back to the empty frame 0 for a flicker.)
		if (enemy.stateTimer >= SPAWN_ANIM_DURATION) {
			this.transition(enemy, EnemyState.IDLE);
			return;
		}

		const tex = this.animationSystem.update(enemy.id, dt);
		if (tex) enemy.sprite.texture = tex;
	}

	/**
	 * The pop-up cycle of a `submerged` type, run in place of the state switch. It never moves:
	 * it faces the player while it can still turn, and steps under → emerge → notice → surfaced
	 * (throwing) → sink on the sheets' own timing.
	 *
	 * Facing is frozen through the one-shot phases, because a facing change is a different
	 * animation key and would restart the sheet mid-play.
	 */
	private updateSubmerged(
		enemy: Enemy,
		cfg: SubmergedConfig,
		dt: number,
		playerCX: number,
		playerCY: number,
	) {
		const dx = playerCX - enemy.centerX;
		const dy = playerCY - enemy.centerY;
		const dist = Math.hypot(dx, dy);
		const seen = !this.playerDead && !isHiddenFrom(enemy.typeName);
		const turns =
			enemy.submergePhase === SubmergePhase.UNDER ||
			enemy.submergePhase === SubmergePhase.SURFACED;
		if (turns && (dx !== 0 || dy !== 0))
			enemy.direction = facing8FromAngle(dx, dy);

		switch (enemy.submergePhase) {
			case SubmergePhase.UNDER:
				this.playDirectionalAnimation(enemy, SUBMERGED_ANIMATIONS.under, dt);
				enemy.submergeTimer += dt;
				if (
					seen &&
					enemy.submergeTimer >= cfg.resurfaceDelay &&
					dist <= cfg.emergeRadius * TILE_SIZE &&
					this.collisionWorld.hasLineOfSight(
						enemy.centerX,
						enemy.centerY,
						playerCX,
						playerCY,
						{ ignoreLiquid: true },
					)
				) {
					this.setSubmergePhase(enemy, SubmergePhase.EMERGING);
					enemy.surfaceThrows = 0;
					this.soundSystem.playAt(
						cfg.emergeSound,
						enemy.centerX,
						enemy.centerY,
					);
				}
				break;

			case SubmergePhase.EMERGING:
				this.playDirectionalAnimation(enemy, SUBMERGED_ANIMATIONS.emerge, dt);
				if (this.animationSystem.isFinished(enemy.id)) {
					this.setSubmergePhase(enemy, SubmergePhase.NOTICING);
					// The spot cry, alert icon and "in combat" all hang off this one transition.
					this.transition(enemy, EnemyState.CHASE);
				}
				break;

			case SubmergePhase.NOTICING:
				this.playDirectionalAnimation(enemy, SUBMERGED_ANIMATIONS.notice, dt);
				if (this.animationSystem.isFinished(enemy.id))
					this.setSubmergePhase(enemy, SubmergePhase.SURFACED);
				break;

			case SubmergePhase.SURFACED: {
				this.playDirectionalAnimation(enemy, SUBMERGED_ANIMATIONS.surfaced, dt);
				enemy.submergeTimer += dt;
				if (
					!seen ||
					dist > cfg.sinkRadius * TILE_SIZE ||
					enemy.surfaceThrows >= cfg.throwsPerSurface ||
					enemy.submergeTimer >= cfg.maxSurfacedSeconds
				) {
					this.setSubmergePhase(enemy, SubmergePhase.SINKING);
					this.soundSystem.playAt(cfg.sinkSound, enemy.centerX, enemy.centerY);
					break;
				}
				if (enemy.abilityRecoveryTimer > 0) break;
				const ability = selectAbility(
					this.abilitiesFor(enemy),
					dist,
					enemy.abilityCooldowns,
					TILE_SIZE,
					(a) => this.canUseAbility(enemy, a, playerCX, playerCY),
				);
				if (ability) {
					enemy.activeAbility = ability;
					this.setSubmergePhase(enemy, SubmergePhase.THROWING);
				}
				break;
			}

			case SubmergePhase.THROWING: {
				this.playDirectionalAnimation(enemy, SUBMERGED_ANIMATIONS.throw, dt);
				enemy.submergeTimer += dt;
				const ability = enemy.activeAbility;
				// Released at the windup; the rest of the sheet is follow-through and plays out.
				if (ability && enemy.submergeTimer >= ability.windup) {
					this.commitAbility(enemy, ability, playerCX, playerCY);
					enemy.activeAbility = null;
					enemy.surfaceThrows++;
				}
				if (!ability && this.animationSystem.isFinished(enemy.id))
					this.setSubmergePhase(enemy, SubmergePhase.SURFACED);
				break;
			}

			case SubmergePhase.SINKING:
				this.playDirectionalAnimation(enemy, SUBMERGED_ANIMATIONS.sink, dt);
				if (this.animationSystem.isFinished(enemy.id)) {
					this.setSubmergePhase(enemy, SubmergePhase.UNDER);
					this.transition(enemy, EnemyState.IDLE);
				}
				break;
		}
	}

	private setSubmergePhase(enemy: Enemy, phase: SubmergePhase) {
		enemy.submergePhase = phase;
		enemy.submergeTimer = 0;
	}

	private updateIdle(
		enemy: Enemy,
		dt: number,
		playerCX: number,
		playerCY: number,
	) {
		if (enemy.fleeTimer > 0) {
			enemy.fleeTimer -= dt;
			this.playDirectionalAnimation(enemy, ENEMY_IDLE_ANIMATION, dt);
			if (enemy.fleeTimer <= 0) {
				enemy.fleeTimer = 0;
				// The escape route is searched on the first FLEE frame, by `tickFleeRoute`.
				this.transition(enemy, EnemyState.FLEE);
			}
			return;
		}

		if (!this.playerDead && !isHiddenFrom(enemy.typeName)) {
			const dist = enemy.distanceTo(playerCX, playerCY);
			const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
			if (
				withinHysteresis(
					dist,
					awareness,
					ENEMY_AI_CONFIG.loseRadiusFactor,
					false,
				)
			) {
				this.transition(enemy, EnemyState.CHASE);
				return;
			}
		}

		enemy.stateTimer += dt;
		if (enemy.stateTimer >= enemy.idleDuration) {
			this.pickWanderTarget(enemy);
			this.transition(enemy, EnemyState.WANDER);
			return;
		}

		this.playDirectionalAnimation(enemy, ENEMY_IDLE_ANIMATION, dt);
	}

	/**
	 * Walks the current wander leg. The leg ends in IDLE both on arrival and on a bump — a
	 * zombie that walks into a crate stops and stands rather than grinding against it, which is
	 * what it did before the shared leg reported `BLOCKED`. The pause may roll to zero
	 * (`skipPauseChance`), in which case IDLE hands straight back to a fresh leg next frame.
	 */
	private updateWander(
		enemy: Enemy,
		dt: number,
		playerCX: number,
		playerCY: number,
	) {
		if (!this.playerDead && !isHiddenFrom(enemy.typeName)) {
			const dist = enemy.distanceTo(playerCX, playerCY);
			const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
			if (
				withinHysteresis(
					dist,
					awareness,
					ENEMY_AI_CONFIG.loseRadiusFactor,
					false,
				)
			) {
				this.transition(enemy, EnemyState.CHASE);
				return;
			}
		}

		const speed =
			enemy.typeDef.stats.speed *
			TILE_SIZE *
			enemy.wanderLegSpeedFactor *
			// A slow hinders every gait, unlike a buff, which only scales the chosen chase.
			enemy.debuffs.multiplier(StatMultiplier.SPEED);
		const event = tickWanderLeg(
			enemy,
			dt,
			speed,
			ENEMY_AI_CONFIG.wander,
			(nx, ny, stepSpeed) => this.step(enemy, nx, ny, stepSpeed, dt),
		);
		if (event === WanderLegEvent.MOVING) return;
		this.rollIdleDuration(enemy);
		this.transition(enemy, EnemyState.IDLE);
	}

	private updateChase(
		enemy: Enemy,
		dt: number,
		playerCX: number,
		playerCY: number,
		colliders: AABB[],
	) {
		const dist = enemy.distanceTo(playerCX, playerCY);
		const passive = enemy.typeDef.passive;

		if (passive) {
			const stopRange = passive.stopDistance * TILE_SIZE;
			if (dist <= stopRange) {
				enemy.fleeTimer = passive.pauseDuration;
				this.transition(enemy, EnemyState.IDLE);
				return;
			}
		}

		// A shuffling enemy owns its own movement, and doesn't attack while doing it — skip both
		// so the shuffle and the pathing can't fight over the velocity.
		if (enemy.reposition.remaining > 0) {
			this.updateReposition(enemy, dt);
			return;
		}

		// Still recovering from the last attack: keep chasing, but commit to nothing. Checked here
		// rather than inside `selectAbility` because it is a property of the enemy's recent history,
		// not of any one ability — every ability is blocked, regardless of its own cooldown.
		if (!passive && enemy.abilityRecoveryTimer <= 0) {
			// Commit to whichever ability is in range and ready. For a type with only the default
			// melee this is the same condition as the old `attackCooldownTimer <= 0` check; for a
			// boss it's what lets a longer-reaching smash fire before the enemy has closed to
			// swinging distance.
			const ability = selectAbility(
				this.abilitiesFor(enemy),
				dist,
				enemy.abilityCooldowns,
				TILE_SIZE,
				(a) => this.canUseAbility(enemy, a, playerCX, playerCY),
			);
			if (ability) {
				enemy.activeAbility = ability;
				enemy.chaseWithoutAttackTimer = 0;
				this.transition(enemy, EnemyState.ATTACK);
				return;
			}
		}

		enemy.chaseWithoutAttackTimer += dt;

		// "Bored" mechanic: if chasing for too long without landing an attack AND the last
		// search found no route at all, give up and wander away.
		if (
			enemy.chaseWithoutAttackTimer >= ENEMY_AI_CONFIG.boredTimeout &&
			enemy.pathStatus === PathStatus.UNREACHABLE
		) {
			enemy.chaseWithoutAttackTimer = 0;
			this.pickWanderTarget(enemy);
			this.rollIdleDuration(enemy);
			this.transition(enemy, EnemyState.WANDER);
			return;
		}

		// Losing the player also covers regaining camouflage mid-chase (the break timer
		// expiring), so a shot-at shambler goes back to unaware rather than chasing forever.
		// The lose radius is wider than the detect radius (`loseRadiusFactor`), so an enemy
		// on the boundary doesn't drop and re-find the player — and its path — every frame.
		const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
		if (
			!withinHysteresis(
				dist,
				awareness,
				ENEMY_AI_CONFIG.loseRadiusFactor,
				true,
			) ||
			isHiddenFrom(enemy.typeName)
		) {
			this.rollIdleDuration(enemy);
			this.transition(enemy, EnemyState.IDLE);
			return;
		}

		if (passive) {
			if (this.atContact(enemy)) {
				this.playDirectionalAnimation(enemy, ENEMY_IDLE_ANIMATION, dt);
				return;
			}
			const dx = playerCX - enemy.centerX;
			const dy = playerCY - enemy.centerY;
			const len = Math.sqrt(dx * dx + dy * dy);
			this.step(enemy, dx / len, dy / len, this.chaseSpeed(enemy, dt), dt);
			return;
		}

		const chunk = this.collisionWorld.chunk;

		// Gated, not per frame: a player with no route to them (across the river, say) is
		// re-searched on a back-off, because that failing search is the most expensive one — and
		// a player in another walking region is refused before the search even starts.
		if (chunk) {
			repathIfDue(enemy, dt, ENEMY_AI_CONFIG.pathing, () => {
				resetStallDetector(enemy);
				return findRoute(
					enemy,
					playerCX,
					playerCY,
					chunk,
					this.mapSystem.getComponentGrid(chunk),
					buildIsSolid(this.mapSystem, chunk, colliders),
					ENEMY_AI_CONFIG.pathing.maxExpansions,
				);
			});
		}

		// Arrival is measured against the *player*, not the next waypoint: a thrower stands off at
		// its grenade's range (centre to centre, the same distance `selectAbility` gates on), and
		// everything else closes until its hitbox touches the player's (`atContact`). Measured to the
		// waypoint, a stand-off of five tiles was satisfied by the very next route tile, so a bloater
		// in view stood still wherever it happened to be. The stand-off collapses to contact the
		// moment the throw isn't usable (no line of sight, out of grenades), so a blocked thrower
		// keeps closing instead of standing still lobbing into a wall.
		const holdRangePx =
			holdRangeTiles(this.abilitiesFor(enemy), (a) =>
				this.canUseAbility(enemy, a, playerCX, playerCY),
			) * TILE_SIZE;
		const arrived =
			holdRangePx > 0 ? dist <= holdRangePx : this.atContact(enemy);
		if (arrived) {
			this.playDirectionalAnimation(enemy, ENEMY_IDLE_ANIMATION, dt);
			return;
		}

		const waypoint = followPath(
			enemy,
			ENEMY_AI_CONFIG.pathing.waypointArrivalTolerance,
			{ x: playerCX, y: playerCY },
		);
		const dx = waypoint.x - enemy.centerX;
		const dy = waypoint.y - enemy.centerY;
		// `|| 1`: a waypoint consumed from exactly its centre would otherwise divide by zero and
		// leave the enemy at NaN for good.
		const len = Math.sqrt(dx * dx + dy * dy) || 1;

		// No route exists: the waypoint above is the player themself. Closing on them directly is
		// right when the line is open (the player is standing in a cell the grid calls solid, say)
		// and wrong when it isn't — that is how a zombie across the river ground against the bank,
		// and how a boss shoved at the player's body forever. Wait for the next search instead.
		if (
			enemy.pathStatus === PathStatus.UNREACHABLE &&
			!canSteerDirect(
				enemy,
				playerCX,
				playerCY,
				this.collisionWorld,
				this.bodiesFor(enemy),
			)
		) {
			this.playDirectionalAnimation(enemy, ENEMY_IDLE_ANIMATION, dt);
			return;
		}

		const speed = this.chaseSpeed(enemy, dt);
		// The chase wobble uses `enemy.wobble`, not the inherited flee `jitter`.
		const { nx, ny } = jitterHeading(
			dx / len,
			dy / len,
			dt,
			ENEMY_AI_CONFIG.wobbleInterval,
			ENEMY_AI_CONFIG.wobbleMaxAngle,
			enemy.wobble,
		);
		this.step(enemy, nx, ny, speed, dt);
		// Wedged on a corner the route clipped: re-search from where it actually stands rather than
		// waiting out the interval. The dog has had this for a while; the enemy used to grind.
		stallRepath(enemy, dt, ENEMY_AI_CONFIG.pathing);
	}

	/**
	 * Movement speed for one frame of chasing — `AiShared.sprintSpeed`, which **drains the pool
	 * as a side effect**, so it is called exactly once per frame in which the enemy actually
	 * moves, after every arrival-tolerance early return.
	 *
	 * Buffs scale the committed chase and nothing else — the same rule stamina follows, and for
	 * the same reason: wandering and fleeing are not efforts the enemy is choosing to make, so a
	 * stimulant that made a zombie mill about faster would read as a bug rather than as a threat.
	 */
	private chaseSpeed(enemy: Enemy, dt: number): number {
		// Afflictions scale it too (the extinguisher's slow), resolved on read like the buffs.
		const base =
			enemy.typeDef.stats.speed *
			TILE_SIZE *
			enemy.buffs.multiplier(StatMultiplier.SPEED) *
			enemy.debuffs.multiplier(StatMultiplier.SPEED);
		return sprintSpeed(enemy.stamina, enemy.typeDef.sprint, base, dt);
	}

	/**
	 * Whether the enemy has closed on the player: its hitbox edge within `contactGapPx` of the
	 * player's, or already overlapping. Edge to edge rather than centre to centre, so it parks
	 * *against* the player instead of inside them — see `ENEMY_AI_CONFIG.contactGapPx` for the
	 * reach this asks of every melee ability.
	 */
	private atContact(enemy: Enemy): boolean {
		return contactGap(enemy, player) <= ENEMY_AI_CONFIG.contactGapPx;
	}

	/** The ability list for a type — declared, or the melee default synthesized from stats. */
	private abilitiesFor(enemy: Enemy): ReadonlyArray<EnemyAbility> {
		return (
			enemy.typeDef.abilities ??
			defaultMeleeAbility(enemy.typeDef.stats, ENEMY_AI_CONFIG.attackWindup)
		);
	}

	/**
	 * Performs the committed ability once its windup has elapsed, then always returns to
	 * chase. An ability found to be on cooldown at the moment of impact is a whiff rather
	 * than a free hit — the same rule the single hardcoded swing used to apply.
	 */
	private updateAttack(
		enemy: Enemy,
		dt: number,
		playerCX: number,
		playerCY: number,
	) {
		enemy.stateTimer += dt;

		const ability = enemy.activeAbility;
		const animation = ability?.animation ?? DEFAULT_ABILITY_ANIMATION;
		this.playDirectionalAnimation(enemy, animation, dt);

		const windup = ability?.windup ?? ENEMY_AI_CONFIG.attackWindup;
		this.updateAbilityShake(enemy, ability, windup);
		if (enemy.stateTimer < windup) return;

		if (ability) this.commitAbility(enemy, ability, playerCX, playerCY);
		enemy.activeAbility = null;
		this.transition(enemy, EnemyState.CHASE);
	}

	/**
	 * Performs a committed ability at the end of its windup and books what it costs: the rolled
	 * cooldown, the shared recovery lull, a charge, stamina and any reposition. An ability found to
	 * be on cooldown at the moment of impact is a whiff, not a free hit.
	 */
	private commitAbility(
		enemy: Enemy,
		ability: EnemyAbility,
		playerCX: number,
		playerCY: number,
	) {
		if ((enemy.abilityCooldowns[ability.id] ?? 0) <= 0) {
			const landed = this.executeAbility(enemy, ability, playerCX, playerCY);
			const cooldown = rollAbilityCooldown(ability);
			enemy.abilityCooldowns[ability.id] = cooldown;
			// The shared lull, so the next attack can't be a different ability firing immediately.
			if (ability.recovery !== undefined)
				enemy.abilityRecoveryTimer = ability.recovery;
			// Mirrored onto the legacy shared timer, which the chase archetypes still gate on.
			enemy.attackCooldownTimer = cooldown;

			// A charge, a shuffle and the stamina are only spent by an attack that actually happened
			// — a throw abandoned because the player ducked behind cover mid-windup costs none of
			// them. Stamina rides here with `maxUses` because it is the same kind of thing: a
			// resource the attack consumes, gated on the same `canUseAbility` predicate.
			if (landed) {
				if (ability.maxUses !== undefined) enemy.abilityUses[ability.id]--;
				if (ability.staminaCost !== undefined)
					enemy.stamina?.drain(ability.staminaCost);
				if (ability.repositionAfterUse) {
					this.startReposition(
						enemy,
						ability.repositionAfterUse,
						playerCX,
						playerCY,
					);
				}
			}
		}
	}

	/**
	 * Fires a smash's camera shake partway through its windup, once per attack.
	 *
	 * Deliberately NOT in `executeAbility`: the effect lands at the *end* of the windup, and a
	 * screen kick that late reads as a delayed reaction to an animation that already swung. The
	 * shake belongs where the fist is coming down, so it leads the damage rather than trailing it.
	 * The impact's own feedback (sound, dust, the hit) stays on the damage frame.
	 */
	private updateAbilityShake(
		enemy: Enemy,
		ability: EnemyAbility | null,
		windup: number,
	) {
		if (enemy.abilityShakeFired) return;
		if (
			ability?.kind !== AbilityKind.GROUND_SMASH ||
			ability.shakesCamera === false
		)
			return;
		if (enemy.stateTimer < windup * (ability.shakeWindupFraction ?? 0.5))
			return;

		enemy.abilityShakeFired = true;
		this.camera.shakeAt(
			enemy.centerX,
			enemy.centerY,
			ability.shakeIntensity ?? CAMERA_SHAKE_INTENSITY,
			ability.shakeDuration ?? CAMERA_SHAKE_DURATION,
		);
	}

	/**
	 * Applies one ability's effect. **This switch is the extension point for new enemy
	 * attacks** — a new attack is a new `AbilityKind`, a new options interface, and a new case
	 * here. It needs no new fields on `Enemy` and no new branches in the chase logic.
	 *
	 * @returns Whether the attack happened. False only for an attack that can still fail at
	 *          the moment of release (a throw with nowhere clear to throw); a melee that misses
	 *          on distance still counts as performed.
	 */
	private executeAbility(
		enemy: Enemy,
		ability: EnemyAbility,
		playerCX: number,
		playerCY: number,
	): boolean {
		switch (ability.kind) {
			case AbilityKind.MELEE:
				this.soundSystem.playAt(
					ability.sound ?? enemy.typeDef.sounds.attackSound,
					enemy.centerX,
					enemy.centerY,
					ENEMY_AI_CONFIG.voicePitchVariation,
				);
				// Re-checked at impact: the player may have stepped behind cover during the windup,
				// and that is a whiff — performed, but nothing lands.
				if (!this.hasReach(enemy, playerCX, playerCY)) return true;
				this.damagePlayer(
					this.abilityDamage(enemy, ability.damage),
					playerCX,
					playerCY,
					{ damageType: ability.damageType, source: enemy.typeName },
				);
				this.rollBleed(enemy);
				return true;

			case AbilityKind.THROW:
				// One release path for every throw: a fireball *is* a thrown explosive with a short fuse
				// and its own sprite, so it takes the same scatter-then-clearance treatment rather than a
				// parallel implementation that would have to relearn water, cover and cook-offs.
				return this.throwExplosive(enemy, ability, playerCX, playerCY);

			case AbilityKind.GROUND_SMASH: {
				this.soundSystem.playAt(
					ability.sound ?? enemy.typeDef.sounds.attackSound,
					enemy.centerX,
					enemy.centerY,
				);
				this.dustSystem?.spawn(
					enemy.centerX,
					enemy.centerY + enemy.hitboxH / 2,
				);

				// Linear falloff from the centre, so backing off during the windup reduces the hit
				// rather than being all-or-nothing at the rim.
				const radiusPx = ability.radiusTiles * TILE_SIZE;
				const dist = enemy.distanceTo(playerCX, playerCY);
				// The shockwave travels along the ground, so a wall between them shelters the player.
				if (dist > radiusPx || !this.hasReach(enemy, playerCX, playerCY))
					return true;
				const damage = Math.round(
					this.abilityDamage(enemy, ability.damage) * (1 - dist / radiusPx),
				);
				if (damage > 0)
					this.damagePlayer(damage, playerCX, playerCY, {
						damageType: ability.damageType,
						source: enemy.typeName,
					});
				return true;
			}
		}
	}

	/**
	 * An ability's damage scaled by the buffs the enemy is currently under — the enemy-side
	 * counterpart to the player's `getEquippedDamage`, and the single place a buffed enemy's output
	 * is computed, so every `AbilityKind` above gets it by routing its damage through here.
	 *
	 * Unbuffed (which is every enemy that has never drunk anything) the multiplier is exactly 1, so
	 * this is a no-op multiply on the overwhelmingly common path.
	 */
	private abilityDamage(enemy: Enemy, base: number): number {
		return base * enemy.buffs.multiplier(StatMultiplier.ATTACK);
	}

	/**
	 * Rolls this type's `biteCausesBleed` chance and opens a bleeding wound on the player if it hits.
	 *
	 * Called from the `MELEE` case alone, which is what makes bleeding a property of a *bite* rather
	 * than of damage in general: a fireball or a lobbed grenade cannot cause it whatever the type
	 * declares. A type without the field (every boss) early-outs before `simRandom` is even
	 * reached, so this costs nothing on the types that don't want it.
	 *
	 * A second bite while already bleeding refreshes the affliction to a fresh 10s rather than
	 * stacking a second one — that is `DebuffSet.apply`'s existing rule, not something added here, and
	 * it is why being surrounded is what makes bleeding lethal.
	 */
	private rollBleed(enemy: Enemy) {
		const chance = enemy.typeDef.biteCausesBleed;
		if (!chance || simRandom() >= chance) return;
		// Through `applyDebuff` rather than `player.debuffs.apply`, so a future bleed resistance is
		// honoured by the one gate every hazard already passes through.
		applyDebuff(player, { type: DebuffType.BLEED });
	}

	/**
	 * Forces an enemy into CHASE regardless of its awareness radius — the aggro of being shot from
	 * cover, caught in a blast or set alight. Goes through `transition`, so an alerted enemy gets
	 * exactly what a spotting one does: the bark, the "!" icon, a fresh chase timer, a repath clock
	 * seeded to a random phase (a blast alerts a whole group on one frame, and with every clock at
	 * zero they would re-search in lockstep for the rest of the chase) and, for a boss, the battle
	 * music. This used to live on `Enemy` as a bare state write, and the music needed a second
	 * trigger to make up for the branch it skipped.
	 *
	 * DORMANT is ignored along with SPAWNING: both mean "not yet allowed to move", so a boss sniped
	 * from across the map before its geometry has rendered stays put rather than charging through
	 * unrendered walls. It aggros the moment it activates anyway. Already chasing or attacking is
	 * left alone — re-entering CHASE would re-bark and throw away the route.
	 */
	alertEnemy(enemy: Enemy) {
		// A submerged type's own cycle decides when it notices; a hit never drags it out of the water.
		if (enemy.typeDef.submerged) return;
		switch (enemy.state) {
			case EnemyState.DORMANT:
			case EnemyState.SPAWNING:
			case EnemyState.CHASE:
			case EnemyState.ATTACK:
				return;
			default:
				this.transition(enemy, EnemyState.CHASE);
		}
	}

	/**
	 * Applies damage to the player with the full feedback set — the store write, the hurt
	 * vocalization, a blood splat, and the floating number.
	 *
	 * The counterpart to `damageEnemy`: every source of player damage routes through here —
	 * enemy abilities, blasts and burns (ThrowableSystem), barbwire (PlacingSystem) — so a
	 * new hazard can't accidentally ship without the feedback that makes a hit legible.
	 * (Hit-stop is deliberately NOT here; see HitStop.ts for why it triggers off the
	 * store's health drop instead.)
	 *
	 * `opts.sound` swaps the hurt vocalization for a source-specific one (barbwire's
	 * prick), or silences it with `null` for repeating tick damage (burning ground),
	 * where a cry per tick would be spam.
	 *
	 * **Resistances are resolved here**, against `opts.damageType`, because this is the one choke
	 * point every source of player damage passes through — an ability, a blast, a burn tick,
	 * barbwire. For the same reason it reports the AI contract's `damage_taken`, and remembers the
	 * source as `lastPlayerDamageSource` for `player_died`'s cause. A buff that resists the incoming type scales the number down before anything reads
	 * it, so the floating damage number shows what actually landed.
	 *
	 * Armor's own `damageReduction` (declared, still unimplemented) belongs here too, multiplied in
	 * beside the resistance: both are fractions of incoming damage, and neither is a
	 * `StatMultiplier` — that enum scales a stat the player *has*, not damage arriving from
	 * elsewhere. A general all-types DEFENSE buff would be the third term.
	 */
	damagePlayer(
		amount: number,
		playerCX: number,
		playerCY: number,
		opts: {
			sound?: string | null;
			damageType?: DamageType;
			source?: string;
		} = {},
	) {
		// The player's own resistances, resolved exactly as the enemy's are above — a poison tube
		// works the same whoever drank it.
		const damageType = opts.damageType ?? DEFAULT_DAMAGE_TYPE;
		amount = Math.round(amount * playerBuffs.damageTaken(damageType));
		player.takeDamage(amount);
		if (amount > 0) {
			const source = opts.source ?? UNKNOWN_DAMAGE_SOURCE;
			this.lastPlayerDamageSource = source;
			emit(ContractEventType.DAMAGE_TAKEN, {
				amount,
				source,
				damage_type: damageType,
			});
		}
		const sound =
			opts.sound === undefined ? PLAYER_SOUNDS.hurtSound : opts.sound;
		if (sound) this.soundSystem.play(sound);
		if (this.bloodSystem && cosmeticRandom() < BLOOD_CHANCE) {
			const playerZIndex = player.sprite?.zIndex ?? player.y + player.hitboxH;
			this.bloodSystem.spawnOnPlayer(playerCX, playerCY, playerZIndex + 1);
		}
		this.damageNumbers?.spawnOnPlayer(playerCX, playerCY, amount);
	}

	/**
	 * Flees along a shared escape route (`AiShared.tickFleeRoute`) for `flee.totalDuration`, then
	 * settles back to IDLE. The route search, the following, the jitter and the re-pick on arrival
	 * or stall are all the shared mechanics; what is the enemy's here is only *when* fleeing ends
	 * and what to flee from — the player.
	 */
	private updateFlee(enemy: Enemy, dt: number, colliders: readonly AABB[]) {
		enemy.stateTimer += dt;

		if (enemy.stateTimer >= ENEMY_AI_CONFIG.flee.totalDuration) {
			this.rollIdleDuration(enemy);
			this.transition(enemy, EnemyState.IDLE);
			return;
		}

		const chunk = this.collisionWorld.chunk;
		if (!chunk) {
			this.playDirectionalAnimation(enemy, ENEMY_IDLE_ANIMATION, dt);
			return;
		}

		const { flee, pathing } = ENEMY_AI_CONFIG;
		const speed =
			enemy.typeDef.stats.speed *
			TILE_SIZE *
			flee.speedFactor *
			// A slow hinders every gait, unlike a buff, which only scales the chosen chase.
			enemy.debuffs.multiplier(StatMultiplier.SPEED);
		const event = tickFleeRoute(
			enemy,
			dt,
			speed,
			flee,
			pathing,
			() =>
				pickFleeRoute(
					enemy,
					chunk,
					buildIsSolid(this.mapSystem, chunk, colliders),
					this.mapSystem.getComponentGrid(chunk),
					player.centerX,
					player.centerY,
					flee.search,
					pathing.maxExpansions,
					this.mapSystem.getPlayableMask(chunk),
				),
			(nx, ny, stepSpeed) => this.step(enemy, nx, ny, stepSpeed, dt),
		);
		// Boxed in with no reachable escape tile: stand rather than grind a wall.
		if (event === FleeEvent.BOXED_IN || event === FleeEvent.ARRIVED) {
			this.playDirectionalAnimation(enemy, ENEMY_IDLE_ANIMATION, dt);
		}
	}

	/**
	 * Conditions an ability's own data can't express, checked at selection time so a blocked
	 * ability is simply not chosen — the enemy keeps chasing rather than committing to an
	 * attack that will whiff.
	 *
	 * Kept out of `selectAbility` because both cases need the world: remaining charges live on
	 * the enemy, and the throw's clearance needs CollisionWorld.
	 */
	private canUseAbility(
		enemy: Enemy,
		ability: EnemyAbility,
		playerCX: number,
		playerCY: number,
	): boolean {
		if (
			ability.maxUses !== undefined &&
			(enemy.abilityUses[ability.id] ?? 0) <= 0
		)
			return false;
		// Unaffordable drops the ability out of selection rather than blocking the enemy, so the
		// type falls back to a cheaper attack. A type with no pool ignores the cost entirely.
		if (
			ability.staminaCost !== undefined &&
			enemy.stamina &&
			!enemy.stamina.canSpend(ability.staminaCost)
		)
			return false;

		if (ability.kind === AbilityKind.THROW) {
			if (!this.throwableSystem) return false;
			return this.hasThrowClearanceToPlayer(enemy, playerCX, playerCY);
		}
		// Contact attacks are range-gated by `selectAbility`, but range alone lets a zombie bite
		// through a wall the two are pressed against from either side.
		return this.hasReach(enemy, playerCX, playerCY);
	}

	/**
	 * Whether nothing solid stands between the enemy and the player — the gate for every attack
	 * that reaches the player directly rather than flying to them (melee, ground smash).
	 *
	 * Uses the exact collider boxes, not the tile grid `hasLineOfSight` marches: a player hugging
	 * a thin wall stands in a cell the grid calls solid, and a grid ray would refuse a bite from
	 * the *open* side as readily as one through the wall.
	 */
	private hasReach(enemy: Enemy, playerCX: number, playerCY: number): boolean {
		return this.collisionWorld.isSegmentClear(
			enemy.centerX,
			enemy.centerY,
			playerCX,
			playerCY,
		);
	}

	/**
	 * `hasThrowClearance` to the player, through the per-enemy cache (`Enemy.throwClearance`).
	 *
	 * Asked from the chase every frame — twice, by the hold-at-range test and again by ability
	 * selection — and the answer is a swept, dynamic-inclusive line-of-sight cast. The verdict is
	 * reused for `throwClearanceCacheSeconds`, and dropped early the moment either endpoint moves to
	 * another tile, since that is the only way the line's geometry changes faster than the clock.
	 * The scattered aim points in `throwExplosive` go to the uncached cast: each is a different line.
	 */
	private hasThrowClearanceToPlayer(
		enemy: Enemy,
		playerCX: number,
		playerCY: number,
	): boolean {
		const cache = enemy.throwClearance;
		const fromCol = Math.floor(enemy.centerX / TILE_SIZE);
		const fromRow = Math.floor(enemy.centerY / TILE_SIZE);
		const toCol = Math.floor(playerCX / TILE_SIZE);
		const toRow = Math.floor(playerCY / TILE_SIZE);
		const fresh =
			this.clock - cache.checkedAt <
				ENEMY_AI_CONFIG.throwClearanceCacheSeconds &&
			cache.fromCol === fromCol &&
			cache.fromRow === fromRow &&
			cache.toCol === toCol &&
			cache.toRow === toRow;
		if (fresh) return cache.verdict;

		cache.verdict = this.hasThrowClearance(enemy, playerCX, playerCY);
		cache.checkedAt = this.clock;
		cache.fromCol = fromCol;
		cache.fromRow = fromRow;
		cache.toCol = toCol;
		cache.toRow = toRow;
		return cache.verdict;
	}

	/**
	 * Whether a grenade could travel from the enemy to a point without hitting geometry first.
	 *
	 * **Both options are load-bearing.** Swept at the throwable's own half-extent, because a
	 * hairline ray threads past a chest corner that the 8x8 grenade box then catches — which is
	 * how throws once detonated at the thrower's own feet. And against dynamic colliders,
	 * because crates and chests stop a grenade exactly as walls do.
	 */
	private hasThrowClearance(
		enemy: Enemy,
		targetX: number,
		targetY: number,
	): boolean {
		return this.collisionWorld.hasLineOfSight(
			enemy.centerX,
			enemy.centerY,
			targetX,
			targetY,
			{
				halfExtent: THROWABLE_HITBOX / 2,
				includeDynamic: true,
				// A grenade flies over water; it just sinks if it lands in it.
				ignoreLiquid: true,
			},
		);
	}

	/**
	 * Spawns a thrown explosive at a scattered aim point near the player, or returns false if no
	 * scattered point this frame has clearance.
	 *
	 * Serves every `THROW`: a grenade, a fireball and a poison ball differ only in the projectile that
	 * flies and the ability's numbers and payload, so the aim/clearance logic exists once.
	 *
	 * The scatter is rolled *before* the clearance check and the check is made against the
	 * scattered point, not the player: the grenade flies to that point, so that is the line
	 * that has to be clear. A few candidates are tried, then the un-scattered line to the
	 * player — which selection already verified — as the fallback, so a throw is only
	 * abandoned if the player moved behind cover during the windup.
	 */
	private throwExplosive(
		enemy: Enemy,
		ability: ThrowAbility,
		playerCX: number,
		playerCY: number,
	): boolean {
		const offsetRadius = ability.accuracyRadius * TILE_SIZE;

		let targetX = playerCX;
		let targetY = playerCY;
		let clear = false;
		for (
			let attempt = 0;
			attempt < ENEMY_AI_CONFIG.throwScatterAttempts;
			attempt++
		) {
			const angle = simRandom() * Math.PI * 2;
			const scatter = simRandom() * offsetRadius;
			targetX = playerCX + Math.cos(angle) * scatter;
			targetY = playerCY + Math.sin(angle) * scatter;
			if (this.hasThrowClearance(enemy, targetX, targetY)) {
				clear = true;
				break;
			}
		}
		if (!clear) {
			targetX = playerCX;
			targetY = playerCY;
			if (!this.hasThrowClearance(enemy, targetX, targetY)) return false;
		}

		this.soundSystem.playAt(
			ability.sound ?? enemy.typeDef.sounds.attackSound,
			enemy.centerX,
			enemy.centerY,
			ENEMY_AI_CONFIG.voicePitchVariation,
		);
		this.throwableSystem!.spawnGrenade(
			enemy.centerX,
			enemy.centerY,
			targetX,
			targetY,
			{
				attackStat: this.abilityDamage(enemy, ability.damage),
				// Same key the item registry uses, so a thrown ability and a thrown item reach the blast
				// with their damage type by one route rather than two.
				_damageType: ability.damageType,
				_blastRadius: ability.blastRadius,
				_fuseTimer: ability.fuseTimer,
				_throwRange: ability.rangeTiles,
				_throwSpeed: ability.throwSpeed,
				// The icon a projectile with no sprite of its own flies as (a plain lob): a hostile
				// throw has no item to draw.
				_sprite: HOSTILE_THROW_ICON,
				_hostile: true,
				// What flies is the projectile (content/data/projectiles/); the ability keeps the
				// numbers and the payload.
				...projectileMetadata(ability.projectileId),
				...(ability.debuff && { _debuff: ability.debuff }),
				...(ability.impactSound && { _explosionSound: ability.impactSound }),
			},
		);
		return true;
	}

	/**
	 * Picks the short shuffle an enemy takes after using an ability — either straight at the
	 * player or off in a random direction — so a thrower reads as repositioning rather than
	 * standing in one spot lobbing grenades.
	 */
	private startReposition(
		enemy: Enemy,
		cfg: AbilityReposition,
		playerCX: number,
		playerCY: number,
	) {
		const distTiles = randomInRange([cfg.distanceMin, cfg.distanceMax]);
		const angle =
			simRandom() < cfg.towardPlayerChance
				? Math.atan2(playerCY - enemy.centerY, playerCX - enemy.centerX)
				: simRandom() * Math.PI * 2;

		enemy.reposition.remaining = distTiles * TILE_SIZE;
		enemy.reposition.dirX = Math.cos(angle);
		enemy.reposition.dirY = Math.sin(angle);
		enemy.reposition.speedFactor = cfg.speedFactor;
	}

	/**
	 * Walks out the rolled shuffle a frame at a time. A wall that eats the step ends the
	 * shuffle early (via the no-progress check) so the enemy plants and attacks again
	 * instead of grinding into geometry.
	 */
	private updateReposition(enemy: Enemy, dt: number) {
		if (dt <= 0) return;
		const speed =
			enemy.typeDef.stats.speed *
			TILE_SIZE *
			enemy.reposition.speedFactor *
			// A slow hinders every gait, unlike a buff, which only scales the chosen chase.
			enemy.debuffs.multiplier(StatMultiplier.SPEED);
		// Never past the end of the shuffle: the last step is shortened to land exactly on it.
		const step = Math.min(speed * dt, enemy.reposition.remaining);
		const travelled = this.step(
			enemy,
			enemy.reposition.dirX,
			enemy.reposition.dirY,
			step / dt,
			dt,
		);

		if (travelled < step * ENEMY_AI_CONFIG.repositionBlockedFraction) {
			enemy.reposition.remaining = 0;
			return;
		}
		enemy.reposition.remaining -= travelled;
	}

	/**
	 * **The one way to damage an enemy.** Applies the hit and everything that goes with it:
	 * the white flash and health bar (via `takeDamage`), the floating damage number, the
	 * hurt vocalization, a blood splat, the optional aggro wake-up, and — on a kill — the
	 * despawn and the loot drop.
	 *
	 * This exists because that sequence used to be hand-written at six call sites (melee,
	 * hitscan, dog bite, grenade blast, molotov burn, barbwire proximity) and had already
	 * drifted: the barbwire path called `killEnemy` without `dropEnemyLoot`, so an enemy that
	 * bled out on barbwire dropped nothing while the same enemy killed any other way dropped
	 * normally. Nobody noticed because the sequence looked plausible in isolation.
	 *
	 * It is also the extension point for new attacks. A boss ground-smash, a shockwave, or a
	 * damage-over-time aura only needs to work out *which* enemies it hits and how hard —
	 * everything that happens to an enemy as a result is already correct here.
	 *
	 * Callers iterating the enemy array must walk it **backwards**, since a kill splices by
	 * index.
	 *
	 * @param index Index into `getEnemies()`.
	 * @param amount Damage to apply.
	 * @returns Whether the hit killed, plus the enemy — which stays valid after a kill, so
	 *          the caller can react (e.g. the dog dropping its committed target).
	 */
	damageEnemy(
		index: number,
		amount: number,
		opts: DamageOptions = {},
	): DamageResult {
		const enemy = this.enemies[index];

		// Resistance is applied here, before the number is flashed, logged, or subtracted — so the
		// floating damage number, the debug line and the health bar all report what the target
		// actually took. Resolved once and rebound, rather than at `takeDamage`, because everything
		// below reads `amount` too. An unresisted hit multiplies by exactly 1.
		amount = Math.round(
			amount * enemy.buffs.damageTaken(opts.damageType ?? DEFAULT_DAMAGE_TYPE),
		);

		if (debugRuntime.overlayEnabled) {
			console.log(
				`[DEBUG] enemy damaged: ${enemy.typeName} ${amount}${opts.crit ? ' CRIT' : ''} (hp:${enemy.health}→${enemy.health - amount})`,
			);
		}

		const killed = enemy.takeDamage(amount);

		// Wakes an unaware enemy. Set by attacks that can land from outside its awareness
		// radius (gunfire, explosions), so being shot from cover still draws aggro. For a boss this
		// is also what starts the battle track: `alertEnemy` goes through `transition`, whose
		// "spotted" branch is the music's one trigger.
		if (opts.alert) this.alertEnemy(enemy);

		this.damageNumbers?.spawnOnEnemy(
			enemy.centerX,
			enemy.centerY,
			amount,
			opts.crit ?? false,
		);
		// Keyed on the enemy id so a rapid second hit re-triggers rather than stacking.
		this.soundSystem.playAtOnce(
			enemy.typeDef.sounds.hurtSound,
			enemy.centerX,
			enemy.centerY,
			enemy.id,
		);
		if (this.bloodSystem && cosmeticRandom() < BLOOD_CHANCE) {
			this.bloodSystem.spawnOnEnemy(
				enemy.centerX,
				enemy.centerY,
				enemy.sprite.zIndex + 1,
			);
		}

		// Persisted immediately on damage, so what the player actually did to the boss survives a
		// reload however long the coarse auto-heal interval has left to run.
		if (enemy.bossId !== null && !killed) this.persistBossHealth(enemy);

		if (killed) {
			// **The defeated-forever record belongs here, inside the one kill path**, not at a call
			// site that happens to kill bosses today. `killEnemy` is private precisely so an attack
			// added later cannot kill a boss without this running — the same reasoning that made the
			// loot drop unbypassable after barbwire silently skipped it.
			if (enemy.bossId !== null) {
				globalStore.getState().recordBossDefeated(enemy.bossId);
				this.endBossMusic(enemy);
				// Music, so the music toggle silences it — same rule as the death sting.
				if (gameStore.getState().musicEnabled)
					this.soundSystem.play(enemy.typeDef.boss!.defeatSting);
			}
			// A static enemy stays dead for its table's respawn delay — here for the same reason.
			if (enemy.placementId !== null)
				globalStore.getState().recordStaticEnemyKill(enemy.placementId);
			// The kill count and Monsterdex entry, here for the same reason — bosses included.
			gameStore.getState().recordEnemyKill(enemy.typeName);
			// The contract's kill event, here for the same reason: every hostile type and every boss
			// dies through this branch, so a new enemy counts with no further change.
			emit(ContractEventType.ENEMY_KILLED, {
				enemy_type: enemy.typeName,
				is_boss:
					enemyContractCategoryOf(enemy.typeName) === EntityCategory.BOSS,
				source: opts.source ?? UNKNOWN_DAMAGE_SOURCE,
			});
			this.killEnemy(index);
			if (debugRuntime.overlayEnabled) {
				const tileX = Math.floor(enemy.centerX / TILE_SIZE);
				const tileY = Math.floor(enemy.centerY / TILE_SIZE);
				console.log(
					`[DEBUG] enemy killed: ${enemy.typeName} at tile:(${tileX},${tileY})`,
				);
			}
			this.itemSystem?.dropEnemyLoot(enemy);
		}

		return { killed, enemy };
	}

	/**
	 * Removes an enemy and its visuals, returning the dead instance.
	 *
	 * **Private on purpose.** This is the despawn half only — it plays the death sound and
	 * tears down the display objects, but drops no loot and shows no damage feedback. It used
	 * to be public, and the barbwire damage path called it directly and so silently skipped
	 * the loot drop. `damageEnemy` is now the only caller, which is what makes that class of
	 * bug unrepresentable. Bulk teardown goes through `clearAll` instead.
	 *
	 * Callers iterating enemies must walk the array backwards, since this splices by index.
	 */
	private killEnemy(index: number): Enemy {
		const enemy = this.enemies[index];
		this.soundSystem.playAt(
			enemy.typeDef.sounds.deathSound,
			enemy.centerX,
			enemy.centerY,
			ENEMY_AI_CONFIG.voicePitchVariation,
		);
		// Before the teardown, while the enemy still knows where it stood and which way it was
		// facing. The corpse animation is a detached sprite from here on — see DeathAnimationSystem
		// for why the dead enemy is not kept in the array in a DYING state.
		this.deathAnimations?.play(enemy);
		destroyAgentDisplay(enemy, this.worldContainer, this.animationSystem, [
			enemy.healthBar,
			enemy.nameLabel,
		]);
		this.enemies.splice(index, 1);
		return enemy;
	}

	/**
	 * Removes an enemy that walked out of the map through a forest opening, as if it had gone on into
	 * the woods: its display torn down like `clearAll`'s, with no death sound or animation, no loot, no
	 * kill and no boss record — the opposite of `killEnemy`, and deliberately not via `damageEnemy`.
	 * It stops counting toward the wave cap, so the next wave tops the map back up exactly as it does
	 * after a kill. Splices by index, like `killEnemy`.
	 */
	private removeQuietly(index: number) {
		const enemy = this.enemies[index];
		destroyAgentDisplay(enemy, this.worldContainer, this.animationSystem, [
			enemy.healthBar,
			enemy.nameLabel,
		]);
		this.enemies.splice(index, 1);
		debugRuntime.log(`[DEBUG] enemy left the map: ${enemy.typeName}`);
	}

	/**
	 * A boss's bar is widened by `BossDef.healthBarScale`, so it is wider than its own hitbox —
	 * hence centred on the hitbox rather than left-aligned to it — and its name sits centred on top.
	 */
	private drawHealthBar(enemy: Enemy) {
		const barW = enemy.hitboxW * (enemy.typeDef.boss?.healthBarScale ?? 1);

		const { width } = drawBar(
			enemy.healthBar,
			barW,
			enemy.healthFraction,
			healthBarStyle(enemy),
		);
		const barY = enemy.y - healthBarRise(enemy);
		placeBar(enemy.healthBar, enemy.centerX - width / 2, barY);
		// The enemy's own depth (its sprite's, set in `syncSpriteToPosition` just before this), so
		// the bar is in front of whatever the enemy is in front of and behind whatever it is behind.
		// The fraction is what breaks the tie with its own sprite, so the bar never sinks into it.
		enemy.healthBar.zIndex = enemy.sprite.zIndex + OVERHEAD_DEPTH_BIAS;

		if (enemy.nameLabel) {
			enemy.nameLabel.x = enemy.centerX;
			enemy.nameLabel.y = barY - BOSS_NAME_GAP;
			enemy.nameLabel.zIndex = enemy.healthBar.zIndex;
		}
	}

	/**
	 * Plays the given animation for the enemy's current facing. `animation` is the base name
	 * ('idle', 'run', 'attack'); the per-type animation set is resolved from the type's own
	 * sprite folder, so a new enemy type needs no change here.
	 */
	private playDirectionalAnimation(
		enemy: Enemy,
		animation: string,
		dt: number,
	) {
		playDirectionalAnimation(
			this.animationSystem,
			enemy,
			enemyAnimPrefix(enemy.typeDef.sprite),
			animation,
			dt,
		);
	}

	/**
	 * Rolls the next idle — the enemy's between-legs pause, biased by its disposition and
	 * sometimes zero, so a restless shambler strings two legs together.
	 */
	private rollIdleDuration(enemy: Enemy) {
		enemy.idleDuration = rollWanderPause(enemy, ENEMY_AI_CONFIG.wander);
	}

	private transition(enemy: Enemy, newState: EnemyState) {
		// "Spotting" is the moment an unaware enemy starts chasing. Entering CHASE from
		// ATTACK is just re-closing the gap mid-fight, so it doesn't re-trigger the bark.
		const spotted =
			newState === EnemyState.CHASE &&
			enemy.state !== EnemyState.CHASE &&
			enemy.state !== EnemyState.ATTACK;

		if (newState !== EnemyState.ATTACK) enemy.activeAbility = null;
		else enemy.abilityShakeFired = false;
		enemy.state = newState;
		enemy.stateTimer = 0;
		if (newState === EnemyState.CHASE) {
			enemy.chaseWithoutAttackTimer = 0;
			// A random phase on the repath clock, so a group that spots the player together
			// doesn't re-search in lockstep every interval thereafter.
			resetPathState(enemy, ENEMY_AI_CONFIG.pathing.pathRecalcInterval);
			resetStallDetector(enemy);
		} else {
			resetPathState(enemy);
			enemy.pathTimer = 0;
			enemy.reposition.remaining = 0;
		}

		if (spotted) {
			// The boss battle track starts on the same event the alert icon does — the boss noticing
			// the player, whether by sight or by being hit (`alertEnemy` arrives here too). That is
			// deliberate feedback that a hard fight has begun, and hanging it on this one transition is
			// why nothing has to poll the awareness radius separately and why there is no second
			// trigger on damage.
			if (enemy.bossId !== null) this.startBossMusic(enemy);
			if (enemy.bossId !== null && enemy.typeDef.dialogScene) {
				this.onDialogScene?.(enemy.typeDef.dialogScene);
			}
			triggerAlertIcon(enemy);
			const spotSound = enemy.typeDef.sounds.spotSound;
			if (spotSound) {
				// Keyed separately from the enemy's other vocalizations — sharing `enemy.id`
				// would let an in-flight spot bark swallow a hurt sound, and vice versa.
				this.soundSystem.playAtOnce(
					spotSound,
					enemy.centerX,
					enemy.centerY,
					`${enemy.id}-spot`,
				);
			}
		}
	}

	/**
	 * Starts a wander leg toward a spot the enemy can actually walk to (see
	 * `AiShared.pickClearWanderTarget`). Only the boss excludes the player's body, because only
	 * the boss is blocked by it.
	 */
	private pickWanderTarget(enemy: Enemy) {
		pickClearWanderTarget(enemy, ENEMY_AI_CONFIG.wander, this.collisionWorld, {
			excludeBody: enemy.typeDef.boss ? player.bounds : undefined,
			playable: this.currentChunkRef
				? this.mapSystem.getPlayableMask(this.currentChunkRef)
				: undefined,
		});
	}

	/**
	 * One frame of movement along a unit heading, with facing, speed-scaled run animation and
	 * footstep (`AiShared.stepAgent`). Returns the pixels actually covered.
	 */
	private step(
		enemy: Enemy,
		nx: number,
		ny: number,
		speedPx: number,
		dt: number,
	): number {
		const opts = this.stepOpts;
		opts.bodies = this.bodiesFor(enemy);
		opts.setPrefix = enemyAnimPrefix(enemy.typeDef.sprite);
		opts.gait = enemy.typeDef.run;
		opts.eightWay = this.eightWayFolders.has(enemy.typeDef.sprite);
		opts.walkSound = enemy.typeDef.sounds.walkSound;
		return stepAgent(enemy, nx, ny, speedPx, dt, opts);
	}

	/** A boss has its own row in the body-rule table; everything else is an ordinary enemy. */
	private kindOf(enemy: Enemy): ActorKind {
		return enemy.bossId !== null ? ActorKind.BOSS : ActorKind.ENEMY;
	}

	/**
	 * The actor bodies solid to this enemy, by the table in `ActorCollision.ts`: the player's for a
	 * boss, nothing for an ordinary enemy (a horde that body-blocked would pin the player in place
	 * rather than swarm them — it gets the soft separation instead). A dead player has no body at
	 * all, which the PLAYER provider in `index.ts` handles rather than a check here.
	 */
	/**
	 * The HARD boxes this enemy moves against. For a boss, the map's exits too: it never leaves its
	 * arena, so a forest opening's trigger is a wall to it alone — every other enemy may follow the
	 * player in, and is removed on touching it (`removeQuietly`).
	 */
	private bodiesFor(enemy: Enemy): readonly AABB[] {
		const bodies = hardBodiesFor(
			enemy,
			this.kindOf(enemy),
			this.collisionWorld,
			this.bodyScratch,
		) as AABB[];
		if (enemy.typeDef.boss && this.currentChunkRef)
			bodies.push(...this.mapSystem.getExitBoxes(this.currentChunkRef));
		return bodies;
	}
}
