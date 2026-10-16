/**
 * ContractContent — binds the live content registries to the AI contract's categories
 * (`contract/Categories.ts`), so systems and the store can ask "what is this, to the agent?" by id.
 *
 * The facts an item's own definition can't tell — that a lock names it as a key or a tool, that a
 * weapon fires it — are read off the registries here. They are recomputed whenever the registry
 * grows, so content registered at runtime (a test's dummy item) is categorised with no other change.
 */
import {
	enemyContractCategory,
	EntityCategory,
	interactableTileCategory,
	itemContractCategory,
	ItemCategoryContract,
	placedObjectTileCategory,
	TileCategory,
} from '../contract/Categories';
import {
	defaultMeleeAbility,
	maxAbilityRangeTiles,
} from './actors/EnemyAbilities';
import { ENEMY_TYPES } from '../content/enemies';
import {
	ENEMY_AI_CONFIG,
	type EnemyType,
	type EnemyTypeDef,
} from './actors/EnemyTypes';
import { ITEM_REGISTRY } from './items/ItemRegistry';
import { BuffType, buffsOf } from './traits/Buffs';
import {
	DestroyedBehavior,
	INTERACTABLE_DEFS,
	type InteractableDef,
	type MapInteractable,
} from './world/InteractableRegistry';
import { MapObjectState } from './world/MapObjectState';

interface UnlockFacts {
	keys: Set<string>;
	tools: Set<string>;
	ammo: Set<string>;
}

let facts: UnlockFacts | null = null;
let factsItemCount = -1;

/** Who names which item as a key, a tool or ammo — rebuilt only when the item registry changes size. */
function unlockFacts(): UnlockFacts {
	const itemCount = Object.keys(ITEM_REGISTRY).length;
	if (facts && factsItemCount === itemCount) return facts;
	const next: UnlockFacts = {
		keys: new Set(),
		tools: new Set(),
		ammo: new Set(),
	};
	for (const def of Object.values(INTERACTABLE_DEFS)) {
		if (def.requiresKey) next.keys.add(def.requiresKey);
		if (def.requiresInventory) next.tools.add(def.requiresInventory);
	}
	for (const def of Object.values(ITEM_REGISTRY)) {
		const ammo = def.metadata?._ammoType;
		if (ammo) next.ammo.add(ammo);
	}
	facts = next;
	factsItemCount = itemCount;
	return next;
}

/** An item's contract category; `none` for an id the registry doesn't know. */
export function itemContractCategoryOf(itemId: string): ItemCategoryContract {
	const def = ITEM_REGISTRY[itemId];
	if (!def) return ItemCategoryContract.NONE;
	const f = unlockFacts();
	return itemContractCategory(def, {
		isKey: f.keys.has(itemId) || def.metadata?._isKey === true,
		// `_material` rides on `tool`: the contract has no material category yet.
		isUnlockTool: f.tools.has(itemId) || def.metadata?._material === true,
		isAmmo: f.ammo.has(itemId),
		healsOverTime: buffsOf(def.metadata?._buff).some(
			(b) => b.type === BuffType.REGENERATION,
		),
	});
}

/** An enemy type's contract category. An id the roster doesn't know is still an `enemy`. */
export function enemyContractCategoryOf(
	type: EnemyType | string,
): EntityCategory.ENEMY | EntityCategory.BOSS {
	const def = (
		ENEMY_TYPES as Record<string, (typeof ENEMY_TYPES)[EnemyType] | undefined>
	)[type];
	return def ? enemyContractCategory(def) : EntityCategory.ENEMY;
}

/**
 * An enemy type's combat profile, read from its stat block alone — its abilities (or the default
 * melee every type without any gets), so a new enemy type is profiled with no change here.
 * `damagePerHit` is its hardest-hitting ability; buffs an instance happens to carry are ignored.
 */
export function enemyCombatProfile(def: EnemyTypeDef): {
	damagePerHit: number;
	attackRangeTiles: number;
	speedTilesPerSecond: number;
} {
	const abilities =
		def.abilities ??
		defaultMeleeAbility(def.stats, ENEMY_AI_CONFIG.attackWindup);
	return {
		damagePerHit: abilities.reduce((max, a) => Math.max(max, a.damage), 0),
		attackRangeTiles: maxAbilityRangeTiles(abilities),
		speedTilesPerSecond: def.stats.speed,
	};
}

/** Whether an interactable in this state still has a collider — the same rules `InteractableSystem` builds them by. */
export function interactableIsSolid(
	def: InteractableDef,
	state: MapObjectState,
): boolean {
	if (def.alwaysOpen || def.invisible) return false;
	if (
		state === MapObjectState.DESTROYED &&
		def.destroyedBehavior === DestroyedBehavior.REMOVE
	)
		return false;
	if (state !== MapObjectState.INTACT && def.removesColliderOnDamage)
		return false;
	return true;
}

/** The tile an interactable instance shows as in its current state. */
export function interactableTileCategoryOf(
	def: InteractableDef,
	instance: Pick<MapInteractable, 'destination'>,
	state: MapObjectState,
): TileCategory {
	return interactableTileCategory({
		isChest: def.chestSlots !== undefined,
		isPassage: instance.destination !== undefined || def.alwaysOpen === true,
		opensOnDamage: def.removesColliderOnDamage === true,
		open:
			def.alwaysOpen === true ||
			(state !== MapObjectState.INTACT && def.removesColliderOnDamage === true),
		solid: interactableIsSolid(def, state),
	});
}

/** The tile a placed buildable shows as. */
export function placedObjectTileCategoryOf(itemId: string): TileCategory {
	const meta = ITEM_REGISTRY[itemId]?.metadata;
	return placedObjectTileCategory({
		contactDamage: (meta?._placedContactDamage ?? 0) > 0,
		sleepSpot: meta?._sleepSpot === true,
	});
}
