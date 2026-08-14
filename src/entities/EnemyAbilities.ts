/**
 * EnemyAbilities — the attacks an enemy can perform, as data.
 *
 * An enemy's *movement* archetype (chase to melee range, hold at throwing range, charge and
 * flee) lives in EnemyTypes as behaviour flags. This file covers the other half: what
 * actually happens at the moment of the strike, once the enemy has closed and committed.
 *
 * **Why this exists.** Before it, the strike was hardcoded: `updateAttack` applied
 * `stats.attack` to the player and nothing else was possible. The one attack that *was*
 * added beyond that — grenade throwing — arrived as six new fields on `Enemy`
 * (`grenadeCount`, `grenadeThrowTimer`, `grenadeNextThrowDelay`,
 * `grenadeRepositionRemaining`, `grenadeRepositionDirX/Y`), a `grenadeConfig` block, two
 * boolean type flags, and three new branches inside `updateChase`. A second such attack
 * would have cost the same again, and a boss with four attacks is not writable that way.
 *
 * **The contract.** A type declares `abilities: EnemyAbility[]`. Each entry carries its own
 * range, cooldown, and windup, and the runtime cooldown state is keyed by the ability's `id`
 * — so per-ability cooldowns need no new fields on `Enemy`, however many abilities a type
 * has. `selectAbility` picks the highest-priority ability that is both in range and off
 * cooldown; `EnemySystem.executeAbility` switches on `kind` to apply the effect.
 *
 * **Adding an attack** (e.g. a boss ground smash) is therefore three steps and no new entity
 * state: add a `AbilityKind`, add its options interface to the `EnemyAbility` union, and add
 * a `case` to `executeAbility`. Then it's data on whichever types should have it.
 *
 * A type that declares no `abilities` gets `defaultMeleeAbility` synthesized from its
 * `stats`, which is exactly the behaviour every enemy had before this file existed.
 */
import { EnemyStats } from './EnemyTypes';

export enum AbilityKind {
  /** Single-target hit on the player at contact range. The historical default. */
  MELEE = 'melee',
  /**
   * Radial shockwave centred on the enemy, damaging the player anywhere inside it with
   * linear falloff. Reaches further than melee and cannot be dodged by circling — only by
   * leaving the radius during the windup, which is what makes the windup readable.
   */
  GROUND_SMASH = 'groundSmash',
}

/** Properties every ability shares, regardless of what its effect does. */
interface AbilityBase {
  /**
   * Unique within the enemy type. Keys this ability's cooldown in
   * `Enemy.abilityCooldowns`, so two abilities on one enemy never share a timer.
   */
  id: string;
  /** Max centre-to-centre distance (tiles) at which this ability may be used. */
  rangeTiles: number;
  /** Seconds before this ability may be used again. */
  cooldown: number;
  /**
   * Seconds into the attack animation before the effect lands. This is the player's window
   * to react, so a heavier attack should have a longer windup than a light one.
   */
  windup: number;
  /**
   * Animation set base name played while performing this ability. Defaults to `'attack'`,
   * the only strike animation every enemy sheet ships.
   */
  animation?: string;
  /**
   * Higher wins when several abilities are simultaneously in range and ready. Defaults to
   * 0. Give a boss's signature attack a higher priority than its filler melee.
   */
  priority?: number;
}

/** A plain hit on the player. */
export interface MeleeAbility extends AbilityBase {
  kind: AbilityKind.MELEE;
  damage: number;
}

/** A radial slam centred on the enemy. */
export interface GroundSmashAbility extends AbilityBase {
  kind: AbilityKind.GROUND_SMASH;
  /** Damage at the centre. Falls off linearly to zero at `radiusTiles`. */
  damage: number;
  /** Radius (tiles) of the shockwave. Usually >= `rangeTiles`, so a hit is guaranteed. */
  radiusTiles: number;
  /** Shakes the camera on impact. Defaults to true — a smash should be felt. */
  shakesCamera?: boolean;
  /** Overrides the type's `attackSound` for this ability. */
  sound?: string;
}

export type EnemyAbility = MeleeAbility | GroundSmashAbility;

/** Animation set base name used when an ability declares none. */
export const DEFAULT_ABILITY_ANIMATION = 'attack';

/** Id of the synthesized default melee ability. */
export const DEFAULT_MELEE_ABILITY_ID = 'defaultMelee';

/**
 * The melee attack an enemy type gets when it declares no `abilities` — built from the same
 * `stats` fields `updateAttack` used to read directly, so an existing type behaves
 * identically whether or not it opts into the ability list.
 *
 * Cached per stat block: the object is immutable and rebuilt-per-frame allocation on the
 * combat hot path is worth avoiding.
 */
const defaultMeleeCache = new WeakMap<EnemyStats, EnemyAbility[]>();

export function defaultMeleeAbility(stats: EnemyStats, windup: number): EnemyAbility[] {
  const cached = defaultMeleeCache.get(stats);
  if (cached) return cached;
  const abilities: EnemyAbility[] = [{
    kind: AbilityKind.MELEE,
    id: DEFAULT_MELEE_ABILITY_ID,
    damage: stats.attack,
    rangeTiles: stats.attackRadius,
    cooldown: stats.attackCooldown,
    windup,
  }];
  defaultMeleeCache.set(stats, abilities);
  return abilities;
}

/**
 * The ability an enemy should use right now, or null if none is in range and ready.
 *
 * Picks the highest `priority` among the candidates, breaking ties by declaration order, so
 * a boss's signature attack fires the moment it comes off cooldown and its filler melee
 * covers the gaps.
 *
 * @param abilities   The enemy's ability list.
 * @param distancePx  Centre-to-centre distance to the target.
 * @param cooldowns   Remaining cooldown per ability id; absent or <= 0 means ready.
 * @param tileSize    Pixels per tile, for converting `rangeTiles`.
 */
export function selectAbility(
  abilities: ReadonlyArray<EnemyAbility>,
  distancePx: number,
  cooldowns: Record<string, number>,
  tileSize: number,
): EnemyAbility | null {
  let best: EnemyAbility | null = null;
  let bestPriority = -Infinity;

  for (const ability of abilities) {
    if ((cooldowns[ability.id] ?? 0) > 0) continue;
    if (distancePx > ability.rangeTiles * tileSize) continue;
    const priority = ability.priority ?? 0;
    if (priority > bestPriority) {
      best = ability;
      bestPriority = priority;
    }
  }
  return best;
}

/** Furthest range across an ability list, in tiles — the distance an enemy must close to. */
export function maxAbilityRangeTiles(abilities: ReadonlyArray<EnemyAbility>): number {
  let max = 0;
  for (const ability of abilities) {
    if (ability.rangeTiles > max) max = ability.rangeTiles;
  }
  return max;
}
