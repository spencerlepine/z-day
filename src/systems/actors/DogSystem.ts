/**
 * DogSystem — spawning, AI state machine, pathfinding, and combat for dogs.
 *
 * Modelled on EnemySystem, but inverted in two ways that shape the whole file:
 *  - The dog is a *hunter of enemies*, not of the player, so one dog faces many
 *    candidate targets. It commits to the first enemy it detects and holds that target
 *    until the enemy dies or leaves detection range, rather than re-picking per frame.
 *  - The dog cannot be damaged, so there is no health, health bar, hit flash, or death.
 *
 * AI State Machine: wander ↔ chase → attack → chase, with flee reachable from wander
 * and chase. The between-legs standing pause is folded into WANDER (see DogState).
 *
 * Wild dogs are ephemeral — re-rolled on every chunk change and never saved. A dog tamed
 * with a bone is persisted (see `DogSave` in gameStore) and respawned beside the player on
 * load and on every room change, where it follows its owner instead of roaming freely.
 *
 * Movement, route following, flee-route search, collision, spawn-tile selection, heading
 * jitter, stall detection, the alert icon, directional animation, walk sounds, the camera
 * cull, the weighted breed roll, and debug-overlay build/teardown are all shared with
 * EnemySystem via AiShared — none of it is reimplemented here.
 *
 * Behaviour tuning lives in DOG_AI_CONFIG; per-type stats in each DogTypeDef — both in
 * DogTypes.ts. There are no tuning numbers in this file.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { Action, Input } from '../../components/Input';
import { AABB, Physics } from '../../components/Physics';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { createOutlineTexture, OUTLINE_COLOR } from '../render/SpriteOutline';
import { ActorKind } from '../../entities/actors/ActorCollision';
import { randomInRange } from '../../entities/actors/AiConfig';
import { Dog, DogState } from '../../entities/actors/Dog';
import {
	TAME_NEEDS_BONE_WARNING,
	type DogTypeDef,
} from '../../entities/actors/DogTypes';
import { DOG_AI_CONFIG, MAX_TAMED_DOGS } from '../../content/aiTypes';
import { passiveMobsById } from '../../content/passiveMobs';
import {
	rollSpawnCount,
	SPAWN_TABLES,
	spawnTableActive,
} from '../../content/spawnTables';
import { animationRow, Direction } from '../../entities/Direction';
import { Enemy, EnemyState } from '../../entities/actors/Enemy';
import { PathStatus, PathStep } from '../../entities/Entity';
import { ItemId } from '../../entities/items/ItemRegistry';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import type { MobSave } from '../../state/globalStore';
import { showWarningPopup } from '../../ui/components/Popups';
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
	isLeavingMap,
	pickClearWanderTarget,
	pickFleeRoute,
	pickSpawnPositions,
	playTestingScatterPosition,
	playDirectionalAnimation,
	repathIfDue,
	resetPathState,
	resetStallDetector,
	rollWanderPause,
	rollWeighted,
	separateFromBodies,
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
	withinHysteresis,
	spawnMoment,
	tableSpawnFieldFor,
} from './AiShared';
import { PLAY_TESTING_MAP_ID } from '../../RunMode';
import { drawAlertIcon } from '../feedback/AlertIcon';
import {
	BAR_STYLES,
	barHeight,
	drawBar,
	placeBar,
} from '../feedback/BarRenderer';
import { AnimationSystem, FRAME_DURATION } from '../render/AnimationSystem';
import { DogTargetMarker } from './DogTargetMarker';
import { EnemySystem } from './EnemySystem';
import { INTERACT_RADIUS } from '../gameplay/InteractableSystem';
import { MapChunk, MapSystem } from '../world/MapSystem';
// Type-only, to stay clear of an import cycle through the systems that own the player.
import type { PlayerSystem } from './PlayerSystem';
import { SoundSystem } from '../audio/SoundSystem';
import { ContractEventType, emit } from '../../contract/Events';
import { simRandom } from '../../Rng';

/** Every dog breed by mob id: the `passive-mobs/` entries driven by the dog AI. */
const DOG_TYPES = passiveMobsById<DogTypeDef>('dog');

// Rolled on every outdoor map, on the tiles whose biome lists it.
const SPAWN_TABLE = SPAWN_TABLES['wild-dogs'];
const SPAWN_WEIGHTS = SPAWN_TABLE.entries.map((e) => ({
	type: e.mobId,
	weight: e.weight,
}));

/**
 * Which of a breed's two sprite sets a dog is drawn with. Derived from `dog.tamed`, never
 * stored, so a dog restored from the save needs nothing beyond the flag it already carries.
 */
enum DogSkin {
	WILD = 'wild',
	TAMED = 'tamed',
}

/** The DogTypeDef folder each skin's sheets are loaded from. */
const DOG_SKIN_FOLDER: Record<DogSkin, (typeDef: DogTypeDef) => string> = {
	[DogSkin.WILD]: (typeDef) => typeDef.sprite,
	[DogSkin.TAMED]: (typeDef) => typeDef.stats.tamedSprite,
};

/**
 * AnimationSystem set-name prefix for one breed's sets in one skin — `dog_stray_tamed_`, say —
 * so every folder registers under its own key and the two skins never collide.
 */
function dogAnimPrefix(typeName: string, skin: DogSkin): string {
	return `dog_${typeName}_${skin}_`;
}

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`). */
enum DogAnim {
	IDLE = 'idle',
	WALK = 'walk',
	RUN = 'run',
	ATTACK = 'attack',
}

/** Debug overlay colours — cyan for perception, orange for strike reach. */
const DEBUG_DETECTION_COLOR = 0x44ddff;
const DEBUG_REACH_COLOR = 0xff9900;
const DEBUG_HITBOX_COLOR = 0x44ddff;

/**
 * Prefix for persisted `DogSave.id`s, keeping them in a separate namespace from the
 * per-session `dog_N` runtime ids.
 */
const TAMED_DOG_ID_PREFIX = 'tamed_dog_';

/** Pixels between the dog's hitbox top and the "!" alert icon (no health bar to clear). */
const ALERT_ICON_GAP = 2;

/** zIndex fraction that sorts the "!" in front of its own dog's sprite and nothing else. */
const ALERT_ICON_DEPTH_BIAS = 0.5;

/** World px between the floating health bar and the dog's head — the enemy's. */
const HEALTH_BAR_GAP = 1;

/**
 * The white rim drawn around the dog the player could tame right now — the same cue as a chest's
 * highlight, traced from the art's alpha at runtime (see SpriteOutline). One art pixel thick.
 */
const TAME_OUTLINE_COLOR = OUTLINE_COLOR;

/** zIndex fraction that sorts the tame outline just behind its own dog's sprite. */
const TAME_OUTLINE_DEPTH_BIAS = -0.25;

/** The kill source a dog's bite reports to the AI contract. */
const DOG_BITE_SOURCE = 'dog';

export class DogSystem {
	private dogs: Dog[] = [];
	private animationSystem: AnimationSystem;
	private mapSystem: MapSystem;
	private collisionWorld: CollisionWorld;
	private camera: Camera;
	private soundSystem: SoundSystem;
	private worldContainer: Container;
	/** The depth-sorted layer (`entityLayer` in index.ts) the dog's sprite and "!" draw into. */
	private entityLayer: Container;
	private enemySystem: EnemySystem;
	private input: Input;
	private playerSystem: PlayerSystem | null = null;
	private targetMarker: DogTargetMarker;
	private nextId = 0;
	private assetsLoaded = false;

	private currentChunkRef: MapChunk | null = null;
	/** Reused scratch buffer for the per-dog tile-collider broadphase query. */
	private tileColliderBuf: AABB[] = [];
	/** Reused scratch for the actor body rules — see `AiShared.BodyScratch`. */
	private bodyScratch = createBodyScratch();
	/** The one `StepOptions` every dog steps through; `step` rewrites its per-dog fields. */
	private stepOpts: StepOptions;
	/**
	 * The one outline sprite, behind whichever dog `getTameableDogInRange` offers — only one can be
	 * tamed at a time. Its texture follows the dog's animation frame, each frame traced once.
	 */
	private tameOutline = new Sprite(Texture.EMPTY);
	/** Per animation frame, its outline silhouette — or null where the pixels couldn't be read. */
	private tameOutlineCache = new WeakMap<Texture, Texture | null>();

	constructor(
		animationSystem: AnimationSystem,
		mapSystem: MapSystem,
		collisionWorld: CollisionWorld,
		camera: Camera,
		soundSystem: SoundSystem,
		worldContainer: Container,
		entityLayer: Container,
		enemySystem: EnemySystem,
		input: Input,
	) {
		this.animationSystem = animationSystem;
		this.mapSystem = mapSystem;
		this.collisionWorld = collisionWorld;
		this.camera = camera;
		this.soundSystem = soundSystem;
		this.worldContainer = worldContainer;
		this.entityLayer = entityLayer;
		this.enemySystem = enemySystem;
		this.input = input;
		this.targetMarker = new DogTargetMarker(worldContainer);
		this.tameOutline.visible = false;
		entityLayer.addChild(this.tameOutline);
		this.stepOpts = {
			collisionWorld,
			buf: this.tileColliderBuf,
			animationSystem,
			setPrefix: '',
			animation: DogAnim.RUN,
			gait: { speed: 1, frameDuration: FRAME_DURATION },
			walkSound: null,
			walkSoundInterval: DOG_AI_CONFIG.walkSoundInterval,
			soundSystem,
		};
	}

	/** Injected only to play the interact pose when the player hands over a bone. */
	setPlayerSystem(playerSystem: PlayerSystem) {
		this.playerSystem = playerSystem;
	}

	async init() {
		// Every animation of both skins of every breed. Concurrent: each set registers under its
		// own key, so serializing them only added round trips to boot.
		const loads: Promise<void>[] = [];
		for (const [typeName, typeDef] of Object.entries(DOG_TYPES)) {
			for (const skin of Object.values(DogSkin)) {
				const folder = DOG_SKIN_FOLDER[skin](typeDef);
				for (const anim of typeDef.animations) {
					loads.push(
						this.animationSystem.load(
							`${dogAnimPrefix(typeName, skin)}${anim}`,
							`${folder}${anim}.json`,
						),
					);
				}
			}
		}
		await Promise.all(loads);
		this.assetsLoaded = true;
	}

	/**
	 * The set prefix this dog is drawn from right now: the vest once tamed, the plain coat
	 * before. Every animation call goes through here, so the art follows `dog.tamed` with no
	 * other bookkeeping.
	 */
	private animPrefix(dog: Dog): string {
		return dogAnimPrefix(
			dog.typeName,
			dog.tamed ? DogSkin.TAMED : DogSkin.WILD,
		);
	}

	/**
	 * Clears any existing dogs, restores the player's tamed dog(s) beside them, and rolls
	 * this chunk's wild-dog population.
	 *
	 * This is the one choke point for populating a chunk with dogs — index.ts already calls
	 * it on load and on every room/door transition, so restoring tamed dogs here means a
	 * future transition path can't add a way to lose your dog. Wild dogs stay ephemeral
	 * (re-rolled every chunk, unless a `saved` room snapshot puts them back); tamed dogs come
	 * from the save.
	 */
	spawnForChunk(chunk: MapChunk, saved: readonly MobSave[] | null = null) {
		this.clearAll();
		if (!this.assetsLoaded) return;

		this.currentChunkRef = chunk;
		// A transition spawns mid-frame, after the new map's interactables but before the next
		// frame's refresh — so without this, placement would dodge the *previous* map's crates.
		this.collisionWorld.refresh();

		this.spawnTamedDogs(chunk);

		// Wild dogs never spawn in rooms; tamed ones above still follow the player in.
		if (chunk.indoor) return;

		// DEV TESTING: one of every dog type, all on the spawn tile.
		if (chunk.id === PLAY_TESTING_MAP_ID) {
			for (const type of Object.keys(DOG_TYPES)) {
				const pos = playTestingScatterPosition(DOG_TYPES[type].stats);
				this.spawnSingleDog(type, pos.x, pos.y);
			}
			return;
		}

		if (saved) {
			for (const mob of saved) {
				if (mob.kind !== ActorKind.DOG || !DOG_TYPES[mob.type]) continue;
				const dog = this.spawnSingleDog(mob.type, mob.x, mob.y);
				if (mob.health !== null) dog.health = mob.health;
			}
			return;
		}
		if (!spawnTableActive(SPAWN_TABLE, spawnMoment())) return;
		if (simRandom() > SPAWN_TABLE.chance) return;
		this.spawnBatch(chunk, rollSpawnCount(SPAWN_TABLE.count));
	}

	/**
	 * Re-materialises every persisted tamed dog next to the player, already tamed so it
	 * starts following immediately. Iterates the save array rather than assuming one entry —
	 * raising MAX_TAMED_DOGS needs no change here.
	 */
	private spawnTamedDogs(chunk: MapChunk) {
		for (const saved of gameStore.getState().getTamedDogs()) {
			// Only one type exists, so the breed isn't persisted — a restored dog rolls a type
			// the same way a wild one does. Persisting `DogSave.type` is the extension point if
			// breeds ever differ visually.
			const typeName = this.pickRandomType();
			const placement = this.findPlacementNearPlayer(chunk, typeName);
			if (!placement) {
				// Nowhere clear within range (a tight doorway, say). Skipping this chunk is safe:
				// the save still holds the dog, so the next transition tries again.
				debugRuntime.log(
					`[DEBUG] tamed dog ${saved.id}: no clear spawn near player, skipped`,
				);
				continue;
			}
			// Tamed from construction, so its very first texture is already the vest.
			const dog = this.spawnSingleDog(typeName, placement.x, placement.y, true);
			dog.saveId = saved.id;
			dog.attackStat = saved.attackStat;
		}
	}

	/**
	 * Random collider-free spot `tamedSpawnDistanceRange` tiles from the player, or null if
	 * none of `tamedSpawnAttempts` tries lands clear. Random angle per attempt rather than a
	 * fixed ring so a dog restored repeatedly in the same doorway doesn't always appear in
	 * the same corner.
	 */
	private findPlacementNearPlayer(
		chunk: MapChunk,
		typeName: string,
	): { x: number; y: number } | null {
		const stats = DOG_TYPES[typeName].stats;
		const playerCX = player.centerX;
		const playerCY = player.centerY;
		for (
			let attempt = 0;
			attempt < DOG_AI_CONFIG.tamedSpawnAttempts;
			attempt++
		) {
			const angle = simRandom() * Math.PI * 2;
			const dist =
				randomInRange(DOG_AI_CONFIG.tamedSpawnDistanceRange) * TILE_SIZE;
			const x = playerCX + Math.cos(angle) * dist - stats.hitboxW / 2;
			const y = playerCY + Math.sin(angle) * dist - stats.hitboxH / 2;
			// Off-map positions have no colliders and would read as "clear", so bounds are
			// checked explicitly rather than relying on the collider test.
			if (x < 0 || y < 0) continue;
			if (x + stats.hitboxW > chunk.width * TILE_SIZE) continue;
			if (y + stats.hitboxH > chunk.height * TILE_SIZE) continue;
			if (!this.isSpawnBoxClear(typeName, x, y)) continue;
			// Clear ground on the far side of a wall — another room, outside the perimeter — is
			// still the wrong place: the dog has to appear where it could have walked to its owner.
			if (
				!this.collisionWorld.isSegmentClear(
					playerCX,
					playerCY,
					x + stats.hitboxW / 2,
					y + stats.hitboxH / 2,
				)
			)
				continue;
			return { x, y };
		}
		return null;
	}

	/**
	 * Places the wild dogs through the shared spawn picker (`AiShared.pickSpawnPositions`): open
	 * tiles in the player's walking region, outside the safety radius, clearance-tested for the
	 * breed that will stand there — and clear of the player too, so no dog starts its life being
	 * shoved out of its owner. Breeds are rolled before placement so each test measures the right hitbox.
	 */
	private spawnBatch(chunk: MapChunk, count: number) {
		if (count <= 0) return;
		const types: string[] = [];
		for (let i = 0; i < count; i++) types.push(this.pickRandomType());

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
				isBoxClear: (box) =>
					field.isBoxClear(box) && !Physics.intersects(box, player.bounds),
			},
			{ x: player.centerX, y: player.centerY },
			count,
			DOG_AI_CONFIG.spawnSafetyRadius,
			(i) => DOG_TYPES[types[i]].stats,
		);
		positions.forEach((pos, i) => this.spawnSingleDog(types[i], pos.x, pos.y));
	}

	/**
	 * True if the dog's hitbox, placed at this pixel position, touches no wall, no crate or
	 * other dynamic obstacle, and not the player — a dog spawned inside its owner would have to
	 * be eased out by the soft separation, which reads as a glitch.
	 *
	 * The sub-tile-collider reasoning behind needing a box test rather than a tile test lives
	 * on `CollisionWorld.isBoxClear`; this just supplies the box for the breed being placed.
	 */
	private isSpawnBoxClear(typeName: string, x: number, y: number): boolean {
		const stats = DOG_TYPES[typeName].stats;
		const box = { x, y, width: stats.hitboxW, height: stats.hitboxH };
		return (
			this.collisionWorld.isBoxClear(box, true) &&
			!Physics.intersects(box, player.bounds)
		);
	}

	private spawnSingleDog(
		typeName: string,
		x: number,
		y: number,
		tamed = false,
	): Dog {
		const typeDef = DOG_TYPES[typeName];
		const id = `dog_${this.nextId++}`;
		const dog = new Dog(id, typeName, typeDef, x, y);
		dog.tamed = tamed;

		const idleSet = this.animationSystem.getSet(
			`${this.animPrefix(dog)}${DogAnim.IDLE}`,
		);
		dog.sprite = new Sprite(
			idleSet?.textures[`${DogAnim.IDLE}_${Direction.DOWN}_0`],
		);
		dog.sprite.x = dog.x - dog.hitboxOffsetX;
		dog.sprite.y = dog.y - dog.hitboxOffsetY;
		// Depth-sorted by feet against the player, enemies, walls and chests (`syncSpriteToPosition`
		// keeps the zIndex current). In the unsorted world container it drew beneath every
		// y-sorted object, so a chest it walked in front of covered it.
		this.entityLayer.addChild(dog.sprite);

		createDebugOverlays(dog, this.worldContainer, DEBUG_HITBOX_COLOR, [
			{
				radiusTiles: typeDef.stats.enemyDetectionRadius,
				color: DEBUG_DETECTION_COLOR,
				alpha: 0.3,
			},
			{
				radiusTiles: typeDef.stats.attackReachRadius,
				color: DEBUG_REACH_COLOR,
				alpha: 0.5,
			},
		]);

		dog.alertIcon = new Graphics();
		dog.alertIcon.visible = false;
		drawAlertIcon(dog.alertIcon);
		this.entityLayer.addChild(dog.alertIcon);

		// Beside the sprite in the depth-sorted layer, like an enemy's, so a wall in front of the
		// dog hides its bar too. Shown only for a moment after a hit — see drawHealthBar.
		dog.healthBar = new Graphics();
		dog.healthBar.visible = false;
		this.entityLayer.addChild(dog.healthBar);

		this.pickWanderTarget(dog);
		this.dogs.push(dog);
		return dog;
	}

	clearAll() {
		for (const dog of this.dogs) {
			destroyAgentDisplay(dog, this.worldContainer, this.animationSystem, [
				dog.healthBar,
			]);
		}
		this.dogs = [];
		this.currentChunkRef = null;
		this.targetMarker.clearAll();
		this.tameOutline.visible = false;
	}

	/** Every wild dog as a room snapshot entry. Tamed dogs are left out — they follow the player. */
	snapshotMobs(): MobSave[] {
		return this.dogs
			.filter((d) => !d.tamed)
			.map((d) => ({
				kind: ActorKind.DOG,
				type: d.typeName,
				x: d.x,
				y: d.y,
				health: d.health,
			}));
	}

	/** Every live dog, wild or tamed. Read-only view for the radar; `dogs` stays private. */
	getDogs(): Dog[] {
		return this.dogs;
	}

	/**
	 * The single authority on the tamed-dog cap. Every call site — the key hint, the
	 * interact handler, and load-time spawning — asks this rather than counting
	 * dogs itself, so raising MAX_TAMED_DOGS is a one-line change with no stragglers.
	 *
	 * Counts the *persisted* set rather than live dogs: that's what survives a reload, so
	 * it's the only count that can't disagree with the save. `store.tameDog` re-checks the
	 * same cap, so the two halves can't drift.
	 */
	canTameAnotherDog(): boolean {
		return gameStore.getState().getTamedDogs().length < MAX_TAMED_DOGS;
	}

	/**
	 * The closest untamed dog within interact reach, or null. Shared by the hint resolver
	 * and the interact handler so the thing being offered is always the thing that gets
	 * tamed. Returns null when the cap is reached — at that point there is no tameable dog,
	 * so the hint disappears and the keypress falls through to nothing.
	 */
	getTameableDogInRange(): Dog | null {
		if (!this.canTameAnotherDog()) return null;

		const playerCX = player.centerX;
		const playerCY = player.centerY;

		let closest: Dog | null = null;
		let closestDist = Infinity;
		for (const dog of this.dogs) {
			if (dog.tamed) continue;
			const dist = dog.distanceTo(playerCX, playerCY);
			if (dist > INTERACT_RADIUS || dist >= closestDist) continue;
			closest = dog;
			closestDist = dist;
		}
		return closest;
	}

	/**
	 * True when the player is carrying a bone anywhere in the inventory. Equipping it is
	 * deliberately not required — same rule as a door key.
	 */
	private hasBone(): boolean {
		return gameStore.getState().hasItem(ItemId.BONE);
	}

	/**
	 * Handles a use press aimed at a nearby untamed dog. Tames when all four conditions
	 * hold: a tameable dog is in interact range (which already encodes the cap), the use
	 * action was just pressed, and a bone is somewhere in the inventory. Without a bone the
	 * press only warns. Returns true if it consumed the press.
	 */
	tryTameNearbyDog(): boolean {
		const dog = this.getTameableDogInRange();
		if (!dog) return false;
		if (!this.input.justPressed(Action.CONSUME)) return false;

		if (!this.hasBone()) {
			showWarningPopup(TAME_NEEDS_BONE_WARNING);
			return true;
		}

		// Persisted ids carry their own prefix and tame timestamp. Runtime ids (`dog_N`) come
		// from a counter that restarts each session, so a reloaded save entry and a freshly
		// spawned wild dog could otherwise end up sharing one — this keeps the two namespaces
		// from ever colliding.
		const tameDate = Date.now();
		const saveId = `${TAMED_DOG_ID_PREFIX}${tameDate}`;

		// Record it in the save before consuming the bone, so a rejected tame (cap raced by
		// something else) can't cost the player the item.
		const recorded = gameStore.getState().tameDog({
			id: saveId,
			attackStat: dog.typeDef.stats.attackStat,
			tameDate,
		});
		if (!recorded) return true;

		if (!gameStore.getState().consumeItem(ItemId.BONE)) {
			gameStore.getState().removeDog(saveId);
			return true;
		}

		dog.tamed = true;
		dog.saveId = saveId;
		emit(ContractEventType.DOG_TAMED, { dog_id: saveId });
		// play() skips a request for the animation already running even when its set changed, so
		// without this the plain coat would hold until the dog next switched animation.
		this.animationSystem.reset(dog.id);
		this.playerSystem?.playInteractAnimation();
		this.soundSystem.playAt(
			dog.typeDef.sounds.barkSound,
			dog.centerX,
			dog.centerY,
		);
		debugRuntime.log(`[DEBUG] dog tamed: ${dog.id} (save:${saveId})`);
		return true;
	}

	/**
	 * Advances every on-screen dog's AI, movement, and animation.
	 *
	 * Dynamic obstacles come from CollisionWorld, so a dog paths around exactly what the
	 * enemies and the player collide with — previously the caller assembled that list and
	 * had to pass an identical copy to both AI systems.
	 */
	update(dt: number) {
		const colliders = this.collisionWorld.actorColliders as AABB[];
		this.removeWildDogsLeavingMap();

		for (const dog of this.dogs) {
			// Ahead of the near-camera cull, like a boss's: walking away is not what heals a dog.
			this.regenerate(dog, dt);
			if (!isNearCamera(dog, this.camera)) continue;

			if (dog.attackCooldownTimer > 0) dog.attackCooldownTimer -= dt;

			// Ahead of the state machine so this frame's chase drain lands after the refill, per
			// StaminaPool.update. Holding the breather through a bite lets the attack it is mid-way
			// through finish — the same rule EnemySystem applies during ATTACK.
			dog.stamina?.update(dt, dog.state === DogState.ATTACK);

			// Blown: the dog stops and pants for a beat. Its state is left untouched, so it picks the
			// chase straight back up when it recovers rather than losing its target. Breeds with no
			// `stamina` block have `dog.stamina === null` and never stop.
			if (dog.stamina?.isExhausted) {
				playDirectionalAnimation(
					this.animationSystem,
					dog,
					this.animPrefix(dog),
					DogAnim.IDLE,
					dt,
				);
			} else {
				switch (dog.state) {
					case DogState.WANDER:
						this.updateWander(dog, dt, colliders);
						break;
					case DogState.CHASE:
						this.updateChase(dog, dt, colliders);
						break;
					case DogState.ATTACK:
						this.updateAttack(dog, dt);
						break;
					case DogState.FLEE:
						this.updateFlee(dog, dt, colliders);
						break;
				}
			}

			// The soft side of the actor body rules, once per dog per frame whatever it did above — a
			// dog parked on its target or its owner eases itself clear instead of standing inside them.
			separateFromBodies(
				dog,
				ActorKind.DOG,
				this.collisionWorld,
				this.tileColliderBuf,
				this.bodyScratch,
			);

			dog.syncSpriteToPosition();
			dog.updateFlash(dt);
			// The 24px cell reaches well above the hitbox, so the bar and the "!" are measured from
			// the top of the drawn art — a gap from the hitbox put them inside the dog's head. The
			// "!" also clears the bar while it's up.
			const headAboveHitbox = Math.max(
				0,
				dog.hitboxOffsetY -
					this.animationSystem.headroom(
						`${this.animPrefix(dog)}${DogAnim.IDLE}`,
					),
			);
			const barShown = this.drawHealthBar(dog, dt, headAboveHitbox);
			const barClearance = barShown
				? barHeight(BAR_STYLES.health) + HEALTH_BAR_GAP
				: 0;
			tickAlertIcon(dog, dt, ALERT_ICON_GAP + headAboveHitbox + barClearance);
			// Just in front of its own sprite, the rule an enemy's health bar follows: over the dog,
			// and behind whatever the dog itself is behind.
			dog.alertIcon.zIndex = dog.sprite.zIndex + ALERT_ICON_DEPTH_BIAS;

			dog.barkTimer = tickIntervalSound(
				dog.barkTimer,
				dt,
				dog.typeDef.sounds.barkIntervalRange,
				dog.typeDef.sounds.barkSound,
				dog,
				this.soundSystem,
			);
		}

		// One marker for the whole system: with a single dog today there is only ever one
		// committed target. Raising the dog count means one marker per dog.
		this.targetMarker.update(
			this.dogs.length > 0 ? this.getTarget(this.dogs[0]) : null,
			dt,
		);
		this.updateTameOutline();
	}

	/**
	 * Rims the dog the tame hint is offering, after the animation step so the outline traces the
	 * frame actually drawn this tick. Same predicate as the hint, so the two can't disagree.
	 */
	private updateTameOutline() {
		const dog = this.getTameableDogInRange();
		const outline = dog ? this.outlineFor(dog.sprite.texture) : null;
		this.tameOutline.visible = outline !== null;
		if (!dog || !outline) return;
		this.tameOutline.texture = outline;
		this.tameOutline.position.copyFrom(dog.sprite.position);
		this.tameOutline.scale.x = dog.sprite.scale.x;
		this.tameOutline.anchor.x = dog.sprite.anchor.x;
		this.tameOutline.zIndex = dog.sprite.zIndex + TAME_OUTLINE_DEPTH_BIAS;
	}

	/** A frame's outline, traced on first sight; the dog's cells are small, so this is cheap. */
	private outlineFor(texture: Texture): Texture | null {
		if (!this.tameOutlineCache.has(texture)) {
			const { width, height } = texture.frame;
			this.tameOutlineCache.set(
				texture,
				createOutlineTexture(
					texture,
					TAME_OUTLINE_COLOR,
					1 / Math.max(width, height, 1),
				),
			);
		}
		return this.tameOutlineCache.get(texture)!;
	}

	/**
	 * Wanders to a random nearby tile with a standing pause between legs, watching for a
	 * zombie to hunt or run from the whole time.
	 *
	 * A tamed dog that has strayed past `DOG_AI_CONFIG.leashOuterTiles` abandons both free
	 * wandering *and* enemy detection to close the gap — returning to the player takes
	 * precedence over hunting. Detection re-enables once it's back inside `leashInnerTiles`.
	 */
	private updateWander(dog: Dog, dt: number, colliders: readonly AABB[]) {
		if (this.shouldFollowPlayer(dog) && this.returnToPlayer(dog, dt, colliders))
			return;

		if (this.tryEngageNearbyEnemy(dog)) return;

		if (dog.wanderPauseTimer > 0) {
			dog.wanderPauseTimer -= dt;
			playDirectionalAnimation(
				this.animationSystem,
				dog,
				this.animPrefix(dog),
				DogAnim.IDLE,
				dt,
			);
			return;
		}

		// An amble: the one gait that walks. Arrival and a bump both end the leg in a pause.
		const speed =
			dog.typeDef.stats.speed * TILE_SIZE * dog.wanderLegSpeedFactor;
		const event = tickWanderLeg(
			dog,
			dt,
			speed,
			DOG_AI_CONFIG.wander,
			(nx, ny, stepSpeed) =>
				this.step(dog, nx, ny, stepSpeed, dt, DogAnim.WALK),
		);
		if (event === WanderLegEvent.MOVING) return;
		this.pickWanderTarget(dog);
		this.rollWanderPause(dog);
		if (event === WanderLegEvent.BLOCKED) {
			playDirectionalAnimation(
				this.animationSystem,
				dog,
				this.animPrefix(dog),
				DogAnim.IDLE,
				dt,
			);
		}
	}

	/**
	 * A tamed dog follows its owner; an untamed wild dog just wanders. The `tamed` flag is
	 * set by taming with a bone, and restored from the save on load.
	 */
	private shouldFollowPlayer(dog: Dog): boolean {
		return dog.tamed;
	}

	/**
	 * Once the dog is farther than `leashOuterTiles` from the player, A*-paths back toward them
	 * at chase speed until inside `leashInnerTiles`. Returns true while it's actively closing
	 * the gap (so the caller skips wandering and detection this frame); false once it's back
	 * inside and free to resume normal behaviour.
	 *
	 * The two radii and the `leashing` latch are the hysteresis: with one threshold the dog
	 * stopped exactly on it, and its next wander step — toward a target picked with no regard
	 * to the player — took it straight back out, flipping gait and facing every frame.
	 */
	private returnToPlayer(
		dog: Dog,
		dt: number,
		colliders: readonly AABB[],
	): boolean {
		const playerCX = player.centerX;
		const playerCY = player.centerY;
		const dist = dog.distanceTo(playerCX, playerCY);

		if (dog.leashing) {
			if (dist <= DOG_AI_CONFIG.leashInnerTiles * TILE_SIZE) {
				dog.leashing = false;
				resetPathState(dog);
				// A fresh, leash-constrained target: the one it was heading for before the run back is
				// wherever it strayed to, and resuming it would just start the next run back.
				this.pickWanderTarget(dog);
				this.rollWanderPause(dog);
				return false;
			}
		} else {
			if (dist <= DOG_AI_CONFIG.leashOuterTiles * TILE_SIZE) return false;
			dog.leashing = true;
			resetPathState(dog, DOG_AI_CONFIG.pathing.pathRecalcInterval);
		}

		repathIfDue(dog, dt, DOG_AI_CONFIG.pathing, () =>
			this.searchRoute(dog, playerCX, playerCY, colliders),
		);

		const target = followPath(
			dog,
			DOG_AI_CONFIG.pathing.waypointArrivalTolerance,
			{ x: playerCX, y: playerCY },
		);
		// No route: head straight for the owner only if the line is open, else wait for the next
		// search. The owner's own body isn't excluded here — they are the destination.
		if (
			dog.pathStatus === PathStatus.UNREACHABLE &&
			!canSteerDirect(dog, playerCX, playerCY, this.collisionWorld)
		) {
			playDirectionalAnimation(
				this.animationSystem,
				dog,
				this.animPrefix(dog),
				DogAnim.IDLE,
				dt,
			);
			return true;
		}
		const dx = target.x - dog.centerX;
		const dy = target.y - dog.centerY;
		const len = Math.sqrt(dx * dx + dy * dy) || 1;
		this.stepAlongRoute(
			dog,
			dx / len,
			dy / len,
			dog.typeDef.stats.speed * TILE_SIZE,
			dt,
		);
		return true;
	}

	/**
	 * Closes on the committed target via A*, then hands off to ATTACK once inside the
	 * bite reach. Drops the target and returns to wandering if it dies, escapes detection,
	 * or proves unreachable for too long.
	 */
	private updateChase(dog: Dog, dt: number, colliders: readonly AABB[]) {
		const target = this.getTarget(dog);
		if (!target) {
			this.releaseTarget(dog);
			return;
		}

		const stats = dog.typeDef.stats;
		const dist = dog.distanceTo(target.centerX, target.centerY);

		// Released only beyond `enemyDetectionRadius × loseRadiusFactor` — the gap above the
		// detection radius is what stops a zombie hovering on it being engaged and released
		// every frame.
		if (
			!withinHysteresis(
				dist,
				stats.enemyDetectionRadius * TILE_SIZE,
				DOG_AI_CONFIG.loseRadiusFactor,
				true,
			)
		) {
			this.releaseTarget(dog);
			return;
		}

		if (
			dist <= stats.attackReachRadius * TILE_SIZE &&
			dog.attackCooldownTimer <= 0
		) {
			dog.chaseWithoutBiteTimer = 0;
			this.transition(dog, DogState.ATTACK);
			return;
		}

		dog.chaseWithoutBiteTimer += dt;
		// "Bored": chasing a long time without a bite *and* the last search found no route at
		// all means the target is walled off — give up rather than grind. Same rule EnemySystem
		// applies to a player it can't reach.
		if (
			dog.chaseWithoutBiteTimer >= DOG_AI_CONFIG.boredTimeout &&
			dog.pathStatus === PathStatus.UNREACHABLE
		) {
			this.releaseTarget(dog);
			return;
		}

		// Gated, not per frame — an unreachable target is re-searched on a back-off.
		repathIfDue(dog, dt, DOG_AI_CONFIG.pathing, () =>
			this.searchRoute(dog, target.centerX, target.centerY, colliders),
		);

		// Lost sight: keep following the path for a beat (the target may just have rounded a
		// corner), but drop it at once if there's no route at all — with no path the dog would
		// run straight at it, into whatever is blocking the view.
		if (this.canSee(dog, target)) {
			dog.outOfSightTimer = 0;
		} else {
			dog.outOfSightTimer += dt;
			if (
				dog.pathStatus === PathStatus.UNREACHABLE ||
				dog.outOfSightTimer >= DOG_AI_CONFIG.lostSightTimeout
			) {
				this.releaseTarget(dog);
				return;
			}
		}

		// Parked once its hitbox edge is within `biteGapPx` of the target's (or already overlapping,
		// which the soft separation is easing apart) — edge to edge, so the dog stands *against* the
		// zombie rather than inside it. Measured to the target rather than the next waypoint, so a
		// zombie that walks into the dog mid-route stops it there.
		if (contactGap(dog, target) <= stats.biteGapPx) {
			playDirectionalAnimation(
				this.animationSystem,
				dog,
				this.animPrefix(dog),
				DogAnim.IDLE,
				dt,
			);
			return;
		}

		const step = followPath(
			dog,
			DOG_AI_CONFIG.pathing.waypointArrivalTolerance,
			{ x: target.centerX, y: target.centerY },
		);
		const dx = step.x - dog.centerX;
		const dy = step.y - dog.centerY;
		const len = Math.sqrt(dx * dx + dy * dy) || 1;

		// No route (the player's tiles are on every one, say): the fallback above is the target
		// itself, and running straight at it through the player was the stall→straight→stall loop
		// that had the dog shoving its owner. Wait for the next search unless the line is open.
		if (
			dog.pathStatus === PathStatus.UNREACHABLE &&
			!canSteerDirect(
				dog,
				target.centerX,
				target.centerY,
				this.collisionWorld,
				this.bodiesFor(dog),
			)
		) {
			playDirectionalAnimation(
				this.animationSystem,
				dog,
				this.animPrefix(dog),
				DogAnim.IDLE,
				dt,
			);
			return;
		}

		// Only the committed chase sprints — and `sprintSpeed` drains the pool as a side effect, so
		// it is called exactly once per frame in which the dog actually closes ground, here after
		// the stand-off early return. Wandering, fleeing and catching up to the owner use their own
		// factors and cost nothing: a dog panting its way back to its owner would read as broken.
		const speed = sprintSpeed(
			dog.stamina,
			dog.typeDef.stats.sprint,
			stats.speed * TILE_SIZE,
			dt,
		);
		this.stepAlongRoute(dog, dx / len, dy / len, speed, dt);
	}

	/**
	 * A*s from the dog to a world point and returns the route, for `repathIfDue` to store. The
	 * player's tiles count as solid — the dog only pushes *softly* against its owner now, but a
	 * route that threads through them is still one that shoves them aside — except when the
	 * player's tile is the destination, which A* would otherwise reject outright. Budgeted and
	 * region-checked by `findRoute`.
	 */
	private searchRoute(
		dog: Dog,
		goalX: number,
		goalY: number,
		colliders: readonly AABB[],
	): PathStep[] | null {
		const chunk = this.currentChunkRef;
		if (!chunk) return null;
		resetStallDetector(dog);

		const goalCol = Math.floor(goalX / TILE_SIZE);
		const goalRow = Math.floor(goalY / TILE_SIZE);
		const isStatic = buildIsSolid(this.mapSystem, chunk, colliders);
		const body = player.bounds;
		const minCol = Math.floor(body.x / TILE_SIZE);
		const maxCol = Math.floor((body.x + body.width) / TILE_SIZE);
		const minRow = Math.floor(body.y / TILE_SIZE);
		const maxRow = Math.floor((body.y + body.height) / TILE_SIZE);
		const isSolid = (col: number, row: number) =>
			isStatic(col, row) ||
			(col >= minCol &&
				col <= maxCol &&
				row >= minRow &&
				row <= maxRow &&
				!(col === goalCol && row === goalRow));

		return findRoute(
			dog,
			goalX,
			goalY,
			chunk,
			this.mapSystem.getComponentGrid(chunk),
			isSolid,
			DOG_AI_CONFIG.pathing.maxExpansions,
		);
	}

	/**
	 * `step` for a dog following an A* route, with the shared stall check: a dog that stops
	 * making headway is wedged on something the route didn't foresee (the player, a corner), and
	 * `stallRepath` marks the route stale so the next frame re-routes from where it stands.
	 */
	private stepAlongRoute(
		dog: Dog,
		nx: number,
		ny: number,
		speed: number,
		dt: number,
	) {
		this.step(dog, nx, ny, speed, dt);
		stallRepath(dog, dt, DOG_AI_CONFIG.pathing);
	}

	/**
	 * Bites: plays the attack clip once through and, `biteWindup` into it, deals damage with
	 * the same feedback a player hit produces — white flash via takeDamage, damage number, and
	 * loot on the kill. The dog holds ATTACK for the whole clip so every frame of the bite
	 * shows; `attackFrameDuration` keeps that inside the cooldown, so it costs no damage rate.
	 */
	private updateAttack(dog: Dog, dt: number) {
		const prevTimer = dog.stateTimer;
		dog.stateTimer += dt;

		// A target killed by something else mid-clip: hand back to CHASE, which releases it.
		const enemies = this.enemySystem.getEnemies();
		const index = enemies.findIndex((e) => e.id === dog.targetEnemyId);
		if (index < 0) {
			this.transition(dog, DogState.CHASE);
			return;
		}

		const prefix = this.animPrefix(dog);
		const animation = `${DogAnim.ATTACK}_${animationRow(dog.direction)}`;
		const frames =
			this.animationSystem.getSet(`${prefix}${DogAnim.ATTACK}`)?.frameCounts[
				animation
			] ?? 1;
		const clipDuration = frames * DOG_AI_CONFIG.attackFrameDuration;
		// Checked before drawing, so the frame the looping clip would wrap back to never shows.
		if (dog.stateTimer >= clipDuration) {
			this.transition(dog, DogState.CHASE);
			return;
		}
		playDirectionalAnimation(
			this.animationSystem,
			dog,
			prefix,
			DogAnim.ATTACK,
			dt,
			DOG_AI_CONFIG.attackFrameDuration,
		);

		// Lands once, on the frame the clip crosses the windup.
		if (
			prevTimer >= DOG_AI_CONFIG.biteWindup ||
			dog.stateTimer < DOG_AI_CONFIG.biteWindup
		)
			return;
		if (dog.attackCooldownTimer > 0) return;
		dog.attackCooldownTimer = dog.typeDef.stats.attackCooldown;
		// A kill releases the target (back to WANDER), which ends the bite there.
		this.bite(dog, enemies[index], index);
	}

	/** Applies one bite's damage, feedback, and (on a kill) loot drop. */
	private bite(dog: Dog, enemy: Enemy, index: number) {
		const stats = dog.typeDef.stats;
		// Per-instance attackStat, not the type's — a restored tamed dog carries its own.
		let damage = dog.attackStat;
		let isCrit = false;
		if (simRandom() < stats.critChance) {
			isCrit = true;
			damage = Math.round(dog.attackStat * stats.critMultiplier);
		}

		this.soundSystem.playAt(
			dog.typeDef.sounds.biteSound,
			dog.centerX,
			dog.centerY,
		);
		debugRuntime.log(
			`[DEBUG] dog bite: ${damage}${isCrit ? ' CRIT' : ''} → ${enemy.typeName} (id:${enemy.id})`,
		);

		// A bite lands at contact range, so it doesn't need to alert. Damage feedback, the
		// kill, and the loot drop all belong to EnemySystem.damageEnemy.
		const { killed } = this.enemySystem.damageEnemy(index, damage, {
			crit: isCrit,
			source: DOG_BITE_SOURCE,
		});
		if (killed) this.releaseTarget(dog);
	}

	/**
	 * Runs away along a shared escape route (`AiShared.tickFleeRoute`) for `flee.totalDuration`,
	 * then releases the threat and goes back to wandering. What is the dog's here is the
	 * duration and what to flee from: the committed threat if it is still alive, otherwise
	 * wherever the dog stands (the route search then degenerates to an arbitrary heading).
	 */
	private updateFlee(dog: Dog, dt: number, colliders: readonly AABB[]) {
		dog.stateTimer += dt;

		if (dog.stateTimer >= DOG_AI_CONFIG.flee.totalDuration) {
			this.releaseTarget(dog);
			return;
		}

		const chunk = this.currentChunkRef;
		if (!chunk) {
			playDirectionalAnimation(
				this.animationSystem,
				dog,
				this.animPrefix(dog),
				DogAnim.IDLE,
				dt,
			);
			return;
		}

		const { flee, pathing } = DOG_AI_CONFIG;
		const speed = dog.typeDef.stats.speed * TILE_SIZE * flee.speedFactor;
		const event = tickFleeRoute(
			dog,
			dt,
			speed,
			flee,
			pathing,
			() => {
				const threat = this.getTarget(dog);
				return pickFleeRoute(
					dog,
					chunk,
					buildIsSolid(this.mapSystem, chunk, colliders),
					this.mapSystem.getComponentGrid(chunk),
					threat ? threat.centerX : dog.centerX,
					threat ? threat.centerY : dog.centerY,
					flee.search,
					pathing.maxExpansions,
					dog.tamed ? undefined : this.mapSystem.getPlayableMask(chunk),
				);
			},
			(nx, ny, stepSpeed) => this.step(dog, nx, ny, stepSpeed, dt),
		);
		// Boxed in with no reachable escape tile: stand rather than grind a wall.
		if (event === FleeEvent.BOXED_IN || event === FleeEvent.ARRIVED) {
			playDirectionalAnimation(
				this.animationSystem,
				dog,
				this.animPrefix(dog),
				DogAnim.IDLE,
				dt,
			);
		}
	}

	/**
	 * Scans for a zombie inside the detection radius and commits to the first one found,
	 * either hunting it or fleeing it depending on whether the dog can realistically chew
	 * through its remaining health. Returns true if the dog left WANDER.
	 */
	private tryEngageNearbyEnemy(dog: Dog): boolean {
		const stats = dog.typeDef.stats;
		const detection = stats.enemyDetectionRadius * TILE_SIZE;
		const fleeThreshold = dog.attackStat * stats.fleeHealthThresholdMultiplier;

		for (const enemy of this.enemySystem.getEnemies()) {
			// Neither a threat nor prey until it is actually up and moving. DORMANT matters: a sleeping
			// boss is far over the flee threshold, and a dog that reacted to it whimpered and ran every
			// few seconds from something that wasn't even awake.
			if (enemy.isUntargetable || enemy.state === EnemyState.DORMANT) continue;
			if (
				!withinHysteresis(
					dog.distanceTo(enemy.centerX, enemy.centerY),
					detection,
					DOG_AI_CONFIG.loseRadiusFactor,
					false,
				)
			)
				continue;
			// A zombie behind a wall is neither hunted nor fled from — the dog only reacts to what
			// it can see, or it sprints headlong into the wall between them.
			if (!this.canSee(dog, enemy)) continue;

			dog.targetEnemyId = enemy.id;
			dog.outOfSightTimer = 0;
			// Pop the "!" the moment the dog notices a zombie — whether it hunts or flees.
			triggerAlertIcon(dog);
			// Keyed so a dog that re-engages while its last reaction is still sounding doesn't
			// stack a second one on top; the ambient bark and the hurt whimper keep their own.
			if (enemy.health > fleeThreshold) {
				this.soundSystem.playAtOnce(
					dog.typeDef.sounds.whimperSound,
					dog.centerX,
					dog.centerY,
					`${dog.id}-engage`,
				);
				// The escape route is searched on the first FLEE frame, by `tickFleeRoute`.
				this.transition(dog, DogState.FLEE);
			} else {
				this.soundSystem.playAtOnce(
					dog.typeDef.sounds.barkSound,
					dog.centerX,
					dog.centerY,
					`${dog.id}-engage`,
				);
				this.transition(dog, DogState.CHASE);
			}
			return true;
		}
		return false;
	}

	/**
	 * Whether nothing solid stands between the dog and `enemy`. Exact collider boxes rather than
	 * `hasLineOfSight`'s tile grid, for the reason `isSegmentClear` documents; crates and water
	 * block too, which is right for a dog that would have to run there.
	 */
	private canSee(dog: Dog, enemy: Enemy): boolean {
		return this.collisionWorld.isSegmentClear(
			dog.centerX,
			dog.centerY,
			enemy.centerX,
			enemy.centerY,
		);
	}

	/**
	 * The one way to hurt a dog. Only area hazards call it — a blast, a burn tick — never the
	 * player's guns or melee, and enemies don't target dogs. Owns the whole sequence: hit flash,
	 * the floating bar (no damage number), the regen delay, and on a kill the despawn and, for a
	 * tamed dog, its deletion from the save.
	 */
	damageDog(dog: Dog, amount: number) {
		if (dog.isDead || amount <= 0) return;
		dog.regenDelayTimer = dog.typeDef.stats.healthRegenDelay;
		if (dog.takeDamage(amount)) {
			this.killDog(dog);
			return;
		}
		this.soundSystem.playAt(
			dog.typeDef.sounds.whimperSound,
			dog.centerX,
			dog.centerY,
		);
	}

	/** Every dog within `radius` px of a point takes `damage` — the blast / burn-zone sweep. */
	damageDogsInRadius(x: number, y: number, radius: number, damage: number) {
		// Backwards, since a kill removes the dog from the array.
		for (let i = this.dogs.length - 1; i >= 0; i--) {
			const dog = this.dogs[i];
			if (Math.hypot(dog.centerX - x, dog.centerY - y) <= radius)
				this.damageDog(dog, damage);
		}
	}

	/**
	 * Removes a dead dog for good. A tamed one is deleted from `gameStore.dogs`, so it doesn't
	 * come back on the next transition or reload — taming another needs another dog and bone.
	 * No death animation: the dog has no death art yet, so it vanishes like a rodent does.
	 */
	private killDog(dog: Dog) {
		this.soundSystem.playAt(
			dog.typeDef.sounds.whimperSound,
			dog.centerX,
			dog.centerY,
		);
		const index = this.dogs.indexOf(dog);
		if (index >= 0) this.dogs.splice(index, 1);
		destroyAgentDisplay(dog, this.worldContainer, this.animationSystem, [
			dog.healthBar,
		]);
		if (dog.tamed && dog.saveId) gameStore.getState().removeDog(dog.saveId);
		if (dog.tamed)
			emit(ContractEventType.DOG_DIED, { dog_id: dog.saveId ?? dog.id });
		else emit(ContractEventType.ANIMAL_KILLED, { animal_type: dog.typeName });
		debugRuntime.log(
			`[DEBUG] dog died: ${dog.id}${dog.saveId ? ` (save:${dog.saveId} removed)` : ''}`,
		);
	}

	/**
	 * Wild dogs that walked into a forest opening's trigger have gone off into the woods: removed with
	 * no whimper, like `clearAll` — wild dogs are never saved, so there is nothing else to undo, and
	 * the next chunk load rolls the map's dogs afresh. A tamed dog is never removed here: it follows
	 * its owner through the transition (`spawnTamedDogs`).
	 */
	private removeWildDogsLeavingMap() {
		const chunk = this.currentChunkRef;
		if (!chunk) return;
		const exits = this.mapSystem.getExitBoxes(chunk);
		if (exits.length === 0) return;
		for (let i = this.dogs.length - 1; i >= 0; i--) {
			const dog = this.dogs[i];
			if (dog.tamed || !isLeavingMap(dog, exits)) continue;
			this.dogs.splice(i, 1);
			destroyAgentDisplay(dog, this.worldContainer, this.animationSystem, [
				dog.healthBar,
			]);
			debugRuntime.log(`[DEBUG] wild dog left the map: ${dog.id}`);
		}
	}

	/** Heals the dog quickly once `healthRegenDelay` has passed since its last hit. */
	private regenerate(dog: Dog, dt: number) {
		if (dog.regenDelayTimer > 0) {
			dog.regenDelayTimer -= dt;
			return;
		}
		if (dog.health >= dog.maxHealth) return;
		dog.health = Math.min(
			dog.maxHealth,
			dog.health + dog.typeDef.stats.healthRegenPerSecond * dt,
		);
	}

	/**
	 * Positions and shows the bar for a moment after a hit — the same pop-up an enemy's gets —
	 * and returns whether it's up. Sorted just in front of the dog's own sprite.
	 */
	private drawHealthBar(
		dog: Dog,
		dt: number,
		headAboveHitbox: number,
	): boolean {
		if (dog.healthBarTimer > 0) dog.healthBarTimer -= dt;
		const shown = dog.healthBarTimer > 0;
		dog.healthBar.visible = shown;
		if (!shown) return false;
		const barW = dog.hitboxW;
		const { width, height } = drawBar(
			dog.healthBar,
			barW,
			dog.healthFraction,
			BAR_STYLES.health,
		);
		placeBar(
			dog.healthBar,
			dog.centerX - width / 2,
			dog.y - headAboveHitbox - HEALTH_BAR_GAP - height,
		);
		dog.healthBar.zIndex = dog.sprite.zIndex + ALERT_ICON_DEPTH_BIAS;
		return true;
	}

	/** The live Enemy the dog is committed to, or null if it's gone. */
	private getTarget(dog: Dog): Enemy | null {
		if (!dog.targetEnemyId) return null;
		return (
			this.enemySystem.getEnemies().find((e) => e.id === dog.targetEnemyId) ??
			null
		);
	}

	/** Drops the current target and goes back to wandering. */
	private releaseTarget(dog: Dog) {
		dog.targetEnemyId = null;
		dog.chaseWithoutBiteTimer = 0;
		dog.outOfSightTimer = 0;
		this.pickWanderTarget(dog);
		this.rollWanderPause(dog);
		this.transition(dog, DogState.WANDER);
	}

	/**
	 * One frame of movement along a unit heading, with facing, speed-scaled gait animation and
	 * footstep (`AiShared.stepAgent`); returns the pixels actually covered after collision. Only
	 * an amble walks; every committed movement (chase, flee, catching up to the owner) runs.
	 */
	private step(
		dog: Dog,
		nx: number,
		ny: number,
		speed: number,
		dt: number,
		gait = DogAnim.RUN,
	): number {
		const opts = this.stepOpts;
		opts.bodies = this.bodiesFor(dog);
		opts.setPrefix = this.animPrefix(dog);
		opts.animation = gait;
		opts.gait =
			gait === DogAnim.WALK ? dog.typeDef.stats.walk : dog.typeDef.stats.run;
		opts.walkSound = dog.typeDef.sounds.walkSound;
		return stepAgent(dog, nx, ny, speed, dt, opts);
	}

	/**
	 * The actor bodies solid to a dog, by the table in `ActorCollision.ts` — none today: the dog
	 * is pushed softly apart from everything it meets (its owner, zombies, other dogs) and walled
	 * by nothing. Read through the table rather than hard-coded, so a row change there is the whole
	 * edit.
	 */
	private bodiesFor(dog: Dog): readonly AABB[] {
		return hardBodiesFor(
			dog,
			ActorKind.DOG,
			this.collisionWorld,
			this.bodyScratch,
		);
	}

	private transition(dog: Dog, newState: DogState) {
		dog.state = newState;
		dog.stateTimer = 0;
		// Every bite starts at frame 0 rather than resuming a looped clip part-way through.
		if (newState === DogState.ATTACK) this.animationSystem.reset(dog.id);
		if (newState === DogState.CHASE) {
			// Fresh search on the first frame, then re-searches from a random phase of the clock.
			resetPathState(dog, DOG_AI_CONFIG.pathing.pathRecalcInterval);
			resetStallDetector(dog);
		} else {
			// FLEE included: an unsearched route is what makes its first frame search at once.
			resetPathState(dog);
			dog.pathTimer = 0;
		}
	}

	/**
	 * Starts a wander leg toward a spot the dog can walk straight to (see
	 * `AiShared.pickClearWanderTarget`). No target in or behind the player's body — a leg that
	 * ends inside its owner only ends in a shove; and a tamed dog's target must lie inside the inner leash, or a leg could end
	 * past the outer one and the dog would run straight back — the leash yo-yo this closes off.
	 */
	private pickWanderTarget(dog: Dog) {
		pickClearWanderTarget(dog, DOG_AI_CONFIG.wander, this.collisionWorld, {
			excludeBody: player.bounds,
			leash: dog.tamed
				? {
						x: player.centerX,
						y: player.centerY,
						radiusPx: DOG_AI_CONFIG.leashInnerTiles * TILE_SIZE,
					}
				: undefined,
			// A wild dog stays in the playable area; a tamed one goes where its leash takes it.
			playable:
				!dog.tamed && this.currentChunkRef
					? this.mapSystem.getPlayableMask(this.currentChunkRef)
					: undefined,
		});
	}

	private rollWanderPause(dog: Dog) {
		dog.wanderPauseTimer = rollWanderPause(dog, DOG_AI_CONFIG.wander);
	}

	private pickRandomType(): string {
		return rollWeighted(SPAWN_WEIGHTS);
	}
}
