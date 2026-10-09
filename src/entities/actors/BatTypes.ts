/**
 * BatTypes — bat type definitions, stats, and AI tuning.
 *
 * Bats are the crow's sibling (see CrowTypes.ts, which this file is shaped after): ambient,
 * airborne, never part of combat. The one behavioural difference is **where they come down**: a
 * crow perches on open ground, a bat hangs under a solid — a wall, or a crate — on its south face
 * (`BAT_AI_CONFIG.landing.perchSlides`, `AiShared.flushAgainstSolid`), at least `perchDepthPx` deep.
 *
 * Where they live is the other: only the haunted house and the mines, never an overworld — see
 * `BAT_MAP_PREFIXES`.
 *
 * Art: generated in-repo by `tools/character-sprite-generator` (`models/bat.model`), 16×16 frames
 * with the ground point at (8, 12). The idle sheet is the bat hanging head-down, its feet near the
 * top of the cell; the fly sheet draws it at about the same height, so a take-off needs no hop.
 */
import type { Range, WanderConfig } from './AiConfig';
import { Direction } from '../Direction';

export enum BatType {
  BROWN = 'brown',
}

/** Audio for one bat type. Nullable like every ambient sound set: a silent type is valid. */
export interface BatSounds {
  /** The occasional squeak, hanging or in flight. */
  squeakSound: string | null;
  /** [min, max] seconds between squeaks — re-rolled after each one so a colony doesn't chorus. */
  squeakIntervalRange: Range;
  /** ± fraction of playback rate per squeak, so one sample reads as several bats. */
  squeakPitchVariation: number;
  /** One-shot on a startled take-off, played with a squeak. */
  takeoffSound: string | null;
}

/**
 * Per-bat-type tuning. Radii and distances are in tiles unless the name says `Px`; speeds are
 * tiles per second.
 */
export interface BatStats {
  /** Tiles/second in flight. A wander leg multiplies it by `wander.speedFactor`. */
  flySpeed: number;
  /** Tiles from the player at which a hanging (or landing) bat takes flight. */
  startleRadius: number;
  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

export interface BatTypeDef {
  /** Folder holding the per-animation JSON + strip PNGs. */
  sprite: string;
  /**
   * Where the hanging art's opaque pixels sit across its 16 px cell, as [left, right) per facing —
   * measured from the idle sheet (`left` is `right` mirrored). The profile is drawn left of the
   * hitbox, so on a side wall the sprite is slid by the gap (`BatSystem.perchShiftX`). Regenerate
   * these if the idle art changes.
   */
  hangArtSpanX: Partial<Record<Direction, readonly [number, number]>>;
  /** Px the hanging art rises above the top of the hitbox (from the idle sheet: art starts at y 1, hitbox at 9). */
  hangArtAbovePx: number;
  sounds: BatSounds;
  stats: BatStats;
}

export const BAT_TYPES: Record<BatType, BatTypeDef> = {
  [BatType.BROWN]: {
    sprite: '/sprites/characters/bat/',
    hangArtAbovePx: 8,
    hangArtSpanX: {
      [Direction.DOWN]: [5, 11],
      [Direction.UP]: [5, 11],
      [Direction.RIGHT]: [1, 8],
      [Direction.LEFT]: [8, 15],
    },
    sounds: {
      // Placeholders until the bat has its own voice: the rat's squeak, the crow's wing-flap.
      squeakSound: '/sfx/voice/rat/squeak.ogg',
      squeakIntervalRange: [9, 24],
      squeakPitchVariation: 0.15,
      takeoffSound: '/sfx/voice/crow/wing-flap.ogg',
    },
    stats: {
      flySpeed: 2.4,
      startleRadius: 2.5,
      // The crow's box: under the body's centre column, bottom edge on the ground row. It is
      // what goes flush against the wall, so the hanging sprite draws just off the wall's face.
      hitboxW: 6,
      hitboxH: 4,
      hitboxOffsetX: 5,
      hitboxOffsetY: 9,
    },
  },
};

/** Probability distribution used to pick a type for each spawned bat. */
export const BAT_SPAWN_WEIGHTS: { type: BatType; weight: number }[] = [
  { type: BatType.BROWN, weight: 1 },
];

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`) and file names. */
export enum BatAnim {
  IDLE = 'idle',
  FLY = 'fly',
}

/** Seconds per frame of each sheet, as authored by the generator (idle 6 fps, fly 12 fps). */
export const BAT_ANIMATION_FRAME_DURATION: Record<BatAnim, number> = {
  [BatAnim.IDLE]: 1 / 6,
  [BatAnim.FLY]: 1 / 12,
};

/**
 * AI behaviour tuning shared by every bat type — the crow's state machine, retuned. Per-type
 * numbers live in each BatTypeDef's `stats` block above.
 */
export const BAT_AI_CONFIG = {
  /** Bats never spawn within this many tiles of the player, in either axis. */
  spawnSafetyRadius: 5,
  /**
   * Hanging, then free flight: each leg is a random clear spot `legTiles` away (so it ranges over
   * the room, and circles if there's nowhere in particular to go), chained until `perch` finds a wall.
   * `blockedFraction` and `skipPauseChance` are unread and are here only to satisfy the shared shape.
   */
  wander: {
    legTiles: [5, 12],
    pause: [6, 18],
    /** Each flight rolls its own factor in this range (not kept between flights), so no two legs run at quite the same pace. */
    speedFactor: [0.7, 1.3] as Range,
    /** A free flight's next leg heads within this half-angle (radians) of the way it was going, so it curves rather than doubling back. */
    turnHalfAngle: (100 * Math.PI) / 180,
    skipPauseChance: 0, // unread: a bat's free flights always chain, until `perch` finds it a wall
    personalityWeight: 0.5,
    arrivalTolerance: 1,
    blockedFraction: 0,
    targetAttempts: 16,
  } as WanderConfig & { turnHalfAngle: number },
  /**
   * The sideways weave of a flight: its path swings off the straight line like a sine wave, peaking mid-
   * flight and dying away at both ends (so it leaves and arrives on the line), and the facing follows the
   * swings. Rolled per flight. A startled bat flies straight. Keep it under a tile or two: where a swing
   * would hit a wall the bat flies the line instead.
   */
  weave: {
    amplitudePx: [8, 26] as Range,
    cycles: [1, 2.5] as Range,
  },
  /**
   * A bat in the air flies free — random clear spots, leg after leg, circling if it must — and every
   * `searchSeconds` looks for a wall to hang from. It takes the first it finds; if none, it flies on.
   */
  perch: {
    searchSeconds: 8,
    /** [min, max] tiles from the bat to the wall it may head for. */
    legTiles: [1, 14] as Range,
    attempts: 24,
    /** Seconds a free flight with nowhere to go waits before looking again. */
    repickSeconds: 0.25,
  },
  /** The escape flight when startled. */
  flee: {
    /** [min, max] tiles from where it took off to where it lands. */
    legTiles: [6, 12] as Range,
    /** Half-angle (radians) of the cone around "straight away from the player" it aims in. */
    coneHalfAngle: (70 * Math.PI) / 180,
    /** Multiplier on `flySpeed` — a startled bat bolts. */
    speedFactor: 1.2,
    /** Samples tried in the cone before widening to any direction, then giving up and staying put. */
    targetAttempts: 24,
  },
  /** Where a bat is allowed to come down. */
  landing: {
    /** Tiles beyond its own startle radius a roost must be from the player. */
    playerClearanceTiles: 2,
    /**
     * Tiles a sampled spot may be slid, in any of the four directions, to come flush against a
     * solid. A spot with nothing that close isn't a roost. More reach finds a wall more often
     * on open ground, at the cost of a less even spread of roosts.
     */
    perchReachTiles: 3,
    /**
     * Which way a spot may be slid to find its wall, as [dx, dy] (y-down): only up the screen, so a
     * bat hangs under a wall on its south face. Side walls looked wrong (the hanging pose is front-on),
     * and a wall's north face faces away from the camera. Add [1, 0] / [-1, 0] for west / east faces.
     */
    perchSlides: [[0, -1]] as readonly (readonly [number, number])[],
    /** The wall above a bat's hitbox must be at least this many px deep, so it never hangs from a wall's last pixel. */
    perchDepthPx: 8,
    /**
     * How far up the wall face a bat hangs, as a fraction of the room the wall has above its art (the
     * wall's depth less `hangArtAbovePx`): 0 along the bottom edge, 1 against the top. Visual only.
     * 0.65 is the upper-middle.
     */
    hangHeightFraction: 0.65,
    /**
     * The visible wall face a bat hangs on, in px, from the bottom of the wall's collider up. The
     * collider also covers the ceiling cap above the face (a wall is 1 or 2+ tiles deep in the map,
     * the same face either way), so the wall's depth is measured no higher than this: a bat is
     * drawn within the face, never on the ceiling. Measured from the haunted house's brick wall.
     */
    wallFacePx: 24,
  },
  /** How it rises and falls — purely visual: the hitbox stays on the ground point below. */
  flight: {
    /** Extra sprite lift (px) at cruise, on top of the lift drawn into the fly sheet. */
    cruiseAltitudePx: 8,
    /** Climb rate (px/s) after take-off. */
    climbPxPerSecond: 34,
    /** Tiles before a roost at which the descent begins. */
    descentTiles: 1.5,
    /** Below this lift (px) the shadow is hidden. */
    shadowMinAltitudePx: 0.5,
  },
};

/** Odds an eligible map gets bats at all, and how many it gets if it does. */
export const BAT_SPAWN_CHANCE = 0.6;
export const BAT_SPAWN_COUNT: Range = [2, 4];

/**
 * The only maps bats live on, by chunk id prefix: the haunted house (`012-001…`, its crypt and
 * catacombs included), the Old Mine (`004-004…`) and Vesper Mine's underground rooms (`013-…`; the
 * `013_overworld` doesn't match). Underground and indoors only — never an overworld. To add a place,
 * add its prefix.
 */
export const BAT_MAP_PREFIXES: readonly string[] = ['012-001', '004-004', '013-'];

/** Whether bats may spawn on a map: at any hour, on the maps listed in `BAT_MAP_PREFIXES`. */
export function batsCanSpawnOn(chunk: { id: string }): boolean {
  return BAT_MAP_PREFIXES.some((prefix) => chunk.id.startsWith(prefix));
}
