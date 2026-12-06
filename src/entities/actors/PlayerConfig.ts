/**
 * PlayerConfig — player stat block and sound definitions.
 *
 * Central tuning point for player speed, damage, health, hitbox, and attack timing.
 */
import { TILE_SIZE } from '../../constants';
import { DeathAnimationKind, type DeathAnimationSet } from '../DeathAnimation';
import type { EntitySounds } from '../EntitySounds';
import type { SprintConfig, StaminaConfig } from '../traits/Stamina';
import type { GaitConfig } from './AiConfig';

/**
 * Player stat block — the single tuning point for how the player feels to play.
 *
 * `attackRadius` is in tiles (melee reach and the radius used for `attack`
 * interactables); `speed` is world units per second; `damage` is the fallback used
 * when no weapon is equipped. The hitbox is much smaller than the 32×32 sprite frame:
 * it's a feet box, 14×10 (x=9..22, y=19..28), so collision is decided by where the player
 * is standing rather than by the whole body.
 *
 * The offsets are **where the box sits inside the sprite cell** — `PlayerSystem` places the
 * sprite at `player.x - hitboxOffsetX`, so they are the one thing that has to move when the
 * art's frame size or footing changes. The box is centred on the figure (16) and sits just
 * under its feet: the 32×32 sheets put the ground point at (16, 26.5), where the previous
 * 24×24 chibi art had it at (12, 23.5). The box's own 14×10 is deliberately unchanged from
 * that art, so swapping the sprite moved no collision and changed no feel.
 */
export const PLAYER_STATS = {
	// 250, pinned between the threats: an untreated bleed (200) must not kill from full — the first
	// bite comes before the first bandage — but does kill a hurt player; a Revenant (40) takes seven
	// hits; a shambler (5) fifty. Starving from full takes ~2 minutes. The containers stock healing
	// against this — see the healing budget in `lootTables.test.ts`. Weapon and enemy tiers are
	// aligned to it by role and tier (content/data/balance/targets.yaml, src/__tests__/enemyBalance.test.ts).
	health: 250,
	attackRadius: 1.5,
	attackCooldown: 0.5,
	// Bare fists: 12 damage/s, under every weapon (commons deal 20-30/s), so the first pickup is an upgrade.
	damage: 6,
	speed: 72,
	hitboxW: 14,
	hitboxH: 10,
	hitboxOffsetX: 9,
	hitboxOffsetY: 19,
};

/** Ground response for ordinary walking and sprinting. Speeds are world units/second. */
export const PLAYER_MOVEMENT = {
	/** Acceleration toward the requested direction; 600 reaches walk speed in ~0.1s. */
	acceleration: 600,
	/** Stronger release braking keeps stops crisp while giving movement a little weight. */
	braking: 900,
	/** Briefly helps the player reach running speed when a sprint starts. */
	sprintStartAccelerationMultiplier: 1.5,
	sprintStartBoostDuration: 0.14,
};

/**
 * The ground point under the player's feet inside a 32×32 sheet cell (the character-sprite-generator's
 * `camera.anchor`, see the comment above). Anything drawn to stand exactly where the player
 * stands — a mounted gun's axis — lines its own frame anchor up with this one.
 */
export const PLAYER_FRAME_ANCHOR = { x: 16, y: 26.5 };

/** Seconds between footstep sounds while the player is moving. */
export const PLAYER_WALK_SOUND_INTERVAL = 0.4;

/**
 * Footstep sounds played on the interval above, by the floor of the current map: one generic
 * hard-floor step indoors, one generic ground step outdoors. Picked per map (`MapChunk.indoor`), not per tile.
 */
export const PLAYER_WALK_SOUND = {
	outdoor: '/audio/sfx/footsteps/walk-outdoor.ogg',
	indoor: '/audio/sfx/footsteps/walk-indoor.ogg',
};

/** ± playback-rate jitter per footstep, so one sample doesn't read as a metronome. */
export const PLAYER_WALK_PITCH_VARIATION = 0.08;

/**
 * Roll tuning. The roll covers `PLAYER_ROLL_DISTANCE_TILES` in exactly `PLAYER_ROLL_DURATION`
 * seconds, and its speed is derived from the two. Travel is stepped through the normal collision
 * path, so a roll into a wall stops short.
 *
 * **The duration is pinned to the art; the distance is the free knob.** The roll sheet is a
 * 7-frame dive drawn at 12 fps — 0.583s — and `PlayerSystem` divides this duration by the sheet's
 * frame count to get its cadence, so the dive always plays at the rate it was authored for. To
 * make the dash reach further, raise the distance: the roll gets faster, never longer. If you
 * re-cut the sheet, update the duration to the new frame count / fps.
 *
 * It used to run the other way — duration derived from 3.5 tiles at 96 u/s — which tied the
 * distance to the art and left the dash at only 1.5× a sprint, so a dash out of a sprint
 * barely gained ground. 5.5 tiles is ~151 u/s: 3.4× the walk and 2.4× a sprint.
 *
 * Note the roll eats 0.583s of `PLAYER_ROLL_COOLDOWN`'s 1.2s.
 */
export const PLAYER_ROLL_DURATION = 7 / 12;
export const PLAYER_ROLL_DISTANCE_TILES = 5.5;

/**
 * How lopsided the roll's speed curve is, 0..1. Speed falls linearly across the roll from
 * `1 + k` times the average at launch to `1 - k` times at the end, so the dash bursts out and
 * settles. The total distance and duration are unchanged; 0 is the old constant speed.
 */
export const PLAYER_ROLL_SPEED_CURVE = 0.8;

/**
 * Roll frames skipped at the start, so the dive reads as already under way when the player
 * launches. The remaining frames are spread over `PLAYER_ROLL_DURATION`.
 */
export const PLAYER_ROLL_START_FRAME = 1;

/** World units per second during a roll — derived so the distance lands in exactly the duration. */
export const PLAYER_ROLL_SPEED =
	(PLAYER_ROLL_DISTANCE_TILES * TILE_SIZE) / PLAYER_ROLL_DURATION;

/**
 * The player's stamina pool — the shared `StaminaConfig` shape every entity with an exertion
 * economy declares (see Stamina.ts). 100 points so a cost reads as a percentage of the bar.
 *
 * `exhaustionDuration` is the player's specific penalty: seconds rooted in place, unable to
 * walk, sprint, dash, or even turn, after emptying the bar. Only the *deliberate* efforts can
 * inflict it — a sprint or a dash — never the walking upkeep below.
 *
 * At these values a full pool buys ~4.5s of sprinting, or one dash plus ~1.8s of sprinting, and
 * takes ~5.5s of standing still to refill from empty.
 *
 * `movementDrainPerSecond` is deliberately omitted: **plain walking is free.** Stamina is a
 * budget for the *deliberate* efforts — the sprint and the dash — never a tax on getting
 * around, so the bar can never leave the player unable to walk. It also means walking doesn't
 * hold off the refill (see `StaminaPool.upkeep`, which returns early at a rate of 0), so the
 * pool recovers while travelling at normal speed.
 */
export const PLAYER_STAMINA: StaminaConfig = {
	max: 100,
	regenPerSecond: 35,
	regenDelay: 0.3,
	exhaustionDuration: 0.5,
};

/**
 * ═══ Hunger ═══
 *
 * The third survival meter, and the one that is the **opposite of stamina in every respect**: it
 * drains whenever the game is running rather than under effort, nothing refills it automatically,
 * and it is persisted (see `gameStore.hunger`) because it depletes over real play and a reload must
 * not be a free meal. Which is why the numbers live here, beside `PLAYER_STAMINA`, rather than in
 * `constants.ts` — they tune the player and nothing else.
 *
 * 100 points so a food item's restore reads as a percentage of the bar, exactly as a stamina cost
 * does.
 */
export const PLAYER_MAX_HUNGER = 100;

/**
 * What a fresh game starts with in the meter — a full one.
 *
 * Its own constant rather than `PLAYER_MAX_HUNGER` inlined at the default, because dropping it to a
 * sliver is the one-line edit that makes starvation and the blocked stamina refill reachable in
 * seconds instead of half an hour. Keep the seam; change the number, not the call site.
 */
export const PLAYER_INITIAL_HUNGER = PLAYER_MAX_HUNGER;

/**
 * Points of hunger lost per second of live gameplay — ticked from `PlayerSystem.update`, so it
 * freezes wherever a buff timer does (pause, inventory, room transition).
 *
 * **1/1800 of the bar per second: 30 minutes of play from full to starving.** Chosen against the
 * two failure modes rather than for a feel: much faster and hunger is a chore that interrupts every
 * fight to eat, much slower and a session ends before the bar ever asks for anything. At this rate
 * a single loaf (25 points) buys back 7.5 minutes, so the pressure is "remember to eat when you
 * loot", which is the background tension intended — the meter is a reason to carry food, not a
 * timer to play against.
 *
 * There is deliberately no way to slow it. Starvation (`DebuffType.STARVING`) is what hitting zero
 * costs, and the only answer to either is food.
 */
export const PLAYER_HUNGER_DRAIN_PER_SECOND = PLAYER_MAX_HUNGER / 1800;

/**
 * What a sprinting frame costs, as a multiple of the baseline drain above.
 *
 * **Exertion is priced as a multiplier on the background drain, not as a second rate**, so the two
 * can never disagree about what a minute of play costs: re-tuning the baseline re-tunes this with it,
 * and "sprinting is twice as hungry as walking" stays true by construction.
 *
 * 2× sounds heavy and is deliberately not, because the stamina pool already rations sprinting: a full
 * bar buys ~4.5s of sprint against ~5.5s of standing still to refill, so even a player sprinting at
 * every opportunity is sprinting under half the time. That works out at ~1.4× overall — 30 minutes to
 * empty becomes ~21. Noticeable across a session if you never stop running, invisible if you sprint
 * the way the game wants you to.
 *
 * Walking is deliberately still free of any surcharge, exactly as it is for stamina: travel must
 * never be the thing that starves you.
 */
export const PLAYER_HUNGER_SPRINT_MULTIPLIER = 2;

/**
 * Hunger spent per dash, in points, taken the moment it launches — the same all-or-nothing shape as
 * `PLAYER_DASH_STAMINA_COST`, because a dash is a discrete effort rather than a sustained one and a
 * per-second rate could not express it.
 *
 * A quarter of a point, i.e. **four dashes per 1% of the meter**. That is small on purpose: the dash
 * is already rationed hard by its 60-point stamina cost, so this is a whisper of attrition on top —
 * around 400 dashes would empty a full meter by themselves, which no fight needs. It exists so that
 * *everything* strenuous touches the meter, not to make dashing a decision.
 */
export const PLAYER_HUNGER_DASH_COST = 0.25;

/**
 * The death throes the player plays when health reaches zero — see DeathAnimation.ts for the
 * three-row sheet convention and for what earns the explosive tier.
 *
 * The player is the first entity with its OWN death sheet rather than the shared zombie
 * placeholder, which was one left-facing strip repeated across all three rows — so the player
 * used to die sideways, as a zombie, whichever way they were facing. This one has real down /
 * right / up rows: the knees buckle, the body slumps forward, then it sinks through the ground
 * (no opacity fade) and the last frame is empty.
 *
 * Only the DEFAULT tier ships. `resolveDeathAnimation` falls back to it, so a hit big enough to
 * earn EXPLOSION plays this instead of nothing — add an `explosion-death` animation to
 * `player.model` and a second entry here to give that tier its own art.
 */
export const PLAYER_DEATH_ANIMATIONS: DeathAnimationSet = {
	[DeathAnimationKind.DEFAULT]: {
		atlas: '/art/world/characters/player/death.json',
		animation: 'death',
	},
};

/**
 * Sprint tuning. The multiplier applies to the player's *equipment-buffed* walk speed
 * (`gameStore.getPlayerSpeed()`), not the raw base stat, so boots speed up a sprint too.
 * Unlike the dash it is a sustained state with no cooldown and no distance limit: it lasts as
 * long as the sprint key and a direction are both held, and as long as the pool holds out.
 */
export const PLAYER_SPRINT: SprintConfig = {
	speedMultiplier: 1.4,
	drainPerSecond: 22,
};

/**
 * What a dash costs, deducted the instant it launches — and, being an all-or-nothing cost,
 * also the minimum the pool must hold for one to be allowed at all. Sprinting has no such
 * floor: it runs on whatever is left down to zero. So the dash is the expensive, deliberate
 * move and the sprint is the cheap sustained one. Raise it to make dashes rarer.
 */
export const PLAYER_DASH_STAMINA_COST = 40;

/**
 * Seconds the sprint key must be held before sprinting begins. It exists only so the taps
 * that make a dash don't each flicker a frame or two of sprint on the way past: keep it
 * above a comfortable tap but below PLAYER_ROLL_DOUBLE_TAP_WINDOW, or the second tap of a
 * dash would start a sprint before the roll it was meant to trigger.
 */
export const PLAYER_SPRINT_HOLD_THRESHOLD = 0.14;

/**
 * How the two movement sheets were drawn, so each plays at its own authored cadence scaled
 * by the speed actually being travelled at — the same `GaitConfig` every other actor uses
 * (`gaitFrameDuration` in AiShared; the dog declares the identical pair in `DogTypes`).
 *
 * `speed` is tiles/second and is *derived*, not typed in, so re-tuning `PLAYER_STATS.speed`
 * or the sprint multiplier can't silently desync the legs from the ground. `frameDuration`
 * is the fps each sheet was authored at in `.claude/tools/art/characters/body-sheets/models/player.model`
 * — walk and run both 8 frames at 16 fps, one stride per 0.5 s — which is the part that
 * cannot be derived. Re-cut either sheet and this changes with it.
 *
 * This replaced a single global cadence stretched by `PLAYER_STATS.speed / moveSpeed` and
 * clamped to [0.03, 0.25]. That treated both sheets as if they were one animation drawn at
 * one speed: the 6-frame run was played at the 4-frame walk's rate, so sprinting mostly read
 * as a fast walk, and the clamp existed to paper over the resulting bad numbers.
 */
export const PLAYER_WALK_GAIT: GaitConfig = {
	speed: PLAYER_STATS.speed / TILE_SIZE,
	frameDuration: 1 / 16,
};
export const PLAYER_RUN_GAIT: GaitConfig = {
	speed: (PLAYER_STATS.speed * PLAYER_SPRINT.speedMultiplier) / TILE_SIZE,
	frameDuration: 1 / 16,
};

/**
 * Seconds allowed between the two presses of the roll key that make a dash. A single press
 * is a sprint hold, so the roll deliberately costs a deliberate gesture — one stray tap
 * while sprinting no longer burns the roll cooldown. Raise it to make the dash easier to
 * trigger, at the cost of accidental dashes while tapping the key.
 */
export const PLAYER_ROLL_DOUBLE_TAP_WINDOW = 0.28;

/** Whoosh played once at the start of a roll. */
export const PLAYER_ROLL_SOUND = '/audio/sfx/footsteps/roll.ogg';

/** Seconds after a roll finishes before another can start. */
export const PLAYER_ROLL_COOLDOWN = 1.2;

/**
 * Seconds the attack animation holds before the player returns to idle/run.
 * Moving cancels it early, so this only caps a stationary attack.
 */
export const PLAYER_ATTACK_ANIM_DURATION = 0.36;

export const PLAYER_SOUNDS: EntitySounds = {
	attackSound: '/audio/sfx/melee/swing.ogg',
	hurtSound: '/audio/sfx/voice/human/player-hurt.ogg',
	deathSound: '/audio/sfx/voice/human/player-death.ogg',
	spawnSound: null,
	walkSound: null,
	idleSound: null,
	idleSoundInterval: [0, 0],
};
