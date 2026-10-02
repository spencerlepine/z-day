/**
 * RodentTypes — rodent type definitions, stats, and AI tuning.
 *
 * Rodents are ambient life: they scurry around a map, startle away from the player, and
 * do nothing else. They are **not** part of combat in either direction — see Rodent.ts.
 *
 * Shaped after DogTypes.ts (per-type art/audio/stat blocks in RODENT_TYPES, state-machine
 * timings shared by every type in RODENT_AI_CONFIG), minus everything combat-related:
 * no attack stat, no detection of enemies, no taming, no persistence.
 *
 * Art: "Rodents (Rat Rework)" by Tuomo Untinen (Reemax) & Jordan Irwin (AntumDeluge),
 * CC BY 3.0 — https://opengameart.org/node/82869. The source is 32×32; the shipped sheets are
 * re-laid-out from `.dev/assets/rodent-1.0/` into this codebase's row order (down / right /
 * up, no left row) and **downscaled to 10×10 frames**, which puts a rat's body at roughly
 * 9×6 px — vermin you'd step over, against the player's 16×16. At source size it drew as big
 * as the player, and at 8×8 it stopped reading as a rodent at all. Scaling has to happen in
 * the asset, not at runtime:
 * `applyDirectionalMirror` rewrites `sprite.scale.x` every frame, so a scale set on the
 * sprite is clobbered.
 */
import {
  DEFAULT_FLEE_SEARCH,
  DEFAULT_PATHING,
  type FleeConfig,
  type GaitConfig,
  type Range,
  type WanderConfig,
} from './AiConfig';

export enum RodentType {
  RAT = 'rat',
  MOUSE = 'mouse',
}

/**
 * Audio for one rodent type. Every field is nullable because a silent rodent is a valid
 * rodent — and today they all are.
 *
 * TODO-HUMAN-ADD-SFX: there is no rodent audio in the project yet. A squeak and a
 * scampering footstep would each be a one-line edit here; until then both are `null`, which
 * the sound helpers already treat as "this type is silent" rather than as an error. Do NOT
 * point these at a path that doesn't exist — the asset-usage test fails the build on a
 * dangling `/sfx/...` reference.
 */
export interface RodentSounds {
  /** The occasional idle "peep". */
  peepSound: string | null;
  /** Footsteps while moving. */
  walkSound: string | null;
  /** One-shot when the rodent startles and bolts. */
  scurrySound: string | null;
  /** [min, max] seconds between idle peeps — re-rolled after each one so a nest doesn't chorus. */
  peepIntervalRange: Range;
}

/**
 * Per-rodent-type movement and perception tuning. Radii and distances are in tiles unless
 * the name says `Px`; `speed` is tiles per second.
 */
export interface RodentStats {
  /** Tiles/second while wandering. Scurrying multiplies this by `flee.speedFactor`. */
  speed: number;
  /**
   * How the run sheet was authored — the frames are played in proportion to actual ground
   * speed, so a wander doesn't skate and a scurry doesn't moonwalk. `speed` is the wander
   * `speed`, so an ordinary wander plays at the authored rate. See `GaitConfig`.
   */
  run: GaitConfig;
  /** Tiles from the player at which the rodent bolts. Its whole "perception". */
  startleRadius: number;
  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

export interface RodentTypeDef {
  /** Folder holding the per-animation JSON + strip PNGs. */
  sprite: string;
  sounds: RodentSounds;
  stats: RodentStats;
}

/**
 * Silence, shared by both types. Named rather than repeated so wiring real audio in is one
 * edit for every rodent — see the TODO on RodentSounds.
 */
const SILENT_RODENT_SOUNDS: RodentSounds = {
  peepSound: null,
  walkSound: null,
  scurrySound: null,
  peepIntervalRange: [5, 14],
};

/** Seconds per run frame at the authored speed — the global 10fps the rodent strips were laid out at. */
const RODENT_RUN_FRAME_DURATION = 0.1;

export const RODENT_TYPES: Record<RodentType, RodentTypeDef> = {
  [RodentType.RAT]: {
    sprite: '/sprites/characters/rodent/rat/',
    sounds: SILENT_RODENT_SOUNDS,
    stats: {
      speed: 2.0,
      run: { speed: 2.0, frameDuration: RODENT_RUN_FRAME_DURATION },
      startleRadius: 2.5,
      // 10×10 art whose body sits low in the frame, so the offsets centre
      // the box horizontally and park it under the rodent — the same relationship the dog and
      // enemy sheets use. The box hugs the visible body rather than the frame: a rodent is
      // the smallest thing in the game on purpose, and it only ever collides with walls.
      hitboxW: 8,
      hitboxH: 5,
      hitboxOffsetX: 1,
      hitboxOffsetY: 5,
    },
  },
  // The mouse is the twitchier of the two: smaller box, quicker, spooks from farther off.
  [RodentType.MOUSE]: {
    sprite: '/sprites/characters/rodent/mouse/',
    sounds: SILENT_RODENT_SOUNDS,
    stats: {
      speed: 2.4,
      run: { speed: 2.4, frameDuration: RODENT_RUN_FRAME_DURATION },
      startleRadius: 3.5,
      hitboxW: 6,
      hitboxH: 4,
      hitboxOffsetX: 2,
      hitboxOffsetY: 6,
    },
  },
};

/** Probability distribution used to pick a type for each spawned rodent. */
export const RODENT_SPAWN_WEIGHTS: { type: RodentType; weight: number }[] = [
  { type: RodentType.RAT, weight: 0.5 },
  { type: RodentType.MOUSE, weight: 0.5 },
];

/**
 * AI behaviour tuning shared by every rodent type — the state machine itself. Per-type
 * numbers live in each RodentTypeDef's `stats` block above.
 */
export const RODENT_AI_CONFIG = {
  /** Rodents never spawn within this many tiles of the player, in either axis. */
  spawnSafetyRadius: 4,
  /**
   * Escape-route search gating — see `PathingConfig`. A rodent only ever paths while scurrying,
   * so the stall window here is unused; the scurry's own `flee.stuckTimeout` applies instead.
   */
  pathing: DEFAULT_PATHING,
  /**
   * Aimless movement between freezes — see `WanderConfig`. Twitchy: short quick legs with a
   * wide pause range, and a fair chance of two legs back to back.
   */
  wander: {
    legTiles: [0.5, 3.5],
    pause: [0.4, 2.5],
    speedFactor: [0.8, 1.2],
    skipPauseChance: 0.25,
    personalityWeight: 0.5,
    arrivalTolerance: 1,
    blockedFraction: 0.5,
    targetAttempts: 6,
  } as WanderConfig,
  /**
   * SCURRY is the rodent's flee — see `FleeConfig`. Twice its wander speed and a short burst:
   * a rodent bolts and is gone, it doesn't run laps.
   */
  flee: {
    totalDuration: 2.5,
    speedFactor: 2.0,
    jitterInterval: 0.2,
    jitterMaxAngle: 0.35,
    stuckTimeout: 0.3,
    stuckMinTravel: 1,
    search: DEFAULT_FLEE_SEARCH,
  } as FleeConfig,
  /** Seconds between footstep sounds while a rodent is moving. */
  walkSoundInterval: 0.6,
};

/** Odds a map gets rodents at all, and how many it gets if it does. */
export const RODENT_SPAWN_CHANCE = 0.8;
export const RODENT_SPAWN_COUNT = 3;
