# Item sprite checklist

Every item sprite in the game (`ItemRegistry` `sprite` frame names), to be redrawn with this tool.
Output name = the current frame name, so `import <name>` replaces the current art one for one.
Generated art stays in `output/<name>/` until the user picks items to import.

Mark `[x]` when `output/<name>/<name>.png` renders with zero warnings and the preview was checked
on the 5 grounds and in a slot.

**119 sprites.** Batches A-H are the agent work split; P are the approved mockup pilots.

Out of scope (native-size projectile art, not item drops): `tank-shell` (`ammoTankShell` is never
dropped; its sprite is the in-flight shell), `rocket-tiny`, `rocket`, `rocket-small`, `flare-small`,
`ballista-bolt`, `poison-ball`, `sonic-wave`, `twin-tracer`.

## A food & drink

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `bread` | consumables | `bread` (Bread) | 1024×1024 `consumables/bread.json` |  |
| [x] | `bone` | consumables | `bone` (Bone) | 16×16 `consumables/bone.json` |  |
| [x] | `chocolate` | consumables | `chocolate` (Chocolate) | 1024×1024 `consumables/chocolate.json` |  |
| [x] | `water-bottle` | consumables | `waterBottle` (Water Bottle) | 1024×1024 `consumables/water-bottle.json` |  |
| [x] | `tuna-can` | consumables | `tunaCan` (Tuna Can) | 1024×1024 `consumables/tuna-can.json` |  |
| [x] | `wingbull-drink` | consumables | `wingbullDrink` (Wingbull Drink) | 128×128 `consumables/wingbull-drink.json` |  |
| [x] | `cola-bottle` | consumables | `colaBottle` (Cola Bottle) | 1024×1024 `consumables/cola-bottle.json` |  |
| [x] | `white-monster` | consumables | `whiteMonster` (White Monster) | 1024×1024 `consumables/white-monster.json` |  |
| [x] | `spam-can` | consumables | `spamCan` (Spam Can) | 1024×1024 `consumables/spam-can.json` |  |
| [x] | `military-mre` | consumables | `militaryMre` (Military MRE) | 128×128 `consumables/military-mre.json` |  |
| [x] | `rice` | consumables | `rice` (Rice) | 1024×1024 `consumables/rice.json` |  |
| [x] | `whiskey` | consumables | `whiskey` (Whiskey) | 1024×1024 `consumables/whiskey.json` |  |
| [x] | `raw-meat` | consumables | `rawMeat` (Raw Meat) | none | no art today (`PLACEHOLDER-SLUG`); set `sprite: 'raw-meat'` in ItemRegistry on import |
| [x] | `nicotine-pouch` | consumables | `nicotinePouch` (Nicotine Pouch) | 1024×1024 `consumables/nicotine-pouch.json` |  |

## B medical & throwables

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `bandage` | consumables | `bandage` (Bandage) | 1024×1024 `consumables/bandage.json` |  |
| [x] | `syringe` | consumables | `syringe` (Syringe) | 1024×1024 `consumables/syringe.json` |  |
| [x] | `medication` | consumables | `medication` (Medication) | 1024×1024 `consumables/medication.json` |  |
| [x] | `morphine` | consumables | `morphine` (Morphine) | 1024×1024 `consumables/morphine.json` |  |
| [x] | `poison-tube` | consumables | `poisonTube` (Poison Tube) | 128×128 `consumables/poison-tube.json` |  |
| [x] | `antidote-vial` | misc | `antidoteVial` (Antidote Vial) | 128×128 `misc/antidote-vial.json` |  |
| [x] | `molotov` | throwables | `molotov` (Molotov) | 1024×1024 `throwables/molotov.json` |  |
| [x] | `dynamite` | throwables | `dynamite` (Dynamite) | 128×128 `throwables/dynamite.json` |  |
| [x] | `exploding-potato` | throwables | `explodingPotato` (Exploding Potato) | 16×16 `throwables/16x16-exploding-potato.json` | old frame lives in `throwables/16x16-exploding-potato.json`; remove before import |
| [x] | `flare` | throwables | `flare` (Flare) | 64×64 `throwables/flare.json` |  |
| [x] | `tear-gas` | throwables | `tearGas` (Tear Gas) | 1024×1024 `throwables/tear-gas.json` |  |
| [x] | `smoke-grenade` | throwables | `smokeGrenade` (Smoke Grenade) | 1024×1024 `throwables/smoke-grenade.json` |  |
| [x] | `flash-bang` | throwables | `flashBang` (Flash Bang) | 1024×1024 `throwables/flash-bang.json` |  |
| [x] | `potato` | projectile-weapons | `potato` (Potato) | 128×128 `projectile-weapons/potato.json` |  |

## C melee & hand tools

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `crowbar` | handheld-weapons | `crowbar` (Crowbar) | 1024×1024 `handheld-weapons/crowbar.json` |  |
| [x] | `baseball-bat` | handheld-weapons | `baseballBat` (Baseball Bat) | 1024×1024 `handheld-weapons/baseball-bat.json` |  |
| [x] | `knife` | handheld-weapons | `knife` (Knife) | 1024×1024 `handheld-weapons/knife.json` |  |
| [x] | `frying-pan` | handheld-weapons | `fryingPan` (Frying Pan) | 1024×1024 `handheld-weapons/frying-pan.json` |  |
| [x] | `spiked-bat` | handheld-weapons | `spikedBat` (Spiked Bat) | 1024×1024 `handheld-weapons/spiked-bat.json` |  |
| [x] | `shovel` | handheld-weapons | `shovel` (Shovel) | 1024×1024 `handheld-weapons/shovel.json` |  |
| [x] | `hatchet` | handheld-weapons | `hatchet` (Hatchet) | 1024×1024 `handheld-weapons/hatchet.json` |  |
| [x] | `pipe-wrench` | handheld-weapons | `pipeWrench` (Pipe Wrench) | 1024×1024 `handheld-weapons/pipe-wrench.json` |  |
| [x] | `brass-knuckles` | handheld-weapons | `brassKnuckles` (Brass Knuckles) | 1024×1024 `handheld-weapons/brass-knuckles.json` |  |
| [x] | `fire-extinguisher` | handheld-weapons | `fireExtinguisher` (Fire Extinguisher) | 1024×1024 `handheld-weapons/fire-extinguisher.json` |  |
| [x] | `wire-cutters` | tools | `wireCutters` (Wire Cutters) | 1024×1024 `tools/wire-cutters.json` |  |
| [x] | `rope` | tools | `rope` (Rope) | 1024×1024 `tools/rope.json` |  |
| [x] | `duct-tape` | tools | `ductTape` (Duct Tape) | 1024×1024 `tools/duct-tape.json` |  |

## D guns

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `1911` | projectile-weapons | `1911` (1911) | 1024×1024 `projectile-weapons/1911.json` |  |
| [x] | `shotgun` | projectile-weapons | `shotgun` (Shotgun) | 1024×1024 `projectile-weapons/shotgun.json` |  |
| [x] | `deagle` | projectile-weapons | `deagle` (Desert Eagle) | 128×128 `projectile-weapons/deagle.json` |  |
| [x] | `m4a4` | projectile-weapons | `m4a4` (M4A4) | 1024×1024 `projectile-weapons/m4a4.json` |  |
| [x] | `ak47` | projectile-weapons | `ak47` (AK-47) | 1024×1024 `projectile-weapons/ak47.json` |  |
| [x] | `m249` | projectile-weapons | `m249` (M249) | 128×128 `projectile-weapons/m249.json` |  |
| [x] | `magnum` | projectile-weapons | `magnum` (Magnum) | 1024×1024 `projectile-weapons/magnum.json` |  |
| [x] | `revolver` | projectile-weapons | `revolver` (Revolver) | 1024×1024 `projectile-weapons/revolver.json` |  |
| [x] | `ruger-10-22` | projectile-weapons | `ruger1022` (Ruger 10/22) | 128×128 `projectile-weapons/ruger-10-22.json` |  |
| [x] | `rocket-launcher` | projectile-weapons | `rocketLauncher` (Rocket Launcher) | 1024×1024 `projectile-weapons/rocket-launcher.json` |  |
| [x] | `flamethrower` | projectile-weapons | `flamethrower` (Flamethrower) | 1024×1024 `projectile-weapons/flamethrower.json` |  |
| [x] | `flare-gun` | projectile-weapons | `flareGun` (Flare Gun) | 128×128 `projectile-weapons/flare-gun.json` |  |
| [x] | `grenade-launcher` | projectile-weapons | `grenadeLauncher` (M320 Grenade Launcher) | 128×128 `projectile-weapons/grenade-launcher.json` |  |
| [x] | `potato-launcher` | projectile-weapons | `potatoLauncher` (Potato Launcher) | 128×128 `projectile-weapons/potato-launcher.json` |  |

## E ammo, placeables & light

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `ammo-9mm` | projectile-weapons | `ammo9mm` (9mm Ammo) | 1024×1024 `projectile-weapons/ammo-9mm.json` |  |
| [x] | `ammo-12g` | projectile-weapons | `ammo12g` (12 Gauge Shells) | 1024×1024 `projectile-weapons/ammo-12g.json` |  |
| [x] | `ammo-44magnum` | projectile-weapons | `ammo44mag` (.44 Magnum Ammo) | 64×64 `projectile-weapons/ammo-44magnum.json` |  |
| [x] | `ammo-22lr` | projectile-weapons | `ammo22lr` (.22LR Ammo) | 64×64 `projectile-weapons/ammo-22lr.json` |  |
| [x] | `ammo-rocket` | projectile-weapons | `ammoRocket` (Rockets) | 64×64 `projectile-weapons/ammo-rocket.json` |  |
| [x] | `ammo-556` | projectile-weapons | `ammo556` (.556 Ammo) | 1024×1024 `projectile-weapons/ammo-556.json` |  |
| [x] | `barbwire` | placeables | `barbwire` (Barbwire) | 1024×1024 `placeables/barbwire.json` |  |
| [x] | `c4` | placeables | `c4` (C4) | 1024×1024 `placeables/c4.json` |  |
| [x] | `fuel-can` | placeables | `fuelCan` (Fuel Can) | 1024×1024 `placeables/fuel-can.json` |  |
| [x] | `propane` | placeables | `propaneTank` (Propane Tank) | 128×128 `placeables/propane.json` |  |
| [x] | `sleeping-bag` | placeables | `sleepingBag` (Sleeping Bag) | 128×128 `placeables/sleeping-bag.json` |  |
| [x] | `sleeping-bag-tan` | placeables | `sleepingBagTan` (Sleeping Bag) | 128×128 `placeables/sleeping-bag-tan.json` |  |
| [x] | `matches` | tools | `matches` (Matches) | 1024×1024 `tools/matches.json` |  |
| [x] | `lighter` | tools | `lighter` (Lighter) | 1024×1024 `tools/lighter.json` |  |
| [x] | `power-pack` | tools | `powerPack` (Power Pack) | 16×16 `tools/16x16-power-pack.json` | old frame lives in `tools/16x16-power-pack.json`; remove before import |
| [x] | `flashlight` | tools | `flashlight` (Flashlight) | 1024×1024 `tools/flashlight.json` |  |
| [x] | `lamp` | tools | `lamp` (Lamp) | 16×16 `tools/lamp.json` |  |

## F armor & bags

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `boots` | armor | `boots` (Boots) | 1024×1024 `armor/boots.json` |  |
| [x] | `tactical-crocs` | armor | `tacticalCrocs` (Tactical Crocs) | 128×128 `armor/tactical-crocs.json` |  |
| [x] | `body-armor` | armor | `bodyArmor` (Body Armor) | 1024×1024 `armor/body-armor.json` |  |
| [x] | `ghillie-suit` | armor | `ghillieSuit` (Ghillie Suit) | 128×128 `armor/ghillie-suit.json` |  |
| [x] | `gas-mask` | armor | `gasMask` (Gas Mask) | 128×128 `armor/gas-mask.json` |  |
| [x] | `school-bag` | armor | `schoolBag` (School Bag) | 128×128 `armor/backpacks.json` | old frame lives in `armor/backpacks.json`; remove it there before import |
| [x] | `hiking-backpack` | armor | `hikingBackpack` (Hiking Backpack) | 128×128 `armor/backpacks.json` | old frame lives in `armor/backpacks.json`; remove it there before import |
| [x] | `assault-pack` | armor | `assaultPack` (Assault Pack) | 128×128 `armor/backpacks.json` | old frame lives in `armor/backpacks.json`; remove it there before import |
| [x] | `kevlar-helmet` | armor | `kevlarHelmet` (Kevlar Helmet) | 1024×1024 `armor/kevlar-helmet.json` |  |
| [x] | `motorcycle-helmet` | armor | `motorcycleHelmet` (Motorcycle Helmet) | 1024×1024 `armor/motorcycle-helmet.json` |  |
| [x] | `hard-hat` | armor | `hardHat` (Hard Hat) | 1024×1024 `armor/hard-hat.json` |  |
| [x] | `bicycle-helmet` | armor | `bicycleHelmet` (Bicycle Helmet) | 1024×1024 `armor/bicycle-helmet.json` |  |
| [x] | `ski-mask` | armor | `skiMask` (Ski Mask) | 1024×1024 `armor/ski-mask.json` |  |
| [x] | `beanie` | armor | `beanie` (Beanie) | 1024×1024 `armor/beanie.json` |  |
| [x] | `night-vision-goggles` | armor | `nightVisionGoggles` (Night Vision Goggles) | 128×128 `armor/night-vision-goggles.json` |  |
| [x] | `headlamp` | armor | `headlamp` (Headlamp) | 128×128 `armor/headlamp.json` |  |
| [x] | `leather-jacket` | armor | `leatherJacket` (Leather Jacket) | 1024×1024 `armor/leather-jacket.json` |  |

## G keys, badges & gadgets

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `door-key-warehouse` | misc | `warehouseDoorKey` (Warehouse Door Key) | 128×128 `misc/door-key-warehouse.json` |  |
| [x] | `door-key-lab` | misc | `labDoorKey` (Lab Door Key) | 128×128 `misc/door-key-lab.json` |  |
| [x] | `door-key-hospital` | misc | `hospitalDoorKey` (Hospital Door Key) | 128×128 `misc/door-key-hospital.json` |  |
| [x] | `door-key-power-plant` | misc | `powerPlantDoorKey` (Power Plant Door Key) | 128×128 `misc/door-key-power-plant.json` |  |
| [x] | `door-key-biolab` | misc | `biolabDoorKey` (Biolab Door Key) | 128×128 `misc/door-key-biolab.json` |  |
| [x] | `hospital-badge` | misc | `hospitalBadge` (Hospital Staff Badge) | 128×128 `misc/hospital-badge.json` |  |
| [x] | `lab-badge` | misc | `labBadge` (Lab Security Badge) | 128×128 `misc/lab-badge.json` |  |
| [x] | `power-plant-badge` | misc | `powerPlantBadge` (Power Plant Badge) | 128×128 `misc/power-plant-badge.json` |  |
| [x] | `warehouse-badge` | misc | `warehouseBadge` (Warehouse Badge) | 128×128 `misc/warehouse-badge.json` |  |
| [x] | `compass` | tools | `compass` (Compass) | 1024×1024 `tools/compass.json` |  |
| [x] | `walkie-talkie` | tools | `walkieTalkie` (Walkie Talkie) | 1024×1024 `tools/walkie-talkie.json` |  |
| [x] | `radar` | tools | `radar` (Radar) | 1024×1024 `tools/radar.json` |  |
| [x] | `binoculars` | tools | `binoculars` (Binoculars) | 128×128 `tools/binoculars.json` |  |

## H materials & parts

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `journal` | misc | `journal` (Journal) | 1024×1024 `misc/journal.json` |  |
| [x] | `scrap-metal` | misc | `scrapMetal` (Scrap Metal) | 128×128 `misc/scrap-metal.json` |  |
| [x] | `nails` | misc | `nails` (Nails) | 128×128 `misc/nails.json` |  |
| [x] | `wooden-planks` | misc | `woodenPlanks` (Wooden Planks) | 128×128 `misc/wooden-planks.json` |  |
| [x] | `circuit-board` | misc | `circuitBoard` (Circuit Board) | 128×128 `misc/circuit-board.json` |  |
| [x] | `logic-board` | misc | `logicBoard` (Logic Board) | 128×128 `misc/logic-board.json` |  |
| [x] | `salvaged-circuit-board` | misc | `salvagedCircuitBoard` (Salvaged Circuit Board) | 128×128 `misc/salvaged-circuit-board.json` |  |
| [x] | `generator-control-module` | misc | `generatorControlModule` (Generator Control Module) | 128×128 `misc/generator-control-module.json` |  |
| [x] | `motor-control-module` | misc | `motorControlModule` (Motor Control Module) | 128×128 `misc/motor-control-module.json` |  |
| [x] | `vinyl-record` | misc | `vinylRecord` (Vinyl Record) | 128×128 `misc/vinyl-record.json` |  |

## P pilots (approved mockups)

| done | sprite | category | item IDs | current art | notes |
|---|---|---|---|---|---|
| [x] | `med-kit` | consumables | `medKit` (Med Kit) | 1024×1024 `consumables/med-kit.json` |  |
| [x] | `beans` | consumables | `beans` (Beans) | 1024×1024 `consumables/beans.json` |  |
| [x] | `axe` | handheld-weapons | `axe` (Axe) | 1024×1024 `handheld-weapons/axe.json` |  |
| [x] | `glock` | projectile-weapons | `glock` (Glock) | 1024×1024 `projectile-weapons/glock.json` |  |
| [x] | `grenade` | throwables | `grenade`, `poisonGrenade` (Grenade; Poison Grenade) | 1024×1024 `throwables/grenade.json` | shared by `grenade` and `poisonGrenade` |
| [x] | `batteries` | tools | `batteries` (Batteries) | 1024×1024 `tools/batteries.json` |  |
| [x] | `door-key` | misc | `doorKey`, `vaultDoorKey` (Door Key; Vault Door Key) | 1024×1024 `misc/door-key.json` | shared by `doorKey` and `vaultDoorKey` |
