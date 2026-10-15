import { describe, expect, it } from 'vitest';
import { ITEMS } from '../content/items';
import { ItemId } from '../entities/items/ItemId';
import { ITEM_REGISTRY } from '../entities/items/ItemRegistry';

describe('the item registry', () => {
	it('is the YAML under content/data/items, loaded as ItemDefs', () => {
		expect(ITEM_REGISTRY).toBe(ITEMS);
		expect(Object.keys(ITEMS).length).toBeGreaterThan(100);
	});

	it('lists exactly the ids of the ItemId enum', () => {
		const enumIds = Object.values(ItemId).sort();
		const yamlIds = Object.keys(ITEMS).sort();
		expect(yamlIds).toEqual(enumIds);
	});

	it('shows each item under its locale strings, not its keys', () => {
		expect(ITEM_REGISTRY[ItemId.BREAD].name).toBe('Bread');
		expect(ITEM_REGISTRY[ItemId.M1911].name).toBe('1911');
		expect(ITEM_REGISTRY[ItemId.AMMO_556].description).toBe(
			'Rifle rounds. Fed by every rifle and the squad gun.',
		);
		for (const def of Object.values(ITEMS)) {
			expect(def.name).not.toMatch(/^item\./);
			expect(def.description).not.toMatch(/^item\./);
			expect(def).not.toHaveProperty('nameKey');
		}
	});

	it('reads the YAML scalars the registry used to spell in code', () => {
		// `.inf`: a hitscan ray that stops only at a wall.
		expect(ITEM_REGISTRY[ItemId.GLOCK].metadata?._maxRange).toBe(Infinity);
		expect(ITEM_REGISTRY[ItemId.SHOTGUN].metadata?._maxRange).toBe(4);
		// Hex colours stay hex in the YAML.
		expect(ITEM_REGISTRY[ItemId.FLASHLIGHT].metadata?._shadeColor).toBe(
			0xffa040,
		);
		expect(
			ITEM_REGISTRY[ItemId.NIGHT_VISION_GOGGLES].metadata?._shadeColor,
		).toBe(0x4dff4d);
		// A numeric-looking id and sprite are strings.
		expect(ITEM_REGISTRY[ItemId.M1911].sprite).toBe('1911');
		// A list-or-one field keeps its shape.
		expect(ITEM_REGISTRY[ItemId.WHITE_MONSTER].metadata?._buff).toHaveLength(2);
		expect(ITEM_REGISTRY[ItemId.MEDICATION].metadata?._buff).toEqual({
			type: 'staminaBoost',
			durationSeconds: 12,
		});
	});

	it('gives an item with nothing to declare an empty metadata map', () => {
		expect(ITEM_REGISTRY[ItemId.AMMO_9MM].metadata).toEqual({});
	});
});
