// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { describe, expect, it } from 'vitest';
import { meta } from '../../contract/meta';

/**
 * The v1 contract, written out literally. Every list is ordered: its order is the index a trained
 * network's one-hot encoding uses, so a rename, a reorder or a removal is a break even when the
 * set of values is unchanged.
 */
const FROZEN_V1 = {
	schema_version: 1,
	tick_rate: 60,
	buttons: ['A', 'B', 'X', 'Y', 'L', 'R', 'ZL', 'ZR', 'PLUS', 'MINUS'],
	dpad: [
		'none',
		'up',
		'down',
		'left',
		'right',
		'up_left',
		'up_right',
		'down_left',
		'down_right',
	],
	event_types: [
		'room_entered',
		'enemy_killed',
		'animal_killed',
		'item_picked_up',
		'item_dropped',
		'item_used',
		'item_equipped',
		'damage_taken',
		'healed',
		'debuff_added',
		'debuff_removed',
		'chest_opened',
		'door_unlocked',
		'sleep_started',
		'sleep_ended',
		'sleep_refused',
		'dog_tamed',
		'dog_died',
		'object_placed',
		'menu_opened',
		'menu_closed',
		'player_died',
	],
	observation_sizes: {
		tile_grid: 15,
		entity_slots: 16,
		inventory_slots: 128,
		weapon_slots: 5,
		debuff_flags: 16,
	},
	tile_categories: [
		'floor',
		'wall',
		'water',
		'door_open',
		'door_locked',
		'fence_locked',
		'bed',
		'chest',
		'hazard',
		'placed_object',
		'unknown',
	],
	entity_categories: [
		'none',
		'enemy',
		'boss',
		'animal',
		'dog_wild',
		'dog_tamed',
		'ground_item',
		'interactable',
		'placed_object',
	],
	item_categories: [
		'none',
		'food',
		'medicine',
		'bandage',
		'melee',
		'firearm',
		'ammo',
		'throwable',
		'tool',
		'key',
		'buildable',
		'armor',
		'other',
	],
	debuff_categories: [
		'bleeding',
		'starving',
		'burning',
		'poisoned',
		'shocked',
		'slowed',
		'other',
		'chilled',
		'overheated',
		'irradiated',
	],
	menu_surfaces: [
		'none',
		'inventory',
		'chest',
		'map',
		'pause',
		'dialog',
		'build',
		'mounted',
		'dead',
	],
	menu_cursor_regions: [
		'none',
		'grid',
		'armor_row',
		'weapon_row',
		'chest_grid',
		'chest_inventory',
		'list',
	],
	input_modes: ['gameplay', 'inventory', 'pause', 'dialog', 'map', 'mounted'],
	inventory_sub_modes: ['none', 'default', 'item_action', 'slot_select'],
	pickup_sources: ['ground', 'chest', 'placed'],
	equip_slots: ['weapon', 'headgear', 'armor', 'shoes', 'backpack'],
	sleep_refusals: ['daytime', 'combat'],
	facings: [
		'down',
		'up',
		'left',
		'right',
		'down_left',
		'down_right',
		'up_left',
		'up_right',
	],
} as const;

type ListKey = {
	[K in keyof typeof FROZEN_V1]: (typeof FROZEN_V1)[K] extends readonly string[]
		? K
		: never;
}[keyof typeof FROZEN_V1];
const LIST_KEYS = (Object.keys(FROZEN_V1) as (keyof typeof FROZEN_V1)[]).filter(
	(k): k is ListKey => Array.isArray(FROZEN_V1[k]),
);

describe('meta() — frozen v1 snapshot', () => {
	it('reports schema_version 1, its tick rate and a game version', () => {
		const m = meta();
		expect(m.schema_version).toBe(FROZEN_V1.schema_version);
		expect(m.tick_rate).toBe(FROZEN_V1.tick_rate);
		expect(typeof m.game_version).toBe('string');
		expect(m.game_version.length).toBeGreaterThan(0);
	});

	it('pins the observation sizes exactly', () => {
		expect(meta().observation_sizes).toEqual(FROZEN_V1.observation_sizes);
	});

	for (const key of LIST_KEYS) {
		it(`pins ${key} exactly, in order`, () => {
			expect(meta()[key]).toEqual(FROZEN_V1[key]);
		});
	}
});

describe('meta() — append-only', () => {
	for (const key of LIST_KEYS) {
		it(`keeps today's ${key} as a prefix of the live list`, () => {
			const live = meta()[key] as readonly string[];
			expect(live.slice(0, FROZEN_V1[key].length)).toEqual(FROZEN_V1[key]);
		});
	}

	it('lists no value twice', () => {
		for (const key of LIST_KEYS) {
			const live = meta()[key] as readonly string[];
			expect(new Set(live).size, key).toBe(live.length);
		}
	});

	it('spells every enum value in snake_case (button names excepted)', () => {
		for (const key of LIST_KEYS) {
			if (key === 'buttons') continue;
			for (const value of meta()[key] as readonly string[])
				expect(value, `${key}: ${value}`).toMatch(/^[a-z][a-z0-9_]*$/);
		}
	});
});
