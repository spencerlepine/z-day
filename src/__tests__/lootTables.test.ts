import { describe, expect, it } from 'vitest';
import type { MapInteractable } from '../entities/world/InteractableRegistry';
import { overworldAreas, roomMaps } from './helpers/overworldAreas';
import { PLAYER_HUNGER_DRAIN_PER_SECOND } from '../entities/actors/PlayerConfig';
import { LOOT_TABLES, lootEntries } from '../content/lootTables';
import { ENEMY_TYPES } from '../entities/actors/EnemyTypes';
import { ITEM_REGISTRY, ItemId } from '../entities/items/ItemRegistry';
import { BUFF_DEFS, buffsOf } from '../entities/traits/Buffs';
import { Difficulty, DIFFICULTY_RANK } from '../entities/world/Difficulty';
import {
	CHEST_SLOTS,
	INTERACTABLE_DEFS,
	type InteractableDef,
	lootEntryRollsOn,
} from '../entities/world/InteractableRegistry';

/**
 * Locks the loot economy: **containers are the supply line, zombies are not.**
 *
 * Every item has to come out of a container that is actually placed on a map — a table on a type
 * no map uses is as good as no table — or off a hunted deer.
 *
 * The playability floors are keyed on difficulty tier, never on map ids, so they survive the world
 * being regenerated: the early game must keep a player fed and patched up, and the late game must
 * offer the stronger medicine. A hard area is allowed to be hungry. Values are expectations — the
 * average over many seeds — so one unlucky run can fall under them; the floor is the design.
 */

/** Items that are deliberately never container loot. */
const NOT_LOOT: ReadonlySet<string> = new Set([
	// Fed straight to the mounted tank / carried by the Sand Golem — see their registry comments.
	ItemId.AMMO_TANK_SHELL,
	// Fed straight to the infinite-ammo mortar mount — never an inventory drop.
	ItemId.AMMO_MORTAR_SHELL,
	ItemId.POISON_TUBE,
]);

/** Tiers the player is meant to start in, held to the survival floor below. */
const EARLY_GAME = [Difficulty.SAFE, Difficulty.MODERATE];

/**
 * What an early region (an overworld and the rooms behind it) must stock for 15 minutes of careful
 * play: the hunger meter's drain, about one shambler bite (5) a minute, and — at its 15% bleed
 * chance — roughly three bleeds, each needing a bandage.
 */
const EARLY_REGION_FLOOR = { minutes: 15, health: 15 * 5, bandages: 3 };

/** From this tier up, a region must stock this many strong heals (≥ 50 health in one item), on average. */
const LATE_GAME = {
	from: Difficulty.HOSTILE,
	strongHeals: 1,
	strongHealth: 50,
};

const maps = [
	...overworldAreas(),
	...roomMaps<{ difficulty?: string; interactables?: { type: string }[] }>(),
] as {
	id: string;
	difficulty?: string;
	interactables?: MapInteractable[];
}[];

/** Regions keyed by their three-digit prefix, each with its overworld's tier. */
const regions = [...new Set(maps.map((m) => m.id.slice(0, 3)))].map(
	(prefix) => ({
		prefix,
		maps: maps.filter((m) => m.id.startsWith(prefix)),
		tier: (maps.find((m) => m.id === `${prefix}_overworld`)?.difficulty ??
			Difficulty.SAFE) as Difficulty,
	}),
);

const defOf = (type: string): InteractableDef | undefined =>
	(INTERACTABLE_DEFS as Record<string, InteractableDef>)[type];

const placedTypes = new Set<string>(
	maps.flatMap((m) =>
		(m.interactables ?? []).map((i: { type: string }) => i.type),
	),
);

/** Instant heal plus everything a regeneration drip returns over its duration. */
function healthOf(id: string): number {
	const meta = ITEM_REGISTRY[id]?.metadata;
	const regen = buffsOf(meta?._buff).reduce(
		(sum, b) =>
			sum + (BUFF_DEFS[b.type].healPerSecond ?? 0) * b.durationSeconds,
		0,
	);
	return (meta?.healAmount ?? 0) + regen;
}

/** Expected total of `valueOf` over every container on `onMaps`, rolled at each map's own tier. */
function stocked(
	onMaps: typeof maps,
	valueOf: (itemId: string) => number,
): number {
	let sum = 0;
	for (const map of onMaps) {
		for (const placed of map.interactables ?? []) {
			for (const e of defOf(placed.type)?.lootTable ?? []) {
				if (!lootEntryRollsOn(e, map.difficulty ?? Difficulty.SAFE)) continue;
				sum +=
					e.chance * ((e.minQuantity + e.maxQuantity) / 2) * valueOf(e.itemId);
			}
		}
	}
	return sum;
}

describe('loot tables', () => {
	it('puts every item in a container that some map places', () => {
		const reachable = new Set<string>(
			Object.values(LOOT_TABLES).flatMap(lootEntries),
		);
		for (const def of Object.values(ENEMY_TYPES))
			for (const rare of def.rareDrops ?? []) reachable.add(rare.itemId);
		for (const type of placedTypes) {
			for (const e of defOf(type)?.lootTable ?? []) reachable.add(e.itemId);
		}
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
			for (const e of def.lootTable ?? []) {
				expect(e.maxQuantity, `${def.type}: ${e.itemId}`).toBeLessThanOrEqual(
					ITEM_REGISTRY[e.itemId].maxStack,
				);
			}
		}
	});

	it('fits every chest roll in the chest grid', () => {
		for (const def of Object.values(INTERACTABLE_DEFS)) {
			if (def.chestSlots)
				expect(def.lootTable?.length ?? 0, def.type).toBeLessThanOrEqual(
					CHEST_SLOTS,
				);
		}
	});

	it('keeps every early-game region fed and patched up for 15 minutes', () => {
		const early = regions.filter((r) => EARLY_GAME.includes(r.tier));
		// Guard the guard: a world with no early regions would pass vacuously.
		expect(early.length).toBeGreaterThan(0);
		const hunger =
			PLAYER_HUNGER_DRAIN_PER_SECOND * EARLY_REGION_FLOOR.minutes * 60;
		for (const r of early) {
			const food = stocked(
				r.maps,
				(id) => ITEM_REGISTRY[id]?.metadata?.hungerRestore ?? 0,
			);
			const health = stocked(r.maps, healthOf);
			const bandages = stocked(r.maps, (id) => (id === ItemId.BANDAGE ? 1 : 0));
			expect(
				food,
				`region ${r.prefix} stocks ${food.toFixed(0)} hunger`,
			).toBeGreaterThanOrEqual(hunger);
			expect(
				health,
				`region ${r.prefix} heals ${health.toFixed(0)}`,
			).toBeGreaterThanOrEqual(EARLY_REGION_FLOOR.health);
			expect(
				bandages,
				`region ${r.prefix} holds ${bandages.toFixed(1)} bandages`,
			).toBeGreaterThanOrEqual(EARLY_REGION_FLOOR.bandages);
		}
	});

	it('stocks the stronger medicine in the late game', () => {
		// Averaged over each tier rather than held per region: one sparse map shouldn't fail the
		// build, but a tier that stopped offering anything stronger than a bandage should.
		const lateTiers = Object.values(Difficulty).filter(
			(t) => DIFFICULTY_RANK[t] >= DIFFICULTY_RANK[LATE_GAME.from],
		);
		let checked = 0;
		for (const tier of lateTiers) {
			const inTier = regions.filter((r) => r.tier === tier);
			if (inTier.length === 0) continue;
			checked++;
			const strong =
				inTier.reduce(
					(sum, r) =>
						sum +
						stocked(r.maps, (id) =>
							healthOf(id) >= LATE_GAME.strongHealth ? 1 : 0,
						),
					0,
				) / inTier.length;
			expect(
				strong,
				`${tier} regions hold ${strong.toFixed(2)} strong heals each`,
			).toBeGreaterThanOrEqual(LATE_GAME.strongHeals);
		}
		expect(checked).toBeGreaterThan(0);
	});

	it('keeps zombie drops rare — only a boss or wildlife (meat) always drops', () => {
		for (const [type, def] of Object.entries(ENEMY_TYPES)) {
			expect(def.dropChance, type).toBeLessThanOrEqual(
				def.boss || def.wildlife ? 1 : 0.2,
			);
		}
	});
});
