/**
 * DeerTypes — deer type definitions, stats, and AI tuning.
 *
 * Deer are wildlife: shaped after RodentTypes.ts (wander, startle away from the player, nothing
 * else) with one difference that runs through everything — **a deer can be killed**. It has
 * health, takes any player damage through `DeerSystem.damageDeer`, plays a death sheet and drops
 * loot. It still never fights back, never reacts to zombies, and nothing hostile targets it.
 *
 * Art: generated in-repo by `tools/character-sprite-generator` (`models/deer-{doe,buck,fawn}.model`),
 * 32×32 frames with the ground point at (16, 26) and **eight-way** rows (`down`, `right`, `up`,
 * `down_right`, `up_right`; the left facings mirror). The doe is life-size beside the dog
 * (~19 px nose to tail side-on), the buck the same plus antlers, the fawn ~12 px long.
 */
import { DeathAnimationKind, type DeathAnimationSet } from '../DeathAnimation';
import { ItemId } from '../items/ItemId';
import type { LootTableEntry } from '../items/Rarity';
import {
  DEFAULT_PATHING,
  type FleeConfig,
  type FleeSearchConfig,
  type GaitConfig,
  type Range,
  type WanderConfig,
} from './AiConfig';

export enum DeerType {
  DOE = 'doe',
  BUCK = 'buck',
  FAWN = 'fawn',
}

/** Audio for one deer type. Nullable like every ambient sound set: a silent type is valid. */
export interface DeerSounds {
  /** The occasional bleat while undisturbed. */
  bleatSound: string | null;
  /** [min, max] seconds between bleats — re-rolled after each one so a herd doesn't chorus. */
  bleatIntervalRange: Range;
  /** The alarm snort on a startle. */
  snortSound: string | null;
  /** Hoof thumps, once as it bolts. */
  hoovesSound: string | null;
  /** On every hit that doesn't kill. */
  hurtSound: string | null;
  deathSound: string | null;
}

/**
 * Per-deer-type tuning. Radii and distances are in tiles unless the name says `Px`; speeds are
 * tiles per second.
 */
export interface DeerStats {
  /** Wander pace. A leg multiplies it by `wander.speedFactor`. */
  speed: number;
  /** Bolting pace. */
  runSpeed: number;
  /** How the walk and run sheets were authored — see `GaitConfig`. */
  walk: GaitConfig;
  run: GaitConfig;
  /** Tiles from the player at which the deer bolts. */
  startleRadius: number;
  maxHealth: number;
  /**
   * Cell row of the art's visual middle, averaged over the facings — the hitbox is only the
   * feet, so the aim reticle is drawn here instead of at its centre.
   */
  spriteCenterY: number;
  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

export interface DeerTypeDef {
  /** Folder holding the per-animation JSON + sheet PNGs. */
  sprite: string;
  sounds: DeerSounds;
  stats: DeerStats;
  /** Rolled like an enemy's (`resolveLootTable`): 1..maxDrops rolls against the table. */
  lootTable: LootTableEntry[];
  /** 0..1 chance the loot roll happens at all, like an enemy's `dropChance`. */
  dropChance: number;
  maxDrops: number;
  deathAnimations: DeathAnimationSet;
}

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`) and file names. */
export enum DeerAnim {
  IDLE = 'idle',
  WALK = 'walk',
  RUN = 'run',
  /** Grazing: a looping idle variant that ends head-up, so a startle can cut straight to `run`. */
  EAT = 'eat',
  /** Plays once and ends on an empty frame — `DeathAnimationSystem` owns it. */
  DEATH = 'death',
}

/** Seconds per frame of each sheet, as authored by the generator. */
export const DEER_ANIMATION_FRAME_DURATION: Record<DeerAnim, number> = {
  [DeerAnim.IDLE]: 1 / 6,
  [DeerAnim.WALK]: 1 / 8,
  [DeerAnim.RUN]: 1 / 12,
  [DeerAnim.EAT]: 1 / 6,
  [DeerAnim.DEATH]: 1 / 10,
};

const DEER_SOUNDS: DeerSounds = {
  bleatSound: '/sfx/voice/deer/bleat.ogg',
  bleatIntervalRange: [14, 40],
  snortSound: '/sfx/voice/deer/snort.ogg',
  hoovesSound: '/sfx/voice/deer/hooves.ogg',
  hurtSound: '/sfx/voice/deer/distress.ogg',
  deathSound: '/sfx/voice/deer/distress.ogg',
};

const DEER_LOOT: LootTableEntry[] = [ItemId.RAW_MEAT];
/** Chance a killed deer drops anything from `DEER_LOOT` at all. */
const DEER_DROP_CHANCE = 0.5;

/** `groundRowPx` is the hitbox bottom in the cell (`hitboxOffsetY + hitboxH`), where the feet stand. */
function deathAnimationsFor(folder: string, groundRowPx: number): DeathAnimationSet {
  return {
    [DeathAnimationKind.DEFAULT]: {
      atlas: `${folder}${DeerAnim.DEATH}.json`,
      animation: DeerAnim.DEATH,
      frameDuration: DEER_ANIMATION_FRAME_DURATION[DeerAnim.DEATH],
      groundRowPx,
    },
  };
}

const DOE_SPRITE = '/sprites/characters/deer/doe/';
const BUCK_SPRITE = '/sprites/characters/deer/buck/';
const FAWN_SPRITE = '/sprites/characters/deer/fawn/';

export const DEER_TYPES: Record<DeerType, DeerTypeDef> = {
  [DeerType.DOE]: {
    sprite: DOE_SPRITE,
    sounds: DEER_SOUNDS,
    stats: {
      speed: 0.7,
      runSpeed: 4,
      walk: { speed: 0.7, frameDuration: DEER_ANIMATION_FRAME_DURATION[DeerAnim.WALK] },
      run: { speed: 4, frameDuration: DEER_ANIMATION_FRAME_DURATION[DeerAnim.RUN] },
      startleRadius: 5,
      maxHealth: 60,
      spriteCenterY: 19,
      // The idle art spans x 11–21 head-on and x 7–27 side-on, feet on row ~28 of the 32×32
      // cell. The box sits under the body, centred on the anchor column (16).
      hitboxW: 12,
      hitboxH: 8,
      hitboxOffsetX: 10,
      hitboxOffsetY: 20,
    },
    lootTable: DEER_LOOT,
    dropChance: DEER_DROP_CHANCE,
    maxDrops: 2,
    deathAnimations: deathAnimationsFor(DOE_SPRITE, 28),
  },
  // The buck is the doe's body under antlers: a little tougher, a little bolder.
  [DeerType.BUCK]: {
    sprite: BUCK_SPRITE,
    sounds: DEER_SOUNDS,
    stats: {
      speed: 0.7,
      runSpeed: 4,
      walk: { speed: 0.7, frameDuration: DEER_ANIMATION_FRAME_DURATION[DeerAnim.WALK] },
      run: { speed: 4, frameDuration: DEER_ANIMATION_FRAME_DURATION[DeerAnim.RUN] },
      startleRadius: 4.5,
      maxHealth: 80,
      spriteCenterY: 18,
      hitboxW: 12,
      hitboxH: 8,
      hitboxOffsetX: 10,
      hitboxOffsetY: 20,
    },
    lootTable: DEER_LOOT,
    dropChance: DEER_DROP_CHANCE,
    maxDrops: 3,
    deathAnimations: deathAnimationsFor(BUCK_SPRITE, 28),
  },
  // The fawn spans x 12–20 head-on and x 10–24 side-on, feet on row ~28: a smaller box, a
  // shorter stride, and it spooks from farther off.
  [DeerType.FAWN]: {
    sprite: FAWN_SPRITE,
    sounds: DEER_SOUNDS,
    stats: {
      speed: 0.6,
      runSpeed: 3.6,
      walk: { speed: 0.6, frameDuration: DEER_ANIMATION_FRAME_DURATION[DeerAnim.WALK] },
      run: { speed: 3.6, frameDuration: DEER_ANIMATION_FRAME_DURATION[DeerAnim.RUN] },
      startleRadius: 5.5,
      maxHealth: 30,
      spriteCenterY: 21,
      hitboxW: 8,
      hitboxH: 6,
      hitboxOffsetX: 12,
      hitboxOffsetY: 22,
    },
    lootTable: DEER_LOOT,
    dropChance: DEER_DROP_CHANCE,
    maxDrops: 1,
    deathAnimations: deathAnimationsFor(FAWN_SPRITE, 28),
  },
};

/**
 * Who leads a herd — the first deer rolled. Never a fawn: a fawn only joins a herd that
 * already has a doe (`DEER_FOLLOWER_WEIGHTS`).
 */
export const DEER_LEADER_WEIGHTS: { type: DeerType; weight: number }[] = [
  { type: DeerType.DOE, weight: 0.7 },
  { type: DeerType.BUCK, weight: 0.3 },
];

/** The rest of a herd. FAWN is only on offer once the herd has a doe. */
export const DEER_FOLLOWER_WEIGHTS: { type: DeerType; weight: number }[] = [
  { type: DeerType.DOE, weight: 0.45 },
  { type: DeerType.BUCK, weight: 0.15 },
  { type: DeerType.FAWN, weight: 0.4 },
];

/**
 * The escape search — the shared shape, farther and wider than the default: a deer bolts well
 * clear and to any side that is open, not just straight away.
 */
const DEER_FLEE_SEARCH: FleeSearchConfig = {
  distanceTiles: 11,
  coneHalfAngle: (130 * Math.PI) / 180 / 2,
  angleSamples: [0, 0.5, -0.5, 0.25, -0.25, 0.85, -0.85, 1, -1],
  distanceFallbacks: [1, 0.7, 0.45],
};

/**
 * AI behaviour tuning shared by every deer type — the state machine itself. Per-type numbers
 * live in each DeerTypeDef's `stats` block above.
 */
export const DEER_AI_CONFIG = {
  /** Deer never spawn within this many tiles of the player, in either axis. */
  spawnSafetyRadius: 8,
  pathing: DEFAULT_PATHING,
  /**
   * Slow ambling legs with long pauses — a deer mostly stands and grazes. A leg is walked, not
   * run: the walk sheet is the wander gait.
   */
  wander: {
    legTiles: [1, 4],
    pause: [3, 9],
    speedFactor: [0.85, 1.15],
    skipPauseChance: 0.15,
    personalityWeight: 0.5,
    arrivalTolerance: 1,
    blockedFraction: 0.5,
    targetAttempts: 8,
  } as WanderConfig,
  /** Chance a wander pause is spent grazing (`eat`) rather than standing alert (`idle`). */
  grazeChance: 0.6,
  /**
   * The bolt — see `FleeConfig`. `speedFactor` is on `stats.runSpeed`; the run is a committed
   * gallop to a spot well clear, then a fresh wander.
   */
  flee: {
    totalDuration: 4,
    speedFactor: 1,
    jitterInterval: 0.35,
    jitterMaxAngle: 0.2,
    stuckTimeout: 0.3,
    stuckMinTravel: 2,
    search: DEER_FLEE_SEARCH,
  } as FleeConfig,
  /**
   * Tried when `flee.search` finds nothing — a deer with its back to a wall. Every direction,
   * the player's side included: a cornered deer breaks past the threat rather than freezing.
   */
  corneredSearch: {
    distanceTiles: 8,
    coneHalfAngle: Math.PI,
    angleSamples: [0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1],
    distanceFallbacks: [1, 0.6, 0.35],
  } as FleeSearchConfig,
  /** Seconds between footstep sounds while moving (no footstep sound today). */
  walkSoundInterval: 0.4,
};

/** Herd placement: members spawn within `spreadTiles` of the leader. */
export const DEER_HERD = {
  size: [1, 3] as Range,
  spreadTiles: 4,
};

/** Odds a map with forest gets a herd at all. Only ever on forest floor, never indoors. */
export const DEER_SPAWN_CHANCE = 0.6;
