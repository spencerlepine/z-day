import { describe, expect, it } from 'vitest';
import { BALANCE } from '../content/balance';
import { ENEMY_TYPES } from '../content/enemies';
import { ENEMY_SPAWNING } from '../content/enemySpawning';
import { SPAWN_TABLES } from '../content/spawnTables';
import type { EnemyTypeDef } from '../entities/actors/EnemyTypes';
import { PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { Difficulty } from '../entities/world/Difficulty';
import { overworldManifest } from './helpers/overworldAreas';

/**
 * Holds every enemy to its role's bands (`content/data/balance/targets.yaml`) on every tier it can
 * spawn on (.dev/GAME-BALANCE-DESIGN.md §4, §9): health is per type and never scaled per area, so a
 * type that spawns on several tiers must fit its band against each tier's expected weapon.
 *
 *   time to kill   health / the midpoint DPS of the weapon rarity the tier expects (`tiers`)
 *   hits to kill   the player's health / the type's heaviest single hit (its abilities, or `stats.attack`)
 *
 * Where a type spawns is read from the spawn tables (a wave or static table's `tiers`; a static
 * table stands outside every area, on the wilderness tier) and, for a boss, from the overworld map
 * that names it. A type that spawns nowhere is not held to anything yet.
 */
const TIERS = Object.values(Difficulty).filter((t) => t !== Difficulty.SAFE);

function midDps(tier: Difficulty): number {
	const band = BALANCE['dps-bands'][BALANCE.tiers[tier]];
	return ((band.min ?? 0) + band.max) / 2;
}

/** The heaviest hit a type lands: its abilities' damage, or its stat melee when it has none. Passive types never hit. */
function heaviestHit(def: EnemyTypeDef): number {
	if (def.passive) return 0;
	if (!def.abilities) return def.stats.attack;
	return Math.max(...def.abilities.map((a) => ('damage' in a ? a.damage : 0)));
}

/** Every tier each hostile type can spawn on, from the spawn tables. */
const spawnTiers = new Map<string, Set<Difficulty>>();
for (const table of Object.values(SPAWN_TABLES)) {
	const tiers = table.placement
		? [ENEMY_SPAWNING.overworld.wildernessTier]
		: table.tiers.length > 0
			? table.tiers
			: TIERS;
	for (const { mobId } of table.entries) {
		if (!(mobId in ENEMY_TYPES)) continue;
		const set = spawnTiers.get(mobId) ?? new Set();
		for (const t of tiers) set.add(t);
		spawnTiers.set(mobId, set);
	}
}
/** Each boss's area tier, from the overworld maps that name one. */
const bossTiers = new Map<string, Difficulty>();
for (const area of overworldManifest().areas)
	if (area.boss) bossTiers.set(area.boss.type, area.difficulty as Difficulty);

const cases = [
	...[...spawnTiers].flatMap(([id, tiers]) =>
		[...tiers].map((tier) => [id, tier] as const),
	),
	...[...bossTiers].map(([id, tier]) => [id, tier] as const),
];

describe('enemy balance: every type fits its role on every tier it spawns on', () => {
	it('spawns something on every tier but safe', () => {
		for (const tier of TIERS)
			expect(
				cases.some(([id, t]) => t === tier && !ENEMY_TYPES[id].boss),
				tier,
			).toBe(true);
	});

	it('gives every role a band', () => {
		for (const def of Object.values(ENEMY_TYPES)) {
			expect(BALANCE['time-to-kill'][def.role], def.role).toBeDefined();
			expect(BALANCE['hits-to-kill-player'][def.role], def.role).toBeDefined();
		}
	});

	it.each(cases)('%s on %s: time to kill in its role band', (id, tier) => {
		const def = ENEMY_TYPES[id];
		const band = BALANCE['time-to-kill'][def.role];
		const ttk = def.stats.health / midDps(tier);
		expect(
			ttk,
			`${id} (${def.role}) dies in ${ttk.toFixed(1)} s`,
		).toBeGreaterThanOrEqual(band.min);
		expect(
			ttk,
			`${id} (${def.role}) dies in ${ttk.toFixed(1)} s`,
		).toBeLessThanOrEqual(band.max);
	});

	it.each(cases)('%s on %s: takes enough hits to kill the player', (id) => {
		const def = ENEMY_TYPES[id];
		const hit = heaviestHit(def);
		const hits = hit > 0 ? Math.ceil(PLAYER_STATS.health / hit) : Infinity;
		expect(hits, `${id} (${def.role}) hits for ${hit}`).toBeGreaterThanOrEqual(
			BALANCE['hits-to-kill-player'][def.role],
		);
	});

	it('never puts a boss in a wave or static table', () => {
		for (const id of spawnTiers.keys())
			expect(ENEMY_TYPES[id].boss, id).toBeUndefined();
	});

	it('places each boss on at most one area, and never on the start area', () => {
		const named = overworldManifest()
			.areas.filter((a) => a.boss)
			.map((a) => a.boss!.type);
		expect(new Set(named).size).toBe(named.length);
		expect(
			overworldManifest().areas.find((a) => a.id === '001_overworld')?.boss,
		).toBeUndefined();
	});
});
