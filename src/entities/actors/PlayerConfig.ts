/**
 * PlayerConfig — player stat block and sound definitions.
 *
 * Central tuning point for player speed, damage, health, hitbox, and attack timing.
 */
import { PLACEHOLDER_DEATH_ANIMATIONS, type DeathAnimationSet } from '../DeathAnimation';
import type { EntitySounds } from '../EntitySounds';
import type { SprintConfig, StaminaConfig } from '../traits/Stamina';

/**
 * Player stat block — the single tuning point for how the player feels to play.
 *
 * `attackRadius` is in tiles (melee reach and the radius used for `attack`
 * interactables); `speed` is world units per second; `damage` is the fallback used
 * when no weapon is equipped. The hitbox is much smaller than the 24×24 sprite frame:
 * it's a feet box, 14×10 flush to the frame's bottom row (x=5..18, y=14..23), so
 * collision is decided by where the player is standing rather than by the whole body.
 */
export const PLAYER_STATS = {
  // health: 250, // TODO-TEMP: hard-coded for dev testing
  health: 420, // TODO-TEMP: hard-coded for dev testing
  attackRadius: 1.5,
  attackCooldown: 0.5,
  damage: 25,
  speed: 45,
  hitboxW: 14,
  hitboxH: 10,
  hitboxOffsetX: 5,
  hitboxOffsetY: 14,
};

/** Seconds between footstep sounds while the player is moving. */
export const PLAYER_WALK_SOUND_INTERVAL = 0.4;

/** Footstep sound played on the interval above. */
export const PLAYER_WALK_SOUND = '/sfx/footsteps/stone.wav';

/**
 * Roll tuning. Distance is in tiles and speed in world units per second, so the roll
 * lasts `distance * TILE_SIZE / speed` seconds — roughly 0.2s at these values. Speed is
 * well above `PLAYER_STATS.speed` so the roll reads as a burst rather than a sprint.
 * Travel is stepped through the normal collision path, so a roll into a wall stops short.
 */
export const PLAYER_ROLL_DISTANCE_TILES = 2;
export const PLAYER_ROLL_SPEED = 160;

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
  regenPerSecond: 18,
  regenDelay: 0.6,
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
 * TODO-HUMAN: add sprite sheet — this points at the shared zombie placeholder, so the player
 * currently dies as one. Replace the two `atlas` paths with a player death folder; the two
 * tiers, the facing rows and the frame count all come from the atlases, so nothing else moves.
 */
export const PLAYER_DEATH_ANIMATIONS: DeathAnimationSet = PLACEHOLDER_DEATH_ANIMATIONS;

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
 * Clamp on the movement animation's per-frame duration, in seconds. Frame cadence is
 * scaled by actual movement speed (see `PlayerSystem.update`), so a pathological
 * equipment multiplier could otherwise produce a zero or a stalled animation.
 */
export const PLAYER_MOVE_FRAME_DURATION_MIN = 0.03;
export const PLAYER_MOVE_FRAME_DURATION_MAX = 0.25;

/**
 * Seconds allowed between the two presses of the roll key that make a dash. A single press
 * is a sprint hold, so the roll deliberately costs a deliberate gesture — one stray tap
 * while sprinting no longer burns the roll cooldown. Raise it to make the dash easier to
 * trigger, at the cost of accidental dashes while tapping the key.
 */
export const PLAYER_ROLL_DOUBLE_TAP_WINDOW = 0.28;

/** Whoosh played once at the start of a roll. */
export const PLAYER_ROLL_SOUND = '/sfx/melee/whoosh.wav';

/**
 * Seconds after a roll finishes before another can start. A small bar above the
 * player's head refills over this window, then hides — so the value doubles as the
 * refill animation duration.
 */
export const PLAYER_ROLL_COOLDOWN = 1.2;

/**
 * Seconds the attack animation holds before the player returns to idle/run.
 * Moving cancels it early, so this only caps a stationary attack.
 */
export const PLAYER_ATTACK_ANIM_DURATION = 0.36;

export const PLAYER_SOUNDS: EntitySounds = {
  attackSound: '/sfx/melee/swing.wav',
  hurtSound: '/sfx/voice/human/injured-2.wav',
  deathSound: '/sfx/voice/human/injured-4.wav',
  spawnSound: null,
  walkSound: null,
  idleSound: null,
  idleSoundInterval: [0, 0],
};
