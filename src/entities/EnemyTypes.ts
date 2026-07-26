/**
 * EnemyTypes — type definitions, stats, spawn configuration, and difficulty scaling.
 *
 * Defines the Difficulty enum (used by map chunks), per-difficulty enemy caps and
 * wave timing, and per-enemy-type stat blocks (health, damage, speed, hitbox, etc.).
 * SPAWN_WEIGHTS controls the probability distribution for random enemy selection.
 */
export enum Difficulty {
  SAFE = 'safe',
  MODERATE = 'moderate',
  DANGEROUS = 'dangerous',
  HOSTILE = 'hostile',
  NIGHTMARE = 'nightmare',
  HELL = 'hell',
}

export const MAX_ENEMY_COUNT: Record<Difficulty, number> = {
  [Difficulty.SAFE]: 0,
  [Difficulty.MODERATE]: 6,
  [Difficulty.DANGEROUS]: 12,
  [Difficulty.HOSTILE]: 20,
  [Difficulty.NIGHTMARE]: 35,
  [Difficulty.HELL]: 99,
};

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

export interface EntitySounds {
  walkSound: string | null;
  attackSound: string;
  hurtSound: string;
  deathSound: string | null;
  spawnSound: string | null;
  idleSound: string | null;
  idleSoundInterval: [number, number];
}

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
}

export enum Rarity {
  COMMON = 'common',
  RARE = 'rare',
  LEGENDARY = 'legendary',
  EPIC = 'epic',
}

export type LootTableEntry = Rarity | string;

export interface EnemyTypeDef {
  sprite: string;
  attackSprite: string;
  sounds: EntitySounds;
  stats: EnemyStats;
  lootTable: LootTableEntry[];
  maxDrops: number;
}

export const ENEMY_TYPES: Record<EnemyType, EnemyTypeDef> = {
  [EnemyType.SHAMBLER]: {
    sprite: '/sprites/16x16-enemy-shambler/',
    attackSprite: '/sprites/16x16-enemy-shambler/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/NPC/beetle/bite-small.wav',
      hurtSound: '/sfx/NPC/slime/slime1.wav',
      deathSound: '/sfx/NPC/slime/slime4.wav',
      spawnSound: '/sfx/NPC/slime/slime5.wav',
      walkSound: '/sfx/misc/random3.wav',
      idleSound: '/sfx/NPC/slime/slime2.wav',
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
    sprite: '/sprites/16x16-enemy-bloater/',
    attackSprite: '/sprites/16x16-enemy-bloater/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/NPC/ogre/ogre1.wav',
      hurtSound: '/sfx/NPC/ogre/ogre3.wav',
      // TODO-HUMAN: no ogre death sound file exists yet
      deathSound: '/sfx/NPC/ogre/ogre-death.wav',
      // TODO-HUMAN: no ogre spawn sound file exists yet
      spawnSound: '/sfx/NPC/ogre/ogre-spawn.wav',
      walkSound: '/sfx/misc/random3.wav',
      idleSound: '/sfx/NPC/ogre/ogre2.wav',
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
  },
  [EnemyType.REVENANT]: {
    sprite: '/sprites/16x16-enemy-revenant/',
    attackSprite: '/sprites/16x16-enemy-revenant/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/NPC/giant/giant1.wav',
      hurtSound: '/sfx/NPC/giant/giant4.wav',
      deathSound: '/sfx/NPC/giant/giant3.wav',
      spawnSound: '/sfx/NPC/giant/giant2.wav',
      walkSound: '/sfx/NPC/giant/giant5.wav',
      idleSound: '/sfx/NPC/giant/giant2.wav',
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
};

export const SPAWN_WEIGHTS: { type: EnemyType; weight: number }[] = [
  { type: EnemyType.SHAMBLER, weight: 0.6 },
  { type: EnemyType.BLOATER, weight: 0.3 },
  { type: EnemyType.REVENANT, weight: 0.1 },
];

