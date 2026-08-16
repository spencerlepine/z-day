/**
 * EnemyTypes — type definitions, stats, spawn configuration, and difficulty scaling.
 *
 * Defines the Difficulty enum (used by map chunks), per-difficulty enemy caps and
 * wave timing, and per-enemy-type stat blocks (health, damage, speed, hitbox, etc.).
 * SPAWN_WEIGHTS controls the probability distribution for random enemy selection.
 *
 * What a type can *do* once it reaches the player is declared separately, as an ability
 * list — see EnemyAbilities.ts.
 */
import { AbilityKind, type EnemyAbility } from './EnemyAbilities';

/** Danger tier declared per map chunk; drives enemy cap and wave pacing. */
export enum Difficulty {
  SAFE = 'safe',
  MODERATE = 'moderate',
  DANGEROUS = 'dangerous',
  HOSTILE = 'hostile',
  NIGHTMARE = 'nightmare',
  HELL = 'hell',
}

/** Ceiling on simultaneously alive enemies per difficulty. SAFE (0) disables spawning. */
export const MAX_ENEMY_COUNT: Record<Difficulty, number> = {
  [Difficulty.SAFE]: 0,
  [Difficulty.MODERATE]: 6,
  [Difficulty.DANGEROUS]: 12,
  [Difficulty.HOSTILE]: 20,
  [Difficulty.NIGHTMARE]: 35,
  [Difficulty.HELL]: 99,
};

/**
 * Wave pacing for one difficulty tier.
 *
 * `initialCount` spawns immediately on chunk load. Afterwards a batch of
 * `batchMin`..`batchMax` enemies spawns every `intervalMin`..`intervalMax` seconds
 * until MAX_ENEMY_COUNT is reached.
 */
export interface SpawnWaveConfig {
  initialCount: number;
  batchMin: number;
  batchMax: number;
  intervalMin: number;
  intervalMax: number;
}

export const SPAWN_WAVE_CONFIG: Record<Difficulty, SpawnWaveConfig> = {
  [Difficulty.SAFE]: { initialCount: 0, batchMin: 0, batchMax: 0, intervalMin: 0, intervalMax: 0 },
  [Difficulty.MODERATE]: { initialCount: 2, batchMin: 1, batchMax: 2, intervalMin: 6, intervalMax: 10 },
  [Difficulty.DANGEROUS]: { initialCount: 3, batchMin: 1, batchMax: 3, intervalMin: 5, intervalMax: 8 },
  [Difficulty.HOSTILE]: { initialCount: 5, batchMin: 2, batchMax: 4, intervalMin: 4, intervalMax: 7 },
  [Difficulty.NIGHTMARE]: { initialCount: 8, batchMin: 3, batchMax: 5, intervalMin: 3, intervalMax: 5 },
  [Difficulty.HELL]: { initialCount: 12, batchMin: 4, batchMax: 8, intervalMin: 2, intervalMax: 4 },
};

/**
 * Sound set shared by the player and every enemy type. A `null` entry means the
 * entity is silent for that event. `idleSoundInterval` is a [min, max] seconds
 * range — a fresh delay is rolled from it after each idle vocalization so a group
 * of the same enemy type doesn't chorus in sync.
 */
export interface EntitySounds {
  walkSound: string | null;
  attackSound: string;
  hurtSound: string;
  deathSound: string | null;
  spawnSound: string | null;
  idleSound: string | null;
  idleSoundInterval: [number, number];
  /**
   * Played once when the entity first notices the player and starts chasing. Omit to
   * use the shared default; set `null` to stay silent on spotting.
   */
  spotSound?: string | null;
}

/**
 * Fallback "spotted you" vocalization for enemy types that don't declare a `spotSound`.
 * TODO-HUMAN-ADD-SFX: this is a repurposed generic creature sound, not a real "spotted you"
 * vocalization.
 */
export const DEFAULT_SPOT_SOUND = '/sfx/voice/enemy-spot.wav';

/**
 * Per-enemy-type combat and perception tuning.
 *
 * `attack` is damage dealt to the player per hit; `speed` is tiles per second
 * while chasing (halved while wandering). `attackRadius` and `awarenessRadius` are
 * in tiles — awareness is the distance at which the enemy starts chasing, and
 * losing that distance drops it back to idle. The hitbox is smaller than the
 * sprite frame; the offsets position the frame around the hitbox.
 */
export interface EnemyStats {
  health: number;
  attack: number;
  speed: number;
  attackRadius: number;
  attackCooldown: number;
  awarenessRadius: number;
  hitboxW: number;
  hitboxH: number;
  hitboxOffsetX: number;
  hitboxOffsetY: number;
}

export enum EnemyType {
  SHAMBLER = 'shambler',
  BLOATER = 'bloater',
  REVENANT = 'revenant',
  SPRINTER = 'sprinter',
}

/** Item quality tier — drives loot roll weighting and the inventory outline color. */
export enum Rarity {
  COMMON = 'common',
  RARE = 'rare',
  LEGENDARY = 'legendary',
  EPIC = 'epic',
}

/** A loot table slot: a Rarity tier (random item of that tier) or a literal ItemId. */
export type LootTableEntry = Rarity | string;

/**
 * Full definition of one enemy type: art, audio, combat stats, and drops.
 * `maxDrops` caps how many loot rolls a kill makes (1..maxDrops).
 */
export interface EnemyTypeDef {
  sprite: string;
  attackSprite: string;
  sounds: EntitySounds;
  stats: EnemyStats;
  lootTable: LootTableEntry[];
  maxDrops: number;
  /**
   * The strikes this type can perform once it has closed on the player, with per-ability
   * range, cooldown, and windup. See EnemyAbilities.ts.
   *
   * Omit it and the type gets a single melee ability synthesized from `stats.attack`,
   * `stats.attackRadius`, and `stats.attackCooldown` — which is what every enemy did before
   * abilities existed, so leaving this absent changes nothing. Declare it to give a type
   * more than one attack (a boss with a ground smash *and* a filler swing).
   *
   * "Stops at throwing range instead of walking into melee" is not a type flag either — it
   * is `holdAtRange` on the ability that reaches, so the stand-off distance can never
   * disagree with the attack it exists to serve.
   */
  abilities?: EnemyAbility[];
  /** If true, enemy never attacks — charges toward player, stops short, pauses, then flees. */
  passive?: boolean;
  /** Tiles away from player where a passive enemy stops its charge. */
  passiveStopDistance?: number;
  /** Seconds the passive enemy pauses before fleeing. */
  passivePauseDuration?: number;
}

/**
 * AnimationSystem set-name prefix for an enemy type's animation sets, derived from the
 * last segment of its `sprite` folder — `/sprites/entities/enemy/bloater/` becomes
 * `enemy_bloater_`.
 *
 * Derived rather than declared so it cannot fall out of sync with the folder the art
 * actually lives in. It previously *was* a hand-written string match against
 * `characters/enemy/<name>`, and when that folder was renamed to `entities/` every type
 * silently fell through to the shambler's animations. Two enemy types may legitimately
 * share one folder (the sprinter reuses the shambler's art), which is why the prefix is
 * keyed on the folder and not on the EnemyType.
 */
export function enemyAnimPrefix(spritePath: string): string {
  const folder = spritePath.replace(/\/+$/, '').split('/').pop() ?? '';
  return `enemy_${folder}_`;
}

/** Every distinct sprite folder across all enemy types, for bulk animation loading. */
export function enemySpriteFolders(): string[] {
  return [...new Set(Object.values(ENEMY_TYPES).map((def) => def.sprite))];
}

export const ENEMY_TYPES: Record<EnemyType, EnemyTypeDef> = {
  [EnemyType.SHAMBLER]: {
    sprite: '/sprites/entities/enemy/shambler/',
    attackSprite: '/sprites/entities/enemy/shambler/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/voice/zombie/bite.mp3',
      hurtSound: '/sfx/voice/human/injured-1.wav',
      deathSound: '/sfx/voice/human/injured-5.wav',
      spawnSound: '/sfx/voice/human/breath-1.wav',
      walkSound: '/sfx/footsteps/twigs.wav',
      idleSound: '/sfx/voice/zombie/growl.mp3',
      idleSoundInterval: [4, 8],
    },
    stats: {
      health: 50,
      attack: 5,
      speed: 0.8,
      attackRadius: 1.0,
      attackCooldown: 1.0,
      awarenessRadius: 4,
      hitboxW: 12,
      hitboxH: 14,
      hitboxOffsetX: 6,
      hitboxOffsetY: 9,
    },
    lootTable: [Rarity.COMMON],
    maxDrops: 2,
  },
  [EnemyType.BLOATER]: {
    sprite: '/sprites/entities/enemy/bloater/',
    attackSprite: '/sprites/entities/enemy/bloater/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/voice/bloater/attack.wav',
      hurtSound: '/sfx/voice/bloater/hurt.wav',
      deathSound: '/sfx/voice/bloater/death.wav',
      spawnSound: '/sfx/voice/bloater/spawn.wav',
      walkSound: '/sfx/footsteps/concrete.wav',
      idleSound: '/sfx/voice/bloater/idle.wav',
      idleSoundInterval: [4, 9],
    },
    stats: {
      health: 150,
      attack: 15,
      speed: 0.6,
      attackRadius: 1.5,
      attackCooldown: 1.5,
      awarenessRadius: 5,
      hitboxW: 12,
      hitboxH: 14,
      hitboxOffsetX: 6,
      hitboxOffsetY: 9,
    },
    lootTable: [Rarity.COMMON, Rarity.RARE],
    maxDrops: 3,
    abilities: [
      // The signature attack: holds at 5 tiles and lobs, shuffling between throws. The
      // cooldown range (1.85 ± 0.65s) is the old throwInterval min/max, kept as a range so a
      // group of bloaters doesn't throw in chorus.
      {
        kind: AbilityKind.THROW_GRENADE,
        id: 'grenade',
        rangeTiles: 5,
        cooldown: 1.85,
        cooldownJitter: 0.65,
        windup: 0.3,
        // The attack sheet is a melee swing, which reads wrong for an overarm lob.
        // TODO-HUMAN-ADD-ART: a throw pose for the bloater.
        animation: 'idle',
        priority: 10,
        holdAtRange: true,
        maxUses: 99,
        accuracyRadius: 1.5,
        // Deliberately a little slower than the player's throw — the lob stays readable
        // enough to break line of sight or roll away from.
        throwSpeed: 12,
        fuseTimer: 1.5,
        blastRadius: 2.0,
        damage: 30,
        repositionAfterUse: {
          distanceMin: 0.5,
          distanceMax: 1.5,
          towardPlayerChance: 0.5,
          speedFactor: 1.4,
        },
      },
      // Filler swing, so closing to contact with a thrower is no longer free. Lower priority
      // than the grenade, so it only fires when the player is inside 1.5 tiles.
      {
        kind: AbilityKind.MELEE,
        id: 'swing',
        damage: 15,
        rangeTiles: 1.5,
        cooldown: 1.5,
        windup: 0.08,
      },
    ],
  },
  [EnemyType.REVENANT]: {
    sprite: '/sprites/entities/enemy/revenant/',
    attackSprite: '/sprites/entities/enemy/revenant/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/voice/revenant/attack.wav',
      hurtSound: '/sfx/voice/revenant/hurt.wav',
      deathSound: '/sfx/voice/revenant/death.wav',
      spawnSound: '/sfx/voice/revenant/idle.wav',
      walkSound: '/sfx/voice/revenant/walk.wav',
      idleSound: '/sfx/voice/revenant/idle.wav',
      idleSoundInterval: [5, 9],
    },
    stats: {
      health: 500,
      attack: 99,
      speed: 1.2,
      attackRadius: 1.5,
      attackCooldown: 1.0,
      awarenessRadius: 8,
      hitboxW: 12,
      hitboxH: 14,
      hitboxOffsetX: 6,
      hitboxOffsetY: 9,
    },
    lootTable: [Rarity.COMMON, Rarity.RARE, Rarity.LEGENDARY, Rarity.EPIC],
    maxDrops: 5,
  },
  [EnemyType.SPRINTER]: {
    sprite: '/sprites/entities/enemy/shambler/',
    attackSprite: '/sprites/entities/enemy/shambler/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/melee/punch.wav',
      hurtSound: '/sfx/voice/human/injured-1.wav',
      deathSound: '/sfx/voice/human/injured-5.wav',
      spawnSound: '/sfx/voice/human/breath-1.wav',
      walkSound: '/sfx/footsteps/twigs.wav',
      idleSound: '/sfx/voice/human/breath-2.wav',
      idleSoundInterval: [3, 6],
    },
    stats: {
      health: 30,
      attack: 0,
      speed: 3.0,
      attackRadius: 1.0,
      attackCooldown: 1.0,
      awarenessRadius: 6,
      hitboxW: 12,
      hitboxH: 14,
      hitboxOffsetX: 6,
      hitboxOffsetY: 9,
    },
    lootTable: [Rarity.COMMON, Rarity.RARE],
    maxDrops: 1,
    passive: true,
    passiveStopDistance: 2.5,
    passivePauseDuration: 0.5,
  },
};

/**
 * Probability distribution used to pick a type for each spawned enemy.
 * Weights should sum to ~1.0 across all types.
 */
export const SPAWN_WEIGHTS: { type: EnemyType; weight: number }[] = [
  // TODO-DEV-TESTING: bloater-heavy weights while play-testing.
  { type: EnemyType.SPRINTER, weight: 0.16 },
  { type: EnemyType.SHAMBLER, weight: 0.16 },
  { type: EnemyType.BLOATER, weight: 0.5 },
  { type: EnemyType.REVENANT, weight: 0.16 },
];

/**
 * AI behaviour tuning shared by every enemy type. Per-type numbers (health,
 * damage, speed, perception) live in each EnemyTypeDef's `stats` block above;
 * these govern the state machine itself.
 */
export const ENEMY_AI_CONFIG = {
  /** Enemies never spawn within this many tiles of the player, in either axis. */
  spawnSafetyRadius: 3,
  /** Max tiles from its current position an idle enemy will pick as a wander target. */
  wanderRange: 2,
  /** Seconds between A* path recalculations while chasing. */
  pathRecalcInterval: 0.5,
  /** [min, max] seconds an enemy stays idle before wandering again. */
  idleDuration: [2, 5] as [number, number],
  /** Seconds between footstep sounds while an enemy is moving. */
  walkSoundInterval: 2.5,
  /** Seconds into the attack animation at which damage lands. */
  attackWindup: 0.08,
  /** Wander movement is this fraction of the type's chase speed. */
  wanderSpeedFactor: 0.5,
  /** Seconds chasing without landing an attack before checking if bored. */
  boredTimeout: 6,
  /** Tolerance (px) for considering a path waypoint reached. */
  waypointArrivalTolerance: 2,
  /**
   * Tolerance (px) for considering the chase goal reached — where the enemy stops
   * closing in, measured center to center. Keep it well under the tightest
   * `attackRadius` (see ENEMY_TYPES) or enemies will park just outside their own
   * strike range and never land a hit.
   */
  chaseArrivalTolerance: 5,
  /** How often (seconds) each enemy picks a new wobble offset during chase. */
  wobbleInterval: 0.6,
  /** Max angle (radians) the wobble can deflect from the true path direction. */
  wobbleMaxAngle: 0.35,
  /** Tolerance (px) for considering a wander target reached. */
  wanderArrivalTolerance: 1,
  // Flee tuning. The escape-tile search itself (distance, cone, fallbacks) lives in
  // AiShared.pickFleeRoute, shared with the dog; the timings below are enemy-specific.
  /** Total seconds an enemy stays in FLEE before settling back to idle. */
  fleeTotalDuration: 8,
  /** Speed multiplier applied to the enemy's base speed while fleeing. */
  fleeSpeedFactor: 1.2,
  /** How often (seconds) a fleeing enemy re-rolls its jitter deflection. */
  fleeJitterInterval: 0.25,
  /** Max angle (radians) the flee jitter can deflect from the path direction. */
  fleeJitterMaxAngle: 0.3,
  /** Seconds of no meaningful movement before a fleeing enemy re-targets. */
  fleeStuckTimeout: 0.4,
  /** Min pixels of travel per stuck-check window to count as progress. */
  fleeStuckMinTravel: 1,
  /** Fraction of an intended shuffle step that must land, else the shuffle is called blocked. */
  repositionBlockedFraction: 0.5,
  /**
   * Scattered aim points a throw tries before falling back to the straight line at the player.
   * More attempts means fewer abandoned throws in cluttered rooms, at the cost of that many
   * swept line-of-sight casts on the frame the grenade is released.
   */
  throwScatterAttempts: 4,
};

