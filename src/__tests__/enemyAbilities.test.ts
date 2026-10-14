import { describe, it, expect } from 'vitest';
import {
	AbilityKind,
	DEFAULT_MELEE_ABILITY_ID,
	defaultMeleeAbility,
	EnemyAbility,
	holdRangeTiles,
	maxAbilityRangeTiles,
	rollAbilityCooldown,
	selectAbility,
	ThrowGrenadeAbility,
} from '../entities/actors/EnemyAbilities';
import {
	ENEMY_TYPES,
	EnemyStats,
	enemyAnimPrefix,
	enemySpriteFolders,
} from '../entities/actors/EnemyTypes';

const TILE_SIZE = 16;

const stats: EnemyStats = {
	health: 50,
	attack: 7,
	speed: 1,
	attackRadius: 1.5,
	attackCooldown: 1.2,
	awarenessRadius: 4,
	hitboxW: 12,
	hitboxH: 14,
	hitboxOffsetX: 6,
	hitboxOffsetY: 9,
};

const melee: EnemyAbility = {
	kind: AbilityKind.MELEE,
	id: 'swing',
	damage: 10,
	rangeTiles: 1,
	cooldown: 1,
	windup: 0.1,
};
const smash: EnemyAbility = {
	kind: AbilityKind.GROUND_SMASH,
	id: 'smash',
	damage: 40,
	rangeTiles: 3,
	radiusTiles: 4,
	cooldown: 6,
	windup: 0.6,
	priority: 10,
};

describe('defaultMeleeAbility', () => {
	it('derives range, damage, and cooldown from the stat block', () => {
		const [ability] = defaultMeleeAbility(stats, 0.25);
		expect(ability.kind).toBe(AbilityKind.MELEE);
		expect(ability.id).toBe(DEFAULT_MELEE_ABILITY_ID);
		expect(ability.rangeTiles).toBe(stats.attackRadius);
		expect(ability.cooldown).toBe(stats.attackCooldown);
		expect(ability.windup).toBe(0.25);
		expect(ability.kind === AbilityKind.MELEE && ability.damage).toBe(
			stats.attack,
		);
	});

	it('returns a stable cached list for the same stat block', () => {
		expect(defaultMeleeAbility(stats, 0.25)).toBe(
			defaultMeleeAbility(stats, 0.25),
		);
	});
});

describe('selectAbility', () => {
	it('returns null when nothing is in range', () => {
		expect(selectAbility([melee], 10 * TILE_SIZE, {}, TILE_SIZE)).toBeNull();
	});

	it('returns null when the only in-range ability is on cooldown', () => {
		expect(
			selectAbility([melee], 0.5 * TILE_SIZE, { swing: 0.4 }, TILE_SIZE),
		).toBeNull();
	});

	it('treats a zero or absent cooldown as ready', () => {
		expect(selectAbility([melee], 0.5 * TILE_SIZE, {}, TILE_SIZE)).toBe(melee);
		expect(
			selectAbility([melee], 0.5 * TILE_SIZE, { swing: 0 }, TILE_SIZE),
		).toBe(melee);
	});

	it('prefers the higher-priority ability when both are ready and in range', () => {
		expect(selectAbility([melee, smash], 0.5 * TILE_SIZE, {}, TILE_SIZE)).toBe(
			smash,
		);
	});

	it('falls back to the filler attack while the signature one is cooling down', () => {
		expect(
			selectAbility([melee, smash], 0.5 * TILE_SIZE, { smash: 3 }, TILE_SIZE),
		).toBe(melee);
	});

	it('picks a longer-reaching ability at a distance melee cannot reach', () => {
		expect(selectAbility([melee, smash], 2.5 * TILE_SIZE, {}, TILE_SIZE)).toBe(
			smash,
		);
	});
});

describe('maxAbilityRangeTiles', () => {
	it('spans the whole list, so an enemy stops at its furthest attack', () => {
		expect(maxAbilityRangeTiles([melee, smash])).toBe(3);
	});
});

describe('the grenade throw ability', () => {
	const grenade = ENEMY_TYPES['soldier-zombie'].abilities!.find(
		(a): a is ThrowGrenadeAbility => a.kind === AbilityKind.THROW_GRENADE,
	)!;
	const bloater = ENEMY_TYPES['soldier-zombie'].abilities!;

	it('is declared by the bloater with a finite charge count and a post-throw shuffle', () => {
		expect(grenade.maxUses).toBeGreaterThan(0);
		expect(grenade.repositionAfterUse).toBeDefined();
		expect(grenade.holdAtRange).toBe(true);
	});

	it('is selected at throwing range, where the filler melee cannot reach', () => {
		expect(selectAbility(bloater, 4 * TILE_SIZE, {}, TILE_SIZE)).toBe(grenade);
	});

	it('outranks the filler melee even at contact range, on priority', () => {
		expect(selectAbility(bloater, 0.5 * TILE_SIZE, {}, TILE_SIZE)).toBe(
			grenade,
		);
	});

	it('falls back to the melee while the throw is cooling down', () => {
		const melee = selectAbility(
			bloater,
			1 * TILE_SIZE,
			{ grenade: 1.2 },
			TILE_SIZE,
		);
		expect(melee?.kind).toBe(AbilityKind.MELEE);
	});

	// Out of grenades is expressed through the `isUsable` gate, since the remaining charge
	// count lives on the enemy rather than in the ability data.
	it('is not selected once the enemy is out of grenades', () => {
		const notThrowable = (a: EnemyAbility) =>
			a.kind !== AbilityKind.THROW_GRENADE;
		expect(
			selectAbility(bloater, 4 * TILE_SIZE, {}, TILE_SIZE, notThrowable),
		).toBeNull();
		// At contact range the enemy is still dangerous — it swings instead.
		expect(
			selectAbility(bloater, 1 * TILE_SIZE, {}, TILE_SIZE, notThrowable)?.kind,
		).toBe(AbilityKind.MELEE);
	});

	it('stops the enemy at throwing range, and at contact range once the throw is unusable', () => {
		expect(holdRangeTiles(bloater)).toBe(grenade.rangeTiles);
		// A blocked or spent throw collapses the stand-off, so the enemy resumes closing.
		expect(
			holdRangeTiles(bloater, (a) => a.kind !== AbilityKind.THROW_GRENADE),
		).toBe(0);
		// Nothing holds a melee-only type back.
		expect(holdRangeTiles([melee, smash])).toBe(0);
	});
});

describe('rollAbilityCooldown', () => {
	it('returns the flat cooldown when no jitter is declared', () => {
		expect(rollAbilityCooldown(melee)).toBe(melee.cooldown);
	});

	it('stays inside the declared spread, so throwers de-sync without drifting', () => {
		const jittered: EnemyAbility = {
			...melee,
			cooldown: 1.85,
			cooldownJitter: 0.65,
		};
		const rolls = Array.from({ length: 200 }, () =>
			rollAbilityCooldown(jittered),
		);
		expect(Math.min(...rolls)).toBeGreaterThanOrEqual(1.2);
		expect(Math.max(...rolls)).toBeLessThanOrEqual(2.5);
		expect(new Set(rolls).size).toBeGreaterThan(1);
	});

	it('never returns a negative cooldown, however wide the jitter', () => {
		const wild: EnemyAbility = { ...melee, cooldown: 0.1, cooldownJitter: 5 };
		for (let i = 0; i < 50; i++)
			expect(rollAbilityCooldown(wild)).toBeGreaterThanOrEqual(0);
	});
});

describe('enemyAnimPrefix', () => {
	// Regression: this was a hand-written match against a `characters/enemy/<name>` path.
	// When that folder was renamed to `entities/`, every type silently fell through to the
	// shambler's animations, so the bloater and placeholder-zombie art was loaded and never shown.
	it('derives the prefix from the sprite folder for every registered type', () => {
		expect(
			enemyAnimPrefix('/art/world/characters/hostile/enemies/bloater/'),
		).toBe('enemy_bloater_');
		expect(
			enemyAnimPrefix(
				'/art/world/characters/hostile/enemies/placeholder-zombie/',
			),
		).toBe('enemy_placeholder-zombie_');
		expect(
			enemyAnimPrefix('/art/world/characters/hostile/enemies/shambler/'),
		).toBe('enemy_shambler_');
	});

	it('gives each distinct enemy sprite folder its own prefix', () => {
		const prefixes = enemySpriteFolders().map(enemyAnimPrefix);
		expect(new Set(prefixes).size).toBe(prefixes.length);
	});

	it('resolves a distinct prefix for the sand golem and the walker', () => {
		expect(enemyAnimPrefix(ENEMY_TYPES['sand-golem-boss'].sprite)).not.toBe(
			enemyAnimPrefix(ENEMY_TYPES['walker-zombie'].sprite),
		);
	});
});
