import type { ItemDef, ItemMetadata } from '../entities/items/ItemRegistry';
import type { ItemCategory } from '../entities/items/ItemCategory';
import { text } from './locales';
import { loadEntries } from './yamlRegistry';

/**
 * One entry of `content/data/items/*.yaml`; the fields are documented in its `_common.yaml`. The
 * same shape as `ItemDef` except that the name and description are locale keys, resolved below so
 * every consumer keeps reading `def.name`.
 */
export interface ItemEntry {
	id: string;
	category: ItemCategory;
	nameKey: string;
	descKey: string;
	sprite: string;
	droppable: boolean;
	consumable: boolean;
	stackable: boolean;
	maxStack: number;
	metadata: ItemMetadata;
}

const MODULES = import.meta.glob<string>('/content/data/items/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** Every item by id, in file order (ammo, armor, consumables, ...), as the game's `ItemDef`. */
export const ITEMS: Readonly<Record<string, ItemDef>> = Object.fromEntries(
	Object.values(loadEntries<ItemEntry>(MODULES)).map(
		({ nameKey, descKey, ...def }): [string, ItemDef] => [
			def.id,
			{ ...def, name: text(nameKey), description: text(descKey) },
		],
	),
);
