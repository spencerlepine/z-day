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
export enum DogType {
  STRAY = 'stray',
}

/**
 * TODO-HUMAN: no dog sounds exist in the asset set yet. These are placeholders drawn
 * from the existing NPC/misc banks so the audio hooks are wired and swapping in real
 * barks is a one-line edit here.
 */
// TODO-HUMAN: replace with a real dog bite sfx
const PLACEHOLDER_BITE_SOUND = '/sfx/NPC/beetle/bite-small.wav';
// TODO-HUMAN: replace with a real dog bark sfx (wolfman is noticeably wrong)
const PLACEHOLDER_BARK_SOUND = '/sfx/NPC/misc/wolfman.wav';
// TODO-HUMAN: replace with a real dog whimper sfx
const PLACEHOLDER_WHIMPER_SOUND = '/sfx/NPC/shade/shade3.wav';
// TODO-HUMAN: replace with a real dog footstep sfx
const PLACEHOLDER_WALK_SOUND = '/sfx/misc/footstep-twigs.wav';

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
   * frame (wander is slower, flee faster), so the legs never skate — the same
   * speed-scaled-animation trick PlayerSystem uses. Set this to the chase `speed` so a
   * flat-out chase plays at the authored rate.
   */
  runSpeed: number;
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
   * detection) to close the gap. Phase 2 behaviour.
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
  /** Folder holding the per-animation JSON + strip PNGs. */
  sprite: string;
  sounds: DogSounds;
  stats: DogStats;
}

export const DOG_TYPES: Record<DogType, DogTypeDef> = {
  [DogType.STRAY]: {
    sprite: '/sprites/entities/dog/',
    sounds: {
      biteSound: PLACEHOLDER_BITE_SOUND, // TODO-HUMAN: placeholder sfx
      barkSound: PLACEHOLDER_BARK_SOUND, // TODO-HUMAN: placeholder sfx
      walkSound: PLACEHOLDER_WALK_SOUND, // TODO-HUMAN: placeholder sfx
      whimperSound: PLACEHOLDER_WHIMPER_SOUND, // TODO-HUMAN: placeholder sfx
      barkIntervalRange: [6, 12],
    },
    stats: {
      speed: 1.6,
      runSpeed: 1.6,
      attackStat: 15,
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
};

/**
 * How many wild dogs a chunk gets, and the odds it gets any at all.
 * TODO-HUMAN: both are cranked up for dev testing — drop the chance to ~0.15 and the
 * count to 1 for real play.
 */
export const WILD_DOG_SPAWN_CHANCE = 1.0;
export const WILD_DOG_SPAWN_COUNT = 2;

/**
 * TODO-HUMAN: dev-only. Spawns wild dogs already tamed so Phase 2 follow behaviour can be
 * play-tested before taming (Phase 3) exists. Set to false — taming is the real path to a
 * following dog.
 */
export const DEV_FORCE_TAME_WILD_DOGS = true;
