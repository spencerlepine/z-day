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
  AMMO_44MAG = 'ammo44mag',
  AMMO_22LR = 'ammo22lr',
  AMMO_ROCKET = 'ammoRocket',
  AMMO_TANK_SHELL = 'ammoTankShell',
  BARBWIRE = 'barbwire',
  SHOTGUN = 'shotgun',
  GLOCK = 'glock',
  DEAGLE = 'deagle',
  GRENADE = 'grenade',
  /** The frag grenade with `DamageType.POISON` — the first elemental weapon. */
  POISON_GRENADE = 'poisonGrenade',
  GRENADE_LAUNCHER = 'grenadeLauncher',
  POTATO = 'potato',
  POTATO_LAUNCHER = 'potatoLauncher',
  EXPLODING_POTATO = 'explodingPotato',
  DYNAMITE = 'dynamite',
  MOLOTOV = 'molotov',
  DOOR_KEY = 'doorKey',
  /**
   * The three themed keys, each opening exactly one door type. They are ordinary
   * items rather than a key *system*: a door names the id it wants
   * through `requiresKey`, so a fourth lock is a key id, a registry entry and a door def —
   * never a new mechanism. Each has its own keycard sprite.
   */
  VAULT_DOOR_KEY = 'vaultDoorKey',
  WAREHOUSE_DOOR_KEY = 'warehouseDoorKey',
  LAB_DOOR_KEY = 'labDoorKey',
  HOSPITAL_DOOR_KEY = 'hospitalDoorKey',
  POWER_PLANT_DOOR_KEY = 'powerPlantDoorKey',
  BIOLAB_DOOR_KEY = 'biolabDoorKey',
  FUEL_CAN = 'fuelCan',
  PROPANE_TANK = 'propaneTank',
  SLEEPING_BAG = 'sleepingBag',
  SLEEPING_BAG_TAN = 'sleepingBagTan',
  SYRINGE = 'syringe',
  C4 = 'c4',
  CHOCOLATE = 'chocolate',
  MED_KIT = 'medKit',
  AXE = 'axe',
  BASEBALL_BAT = 'baseballBat',
  KNIFE = 'knife',
  FRYING_PAN = 'fryingPan',
  M4A4 = 'm4a4',
  WATER_BOTTLE = 'waterBottle',
  BOOTS = 'boots',
  TACTICAL_CROCS = 'tacticalCrocs',
  BODY_ARMOR = 'bodyArmor',
  GHILLIE_SUIT = 'ghillieSuit',
  GAS_MASK = 'gasMask',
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

  // --- Tools & utility. Registered so loot, art and UI exist; behaviour is still TODO. ---
  MATCHES = 'matches',
  LIGHTER = 'lighter',
  DUCT_TAPE = 'ductTape',
  BATTERIES = 'batteries',
  POWER_PACK = 'powerPack',
  FLASHLIGHT = 'flashlight',
  LAMP = 'lamp',
  ROPE = 'rope',
  COMPASS = 'compass',
  WALKIE_TALKIE = 'walkieTalkie',
  RADAR = 'radar',
  JOURNAL = 'journal',
  SCRAP_METAL = 'scrapMetal',
  NAILS = 'nails',
  WOODEN_PLANKS = 'woodenPlanks',
  CIRCUIT_BOARD = 'circuitBoard',
  LOGIC_BOARD = 'logicBoard',
  SALVAGED_CIRCUIT_BOARD = 'salvagedCircuitBoard',
  GENERATOR_CONTROL_MODULE = 'generatorControlModule',
  MOTOR_CONTROL_MODULE = 'motorControlModule',
  VINYL_RECORD = 'vinylRecord',
  ANTIDOTE_VIAL = 'antidoteVial',
  BINOCULARS = 'binoculars',
  HOSPITAL_BADGE = 'hospitalBadge',
  LAB_BADGE = 'labBadge',
  POWER_PLANT_BADGE = 'powerPlantBadge',
  WAREHOUSE_BADGE = 'warehouseBadge',

  // --- Food & drink ---
  COLA_BOTTLE = 'colaBottle',
  WHITE_MONSTER = 'whiteMonster',
  NICOTINE_POUCH = 'nicotinePouch',
  MEDICATION = 'medication',
  MORPHINE = 'morphine',
  SPAM_CAN = 'spamCan',
  RAW_MEAT = 'rawMeat',
  BEANS = 'beans',
  MILITARY_MRE = 'militaryMre',
  RICE = 'rice',
  WHISKEY = 'whiskey',

  // --- Melee weapons ---
  SHOVEL = 'shovel',
  HATCHET = 'hatchet',
  SPIKED_BAT = 'spikedBat',
  PIPE_WRENCH = 'pipeWrench',
  BRASS_KNUCKLES = 'brassKnuckles',
  FIRE_EXTINGUISHER = 'fireExtinguisher',

  // --- Firearms ---
  AK47 = 'ak47',
  M249 = 'm249',
  M1911 = '1911',
  MAGNUM = 'magnum',
  REVOLVER = 'revolver',
  RUGER_10_22 = 'ruger1022',
  ROCKET_LAUNCHER = 'rocketLauncher',
  FLAMETHROWER = 'flamethrower',
  FLARE_GUN = 'flareGun',

  // --- Throwables ---
  FLARE = 'flare',
  TEAR_GAS = 'tearGas',
  SMOKE_GRENADE = 'smokeGrenade',
  FLASH_BANG = 'flashBang',

  // --- Headgear & armor ---
  KEVLAR_HELMET = 'kevlarHelmet',
  BICYCLE_HELMET = 'bicycleHelmet',
  MOTORCYCLE_HELMET = 'motorcycleHelmet',
  HARD_HAT = 'hardHat',
  SKI_MASK = 'skiMask',
  BEANIE = 'beanie',
  NIGHT_VISION_GOGGLES = 'nightVisionGoggles',
  HEADLAMP = 'headlamp',
  LEATHER_JACKET = 'leatherJacket',
}
