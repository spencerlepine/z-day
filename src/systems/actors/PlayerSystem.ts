/**
 * PlayerSystem — movement, animation, collision, and camera tracking for the player.
 *
 * Reads input vector each frame, applies speed, resolves collision through CollisionWorld
 * (static tiles plus every dynamic obstacle), then writes the result through the `player`
 * entity. Drives animation state (idle/walk/run/attack/roll/interact/mounted × direction)
 * and syncs the camera to keep the player centered.
 *
 * **This system owns the player's *presentation*, not its state.** Position, facing,
 * health, and the hitbox live on the `player` entity (see entities/Player.ts), which is
 * itself a façade over `gameStore`. What lives here is the sprite, the animation set, the
 * debug overlays, and the roll/interact timers — none of which are
 * persisted. The split matters because other systems read the player's position constantly
 * and must not have to know which system happens to own it.
 *
 * **The sprite draws in world space; everything attached to it draws in screen space.**
 * The sprite is parented to the depth-sorted entity layer in world units, because it has
 * to y-sort against wall and fence tiles — see `TilesetSystem.getDepthBaseline`. Its
 * `zIndex` is the player's FEET (hitbox bottom), so a wall whose base is below the feet
 * draws in front and one whose base is above draws behind.
 *
 * The debug overlays stay parented to the stage and positioned
 * through `camera.worldToScreen` at the world zoom scale. They are readouts, not part of
 * the scene, so they must never be occluded by a wall — which is also why they keep the
 * scaled geometry below, and why `Player.syncSpriteToPosition` is still a no-op.
 */
import { ColorMatrixFilter, Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { Action, Input } from '../../components/Input';
import { HitFlash, HitFlashColor } from '../../components/HitFlash';
import { AABB, Translation } from '../../components/Physics';
import { ActorKind, MoverFlags } from '../../entities/actors/ActorCollision';
import {
	debugRuntime,
	ENTITY_LAYER_Z,
	SMOOTH_CAMERA,
	TILE_SIZE,
} from '../../constants';
import {
	animationRow,
	applyDirectionalMirror,
	Direction,
	facing8FromAngle,
	facing8FromVector,
} from '../../entities/Direction';
import { DebuffType, playerDebuffs } from '../../entities/traits/Debuffs';
import {
	PLAYER_DASH_STAMINA_COST,
	PLAYER_FRAME_ANCHOR,
	PLAYER_HUNGER_DASH_COST,
	PLAYER_ROLL_COOLDOWN,
	PLAYER_ROLL_DISTANCE_TILES,
	PLAYER_ROLL_DURATION,
	PLAYER_ROLL_DOUBLE_TAP_WINDOW,
	PLAYER_ROLL_SOUND,
	PLAYER_ROLL_START_FRAME,
	PLAYER_ROLL_SPEED,
	PLAYER_ROLL_SPEED_CURVE,
	PLAYER_SPRINT_HOLD_THRESHOLD,
	PLAYER_SPRINT,
	PLAYER_RUN_GAIT,
	PLAYER_STATS,
	PLAYER_MOVEMENT,
	PLAYER_WALK_GAIT,
	PLAYER_WALK_SOUND,
	PLAYER_WALK_PITCH_VARIATION,
	PLAYER_WALK_SOUND_INTERVAL,
} from '../../entities/actors/PlayerConfig';
import { player } from '../../entities/actors/Player';
import { gaitFrameDuration } from './AiShared';
import { gameStore } from '../../state/gameStore';
import { AnimationSystem, FRAME_DURATION } from '../render/AnimationSystem';
import { DustSystem } from '../feedback/DustSystem';
import { DistanceEmitter } from '../feedback/Emitters';
import { ParticleSystem } from '../feedback/ParticleSystem';
import { VfxEffect } from '../../entities/VfxEffect';
import { EnemySystem } from './EnemySystem';
import { hitStop } from '../feedback/HitStop';
import { tickPlayerVitals } from './PlayerVitals';
import { SoundSystem } from '../audio/SoundSystem';

/**
 * The player's animation sheets. There is exactly **one** set, whatever armor is equipped.
 *
 * Equipping armor used to swap this path for a per-suit folder of sheets, which meant every
 * new suit needed a full redraw of every animation — unmaintainable. Armor still changes the
 * player's stats; it just doesn't change their pixels. If it should again, the intended shape
 * is an overlay sprite layered on top of this body rather than a replacement sheet set.
 */
const PLAYER_SPRITE_SHEET = '/art/world/characters/player/';

/**
 * Stage zIndex for the player's screen-space readouts (the debug overlays).
 *
 * Above ENTITY_LAYER_Z so a wall the player is standing behind cannot hide them,
 * and below the loot-label and speech-bubble layers, which is the order these had when
 * they were all plain stage children at zIndex 0 and sorted by insertion.
 */
const PLAYER_READOUT_Z = ENTITY_LAYER_Z + 10;

export class PlayerSystem {
	private sprite!: Sprite;
	private debugBox: Graphics | null = null;
	private debugAttackRadius: Graphics | null = null;
	private lastHealth = 0;
	/**
	 * Red, where the enemy's is white — the color is the tell for who got hit, so a flash at
	 * the center of the screen isn't mistaken for a hit landing on something else.
	 *
	 * Driven from here rather than from `Player.takeDamage` for the same reason the health bar
	 * is: `PlayerSystem` owns the player's sprite, because the player is the one entity drawn
	 * in screen space. It's triggered off a drop in the store's health rather than off the
	 * damage call, so chip damage from any source — enemies, explosions, burning ground —
	 * flashes without each having to remember to ask.
	 */
	private hitFlash = new HitFlash(HitFlashColor.RED);
	/** Last frame's breather verdict, published through `staminaExhausted` for the HUD. */
	private exhausted = false;
	private animationSystem: AnimationSystem;
	private collisionWorld: CollisionWorld;
	private camera: Camera;
	private input: Input;
	private scale: number;
	/** Reused scratch buffer for the per-frame tile-collider broadphase query. */
	private tileColliderBuf: AABB[] = [];
	/** Reused per frame: the HARD actor bodies for this move, and the soft push onto the player. */
	private bodyBuf: AABB[] = [];
	private separationBuf: Translation = { x: 0, y: 0 };
	/** Reused per frame — the one runtime exception `ActorCollision` consults (the roll). */
	private moverFlags: MoverFlags = { rolling: false };
	private isAttacking = false;
	/** Set each frame by `CombatSystem.getLockOnPoint` — while non-null the player faces it. */
	private lockOnPoint: { x: number; y: number } | null = null;
	private soundSystem: SoundSystem;
	private enemySystem: EnemySystem | null = null;
	private dustSystem: DustSystem | null = null;
	private particleSystem: ParticleSystem | null = null;
	/** Px of travel between movement-dust particles: a footstep puff while sprinting, a wake while rolling. */
	private sprintDust = new DistanceEmitter(32);
	private rollTrail = new DistanceEmitter(16);
	private sprintDustActive = false;
	private walkSoundTimer = 0;
	/** Whether the current map is an interior — picks the footstep. Set on every map load. */
	private indoor = false;
	/**
	 * Roll state. `rolling` gates the whole feature; the direction vector and remaining
	 * distance are captured at roll start so movement input can't steer mid-roll.
	 */
	private rolling = false;
	private rollDirX = 0;
	private rollDirY = 0;
	private rollRemaining = 0;
	/** Seconds into the current roll, which positions it on the speed curve. */
	private rollElapsed = 0;
	/**
	 * Seconds per frame of the roll sheet, so the whole dive fits in the roll's own duration
	 * rather than the global cadence. Measured from the loaded sheet in `init`; the default is
	 * the global cadence, which is only ever used if the sheet failed to load.
	 */
	private rollFrameDuration: number = FRAME_DURATION;
	/**
	 * Roll cooldown. `rollCooldownTimer` counts down from PLAYER_ROLL_COOLDOWN after a
	 * roll ends; a roll is blocked while it's above zero. A short anti-spam gate only — the
	 * dash's real cost is the stamina pool, and the bar reads that, not this.
	 */
	private rollCooldownTimer = 0;
	/**
	 * Sprint state. `sprinting` is recomputed from live input every frame rather than
	 * latched, so it cannot survive a released key. `miscHeldTime` accumulates while the
	 * sprint/roll key is held and resets on release — it is what separates the quick taps of
	 * a dash from a sustained hold.
	 * Deliberately not persisted: sprinting is transient presentation-adjacent state.
	 */
	private sprinting = false;
	/** Ordinary ground velocity; roll motion is scripted separately and never inherits it. */
	private velocityX = 0;
	private velocityY = 0;
	private sprintStartBoostRemaining = 0;
	private moveSpeedScale: () => number = () => 1;
	private miscHeldTime = 0;
	/**
	 * Hunger owed by *discrete* efforts since the last frame — a dash, today.
	 *
	 * Queued rather than spent at the point of the effort so that `tickPlayerVitals` stays the single
	 * place the meter is written: one store action a frame however much happened in it, which matters
	 * because the store is backed by IndexedDB. Not persisted — it is at most a fraction of a point,
	 * and it is drained to zero on the very next frame.
	 */
	private pendingHungerCost = 0;
	/**
	 * Seconds since the roll key was last pressed, used to pair two taps into a dash. Starts
	 * large so the very first press of a session can't read as the second half of a
	 * double tap.
	 */
	private sinceLastMiscPress = Number.MAX_SAFE_INTEGER;
	/**
	 * The per-hold verdict on whether this hold of the key may sprint. The only condition is a
	 * non-empty pool, but it is latched per hold rather than tested per frame so that emptying
	 * the pool mid-sprint forces the player to release the key and press again — otherwise a
	 * held key would re-enter a sprint on the first frame of regen and stutter between
	 * sprinting and exhausted forever.
	 *
	 * The pool itself lives on the entity (`player.stamina`), not here: it is the shared
	 * `StaminaPool` every winded entity carries — see Stamina.ts.
	 */
	private sprintHoldGranted = false;
	/**
	 * Seconds left on the one-shot interact pose (opening a door, looting, handing a dog a
	 * bone). Purely cosmetic — it gates no gameplay, and anything that actually moves the
	 * player (walking, a roll) cuts it short so the pose never slides across the ground.
	 */
	private interactTimer = 0;
	/**
	 * Held in place by something the player is standing in — a mounted gun. Every frame's movement
	 * is dropped, including the soft push from bodies crowding in, so zombies can't shove a gunner
	 * off the axis. Facing is still the owner's to set (`player.direction`).
	 */
	private anchored = false;
	/** The mask `setCropBottom` puts on the sprite, or null while it's drawn whole. */
	private cropMask: Graphics | null = null;
	/** The filter `setSilhouette` puts on the sprite, or null while it's drawn normally. */
	private silhouetteFilter: ColorMatrixFilter | null = null;
	/** The depth `setDepthOverride` pins the sprite to, or null to sort at the feet. */
	private depthOverride: number | null = null;
	// Play-test debug logging — tracks the last logged pose so movement logs only
	// fire when the tile/direction actually changes, and "stopped" fires once.
	private debugLastTileX = NaN;
	private debugLastTileY = NaN;
	private debugLastDir: Direction | null = null;
	private debugWasMoving = false;

	constructor(
		animationSystem: AnimationSystem,
		collisionWorld: CollisionWorld,
		camera: Camera,
		input: Input,
		scale: number,
		soundSystem: SoundSystem,
	) {
		this.animationSystem = animationSystem;
		this.collisionWorld = collisionWorld;
		this.camera = camera;
		this.input = input;
		this.scale = scale;
		this.soundSystem = soundSystem;
	}

	/** Routes the player's affliction ticks through `damagePlayer`, the one damage choke point. */
	setEnemySystem(system: EnemySystem) {
		this.enemySystem = system;
	}

	/**
	 * Presentation only: dust puffs at the feet by distance travelled, so the line has no gaps at any
	 * speed. A sprint outdoors drops a footstep puff; a roll (any floor) drops a wake. Called before
	 * the wall-bump check clears `sprinting`, so a sprint frame that resolved to no movement emits nothing.
	 */
	private emitMovementDust(isMoving: boolean) {
		const ps = this.particleSystem;
		if (!ps) return;
		const fx = player.centerX;
		const fy = player.y + player.hitboxH;
		if (this.rolling && isMoving) {
			this.rollTrail.moveTo(fx, fy, (x, y) =>
				ps.emit(VfxEffect.MOVE_DASH_TRAIL, x, y),
			);
		}
		const sprintDusting =
			this.sprinting && isMoving && !this.rolling && !this.indoor;
		if (sprintDusting) {
			const emit = (x: number, y: number) => ps.emit(VfxEffect.MOVE_DUST, x, y);
			if (this.sprintDustActive) this.sprintDust.moveTo(fx, fy, emit);
			else this.sprintDust.start(fx, fy, emit);
		}
		this.sprintDustActive = sprintDusting;
	}

	/** Called from each chunk-load site in index.ts, so the footsteps match the map's floor. */
	setIndoor(indoor: boolean) {
		this.indoor = indoor;
	}

	/** Optional — used only to kick up a dust puff where a roll starts. */
	setMoveSpeedScale(provider: () => number) {
		this.moveSpeedScale = provider;
	}

	setDustSystem(system: DustSystem) {
		this.dustSystem = system;
	}

	/** Optional — draws the sprint dust and the dash trail; the player moves the same without it. */
	setParticleSystem(system: ParticleSystem) {
		this.particleSystem = system;
	}

	/** True while a roll is in progress; the game loop suppresses attacks during it. */
	get isRolling(): boolean {
		return this.rolling;
	}

	/** True while the player is sprinting; read-only, and firing widens its spread cone. */
	get isSprinting(): boolean {
		return this.sprinting;
	}

	/**
	 * The player's stamina, 0..1 — the `stamina` pool both the dash and the sprint spend from,
	 * so the bar reads as exactly what it costs to do either. A dash takes a visible
	 * PLAYER_DASH_STAMINA_COST bite out of it; a sprint drains it smoothly.
	 *
	 * The roll cooldown is deliberately *not* folded in any more. It survives as a short
	 * anti-spam gate on the dash, but the pool is now the honest readout of what's affordable,
	 * and mixing the two made the bar dip for a cooldown the player hadn't paid for.
	 * Exposed as a read-only fraction rather than the raw field so `StatHUD` never touches
	 * this system's private state.
	 */
	get staminaFraction(): number {
		return player.stamina?.fraction ?? 1;
	}

	/**
	 * Whether the breather is currently rooting the player — the same verdict that discards input,
	 * so the HUD's warning and the loss of control can't disagree. Read by `StatHUD` to blink the
	 * stamina bar; see the note in `update` about why this isn't drawn on the sprite.
	 */
	get staminaExhausted(): boolean {
		return this.exhausted;
	}

	/**
	 * Ends any in-progress roll without moving the player, leaving them wherever the roll
	 * got to. Called from the game loop's single mode-transition choke point so opening a
	 * menu, dying, or a map transition can't leave a roll half-run across the gap.
	 */
	cancelRoll() {
		this.rolling = false;
		this.rollRemaining = 0;
		this.rollElapsed = 0;
		this.velocityX = 0;
		this.velocityY = 0;
		// A sprint is dropped alongside the roll: the same non-gameplay transitions (menu,
		// death, map change) that must not leave a roll running must not leave a sprint
		// running either. `miscHeldTime` is left alone so a roll that ends naturally with the
		// key still down can continue into a sprint on the next frame.
		this.sprinting = false;
		// The stamina pool is deliberately NOT reset here: cancelRoll also runs at the end of
		// every normal roll, so refilling would let a dash that spent the last of the pool dodge
		// its own breather. Nothing ticks behind a menu anyway — nothing calls update().
	}

	getFacingDirection(): Direction {
		return player.direction;
	}

	/**
	 * Plays the interact pose once, held for the sheet's own frame count so the animation
	 * never outlives its sequence. Callers are the systems that own an interaction the
	 * player visibly reaches for — opening containers and doors, picking loot up, taming a
	 * dog. Deliberately *not* wired to eating, attacking, or throwing.
	 */
	playInteractAnimation() {
		if (this.rolling) return;
		const frames =
			this.animationSystem.getSet('interact')?.frameCounts['interact_down'] ??
			0;
		if (frames === 0) return;
		this.interactTimer = frames * FRAME_DURATION;
		// play() ignores a re-request of the animation already running, so two interactions in
		// a row would otherwise resume mid-sequence instead of restarting.
		this.animationSystem.reset('player');
	}

	/**
	 * `entityLayer` is the depth-sorted world-space layer the sprite is parented to;
	 * `stage` takes the screen-space readouts. The two are separate parameters rather than
	 * one because the split is the point — see the class docblock.
	 */
	async init(stage: Container, entityLayer: Container) {
		// Concurrent: each set registers under its own key, so serializing them only added
		// round trips to boot. The 'idle' set is read immediately below, so this must still
		// complete before the sprite is created.
		await Promise.all([
			this.animationSystem.load('idle', `${PLAYER_SPRITE_SHEET}idle.json`),
			this.animationSystem.load('run', `${PLAYER_SPRITE_SHEET}run.json`),
			this.animationSystem.load('walk', `${PLAYER_SPRITE_SHEET}walk.json`),
			this.animationSystem.load('attack', `${PLAYER_SPRITE_SHEET}attack.json`),
			this.animationSystem.load('roll', `${PLAYER_SPRITE_SHEET}roll.json`),
			this.animationSystem.load(
				'interact',
				`${PLAYER_SPRITE_SHEET}interact.json`,
			),
			this.animationSystem.load(
				'mounted',
				`${PLAYER_SPRITE_SHEET}mounted.json`,
			),
		]);

		// Read from the sheet, not hand-entered, so re-cutting the roll to more or fewer frames
		// needs no code change — the same way `playInteractAnimation` sizes its hold.
		const rollFrames =
			this.animationSystem.getSet('roll')?.frameCounts['roll_down'] ?? 0;
		if (rollFrames > 0)
			this.rollFrameDuration =
				PLAYER_ROLL_DURATION /
				Math.max(1, rollFrames - PLAYER_ROLL_START_FRAME);

		const initialTexture =
			this.animationSystem.getSet('idle')!.textures['idle_down_0'];
		this.sprite = new Sprite(initialTexture);
		// Scale 1: the entity layer already carries the world zoom, so the sprite lives in
		// unscaled world units like every enemy and dog sprite. The x-scale sign is the
		// LEFT mirror, which is why it is set rather than left at the default.
		this.sprite.scale.set(1);
		entityLayer.addChild(this.sprite);

		this.debugBox = new Graphics();
		this.debugBox
			.rect(0, 0, player.hitboxW * this.scale, player.hitboxH * this.scale)
			.stroke({ color: 0xff0000, width: 1 });
		this.debugBox.zIndex = PLAYER_READOUT_Z;
		stage.addChild(this.debugBox);
		debugRuntime.register(this.debugBox);

		const attackRadiusPx = PLAYER_STATS.attackRadius * TILE_SIZE * this.scale;
		this.debugAttackRadius = new Graphics();
		this.debugAttackRadius.circle(
			(player.hitboxW * this.scale) / 2,
			(player.hitboxH * this.scale) / 2,
			attackRadiusPx,
		);
		this.debugAttackRadius.stroke({ color: 0xff4444, width: 1, alpha: 0.5 });
		this.debugAttackRadius.zIndex = PLAYER_READOUT_Z;
		stage.addChild(this.debugAttackRadius);
		debugRuntime.register(this.debugAttackRadius);

		this.lastHealth = player.health;
		this.camera.follow(player.centerX, player.centerY);
		this.syncSpritePosition(player.x, player.y);
	}

	/**
	 * Re-applies the world zoom after a viewport change.
	 *
	 * Only the screen-space readouts need this. The sprite is parented to the entity layer,
	 * which carries the zoom on its own transform, so it is deliberately untouched here —
	 * rescaling it would apply the zoom twice.
	 */
	setScale(scale: number) {
		if (scale === this.scale) return;
		this.scale = scale;

		if (this.debugBox) {
			this.debugBox.clear();
			this.debugBox
				.rect(0, 0, player.hitboxW * scale, player.hitboxH * scale)
				.stroke({ color: 0xff0000, width: 1 });
		}

		if (this.debugAttackRadius) {
			const attackRadiusPx = PLAYER_STATS.attackRadius * TILE_SIZE * scale;
			this.debugAttackRadius.clear();
			this.debugAttackRadius.circle(
				(player.hitboxW * scale) / 2,
				(player.hitboxH * scale) / 2,
				attackRadiusPx,
			);
			this.debugAttackRadius.stroke({ color: 0xff4444, width: 1, alpha: 0.5 });
		}

		this.syncSpritePosition(player.x, player.y);
	}

	setAttacking(attacking: boolean) {
		this.isAttacking = attacking;
	}

	setLockOnPoint(point: { x: number; y: number } | null) {
		this.lockOnPoint = point;
	}

	setVisible(visible: boolean) {
		this.sprite.visible = visible;
	}

	/** See `anchored`. Set by `MountedWeaponSystem` on mount, cleared on dismount. */
	setAnchored(anchored: boolean) {
		this.anchored = anchored;
	}

	/**
	 * Hides the bottom `px` of the sprite, measured up from the feet (everything below them goes too);
	 * 0 shows it whole. Set by `MountedWeaponSystem` for a gun the gunner stands inside
	 * (`gunnerCropBottom`). A mask child of the sprite, so it follows every frame, facing and the
	 * hit flash; mirroring can't move it, being far wider than any frame.
	 */
	setCropBottom(px: number) {
		if (this.cropMask) {
			this.sprite.mask = null;
			this.cropMask.destroy();
			this.cropMask = null;
		}
		if (px <= 0) return;
		this.cropMask = new Graphics()
			.rect(-512, -512, 1024, 512 + Math.ceil(PLAYER_FRAME_ANCHOR.y - px))
			.fill(0xffffff);
		this.sprite.addChild(this.cropMask);
		this.sprite.mask = this.cropMask;
	}

	/**
	 * Draws the sprite as a flat grey, half-clear silhouette; false goes back to normal. Set by
	 * `MountedWeaponSystem` for a gunner shut inside a hull (`gunnerSilhouette`).
	 */
	setSilhouette(on: boolean) {
		if (!on) {
			this.sprite.filters = [];
			this.sprite.alpha = 1;
			this.silhouetteFilter = null;
			return;
		}
		if (this.silhouetteFilter) return;
		const grey = new ColorMatrixFilter();
		// RGB -> a constant mid-grey; alpha untouched, so the shape is the sprite's own outline.
		// prettier-ignore
		grey.matrix = [
      0, 0, 0, 0, 0.6,
      0, 0, 0, 0, 0.6,
      0, 0, 0, 0, 0.6,
      0, 0, 0, 1, 0,
    ];
		this.silhouetteFilter = grey;
		this.sprite.filters = [grey];
		this.sprite.alpha = 0.7;
	}

	/**
	 * Sorts the sprite at `z` instead of the feet; null goes back to the feet. Set by
	 * `MountedWeaponSystem` for a gunner standing up out of a hull (`gunnerLift`).
	 */
	setDepthOverride(z: number | null) {
		this.depthOverride = z;
		this.syncSprite();
	}

	/** Redraws the sprite at the player's position now, for a move made while the loop is held. */
	syncSprite() {
		this.syncSpritePosition(player.x, player.y);
	}

	update(dt: number) {
		const state = gameStore.getState();

		// Strictly less-than: only damage flashes the sprite. The readout for both damage and
		// healing is the StatHUD card — the player has no floating bar of their own.
		// The freeze rides the same check as the flash, and for the same reason: every source of
		// incoming damage converges on a drop in the store's health, so neither can be skipped.
		if (player.health < this.lastHealth) {
			this.hitFlash.trigger();
			hitStop.trigger();
		}
		this.lastHealth = player.health;

		// The exhaustion breather roots the player: input is discarded wholesale for its
		// duration, so facing, movement, sprinting and dashing all stall together. It waits out
		// an in-progress roll rather than cutting it short, which is what lets a dash that spends
		// the last of the pool still land before the player doubles over.
		// Ticked before the frame's spends, per StaminaPool.update — the regen delay left behind
		// by the last spend is what stops it refilling mid-sprint. `holdExhaustion` while rolling
		// is what defers the breather until an in-flight dash has landed.
		// Buffs are ticked here, and only here, which is what gives "the timer must stop while the
		// game is paused" for free: this method runs only during live gameplay, so a pause, an open
		// inventory, a room transition and build mode all freeze the countdown with no flag reaching
		// the buff code. It also has to precede the stamina update — `updateEntityBuffs` sets the
		// pool's ceiling and cost modifiers for the frame, and an expiring boost must shrink the
		// ceiling before the pool clamps to it. See Buffs.ts and PlayerBuffs.ts.
		// Buffs, afflictions and hunger, in that order — see PlayerVitals.ts.
		tickPlayerVitals(
			dt,
			this.sprinting,
			this.pendingHungerCost,
			this.enemySystem,
		);
		this.pendingHungerCost = 0;

		const stamina = player.stamina;
		/*
		 * **An empty stomach stops the pool refilling.** Read off the affliction rather than off the
		 * meter, so the one condition drives both consequences (the ticking damage and this) and can
		 * never disagree with the badge the HUD is showing — including on a save loaded mid-starvation,
		 * where the affliction is restored before the first frame.
		 *
		 * Only the *refill* is blocked, never movement: see `StaminaPool.update`. So starving costs you
		 * the sprint and the dash, not the ability to walk to the food.
		 */
		stamina?.update(dt, this.rolling, playerDebuffs.has(DebuffType.STARVING));
		const exhausted = !!stamina?.isExhausted && !this.rolling;

		// The tell for the rooted breather is UI-side — the stamina bar, via `staminaExhausted`
		// below. It used to be a gray pulse on the sprite, which read as a status effect (petrified,
		// dying) rather than as "winded", and competed with the damage tint for the same filter slot.
		this.exhausted = exhausted;

		const movement = exhausted
			? { x: 0, y: 0 }
			: this.input.getMovementVector();

		// Eight-way: two held keys face the diagonal, which has its own art. Releasing them keeps
		// the last facing, so letting go of a diagonal leaves the player looking along it.
		// Resolved before the roll check below so a roll starting this frame locks onto the
		// direction the player is actually pressing.
		if (movement.x !== 0 || movement.y !== 0) {
			player.direction = facing8FromVector(movement.x, movement.y);
		}

		this.updateRollState(movement, this.consumeDoubleTap(dt));

		// Locked on, walking steers but the target holds the facing. After the roll check, so a roll
		// still faces (and travels) the way it's pressed.
		if (this.lockOnPoint && !this.rolling) {
			const dx = this.lockOnPoint.x - player.centerX;
			const dy = this.lockOnPoint.y - player.centerY;
			if (dx !== 0 || dy !== 0) player.direction = facing8FromAngle(dx, dy);
		}
		this.updateSprintState(movement, dt);

		// Read per frame, never cached: equipment can change between frames and the store is
		// the authority on both figures.
		const moveSpeed =
			(this.sprinting ? state.getPlayerSprintSpeed() : state.getPlayerSpeed()) *
			this.moveSpeedScale();

		// Distance this frame is the integral of the linear speed curve over the frame's slice of
		// the roll, so the curve covers exactly the roll distance in exactly the roll duration.
		let rollStep = 0;
		if (this.rolling) {
			const k = PLAYER_ROLL_SPEED_CURVE;
			const u0 = Math.min(1, this.rollElapsed / PLAYER_ROLL_DURATION);
			this.rollElapsed += dt;
			const u1 = Math.min(1, this.rollElapsed / PLAYER_ROLL_DURATION);
			rollStep =
				PLAYER_ROLL_SPEED *
				PLAYER_ROLL_DURATION *
				((u1 - u0) * (1 + k) - k * (u1 * u1 - u0 * u0));
		}

		// Normalize digital diagonals while preserving analog stick magnitude. Without this,
		// pressing two directions moves √2 faster than pressing one.
		const inputLength = Math.hypot(movement.x, movement.y);
		const inputScale = inputLength > 1 ? 1 / inputLength : 1;
		const targetX = movement.x * inputScale * moveSpeed;
		const targetY = movement.y * inputScale * moveSpeed;
		if (this.rolling || this.anchored) {
			this.velocityX = 0;
			this.velocityY = 0;
		} else {
			const deltaX = targetX - this.velocityX;
			const deltaY = targetY - this.velocityY;
			const deltaLength = Math.hypot(deltaX, deltaY);
			const sprintBoost = this.sprinting && this.sprintStartBoostRemaining > 0;
			const response =
				inputLength > 0
					? PLAYER_MOVEMENT.acceleration *
					  (sprintBoost
							? PLAYER_MOVEMENT.sprintStartAccelerationMultiplier
							: 1)
					: PLAYER_MOVEMENT.braking;
			if (this.sprinting) {
				this.sprintStartBoostRemaining = Math.max(
					0,
					this.sprintStartBoostRemaining - dt,
				);
			} else {
				this.sprintStartBoostRemaining = 0;
			}
			const maxChange = response * dt;
			const changeScale = deltaLength > maxChange ? maxChange / deltaLength : 1;
			this.velocityX += deltaX * changeScale;
			this.velocityY += deltaY * changeScale;
		}
		const velocity = this.rolling
			? {
					x: this.rollDirX * rollStep,
					y: this.rollDirY * rollStep,
				}
			: {
					x: this.velocityX * dt,
					y: this.velocityY * dt,
				};

		const playerBox = {
			x: player.x,
			y: player.y,
			width: player.hitboxW,
			height: player.hitboxH,
		};

		// Other actors' bodies, by the rules in ActorCollision.ts. A SOFT body the player overlaps
		// adds a push to this frame's movement — fed through `resolve` like any other movement,
		// so it can't shove the player into a wall — and the HARD ones (the boss) go in as
		// obstacles. The roll is the one flag: it passes through a crowd, the escape from one.
		const flags = this.moverFlags;
		flags.rolling = this.rolling;
		const push = this.collisionWorld.separation(
			ActorKind.PLAYER,
			player,
			playerBox,
			this.separationBuf,
			flags,
		);
		velocity.x += push.x;
		velocity.y += push.y;
		// Anchored skips resolution outright rather than resolving a zero move: a gunner stands on
		// the gun's own base collider, and resolve would push them out of it.
		const hardBodies = this.collisionWorld.bodiesFor(
			ActorKind.PLAYER,
			player,
			this.bodyBuf,
			flags,
		);
		const resolved = this.anchored
			? { x: 0, y: 0 }
			: this.collisionWorld.resolve(
					playerBox,
					velocity,
					this.tileColliderBuf,
					hardBodies,
				);
		// A blocked axis must not retain hidden momentum that instantly pushes against the wall
		// on the next frame. Keep the other axis so collision sliding remains responsive.
		if (!this.rolling && !this.anchored) {
			if (Math.abs(resolved.x - velocity.x) > 0.001) this.velocityX = 0;
			if (Math.abs(resolved.y - velocity.y) > 0.001) this.velocityY = 0;
		}

		if (resolved.x !== 0 || resolved.y !== 0) {
			player.setPosition(player.x + resolved.x, player.y + resolved.y);
		}

		if (this.rolling) {
			const travelled = Math.hypot(resolved.x, resolved.y);
			this.rollRemaining -= travelled;
			// A fully-blocked frame ends the roll on the spot, cutting the animation abruptly.
			// TODO: scale the roll animation's frame duration to the distance actually
			// travelled so a short roll plays out fully instead of visually truncating.
			if (travelled === 0 || this.rollRemaining <= 0) {
				this.particleSystem?.emit(
					VfxEffect.MOVE_ROLL_BURST,
					player.centerX,
					player.y + player.hitboxH,
				);
				this.cancelRoll();
				// Cooldown starts only on a roll that ran to its natural end (or hit a wall),
				// not on a UI cancel — so opening a menu mid-roll doesn't burn the cooldown.
				this.rollCooldownTimer = PLAYER_ROLL_COOLDOWN;
			}
		}

		if (this.rollCooldownTimer > 0) {
			this.rollCooldownTimer = Math.max(0, this.rollCooldownTimer - dt);
		}

		const isMoving = resolved.x !== 0 || resolved.y !== 0;

		this.emitMovementDust(isMoving);

		// A frame that resolved to no movement at all (walked into a wall) ends the sprint,
		// so sprinting against geometry doesn't hold the run animation indefinitely.
		if (!isMoving) this.sprinting = false;

		// Ordinary travel bills the pool here, keyed off `isMoving` — the *resolved* movement, so
		// shoving uselessly into a wall is free. A sprint frame has already paid its own (higher)
		// rate in updateSprintState and must not be charged twice; a roll is a lump sum paid at
		// launch. Walking upkeep can never stagger the player — see StaminaPool.upkeep — and today
		// it costs nothing at all: PLAYER_STAMINA declares no movementDrainPerSecond, so walking is
		// free and this call is inert. The hook stays so re-pricing travel is a one-line data edit.
		if (isMoving && !this.sprinting && !this.rolling) {
			player.stamina?.upkeep(dt);
		}

		// Moving or rolling out of an interaction drops the pose immediately.
		if (this.interactTimer > 0) {
			this.interactTimer =
				isMoving || this.rolling ? 0 : Math.max(0, this.interactTimer - dt);
		}

		this.logDebugMovement(isMoving);

		if (isMoving) {
			this.walkSoundTimer -= dt;
			if (this.walkSoundTimer <= 0) {
				this.walkSoundTimer = PLAYER_WALK_SOUND_INTERVAL;
				const step = this.indoor
					? PLAYER_WALK_SOUND.indoor
					: PLAYER_WALK_SOUND.outdoor;
				this.soundSystem.playAt(
					step,
					player.x,
					player.y,
					PLAYER_WALK_PITCH_VARIATION,
				);
			}
		} else {
			this.walkSoundTimer = 0;
		}

		// Left-hand facings are their right-hand sheets mirrored below, so each pair shares a row.
		const lookupDir = animationRow(player.direction);

		let animKey: string;
		if (this.rolling) {
			animKey = `roll_${lookupDir}`;
		} else if (this.interactTimer > 0) {
			animKey = `interact_${lookupDir}`;
		} else if (this.isAttacking && !isMoving) {
			animKey = `attack_${lookupDir}`;
		} else if (isMoving) {
			animKey = this.sprinting ? `run_${lookupDir}` : `walk_${lookupDir}`;
		} else {
			animKey = this.anchored ? `mounted_${lookupDir}` : `idle_${lookupDir}`;
		}

		this.animationSystem.play(
			'player',
			animKey,
			undefined,
			this.rolling ? PLAYER_ROLL_START_FRAME : 0,
		);
		// Cadence per animation, because the three cases want different things. The roll spreads
		// its whole sheet over the roll's fixed duration; a gait plays at the rate ITS OWN sheet was
		// drawn for, scaled by the speed actually being travelled at — so the run is not played at
		// the walk's rate, and a boots-buffed walk animates faster without turning
		// into a run. Everything else (idle, mounted, attack, interact) takes the global cadence.
		// `gaitFrameDuration` is the same helper every other actor goes through, so there is one
		// definition of "the feet track the ground".
		let frameDuration: number | undefined;
		if (this.rolling) frameDuration = this.rollFrameDuration;
		else if (isMoving) {
			frameDuration = gaitFrameDuration(
				this.sprinting ? PLAYER_RUN_GAIT : PLAYER_WALK_GAIT,
				moveSpeed,
			);
		}
		const tex = this.animationSystem.update('player', dt, frameDuration);
		if (tex) this.sprite.texture = tex;

		applyDirectionalMirror(this.sprite, player.direction);

		const camTargetX = player.centerX;
		const camTargetY = player.centerY;
		if (SMOOTH_CAMERA) {
			this.camera.followSmooth(camTargetX, camTargetY, dt);
		} else {
			this.camera.follow(camTargetX, camTargetY);
		}
		this.syncSpritePosition(player.x, player.y);

		// Last, once the sprite's frame and facing are final: the overlay copies the sprite's texture
		// and anchor, and `applyDirectionalMirror` flips anchor.x on a left/right turn. Ticked any
		// earlier, a turn on the flash frame drew the red copy a whole sprite-width off — and the
		// hit-stop that rides the same damage froze it there.
		this.hitFlash.update(dt, this.sprite);
	}

	/**
	 * Advances the double-tap window and reports whether *this* frame completed one — a
	 * second press of the roll key within PLAYER_ROLL_DOUBLE_TAP_WINDOW of the previous one.
	 *
	 * The timer is ticked here, outside `updateRollState`, because that method early-returns
	 * while rolling or on cooldown; a tap during either still has to be recorded or the tap
	 * after it would pair against a stale timestamp.
	 */
	private consumeDoubleTap(dt: number): boolean {
		this.sinceLastMiscPress += dt;
		if (!this.input.justPressed(Action.MISC)) return false;
		const isDoubleTap =
			this.sinceLastMiscPress <= PLAYER_ROLL_DOUBLE_TAP_WINDOW;
		this.sinceLastMiscPress = 0;
		return isDoubleTap;
	}

	/**
	 * Starts a roll on a **double tap** of the roll key — a single press is a sprint hold, so
	 * one tap must not spend a dash's stamina. Also subject to the
	 * standing-still-is-not-allowed rule: the player must already be moving, so the roll
	 * always has a direction the player chose. The direction vector is the held input
	 * (diagonals travel diagonally) while the animation uses the 4-way `currentDir` resolved
	 * by the caller.
	 */
	private updateRollState(
		movement: { x: number; y: number },
		isDoubleTap: boolean,
	) {
		if (this.rolling) return;
		if (this.rollCooldownTimer > 0) return;
		if (!isDoubleTap) return;
		if (movement.x === 0 && movement.y === 0) return;
		// The dash is the pool's expensive move: it must be affordable outright, and the whole
		// cost comes off the moment it launches rather than over the roll's duration.
		if (!player.stamina?.trySpend(PLAYER_DASH_STAMINA_COST)) return;
		// Billed here, after the stamina spend has *succeeded*, so a refused dash costs nothing at all.
		// Paid out by `tickPlayerVitals` on the next frame — see `pendingHungerCost`.
		this.pendingHungerCost += PLAYER_HUNGER_DASH_COST;

		const len = Math.hypot(movement.x, movement.y);
		this.rolling = true;
		this.rollDirX = movement.x / len;
		this.rollDirY = movement.y / len;
		this.rollRemaining = PLAYER_ROLL_DISTANCE_TILES * TILE_SIZE;
		this.rollElapsed = 0;
		// play() ignores a re-request of the animation already running, so rolling twice in
		// the same direction would otherwise resume mid-sequence instead of restarting.
		this.animationSystem.reset('player');
		this.soundSystem.play(PLAYER_ROLL_SOUND);

		// Kick up ground dust at the spot the roll launched from, at the player's feet.
		this.dustSystem?.spawn(player.centerX, player.y + player.hitboxH);
		this.particleSystem?.emit(
			VfxEffect.MOVE_ROLL_BURST,
			player.centerX,
			player.y + player.hitboxH,
		);
		this.rollTrail.start(player.centerX, player.y + player.hitboxH, (x, y) =>
			this.particleSystem?.emit(VfxEffect.MOVE_DASH_TRAIL, x, y),
		);
	}

	/**
	 * Recomputes the sprint state from live input. Sprinting needs the sprint key held *and*
	 * a direction held, so releasing either drops it on the same frame; it is never latched.
	 *
	 * The tap-versus-hold split: a *double* tap dashes (see `updateRollState`) and a single
	 * held press sprints once it outlives PLAYER_SPRINT_HOLD_THRESHOLD. That ordering is what
	 * lets a sprint start without spending a dash first, so no stamina is wasted getting going.
	 * Deliberately not gated by `rollCooldownTimer`, and it carries no minimum: unlike the dash
	 * a sprint runs on whatever the pool has left. This is what drains and refills that pool.
	 */
	private updateSprintState(movement: { x: number; y: number }, dt: number) {
		const wasSprinting = this.sprinting;
		if (!this.input.isActive(Action.MISC) || player.stamina?.isExhausted) {
			this.miscHeldTime = 0;
			this.sprintHoldGranted = false;
			this.sprinting = false;
		} else {
			const wasBelowThreshold =
				this.miscHeldTime < PLAYER_SPRINT_HOLD_THRESHOLD;
			this.miscHeldTime += dt;
			// Tested once per hold, at the instant the hold becomes a sprint request — see the
			// `sprintHoldGranted` docblock for why a per-frame test would stutter at empty.
			if (
				wasBelowThreshold &&
				this.miscHeldTime >= PLAYER_SPRINT_HOLD_THRESHOLD
			) {
				this.sprintHoldGranted = player.stamina?.canExert ?? true;
			}
			const hasDirection = movement.x !== 0 || movement.y !== 0;
			this.sprinting =
				this.sprintHoldGranted &&
				!this.rolling &&
				hasDirection &&
				this.miscHeldTime >= PLAYER_SPRINT_HOLD_THRESHOLD;
		}

		if (this.sprinting) {
			const stamina = player.stamina;
			stamina?.drain(PLAYER_SPRINT.drainPerSecond * dt);
			if (stamina && stamina.current === 0) {
				// Cut the sprint on the same frame it runs dry, so the player never gets a frame of
				// free sprinting at zero. The pool's own `drain` has already started the breather.
				this.sprintHoldGranted = false;
				this.sprinting = false;
			}
		}
		if (this.sprinting && !wasSprinting) {
			this.sprintStartBoostRemaining = PLAYER_MOVEMENT.sprintStartBoostDuration;
		} else if (!this.sprinting) {
			this.sprintStartBoostRemaining = 0;
		}
	}

	private logDebugMovement(isMoving: boolean) {
		if (!debugRuntime.overlayEnabled) {
			this.debugWasMoving = isMoving;
			return;
		}
		const tileX = Math.floor(player.x / TILE_SIZE);
		const tileY = Math.floor(player.y / TILE_SIZE);

		if (isMoving) {
			if (
				tileX !== this.debugLastTileX ||
				tileY !== this.debugLastTileY ||
				player.direction !== this.debugLastDir
			) {
				console.log(
					`[DEBUG] player pos: (${player.x.toFixed(1)}, ${player.y.toFixed(1)}) tile:(${tileX},${tileY}) facing:${player.direction}`,
				);
				this.debugLastTileX = tileX;
				this.debugLastTileY = tileY;
				this.debugLastDir = player.direction;
			}
		} else if (this.debugWasMoving) {
			console.log(`[DEBUG] player stopped at tile:(${tileX},${tileY})`);
		}
		this.debugWasMoving = isMoving;
	}

	private syncSpritePosition(worldX: number, worldY: number) {
		// World space, unscaled — the entity layer applies the zoom and the camera scroll.
		this.sprite.x = worldX - PLAYER_STATS.hitboxOffsetX;
		this.sprite.y = worldY - PLAYER_STATS.hitboxOffsetY;
		// Depth key is the FEET, not the sprite origin: it's the hitbox's bottom edge, the
		// same quantity a tile's baseline measures, so the two are directly comparable.
		this.sprite.zIndex = this.depthOverride ?? worldY + player.hitboxH;

		const screenPos = this.camera.worldToScreen(worldX, worldY);
		if (this.debugBox) {
			this.debugBox.x = screenPos.x * this.scale;
			this.debugBox.y = screenPos.y * this.scale;
		}
		if (this.debugAttackRadius) {
			this.debugAttackRadius.x = screenPos.x * this.scale;
			this.debugAttackRadius.y = screenPos.y * this.scale;
		}
	}
}
