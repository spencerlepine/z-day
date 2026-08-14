import { describe, it, expect } from 'vitest';
import {
  AbilityKind,
  DEFAULT_MELEE_ABILITY_ID,
  defaultMeleeAbility,
  EnemyAbility,
  maxAbilityRangeTiles,
  selectAbility,
} from '../entities/EnemyAbilities';
import { ENEMY_TYPES, EnemyStats, enemyAnimPrefix, enemySpriteFolders } from '../entities/EnemyTypes';

const TILE_SIZE = 16;

const stats: EnemyStats = {
  health: 50, attack: 7, speed: 1, attackRadius: 1.5, attackCooldown: 1.2,
  awarenessRadius: 4, hitboxW: 12, hitboxH: 14, hitboxOffsetX: 6, hitboxOffsetY: 9,
};

const melee: EnemyAbility = {
  kind: AbilityKind.MELEE, id: 'swing', damage: 10, rangeTiles: 1, cooldown: 1, windup: 0.1,
};
const smash: EnemyAbility = {
  kind: AbilityKind.GROUND_SMASH, id: 'smash', damage: 40, rangeTiles: 3,
  radiusTiles: 4, cooldown: 6, windup: 0.6, priority: 10,
};

describe('defaultMeleeAbility', () => {
  it('derives range, damage, and cooldown from the stat block', () => {
    const [ability] = defaultMeleeAbility(stats, 0.25);
    expect(ability.kind).toBe(AbilityKind.MELEE);
    expect(ability.id).toBe(DEFAULT_MELEE_ABILITY_ID);
    expect(ability.rangeTiles).toBe(stats.attackRadius);
    expect(ability.cooldown).toBe(stats.attackCooldown);
    expect(ability.windup).toBe(0.25);
    expect(ability.kind === AbilityKind.MELEE && ability.damage).toBe(stats.attack);
  });

  it('returns a stable cached list for the same stat block', () => {
    expect(defaultMeleeAbility(stats, 0.25)).toBe(defaultMeleeAbility(stats, 0.25));
  });
});

describe('selectAbility', () => {
  it('returns null when nothing is in range', () => {
    expect(selectAbility([melee], 10 * TILE_SIZE, {}, TILE_SIZE)).toBeNull();
  });

  it('returns null when the only in-range ability is on cooldown', () => {
    expect(selectAbility([melee], 0.5 * TILE_SIZE, { swing: 0.4 }, TILE_SIZE)).toBeNull();
  });

  it('treats a zero or absent cooldown as ready', () => {
    expect(selectAbility([melee], 0.5 * TILE_SIZE, {}, TILE_SIZE)).toBe(melee);
    expect(selectAbility([melee], 0.5 * TILE_SIZE, { swing: 0 }, TILE_SIZE)).toBe(melee);
  });

  it('prefers the higher-priority ability when both are ready and in range', () => {
    expect(selectAbility([melee, smash], 0.5 * TILE_SIZE, {}, TILE_SIZE)).toBe(smash);
  });

  it('falls back to the filler attack while the signature one is cooling down', () => {
    expect(selectAbility([melee, smash], 0.5 * TILE_SIZE, { smash: 3 }, TILE_SIZE)).toBe(melee);
  });

  it('picks a longer-reaching ability at a distance melee cannot reach', () => {
    expect(selectAbility([melee, smash], 2.5 * TILE_SIZE, {}, TILE_SIZE)).toBe(smash);
  });
});

describe('maxAbilityRangeTiles', () => {
  it('spans the whole list, so an enemy stops at its furthest attack', () => {
    expect(maxAbilityRangeTiles([melee, smash])).toBe(3);
  });
});

describe('enemyAnimPrefix', () => {
  // Regression: this was a hand-written match against a `characters/enemy/<name>` path.
  // When that folder was renamed to `entities/`, every type silently fell through to the
  // shambler's animations, so the bloater and revenant art was loaded and never shown.
  it('derives the prefix from the sprite folder for every registered type', () => {
    expect(enemyAnimPrefix('/sprites/entities/enemy/bloater/')).toBe('enemy_bloater_');
    expect(enemyAnimPrefix('/sprites/entities/enemy/revenant/')).toBe('enemy_revenant_');
    expect(enemyAnimPrefix('/sprites/entities/enemy/shambler/')).toBe('enemy_shambler_');
  });

  it('gives each distinct enemy sprite folder its own prefix', () => {
    const prefixes = enemySpriteFolders().map(enemyAnimPrefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });

  it('resolves a distinct prefix for the bloater and the shambler', () => {
    expect(enemyAnimPrefix(ENEMY_TYPES.bloater.sprite))
      .not.toBe(enemyAnimPrefix(ENEMY_TYPES.shambler.sprite));
  });
});
