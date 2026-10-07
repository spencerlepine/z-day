/**
 * EnemyAbilities — the attacks an enemy can perform, as data.
 *
 * An enemy's *movement* archetype (chase to melee range, charge and flee) lives in
 * EnemyTypes as behaviour flags. Stand-off behaviour is ability data here instead:
 * `holdAtRange` on an ability replaced a `rangedOnly` type flag, so it collapses when the
 * ability isn't usable. This file covers what actually happens at the moment of the
 * strike, once the enemy has closed and committed.
 *
 * **Why this exists.** Before it, the strike was hardcoded: `updateAttack` applied
 * `stats.attack` to the player and nothing else was possible. The one attack that *was*
 * added beyond that — grenade throwing — arrived as six new fields on `Enemy`
 * (`grenadeCount`, `grenadeThrowTimer`, `grenadeNextThrowDelay`,
 * `grenadeRepositionRemaining`, `grenadeRepositionDirX/Y`), a `grenadeConfig` block, two
 * boolean type flags, and three new branches inside `updateChase`. A second such attack
 * would have cost the same again, and a boss with four attacks is not writable that way.
 * It has since been migrated onto this model as `AbilityKind.THROW_GRENADE`, which is what
 * `maxUses`, `holdAtRange`, `cooldownJitter`, and `repositionAfterUse` below exist to
 * express — each of them generic, rather than a grenade special case.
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
import type { DamageType } from '../traits/DamageType';
import type { DebuffApplication } from '../traits/Debuffs';
// Type-only: EnemyTypes imports `AbilityKind` as a value from here, so importing it back as
// a value would close a runtime cycle.
import type { EnemyStats } from './EnemyTypes';
import { simRandom } from '../../Rng';

export enum AbilityKind {
  /** Single-target hit on the player at contact range. The historical default. */
  MELEE = 'melee',
  /**
   * Radial shockwave centred on the enemy, damaging the player anywhere inside it with
   * linear falloff. Reaches further than melee and cannot be dodged by circling — only by
   * leaving the radius during the windup, which is what makes the windup readable.
   */
  GROUND_SMASH = 'groundSmash',
  /**
   * Lobs a fused grenade at a scattered point near the player. The only ability that
   * reaches across the room, so it is also the only one that needs a line-of-sight gate —
   * see `EnemySystem.canUseAbility`.
   */
  THROW_GRENADE = 'throwGrenade',
  /**
   * A hurled ball of fire that bursts almost as soon as it lands. Mechanically a grenade with
   * a near-zero fuse and its own sprite, which is exactly why it is *not* a new projectile
   * system: it goes through `ThrowableSystem` like every other thrown explosive, so it
   * already sinks in water, stops on crates, and chains fuel cans. It shares the grenade's
   * line-of-sight gate in `EnemySystem.canUseAbility` for the same reason.
   */
  FIREBALL = 'fireball',
  /**
   * A hurled glob of poison that bursts on landing and leaves `DebuffType.POISON` on whatever it
   * catches. A grenade with a poison damage type and a debuff — the same `ThrowableSystem` path,
   * so it sinks in water, stops on crates and is blocked by cover like every other throw.
   */
  POISON_BALL = 'poisonBall',
}

/**
 * The short shuffle an enemy takes immediately after using an ability, so a thrower reads
 * as repositioning rather than standing in one spot lobbing grenades.
 *
 * This is *movement*, not part of the strike, which is why it is declared here but applied
 * by the chase logic rather than by `executeAbility`.
 */
export interface AbilityReposition {
  /** Min/max distance (tiles) of the shuffle step. */
  distanceMin: number;
  distanceMax: number;
  /** Chance (0..1) the shuffle heads toward the player instead of a random direction. */
  towardPlayerChance: number;
  /** Multiplier on the enemy's walk speed while shuffling. */
  speedFactor: number;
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
  /**
   * The kind of harm this attack deals, so the target's resistances apply — see DamageType.ts.
   * Omit for physical, which is every attack in the game today.
   *
   * This is how a themed boss is built: a sewer dweller declares `DamageType.POISON` on its
   * attacks and carries a poison tube in its `inventory`, and it is then immune to its own
   * element while the player is not — with no per-boss immunity code anywhere.
   */
  damageType?: DamageType;
  /** Seconds before this ability may be used again. */
  cooldown: number;
  /**
   * Played when the ability is performed — the swing, the slam, the release of a throw.
   * Defaults to the type's `attackSound`.
   */
  sound?: string;
  /**
   * Seconds after this ability lands before the enemy may use *any* ability, including a
   * different one. Where `cooldown` paces one attack against itself, this paces the whole
   * list against each other — without it a boss whose attacks are individually well spaced
   * still reads as spamming, because a slam coming off cooldown can land half a second after
   * a grenade. Omit for none (the default, and right for an ordinary enemy with one swing).
   */
  recovery?: number;
  /**
   * Seconds of random spread either side of `cooldown`, re-rolled per use. Without it a
   * group of the same enemy type attacks in chorus, since they all cool down at the same
   * rate — the grenade throw carried a random interval range for exactly this reason.
   */
  cooldownJitter?: number;
  /**
   * Total uses per enemy lifetime. Omit for unlimited. Once exhausted the ability drops out
   * of selection, so a type with a second attack falls back to it automatically.
   */
  maxUses?: number;
  /**
   * Stamina points this attack costs, spent in full at the moment it commits.
   *
   * **Free is the default and the norm.** An ordinary swing and a thrown grenade cost nothing —
   * stamina is for *movement* and the occasional heavy one-off, so it never becomes a tax on
   * simply fighting back. Price only a signature effort: the Brute's ground slam is the one
   * ability in the game that pays.
   *
   * Where it is set, it is a second limiter orthogonal to `cooldown`, and that is the point: a
   * cooldown paces one attack against itself, while stamina budgets it against the type's
   * movement. Like `maxUses`, an unaffordable ability drops out of selection rather than
   * blocking, so the type falls back to a cheaper attack instead of standing there doing
   * nothing — which is why at least one attack must stay free.
   *
   * Requires the type to declare a `stamina` pool; without one there is nothing to spend and
   * the cost is ignored.
   */
  staminaCost?: number;
  /**
   * If true, the enemy stops closing once inside this ability's range instead of walking
   * into contact — the "holds at throwing range" archetype, expressed as data on the attack
   * that does the holding rather than as a flag on the type. Only counted while the ability
   * is actually usable, so a thrower with no line of sight resumes closing.
   */
  holdAtRange?: boolean;
  /** Shuffle taken right after this ability lands. Omit for none. */
  repositionAfterUse?: AbilityReposition;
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
  /**
   * Overrides the shared explosion shake for this smash. Max displacement in world units;
   * defaults to `CAMERA_SHAKE_INTENSITY`. Distance falloff is applied on top, as for a blast.
   */
  shakeIntensity?: number;
  /** Shake length in seconds. Defaults to `CAMERA_SHAKE_DURATION`. */
  shakeDuration?: number;
  /**
   * How far into the windup the shake fires, as a 0..1 fraction of it. Defaults to 0.5 — the
   * screen kicks halfway through the animation, where the fist is coming down, rather than on
   * the damage frame, which reads as a delay. Set 1 to shake exactly on impact.
   */
  shakeWindupFraction?: number;
}

/** A thrown, fused explosive aimed at a scattered point near the player. */
export interface ThrowGrenadeAbility extends AbilityBase {
  kind: AbilityKind.THROW_GRENADE;
  /** Scatter (tiles) around the player. 0 is perfect aim. */
  accuracyRadius: number;
  throwSpeed: number;
  fuseTimer: number;
  blastRadius: number;
  damage: number;
}

/**
 * A lobbed fireball that detonates on landing.
 *
 * Deliberately a thin set of options over the throwable machinery rather than a new entity
 * type — `EnemySystem` releases it through `ThrowableSystem.spawnGrenade` with a short fuse.
 */
export interface FireballAbility extends AbilityBase {
  /** Scatter (tiles) around the player. 0 is perfect aim. */
  accuracyRadius: number;
  kind: AbilityKind.FIREBALL;
  throwSpeed: number;
  /** Seconds between landing and the burst. Keep it short — a fireball is not a grenade. */
  fuseTimer: number;
  blastRadius: number;
  damage: number;
}

/**
 * A lobbed poison ball. Damage type is always `DamageType.POISON` and the affliction is
 * `DebuffType.POISON` unless `debuff` overrides it, so poison resistance cancels the cloud and
 * softens the burst (see Debuffs.ts).
 */
export interface PoisonBallAbility extends AbilityBase {
  kind: AbilityKind.POISON_BALL;
  /** Scatter (tiles) around the player. 0 is perfect aim. */
  accuracyRadius: number;
  throwSpeed: number;
  /** Seconds between landing and the burst. */
  fuseTimer: number;
  blastRadius: number;
  damage: number;
  /** Played at the burst. Omit for the grenade's explosion sound. */
  impactSound?: string;
  /** Overrides the default `{ type: DebuffType.POISON }`, e.g. a shorter duration. */
  debuff?: DebuffApplication;
}

/** Poison ball sounds: `throw` is the ability's `sound` (release), `impact` its `impactSound` (burst). */
export const POISON_BALL_SOUNDS = {
  throw: '/sfx/enemies/poison-ball-throw.ogg',
  impact: '/sfx/enemies/poison-ball-impact.ogg',
};

export type EnemyAbility = MeleeAbility | GroundSmashAbility | ThrowGrenadeAbility | FireballAbility | PoisonBallAbility;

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
 * @param isUsable    Optional extra gate for conditions the data can't express — remaining
 *                    charges, or a thrown ability's line of sight. Absent means "always".
 */
export function selectAbility(
  abilities: ReadonlyArray<EnemyAbility>,
  distancePx: number,
  cooldowns: Record<string, number>,
  tileSize: number,
  isUsable?: (ability: EnemyAbility) => boolean,
): EnemyAbility | null {
  let best: EnemyAbility | null = null;
  let bestPriority = -Infinity;

  for (const ability of abilities) {
    if ((cooldowns[ability.id] ?? 0) > 0) continue;
    if (distancePx > ability.rangeTiles * tileSize) continue;
    if (isUsable && !isUsable(ability)) continue;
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

/**
 * Distance (tiles) at which the enemy should stop closing, from the abilities that declare
 * `holdAtRange` — 0 if none do, meaning "walk all the way in", which is what every type
 * without a ranged attack does.
 *
 * `isUsable` is applied here too (ignoring cooldown): a thrower whose only hold-at-range
 * attack is blocked or spent has no reason to stand off, so it resumes closing.
 */
export function holdRangeTiles(
  abilities: ReadonlyArray<EnemyAbility>,
  isUsable?: (ability: EnemyAbility) => boolean,
): number {
  let max = 0;
  for (const ability of abilities) {
    if (!ability.holdAtRange) continue;
    if (isUsable && !isUsable(ability)) continue;
    if (ability.rangeTiles > max) max = ability.rangeTiles;
  }
  return max;
}

/** This use's cooldown, with the ability's random spread applied. */
export function rollAbilityCooldown(ability: EnemyAbility): number {
  const jitter = ability.cooldownJitter ?? 0;
  if (jitter <= 0) return ability.cooldown;
  return Math.max(0, ability.cooldown + (simRandom() * 2 - 1) * jitter);
}
