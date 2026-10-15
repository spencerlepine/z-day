// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { contractInputMode, InputMode } from '../../components/Input';
import {
	ContractInputMode,
	DebuffCategory,
	debuffContractCategory,
	enemyContractCategory,
	EntityCategory,
	interactableTileCategory,
	itemContractCategory,
	ItemCategoryContract,
	type ItemCategoryFacts,
	TileCategory,
} from '../../contract/Categories';
import { ContractEventType } from '../../contract/Events';
import {
	enemyContractCategoryOf,
	interactableTileCategoryOf,
	itemContractCategoryOf,
	placedObjectTileCategoryOf,
} from '../../entities/ContractContent';
import { ENEMY_TYPES } from '../../entities/actors/EnemyTypes';
import { ItemCategory } from '../../entities/items/ItemCategory';
import { ItemId } from '../../entities/items/ItemId';
import { ITEM_REGISTRY, type ItemDef } from '../../entities/items/ItemRegistry';
import { WeaponType } from '../../entities/items/WeaponType';
import { DebuffType } from '../../entities/traits/Debuffs';
import { INTERACTABLE_DEFS } from '../../entities/world/InteractableRegistry';
import { MapObjectState } from '../../entities/world/MapObjectState';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import {
	addEnemy,
	drained,
	DUMMY_ENEMY,
	DUMMY_FOOD,
	DUMMY_TRINKET,
	freshGame,
	liveSource,
	placePlayerAt,
	registerDummyEnemies,
	registerDummyItems,
	ROOM_CHUNK,
} from './fixtures';

/**
 * Items that may legitimately have no role the policy can act on. Anything else landing on
 * `other` means a new item shipped without a contract category — give its definition the
 * metadata that places it (see the chain in `itemContractCategory`), or, if it truly has no
 * role, add it here.
 */
const MAY_BE_OTHER: ReadonlySet<string> = new Set([ItemId.JOURNAL]);

describe('every registered item maps to a contract category', () => {
	it('none is unmapped, and only the allowlist is other', () => {
		for (const id of Object.values(ItemId)) {
			const category = itemContractCategoryOf(id);
			expect(Object.values(ItemCategoryContract), id).toContain(category);
			expect(category, `${id} is registered but maps to none`).not.toBe(
				ItemCategoryContract.NONE,
			);
			if (!MAY_BE_OTHER.has(id)) {
				expect(
					category,
					`${id} has no contract category — see MAY_BE_OTHER in categories.test.ts`,
				).not.toBe(ItemCategoryContract.OTHER);
			}
		}
	});

	it('maps every registry entry, not just the ItemId list', () => {
		for (const id of Object.keys(ITEM_REGISTRY)) {
			expect(itemContractCategoryOf(id), id).not.toBe(
				ItemCategoryContract.NONE,
			);
		}
		expect(itemContractCategoryOf('no_such_item')).toBe(
			ItemCategoryContract.NONE,
		);
	});
});

describe('the item precedence chain', () => {
	const NO_FACTS: ItemCategoryFacts = {
		isKey: false,
		isUnlockTool: false,
		isAmmo: false,
		healsOverTime: false,
	};
	const def = (
		over: Partial<ItemDef>,
		metadata: ItemDef['metadata'] = {},
	): ItemDef => ({
		id: 'x',
		name: 'x',
		description: '',
		category: ItemCategory.MISC,
		sprite: 'x',
		droppable: true,
		consumable: false,
		stackable: false,
		maxStack: 1,
		metadata,
		...over,
	});
	const cases: [
		string,
		ItemDef,
		Partial<ItemCategoryFacts>,
		ItemCategoryContract,
	][] = [
		[
			'a lock names it as a key',
			def({}),
			{ isKey: true },
			ItemCategoryContract.KEY,
		],
		[
			'worn gear',
			def({ category: ItemCategory.ARMOR }, { _equipType: 'vest' as never }),
			{},
			ItemCategoryContract.ARMOR,
		],
		[
			'stops bleeding, even if it heals too',
			def({ consumable: true }, { _cures: [DebuffType.BLEED], healAmount: 50 }),
			{},
			ItemCategoryContract.BANDAGE,
		],
		[
			'heals',
			def({ consumable: true }, { healAmount: 10 }),
			{},
			ItemCategoryContract.MEDICINE,
		],
		[
			'heals over time',
			def({ consumable: true }),
			{ healsOverTime: true },
			ItemCategoryContract.MEDICINE,
		],
		[
			'feeds',
			def({ consumable: true }, { hungerRestore: 10 }),
			{},
			ItemCategoryContract.FOOD,
		],
		[
			'heals and feeds',
			def({ consumable: true }, { healAmount: 5, hungerRestore: 10 }),
			{},
			ItemCategoryContract.MEDICINE,
		],
		[
			'any other consumable',
			def({ consumable: true }),
			{},
			ItemCategoryContract.MEDICINE,
		],
		[
			'placed in build mode',
			def({ category: ItemCategory.PLACEABLE }, { _placeable: true }),
			{},
			ItemCategoryContract.BUILDABLE,
		],
		[
			'swings and opens a lock',
			def({}, { _weaponType: WeaponType.MELEE }),
			{ isUnlockTool: true },
			ItemCategoryContract.TOOL,
		],
		[
			'swings',
			def({}, { _weaponType: WeaponType.MELEE }),
			{},
			ItemCategoryContract.MELEE,
		],
		[
			'shoots',
			def({}, { _weaponType: WeaponType.RANGED }),
			{},
			ItemCategoryContract.FIREARM,
		],
		[
			'launches',
			def({}, { _weaponType: WeaponType.LAUNCHER }),
			{},
			ItemCategoryContract.FIREARM,
		],
		[
			'sprays',
			def({}, { _weaponType: WeaponType.SPRAY }),
			{},
			ItemCategoryContract.FIREARM,
		],
		[
			'is thrown, even if a launcher fires it',
			def({}, { _weaponType: WeaponType.THROWABLE }),
			{ isAmmo: true },
			ItemCategoryContract.THROWABLE,
		],
		[
			'is fired by a weapon',
			def({ category: ItemCategory.GUNS }),
			{ isAmmo: true },
			ItemCategoryContract.AMMO,
		],
		[
			'sorts as throwable',
			def({ category: ItemCategory.THROWABLE }),
			{},
			ItemCategoryContract.THROWABLE,
		],
		[
			'sorts as a tool',
			def({ category: ItemCategory.TOOL }),
			{},
			ItemCategoryContract.TOOL,
		],
		['has no role', def({}), {}, ItemCategoryContract.OTHER],
	];
	for (const [label, item, facts, expected] of cases) {
		it(`${label} → ${expected}`, () => {
			expect(itemContractCategory(item, { ...NO_FACTS, ...facts })).toBe(
				expected,
			);
		});
	}

	it('maps a missing definition to none', () => {
		expect(itemContractCategory(undefined, NO_FACTS)).toBe(
			ItemCategoryContract.NONE,
		);
	});
});

describe('every enemy type maps to enemy or boss', () => {
	it('by its boss block alone', () => {
		for (const [type, typeDef] of Object.entries(ENEMY_TYPES)) {
			const category = enemyContractCategoryOf(type);
			expect([EntityCategory.ENEMY, EntityCategory.BOSS], type).toContain(
				category,
			);
			expect(category, type).toBe(
				typeDef.boss ? EntityCategory.BOSS : EntityCategory.ENEMY,
			);
		}
		expect(enemyContractCategory({ boss: undefined })).toBe(
			EntityCategory.ENEMY,
		);
	});
});

describe('every interactable and tile kind maps to a tile category', () => {
	it('in every state, as a passage or not', () => {
		for (const def of Object.values(INTERACTABLE_DEFS)) {
			for (const state of Object.values(MapObjectState)) {
				for (const destination of [undefined, 'somewhere']) {
					const category = interactableTileCategoryOf(
						def,
						{ destination },
						state,
					);
					expect(
						Object.values(TileCategory),
						`${def.type}/${state}/${destination}`,
					).toContain(category);
					expect(category).not.toBe(TileCategory.UNKNOWN);
				}
			}
		}
	});

	it('reads a door, a fence and a chest by what they do', () => {
		const facts = {
			isChest: false,
			isPassage: true,
			opensOnDamage: true,
			open: false,
			solid: true,
		};
		expect(interactableTileCategory(facts)).toBe(TileCategory.DOOR_LOCKED);
		expect(
			interactableTileCategory({ ...facts, open: true, solid: false }),
		).toBe(TileCategory.DOOR_OPEN);
		expect(interactableTileCategory({ ...facts, isPassage: false })).toBe(
			TileCategory.FENCE_LOCKED,
		);
		expect(
			interactableTileCategory({
				...facts,
				isPassage: false,
				open: true,
				solid: false,
			}),
		).toBe(TileCategory.FLOOR);
		expect(interactableTileCategory({ ...facts, isChest: true })).toBe(
			TileCategory.CHEST,
		);
		expect(
			interactableTileCategory({
				isChest: false,
				isPassage: false,
				opensOnDamage: false,
				open: false,
				solid: true,
			}),
		).toBe(TileCategory.WALL);
		expect(
			interactableTileCategory({
				isChest: false,
				isPassage: false,
				opensOnDamage: false,
				open: false,
				solid: false,
			}),
		).toBe(TileCategory.FLOOR);
	});

	it('maps every placeable item to a tile', () => {
		for (const [id, item] of Object.entries(ITEM_REGISTRY)) {
			if (!item.metadata?._placeable) continue;
			expect(
				[TileCategory.BED, TileCategory.HAZARD, TileCategory.PLACED_OBJECT],
				id,
			).toContain(placedObjectTileCategoryOf(id));
		}
	});
});

describe('every other game enum maps into the contract', () => {
	it('debuffs', () => {
		for (const type of Object.values(DebuffType)) {
			const category = debuffContractCategory(type);
			expect(Object.values(DebuffCategory), type).toContain(category);
			expect(category, type).not.toBe(DebuffCategory.OTHER);
		}
		expect(debuffContractCategory(DebuffType.BLEED)).toBe(
			DebuffCategory.BLEEDING,
		);
	});

	it('input modes', () => {
		for (const mode of Object.values(InputMode))
			expect(Object.values(ContractInputMode), mode).toContain(
				contractInputMode(mode),
			);
	});
});

describe('new content needs no code change', () => {
	registerDummyEnemies();
	registerDummyItems();

	it('shows a brand-new enemy type as an enemy and a new food as food', () => {
		expect(enemyContractCategoryOf(DUMMY_ENEMY)).toBe(EntityCategory.ENEMY);
		expect(itemContractCategoryOf(DUMMY_FOOD)).toBe(ItemCategoryContract.FOOD);
		expect(itemContractCategoryOf(DUMMY_TRINKET)).toBe(
			ItemCategoryContract.OTHER,
		);
	});

	it('carries them through the observation and the events', () => {
		freshGame();
		placePlayerAt(2, 2);
		const { source, systems } = liveSource();
		addEnemy(systems.enemySystem, DUMMY_ENEMY, 3, 3);
		globalStore
			.getState()
			.initChestContents(ROOM_CHUNK.id, 'c', [
				{ itemId: DUMMY_FOOD, quantity: 1 },
			]);
		gameStore.getState().takeFromChest(ROOM_CHUNK.id, 'c', 0, 1);
		const obs = source.observe();
		expect(obs.entities[0].category).toBe(EntityCategory.ENEMY);
		expect(obs.inventory.find((s) => s.item_id === DUMMY_FOOD)?.category).toBe(
			ItemCategoryContract.FOOD,
		);
		expect(
			drained(ContractEventType.ITEM_PICKED_UP)[0].data.item_category,
		).toBe(ItemCategoryContract.FOOD);
	});
});
