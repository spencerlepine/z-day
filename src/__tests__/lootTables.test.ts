import { describe, expect, it } from 'vitest';
import { overworldAreas } from './helpers/overworldAreas';
import { BALANCE, STRONG_HEAL } from '../content/balance';
import type { RegionFloor } from '../content/balance';
import { LOOT_TABLES, lootEntries } from '../content/lootTables';
import {
	PLAYER_HUNGER_DRAIN_PER_SECOND,
	PLAYER_MAX_HUNGER,
	PLAYER_STATS,
} from '../entities/actors/PlayerConfig';
import { ENEMY_TYPES } from '../content/enemies';
import { ITEM_REGISTRY, ItemId } from '../entities/items/ItemRegistry';
import { Rarity } from '../entities/items/Rarity';
import { Difficulty, DIFFICULTY_RANK } from '../entities/world/Difficulty';
import {
	CHEST_SLOTS,
	INTERACTABLE_DEFS,
	type InteractableDef,
	type LootEntry,
	lootEntryRollsOn,
} from '../entities/world/InteractableRegistry';

/**
 * Locks the loot economy: **containers are the supply line, zombies are not.**
 *
 * Resources never refill, so every overworld area has to stock, in expectation, what a player who
 * reaches it needs to live off it until the next one. The floors come from
 * `content/data/balance/targets.yaml`, keyed on the area's difficulty tier and never on its id, so they
 * survive regenerating the world; the map generator meets them when it writes the maps
 * (`.claude/tools/data/maps/lib/areas/supply.ts`), and these tests prove the written maps, the loot
 * tables and the items still agree. Values are expectations (chance × mean quantity, summed over the
 * containers an area places, a table row gated by `minDifficulty` counted only at or above its tier):
 * one unlucky seed can dip under; the floor is the design.
 */

/** Items that are deliberately never container loot. */
const NOT_LOOT: ReadonlySet<string> = new Set([
	// Fed straight to the mounted tank / carried by the Sand Golem — see their registry comments.
	ItemId.AMMO_TANK_SHELL,
	// Fed straight to the infinite-ammo mortar mount — never an inventory drop.
	ItemId.AMMO_MORTAR_SHELL,
	ItemId.POISON_TUBE,
]);

const RARITY_RANK: Record<Rarity, number> = {
	[Rarity.COMMON]: 0,
	[Rarity.RARE]: 1,
	[Rarity.EPIC]: 2,
	[Rarity.LEGENDARY]: 3,
};

/** The earliest tier a weapon of each rarity may roll on: late gear never drops on an early map. */
const WEAPON_GATE: Partial<Record<Rarity, Difficulty>> = {
	[Rarity.EPIC]: Difficulty.DANGEROUS,
	[Rarity.LEGENDARY]: Difficulty.NIGHTMARE,
};

const START = '001_overworld';
const HARDEST = Difficulty.HELL;

const areas = overworldAreas();
const defOf = (type: string): InteractableDef | undefined =>
	(INTERACTABLE_DEFS as Record<string, InteractableDef>)[type];
const tierOf = (a: { difficulty: string }) => a.difficulty as Difficulty;
const isAmmo = (id: string) => /^ammo/.test(id) && !NOT_LOOT.has(id);
const rarityOf = (id: string): Rarity =>
	ITEM_REGISTRY[id]?.metadata?._rarity ?? Rarity.COMMON;
const isWeapon = (id: string) => {
	const item = ITEM_REGISTRY[id];
	return (
		!!item &&
		(item.category === 'guns' || item.category === 'handheldWeapons') &&
		id !== ItemId.CROWBAR &&
		!isAmmo(id) &&
		!item.metadata?.hungerRestore
	);
};
/** Opening the container needs a tool: its loot is gated. */
const gated = (type: string) => !!defOf(type)?.requiresInventory;

type Metric = keyof RegionFloor;
const METRICS: Metric[] = [
	'minutes',
	'health',
	'bandages',
	'strongHeals',
	'ammo',
	'crowbar',
	'weapons',
];
/** Metrics that count only containers a player can open bare-handed. */
const FREE_ONLY = new Set<Metric>(['minutes', 'bandages', 'crowbar']);

/** What one loot entry contributes to each metric at `tier`, in expectation. */
function contribution(e: LootEntry, tier: Difficulty): Record<Metric, number> {
	const out = Object.fromEntries(METRICS.map((m) => [m, 0])) as Record<
		Metric,
		number
	>;
	if (!lootEntryRollsOn(e, tier)) return out;
	const item = ITEM_REGISTRY[e.itemId];
	if (!item) return out;
	const q = e.chance * ((e.minQuantity + e.maxQuantity) / 2);
	const heal = item.metadata?.healAmount ?? 0;
	out.minutes =
		((item.metadata?.hungerRestore ?? 0) * q) /
		(PLAYER_HUNGER_DRAIN_PER_SECOND * 60);
	out.health = heal * q;
	out.bandages = e.itemId === ItemId.BANDAGE ? q : 0;
	out.strongHeals = heal >= STRONG_HEAL ? q : 0;
	out.ammo = isAmmo(e.itemId) ? q : 0;
	out.crowbar = e.itemId === ItemId.CROWBAR ? q : 0;
	out.weapons =
		isWeapon(e.itemId) &&
		RARITY_RANK[rarityOf(e.itemId)] >= RARITY_RANK[BALANCE.tiers[tier]]
			? q
			: 0;
	return out;
}

/** An area's expected stock per metric, free-only metrics counting only tool-free containers. */
function stockOf(area: {
	difficulty: string;
	interactables: { type: string }[];
}): Record<Metric, number> {
	const tier = tierOf(area);
	const sum = Object.fromEntries(METRICS.map((m) => [m, 0])) as Record<
		Metric,
		number
	>;
	for (const placed of area.interactables) {
		const free = !gated(placed.type);
		for (const e of defOf(placed.type)?.lootTable ?? []) {
			const c = contribution(e, tier);
			for (const m of METRICS) if (free || !FREE_ONLY.has(m)) sum[m] += c[m];
		}
	}
	return sum;
}

describe('loot economy: the supply line', () => {
	it('keeps the balance reference in step with the player', () => {
		expect(BALANCE.reference.health).toBe(PLAYER_STATS.health);
		expect(BALANCE.reference.hunger).toBe(PLAYER_MAX_HUNGER);
		expect(BALANCE.reference.hungerMinutes).toBeCloseTo(
			PLAYER_MAX_HUNGER / (PLAYER_HUNGER_DRAIN_PER_SECOND * 60),
		);
	});

	it('lists a region floor for every tier', () => {
		for (const tier of Object.values(Difficulty)) {
			const floor = BALANCE['region-floors'][tier];
			expect(floor, tier).toBeDefined();
			for (const m of METRICS)
				expect(floor[m], `${tier}.${m}`).toBeGreaterThanOrEqual(0);
		}
	});

	it('puts every item in a container that some map places', () => {
		const placedTypes = new Set(
			areas.flatMap((a) => a.interactables.map((i) => i.type)),
		);
		const reachable = new Set<string>(
			Object.values(LOOT_TABLES).flatMap(lootEntries),
		);
		// A kill rolls its table's entries too (the bear's claw).
		for (const def of Object.values(ENEMY_TYPES))
			for (const e of LOOT_TABLES[def.lootTableId ?? '']?.entries ?? [])
				reachable.add(e.itemId);
		for (const type of placedTypes)
			for (const e of defOf(type)?.lootTable ?? []) reachable.add(e.itemId);
		const missing = Object.keys(ITEM_REGISTRY).filter(
			(id) => !NOT_LOOT.has(id) && !reachable.has(id),
		);
		expect(missing, 'items no placed container can drop').toEqual([]);
	});

	it('names only real items', () => {
		for (const def of Object.values(INTERACTABLE_DEFS)) {
			for (const e of def.lootTable ?? [])
				expect(
					ITEM_REGISTRY[e.itemId],
					`${def.type}: ${e.itemId}`,
				).toBeDefined();
		}
	});

	it('fits every roll in a single stack', () => {
		for (const def of Object.values(INTERACTABLE_DEFS)) {
			for (const e of def.lootTable ?? [])
				expect(e.maxQuantity, `${def.type}: ${e.itemId}`).toBeLessThanOrEqual(
					ITEM_REGISTRY[e.itemId].maxStack,
				);
		}
	});

	it('fits every chest roll in the chest grid, even on the hardest tier', () => {
		for (const def of Object.values(INTERACTABLE_DEFS)) {
			if (!def.chestSlots) continue;
			const rolling = (def.lootTable ?? []).filter((e) =>
				lootEntryRollsOn(e, HARDEST),
			);
			expect(rolling.length, def.type).toBeLessThanOrEqual(CHEST_SLOTS);
		}
	});
});

describe('loot economy: every area stocks its tier', () => {
	// Guard the guard: a world with no areas would pass vacuously.
	it('has overworld areas on more than one tier', () => {
		expect(areas.length).toBeGreaterThan(0);
		expect(new Set(areas.map(tierOf)).size).toBeGreaterThan(1);
	});

	it.each(areas.map((a) => [a.id, tierOf(a), a] as const))(
		'%s (%s) meets its region floor',
		(_, tier, area) => {
			const floor = BALANCE['region-floors'][tier];
			expect(floor, `no floor for tier ${tier}`).toBeDefined();
			const stock = stockOf(area);
			for (const m of METRICS) {
				expect(
					stock[m],
					`${area.id} stocks ${stock[m].toFixed(1)} ${m}, its ${tier} floor is ${floor[m]}`,
				).toBeGreaterThanOrEqual(floor[m] - 1e-9);
			}
		},
	);

	it('averages more strong medicine per area on each harder tier', () => {
		// Monotone by tier average, not per area: a sparse map may not fail the build, but a tier
		// that stopped offering more than the one below it would.
		const tiers = Object.values(Difficulty).filter((t) =>
			areas.some((a) => tierOf(a) === t),
		);
		const mean = (t: Difficulty) => {
			const on = areas.filter((a) => tierOf(a) === t);
			return on.reduce((s, a) => s + stockOf(a).strongHeals, 0) / on.length;
		};
		for (let k = 1; k < tiers.length; k++) {
			expect(
				mean(tiers[k]),
				`${tiers[k]} averages less strong medicine than ${tiers[k - 1]}`,
			).toBeGreaterThanOrEqual(mean(tiers[k - 1]));
		}
	});
});

describe('loot economy: progression', () => {
	it('starts the player on an early tier, beside early tiers', () => {
		const start = areas.find((a) => a.id === START);
		expect(start).toBeDefined();
		expect(DIFFICULTY_RANK[tierOf(start!)]).toBeLessThanOrEqual(
			DIFFICULTY_RANK[Difficulty.MODERATE],
		);
	});

	it('gates epic and legendary weapons behind their tiers', () => {
		// Container tables only: a kill's trophy (the bear's claw) is gated by where its mob spawns.
		const mobTables = new Set(
			Object.values(ENEMY_TYPES).map((def) => def.lootTableId),
		);
		for (const [tableId, table] of Object.entries(LOOT_TABLES)) {
			if (mobTables.has(tableId)) continue;
			for (const e of table.entries) {
				if (!isWeapon(e.itemId)) continue;
				const gate = WEAPON_GATE[rarityOf(e.itemId)];
				if (!gate) continue;
				expect(
					DIFFICULTY_RANK[e.minDifficulty ?? Difficulty.SAFE],
					`${tableId}: ${e.itemId} (${rarityOf(e.itemId)}) rolls before ${gate}`,
				).toBeGreaterThanOrEqual(DIFFICULTY_RANK[gate]);
			}
		}
	});

	it('makes the gating tools findable without themselves', () => {
		// The crowbar opens the metal containers; wire cutters open the chain-link pockets. Both must
		// come out of containers that open bare-handed, somewhere in the world, more than once.
		const free = (id: string) =>
			areas.reduce(
				(sum, a) =>
					sum +
					a.interactables
						.filter((i) => !gated(i.type))
						.reduce(
							(s, i) =>
								s +
								(defOf(i.type)?.lootTable ?? [])
									.filter(
										(e) => e.itemId === id && lootEntryRollsOn(e, tierOf(a)),
									)
									.reduce(
										(n, e) =>
											n + e.chance * ((e.minQuantity + e.maxQuantity) / 2),
										0,
									),
							0,
						),
				0,
			);
		expect(
			free(ItemId.CROWBAR),
			'crowbars in free containers',
		).toBeGreaterThanOrEqual(3);
		expect(
			free(ItemId.WIRE_CUTTERS),
			'wire cutters in free containers',
		).toBeGreaterThanOrEqual(1);
	});

	it('keeps zombie drops rare — only a boss or wildlife (meat) always drops', () => {
		for (const [type, def] of Object.entries(ENEMY_TYPES)) {
			const table = def.lootTableId ? LOOT_TABLES[def.lootTableId] : null;
			expect(table?.dropChance ?? 0, type).toBeLessThanOrEqual(
				def.boss || def.wildlife ? 1 : 0.2,
			);
		}
	});

	it('gives every hostile mob and boss a loot table that exists', () => {
		for (const [type, def] of Object.entries(ENEMY_TYPES))
			if (def.lootTableId)
				expect(LOOT_TABLES[def.lootTableId], type).toBeDefined();
	});
});
