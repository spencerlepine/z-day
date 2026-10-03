/**
 * CrowTypes — crow type definitions, stats, and AI tuning.
 *
 * Crows are ambient life like the rodents (see RodentTypes.ts, which this file is shaped
 * after): they perch, caw, flap off to somewhere else, and take flight when the player comes
 * close. They are **not** part of combat in either direction — see Crow.ts.
 *
 * What makes them more than a rodent with a new sheet is that they **fly**: an airborne crow
 * passes over walls, water and crates, so it never paths and can never be wedged. The ground
 * rules apply only where it touches down — see `CROW_AI_CONFIG.landing` and
 * `AiShared.pickLandingSpot`.
 *
 * Art: generated in-repo by `tools/sprite-generator` (`models/crow.model`), 16×16 frames with
 * the ground point at (8, 12). A perched crow is ~9×7 px — smaller than the rat, by design.
 * The fly sheet has the bird ~3 px off the ground already; `flight.cruiseAltitudePx` is lift
 * on top of that.
 */
import type { Range, WanderConfig } from './AiConfig';

export enum CrowType {
  CARRION = 'carrion',
}

/**
 * Audio for one crow type. Nullable like every ambient sound set: a silent type is valid.
 *
 * TODO-HUMAN-ADD-SFX: both files are synthesized placeholders (a harsh two-note "kraa-kraa"
 * and a burst of noise whumps), not recordings. Replacing either is a file swap.
 */
export interface CrowSounds {
  /** The occasional caw, perched or in flight. */
  cawSound: string | null;
  /** [min, max] seconds between caws — re-rolled after each one so a murder doesn't chorus. */
  cawIntervalRange: Range;
  /** ± fraction of playback rate per caw, so one sample reads as several birds. */
  cawPitchVariation: number;
  /** One-shot on a startled take-off, played with a caw. */
  takeoffSound: string | null;
}

/**
 * Per-crow-type tuning. Radii and distances are in tiles unless the name says `Px`; speeds
 * are tiles per second.
 */
export interface CrowStats {
  /** Tiles/second in flight. A wander leg multiplies it by `wander.speedFactor`. */
  flySpeed: number;
  /** Tiles from the player at which a perched (or landing) crow takes flight. */
  startleRadius: number;
  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

export interface CrowTypeDef {
  /** Folder holding the per-animation JSON + strip PNGs. */
  sprite: string;
  sounds: CrowSounds;
  stats: CrowStats;
}

export const CROW_TYPES: Record<CrowType, CrowTypeDef> = {
  [CrowType.CARRION]: {
    sprite: '/sprites/characters/crow/',
    sounds: {
      cawSound: '/sfx/voice/crow/caw.wav',
      cawIntervalRange: [7, 20],
      cawPitchVariation: 0.08,
      takeoffSound: '/sfx/voice/crow/wing-flap.wav',
    },
    stats: {
      flySpeed: 3.2,
      startleRadius: 3,
      // The perched bird spans roughly x 3–11, y 7–13 of its 16×16 cell; the box sits under
      // its body with the bottom edge on the ground row, centred on the anchor column (8).
      hitboxW: 6,
      hitboxH: 4,
      hitboxOffsetX: 5,
      hitboxOffsetY: 9,
    },
  },
};

/** Probability distribution used to pick a type for each spawned crow. */
export const CROW_SPAWN_WEIGHTS: { type: CrowType; weight: number }[] = [
  { type: CrowType.CARRION, weight: 1 },
];

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`) and file names. */
export enum CrowAnim {
  IDLE = 'idle',
  FLY = 'fly',
}

/**
 * Seconds per frame of each sheet, as authored by the generator (idle 6 fps, fly 12 fps).
 * Flight doesn't speed-scale its cadence the way a walk does — wings beat at their own rate.
 */
export const CROW_ANIMATION_FRAME_DURATION: Record<CrowAnim, number> = {
  [CrowAnim.IDLE]: 1 / 6,
  [CrowAnim.FLY]: 1 / 12,
};

/**
 * AI behaviour tuning shared by every crow type — the state machine itself. Per-type
 * numbers live in each CrowTypeDef's `stats` block above.
 */
export const CROW_AI_CONFIG = {
  /** Crows never spawn within this many tiles of the player, in either axis. */
  spawnSafetyRadius: 5,
  /**
   * Perching and short flights. A "leg" is one flight to a landing spot; `pause` is how long
   * it then sits. `skipPauseChance` is the chance a leg doesn't land at all but flies straight
   * on into another, which is what makes a crow circle about rather than hop spot to spot.
   * Long sits on purpose: a crow that never settles reads as agitated, not ambient.
   *
   * `blockedFraction` is unread — nothing blocks a flyer — and is here only to satisfy the
   * shared shape.
   */
  wander: {
    legTiles: [3, 9],
    pause: [4, 14],
    speedFactor: [0.85, 1.1],
    skipPauseChance: 0.35,
    personalityWeight: 0.5,
    arrivalTolerance: 1,
    blockedFraction: 0,
    targetAttempts: 12,
  } as WanderConfig,
  /** The escape flight when startled. */
  flee: {
    /** [min, max] tiles from where it took off to where it lands. */
    legTiles: [7, 13] as Range,
    /** Half-angle (radians) of the cone around "straight away from the player" it aims in. */
    coneHalfAngle: (70 * Math.PI) / 180,
    /** Multiplier on `flySpeed` — 1: a startled crow flies off at its ordinary pace. */
    speedFactor: 1,
    /** Samples tried in the cone before widening to any direction, then giving up and leaving. */
    targetAttempts: 16,
    /**
     * Chance a startle sends the crow off the map for good rather than to another perch. A
     * map's crows thin out the more the player harries them; the next visit re-rolls them.
     */
    leaveChance: 0.2,
  },
  /** Where a crow is allowed to come down. */
  landing: {
    /**
     * Tiles beyond its own startle radius a landing spot must be from the player, so a crow
     * doesn't settle beside them and bolt again the moment it touches down.
     */
    playerClearanceTiles: 2,
  },
  /** How it rises and falls — purely visual: the hitbox stays on the ground point below. */
  flight: {
    /** Extra sprite lift (px) at cruise, on top of the lift drawn into the fly sheet. */
    cruiseAltitudePx: 9,
    /** Climb rate (px/s) after take-off. */
    climbPxPerSecond: 30,
    /** Tiles before a landing spot at which the descent begins. */
    descentTiles: 1.5,
    /** Below this lift (px) the shadow is hidden — the bird is as good as on the ground. */
    shadowMinAltitudePx: 0.5,
  },
  /** Leaving the map: removed once off-camera, or after this many seconds whatever happens. */
  departMaxSeconds: 12,
};

/** Odds an outdoor map gets crows at all, and how many it gets if it does. Never indoors. */
export const CROW_SPAWN_CHANCE = 0.75;
export const CROW_SPAWN_COUNT: Range = [2, 4];
