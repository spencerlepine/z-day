/**
 * DogTypes — dog type definitions, stats, and AI tuning.
 *
 * Mirrors EnemyTypes.ts: per-type art/audio/stat blocks in DOG_TYPES, state-machine
 * timings shared by every type in DOG_AI_CONFIG. One type exists today, but the
 * registry is keyed so more breeds are a data change rather than a code change.
 *
 * The dog has no `health` field by design — it cannot be damaged, so enemies never
 * target it and it has no health bar or hit flash. See DogSystem.
 */
import type { SprintConfig, StaminaConfig } from '../traits/Stamina';
import {
  DEFAULT_FLEE_SEARCH,
  DEFAULT_PATHING,
  type FleeConfig,
  type GaitConfig,
  type Range,
  type WanderConfig,
} from './AiConfig';

export enum DogType {
  STRAY = 'stray',
}

const DOG_BARK_SOUND = '/sfx/voice/dog/bark.mp3';
const DOG_WHIMPER_SOUND = '/sfx/voice/dog/howl.mp3';
// TODO-HUMAN-ADD-SFX: `bite.wav` is a repurposed generic creature bite, and the walk sound
// is the shared twigs footstep — neither is a dog-specific recording. Dropping in real
// assets is a one-line edit here.
const DOG_BITE_SOUND = '/sfx/voice/dog/bite.wav';
const DOG_WALK_SOUND = '/sfx/footsteps/twigs.wav';

/**
 * How many dogs the player may have tamed at once, globally — not per map, not per chunk.
 *
 * 1 is a deliberate current-scope decision, not a structural one: nothing in DogSystem or
 * the store assumes a single dog (tamed dogs are tracked as a collection and the cap is
 * read through one predicate, `DogSystem.canTameAnotherDog`). Raising this number is the
 * intended extension path for a pack.
 */
export const MAX_TAMED_DOGS = 1;

/** Audio for one dog type. Shaped after EntitySounds but only the events a dog has. */
export interface DogSounds {
  biteSound: string;
  barkSound: string;
  walkSound: string | null;
  whimperSound: string;
  /** [min, max] seconds between idle barks — re-rolled after each one so a pack doesn't chorus. */
  barkIntervalRange: Range;
}

/**
 * Per-dog-type movement, perception, and combat tuning. Radii and distances are in
 * tiles unless the name says `Px`; `speed` is tiles per second.
 */
export interface DogStats {
  /** Tiles/second while chasing. Slightly above the player's base speed so it keeps up. */
  speed: number;
  /**
   * How the run sheet was authored, so the gallop plays in proportion to the dog's *actual*
   * ground speed that frame (flee is faster, a sprint faster still) and the legs never skate —
   * see `GaitConfig`. `speed` is the chase `speed`, so a flat-out chase plays at the authored
   * rate; `frameDuration` is the 12fps the Malinois gallop (8 frames per facing) was built at,
   * not the global FRAME_DURATION, which would play the stride a sixth slow.
   */
  run: GaitConfig;
  /** The walk sheet, authored at the pace of a wander leg and the walk's own 8fps. */
  walk: GaitConfig;
  /**
   * Max health. Only area hazards hurt a dog — blasts and burning ground — never the player's
   * guns or melee, and enemies ignore it. Sized so a grenade (50) wounds and dynamite (110)
   * kills.
   */
  health: number;
  /** Health regained per second once `healthRegenDelay` has passed since the last hit. */
  healthRegenPerSecond: number;
  /**
   * Seconds after a hit before regeneration starts. Without a delay, a burn zone ticking every
   * 0.3s would be partly healed between its own ticks.
   */
  healthRegenDelay: number;
  /** Damage per bite, before a crit roll. */
  attackStat: number;
  /** Seconds between bites. */
  attackCooldown: number;
  critChance: number;
  critMultiplier: number;
  /** Tiles at which the dog notices a zombie and commits to it. */
  enemyDetectionRadius: number;
  /**
   * Tiles, centre to centre — the dog must be this close to bite. Must cover the centre distance
   * at a corner-to-corner contact with every zombie it fights (`hypot((hitboxW + theirs) / 2 +
   * biteGapPx, (hitboxH + theirs) / 2 + biteGapPx)`, ~18 px against a 12x14 body), or the dog
   * parks against a target it can't reach; `enemyContact.test.ts` checks it.
   */
  attackReachRadius: number;
  /**
   * Where the chase ends: the dog stops closing once the daylight between its hitbox edge and the
   * target's (`AiShared.contactGap`) is at most this many pixels. Edge to edge — the old 3 px
   * centre stand-off parked the dog inside the zombie it was biting.
   */
  biteGapPx: number;
  /**
   * The dog flees an enemy whose current health exceeds
   * `attackStat * fleeHealthThresholdMultiplier` — i.e. anything it can't chew through
   * in a reasonable number of bites. At 15 attack × 6 the cut-off is 90 HP, so the dog
   * fights shamblers (50) and sprinters (30) and flees bloaters (150) and revenants (500).
   */
  fleeHealthThresholdMultiplier: number;
  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

export interface DogTypeDef {
  /** Folder holding the per-animation JSON + strip PNGs a wild (untamed) dog is drawn with. */
  sprite: string;
  /**
   * Folder holding the same animation set for a tamed dog. Same layout and frame keys as
   * `sprite`; DogSystem picks between the two from `dog.tamed`, so taming changes the art
   * and nothing else.
   */
  tamedSprite: string;
  sounds: DogSounds;
  stats: DogStats;
  /**
   * Exertion pool for this breed, or omit for a dog that never tires — see Stamina.ts. The
   * shared `StaminaConfig` every winded entity declares, so a breed is tuned the same way an
   * enemy type is.
   *
   * The dog spends it on `sprint` below while running a zombie down. Running dry drops it to
   * its ordinary speed and, for `exhaustionDuration`, stops it dead — a panting beat, which is
   * why the value is kept short: the dog is a companion, and a long stall reads as broken.
   */
  stamina?: StaminaConfig;
  /**
   * The chase burst: how much faster this breed runs at a committed target, and what it costs
   * per second. Requires `stamina`. Without both, a chase is the flat `stats.speed` it has
   * always been.
   */
  sprint?: SprintConfig;
}

export const DOG_TYPES: Record<DogType, DogTypeDef> = {
  [DogType.STRAY]: {
    sprite: '/sprites/characters/dog/malinois/',
    tamedSprite: '/sprites/characters/dog/malinois-vest/',
    sounds: {
      biteSound: DOG_BITE_SOUND,
      barkSound: DOG_BARK_SOUND,
      walkSound: DOG_WALK_SOUND,
      whimperSound: DOG_WHIMPER_SOUND,
      barkIntervalRange: [6, 12],
    },
    stats: {
      speed: 1.6,
      run: { speed: 1.6, frameDuration: 1 / 12 },
      walk: { speed: 0.8, frameDuration: 1 / 8 },
      health: 100,
      // Quick: a wounded dog is whole again ~5s after the last hit.
      healthRegenPerSecond: 20,
      healthRegenDelay: 2,
      attackStat: 25,
      attackCooldown: 0.4,
      critChance: 0.2,
      critMultiplier: 1.5,
      enemyDetectionRadius: 6,
      attackReachRadius: 1.25,
      biteGapPx: 1,
      fleeHealthThresholdMultiplier: 6,
      // 24×24 art, so the offsets centre the frame horizontally and sit the hitbox at
      // the dog's feet — same relationship the enemy sheets use.
      hitboxW: 12,
      hitboxH: 10,
      hitboxOffsetX: 6,
      hitboxOffsetY: 13,
    },
    // The stray is a scrappy little thing: ~4s of flat-out pursuit, a 0.6s pant, then it goes
    // again. Deliberately more forgiving than the sprinter zombie's — this one is on the
    // player's side, so gassing out should cost the hunt, not look like a bug.
    stamina: {
      max: 100,
      regenPerSecond: 25,
      regenDelay: 0.5,
      exhaustionDuration: 0.6,
    },
    sprint: { speedMultiplier: 1.35, drainPerSecond: 24 },
  },
};

/** Probability distribution used to pick a type for each spawned wild dog. */
export const DOG_SPAWN_WEIGHTS: { type: DogType; weight: number }[] = [
  { type: DogType.STRAY, weight: 1.0 },
];

/**
 * AI behaviour tuning shared by every dog type — the state machine itself. Per-type
 * numbers live in each DogTypeDef's `stats` block above.
 */
export const DOG_AI_CONFIG = {
  /** Dogs never spawn within this many tiles of the player, in either axis. */
  spawnSafetyRadius: 3,
  /**
   * Route search and following — see `PathingConfig`. The defaults are the dog's own: a stall
   * window of 0.25s with a 4px bar, since at 1.6 tiles/s a window covers only 0.4 tiles and a
   * higher bar would read every honest step as a stall.
   */
  pathing: DEFAULT_PATHING,
  /**
   * A chasing dog releases its target only beyond `enemyDetectionRadius × this`. Without the
   * gap a zombie hovering at the edge of detection was engaged and released every frame — one
   * bark, one A* search and one flipped facing per frame. See `AiShared.withinHysteresis`.
   */
  loseRadiusFactor: 1.5,
  /**
   * The tamed dog's leash, in tiles from the player. It starts running back once farther than
   * `leashOuterTiles` and stops once inside `leashInnerTiles`; its wander targets are kept inside
   * the inner radius too. Two radii rather than one because a single threshold put the dog on
   * the boundary the instant it stopped, where the next wander step took it straight back out —
   * a visible vibration of flipping gait and facing.
   */
  leashOuterTiles: 4,
  leashInnerTiles: 2.5,
  /**
   * Aimless movement between pauses — see `WanderConfig`. A dog ranges farther than a zombie
   * but is pulled back by the leash once tamed, which clamps the target rather than the range.
   */
  wander: {
    legTiles: [1, 3],
    pause: [1, 3],
    speedFactor: [0.4, 0.6],
    skipPauseChance: 0.2,
    personalityWeight: 0.5,
    arrivalTolerance: 1,
    blockedFraction: 0.5,
    targetAttempts: 6,
  } as WanderConfig,
  /** Running from a zombie it can't chew through — see `FleeConfig`. */
  flee: {
    totalDuration: 6,
    speedFactor: 1.3,
    jitterInterval: 0.25,
    jitterMaxAngle: 0.3,
    stuckTimeout: 0.4,
    stuckMinTravel: 1,
    search: DEFAULT_FLEE_SEARCH,
  } as FleeConfig,
  /** Seconds between footstep sounds while a dog is moving. */
  walkSoundInterval: 2.0,
  /** Seconds into the attack animation at which the bite lands. */
  biteWindup: 0.08,
  /**
   * Seconds each bite frame is held. The dog stays in ATTACK until the whole clip has played
   * once (frame count × this), so the clip must fit inside every breed's
   * `stats.attackCooldown` — otherwise the animation, not the cooldown, would set the time
   * between bites and silently cut the dog's damage output. 6 frames × 0.065 = 0.39s, inside
   * the stray's 0.4s.
   */
  attackFrameDuration: 0.065,
  /**
   * Seconds chasing a committed target without landing a bite, with pathfinding having
   * explicitly failed, before the dog gives up and goes back to wandering.
   */
  boredTimeout: 6,
  /**
   * Seconds a chased target may stay out of line of sight before the dog gives up. Long
   * enough to follow a zombie round a corner on its A* path; short enough that one behind a
   * wall isn't chased into that wall. A target with no route to it at all is dropped at once.
   */
  lostSightTimeout: 1.5,
  /**
   * [min, max] tiles from the player a restored tamed dog appears at, on load and on
   * every room change. Close enough to read as "your dog followed you through the door",
   * far enough not to spawn on top of the player.
   */
  tamedSpawnDistanceRange: [0.5, 2] as Range,
  /**
   * Candidate placements tried when restoring a tamed dog. Each is a fresh random angle
   * and distance within the range above; the first one clear of colliders wins. A generous
   * count because a doorway can leave most directions blocked.
   */
  tamedSpawnAttempts: 24,
};

/** Hint text shown next to the resolved use key when an untamed dog is in range. */
export const TAME_HINT_LABEL = 'to tame';
/** Warning shown when the player presses use on a dog without a bone equipped. */
export const TAME_NEEDS_BONE_WARNING = 'Need a bone';

/**
 * How many wild dogs a chunk gets, and the odds it gets any at all.
 * TODO-HUMAN: both are cranked up for dev testing — drop the chance to ~0.15 and the
 * count to 1 for real play.
 */
export const WILD_DOG_SPAWN_CHANCE = 1.0;
export const WILD_DOG_SPAWN_COUNT = 2;
