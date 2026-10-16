/**
 * Item Registry — the item types, the registry loaded from `content/data/items/`, and the loot roll.
 *
 * Every item in the game is declared in that folder's YAML (one file per art category) and loaded
 * by `content/items.ts`; this module owns the `ItemDef` / `ItemMetadata` contract the YAML is written
 * against, the rarity drop weights, and the loot-table roll. Loot tables reference item IDs from
 * this registry and are attached to containers and enemy types. Use the ItemId enum for all
 * references to avoid magic strings.
 */

import { Action } from '../../components/Input';
import { ITEMS } from '../../content/items';
import type { BuffApplication } from '../traits/Buffs';
import type { DamageType } from '../traits/DamageType';
import type { DebuffApplication, DebuffType } from '../traits/Debuffs';
import type { OverheatConfig } from '../traits/Overheat';
import type { VfxEffect } from '../VfxEffect';
// What the loot resolver needs from the enemy roster: `resolveLoot` reads a type's loot table, and
// `_camouflageFrom` names enemy types. Rarity is a leaf of its own.
import { ENEMY_TYPES } from '../../content/enemies';
import { LOOT_TABLES, lootEntries } from '../../content/lootTables';
import type { EnemyType } from '../actors/EnemyTypes';
// A one-directional edge into a leaf: `StoryScenes` imports nothing at all, so naming an
// item's find cutscene here closes no cycle. Kept that way deliberately — a scene must
// never come to know about items.
import type { StorySceneId } from '../world/StoryScenes';
import { Rarity, type LootTableEntry } from './Rarity';
import { ItemId } from './ItemId';
import { ItemCategory } from './ItemCategory';
import { WeaponType } from './WeaponType';
import { NEUTRAL_MULTIPLIER, StatMultiplier } from '../traits/StatMultiplier';
import { simRandom } from '../../Rng';

// `ItemId` and `StatMultiplier` live in leaf modules of their own so that `EnemyTypes` and
// `Buffs` can name them without importing this one (which imports both of those). Re-exported
// here because this is where every consumer already looks for them.
export {
	ItemCategory,
	ItemId,
	NEUTRAL_MULTIPLIER,
	Rarity,
	StatMultiplier,
	WeaponType,
};

export enum ThrowType {
	GRENADE = 'grenade',
	MOLOTOV = 'molotov',
	/**
	 * A blunt projectile (potato): damages whatever it lands on and is spent — no fuse,
	 * no blast, no fire, no player friendly fire. Hit radius comes from `_impactRadius`.
	 */
	IMPACT = 'impact',
	/**
	 * Not thrown: a placed container cooking off inside someone else's blast. It reuses the
	 * throwable entity so the damage sweep, camera shake, and explosion animation stay one
	 * code path rather than a second implementation of "something exploded here".
	 */
	CHAIN_BLAST = 'chainBlast',
	/**
	 * A rocket: flies flat at constant speed (no arc, no shadow, no fuse) and goes off through the
	 * grenade's blast path on the first enemy, wall or solid collider it touches, or on reaching its
	 * target point. Blast from `_blastRadius` / `attackStat`, like a grenade.
	 */
	ROCKET = 'rocket',
	/**
	 * A signal flare: arcs like any throw, then lies burning for `_burnDuration` seconds and is
	 * gone. The molotov's lingering state with no damage tick — no blast, no fire zone.
	 */
	FLARE = 'flare',
}

/** Which equipment slot an item occupies when equipped; absent means it isn't equippable gear. */
export enum EquipType {
	HEADGEAR = 'headgear',
	/** Torso armor — the suits and vests. Named for the slot, not the category. */
	VEST = 'vest',
	BOOTS = 'boots',
	BACKPACK = 'backpack',
}

/**
 * One item definition.
 *
 * `sprite` is a SpriteAtlas frame name, not a file path. `droppable` also gates
 * whether an item can appear as random loot — non-droppable items are excluded
 * from rarity rolls and survive player death.
 *
 * Metadata keys prefixed with `_` are engine-internal and hidden from the
 * inventory stat panel; unprefixed keys (`attackStat`, `healAmount`, …) are shown
 * to the player.
 */
/**
 * Every property an item may declare beyond its identity.
 *
 * Fully enumerated on purpose: there is deliberately **no index signature**. These keys
 * are read all over the combat, throwable, placing, and camouflage systems, and while
 * this was `[key: string]: any` every one of those reads needed an `as number` cast that
 * the compiler could not check — a typo in a key name, or a tier that forgot to declare
 * `_detectionRange`, produced `undefined` at runtime rather than an error at build time.
 * Adding a new item property means adding it here first, which is the intended friction.
 *
 * Keys prefixed with `_` are engine-internal and hidden from the inventory stat panel;
 * unprefixed keys (`attackStat`, `healAmount`, …) are shown to the player. That prefix
 * is load-bearing — see the `visibleEntries` filter in InventoryOverlay.
 */
export interface ItemMetadata {
	// --- Player-visible stats ---
	attackStat?: number;
	/** Dropped only by the creature whose loot table lists it in `entries`; never rolled for from a rarity tier. */
	_trophy?: boolean;
	/**
	 * Health restored the instant this item is consumed — **medical items only now.**
	 *
	 * Food used to declare it too, which was the thing worth fixing: a loaf of bread and a syringe
	 * both being "+25 health" made rations and medicine interchangeable, so neither was a decision.
	 * Food now declares `hungerRestore` instead and nothing declares both — see the table in that
	 * field. A *slow-acting* medical item declares neither and grants `BuffType.REGENERATION` through
	 * `_buff`, so "patch me up now" and "keep me going" are different items rather than two sizes of
	 * one number.
	 */
	healAmount?: number;
	/**
	 * Points of hunger this item restores, against `gameStore.maxHunger` (100) — see the hunger
	 * section of PlayerConfig.ts.
	 *
	 * **Unprefixed, so the inventory panel lists it**: which of the three meters a supply feeds is
	 * exactly what the player needs to know before spending it, and the whole point of the split is
	 * that it is no longer guessable from the item being edible.
	 *
	 * Food restores a real meal's worth (12–30); a drink restores a *token* 5–8 and earns its keep
	 * through the `_buff` it also carries. It composes with everything else rather than excluding it,
	 * so a ration bar that feeds you and steadies your hands is a registry entry.
	 */
	hungerRestore?: number;
	/** Seconds between attacks with this weapon. Falls back to PLAYER_STATS.attackCooldown. */
	attackCooldown?: number;
	/**
	 * Stat multipliers applied while the item is worn — 1.5 is +50%, 0.8 is -20%.
	 * Read through `getStatMultiplier` rather than directly, so the "absent means 1"
	 * rule lives in one place. Unprefixed, so the inventory detail panel lists them.
	 */
	speedMultiplier?: number;
	healthMultiplier?: number;
	attackMultiplier?: number;
	/**
	 * Worn gear or off-hand item that lights a `_void` map's dark (`VoidDarkness.ts`): a fully clear circle, its radius a fraction
	 * of the viewport's width (0.5 reaches the side edges), the dark's usual rings fading out past it.
	 * The widest worn one wins, and its `_shadeColor` with it.
	 */
	_lightRadius?: number;
	/**
	 * Carrying this item (anywhere in the inventory) powers every `_lightRadius` gear. Never used up:
	 * no drain, no charge — present or not.
	 */
	_powerSource?: boolean;
	/**
	 * The light's tint in a `_void` map: the world re-shaded as a brightened monochrome of this colour
	 * (`0xRRGGBB`), mixed with its own colours by `_shadeStrength` (0..1). Absent means no tint.
	 */
	_shadeColor?: number;
	_shadeStrength?: number;

	/**
	 * The kind of harm this item's attacks deal, for resistances to key off — see DamageType.ts.
	 *
	 * **Omit it for anything physical**, which is every weapon in the game: absent means
	 * `DEFAULT_DAMAGE_TYPE`, so tagging is opt-in and no existing item needed an edit when damage
	 * types were added. Read where the damage is dealt (the throwable carries it from here onto the
	 * projectile) and applied at the two damage choke points.
	 */
	_damageType?: DamageType;

	// --- Consumable effects ---
	/**
	 * The timed power-up consuming this item grants, and for how long — see Buffs.ts.
	 *
	 * **This is the only way a buff enters the game**, which is what makes power-ups data: a new
	 * one is a `BuffType`, a def, and an item declaring this. Duration lives here rather than on
	 * the buff def so the same effect can ship as a cheap short dose and an expensive long one.
	 *
	 * It composes with `healAmount` rather than replacing it: one consumable can heal *and* buff,
	 * because the unified consume path (`consumeInventoryItem`) applies every effect an item
	 * declares instead of picking one.
	 *
	 * `_`-prefixed, so the inventory stat panel doesn't list it as a raw object — the effect is
	 * described in the item's `description` instead. A player-facing "STAMINA +30s" line would
	 * want its own formatted field, not this shape.
	 */
	_buff?: BuffApplication | readonly BuffApplication[];
	/**
	 * The damage-over-time affliction this item's attacks *leave on what they hit* — see Debuffs.ts.
	 *
	 * The mirror of `_buff`: that one is what drinking the item does to you, this is what being hit
	 * by it does to someone else. Omit for a clean weapon, which is every one but the molotov and the
	 * poison grenade. Carried onto the projectile alongside `_damageType`, so the blast or each burn
	 * tick applies it — and refused outright if the target resists the affliction's damage type.
	 */
	_debuff?: DebuffApplication;
	/**
	 * The affliction consuming this item *may* inflict on the player — spoiled or raw food. The odds
	 * are the application's `chance`, rolled once per consume by `applyDebuff`, which resistance can
	 * also refuse.
	 *
	 * Unlike `_debuff` (what a hit leaves on a target), this is what eating the item does to you.
	 * `_`-prefixed, so the inventory panel doesn't list it; say it in the `description` instead.
	 */
	_consumeDebuff?: DebuffApplication;
	/**
	 * Consuming this item ends each listed affliction outright — the bandage cures `BLEED`.
	 *
	 * The counter-half of `_debuff`: afflictions otherwise just run out (see Debuffs.ts). A list of
	 * *named* types, never "everything", so a bandage answers bleeding and nothing else; wrapping
	 * gauze round yourself should not put out a fire or draw poison.
	 *
	 * `_`-prefixed like the rest of the engine-internal keys, so the inventory panel doesn't list it
	 * — the bandage's `description` says it in words instead.
	 */
	_cures?: readonly DebuffType[];

	// --- Progression ---
	/**
	 * A key whose lock isn't placed yet (a door key or an access badge — badges are keys with
	 * different art). A lock's `requiresKey` already makes an item a key for the AI contract
	 * (`ContractContent.ts`); this says so before the lock exists.
	 */
	_isKey?: boolean;
	/**
	 * A crafting part or trade good with no use of its own yet. The AI contract has no material
	 * category, so `ContractContent.ts` reports it as a `tool` until one is added (a schema bump).
	 */
	_material?: boolean;
	/**
	 * The cutscene played the first time this item is acquired — see StoryScenes.ts.
	 *
	 * It is the *whole* reward ceremony: `StoryDirector` already refuses to replay a completed
	 * scene, so "once, ever" needs no flag of its own beyond the `completedScenes` record the
	 * scene id is keyed under. Any item can declare one — a Legendary weapon can be dropped, yet
	 * its find still has to announce itself once.
	 * `addToInventory` fires it for anything that declares one, from the single place that means
	 * "this item was acquired".
	 */
	_cutscene?: StorySceneId;

	// --- Identity / presentation ---
	_rarity?: Rarity;
	/** SpriteAtlas frame drawn for a thrown round in flight in place of `sprite` (the exploding potato flies as a potato). */
	_sprite?: string;
	_consumeSound?: string;
	/**
	 * A mounted gun's projectile data carrier, never a real item: `addToInventory` refuses it and the
	 * dev inventory skips it.
	 */
	_projectileOnly?: boolean;

	// --- Weapons, all ranges in tiles ---
	_weaponType?: WeaponType;
	_ammoType?: ItemId;
	_ammoCost?: number;
	_fireSound?: string;
	/** How far the hitscan ray travels. `Infinity` means it stops only at a wall. */
	_maxRange?: number;
	/**
	 * Radius within which an enemy is hit — around the ray path for a gun, around the
	 * landing point for a `ThrowType.IMPACT` round.
	 */
	_impactRadius?: number;
	/** Auto-aim radius — deliberately wider than `_maxRange`. See getEngagementRange. */
	_detectionRange?: number;
	/**
	 * A `SPRAY`'s cone: degrees either side of the aim each tick's ray is jittered within (see
	 * SprayCone.ts). Locked on a target, the jitter is capped so the tick still lands.
	 */
	_sprayConeDegrees?: number;
	/** A `SPRAY`'s length blip, 0..1: each tick's reach is shortened by up to this fraction. */
	_sprayLengthJitter?: number;
	/** The particle a `SPRAY` streams along its ray while held. Absent = no stream drawn. */
	_sprayParticle?: VfxEffect;
	/** Px ahead of the player's centre a `SPRAY`'s particles start; the damage ray still starts at the player. */
	_sprayParticleStartPx?: number;
	/**
	 * On a thrown or launched round: the particle it trails in flight, one every few px of path,
	 * from its tail (rocket smoke, flare sparks). Absent = no trail.
	 */
	_trailParticle?: VfxEffect;
	/** On a blasting round: the explosion sheet it plays. Absent = `VfxEffect.GRENADE_EXPLOSION`. */
	_explosionEffect?: VfxEffect;
	/** On a blasting round: the sound its blast plays. Absent = the shared explosion. */
	_explosionSound?: string;
	/**
	 * On a blasting round: its camera shake at ground zero (max px, seconds), through `Camera.shakeAt`.
	 * Absent = `CAMERA_SHAKE_INTENSITY` / `CAMERA_SHAKE_DURATION`, every grenade's.
	 */
	_shakeIntensity?: number;
	_shakeDuration?: number;
	/**
	 * On a rocket: seconds its warning ring stays up after it goes off, moved onto the blast point. A
	 * round fast enough to land within a frame of firing would otherwise never show its ring.
	 * Absent = cleared on detonation.
	 */
	_impactLingerSeconds?: number;
	/** Scales a rocket's sideways weave; 1 when unset, 0 flies dead straight. */
	_wobbleScale?: number;
	/**
	 * On a round that lies on the ground after landing (the flare): the looping sheet drawn in its
	 * place while it lies there, replacing the projectile sprite.
	 */
	_groundEffect?: VfxEffect;
	/**
	 * Walk-speed scale (0..1) applied while this weapon is being fired — held through each attack's
	 * cooldown, so a held trigger keeps the slowdown. Absent = full speed.
	 */
	_firingMoveMultiplier?: number;
	_critChance?: number;
	_critMultiplier?: number;
	/**
	 * Heat economy for a weapon with no ammo to run out of — see Overheat.ts. Any weapon declaring
	 * it gets a gauge (one per item id, cooling while holstered), a heat bar over the player, and a
	 * lockout with a dry click; `heatPerShot` is per attack (per tick, for a `SPRAY`).
	 */
	_overheat?: OverheatConfig;

	// --- Throwables ---
	/**
	 * What flies. In the YAML an item never spells this or the other flight keys (`_projectileSprite`,
	 * `_trailParticle`, `_explosionEffect`, `_explosionSound`, `_shake*`, `_wobbleScale`,
	 * `_impactLingerSeconds`, `_groundEffect`): it names a `_projectileId` (content/data/projectiles),
	 * which the items loader expands into them.
	 */
	_throwType?: ThrowType;
	_throwRange?: number;
	_throwSpeed?: number;
	/**
	 * Damage when thrown by hand, overriding `attackStat` — which stays the hit when a launcher
	 * fires the same item as its ammo (the potato: a weak lob, a hard launch).
	 */
	_handThrowDamage?: number;
	/** Sound played when this is thrown by hand, in place of the generic throw whoosh. */
	_throwSound?: string;
	_blastRadius?: number;
	_fuseTimer?: number;
	/** Opts a grenade out of the landing-spot warning ring — the poison grenade's. */
	_hideWarningRing?: boolean;
	_burnRadius?: number;
	_burnDuration?: number;
	_burnTickRate?: number;
	/**
	 * SpriteAtlas frame drawn for this round *in flight* (and on the ground), at its native size and
	 * aspect, turned to its heading — instead of the inventory icon squashed to 8x8. On ammo items:
	 * the rocket, the flare.
	 */
	_projectileSprite?: string;
	/** An enemy-thrown round: it hurts the player, not enemies. */
	_hostile?: boolean;

	// --- Equipment & worn effects ---
	_equipType?: EquipType;
	/**
	 * Equips only into the slot bar's off-hand slot (`gameStore.equippedOffhand`), never a weapon
	 * slot — the slot bar's counterpart of `_equipType`.
	 */
	_offhand?: boolean;
	/** Inventory slot count granted by a backpack. See getInventorySlots in gameStore. */
	inventorySize?: number;
	/**
	 * Fraction of incoming damage this armor absorbs (0.3 = -30%).
	 *
	 * DECLARED BUT NOT YET IMPLEMENTED — body armor sets it, but nothing reads it, so it
	 * currently has no effect. Wiring it up means applying it inside `modifyHealth` in
	 * gameStore, which is the single point all damage passes through. Typed here rather
	 * than left untyped so the gap is visible.
	 */
	damageReduction?: number;
	/**
	 * @deprecated Superseded by `healthMultiplier`. No item declares this any more, and
	 * because metadata is always read from ITEM_REGISTRY (never persisted in a save) the
	 * fallback that reads it in `getMaxHealth` can no longer fire. Kept typed so that
	 * dead branch is traceable rather than mysterious.
	 */
	healthBoost?: number;
	/** Enemy types this item hides the player from while worn. See PlayerCamouflage.ts. */
	_camouflageFrom?: EnemyType[];

	// --- World placement ---
	/** Placeable in the world via PlacingSystem (barbwire, traps). */
	_placeable?: boolean;
	/**
	 * Once placed, this object can be reclaimed into the inventory from build mode.
	 * Absent means the placement is permanent — a spent C4 charge is gone, barbwire is not.
	 * Also what lets build mode be opened with none of the item left in the inventory,
	 * so the last barbwire you place is never stranded in the world.
	 */
	_retrievable?: boolean;
	/**
	 * A placed instance contributes a collider to `CollisionWorld`. Absent means everything
	 * passes straight through. Sized by `_placedHitbox`.
	 */
	_placedSolid?: boolean;
	/** Bullets pass through this placed instance's `_placedSolid` collider (barbwire). Absent means they stop on it. */
	_bulletCanPenetrate?: boolean;
	/**
	 * Damage a placed instance deals to anything overlapping it, once per damage tick.
	 * Absent means the placement is harmless to touch.
	 */
	_placedContactDamage?: number;
	/**
	 * Size (px) of the `_placedSolid` collider, centered on the placed tile. Absent means the
	 * full tile (barbwire). A small box is how a fuel can behaves like a wall's sub-tile
	 * collider: a grenade comes to rest against it rather than sliding underneath, and a body
	 * bumps its edge instead of the whole tile. Because it's a normal collider, throwables and
	 * line-of-sight pick it up for free — bullets are the deliberate exception, since hitscan
	 * tests tiles only and shootable containers are triggered by `claimShootableAt`.
	 */
	_placedHitbox?: number;
	/**
	 * Presence makes a placed instance cook off when caught in any blast — the container is
	 * consumed and detonates with this radius (tiles) and `_chainBlastDamage`. This is the
	 * single hook for chain explosions: every explosive already routes through
	 * `ThrowableSystem.explode`, and a future one can call `ThrowableSystem.detonateAt`, so
	 * declaring this on an item is all a new container needs. (A propane tank would add a
	 * "shootable" trigger on top of this.)
	 */
	_chainBlastRadius?: number;
	/** Damage of the cook-off blast. Required alongside `_chainBlastRadius`. */
	_chainBlastDamage?: number;
	/**
	 * A placed instance detonates when hit by gunfire, on top of the blast trigger every
	 * container shares. Absent means bullets pass through harmlessly — the difference between
	 * a propane tank you can snipe and a fuel can you can't.
	 */
	_shootable?: boolean;
	/** A placed instance is destroyed when caught inside an explosion radius. */
	_destroyedByBlast?: boolean;
	/**
	 * A placed instance detonates on its own — with the `_chainBlastRadius` blast every
	 * container shares — as soon as the player or an awake enemy comes within this many
	 * tiles of it. Absent means the placement only goes off when something else sets it
	 * off, which is the difference between a C4 charge and a fuel can.
	 */
	_placedTriggerRadius?: number;
	/**
	 * Seconds a `_placedTriggerRadius` placement stays inert after being placed, so the
	 * player can walk clear of their own charge. Absent means it is live immediately.
	 */
	_armDelay?: number;
	/**
	 * An object-sheet object (`TilesetSystem.getObjectByName`) drawn for a placed instance instead
	 * of the inventory icon, at its own size from the placed tile down — the sleeping bag lies
	 * open across two tiles. Absent means the icon, one tile square.
	 */
	_placedObject?: string;
	/** A placed instance can be slept in, like a bed (`SleepSystem`). */
	_sleepSpot?: boolean;
	_fuelCost?: number;
}

export interface ItemDef {
	id: string;
	name: string;
	description: string;
	/**
	 * Which bucket this item sorts into in the inventory — see ItemCategory.ts.
	 *
	 * **Required, deliberately**: a new item can't ship without one, so the sort can never fall
	 * back to an "uncategorized" pile. Exactly one per item even when several would fit (a bone
	 * is CONSUMABLE despite having an `attackStat`; 9mm rounds are GUNS, the category of the
	 * weapon they feed, rather than an ammo bucket of their own).
	 */
	category: ItemCategory;
	sprite: string;
	droppable: boolean;
	consumable: boolean;
	stackable: boolean;
	/**
	 * **The slot cost of an item, and so the main inventory-balance lever.** With 10 base slots
	 * (`BASE_INVENTORY_SLOTS`) every slot is a decision, so a stack is sized to hold roughly one
	 * slot's worth of value rather than as much as fits:
	 *  - survival (food, medicine) stacks small — a slot of bread is ~35 minutes of hunger, a med
	 *    kit is a slot on its own;
	 *  - ammo stacks by fights, not rounds — a few magazines for its gun's fire rate;
	 *  - materials stack low on purpose, so early scrap is what gets dropped to make room.
	 * Every container roll must fit in one stack — `lootTables.test.ts` holds that.
	 */
	maxStack: number;
	metadata?: ItemMetadata;
}

export interface LootDrop {
	itemId: string;
	quantity: number;
}

/**
 * The named multiplier declared by an item, or `NEUTRAL_MULTIPLIER` when the item
 * declares none (or there's no item). Every read of these fields goes through here so
 * the absent-means-1 rule isn't restated at each call site.
 */
export function getStatMultiplier(
	itemId: string | null | undefined,
	stat: StatMultiplier,
): number {
	if (!itemId) return NEUTRAL_MULTIPLIER;
	return ITEM_REGISTRY[itemId]?.metadata?.[stat] ?? NEUTRAL_MULTIPLIER;
}

/**
 * The cutscene finding this item plays, or null for anything else — see `_cutscene`. Read from
 * `announceFound`, the store's one "this item was acquired" helper, so an item with no scene
 * authored simply arrives silently.
 */
export function getItemCutscene(itemId: string): StorySceneId | null {
	return ITEM_REGISTRY[itemId]?.metadata?._cutscene ?? null;
}

/**
 * A placed object is a valid crosshair target only when it declares the metadata flag
 * for a shootable explosive. That keeps the rule data-driven and extendable: new items
 * opt in by setting `_shootable` + a blast radius, while throwables and purely cosmetic
 * world objects remain out of the targeting chain.
 */
export function isShootablePlacedTarget(
	itemId: string | null | undefined,
): boolean {
	if (!itemId) return false;
	const meta = ITEM_REGISTRY[itemId]?.metadata;
	return (
		!!meta?._shootable && !!meta._chainBlastRadius && meta._placeable === true
	);
}

/**
 * Every item by id, from `content/data/items/*.yaml` (see that folder's `_common.yaml`). The YAML is
 * the one place an item is declared: a new item is an `ItemId`, an entry in its category file and its
 * two locale strings. Metadata keys are read as declared, so the docs on `ItemMetadata` above are the
 * contract the YAML is written against.
 */
export const ITEM_REGISTRY: Record<string, ItemDef> = ITEMS as Record<
	string,
	ItemDef
>;

/**
 * Relative likelihood of each rarity tier when rolling a loot table entry.
 *
 * **Must stay strictly descending in `Rarity` declaration order** — Legendary is the top tier,
 * so it is the rarest. `rarity.test.ts` asserts this; it once had Legendary at 0.12 against
 * Epic's 0.05, which made the game's best-looking drop its second-most-common.
 */
export const RARITY_WEIGHTS: Record<Rarity, number> = {
	[Rarity.COMMON]: 0.55,
	[Rarity.RARE]: 0.28,
	[Rarity.EPIC]: 0.12,
	[Rarity.LEGENDARY]: 0.05,
};

/**
 * Weight given to each literal-ItemId entry in a loot table, so a guaranteed-item
 * entry competes with the rarity-tier entries rather than dominating them.
 */
const SPECIFIC_ENTRY_WEIGHT = 0.1;

/** Cap on the quantity rolled for a stackable drop, regardless of its maxStack — a corpse is a pocket, not a crate. */
const MAX_STACKABLE_DROP_QUANTITY = 2;

function getItemsByRarity(rarity: string): ItemDef[] {
	return Object.values(ITEM_REGISTRY).filter(
		(item) =>
			item.droppable &&
			item.metadata?._rarity === rarity &&
			!item.metadata._trophy,
	);
}

function pickWeightedRarity(entries: LootTableEntry[]): LootTableEntry {
	const rarities: string[] = Object.values(Rarity);
	const rarityEntries = entries.filter((e) => rarities.includes(e)) as Rarity[];
	const specificEntries = entries.filter((e) => !rarities.includes(e));

	const totalRarityWeight = rarityEntries.reduce(
		(sum, r) => sum + RARITY_WEIGHTS[r],
		0,
	);
	const specificWeight = specificEntries.length * SPECIFIC_ENTRY_WEIGHT;
	const totalWeight = totalRarityWeight + specificWeight;

	let roll = simRandom() * totalWeight;

	for (const rarity of rarityEntries) {
		roll -= RARITY_WEIGHTS[rarity];
		if (roll <= 0) return rarity;
	}

	return specificEntries[Math.floor(simRandom() * specificEntries.length)];
}

function pickFromEntry(entry: LootTableEntry): ItemDef | null {
	const rarities: string[] = Object.values(Rarity);
	if (rarities.includes(entry)) {
		const candidates = getItemsByRarity(entry);
		if (candidates.length === 0) return null;
		return candidates[Math.floor(simRandom() * candidates.length)];
	}
	const item = ITEM_REGISTRY[entry];
	return item && item.droppable ? item : null;
}

/**
 * What holding an item in the active slot lets the player do with it — the one classification
 * both the press handling and the in-game key hint branch on, so a hint can't advertise a use
 * the press wouldn't perform. `null` from {@link getItemUseKind} means the item has no use from
 * the slot bar (a key, a compass).
 */
export enum ItemUseKind {
	/** Swung, fired, or thrown — anything with a `_weaponType`. */
	WEAPON = 'weapon',
	/** Opens build mode. */
	PLACEABLE = 'placeable',
	/** Eaten, drunk, or applied. */
	CONSUMABLE = 'consumable',
}

/**
 * Deliberately **static** — a property of the item, not of where the player is standing.
 * Proximity actions (crowbar at a door, bone beside a dog) are the world prompt's business.
 *
 * `_weaponType` is tested first because a throwable is both attack-capable and stackable,
 * and `_placeable` before `consumable` because build mode outranks eating on the CONSUME
 * press (see the priority chain in `SlotBarHUD.update`).
 */
export function getItemUseKind(itemId: string): ItemUseKind | null {
	const def = ITEM_REGISTRY[itemId];
	if (!def) return null;
	if (def.metadata?._weaponType !== undefined) return ItemUseKind.WEAPON;
	if (def.metadata?._placeable) return ItemUseKind.PLACEABLE;
	if (def.consumable) return ItemUseKind.CONSUMABLE;
	return null;
}

/** The key press each use answers to. */
export const ITEM_USE_ACTIONS: Record<ItemUseKind, Action> = {
	[ItemUseKind.WEAPON]: Action.ATTACK,
	[ItemUseKind.PLACEABLE]: Action.CONSUME,
	[ItemUseKind.CONSUMABLE]: Action.CONSUME,
};

/**
 * Rolls the drops for a killed enemy from its loot table (`content/data/loot-tables/`): nothing
 * unless the table's `dropChance` hits, then 1..maxDrops weighted picks, each resolving to a random
 * item of the chosen rarity (or the named item), then each `entries` row on its own against its
 * chance — the trophy that must stay rare however short the pick list is. Failed rolls are simply
 * skipped, so a kill can yield fewer drops than rolls. A fixed quantity rolls no dice.
 */
export function resolveLoot(enemyType: EnemyType): LootDrop[] {
	const tableId = ENEMY_TYPES[enemyType]?.lootTableId;
	const table = tableId ? LOOT_TABLES[tableId] : undefined;
	if (!table || simRandom() >= table.dropChance) return [];
	const drops = resolveLootTable(lootEntries(table), table.maxDrops);
	for (const entry of table.entries)
		if (simRandom() < entry.chance)
			drops.push({
				itemId: entry.itemId,
				quantity:
					entry.minQuantity === entry.maxQuantity
						? entry.minQuantity
						: entry.minQuantity +
							Math.floor(
								simRandom() * (entry.maxQuantity - entry.minQuantity + 1),
							),
			});
	return drops;
}

/**
 * The roll behind `resolveLoot`, for anything else that carries a loot table (a deer). Same
 * rules: 1..maxDrops rolls, failed rolls skipped.
 */
export function resolveLootTable(
	lootTable: LootTableEntry[],
	maxDrops: number,
): LootDrop[] {
	if (lootTable.length === 0) return [];

	const rollCount = 1 + Math.floor(simRandom() * maxDrops);
	const drops: LootDrop[] = [];

	for (let i = 0; i < rollCount; i++) {
		const entry = pickWeightedRarity(lootTable);
		const item = pickFromEntry(entry);
		if (!item) continue;
		const quantity = item.stackable
			? 1 +
				Math.floor(
					simRandom() * Math.min(item.maxStack, MAX_STACKABLE_DROP_QUANTITY),
				)
			: 1;
		drops.push({ itemId: item.id, quantity });
	}

	return drops;
}
