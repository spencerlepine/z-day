export enum Difficulty {
  PEACEFUL = 'peaceful',
  DANGEROUS = 'dangerous',
  LETHAL = 'lethal',
}

export const MAX_ENEMY_COUNT: Record<Difficulty, number> = {
  [Difficulty.PEACEFUL]: 0,
  [Difficulty.DANGEROUS]: 15,
  [Difficulty.LETHAL]: 99,
};

export interface SpawnWaveConfig {
  initialCount: number;
  batchMin: number;
  batchMax: number;
  intervalMin: number;
  intervalMax: number;
}

export const SPAWN_WAVE_CONFIG: Record<Difficulty, SpawnWaveConfig> = {
  [Difficulty.PEACEFUL]: { initialCount: 0, batchMin: 0, batchMax: 0, intervalMin: 0, intervalMax: 0 },
  [Difficulty.DANGEROUS]: { initialCount: 3, batchMin: 1, batchMax: 3, intervalMin: 4, intervalMax: 8 },
  [Difficulty.LETHAL]: { initialCount: 6, batchMin: 2, batchMax: 5, intervalMin: 3, intervalMax: 6 },
};

export interface EntitySounds {
  walkSound: string | null;
  attackSound: string;
  hurtSound: string;
}

export interface EnemyStats {
  health: number;
  attack: number;
  speed: number;
  attackRadius: number;
  attackCooldown: number;
  awarenessRadius: number;
}

export enum EnemyType {
  SHAMBLER = 'shambler',
  BLOATER = 'bloater',
  REVENANT = 'revenant',
}

export interface EnemyTypeDef {
  sprite: string;
  attackSprite: string;
  sounds: EntitySounds;
  stats: EnemyStats;
}

export const ENEMY_TYPES: Record<EnemyType, EnemyTypeDef> = {
  [EnemyType.SHAMBLER]: {
    sprite: '/sprites/16x16-enemy/',
    attackSprite: '/sprites/16x16-enemy/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/NPC/beetle/bite-small.wav',
      hurtSound: '/sfx/NPC/slime/slime1.wav',
      walkSound: null,
    },
    stats: {
      health: 50,
      attack: 5,
      speed: 0.8,
      attackRadius: 1.0,
      attackCooldown: 1.0,
      awarenessRadius: 4,
    },
  },
  [EnemyType.BLOATER]: {
    sprite: '/sprites/16x16-enemy-blue/',
    attackSprite: '/sprites/16x16-enemy-blue/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/NPC/ogre/ogre1.wav',
      hurtSound: '/sfx/NPC/ogre/ogre3.wav',
      walkSound: null,
    },
    stats: {
      health: 150,
      attack: 15,
      speed: 0.6,
      attackRadius: 1.5,
      attackCooldown: 1.5,
      awarenessRadius: 5,
    },
  },
  [EnemyType.REVENANT]: {
    sprite: '/sprites/16x16-enemy-blue/',
    attackSprite: '/sprites/16x16-enemy-blue/16x16 Attack-Sheet.png',
    sounds: {
      attackSound: '/sfx/NPC/giant/giant1.wav',
      hurtSound: '/sfx/NPC/giant/giant4.wav',
      walkSound: '/sfx/NPC/giant/giant5.wav',
    },
    stats: {
      health: 500,
      attack: 99,
      speed: 1.2,
      attackRadius: 1.5,
      attackCooldown: 1.0,
      awarenessRadius: 8,
    },
  },
};

export const SPAWN_WEIGHTS: { type: EnemyType; weight: number }[] = [
  { type: EnemyType.SHAMBLER, weight: 0.6 },
  { type: EnemyType.BLOATER, weight: 0.3 },
  { type: EnemyType.REVENANT, weight: 0.1 },
];

