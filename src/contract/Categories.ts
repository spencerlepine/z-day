/**
 * Categories — the AI contract's content-agnostic vocabulary, and the one place game content is
 * mapped onto it.
 *
 * The policy never sees a content id. A new zombie is just an `enemy`, a new food just `food`,
 * which is what lets enemies, rooms and loot change under a trained agent. Specific ids still ride
 * along in events and observations (`item_id`, `enemy_type`), but only for stats and labels.
 *
 * **Every enum value here is frozen.** Append only — never rename, reorder or remove one — and pin
 * the change in `src/__tests__/contract/meta.test.ts`. The mapping functions take plain facts
 * rather than reading registries, so this module stays a leaf; `entities/ContractContent.ts` binds
 * the live registries to them.
 */
import type { EnemyTypeDef } from '../entities/actors/EnemyTypes';
import { ItemCategory } from '../entities/items/ItemCategory';
import type { ItemDef } from '../entities/items/ItemRegistry';
import { WeaponType } from '../entities/items/WeaponType';
import { DebuffType } from '../entities/traits/Debuffs';

/** What occupies one cell of the observation's tile grid. */
export enum TileCategory {
	FLOOR = 'floor',
	WALL = 'wall',
	WATER = 'water',
	/** A passage the player can walk through now: an open door, a doorway, a ladder, an area exit. */
	DOOR_OPEN = 'door_open',
	/** A passage that is still shut — by a key, a tool, or just a closed lid. */
	DOOR_LOCKED = 'door_locked',
	/** A fence or gate that opens (by tool) but leads nowhere: no map transition behind it. */
	FENCE_LOCKED = 'fence_locked',
	/** A bed or a placed sleeping spot. */
	BED = 'bed',
	CHEST = 'chest',
	/** Hurts on contact: a damaging placed object (barbed wire). */
	HAZARD = 'hazard',
	PLACED_OBJECT = 'placed_object',
	/** Off the map. */
	UNKNOWN = 'unknown',
}

/** What occupies one observation entity slot. `none` pads empty slots. */
export enum EntityCategory {
	NONE = 'none',
	ENEMY = 'enemy',
	BOSS = 'boss',
	ANIMAL = 'animal',
	DOG_WILD = 'dog_wild',
	DOG_TAMED = 'dog_tamed',
	GROUND_ITEM = 'ground_item',
	INTERACTABLE = 'interactable',
	PLACED_OBJECT = 'placed_object',
}

/**
 * An item's role. Deliberately **not** the inventory's `ItemCategory`, whose job is sort order;
 * `itemContractCategory` is the only bridge between the two.
 */
export enum ItemCategoryContract {
	NONE = 'none',
	FOOD = 'food',
	MEDICINE = 'medicine',
	BANDAGE = 'bandage',
	MELEE = 'melee',
	FIREARM = 'firearm',
	AMMO = 'ammo',
	THROWABLE = 'throwable',
	TOOL = 'tool',
	KEY = 'key',
	BUILDABLE = 'buildable',
	ARMOR = 'armor',
	OTHER = 'other',
}

/** A player affliction. `bleeding` is first so its observation flag is always index 0. */
export enum DebuffCategory {
	BLEEDING = 'bleeding',
	STARVING = 'starving',
	BURNING = 'burning',
	POISONED = 'poisoned',
	SHOCKED = 'shocked',
	SLOWED = 'slowed',
	OTHER = 'other',
	// Appended after `other`: the contract is index-ordered and append-only.
	CHILLED = 'chilled',
	OVERHEATED = 'overheated',
	IRRADIATED = 'irradiated',
}

/** Which surface owns the controller this frame. */
export enum MenuSurface {
	NONE = 'none',
	INVENTORY = 'inventory',
	CHEST = 'chest',
	MAP = 'map',
	PAUSE = 'pause',
	DIALOG = 'dialog',
	BUILD = 'build',
	MOUNTED = 'mounted',
	DEAD = 'dead',
}

/** Which button map is live — the game's `InputMode`, mapped in `Input.ts`. */
export enum ContractInputMode {
	GAMEPLAY = 'gameplay',
	INVENTORY = 'inventory',
	PAUSE = 'pause',
	DIALOG = 'dialog',
	MAP = 'map',
	MOUNTED = 'mounted',
}

/** The inventory's own action mode while it is open; `none` when it is closed. */
export enum InventorySubMode {
	NONE = 'none',
	DEFAULT = 'default',
	ITEM_ACTION = 'item_action',
	SLOT_SELECT = 'slot_select',
}

/** What a menu's cursor is on, so `cursor` can be read without knowing the surface's layout. */
export enum MenuCursorRegion {
	NONE = 'none',
	/** The inventory grid, in drawn rows and columns. */
	GRID = 'grid',
	/** The inventory's armor slot row; `col` is the slot. */
	ARMOR_ROW = 'armor_row',
	/** The inventory's weapon slot bar; `col` is the slot. */
	WEAPON_ROW = 'weapon_row',
	/** The chest's own grid. */
	CHEST_GRID = 'chest_grid',
	/** The inventory grid as shown under an open chest. */
	CHEST_INVENTORY = 'chest_inventory',
	/** A vertical button list (pause, death, a confirm prompt); `row` is the button. */
	LIST = 'list',
}

/** Where an `item_picked_up` came from. */
export enum PickupSource {
	GROUND = 'ground',
	CHEST = 'chest',
	/** A buildable taken back out of the world. Never a first collection. */
	PLACED = 'placed',
}

/** Which equipment slot an `item_equipped` changed. */
export enum EquipSlot {
	WEAPON = 'weapon',
	HEADGEAR = 'headgear',
	ARMOR = 'armor',
	SHOES = 'shoes',
	BACKPACK = 'backpack',
}

/** Why a `sleep_refused` was refused. */
export enum SleepRefusal {
	DAYTIME = 'daytime',
	COMBAT = 'combat',
}

/** Facts about an item that live outside its own definition (who names it as a key, tool, ammo). */
export interface ItemCategoryFacts {
	/** Some lock names it as its `requiresKey`. */
	isKey: boolean;
	/** Some lock names it as its `requiresInventory` (the crowbar, the wire cutters). */
	isUnlockTool: boolean;
	/** Some weapon fires it (`_ammoType`). */
	isAmmo: boolean;
	/** Its `_buff` heals over time. */
	healsOverTime: boolean;
}

/**
 * **The one precedence chain** from an item definition to its contract category. First match wins,
 * so an item that fits several (a medkit heals *and* stops bleeding; a crowbar swings *and* opens
 * doors) always lands in the same one:
 *
 * key → armor → bandage → medicine (heals) → food → medicine (any other consumable) → buildable →
 * tool (opens a lock) → weapon by `_weaponType` → ammo → throwable → tool → other.
 */
export function itemContractCategory(
	def: ItemDef | undefined,
	facts: ItemCategoryFacts,
): ItemCategoryContract {
	if (!def) return ItemCategoryContract.NONE;
	const meta = def.metadata ?? {};
	if (facts.isKey) return ItemCategoryContract.KEY;
	if (meta._equipType !== undefined) return ItemCategoryContract.ARMOR;
	if (def.consumable) {
		if (meta._cures?.length) return ItemCategoryContract.BANDAGE;
		if ((meta.healAmount ?? 0) > 0 || facts.healsOverTime)
			return ItemCategoryContract.MEDICINE;
		if ((meta.hungerRestore ?? 0) > 0) return ItemCategoryContract.FOOD;
		return ItemCategoryContract.MEDICINE;
	}
	if (meta._placeable) return ItemCategoryContract.BUILDABLE;
	if (facts.isUnlockTool) return ItemCategoryContract.TOOL;
	switch (meta._weaponType) {
		case WeaponType.MELEE:
			return ItemCategoryContract.MELEE;
		case WeaponType.THROWABLE:
			return ItemCategoryContract.THROWABLE;
		case WeaponType.RANGED:
		case WeaponType.LAUNCHER:
		case WeaponType.SPRAY:
			return ItemCategoryContract.FIREARM;
	}
	if (facts.isAmmo) return ItemCategoryContract.AMMO;
	if (meta._throwType !== undefined || def.category === ItemCategory.THROWABLE)
		return ItemCategoryContract.THROWABLE;
	if (def.category === ItemCategory.TOOL) return ItemCategoryContract.TOOL;
	return ItemCategoryContract.OTHER;
}

/** Every enemy type is an `enemy`; one with a `boss` block is a `boss`. Nothing else is read. */
export function enemyContractCategory(
	def: Pick<EnemyTypeDef, 'boss'>,
): EntityCategory.ENEMY | EntityCategory.BOSS {
	return def.boss ? EntityCategory.BOSS : EntityCategory.ENEMY;
}

/** Each affliction's contract category. A `Record`, so a new `DebuffType` fails `tsc` until mapped. */
const DEBUFF_CATEGORIES: Record<DebuffType, DebuffCategory> = {
	[DebuffType.BLEED]: DebuffCategory.BLEEDING,
	[DebuffType.STARVING]: DebuffCategory.STARVING,
	[DebuffType.BURN]: DebuffCategory.BURNING,
	[DebuffType.POISON]: DebuffCategory.POISONED,
	[DebuffType.SHOCK]: DebuffCategory.SHOCKED,
	[DebuffType.SLOWED]: DebuffCategory.SLOWED,
	[DebuffType.COLD]: DebuffCategory.CHILLED,
	[DebuffType.HEAT]: DebuffCategory.OVERHEATED,
	[DebuffType.RADIATION]: DebuffCategory.IRRADIATED,
};

export function debuffContractCategory(type: DebuffType): DebuffCategory {
	return DEBUFF_CATEGORIES[type] ?? DebuffCategory.OTHER;
}

/** Facts about one interactable in its current state, for the tile grid. */
export interface InteractableTileFacts {
	/** Opens into a stored inventory. */
	isChest: boolean;
	/** Leads to another map (a door, hatch, ladder, area exit). */
	isPassage: boolean;
	/** Its collider goes once it is opened (doors, gates, fences). */
	opensOnDamage: boolean;
	/** Walkable right now: opened, or always open. */
	open: boolean;
	/** Has a collider right now. */
	solid: boolean;
}

/**
 * The tile an interactable shows as. Passages are `door_open`/`door_locked`; a gate or fence that
 * opens but goes nowhere is `fence_locked` until opened; anything else blocks as a `wall` until it
 * is smashed away.
 */
export function interactableTileCategory(
	facts: InteractableTileFacts,
): TileCategory {
	if (facts.isChest) return TileCategory.CHEST;
	if (facts.isPassage)
		return facts.open ? TileCategory.DOOR_OPEN : TileCategory.DOOR_LOCKED;
	if (facts.opensOnDamage)
		return facts.open ? TileCategory.FLOOR : TileCategory.FENCE_LOCKED;
	return facts.solid ? TileCategory.WALL : TileCategory.FLOOR;
}

/** A placed buildable: a `hazard` if it hurts on contact, a `bed` if it is slept in. */
export function placedObjectTileCategory(facts: {
	contactDamage: boolean;
	sleepSpot: boolean;
}): TileCategory {
	if (facts.sleepSpot) return TileCategory.BED;
	if (facts.contactDamage) return TileCategory.HAZARD;
	return TileCategory.PLACED_OBJECT;
}
