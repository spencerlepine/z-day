import type { VfxEffect } from '../entities/VfxEffect';
import type {
	DestroyedBehavior,
	Facing,
	InteractAction,
	InteractableDef,
} from '../entities/world/InteractableRegistry';
import type { MapObjectState } from '../entities/world/MapObjectState';
import { text } from './locales';
import { LOOT_TABLES } from './lootTables';
import { loadEntries } from './yamlRegistry';

/**
 * The `interactable` block of a prop or a container; the fields are documented in each folder's
 * `_common.yaml`. The props-only and containers-only fields are optional here only because the two
 * folders share this loader: each folder's schema requires its own.
 */
export interface InteractableBlock {
	action: InteractAction | '';
	requiresItemId: string | null;
	keyItemId: string | null;
	highlight: boolean;
	hintKey: string;
	refusalKey: string;
	sound: string;
	narrowInteract?: boolean;
	wallDoor?: boolean;
	alwaysOpen?: boolean;
	invisible?: boolean;
	triggerInset?: number;
	facing?: Facing | '';
	openedHintKey?: string;
}

/** One entry of `content/data/world/props/*.yaml` or `content/data/containers/*.yaml`. */
export interface InteractableEntry {
	id: string;
	sprites: InteractableDef['sprites'];
	fallbackColor: InteractableDef['fallbackColor'];
	tileWidth: number;
	tileHeight: number;
	bulletCanPenetrate: boolean;
	durability: number;
	minState: MapObjectState;
	destroyedBehavior: DestroyedBehavior;
	lootTableId: string | null;
	/** null on a prop that is only scenery: it is not an interactable, and not loaded here. */
	interactable: InteractableBlock | null;
	flat?: boolean;
	removesColliderOnDamage?: boolean;
	smashEffect?: VfxEffect | '';
	slots?: number;
	sounds?: { open: string; close: string };
}

const PROPS = import.meta.glob<string>('/content/data/world/props/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});
const CONTAINERS = import.meta.glob<string>('/content/data/containers/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** The YAML spells "none" as `null`, `''`, `false` or a zero inset; the def leaves such a field out. */
const isSet = (value: unknown) =>
	value !== null && value !== undefined && value !== '' && value !== false;

const localized = (key: string | undefined) => (key ? text(key) : undefined);

/** A YAML entry as the `InteractableDef` the game reads: locale keys resolved, the loot table inlined. */
function toDef(entry: InteractableEntry): InteractableDef {
	const i = entry.interactable as InteractableBlock;
	const loot = entry.lootTableId && LOOT_TABLES[entry.lootTableId];
	if (entry.lootTableId && !loot)
		throw new Error(`${entry.id}: no loot table "${entry.lootTableId}"`);
	const def = {
		type: entry.id,
		durability: entry.durability,
		minState: entry.minState,
		destroyedBehavior: entry.destroyedBehavior,
		removesColliderOnDamage: entry.removesColliderOnDamage,
		wallDoor: i.wallDoor,
		triggerInset: i.triggerInset || undefined,
		facing: i.facing,
		alwaysOpen: i.alwaysOpen,
		invisible: i.invisible,
		requiresInventory: i.requiresItemId,
		requiresKey: i.keyItemId,
		bulletCanPenetrate: entry.bulletCanPenetrate,
		interactAction: i.action,
		narrowInteract: i.narrowInteract,
		unableToInteractText: localized(i.refusalKey),
		hintLabel: localized(i.hintKey),
		lootTable: loot ? loot.entries : undefined,
		chestSlots: entry.slots,
		chestSounds: entry.sounds,
		chestOpenHintLabel: localized(i.openedHintKey),
		sprites: entry.sprites,
		highlight: i.highlight,
		flat: entry.flat,
		fallbackColor: entry.fallbackColor,
		tileHeight: entry.tileHeight,
		tileWidth: entry.tileWidth,
		interactSound: i.sound,
		smashEffect: entry.smashEffect,
	};
	return Object.fromEntries(
		Object.entries(def).filter(([, value]) => isSet(value)),
	) as unknown as InteractableDef;
}

/**
 * Every interactable by id: the props that declare an `interactable` block, and every container. An id
 * in both folders throws, since a map's `type` names exactly one of them.
 */
export const INTERACTABLES: Readonly<Record<string, InteractableDef>> = (() => {
	const props = Object.values(loadEntries<InteractableEntry>(PROPS)).filter(
		(entry) => entry.interactable !== null,
	);
	const containers = Object.values(loadEntries<InteractableEntry>(CONTAINERS));
	const byId: Record<string, InteractableDef> = {};
	for (const entry of [...props, ...containers]) {
		if (entry.id in byId)
			throw new Error(
				`interactable "${entry.id}" is in both world/props and containers`,
			);
		byId[entry.id] = toDef(entry);
	}
	return byId;
})();
