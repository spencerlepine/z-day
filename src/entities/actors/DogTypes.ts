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
  barkIntervalRange: [number, number];
}

/**
 * Per-dog-type movement, perception, and combat tuning. Radii and distances are in
 * tiles unless the name says `Px`; `speed` is tiles per second.
 */
export interface DogStats {
  /** Tiles/second while chasing. Slightly above the player's base speed so it keeps up. */
  speed: number;
  /**
   * Tiles/second the run animation's frame cadence is authored against. The run frames
   * are played faster or slower in proportion to the dog's *actual* ground speed that
   * frame (flee is faster, a sprint faster still), so the legs never skate — the same
   * speed-scaled-animation trick PlayerSystem uses. Set this to the chase `speed` so a
   * flat-out chase plays at the authored rate.
   */
  runSpeed: number;
  /**
   * Seconds each run frame is held at `runSpeed` — the base the speed scaling above is applied
   * to. Matches the 12fps the Malinois gallop is authored at (8 frames per facing), rather than
   * the global FRAME_DURATION, which would play the stride a sixth slow.
   */
  runFrameDuration: number;
  /**
   * Tiles/second the walk animation's cadence is authored against — the pace of a wander leg
   * (`speed × wanderSpeedFactor`). Same speed scaling as `runSpeed`, applied to the walk.
   */
  walkSpeed: number;
  /** Seconds each walk frame is held at `walkSpeed`. Matches the walk's authored 8fps. */
  walkFrameDuration: number;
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
  /** Tiles — the dog must be this close to bite. */
  attackReachRadius: number;
  /**
   * Pixels short of the target's exact centre the dog parks. Without it the two
   * sprites converge on the same point and visually merge.
   */
  biteStandoffPx: number;
  /** Max tiles from its current position the dog picks as a wander target. */
  wanderRadius: number;
  /**
   * Tiles from the player beyond which a tamed dog abandons wandering (and enemy
   * detection) to close the gap.
   */
  maxPreferredTileDistanceFromPlayer: number;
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
      runSpeed: 1.6,
      runFrameDuration: 1 / 12,
      walkSpeed: 0.8,
      walkFrameDuration: 1 / 8,
      health: 100,
      // Quick: a wounded dog is whole again ~5s after the last hit.
      healthRegenPerSecond: 20,
      healthRegenDelay: 2,
      attackStat: 25,
      attackCooldown: 0.4,
      critChance: 0.2,
      critMultiplier: 1.5,
      enemyDetectionRadius: 6,
      attackReachRadius: 1.0,
      biteStandoffPx: 3,
      wanderRadius: 3,
      maxPreferredTileDistanceFromPlayer: 4,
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
  /** Seconds between A* path recalculations while chasing or returning. */
  pathRecalcInterval: 0.5,
  /** Wander movement is this fraction of the dog's chase speed. */
  wanderSpeedFactor: 0.5,
  /** Speed multiplier applied while fleeing. */
  fleeSpeedFactor: 1.3,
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
  /** Total seconds a dog stays in FLEE before returning to wander. */
  fleeTotalDuration: 6,
  /** How often (seconds) a fleeing dog re-rolls its jitter deflection. */
  fleeJitterInterval: 0.25,
  /** Max angle (radians) the flee jitter can deflect from the path direction. */
  fleeJitterMaxAngle: 0.3,
  /** Seconds of no meaningful movement before a fleeing dog re-targets. */
  fleeStuckTimeout: 0.4,
  /** Min pixels of travel per stuck-check window to count as progress. */
  fleeStuckMinTravel: 1,
  /**
   * Seconds per stuck-check window while chasing or returning to the player. A dog that
   * covers less than `pathStuckMinTravel` in one window is taken to be wedged (on the player,
   * or a corner its route clipped) and re-paths at once, instead of waiting out
   * `pathRecalcInterval` against the obstacle.
   */
  pathStuckTimeout: 0.25,
  /**
   * Min pixels of travel per `pathStuckTimeout` window to count as progress. A fraction of a
   * tile rather than a full one: at the stray's 1.6 tiles/s a 0.25s window covers only 0.4
   * tiles, so a higher bar would read every honest step as a stall.
   */
  pathStuckMinTravel: 4,
  /**
   * A wander step that moves the dog less than this fraction of the distance it tried to cover
   * means it walked into something — a wall, a chest, the player — and the leg ends there in an
   * ordinary pause. Per frame and immediate: a wandering dog has no reason to push against
   * anything, and sliding along a wall still covers ground, so a windowed "has it moved" check
   * let it run against one indefinitely.
   */
  wanderBlockedFraction: 0.5,
  /** Random wander targets tried per leg before settling for one that isn't clear. */
  wanderTargetAttempts: 6,
  /** Tolerance (px) for considering a wander target reached. */
  wanderArrivalTolerance: 1,
  /** Tolerance (px) for considering a path waypoint reached. */
  waypointArrivalTolerance: 2,
  /** [min, max] seconds a dog pauses (idle animation) between wander legs. */
  wanderPauseDuration: [1, 3] as [number, number],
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
  tamedSpawnDistanceRange: [0.5, 2] as [number, number],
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
