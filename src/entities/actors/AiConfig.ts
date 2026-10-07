/**
 * AiConfig — the tuning *shapes* every self-directed NPC shares, and the one place their
 * default numbers live.
 *
 * `ENEMY_AI_CONFIG`, `DOG_AI_CONFIG` and `RODENT_AI_CONFIG` each hold one instance of these
 * blocks; the mechanics in `systems/actors/AiShared.ts` import only the *types*. That split
 * is what keeps tuning numbers in `entities/` (AGENTS.md: "tuning numbers belong beside the
 * thing they tune") while the code that reads them stays shared — before this file the flee
 * search constants sat in `AiShared.ts` and the flee / wander timings were declared three
 * times with near-identical values, one copy per system, drifting.
 *
 * Nothing here decides behaviour. A `FleeConfig` says how far and how fast; *when* to flee is
 * the owning system's state machine.
 */
import { DEFAULT_MAX_EXPANSIONS } from '../../components/Pathfinding';
import { simRandom } from '../../Rng';

/** An inclusive `[min, max]` pair, the shape every jittered timing in the AI configs takes. */
export type Range = readonly [number, number];

/** A uniform roll inside a `Range`. Replaces a dozen `min + Math.random() * (max - min)`. */
export function randomInRange([min, max]: Range): number {
  return min + simRandom() * (max - min);
}

/**
 * A roll inside a `Range` pulled toward one end by an instance's fixed personality.
 *
 * `seed` is the instance's 0..1 disposition (`AiActor.wanderSeed`, rolled once at spawn) and
 * `weight` how much of the result it decides: at 0 the roll is plain `randomInRange`, at 1 the
 * instance always lands on the same point of the range. In between, two shamblers given the
 * same config still read as different animals — one lazy, one restless — without either being
 * predictable. The random half is triangular rather than uniform, so the middle of the range is
 * the common case and the extremes are occasional.
 */
export function rollWithPersonality([min, max]: Range, seed: number, weight: number): number {
  const triangular = (simRandom() + simRandom()) / 2;
  const t = triangular * (1 - weight) + seed * weight;
  return min + t * (max - min);
}

/**
 * How a movement animation was authored, so the frames can be played at the cadence the
 * entity's *actual* ground speed calls for: `frameDuration × (speed / actualSpeed)`. Without
 * this a half-speed wander skates and a sprint moonwalks — the same speed-scaled-animation
 * trick `PlayerSystem` uses for the player's run.
 */
export interface GaitConfig {
  /** Tiles per second the frames are drawn for — the speed at which they play at `frameDuration`. */
  speed: number;
  /** Seconds each frame is held when moving at exactly `speed`. */
  frameDuration: number;
}

/**
 * Route-search gating and route-following tuning — everything `repathIfDue`, `followPath` and
 * the stall detector read.
 */
export interface PathingConfig {
  /** Seconds between A* searches while a route to the goal exists. */
  pathRecalcInterval: number;
  /**
   * [first retry, cap] seconds between searches while the goal is unreachable, doubling on each
   * consecutive failure. A failed search is the most expensive kind — it floods the whole
   * walkable region — so it must never run per frame. See `AiShared.repathIfDue`.
   */
  pathUnreachableBackoff: Range;
  /** Node budget handed to every `findPath` — see `DEFAULT_MAX_EXPANSIONS`. */
  maxExpansions: number;
  /** Tolerance (px) for considering a route waypoint reached. */
  waypointArrivalTolerance: number;
  /**
   * Seconds per stall window while following a route. Covering less than `stuckMinTravel` in
   * one window means the agent is wedged on something the route didn't foresee, and it
   * re-paths at once rather than waiting out `pathRecalcInterval` against the obstacle.
   */
  stuckTimeout: number;
  /**
   * Min pixels per `stuckTimeout` window to count as progress. Keep it under what the slowest
   * type honestly covers in a window, or every step it takes reads as a stall.
   */
  stuckMinTravel: number;
}

/**
 * The escape-tile search: a fleeing agent picks a tile roughly `distanceTiles` away in the
 * direction opposite its threat and A*-paths to it, so it rounds walls instead of grinding
 * into them. Candidates are sampled in a cone around the "away" heading, widening outward,
 * then at shorter distances, and the first reachable one wins.
 */
export interface FleeSearchConfig {
  /** Tiles from the agent the first candidates are placed at. */
  distanceTiles: number;
  /** Half-angle (radians) of the cone candidates are sampled in. */
  coneHalfAngle: number;
  /** Angle offsets, as fractions of `coneHalfAngle`, tried in order. */
  angleSamples: readonly number[];
  /** Fractions of `distanceTiles` tried in order when the full distance is unreachable. */
  distanceFallbacks: readonly number[];
}

/** The one escape search every fleeing type uses today. Shared by reference, not copied. */
export const DEFAULT_FLEE_SEARCH: FleeSearchConfig = {
  distanceTiles: 8,
  coneHalfAngle: (100 * Math.PI) / 180 / 2,
  angleSamples: [0, 0.4, -0.4, 0.75, -0.75, 1, -1],
  distanceFallbacks: [1, 0.7, 0.45, 0.25],
};

/** Running away — how long, how fast, how ragged, and when a leg counts as stuck. */
export interface FleeConfig {
  /** Total seconds spent fleeing before the owning system settles the agent. */
  totalDuration: number;
  /** Multiplier on the type's base speed while fleeing. */
  speedFactor: number;
  /** Seconds between re-rolls of the heading deflection. */
  jitterInterval: number;
  /** Max deflection (radians) from the route direction. */
  jitterMaxAngle: number;
  /** Seconds of no meaningful movement before a fresh escape tile is picked. */
  stuckTimeout: number;
  /** Min pixels of travel per stall window to count as progress. */
  stuckMinTravel: number;
  search: FleeSearchConfig;
}

/**
 * Aimless movement between pauses. Every range is rolled per leg and biased by the instance's
 * `wanderSeed` through `personalityWeight`, so one config yields a population rather than a
 * drill team.
 */
export interface WanderConfig {
  /**
   * [min, max] tiles a leg travels, measured from the agent's centre in a random direction.
   * A minimum keeps legs from being a pixel long, which with a 1px arrival tolerance read as a
   * twitch.
   */
  legTiles: Range;
  /** [min, max] seconds standing between legs. */
  pause: Range;
  /** [min, max] multiplier on the type's base speed for a leg. */
  speedFactor: Range;
  /** Chance (0..1) a leg is followed straight by the next with no pause. */
  skipPauseChance: number;
  /**
   * How much of each roll above the instance's `wanderSeed` decides (0 = none, 1 = all). A
   * lazy agent takes short, slow legs and long pauses; a restless one the opposite.
   */
  personalityWeight: number;
  /** Tolerance (px) for considering the leg's target reached. */
  arrivalTolerance: number;
  /**
   * A step that covers less than this fraction of what it tried to means the agent walked
   * into something, and the leg ends there. Per frame and immediate: a wandering agent has no
   * reason to push against anything, and sliding along a wall still covers ground, so a
   * windowed "has it moved" check let it run against one indefinitely.
   */
  blockedFraction: number;
  /** Random targets tried per leg before giving up and pausing where it stands. */
  targetAttempts: number;
}

/** The pathing block every actor config starts from; a type overrides what differs. */
export const DEFAULT_PATHING: PathingConfig = {
  pathRecalcInterval: 0.5,
  pathUnreachableBackoff: [0.5, 2],
  maxExpansions: DEFAULT_MAX_EXPANSIONS,
  waypointArrivalTolerance: 2,
  stuckTimeout: 0.25,
  stuckMinTravel: 4,
};
