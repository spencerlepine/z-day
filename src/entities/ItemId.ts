/**
 * ItemId — the identifier of every item in the game.
 *
 * Its own module, and deliberately a **leaf**: it imports nothing. It lived in `ItemRegistry`,
 * but `EnemyTypes` now names items too (an enemy type's starting `inventory`) and `ItemRegistry`
 * already imports `EnemyTypes` for `EnemyType` and `Rarity` — so leaving the enum there would
 * have forced `EnemyTypes` to either close that cycle or spell item ids as bare strings, against
 * the codebase's "always use enums" rule.
 *
 * Re-exported from `ItemRegistry`, so every existing `import { ItemId } from './ItemRegistry'`
 * keeps working. The item *definitions* still live there; this is only the name list.
 */
export enum ItemId {
  CROWBAR = 'crowbar',
  BANDAGE = 'bandage',
  BREAD = 'bread',
  AMMO_9MM = 'ammo9mm',
  AMMO_12G = 'ammo12g',
  BARBWIRE = 'barbwire',
  SHOTGUN = 'shotgun',
  SHOTGUN_RARE = 'shotgunRare',
  SHOTGUN_LEGENDARY = 'shotgunLegendary',
  SHOTGUN_EPIC = 'shotgunEpic',
  PISTOL = 'pistol',
  PISTOL_RARE = 'pistolRare',
  PISTOL_LEGENDARY = 'pistolLegendary',
  PISTOL_EPIC = 'pistolEpic',
  DEAGLE = 'deagle',
  DEAGLE_RARE = 'deagleRare',
  DEAGLE_LEGENDARY = 'deagleLegendary',
  DEAGLE_EPIC = 'deagleEpic',
  GRENADE = 'grenade',
  /** The frag grenade with `DamageType.POISON` — the first elemental weapon. */
  POISON_GRENADE = 'poisonGrenade',
  GRENADE_LAUNCHER = 'grenadeLauncher',
  POTATO = 'potato',
  POTATO_LAUNCHER = 'potatoLauncher',
  DYNAMITE = 'dynamite',
  MOLOTOV = 'molotov',
  DOOR_KEY = 'doorKey',
  FUEL_CAN = 'fuelCan',
  PROPANE_TANK = 'propaneTank',
  SYRINGE = 'syringe',
  C4 = 'c4',
  CHOCOLATE = 'chocolate',
  MEDICINE_BOTTLE = 'medicineBottle',
  MED_KIT = 'medKit',
  AXE = 'axe',
  AXE_RARE = 'axeRare',
  AXE_LEGENDARY = 'axeLegendary',
  AXE_EPIC = 'axeEpic',
  BASEBALL_BAT = 'baseballBat',
  BASEBALL_BAT_RARE = 'baseballBatRare',
  BASEBALL_BAT_LEGENDARY = 'baseballBatLegendary',
  BASEBALL_BAT_EPIC = 'baseballBatEpic',
  KNIFE = 'knife',
  KNIFE_RARE = 'knifeRare',
  KNIFE_LEGENDARY = 'knifeLegendary',
  KNIFE_EPIC = 'knifeEpic',
  FRYING_PAN = 'fryingPan',
  FRYING_PAN_RARE = 'fryingPanRare',
  FRYING_PAN_LEGENDARY = 'fryingPanLegendary',
  FRYING_PAN_EPIC = 'fryingPanEpic',
  M4A4 = 'm4a4',
  M4A4_RARE = 'm4a4Rare',
  M4A4_LEGENDARY = 'm4a4Legendary',
  M4A4_EPIC = 'm4a4Epic',
  WATER_BOTTLE = 'waterBottle',
  BOOTS = 'boots',
  TACTICAL_CROCS = 'tacticalCrocs',
  CHEM_SUIT = 'chemSuit',
  BODY_ARMOR = 'bodyArmor',
  GHILLIE_SUIT = 'ghillieSuit',
  TUNA_CAN = 'tunaCan',
  AMMO_556 = 'ammo556',
  WIRE_CUTTERS = 'wireCutters',
  BONE = 'bone',
  SCHOOL_BAG = 'schoolBag',
  HIKING_BACKPACK = 'hikingBackpack',
  ASSAULT_PACK = 'assaultPack',
  /** Energy drink — the first power-up consumable. Applies `BuffType.STAMINA_BOOST`. */
  WINGBULL_DRINK = 'wingbullDrink',
  /**
   * The Brute's own stimulant, carried in its starting `inventory` and never dropped
   * (`droppable: false`, in no loot table) — it exists so an enemy can buff itself.
   */
  POISON_TUBE = 'poisonTube',
}
