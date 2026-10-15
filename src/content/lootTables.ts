import type { LootTableEntry } from '../entities/items/Rarity';
import type { Difficulty } from '../entities/world/Difficulty';
import type { LootEntry } from '../entities/world/InteractableRegistry';
import { loadEntries } from './yamlRegistry';

/** One entry of `content/data/loot-tables/*.yaml`; the fields are documented in its `_common.yaml`. */
export interface LootTable {
	id: string;
	/** Odds (0-1) a kill drops anything at all. */
	dropChance: number;
	/** Rolls made on a hit are 1..maxDrops. */
	maxDrops: number;
	/** Rarity tiers, each a random droppable item of that tier. */
	rarities: string[];
	/** Specific items, by items id. */
	itemIds: string[];
	/** Independent rolls, each against its own chance, in roll order (a container's loot). */
	entries: LootEntry[];
}

/** A row of `entries` as the YAML spells it: `minDifficulty: ''` is "every tier", which `LootEntry` leaves absent. */
type LootEntryYaml = Omit<LootEntry, 'minDifficulty'> & {
	minDifficulty: Difficulty | '';
};

const MODULES = import.meta.glob<string>('/content/data/loot-tables/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** Every loot table by id. */
export const LOOT_TABLES: Readonly<Record<string, LootTable>> =
	Object.fromEntries(
		Object.values(
			loadEntries<Omit<LootTable, 'entries'> & { entries: LootEntryYaml[] }>(
				MODULES,
			),
		).map((table) => [
			table.id,
			{
				...table,
				entries: table.entries.map(({ minDifficulty, ...entry }) =>
					minDifficulty ? { ...entry, minDifficulty } : entry,
				),
			},
		]),
	);

/** A table's slots as `resolveLootTable` (ItemRegistry) reads them: the rarity tiers, then the items. */
export function lootEntries(table: LootTable): LootTableEntry[] {
	return [...table.rarities, ...table.itemIds];
}
