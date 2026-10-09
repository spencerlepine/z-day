/**
 * Item Registry — hard-coded item definitions and loot table types.
 *
 * Every item in the game is defined here with its properties (stackable, consumable, droppable).
 * Loot tables reference item IDs from this registry and are attached to containers and enemy types.
 * Use ItemId enum for all references to avoid magic strings.
 */

import { Action } from '../../components/Input';
import type { BuffApplication } from '../traits/Buffs';
import { BuffType } from '../traits/Buffs';
import { DamageType } from '../traits/DamageType';
import type { DebuffApplication } from '../traits/Debuffs';
import { DebuffType } from '../traits/Debuffs';
import type { OverheatConfig } from '../traits/Overheat';
import { VfxEffect } from '../VfxEffect';
// Narrowed to what the loot resolver genuinely needs from the enemy roster: `resolveLoot`
// reads ENEMY_TYPES, and `_camouflageFrom` names enemy types. Rarity is a leaf of its own.
import { ENEMY_TYPES, EnemyType } from '../actors/EnemyTypes';
// A one-directional edge into a leaf: `StoryScenes` imports nothing at all, so naming an
// item's find cutscene here closes no cycle. Kept that way deliberately — a scene must
// never come to know about items.
import { StorySceneId } from '../world/StoryScenes';
import { Rarity, type LootTableEntry } from './Rarity';
import { ItemId } from './ItemId';
import { ItemCategory } from './ItemCategory';
import { WeaponType } from './WeaponType';
import { NEUTRAL_MULTIPLIER, StatMultiplier } from '../traits/StatMultiplier';
import { simRandom } from '../../Rng';

// `ItemId` and `StatMultiplier` live in leaf modules of their own so that `EnemyTypes` and
// `Buffs` can name them without importing this one (which imports both of those). Re-exported
// here because this is where every consumer already looks for them.
export { ItemCategory, ItemId, NEUTRAL_MULTIPLIER, Rarity, StatMultiplier, WeaponType };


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
  _buff?: BuffApplication;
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
   * The affliction consuming this item *may* inflict on the player, with the odds — spoiled or
   * raw food. Rolled once per consume, through `applyDebuff`, so resistance still refuses it.
   *
   * Unlike `_debuff` (what a hit leaves on a target), this is what eating the item does to you.
   * `_`-prefixed, so the inventory panel doesn't list it; say it in the `description` instead.
   */
  _consumeDebuff?: { debuff: DebuffApplication; chance: number };
  /**
   * Consuming this item ends `DebuffType.BLEED` outright — the bandage.
   *
   * The counter-half of `_debuff`, and the only *cure* in the game: afflictions otherwise just run
   * out (see Debuffs.ts). Deliberately a named flag rather than a general `_curesDebuffs` list, so
   * a bandage answers bleeding and nothing else; wrapping gauze round yourself should not put out
   * a fire or draw poison. A second curable affliction gets its own field beside this one.
   *
   * `_`-prefixed like the rest of the engine-internal keys, so the inventory panel doesn't list it
   * — the bandage's `description` says it in words instead.
   */
  _stopsBleeding?: boolean;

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
  /** Display name override used by the rarity-variant helpers. */
  _name?: string;
  /** SpriteAtlas frame name, shared across an item's rarity tiers. */
  _sprite?: string;
  _consumeSound?: string;
  /** Set on items whose art has been through the sprite pipeline. Non-functional. */
  _migrationStatus?: string;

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
export function getStatMultiplier(itemId: string | null | undefined, stat: StatMultiplier): number {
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
export function isShootablePlacedTarget(itemId: string | null | undefined): boolean {
  if (!itemId) return false;
  const meta = ITEM_REGISTRY[itemId]?.metadata;
  return !!meta?._shootable && !!meta._chainBlastRadius && meta._placeable === true;
}

/**
 * Per-gun identity — art, ammo, sound, and the ballistics of a shot — kept apart from the
 * numbers a designer tunes (damage, cooldown, auto-aim range), which are passed to `makeWeapon`.
 * `_maxRange` and `_impactRadius` are in tiles; Infinity range means the hitscan ray only stops
 * at a wall.
 */
const WEAPON_BASE = {
  glock: {
    _name: 'Glock',
    _sprite: 'glock',
    _ammoType: ItemId.AMMO_9MM,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.2,
    _fireSound: '/sfx/firearms/pistol.ogg',

  },
  shotgun: {
    _name: 'Shotgun',
    _sprite: 'shotgun',
    _ammoType: ItemId.AMMO_12G,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 2,
    _maxRange: 4,
    _impactRadius: 0.5,
    _fireSound: '/sfx/firearms/shotgun.ogg',

  },
  m4a4: {
    _name: 'M4A4',
    _sprite: 'm4a4',
    _ammoType: ItemId.AMMO_556,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.2,
    _fireSound: '/sfx/firearms/rifle.ogg',

  },
  deagle: {
    _name: 'Desert Eagle',
    _sprite: 'deagle',
    _ammoType: ItemId.AMMO_44MAG,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.4,
    _fireSound: '/sfx/firearms/magnum.ogg',
  },
  // The scavenged rifles. Both feed .556 rather than declaring 7.62 / 5.45 calibers of their own —
  // one round per weapon class keeps the ammo economy the same size it is today.
  // TODO-HUMAN: give the AK family a dedicated 7.62 caliber once there is ammo art for it.
  ak47: {
    _name: 'AK-47',
    _sprite: 'ak47',
    _migrationStatus: 'imageCreated',
    _ammoType: ItemId.AMMO_556,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.25,
    _fireSound: '/sfx/firearms/rifle.ogg',
  },
  // Belt-fed, so it feeds the same .556 the carbines do — the LMG's edge is sustained fire rather
  // than a caliber of its own.
  m249: {
    _name: 'M249',
    _sprite: 'm249',
    _migrationStatus: 'imageCreated',
    _ammoType: ItemId.AMMO_556,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.25,
    _fireSound: '/sfx/firearms/rifle.ogg',
  },
  m1911: {
    _name: '1911',
    _sprite: '1911',
    _migrationStatus: 'imageCreated',
    _ammoType: ItemId.AMMO_9MM,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.2,
    _fireSound: '/sfx/firearms/pistol.ogg',
  },
  magnum: {
    _name: 'Magnum',
    _sprite: 'magnum',
    _migrationStatus: 'imageCreated',
    _ammoType: ItemId.AMMO_44MAG,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.4,
    _fireSound: '/sfx/firearms/magnum.ogg',
  },
  // The two .22LR guns. A rimfire round is the weakest thing that still counts as a firearm, which
  // is why both sit below every rifle despite one of them being a rifle.
  revolver: {
    _name: 'Revolver',
    _sprite: 'revolver',
    _migrationStatus: 'imageCreated',
    _ammoType: ItemId.AMMO_22LR,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.3,
    _fireSound: '/sfx/firearms/pistol.ogg',
  },
  ruger1022: {
    _name: 'Ruger 10/22',
    _sprite: 'ruger-10-22',
    _migrationStatus: 'imageCreated',
    _ammoType: ItemId.AMMO_22LR,
    _weaponType: WeaponType.RANGED,
    _firingMoveMultiplier: 0.5,
    _ammoCost: 1,
    _maxRange: Infinity,
    _impactRadius: 0.2,
    _fireSound: '/sfx/firearms/rimfire.ogg',
  },
};

/**
 * Builds a gun from its identity plus its tuning. **One gun, one rarity** — the tier is a label
 * on how strong that gun is, not a family of four copies of it: a harder-hitting weapon carries a
 * higher `rarity`, which is also what makes it a rarer drop (`RARITY_WEIGHTS`). See `ItemDef`.
 */
function makeWeapon(base: typeof WEAPON_BASE[keyof typeof WEAPON_BASE], id: string, rarity: Rarity, stats: { attackStat: number; attackCooldown: number; _detectionRange: number }, description: string, cutscene?: StorySceneId): ItemDef {
  return {
    id,
    name: base._name,
    description,
    category: ItemCategory.GUNS,
    sprite: base._sprite,
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // `cutscene` is the find-it fanfare, and today only a Legendary gun has one. Passed
    // separately rather than folded into `stats` because it is not tuning — see `_cutscene`.
    metadata: { _rarity: rarity, ...base, ...stats, ...(cutscene ? { _cutscene: cutscene } : {}) },
  };
}

const MELEE_BASE = {
  axe: {
    _name: 'Axe',
    _sprite: 'axe',
    _weaponType: WeaponType.MELEE,

  },
  baseballBat: {
    _name: 'Baseball Bat',
    _sprite: 'baseball-bat',
    _weaponType: WeaponType.MELEE,

  },
  knife: {
    _name: 'Knife',
    _sprite: 'knife',
    _weaponType: WeaponType.MELEE,

  },
  fryingPan: {
    _name: 'Frying Pan',
    _sprite: 'frying-pan',
    _weaponType: WeaponType.MELEE,

  },
  shovel: {
    _name: 'Shovel',
    _sprite: 'shovel',
    _migrationStatus: 'imageCreated',
    _weaponType: WeaponType.MELEE,
  },
  hatchet: {
    _name: 'Hatchet',
    _sprite: 'hatchet',
    _migrationStatus: 'imageCreated',
    _weaponType: WeaponType.MELEE,
  },
  spikedBat: {
    _name: 'Spiked Bat',
    _sprite: 'spiked-bat',
    _migrationStatus: 'imageCreated',
    _weaponType: WeaponType.MELEE,
  },
  pipeWrench: {
    _name: 'Pipe Wrench',
    _sprite: 'pipe-wrench',
    _migrationStatus: 'imageCreated',
    _weaponType: WeaponType.MELEE,
  },
  brassKnuckles: {
    _name: 'Brass Knuckles',
    _sprite: 'brass-knuckles',
    _migrationStatus: 'imageCreated',
    _weaponType: WeaponType.MELEE,
  },
};

/** Builds a melee weapon from its identity plus its tuning. One weapon, one rarity — see `makeWeapon`. */
function makeMelee(base: typeof MELEE_BASE[keyof typeof MELEE_BASE], id: string, rarity: Rarity, stats: { attackStat: number; attackCooldown: number; _critChance?: number; _critMultiplier?: number }, description: string): ItemDef {
  return {
    id,
    name: base._name,
    description,
    category: ItemCategory.HANDHELD_WEAPONS,
    sprite: base._sprite,
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: rarity, ...base, ...stats },
  };
}

export const ITEM_REGISTRY: Record<string, ItemDef> = {
  [ItemId.CROWBAR]: {
    id: ItemId.CROWBAR,
    category: ItemCategory.HANDHELD_WEAPONS,
    name: 'Crowbar',
    description: 'A sturdy iron crowbar. Your trusty companion since day one.',
    sprite: 'crowbar',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.COMMON, attackStat: 8, attackCooldown: 0.4, _weaponType: WeaponType.MELEE, _critChance: 0.10, _critMultiplier: 1.5, _migrationStatus: 'imageCreated' },
  },
  [ItemId.BANDAGE]: {
    id: ItemId.BANDAGE,
    category: ItemCategory.CONSUMABLE,
    name: 'Bandage',
    description: 'A roll of gauze bandage. Stops bleeding in a pinch.',
    sprite: 'bandage',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 5,
    // The description was always a promise; `_stopsBleeding` is it being kept. It heals *and*
    // cures, because effects compose in the consume path rather than excluding each other.
    metadata: { healAmount: 15, _stopsBleeding: true, _consumeSound: '/sfx/items/bandage.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.BREAD]: {
    id: ItemId.BREAD,
    category: ItemCategory.CONSUMABLE,
    name: 'Bread',
    description: 'A loaf of stale bread. Still edible, barely.',
    sprite: 'bread',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 4,
    // Food feeds hunger and nothing else — see `ItemMetadata.healAmount`. 25 points is a quarter
    // of the meter, ~7.5 minutes of drain (PlayerConfig.ts), which is what makes a loaf worth a slot.
    metadata: { hungerRestore: 25, _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.BONE]: {
    id: ItemId.BONE,
    // Food that happens to have an `attackStat`, and the taming item — but the player reaches
    // for it as a snack or for the dog, so it sorts beside the rations rather than the weapons.
    category: ItemCategory.CONSUMABLE,
    name: 'Bone',
    description: 'A gnawed bone. Not much use, but you could bonk someone with it.',
    sprite: 'bone',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 5,
    // A gnawed bone is barely food — the smallest restore in the game, and it is really the dog's.
    metadata: { _rarity: Rarity.COMMON, attackStat: 3, hungerRestore: 5, _consumeSound: '/sfx/items/eat.ogg' },
  },
  [ItemId.AMMO_9MM]: {
    id: ItemId.AMMO_9MM,
    category: ItemCategory.GUNS,
    name: '9mm Ammo',
    description: 'Standard 9mm rounds. Compatible with pistols.',
    sprite: 'ammo-9mm',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 60,
    metadata: { _migrationStatus: 'imageCreated' },
  },
  [ItemId.AMMO_12G]: {
    id: ItemId.AMMO_12G,
    category: ItemCategory.GUNS,
    name: '12 Gauge Shells',
    description: 'Shotgun shells. Devastating at close range.',
    sprite: 'ammo-12g',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 24,
    metadata: { _migrationStatus: 'imageCreated' },
  },
  [ItemId.AMMO_44MAG]: {
    id: ItemId.AMMO_44MAG,
    category: ItemCategory.GUNS,
    name: '.44 Magnum Ammo',
    description: 'Heavy revolver rounds. Fed by the hand cannons.',
    sprite: 'ammo-44magnum',
    droppable: true,
    consumable: false,
    stackable: true,
    // Scarcer than 9mm by design — it is what the two hardest-hitting handguns eat.
    maxStack: 30,
    metadata: { _migrationStatus: 'imageCreated' },
  },
  [ItemId.AMMO_22LR]: {
    id: ItemId.AMMO_22LR,
    category: ItemCategory.GUNS,
    name: '.22LR Ammo',
    description: 'Small rimfire rounds. Plentiful, and barely a threat one at a time.',
    sprite: 'ammo-22lr',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 100,
    metadata: { _migrationStatus: 'imageCreated' },
  },
  [ItemId.AMMO_ROCKET]: {
    id: ItemId.AMMO_ROCKET,
    category: ItemCategory.GUNS,
    name: 'Rockets',
    description: 'Shoulder-launcher rockets. Each one is a building you no longer have to clear.',
    sprite: 'ammo-rocket',
    droppable: true,
    consumable: false,
    stackable: true,
    // A handful at most — they are bulky, and the launcher they feed is Legendary.
    maxStack: 2,
    // No loot-table entry anywhere yet. Like every other ammo item it declares no `_rarity`, which
    // keeps it out of random rarity rolls — ammo drops only where a loot table names it.
    // The round itself: a flat-flying `ThrowType.ROCKET` whose blast is the grenade's path, bigger
    // and harder — 120 damage over 2.5 tiles. Drawn in flight as the 10x5 `rocket-tiny` frame —
    // flare-sized, so the round reads as a projectile rather than a vehicle.
    metadata: {
      attackStat: 120, _throwType: ThrowType.ROCKET, _blastRadius: 2.5,
      _projectileSprite: 'rocket-tiny', _trailParticle: VfxEffect.ROCKET_SMOKE,
      _explosionEffect: VfxEffect.ROCKET_EXPLOSION, _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.AMMO_TANK_SHELL]: {
    id: ItemId.AMMO_TANK_SHELL,
    category: ItemCategory.GUNS,
    name: 'Tank Shell',
    description: 'A 105 mm high-explosive round. It only fits the gun of a tank.',
    sprite: 'tank-shell',
    // Never in an inventory: the mounted tank's `round` (MountedWeaponRegistry), which keeps the
    // damage and blast numbers. No loot entry and not droppable.
    droppable: false,
    consumable: false,
    stackable: true,
    maxStack: 1,
    // A rocket's flat flight, much faster, with a heavier blast: its own explosion sound, a harder
    // shake, and a warning ring that outlasts the blast so even a point-blank shot shows where it hit.
    metadata: {
      attackStat: 260, _throwType: ThrowType.ROCKET, _blastRadius: 1.75,
      _projectileSprite: 'tank-shell', _trailParticle: VfxEffect.ROCKET_SMOKE,
      _explosionEffect: VfxEffect.ROCKET_EXPLOSION, _explosionSound: '/sfx/explosives/tank-shell-explosion.ogg',
      _shakeIntensity: 6, _shakeDuration: 0.45, _impactLingerSeconds: 0.3, _wobbleScale: 0.1,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.BARBWIRE]: {
    id: ItemId.BARBWIRE,
    category: ItemCategory.PLACEABLE,
    name: 'Barbwire',
    description: 'Coiled razor wire. Place it to slow down enemies.',
    sprite: 'barbwire',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    metadata: {
      _rarity: Rarity.COMMON, _placeable: true, _retrievable: true,
      _placedSolid: true, _bulletCanPenetrate: true, _placedContactDamage: 5, _destroyedByBlast: true,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.SHOTGUN]: makeWeapon(WEAPON_BASE.shotgun, ItemId.SHOTGUN, Rarity.EPIC, { attackStat: 45, attackCooldown: 0.6, _detectionRange: 6 }, 'A custom-built shotgun. Short range, high spread, obliterates anything in its path.'),
  [ItemId.GLOCK]: makeWeapon(WEAPON_BASE.glock, ItemId.GLOCK, Rarity.COMMON, { attackStat: 10, attackCooldown: 0.4, _detectionRange: 6 }, 'A standard 9mm handgun. Reliable and lightweight.'),
  [ItemId.DEAGLE]: makeWeapon(WEAPON_BASE.deagle, ItemId.DEAGLE, Rarity.LEGENDARY, { attackStat: 120, attackCooldown: 0.9, _detectionRange: 12 }, 'A .50 caliber hand cannon. Slow as a sledgehammer, and every shot is worth the wait.', StorySceneId.FOUND_DEAGLE),
  [ItemId.GRENADE]: {
    id: ItemId.GRENADE,
    category: ItemCategory.THROWABLE,
    name: 'Grenade',
    description: 'A fragmentation grenade. Pull pin, throw, take cover.',
    sprite: 'grenade',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3, // TODO-DEV-TESTING
    metadata: { _rarity: Rarity.RARE, attackStat: 50, _weaponType: WeaponType.THROWABLE, _throwType: ThrowType.GRENADE, attackCooldown: 0.2, _blastRadius: 2.0, _fuseTimer: 1.5, _throwRange: 5, _throwSpeed: 15, _migrationStatus: 'imageCreated' },
  },
  [ItemId.POISON_GRENADE]: {
    id: ItemId.POISON_GRENADE,
    category: ItemCategory.THROWABLE,
    name: 'Poison Grenade',
    description: 'A gas grenade of concentrated sludge. Devastating — unless whatever you throw it at breathes this stuff already.',
    // TODO-HUMAN-ADD-ART: reuses the frag grenade's sprite; a green-canister frame would make the
    // ammo type readable in the slot bar without having to check the name.
    sprite: 'grenade',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3, // TODO-DEV-TESTING
    /*
     * The frag grenade's stats verbatim, plus one field: `_damageType`. That is the whole of what
     * makes it an elemental weapon — the throw, the fuse, the blast, the water sinking and the
     * chain reactions are the same code path, and the type rides along on the projectile to
     * whichever `damageEnemy` / `damagePlayer` call the blast reaches.
     *
     * So it hits the player for full (nothing resists poison unless it drank for it) and lands at
     * 30% on a Brute, which carries a poison tube. Feeding it to the launcher would need an
     * `_ammoType` on that launcher; today it is a hand throw only.
     */
    metadata: {
      _rarity: Rarity.RARE, attackStat: 50, _weaponType: WeaponType.THROWABLE,
      _throwType: ThrowType.GRENADE, _damageType: DamageType.POISON,
      // The lingering half of the weapon. Cancelled outright on a poison-resistant target, so a
      // tube-drinking Brute takes the reduced blast and none of the cloud.
      _debuff: { type: DebuffType.POISON },
      attackCooldown: 0.2, _blastRadius: 2.0, _fuseTimer: 1.5, _throwRange: 5, _throwSpeed: 15,
      _hideWarningRing: true,
    },
  },
  [ItemId.GRENADE_LAUNCHER]: {
    id: ItemId.GRENADE_LAUNCHER,
    category: ItemCategory.GUNS,
    name: 'M320 Grenade Launcher',
    description: 'A hand-held grenade launcher. Fires your grenades much further than an arm can throw them.',
    sprite: 'grenade-launcher',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // Ammo is the grenade item itself: the round's blast/fuse come from the grenade's own
    // metadata, and only the flight is the launcher's — a longer `_throwRange` and a much
    // faster, flatter `_throwSpeed` than a hand throw.
    metadata: { _rarity: Rarity.EPIC, _weaponType: WeaponType.LAUNCHER, _ammoType: ItemId.GRENADE, _ammoCost: 1, attackCooldown: 1.5, _throwRange: 12, _throwSpeed: 30, _detectionRange: 12, _fireSound: '/sfx/firearms/launcher.ogg' },
  },
  [ItemId.POTATO]: {
    id: ItemId.POTATO,
    // Ammo sorts with the weapon it feeds, so the spuds sit beside the potato launcher.
    category: ItemCategory.GUNS,
    name: 'Potato',
    description: 'A tactical potato. Zombies hate potatoes.',
    sprite: 'potato',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 10,
    // Food, launcher ammo and a hand throw at once. The launched round's hit lives here: 25
    // damage to anything within a tile of where it lands, no blast. By hand it is a weak, short
    // lob for 5 — the launcher's own `_throwRange` / `_throwSpeed` replace the hand ones.
    metadata: {
      _rarity: Rarity.COMMON, attackStat: 25, _weaponType: WeaponType.THROWABLE, _throwType: ThrowType.IMPACT,
      _impactRadius: 1.0, _handThrowDamage: 5, attackCooldown: 0.5, _throwRange: 3, _throwSpeed: 10,
      hungerRestore: 10, _consumeSound: '/sfx/items/eat.ogg', _throwSound: '/sfx/items/potato-toss.ogg',
    },
  },
  [ItemId.POTATO_LAUNCHER]: {
    id: ItemId.POTATO_LAUNCHER,
    category: ItemCategory.GUNS,
    name: 'Potato Launcher',
    description: 'A homemade spud gun. Fires potatoes hard enough to drop a zombie.',
    sprite: 'potato-launcher',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.RARE, _weaponType: WeaponType.LAUNCHER, _ammoType: ItemId.POTATO, _ammoCost: 1, attackCooldown: 0.7, _throwRange: 10, _throwSpeed: 25, _detectionRange: 10, _fireSound: '/sfx/firearms/spud-gun.ogg' },
  },
  [ItemId.DYNAMITE]: {
    id: ItemId.DYNAMITE,
    category: ItemCategory.THROWABLE,
    name: 'Dynamite',
    description: 'A taped bundle of dynamite sticks. Twice the bang of a grenade, and a fuse that makes you live with it.',
    sprite: 'dynamite',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // Mechanically a grenade — thrown, then a fuse, then a blast — so it declares
    // ThrowType.GRENADE rather than a type of its own, and shares the whoosh, blast sound
    // and explosion animation. Only the numbers differ: a bigger, harder-hitting blast,
    // bought with a longer fuse, a shorter throw and a slower re-throw.
    metadata: { _rarity: Rarity.EPIC, attackStat: 110, _weaponType: WeaponType.THROWABLE, _throwType: ThrowType.GRENADE, attackCooldown: 0.6, _blastRadius: 3.0, _fuseTimer: 2.2, _throwRange: 4, _throwSpeed: 13 },
  },
  [ItemId.EXPLODING_POTATO]: {
    id: ItemId.EXPLODING_POTATO,
    category: ItemCategory.THROWABLE,
    name: 'Exploding Potato',
    description: 'A potato that has seen things. Goes off the moment it lands.',
    // TODO-HUMAN-ADD-ART: the icon is a copied placeholder frame; in flight `_sprite` draws the real potato.
    sprite: 'exploding-potato',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // The grenade's numbers with no fuse: it blasts on the tick it lands, so the landing-spot
    // warning ring (which pulses over the fuse) is hidden.
    metadata: { _rarity: Rarity.RARE, attackStat: 50, _weaponType: WeaponType.THROWABLE, _throwType: ThrowType.GRENADE, attackCooldown: 0.2, _blastRadius: 2.0, _fuseTimer: 0, _hideWarningRing: true, _sprite: 'potato', _throwRange: 5, _throwSpeed: 15, _throwSound: '/sfx/items/potato-toss.ogg' },
  },
  [ItemId.MOLOTOV]: {
    id: ItemId.MOLOTOV,
    category: ItemCategory.THROWABLE,
    name: 'Molotov',
    description: 'A bottle of flammable liquid with a burning rag. Creates a fire zone.',
    sprite: 'molotov',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3, // TODO-DEV-TESTING
    // `_debuff` is what makes the fire *stick*: every burn tick inside the zone re-applies (and so
    // refreshes) BURN, and walking out is what finally lets those two seconds run down. The fire
    // zone itself needs no notion of who has left it.
    metadata: { _rarity: Rarity.COMMON, attackStat: 15, _weaponType: WeaponType.THROWABLE, _throwType: ThrowType.MOLOTOV, attackCooldown: 1.0, _burnRadius: 1.5, _burnDuration: 2.0, _burnTickRate: 0.3, _throwRange: 5, _throwSpeed: 15, _debuff: { type: DebuffType.BURN }, _migrationStatus: 'imageCreated' },
  },
  [ItemId.DOOR_KEY]: {
    id: ItemId.DOOR_KEY,
    category: ItemCategory.MISC,
    name: 'Door Key',
    description: 'A rusty key. Opens a locked door somewhere.',
    sprite: 'door-key',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.RARE,
        _cutscene: StorySceneId.FOUND_DOOR_KEY,
      _migrationStatus: 'imageCreated',
    },
  },
  // The three themed keys. Each is the door key with a different name and scene — same sprite,
  // same shape — because what distinguishes them is only which `requiresKey` names them.
  [ItemId.VAULT_DOOR_KEY]: {
    id: ItemId.VAULT_DOOR_KEY,
    category: ItemCategory.MISC,
    name: 'Vault Door Key',
    description: 'A heavy stamped key. Whatever it opens was worth sealing.',
    sprite: 'door-key',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.EPIC,
        _cutscene: StorySceneId.FOUND_VAULT_DOOR_KEY,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.WAREHOUSE_DOOR_KEY]: {
    id: ItemId.WAREHOUSE_DOOR_KEY,
    category: ItemCategory.MISC,
    name: 'Warehouse Door Key',
    description: 'A loading-bay key on a snapped lanyard.',
    sprite: 'door-key-warehouse',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.RARE,
        _cutscene: StorySceneId.FOUND_WAREHOUSE_DOOR_KEY,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.LAB_DOOR_KEY]: {
    id: ItemId.LAB_DOOR_KEY,
    category: ItemCategory.MISC,
    name: 'Lab Door Key',
    description: 'A keycard-shaped blank, still warm. Someone left in a hurry.',
    sprite: 'door-key-lab',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.LEGENDARY,
        _cutscene: StorySceneId.FOUND_LAB_DOOR_KEY,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.HOSPITAL_DOOR_KEY]: {
    id: ItemId.HOSPITAL_DOOR_KEY,
    category: ItemCategory.MISC,
    name: 'Hospital Door Key',
    description: 'A level-3 keycard, scuffed from use. The hospital never fully locked down.',
    sprite: 'door-key-hospital',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.RARE,
        _cutscene: StorySceneId.FOUND_HOSPITAL_DOOR_KEY,
      _isKey: true,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.POWER_PLANT_DOOR_KEY]: {
    id: ItemId.POWER_PLANT_DOOR_KEY,
    category: ItemCategory.MISC,
    name: 'Power Plant Door Key',
    description: 'A red level-4 keycard. Whoever carried it kept the lights on.',
    sprite: 'door-key-power-plant',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.RARE,
        _cutscene: StorySceneId.FOUND_POWER_PLANT_DOOR_KEY,
      _isKey: true,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.BIOLAB_DOOR_KEY]: {
    id: ItemId.BIOLAB_DOOR_KEY,
    category: ItemCategory.MISC,
    name: 'Biolab Door Key',
    description: 'A biolab authorization card. Clearance B, and nothing about it is reassuring.',
    sprite: 'door-key-biolab',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.LEGENDARY,
        _cutscene: StorySceneId.FOUND_BIOLAB_DOOR_KEY,
      _isKey: true,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.FUEL_CAN]: {
    id: ItemId.FUEL_CAN,
    category: ItemCategory.PLACEABLE,
    name: 'Fuel Can',
    description: 'A jerry can of gasoline. Place it as a bomb — any blast sets it off.',
    // TODO-HUMAN-ADD-ART: no world-object sprite for a placed fuel can yet, so the 16x16
    // inventory icon is reused as the placed sprite. Same for the cook-off blast, which
    // plays the standard explosion animation at its unchanged size despite the much
    // larger damage radius.
    sprite: 'fuel-can',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 2,
    metadata: {
      _placeable: true, _retrievable: true,
      // A small collider rather than a full tile, so the can reads as an object you bump
      // and a grenade lands beside it rather than under it.
      _placedSolid: true, _placedHitbox: 8,
      _chainBlastRadius: 4.0, _chainBlastDamage: 120,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.PROPANE_TANK]: {
    id: ItemId.PROPANE_TANK,
    category: ItemCategory.PLACEABLE,
    name: 'Propane Tank',
    description: 'A pressurized propane cylinder. Shoot it from cover and take the street with it.',
    sprite: 'propane',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 2,
    metadata: {
      _rarity: Rarity.RARE,
      // Everything the fuel can has, plus a bullet trigger — the tank is the version you
      // can set off from across the room instead of having to throw something at it.
      _placeable: true, _retrievable: true,
      _placedSolid: true, _placedHitbox: 8,
      _shootable: true,
      _chainBlastRadius: 5.0, _chainBlastDamage: 150,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.SLEEPING_BAG]: {
    id: ItemId.SLEEPING_BAG,
    category: ItemCategory.PLACEABLE,
    name: 'Sleeping Bag',
    description: 'An olive army sleeping bag. Roll it out anywhere and sleep through the night.',
    sprite: 'sleeping-bag',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.RARE,
      // Walked over like the bunker's own bag, so no collider.
      _placeable: true, _retrievable: true,
      _placedObject: 'sleeping-bag-vertical',
      _sleepSpot: true,
    },
  },
  [ItemId.SLEEPING_BAG_TAN]: {
    id: ItemId.SLEEPING_BAG_TAN,
    category: ItemCategory.PLACEABLE,
    name: 'Sleeping Bag',
    description: 'A desert-tan army sleeping bag. Roll it out anywhere and sleep through the night.',
    sprite: 'sleeping-bag-tan',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: {
      _rarity: Rarity.RARE,
      // Walked over like the bunker's own bag, so no collider.
      _placeable: true, _retrievable: true,
      _placedObject: 'sleeping-bag-tan-vertical',
      _sleepSpot: true,
    },
  },
  [ItemId.SYRINGE]: {
    id: ItemId.SYRINGE,
    category: ItemCategory.CONSUMABLE,
    name: 'Syringe',
    description: 'A pre-filled medical syringe. Fast-acting pain relief.',
    sprite: 'syringe',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 3,
    metadata: { healAmount: 50, _rarity: Rarity.RARE, _consumeSound: '/sfx/items/syringe.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.C4]: {
    id: ItemId.C4,
    category: ItemCategory.PLACEABLE,
    name: 'C4',
    description: 'Military-grade plastic explosive. Place it, back off, and let something walk into it.',
    sprite: 'c4',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    metadata: {
      _rarity: Rarity.LEGENDARY,
      // Placed from build mode like barbwire, but it is a bomb, not a wall: the charge
      // arms a moment after being set down and then goes off on proximity. Not
      // retrievable — once armed, a charge is committed.
      _placeable: true,
      _placedSolid: true, _placedHitbox: 8,
      _armDelay: 1.0, _placedTriggerRadius: 0.4,
      // The same cook-off hook every placed explosive uses, so C4 caught in another blast
      // (or shot) detonates through exactly one code path.
      _shootable: true,
      _chainBlastRadius: 2.5, _chainBlastDamage: 200,
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.CHOCOLATE]: {
    id: ItemId.CHOCOLATE,
    category: ItemCategory.CONSUMABLE,
    name: 'Chocolate',
    description: 'A chocolate bar. Small comfort in dark times.',
    sprite: 'chocolate',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 8,
    metadata: { hungerRestore: 12, _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.MED_KIT]: {
    id: ItemId.MED_KIT,
    category: ItemCategory.CONSUMABLE,
    name: 'Med Kit',
    description: 'A complete first-aid kit. Patches up serious wounds.',
    sprite: 'med-kit',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 1,
    // Stops bleeding like the bandage — a kit that patches up serious wounds can hardly do less
    // than a roll of gauze. It is the expensive version of that answer: five times the heal on a
    // stack of three, so the bandage stays the thing you carry ten of for the bleeding alone.
    metadata: { healAmount: 75, _stopsBleeding: true, _rarity: Rarity.RARE, _consumeSound: '/sfx/items/bandage.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.AXE]: makeMelee(MELEE_BASE.axe, ItemId.AXE, Rarity.RARE, { attackStat: 26, attackCooldown: 0.5, _critChance: 0.20, _critMultiplier: 2.0 }, 'A sharpened fire axe. Heavy swings that cleave through bone.'),
  [ItemId.BASEBALL_BAT]: makeMelee(MELEE_BASE.baseballBat, ItemId.BASEBALL_BAT, Rarity.COMMON, { attackStat: 12, attackCooldown: 0.5 }, 'An aluminum bat. Good reach, satisfying swing.'),
  [ItemId.KNIFE]: makeMelee(MELEE_BASE.knife, ItemId.KNIFE, Rarity.COMMON, { attackStat: 10, attackCooldown: 0.35 }, 'A hunting knife. Fast stabs, low damage.'),
  [ItemId.FRYING_PAN]: makeMelee(MELEE_BASE.fryingPan, ItemId.FRYING_PAN, Rarity.RARE, { attackStat: 22, attackCooldown: 0.45, _critChance: 0.25, _critMultiplier: 2.2 }, 'A seasoned cast iron skillet. Surprisingly effective — dents skulls on contact.'),
  [ItemId.M4A4]: makeWeapon(WEAPON_BASE.m4a4, ItemId.M4A4, Rarity.EPIC, { attackStat: 35, attackCooldown: 0.35, _detectionRange: 12 }, 'A masterwork assault rifle. Full auto, laser-precise and devastating.'),
  [ItemId.WATER_BOTTLE]: {
    id: ItemId.WATER_BOTTLE,
    category: ItemCategory.CONSUMABLE,
    name: 'Water Bottle',
    description: 'A plastic bottle of water. Keeps you going.',
    sprite: 'water-bottle',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 4,
    // A drink's restore is a token 5 — it is not a meal, and water carries no buff to earn more.
    metadata: { hungerRestore: 5, _consumeSound: '/sfx/items/drink.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.BOOTS]: {
    id: ItemId.BOOTS,
    category: ItemCategory.ARMOR,
    name: 'Boots',
    description: 'Lightweight tactical boots. Move faster on any terrain.',
    sprite: 'boots',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.RARE, _equipType: EquipType.BOOTS, speedMultiplier: 1.5, _migrationStatus: 'imageCreated' },
  },
  [ItemId.TACTICAL_CROCS]: {
    id: ItemId.TACTICAL_CROCS,
    category: ItemCategory.ARMOR,
    name: 'Tactical Crocs',
    description: 'Ventilated foam footwear optimized for combat. Sport mode activated. Expectedly fast.',
    sprite: 'tactical-crocs',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.LEGENDARY, _equipType: EquipType.BOOTS, speedMultiplier: 1.3 },
  },
  [ItemId.BODY_ARMOR]: {
    id: ItemId.BODY_ARMOR,
    category: ItemCategory.ARMOR,
    name: 'Body Armor',
    description: 'A kevlar vest. Absorbs half of incoming damage.',
    sprite: 'body-armor',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // healthMultiplier 1.5 replaces the old `healthBoost: 50` — at the base 100 health
    // it lands on the same 150 max HP, but as a multiplier the stats page can show it.
    // Plate carrier weight costs a little speed.
    metadata: { _rarity: Rarity.RARE, _equipType: EquipType.VEST, damageReduction: 0.5, healthMultiplier: 1.5, speedMultiplier: 0.9, _migrationStatus: 'imageCreated' },
  },
  [ItemId.GHILLIE_SUIT]: {
    id: ItemId.GHILLIE_SUIT,
    category: ItemCategory.ARMOR,
    name: 'Ghillie Suit',
    description: 'A shaggy net of burlap and foliage. Pure camouflage — it stops nothing.',
    sprite: 'ghillie-suit',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // `_camouflageFrom` lists the enemy types this armor hides from — see PlayerCamouflage.ts.
    metadata: {
      _rarity: Rarity.LEGENDARY,
      _equipType: EquipType.VEST,
      _camouflageFrom: [EnemyType.SHAMBLER],
      // Ambush bonus: striking from cover hits harder. Offers no protection at all.
      attackMultiplier: 1.25,
    },
  },
  [ItemId.GAS_MASK]: {
    id: ItemId.GAS_MASK,
    category: ItemCategory.ARMOR,
    name: 'Gas Mask',
    description: 'A filtered rubber respirator. Cracked lenses, but it seals.',
    sprite: 'gas-mask',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: replace the placeholder sprite with real gas mask art.
    // The first headgear item, and deliberately inert — it occupies the slot and nothing more:
    // no stat, and (like every armor) no change to the player's sprite.
    metadata: { _rarity: Rarity.RARE, _equipType: EquipType.HEADGEAR },
  },
  [ItemId.TUNA_CAN]: {
    id: ItemId.TUNA_CAN,
    category: ItemCategory.CONSUMABLE,
    name: 'Tuna Can',
    description: 'Canned tuna. Decent nutrition, no cooking required.',
    sprite: 'tuna-can',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 4,
    metadata: { hungerRestore: 25, _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.AMMO_556]: {
    id: ItemId.AMMO_556,
    category: ItemCategory.GUNS,
    name: '.556 Ammo',
    description: 'Rifle rounds. Fed by every rifle and the squad gun.',
    sprite: 'ammo-556',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 150,
    metadata: { _migrationStatus: 'imageCreated' },
  },
  [ItemId.WIRE_CUTTERS]: {
    id: ItemId.WIRE_CUTTERS,
    category: ItemCategory.TOOL,
    name: 'Wire Cutters',
    description: 'Heavy-duty cutters. Snips through barbwire fences.',
    sprite: 'wire-cutters',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.RARE, _migrationStatus: 'imageCreated' },
  },
  [ItemId.SCHOOL_BAG]: {
    id: ItemId.SCHOOL_BAG,
    category: ItemCategory.ARMOR,
    name: 'School Bag',
    description: 'A kid\'s nylon backpack. Not much, but better than your pockets.',
    sprite: 'school-bag',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: replace the placeholder recolor with real school bag art
    metadata: { _rarity: Rarity.COMMON, _equipType: EquipType.BACKPACK, inventorySize: 25, _migrationStatus: 'imageCreated' },
  },
  [ItemId.HIKING_BACKPACK]: {
    id: ItemId.HIKING_BACKPACK,
    category: ItemCategory.ARMOR,
    name: 'Hiking Backpack',
    description: 'A framed trekking pack. Roomy enough for a real haul.',
    sprite: 'hiking-backpack',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: replace the placeholder recolor with real hiking backpack art
    metadata: { _rarity: Rarity.RARE, _equipType: EquipType.BACKPACK, inventorySize: 40, _migrationStatus: 'imageCreated' },
  },
  [ItemId.WINGBULL_DRINK]: {
    id: ItemId.WINGBULL_DRINK,
    category: ItemCategory.CONSUMABLE,
    name: 'Wingbull Drink',
    description: 'A warm can of energy drink. Doubles your wind and halves what it costs, for half a minute.',
    sprite: 'wingbull-drink',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 3,
    // The first power-up: no heal at all, just the buff. 30s is long enough to cross a chunk at a
    // sprint and short enough that it's a decision rather than a permanent upgrade.
    metadata: {
      _rarity: Rarity.RARE,
      // A token restore like every other drink, so a can is not *nothing* on an empty meter — the
      // buff is still what it is carried for.
      hungerRestore: 5,
      _buff: { type: BuffType.STAMINA_BOOST, durationSeconds: 30 },
      _consumeSound: '/sfx/items/drink.ogg',
    },
  },
  [ItemId.POISON_TUBE]: {
    id: ItemId.POISON_TUBE,
    category: ItemCategory.CONSUMABLE,
    name: 'Poison Tube',
    description: 'A sealed vial of antitoxin. Whatever drinks it shrugs off poison for a while.',
    sprite: 'poison-tube',
    // `droppable: false` is doing two jobs: it keeps the tube out of every rarity roll (so it
    // cannot turn up as loot despite being a normal registry entry) and it means the Brute's
    // stack is never dropped on death. The enemy carries it to *use*, not to give away.
    droppable: false,
    consumable: true,
    stackable: true,
    maxStack: 99,
    // No `_rarity` either, so nothing can reach it through a loot table. Its only source is
    // `EnemyTypeDef.inventory` — see the Brute in EnemyTypes.ts.
    metadata: {
      _buff: { type: BuffType.POISON_RESIST, durationSeconds: 20 },
      _consumeSound: '/sfx/items/drink.ogg',
    },
  },
  [ItemId.ASSAULT_PACK]: {
    id: ItemId.ASSAULT_PACK,
    category: ItemCategory.ARMOR,
    name: 'Assault Pack',
    description: 'Military MOLLE rucksack. Carries everything you can scavenge.',
    sprite: 'assault-pack',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.LEGENDARY, _equipType: EquipType.BACKPACK, inventorySize: 128, _migrationStatus: 'imageCreated' },
  },

  // ===========================================================================================
  // Scavenger loadout — the rest of the world's items.
  //
  // Each entry below reaches its art through a per-item JSON named for the item, so real art
  // lands as a PNG swap with no registry edit. Every one of them now has its own PNG and carries
  // `_migrationStatus: 'imageCreated'` — nothing here is on the shared placeholder any more.
  // `tools/gemini-image-creation/` is what generated them — see its README to add or redo one.
  //
  // Items whose *behaviour* isn't built yet deliberately declare **no** `_weaponType` /
  // `_throwType` / `_buff`, so nothing half-works: they are inventory objects with a
  // `// TODO-HUMAN: implement this item` until the system behind them exists.
  // ===========================================================================================

  // --- Tools & utility ------------------------------------------------------------------------
  [ItemId.MATCHES]: {
    id: ItemId.MATCHES,
    category: ItemCategory.TOOL,
    name: 'Matches',
    description: 'A damp book of matches. A few of them might still strike.',
    sprite: 'matches',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    // TODO-HUMAN: implement this item — an ignition source (lighting a
    // molotov, a campfire, a fuse) has no system behind it yet.
    metadata: { _rarity: Rarity.COMMON, _migrationStatus: 'imageCreated' },
  },
  [ItemId.LIGHTER]: {
    id: ItemId.LIGHTER,
    category: ItemCategory.TOOL,
    name: 'Lighter',
    description: 'A scratched plastic lighter. Still a bit of fluid in it.',
    sprite: 'lighter',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — the reusable counterpart to Matches.
    metadata: { _rarity: Rarity.COMMON, _migrationStatus: 'imageCreated' },
  },
  [ItemId.DUCT_TAPE]: {
    id: ItemId.DUCT_TAPE,
    category: ItemCategory.TOOL,
    name: 'Duct Tape',
    description: 'A half-used roll of duct tape. Fixes anything, briefly.',
    sprite: 'duct-tape',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — intended as a crafting/repair
    // material, and there is no crafting system yet.
    metadata: { _rarity: Rarity.COMMON, _migrationStatus: 'imageCreated' },
  },
  [ItemId.BATTERIES]: {
    id: ItemId.BATTERIES,
    category: ItemCategory.TOOL,
    name: 'Batteries',
    description: 'A pack of AA batteries. Something around here must need them.',
    sprite: 'batteries',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 8,
    // TODO-HUMAN: the Flashlight, Walkie Talkie and Radar should check `_powerSource` once implemented.
    metadata: { _rarity: Rarity.COMMON, _powerSource: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.POWER_PACK]: {
    id: ItemId.POWER_PACK,
    category: ItemCategory.TOOL,
    name: 'Power Pack',
    description: 'A sealed military power cell. Does the work of a pack of batteries.',
    sprite: 'power-pack',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    metadata: { _rarity: Rarity.RARE, _powerSource: true },
  },
  [ItemId.FLASHLIGHT]: {
    id: ItemId.FLASHLIGHT,
    category: ItemCategory.TOOL,
    name: 'Flashlight',
    description: 'A rubberized torch. The beam flickers, but it cuts the dark. Needs a battery in your pack.',
    sprite: 'flashlight',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // Like the headlamp but off-hand and a much narrower `_lightRadius`.
    metadata: { _rarity: Rarity.RARE, _offhand: true, _lightRadius: 0.18, _shadeColor: 0xffa040, _shadeStrength: 0.2, _migrationStatus: 'imageCreated' },
  },
  [ItemId.LAMP]: {
    id: ItemId.LAMP,
    category: ItemCategory.TOOL,
    name: 'Lamp',
    description: 'A battered camping lantern. Throws a warm circle of light.',
    sprite: 'lamp',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — like the Flashlight, it needs a light radius. Art is a placeholder.
    metadata: { _rarity: Rarity.COMMON, _offhand: true },
  },
  [ItemId.ROPE]: {
    id: ItemId.ROPE,
    category: ItemCategory.TOOL,
    name: 'Rope',
    description: 'A coil of nylon rope. Frayed at one end.',
    sprite: 'rope',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 2,
    // TODO-HUMAN: implement this item.
    metadata: { _rarity: Rarity.COMMON, _migrationStatus: 'imageCreated' },
  },
  [ItemId.COMPASS]: {
    id: ItemId.COMPASS,
    category: ItemCategory.TOOL,
    name: 'Compass',
    description: 'A brass field compass. The needle still swings true.',
    sprite: 'compass',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // Carrying it unlocks the inventory's MAP tab.
    metadata: {
      _rarity: Rarity.RARE,
        _cutscene: StorySceneId.FOUND_COMPASS, _migrationStatus: 'imageCreated'
    },
  },
  [ItemId.WALKIE_TALKIE]: {
    id: ItemId.WALKIE_TALKIE,
    category: ItemCategory.TOOL,
    name: 'Walkie Talkie',
    description: 'A handheld radio. Mostly static — but not always.',
    sprite: 'walkie-talkie',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — a natural hook for the story/dialog
    // system (StoryScenes.ts) rather than for combat.
    metadata: { _rarity: Rarity.RARE, _migrationStatus: 'imageCreated' },
  },
  [ItemId.RADAR]: {
    id: ItemId.RADAR,
    category: ItemCategory.TOOL,
    name: 'Radar',
    description: 'A handheld bio-scanner console. Paints whatever is breathing nearby.',
    sprite: 'radar',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // Equipped in the off-hand slot, this switches on the minimap's radar mode (`src/ui/huds/MinimapHUD.ts`).
    metadata: {
      _rarity: Rarity.LEGENDARY,
        _offhand: true,
      _cutscene: StorySceneId.FOUND_RADAR, _migrationStatus: 'imageCreated'
    },
  },
  [ItemId.JOURNAL]: {
    id: ItemId.JOURNAL,
    category: ItemCategory.MISC,
    name: 'Journal',
    description: 'A water-stained notebook. Someone kept writing right up to the end.',
    sprite: 'journal',
    droppable: false,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // Holding it unlocks the inventory's JOURNAL tab (the monster pokédex),
    // which is why it stays MISC rather than becoming a TOOL you carry.
    metadata: {
      _rarity: Rarity.RARE,
        _cutscene: StorySceneId.FOUND_JOURNAL, _migrationStatus: 'imageCreated'
    },
  },

  [ItemId.SCRAP_METAL]: {
    id: ItemId.SCRAP_METAL,
    category: ItemCategory.MATERIAL,
    name: 'Scrap Metal',
    description: 'Rusted gears, bolts and bent sheet metal. Someone could build something from it.',
    sprite: 'scrap-metal',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    // TODO-HUMAN: implement this item — a crafting/repair material, and there is no crafting system yet.
    metadata: { _rarity: Rarity.COMMON, _material: true, _migrationStatus: 'imageCreated' },
  },

  [ItemId.NAILS]: {
    id: ItemId.NAILS,
    category: ItemCategory.MATERIAL,
    name: 'Nails',
    description: 'A fistful of rusted nails. Bent, but they still bite.',
    sprite: 'nails',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 20,
    // TODO-HUMAN: implement this item — a crafting/repair material, and there is no crafting system yet.
    metadata: { _rarity: Rarity.COMMON, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.WOODEN_PLANKS]: {
    id: ItemId.WOODEN_PLANKS,
    category: ItemCategory.MATERIAL,
    name: 'Wooden Planks',
    description: 'Weathered boards pried off something. Good for barricades.',
    sprite: 'wooden-planks',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — a crafting/repair material, and there is no crafting system yet.
    metadata: { _rarity: Rarity.COMMON, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.CIRCUIT_BOARD]: {
    id: ItemId.CIRCUIT_BOARD,
    category: ItemCategory.MATERIAL,
    name: 'Circuit Board',
    description: 'A green board pulled from a dead machine. A few chips still look alive.',
    sprite: 'circuit-board',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — a crafting/repair material, and there is no crafting system yet.
    metadata: { _rarity: Rarity.COMMON, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.LOGIC_BOARD]: {
    id: ItemId.LOGIC_BOARD,
    category: ItemCategory.MATERIAL,
    name: 'Logic Board',
    description: 'A small controller board with a transformer coil and a single IC.',
    sprite: 'logic-board',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — a crafting/repair material, and there is no crafting system yet.
    metadata: { _rarity: Rarity.COMMON, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.SALVAGED_CIRCUIT_BOARD]: {
    id: ItemId.SALVAGED_CIRCUIT_BOARD,
    category: ItemCategory.MATERIAL,
    name: 'Salvaged Circuit Board',
    description: 'Cracked and corroded, but some of the traces are intact.',
    sprite: 'salvaged-circuit-board',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — a crafting/repair material, and there is no crafting system yet.
    metadata: { _rarity: Rarity.COMMON, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.GENERATOR_CONTROL_MODULE]: {
    id: ItemId.GENERATOR_CONTROL_MODULE,
    category: ItemCategory.MISC,
    name: 'Generator Control Module',
    description: 'The brains of a backup generator. Somewhere, one is missing this.',
    sprite: 'generator-control-module',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — a repair part for a generator, and no repair system exists yet.
    metadata: { _rarity: Rarity.RARE, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.MOTOR_CONTROL_MODULE]: {
    id: ItemId.MOTOR_CONTROL_MODULE,
    category: ItemCategory.MISC,
    name: 'Motor Control Module',
    description: 'A drive controller with frayed leads. Industrial machinery runs on these.',
    sprite: 'motor-control-module',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — a repair part for machinery, and no repair system exists yet.
    metadata: { _rarity: Rarity.RARE, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.VINYL_RECORD]: {
    id: ItemId.VINYL_RECORD,
    category: ItemCategory.MISC,
    name: 'Vinyl Record',
    description: 'A scratched 60s record. Rust & Ruin, Gothic Apocalypse.',
    sprite: 'vinyl-record',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — needs a record player to play it.
    metadata: { _rarity: Rarity.RARE, _material: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.ANTIDOTE_VIAL]: {
    id: ItemId.ANTIDOTE_VIAL,
    category: ItemCategory.MISC,
    name: 'Antidote Vial',
    description: 'A stoppered vial with a biohazard label. Whoever made it had a reason.',
    sprite: 'antidote-vial',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 2,
    // TODO-HUMAN: ties into the serum plot; for now drinking it is a long poison resistance.
    metadata: { _rarity: Rarity.EPIC, _buff: { type: BuffType.POISON_RESIST, durationSeconds: 60 }, _migrationStatus: 'imageCreated' },
  },
  [ItemId.BINOCULARS]: {
    id: ItemId.BINOCULARS,
    category: ItemCategory.TOOL,
    name: 'Binoculars',
    description: 'Field binoculars with a green-stained strap. See trouble before it sees you.',
    sprite: 'binoculars',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — a long-range view mode has no system behind it yet.
    metadata: { _rarity: Rarity.COMMON, _migrationStatus: 'imageCreated' },
  },
  [ItemId.HOSPITAL_BADGE]: {
    id: ItemId.HOSPITAL_BADGE,
    category: ItemCategory.MISC,
    name: 'Hospital Staff Badge',
    description: 'Medical staff clearance, Level 1. The photo is faded.',
    sprite: 'hospital-badge',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — an access badge; no badge-locked doors exist yet.
    metadata: { _rarity: Rarity.RARE, _isKey: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.LAB_BADGE]: {
    id: ItemId.LAB_BADGE,
    category: ItemCategory.MISC,
    name: 'Lab Security Badge',
    description: 'Security clearance for the lab and blast vestibule.',
    sprite: 'lab-badge',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — an access badge; no badge-locked doors exist yet.
    metadata: { _rarity: Rarity.RARE, _isKey: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.POWER_PLANT_BADGE]: {
    id: ItemId.POWER_PLANT_BADGE,
    category: ItemCategory.MISC,
    name: 'Power Plant Badge',
    description: 'Red-banded plant staff badge. Level 1 access.',
    sprite: 'power-plant-badge',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — an access badge; no badge-locked doors exist yet.
    metadata: { _rarity: Rarity.RARE, _isKey: true, _migrationStatus: 'imageCreated' },
  },
  [ItemId.WAREHOUSE_BADGE]: {
    id: ItemId.WAREHOUSE_BADGE,
    category: ItemCategory.MISC,
    name: 'Warehouse Badge',
    description: 'Blue-banded warehouse badge. Level 2 access.',
    sprite: 'warehouse-badge',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // TODO-HUMAN: implement this item — an access badge; no badge-locked doors exist yet.
    metadata: { _rarity: Rarity.RARE, _isKey: true, _migrationStatus: 'imageCreated' },
  },

  // --- Food & drink --------------------------------------------------------------------------
  [ItemId.COLA_BOTTLE]: {
    id: ItemId.COLA_BOTTLE,
    category: ItemCategory.CONSUMABLE,
    name: 'Cola Bottle',
    description: 'A flat bottle of cola. Warm, sweet, and better than nothing.',
    sprite: 'cola-bottle',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 4,
    metadata: { hungerRestore: 8, _consumeSound: '/sfx/items/drink.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.WHITE_MONSTER]: {
    id: ItemId.WHITE_MONSTER,
    category: ItemCategory.CONSUMABLE,
    name: 'White Monster',
    description: 'A cold can of energy drink. Sharpens you up and puts a spring in your step.',
    sprite: 'white-monster',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 3,
    // ELECTRICITY is the speed buff (BUFF_DEFS). `_buff` holds exactly one application, so the
    // stamina half of "speed + stamina" isn't expressible yet.
    // TODO-FEATURE: let `_buff` take a list so one drink can grant ELECTRICITY *and*
    // STAMINA_BOOST — `consumeInventoryItem` already applies every effect an item declares, so
    // this is a shape change in ItemMetadata plus a loop there.
    metadata: {
      _rarity: Rarity.RARE,
      hungerRestore: 5,
      _buff: { type: BuffType.ELECTRICITY, durationSeconds: 20 },
      _consumeSound: '/sfx/items/drink.ogg', _migrationStatus: 'imageCreated'
    },
  },
  [ItemId.NICOTINE_POUCH]: {
    id: ItemId.NICOTINE_POUCH,
    category: ItemCategory.CONSUMABLE,
    name: 'Nicotine Pouch',
    description: 'A tin of nicotine pouches. Steadies the hands and quickens the feet.',
    sprite: 'nicotine-pouch',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 10,
    // TODO-FEATURE: same single-`_buff` limit as White Monster — the stamina half awaits a
    // multi-buff `_buff`. Speed only for now.
    metadata: {
      _rarity: Rarity.COMMON,
      _buff: { type: BuffType.ELECTRICITY, durationSeconds: 15 },
      _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated'
    },
  },
  [ItemId.MEDICATION]: {
    id: ItemId.MEDICATION,
    category: ItemCategory.CONSUMABLE,
    name: 'Medication',
    description: 'A little orange pill bottle. Takes the ache out of your legs for a while.',
    sprite: 'medication',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 6,
    // A short stamina dose — the cheap, brief counterpart to the Wingbull Drink's 30s.
    metadata: {
      _rarity: Rarity.COMMON,
      _buff: { type: BuffType.STAMINA_BOOST, durationSeconds: 12 },
      _consumeSound: '/sfx/items/drink.ogg', _migrationStatus: 'imageCreated'
    },
  },
  [ItemId.MORPHINE]: {
    id: ItemId.MORPHINE,
    category: ItemCategory.CONSUMABLE,
    name: 'Morphine',
    description: 'A military morphine auto-injector. Blots out damage you have no time for.',
    sprite: 'morphine',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 2,
    // A drip, not a patch-up: 6 HP/s for 10s is the same 60 health the flat heal used to give, paid
    // out over the fight instead of before it. That is what an auto-injector that 'blots out damage
    // you have no time for' should feel like — and it makes the syringe, which heals 50 at once, a
    // genuinely different tool rather than a smaller morphine.
    metadata: {
      _rarity: Rarity.RARE,
      _buff: { type: BuffType.REGENERATION, durationSeconds: 10 },
      _consumeSound: '/sfx/items/syringe.ogg', _migrationStatus: 'imageCreated'
    },
  },
  [ItemId.SPAM_CAN]: {
    id: ItemId.SPAM_CAN,
    category: ItemCategory.CONSUMABLE,
    name: 'Spam Can',
    description: 'A tin of processed meat. Outlives everything, including its label.',
    sprite: 'spam-can',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 4,
    metadata: { hungerRestore: 25, _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.RAW_MEAT]: {
    id: ItemId.RAW_MEAT,
    category: ItemCategory.CONSUMABLE,
    name: 'Raw Meat',
    description: 'A cut of fresh venison. Fills the belly, but eating it raw risks food poisoning.',
    // TODO-HUMAN: replace the shared placeholder sprite with real raw meat art.
    sprite: 'PLACEHOLDER-SLUG',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 5,
    // Food poisoning is the existing poison debuff, reused: a 15% roll for 20s per bite.
    metadata: {
      hungerRestore: 10,
      _consumeDebuff: { debuff: { type: DebuffType.POISON, durationSeconds: 20 }, chance: 0.15 },
      _consumeSound: '/sfx/items/eat.ogg',
    },
  },
  [ItemId.BEANS]: {
    id: ItemId.BEANS,
    category: ItemCategory.CONSUMABLE,
    name: 'Beans',
    description: 'A can of baked beans. Cold, straight from the tin.',
    sprite: 'beans',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 4,
    metadata: { hungerRestore: 20, _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.MILITARY_MRE]: {
    id: ItemId.MILITARY_MRE,
    category: ItemCategory.CONSUMABLE,
    name: 'Military MRE',
    description: 'Menu 4, meal ready-to-eat. Ugly, filling and older than it should be.',
    sprite: 'military-mre',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 2,
    metadata: { hungerRestore: 45, _rarity: Rarity.RARE, _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.RICE]: {
    id: ItemId.RICE,
    category: ItemCategory.CONSUMABLE,
    name: 'Rice',
    description: 'A bag of dry rice. Chewy, filling, endless.',
    sprite: 'rice',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 3,
    // The biggest restore in the game, at the cost of being a bag of dry rice: 'chewy, filling,
    // endless' is a full third of the meter.
    metadata: { hungerRestore: 30, _consumeSound: '/sfx/items/eat.ogg', _migrationStatus: 'imageCreated' },
  },
  [ItemId.WHISKEY]: {
    id: ItemId.WHISKEY,
    category: ItemCategory.CONSUMABLE,
    name: 'Whiskey',
    description: 'A bottle of cheap bourbon. Dulls the pain, and everything else with it.',
    sprite: 'whiskey',
    droppable: true,
    consumable: true,
    stackable: true,
    maxStack: 2,
    // TODO-FEATURE: drinking it should SLOW the player. Not expressible today: `_debuff`
    // afflictions only bill damage per tick (see Debuffs.ts) and there is no stat-scaling
    // debuff — a slow needs either a `multipliers` field on `DebuffDef` (mirroring `BuffDef`)
    // or a negative-multiplier buff type. A drink's token hunger restore for now, with no downside —
    // it no longer heals, because 'dulls the pain' is a promise the medical items keep instead.
    metadata: { _rarity: Rarity.COMMON, hungerRestore: 5, _consumeSound: '/sfx/items/drink.ogg', _migrationStatus: 'imageCreated' },
  },

  // --- Melee weapons -------------------------------------------------------------------------
  // Fully functional — `makeMelee` needs nothing but numbers.
  [ItemId.SPIKED_BAT]: makeMelee(MELEE_BASE.spikedBat, ItemId.SPIKED_BAT, Rarity.RARE, { attackStat: 16, attackCooldown: 0.35 }, 'A bat with nails driven through it. Everything the aluminum one does, and it bites.'),
  [ItemId.SHOVEL]: makeMelee(MELEE_BASE.shovel, ItemId.SHOVEL, Rarity.RARE, { attackStat: 20, attackCooldown: 0.45 }, 'A steel garden spade. Long reach, and the flat of it rings off a skull.'),
  [ItemId.HATCHET]: makeMelee(MELEE_BASE.hatchet, ItemId.HATCHET, Rarity.RARE, { attackStat: 24, attackCooldown: 0.45, _critChance: 0.18, _critMultiplier: 1.9 }, 'A short camping hatchet. Quicker than the fire axe, nearly as mean.'),
  [ItemId.PIPE_WRENCH]: makeMelee(MELEE_BASE.pipeWrench, ItemId.PIPE_WRENCH, Rarity.COMMON, { attackStat: 11, attackCooldown: 0.45 }, 'A heavy plumber\'s wrench. Slow, awkward, and it does dent things.'),
  [ItemId.BRASS_KNUCKLES]: makeMelee(MELEE_BASE.brassKnuckles, ItemId.BRASS_KNUCKLES, Rarity.COMMON, { attackStat: 9, attackCooldown: 0.3 }, 'A worn set of brass knuckles. Barely a weapon — but fast, and always on you.'),
  [ItemId.FIRE_EXTINGUISHER]: {
    id: ItemId.FIRE_EXTINGUISHER,
    category: ItemCategory.HANDHELD_WEAPONS,
    name: 'Fire Extinguisher',
    description: 'A pressurized red cylinder. Smothers a fire, or the face of whatever set it.',
    sprite: 'fire-extinguisher',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // The flamethrower's `SPRAY` shape, shorter and nearly harmless: 1 damage per 0.2 s tick is
    // 5 per second, an eighth of the flamethrower's — a nuisance, not a weapon. No `_overheat`, so
    // it never locks out. Its `attackStat` is per tick, so — like the flamethrower's — it is not
    // comparable to a per-swing or per-shot number, which is why `rarity.test.ts` bands only
    // RANGED and MELEE and a spray sits outside them.
    // TODO-FEATURE: dousing a molotov's fire zone (the slow is its `_debuff`, below).
    metadata: {
      _rarity: Rarity.RARE, _weaponType: WeaponType.SPRAY, _firingMoveMultiplier: 0.5, attackStat: 1, attackCooldown: 0.2,
      _maxRange: 1.5, _impactRadius: 0.5, _detectionRange: 2.5,
      // A wide, breathing cloud: ±13 degrees, the tip pulled in by up to a quarter.
      _sprayConeDegrees: 13, _sprayLengthJitter: 0.25, _sprayParticle: VfxEffect.EXTINGUISHER_PUFF,
      // Half speed on whatever it coats, refreshed by every tick that lands.
      _debuff: { type: DebuffType.SLOWED },
      // TODO-HUMAN-ADD-SFX: an extinguisher hiss; the hand-throw whoosh stands in.
      _fireSound: '/sfx/melee/throw.ogg',
      _migrationStatus: 'imageCreated',
    },
  },

  // --- Firearms ------------------------------------------------------------------------------
  // The six guns below, then the rocket launcher, the flamethrower (a `SPRAY`) and the flare gun.
  [ItemId.RUGER_10_22]: makeWeapon(WEAPON_BASE.ruger1022, ItemId.RUGER_10_22, Rarity.RARE, { attackStat: 24, attackCooldown: 0.45, _detectionRange: 13 }, 'A rimfire hunting rifle. The rounds are small, but it puts them where you point it, quickly.'),
  [ItemId.M1911]: makeWeapon(WEAPON_BASE.m1911, ItemId.M1911, Rarity.RARE, { attackStat: 28, attackCooldown: 0.55, _detectionRange: 7 }, 'A well-kept service automatic. More gun than the 9mm it shares rounds with.'),
  [ItemId.REVOLVER]: makeWeapon(WEAPON_BASE.revolver, ItemId.REVOLVER, Rarity.RARE, { attackStat: 32, attackCooldown: 0.7, _detectionRange: 7 }, 'A six-shot wheel gun. Six chances, then a long reload.'),
  [ItemId.AK47]: makeWeapon(WEAPON_BASE.ak47, ItemId.AK47, Rarity.EPIC, { attackStat: 38, attackCooldown: 0.35, _detectionRange: 11 }, 'The rifle that outlived its century. Heavy rounds, heavier recoil.'),
  [ItemId.M249]: makeWeapon(WEAPON_BASE.m249, ItemId.M249, Rarity.EPIC, { attackStat: 40, attackCooldown: 0.35, _detectionRange: 12 }, 'A belt-fed squad machine gun. It does not stop, so neither should you.'),
  [ItemId.MAGNUM]: makeWeapon(WEAPON_BASE.magnum, ItemId.MAGNUM, Rarity.LEGENDARY, { attackStat: 60, attackCooldown: 0.5, _detectionRange: 10 }, 'A long-barrelled magnum. Punches through a zombie and whatever stood behind it.'),
  [ItemId.ROCKET_LAUNCHER]: {
    id: ItemId.ROCKET_LAUNCHER,
    category: ItemCategory.GUNS,
    name: 'Rocket Launcher',
    description: 'A shoulder-fired launcher tube. One rocket left, and one street to spend it on.',
    sprite: 'rocket-launcher',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // A launcher like the M320: the blast is the rocket's own metadata (`ThrowType.ROCKET`, flat
    // flight, contact fuse); only the reach and the speed are the tube's. Slower than the M320's
    // lob, so a flat shot stays readable on screen.
    metadata: {
      _rarity: Rarity.LEGENDARY, _weaponType: WeaponType.LAUNCHER, _ammoType: ItemId.AMMO_ROCKET, _ammoCost: 1,
      attackCooldown: 1.8, _throwRange: 14, _throwSpeed: 18, _detectionRange: 14,
      // TODO-HUMAN-ADD-SFX: a rocket launch; the M320's thump stands in.
      _fireSound: '/sfx/firearms/launcher.ogg',
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.FLAMETHROWER]: {
    id: ItemId.FLAMETHROWER,
    category: ItemCategory.GUNS,
    name: 'Flamethrower',
    description: 'A strapped fuel tank and a pilot light. Turns a corridor into a decision.',
    sprite: 'flamethrower',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // `WeaponType.SPRAY`: a 3-tile piercing stream, 6 damage every 0.15 s (40 per second) to
    // everything in it. No ammo — heat is the limit: 20 ticks (3 s of held fire) from cold to the
    // cap, then at least 2.5 s locked out. `attackStat` is per tick, so it sits outside the
    // RANGED/MELEE bands `rarity.test.ts` checks (see the extinguisher).
    // TODO-FEATURE: a fuel drain, the BURN debuff on what it hits, and fire zones left behind.
    metadata: {
      _rarity: Rarity.EPIC, _weaponType: WeaponType.SPRAY, _firingMoveMultiplier: 0.5, attackStat: 6, attackCooldown: 0.15,
      _maxRange: 3, _impactRadius: 0.6, _detectionRange: 4,
      // A tight stream: ±7 degrees of waver, the tip flickering in by up to 15%.
      _sprayConeDegrees: 7, _sprayLengthJitter: 0.15, _sprayParticle: VfxEffect.FLAME_PARTICLE,
      _overheat: {
        max: 100,
        heatPerShot: 5,
        coolPerSecond: 30,
        coolJitter: 0.5,
        coolDelay: 0.4,
        overheatDuration: 2.5,
        rearmFraction: 0.4,
      },
      // TODO-HUMAN-ADD-SFX: a flamethrower roar (ideally a loop); the molotov's crackle stands in.
      _fireSound: '/sfx/explosives/fire-crackle.ogg',
      _migrationStatus: 'imageCreated',
    },
  },
  [ItemId.FLARE_GUN]: {
    id: ItemId.FLARE_GUN,
    category: ItemCategory.GUNS,
    name: 'Flare Gun',
    description: 'An orange signal pistol. Fires a flare far further than you can throw one.',
    sprite: 'flare-gun',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // Fires the flare item itself, exactly as the M320 fires grenades: the burn is the flare's own
    // metadata (`ThrowType.FLARE`), and only the flight — much further and faster — is the gun's.
    metadata: {
      _rarity: Rarity.RARE, _weaponType: WeaponType.LAUNCHER, _ammoType: ItemId.FLARE, _ammoCost: 1,
      attackCooldown: 1.0, _throwRange: 11, _throwSpeed: 24, _detectionRange: 11,
      // TODO-HUMAN-ADD-SFX: a flare-pistol pop; the potato launcher's stands in.
      _fireSound: '/sfx/firearms/spud-gun.ogg',
      _migrationStatus: 'imageCreated',
    },
  },

  // --- Throwables ----------------------------------------------------------------------------
  [ItemId.FLARE]: {
    id: ItemId.FLARE,
    category: ItemCategory.THROWABLE,
    name: 'Flare',
    description: 'A hand-struck signal flare. Burns hot enough to read a map by, and to be seen.',
    sprite: 'flare',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 5,
    // This one item is also the Flare Gun's ammo — thrown by hand, or fired further by the gun.
    // Deliberately not a second cartridge item: there is one flare, and the gun is a way to
    // deliver it.
    // `ThrowType.FLARE`: lands, lies burning for `_burnDuration` seconds, and is gone — no damage,
    // no blast. The small stick (`_projectileSprite`) is what flies and what lies on the ground.
    // TODO-FEATURE: lighting the area round it (LightingSystem has no dynamic lights yet) and
    // drawing enemies to it.
    metadata: {
      _rarity: Rarity.COMMON, _weaponType: WeaponType.THROWABLE, _throwType: ThrowType.FLARE,
      attackCooldown: 0.8, _throwRange: 5, _throwSpeed: 13, _burnDuration: 9,
      _projectileSprite: 'flare-small', _trailParticle: VfxEffect.FLARE_TRAIL,
      _groundEffect: VfxEffect.FLARE_BURN,
    },
  },
  [ItemId.TEAR_GAS]: {
    id: ItemId.TEAR_GAS,
    category: ItemCategory.THROWABLE,
    name: 'Tear Gas',
    description: 'A riot-control canister. Fills a room with something you cannot fight through.',
    sprite: 'tear-gas',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — inert (no `_throwType`). The insertion point is already
    // named in AGENTS.md: a lingering cloud is the molotov's refresh-per-tick zone with a
    // debuff instead of fire, so it needs a GAS ThrowType in ThrowableSystem.
    metadata: { _rarity: Rarity.RARE, _migrationStatus: 'imageCreated' },
  },
  [ItemId.SMOKE_GRENADE]: {
    id: ItemId.SMOKE_GRENADE,
    category: ItemCategory.THROWABLE,
    name: 'Smoke Grenade',
    description: 'A smoke canister. Buys you a way out instead of a way through.',
    sprite: 'smoke-grenade',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — inert. Wants a cloud that breaks enemy line of sight
    // (CollisionWorld.hasLineOfSight) rather than one that deals damage.
    metadata: { _rarity: Rarity.RARE, _migrationStatus: 'imageCreated' },
  },
  [ItemId.FLASH_BANG]: {
    id: ItemId.FLASH_BANG,
    category: ItemCategory.THROWABLE,
    name: 'Flash Bang',
    description: 'A stun grenade. All the bang of the real thing and none of the shrapnel.',
    sprite: 'flash-bang',
    droppable: true,
    consumable: false,
    stackable: true,
    maxStack: 3,
    // TODO-HUMAN: implement this item — inert. Wants a blast that stuns instead of damaging
    // (an enemy state stall plus a screen flash), which is a new ThrowType, not a stat tweak.
    metadata: { _rarity: Rarity.EPIC, _migrationStatus: 'imageCreated' },
  },

  // --- Headgear ------------------------------------------------------------------------------
  // Every helmet below is HEADGEAR beside the Gas Mask. No armor is drawn on the player — the
  // player has one sprite set whatever is equipped, see PLAYER_SPRITE_SHEET in PlayerSystem.ts.
  // `damageReduction` is DECLARED BUT NOT YET IMPLEMENTED engine-wide — see its docblock; these
  // values state the intent alongside body armor's.
  [ItemId.KEVLAR_HELMET]: {
    id: ItemId.KEVLAR_HELMET,
    category: ItemCategory.ARMOR,
    name: 'Kevlar Helmet',
    description: 'A military ballistic helmet. The best thing you will ever put on your head.',
    sprite: 'kevlar-helmet',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.EPIC, _equipType: EquipType.HEADGEAR, damageReduction: 0.25, _migrationStatus: 'imageCreated' },
  },
  [ItemId.MOTORCYCLE_HELMET]: {
    id: ItemId.MOTORCYCLE_HELMET,
    category: ItemCategory.ARMOR,
    name: 'Motorcycle Helmet',
    description: 'A full-face road helmet. Nothing gets at your face, and you can barely hear.',
    sprite: 'motorcycle-helmet',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.RARE, _equipType: EquipType.HEADGEAR, damageReduction: 0.2, _migrationStatus: 'imageCreated' },
  },
  [ItemId.HARD_HAT]: {
    id: ItemId.HARD_HAT,
    category: ItemCategory.ARMOR,
    name: 'Hard Hat',
    description: 'A construction site hard hat. Rated for falling bricks, not for teeth.',
    sprite: 'hard-hat',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.COMMON, _equipType: EquipType.HEADGEAR, damageReduction: 0.1, _migrationStatus: 'imageCreated' },
  },
  [ItemId.BICYCLE_HELMET]: {
    id: ItemId.BICYCLE_HELMET,
    category: ItemCategory.ARMOR,
    name: 'Bicycle Helmet',
    description: 'A vented foam bike helmet. Better than your bare skull, and that is the pitch.',
    sprite: 'bicycle-helmet',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.COMMON, _equipType: EquipType.HEADGEAR, damageReduction: 0.05, _migrationStatus: 'imageCreated' },
  },
  [ItemId.SKI_MASK]: {
    id: ItemId.SKI_MASK,
    category: ItemCategory.ARMOR,
    name: 'Ski Mask',
    description: 'A knitted balaclava. Keeps the wind out and your face to yourself.',
    sprite: 'ski-mask',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // No protection at all — it fills the slot, like the Gas Mask.
    metadata: { _rarity: Rarity.COMMON, _equipType: EquipType.HEADGEAR, _migrationStatus: 'imageCreated' },
  },
  [ItemId.BEANIE]: {
    id: ItemId.BEANIE,
    category: ItemCategory.ARMOR,
    name: 'Beanie',
    description: 'A wool beanie. Warm, and it stops nothing whatsoever.',
    sprite: 'beanie',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    metadata: { _rarity: Rarity.COMMON, _equipType: EquipType.HEADGEAR, _migrationStatus: 'imageCreated' },
  },
  [ItemId.NIGHT_VISION_GOGGLES]: {
    id: ItemId.NIGHT_VISION_GOGGLES,
    category: ItemCategory.ARMOR,
    name: 'Night Vision Goggles',
    description: 'A military head-mounted scope rig. Heavy on the neck, and it slows you down a little. Needs a battery in your pack.',
    sprite: 'night-vision-goggles',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // The speed cost is the rig's weight; in a `_void` room the world goes phosphor green.
    metadata: { _rarity: Rarity.RARE, _equipType: EquipType.HEADGEAR, speedMultiplier: 0.95, _lightRadius: 0.40, _shadeColor: 0x4dff4d, _shadeStrength: 0.85, _migrationStatus: 'imageCreated' },
  },
  [ItemId.HEADLAMP]: {
    id: ItemId.HEADLAMP,
    category: ItemCategory.ARMOR,
    name: 'Headlamp',
    description: 'A caver\'s elastic-strap headlamp. A beam of light wherever you look, and that is all it does. Needs a battery in your pack.',
    sprite: 'headlamp',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // No weight penalty; a narrower `_lightRadius` than the goggles, and a faint warm bulb.
    metadata: { _rarity: Rarity.RARE, _equipType: EquipType.HEADGEAR, _lightRadius: 0.30, _shadeColor: 0xffa040, _shadeStrength: 0.2, _migrationStatus: 'imageCreated' },
  },

  // --- Armor ---------------------------------------------------------------------------------
  [ItemId.LEATHER_JACKET]: {
    id: ItemId.LEATHER_JACKET,
    category: ItemCategory.ARMOR,
    name: 'Leather Jacket',
    description: 'A battered biker jacket. Light, quiet, and it takes a bite before you do.',
    sprite: 'leather-jacket',
    droppable: true,
    consumable: false,
    stackable: false,
    maxStack: 1,
    // The lightest vest: a little protection, no speed cost.
    metadata: { _rarity: Rarity.COMMON, _equipType: EquipType.VEST, damageReduction: 0.15, _migrationStatus: 'imageCreated' },
  },
};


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
    item => item.droppable && item.metadata?._rarity === rarity
  );
}

function pickWeightedRarity(entries: LootTableEntry[]): LootTableEntry {
  const rarities: string[] = Object.values(Rarity);
  const rarityEntries = entries.filter(e => rarities.includes(e)) as Rarity[];
  const specificEntries = entries.filter(e => !rarities.includes(e));

  const totalRarityWeight = rarityEntries.reduce((sum, r) => sum + RARITY_WEIGHTS[r], 0);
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
 * Rolls the drops for a killed enemy: nothing unless its `dropChance` hits, then 1..maxDrops
 * rolls against its loot table, each resolving to a random item of the chosen rarity (or the
 * named item). Failed rolls are simply skipped, so a kill can yield fewer drops than rolls.
 */
export function resolveLoot(enemyType: EnemyType): LootDrop[] {
  const def = ENEMY_TYPES[enemyType];
  if (!def || simRandom() >= def.dropChance) return [];
  return resolveLootTable(def.lootTable, def.maxDrops);
}

/**
 * The roll behind `resolveLoot`, for anything else that carries a loot table (a deer). Same
 * rules: 1..maxDrops rolls, failed rolls skipped.
 */
export function resolveLootTable(lootTable: LootTableEntry[], maxDrops: number): LootDrop[] {
  if (lootTable.length === 0) return [];

  const rollCount = 1 + Math.floor(simRandom() * maxDrops);
  const drops: LootDrop[] = [];

  for (let i = 0; i < rollCount; i++) {
    const entry = pickWeightedRarity(lootTable);
    const item = pickFromEntry(entry);
    if (!item) continue;
    const quantity = item.stackable
      ? 1 + Math.floor(simRandom() * Math.min(item.maxStack, MAX_STACKABLE_DROP_QUANTITY))
      : 1;
    drops.push({ itemId: item.id, quantity });
  }

  return drops;
}
