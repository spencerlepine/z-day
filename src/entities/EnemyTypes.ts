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

export interface EnemyTypeDef {
  sprite: string;
  attackSprite: string;
  sounds: EntitySounds;
  stats: EnemyStats;
}

export const ENEMY_TYPES: Record<string, EnemyTypeDef> = {
  joe: {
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
  bigJoe: {
    sprite: '/sprites/16x16-enemy/',
    attackSprite: '/sprites/16x16-enemy/16x16 Attack-Sheet.png',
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
  megaJoe: {
    sprite: '/sprites/16x16-enemy/',
    attackSprite: '/sprites/16x16-enemy/16x16 Attack-Sheet.png',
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

export const SPAWN_WEIGHTS: { type: string; weight: number }[] = [
  { type: 'joe', weight: 0.6 },
  { type: 'bigJoe', weight: 0.3 },
  { type: 'megaJoe', weight: 0.1 },
];

export const PLAYER_SOUNDS: EntitySounds = {
  attackSound: '/sfx/battle/swing.wav',
  hurtSound: '/sfx/NPC/slime/slime3.wav',
  walkSound: null,
};

export const PLAYER_ATTACK = {
  attackRadius: 1.5,
  attackCooldown: 0.5,
  damage: 5,
};
