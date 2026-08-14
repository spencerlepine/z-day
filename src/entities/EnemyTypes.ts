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
import type { EnemyAbility } from './EnemyAbilities';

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
export const DEFAULT_SPOT_SOUND = '/sfx/manually-added/voice/enemy-spot.wav';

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
 * Optional ranged-attack config. Enemies with this throw grenades at the player
 * during chase. `accuracyRadius` is the scatter (in tiles) around the player —
 * 0 means perfect aim.
 */
export interface EnemyGrenadeConfig {
  initialCount: number;
  throwIntervalMin: number;
  throwIntervalMax: number;
  accuracyRadius: number;
  throwRange: number;
  throwSpeed: number;
  fuseTimer: number;
  blastRadius: number;
  damage: number;
  /** Min/max distance (tiles) of the shuffle step taken after each throw. */
  repositionDistanceMin: number;
  repositionDistanceMax: number;
  /** Chance (0..1) the shuffle heads toward the player instead of a random direction. */
  repositionTowardPlayerChance: number;
  /** Multiplier on the enemy's walk speed while shuffling between throws. */
  repositionSpeedFactor: number;
}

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
   */
  abilities?: EnemyAbility[];
  grenadeConfig?: EnemyGrenadeConfig;
  /** If true, enemy only uses ranged attacks and stops at throwRange instead of melee attackRadius. */
  rangedOnly?: boolean;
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
      attackSound: '/sfx/manually-added/voice/zombie/bite.mp3',
      hurtSound: '/sfx/manually-added/voice/human/injured-1.wav',
      deathSound: '/sfx/manually-added/voice/human/injured-5.wav',
      spawnSound: '/sfx/manually-added/voice/human/breath-1.wav',
      walkSound: '/sfx/manually-added/footsteps/twigs.wav',
      idleSound: '/sfx/manually-added/voice/zombie/growl.mp3',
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
      attackSound: '/sfx/manually-added/voice/bloater/attack.wav',
      hurtSound: '/sfx/manually-added/voice/bloater/hurt.wav',
      deathSound: '/sfx/manually-added/voice/bloater/death.wav',
      spawnSound: '/sfx/manually-added/voice/bloater/spawn.wav',
      walkSound: '/sfx/manually-added/footsteps/concrete.wav',
      idleSound: '/sfx/manually-added/voice/bloater/idle.wav',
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
    rangedOnly: true,
    grenadeConfig: {
      initialCount: 99,
      throwIntervalMin: 1.2,
      throwIntervalMax: 2.5,
      accuracyRadius: 1.5,
      throwRange: 5,
      throwSpeed: 5,
      fuseTimer: 1.5,
      blastRadius: 2.0,
      damage: 30,
      repositionDistanceMin: 0.5,
      repositionDistanceMax: 1.5,
      repositionTowardPlayerChance: 0.5,
      repositionSpeedFactor: 1.4,
    },
  },
  [EnemyType.REVENANT]: {
    sprite: '/sprites/entities/enemy/revenant/',
    attackSprite: '/sprites/entities/enemy/revenant/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/manually-added/voice/revenant/attack.wav',
      hurtSound: '/sfx/manually-added/voice/revenant/hurt.wav',
      deathSound: '/sfx/manually-added/voice/revenant/death.wav',
      spawnSound: '/sfx/manually-added/voice/revenant/idle.wav',
      walkSound: '/sfx/manually-added/voice/revenant/walk.wav',
      idleSound: '/sfx/manually-added/voice/revenant/idle.wav',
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
      attackSound: '/sfx/manually-added/melee/punch.wav',
      hurtSound: '/sfx/manually-added/voice/human/injured-1.wav',
      deathSound: '/sfx/manually-added/voice/human/injured-5.wav',
      spawnSound: '/sfx/manually-added/voice/human/breath-1.wav',
      walkSound: '/sfx/manually-added/footsteps/twigs.wav',
      idleSound: '/sfx/manually-added/voice/human/breath-2.wav',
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
  // TODO-DEV-TESTING: all-shambler while play-testing ghillie-suit camouflage.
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
};

