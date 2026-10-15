import type { ItemDef, ItemMetadata } from '../entities/items/ItemRegistry';
import type { ItemCategory } from '../entities/items/ItemCategory';
import { text } from './locales';
import { projectileMetadata } from './projectiles';
import { loadEntries } from './yamlRegistry';

/**
 * One entry of `content/data/items/*.yaml`; the fields are documented in its `_common.yaml`. The
 * same shape as `ItemDef` except that the name and description are locale keys and a throwable names its
 * projectile, all resolved below so every consumer keeps reading `def.name` and `metadata._throwType`.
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
	/** `_projectileId` names what flies (data/projectiles); it is expanded into the throw keys below and not kept. */
	metadata: ItemMetadata & { _projectileId?: string };
}

const MODULES = import.meta.glob<string>('/content/data/items/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** Every item by id, in file order (ammo, armor, consumables, ...), as the game's `ItemDef`. */
export const ITEMS: Readonly<Record<string, ItemDef>> = Object.fromEntries(
	Object.values(loadEntries<ItemEntry>(MODULES)).map(
		({ nameKey, descKey, metadata, ...def }): [string, ItemDef] => {
			const { _projectileId, ...own } = metadata;
			return [
				def.id,
				{
					...def,
					name: text(nameKey),
					description: text(descKey),
					// The projectile's keys first, so an item could still override one of them.
					metadata: _projectileId
						? { ...projectileMetadata(_projectileId), ...own }
						: own,
				},
			];
		},
	),
);
