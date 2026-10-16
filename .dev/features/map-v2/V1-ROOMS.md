# v1 indoor rooms: every room type, how they nested, what they were made of

Generated from the v1 map generator (`.dev/seed-map-generator/lib/config/`: `interiors/*.mjs`, `floors/*.mjs`, `furniture/*.mjs`, `bunkers.mjs`, `terrain.mjs`, `haunted.mjs`, `mines.mjs`, `lib/houses.mjs`) and the 114 room maps it last generated (git `93459128^`, `src/assets/maps/*_room.json`). The v2 rooms are `content/data/world/rooms/*.yaml`: every type below is in them at least once, nested the way v1 nested it (`depth`, `parent`, `entry`, `chance`, `joins`). Room shapes stay procedural; the nesting is fixed in the YAML.

## How v1 nested rooms

- **Zones share one map.** A room type ("house kind") is one indoor map split by wall piers and partitions into zones (a house: living, kitchen, bedroom, bathroom, sometimes a hall). The v2 YAML gives each zone its own room at the same `depth`, joined by a `doorway`. A zone that only some floorplans have gets `chance` = the share of floorplans with it.
- **`levels` go one layer down (or up).** A room type can hang another map off a zone: a trapdoor, stairs, a ladder, a hole. Each has a `chance` (a house basement 0.35, a cabin root cellar 0.6).
- **Networks are procedural tunnel maps** (sewers, bunker levels, labs, mines, crypts): corridors, junctions, alcoves and arena chambers on a grid. A network has side `rooms` (ordinary room types or templates behind doors off its corridors) and `levels` / `exits` to deeper networks.
- **Shared networks are one map with many ways in.** A link marked `shared` reuses the map if it already exists: one sewer map took manholes from four overworld chunks; the vent ducts joined bunker L1, L2, L3 and a surface vent; four adits led into one gallery map. The v2 YAML makes the first way in the `parent` and lists the rest in `joins`.
- **Hallways** are openings drawn into the wall itself (each material's `-ext` sheet: `opening_south_fade` through a south wall, `opening_corridor` / `_dark` / `_light` through a north wall), with a clear `doorway` threshold on the floor cell. v1 placed one: the haunted church's way out of the nave. v2 has them as door types `hallway_north` (south-wall opening, faces north) and `hallway_south` (north-wall opening, faces south).
- **Templates** are fixed small rooms (hidden bunkers, root cellars, maintenance rooms) or pointers to a network (`sewers`, `mine`, the mine adits).
- **Budgets** (not migrated): 120 rooms in the whole world, 5 per overworld chunk, building rooms nest at most 2 deep with chance 0.45, `levels` at most 8 deep.

## Layers: the deepest chains

Depth counts maps from the overworld (1 = the room behind the building door), each map at the first layer it is reached. Zones of one map are the same depth.

| Entry room type | Layers | One deepest chain |
|---|---|---|
| kind:lab-entrance | 7 | lab-entrance → blast-vestibule → bunker-l1 → lab-l2 → lab-l3 → boss-lair → boss-lair-catwalk |
| kind:power-plant | 5 | power-plant → power-plant-galleries → sludge-galleries → boss-lair → lab-office |
| tpl:mines-adit-timber | 4 | mines-adit-timber → mines-galleries → mines-workings → mine-hoist-room |
| tpl:mines-adit-concrete | 4 | mines-adit-concrete → mines-galleries → mines-workings → mine-hoist-room |
| tpl:mines-adit-caved | 4 | mines-adit-caved → mines-galleries → mines-workings → mine-hoist-room |
| tpl:mines-cave-rock | 4 | mines-cave-rock → mines-galleries → mines-workings → mine-hoist-room |
| tpl:mines-ground-hatch | 4 | mines-ground-hatch → mines-workings → mines-flooded → mines-motherlode |
| net:haunted-church | 4 | haunted-church → haunted-crypt → haunted-catacombs → catacomb |
| kind:house | 2 | house → basement |
| kind:cabin | 2 | cabin → root-cellar |
| kind:cabin-shed | 2 | cabin-shed → root-cellar |
| kind:farmhouse | 2 | farmhouse → basement |
| kind:ranger-station | 2 | ranger-station → root-cellar |
| kind:shanty | 2 | shanty → survivor-cache |
| kind:church | 2 | church → crypt |
| kind:mausoleum | 2 | mausoleum → catacomb |
| kind:auto-shop | 2 | auto-shop → service-pit |
| kind:police | 2 | police → evidence-room |
| kind:barn | 2 | barn → barn-loft |
| kind:fire-station | 2 | fire-station → fire-dorm |
| kind:factory | 2 | factory → control-room |
| kind:clinic | 2 | clinic → morgue |
| kind:house-2story | 2 | house-2story → house-upstairs |
| kind:ruin | 2 | ruin → rubble-basement |
| kind:airport-tower | 2 | airport-tower → airport-tower-cab |
| tpl:sewers | 2 | sewers → sewer-maintenance |
| tpl:mine | 2 | mine → mine-powder-magazine |
| tpl:desert-cave | 2 | desert-cave → mine-powder-magazine |

Every other entry type is a single layer: trailer, garage, storefront, motel, motel-office, kiosk, diner, greenhouse, boathouse, stilt-shack, radio-shack, quonset, gun-shop, motor-pool, command, warehouse, infirmary, mine-office, mine-assay, mine-hoist, mine-change, airport-terminal, airport-hangar, airport-shelter, airport-gatehouse, botanical-palm-house, botanical-glasshouse, botanical-potting-shed, city-supermarket, city-office, broadcast-transmitter-hall, broadcast-studio, broadcast-generator-shed, veteran-pristine, veteran-dead, veteran-raided, storm-cellar.

## Links between room types

| From | To | Via | Chance | Kind of link |
|---|---|---|---|---|
| kind:house | kind:basement | stairs-down | 0.35 | level from zone kitchen |
| kind:cabin | tpl:root-cellar | trapdoor | 0.6 | level from zone pantry |
| kind:cabin-shed | tpl:root-cellar | trapdoor | 0.6 | level from zone pantry |
| kind:farmhouse | kind:basement | stairs-down | 0.45 | level from zone kitchen |
| kind:farmhouse | tpl:root-cellar | cellar-door | 0.8 | level |
| kind:ranger-station | tpl:root-cellar | ladder-down | 0.5 | level from zone storage |
| kind:shanty | tpl:survivor-cache | dirt-hole | 0.35 | level from zone room |
| kind:church | kind:crypt | stairs-down | 0.6 | level from zone chapel |
| kind:church | tpl:bell-platform | ladder-up | 0.9 | level from zone nave |
| kind:haunted-vestry | net:haunted-crypt | trapdoor | 1 | level (shared map) from zone vestry |
| kind:mausoleum | kind:catacomb | stairs-down | 0.7 | level from zone crypt |
| kind:auto-shop | tpl:service-pit | grate-hole | 1 | level |
| kind:police | kind:evidence-room | stairs-down | 0.7 | level from zone bullpen |
| kind:barn | kind:barn-loft | ladder-up | 0.75 | level from zone storage/stalls |
| kind:fire-station | kind:fire-dorm | stairs-up | 0.6 | level from zone bay/bunks |
| kind:factory | kind:control-room | stairs-up | 0.8 | level from zone floor/control |
| kind:clinic | kind:morgue | stairs-down | 0.75 | level from zone corridor |
| kind:lab-entrance | kind:blast-vestibule | bunker-stairs-down | 1 | level from zone vault |
| kind:house-2story | kind:house-upstairs | stairs-up | 1 | level from zone hall |
| kind:blast-vestibule | net:bunker-l1 | bunker-bulkhead | 1 | level from zone airlock |
| kind:power-plant | net:power-plant-galleries | stairs-down | 1 | level from zone hall |
| kind:ruin | tpl:rubble-basement | hole | 1 | level |
| kind:airport-tower | kind:airport-tower-cab | stairs-up | 1 | level from zone ops |
| net:sewers | tpl:sewer-maintenance | door | 0.7 | side room |
| net:sewers | tpl:storm-drain | door | 0.6 | side room |
| net:sewers | net:sewers-main | grate-hole | 1 | level from zone junction |
| net:sewers-main | tpl:sewer-maintenance | door | 0.85 | side room |
| net:power-plant-galleries | net:sludge-galleries | bunker-bulkhead | 1 | level from zone junction |
| net:sludge-galleries | net:boss-lair | bunker-bulkhead | 1 | level (shared map) from zone junction/alcove |
| net:bunker-l1 | kind:barracks | door | 1 | side room |
| net:bunker-l1 | kind:armory | door | 0.85 | side room |
| net:bunker-l1 | kind:mess-hall | door | 0.8 | side room |
| net:bunker-l1 | kind:pump-house | door | 1 | side room |
| net:bunker-l1 | net:lab-l2 | bunker-stairs-down | 1 | level |
| net:bunker-l1 | net:vent-crawl | wall-vent | 1 | level (shared map) from zone alcove/tunnel |
| net:lab-l2 | kind:lab-records | door | 1 | side room |
| net:lab-l2 | kind:lab-meeting | door | 1 | side room |
| net:lab-l2 | kind:lab-servers | door | 1 | side room |
| net:lab-l2 | kind:lab-office | door | 1 | side room |
| net:lab-l2 | kind:lab-office | door | 0.5 | side room |
| net:lab-l2 | net:lab-l3 | bunker-stairs-down | 1 | level from zone junction |
| net:lab-l2 | net:vent-crawl | wall-vent | 1 | level (shared map) from zone alcove/tunnel |
| net:lab-l3 | kind:specimen-hall | door | 1 | side room |
| net:lab-l3 | kind:vivisection | door | 0.8 | side room |
| net:lab-l3 | kind:lab-cold-storage | door | 0.7 | side room |
| net:lab-l3 | kind:animal-pens | door | 0.75 | side room |
| net:lab-l3 | kind:growing-nursery | door | 0.7 | side room |
| net:lab-l3 | net:vent-crawl | wall-vent | 1 | level (shared map) from zone alcove/tunnel |
| net:lab-l3 | net:boss-lair | bunker-stairs-down | 1 | level (shared map) from zone junction |
| net:boss-lair | kind:lab-office | door | 0.9 | side room from zone tunnel/junction |
| net:boss-lair | kind:growing-nursery | door | 0.6 | side room from zone tunnel/junction |
| net:boss-lair | net:boss-lair-catwalk | ladder-up | 1 | level from zone lab |
| net:mine | tpl:mine-powder-magazine | door | 0.8 | side room |
| net:mine | net:mine-deep | dirt-hole | 1 | level from zone junction/alcove |
| net:haunted-church | kind:haunted-gallery | door | 1 | side room |
| net:haunted-church | kind:haunted-library | door | 1 | side room |
| net:haunted-church | kind:haunted-dining | door | 1 | side room |
| net:haunted-church | kind:haunted-parlour | door | 0.8 | side room |
| net:haunted-church | kind:haunted-vestry | door | 1 | side room |
| net:haunted-church | net:haunted-crypt | stairs-down | 1 | level (shared map) from zone apse |
| net:haunted-crypt | kind:crypt | door | 1 | side room |
| net:haunted-crypt | net:haunted-catacombs | hole | 1 | level (shared map) from zone junction |
| net:haunted-crypt | net:haunted-catacombs | hole | 1 | level (shared map) from zone alcove/tunnel |
| net:haunted-catacombs | kind:catacomb | door | 0.9 | side room |
| net:haunted-catacombs | net:the-hollow | dirt-hole | 1 | level (shared map) from zone alcove |
| net:haunted-catacombs | net:the-hollow | dirt-hole | 1 | level (shared map) from zone junction/tunnel |
| net:mines-adit | net:mines-galleries | mine-drift | 1 | level (shared map) from zone tunnel/alcove/junction |
| net:mines-raise | net:mines-workings | mine-ladder-hole | 1 | level (shared map) from zone junction/alcove/tunnel |
| net:mines-galleries | tpl:mine-lamp-room | door | 1 | side room |
| net:mines-galleries | tpl:mine-foreman-office | door | 1 | side room |
| net:mines-galleries | tpl:mines-magazine-room | door | 0.8 | side room |
| net:mines-galleries | net:mines-workings | mine-ladder-hole | 1 | level (shared map) from zone junction |
| net:mines-galleries | net:mines-workings | mine-winze | 1 | level (shared map) from zone alcove/tunnel |
| net:mines-galleries | net:mines-flooded | mine-winze | 1 | level (shared map) from zone alcove/junction |
| net:mines-workings | tpl:mine-hoist-room | door | 1 | side room |
| net:mines-workings | net:mines-flooded | mine-ore-pass | 1 | level (shared map) from zone alcove/junction |
| net:mines-workings | net:mines-flooded | mine-ladder-hole | 1 | level (shared map) from zone junction |
| net:mines-flooded | net:mines-motherlode | mine-rope | 1 | level from zone alcove/junction |

## Room types: walls, floors, objects

Walls are `indoor-rooms-<material>` sheets with weights; floors are interior-floor PNGs; objects are the furniture set (sheet `furniture/*.mjs`) by zone, condition swaps not listed. Wall decals per material and per type are in the YAML `wallDecals`.

### Room kinds (one map, zones inside)

#### house

v1 `houseInteriors`; skins: abandoned 0.45, ransacked 0.35, boarded 0.2; north wall one row; levels: stairs-down → basement (0.35)

- **living**: walls wallpaper 0.3, wallpaper-floral 0.3, wallpaper-trellis 0.15, drywall-painted 0.15, wood-panel 0.1; floor wood-plank 0.55, carpet-beige 0.45; objects couch-horizontal, coffee-table-horizontal, crt-tv-stand-horizontal, crt-tv-smashed, bookshelf
- **bedroom**: walls wallpaper-floral 0.35, wallpaper 0.25, wallpaper-trellis 0.2, drywall-painted 0.2; floor carpet-beige 0.6, wood-plank 0.4; objects double-bed-vertical, nightstand, dresser-horizontal, bookshelf
- **kitchen**: walls drywall 0.4, drywall-painted 0.35, wallpaper-trellis 0.25; floor linoleum; objects fridge, fridge-open-broken, kitchen-counter-sink-horizontal, stove, kitchen-counter-horizontal
- **bathroom**: walls clinical 0.6, drywall-painted 0.4; floor bath-tile; objects bathtub-horizontal, toilet, bathroom-sink
- **hall** (0.33 of floorplans): walls drywall 0.5, drywall-painted 0.3, wallpaper 0.2; floor wood-plank 0.8, carpet-beige 0.2; objects none

#### trailer

v1 `trailerInteriors`; skins: abandoned 0.55, rusted 0.45; north wall one row

- **kitchen**: walls wood-panel; floor linoleum-faux-wood; objects mini-fridge, kitchenette-counter-horizontal, kitchen-counter-sink-horizontal, stove
- **living**: walls wood-panel; floor linoleum-faux-wood 0.5, carpet-thin 0.5; objects counter-box-tv-horizontal, fold-down-table-horizontal
- **bedroom**: walls wood-panel 0.6, wood-panel-dark 0.4; floor carpet-thin 0.85, linoleum-faux-wood 0.15; objects narrow-bed-vertical, plastic-cabinet

#### cabin

v1 `cabinInteriors`; skins: abandoned 0.6, ransacked 0.4; north wall one row; levels: trapdoor → root-cellar (0.6)

- **living**: walls log; floor rustic-plank 0.85, wood-plank 0.15; objects wood-stove, firewood-pile, single-bed-vertical, table-chairs, record-player-stand, rifle-rack, bookshelf
- **bedroom**: walls log; floor rustic-plank 0.8, wood-plank 0.2; objects single-bed-vertical, wood-cabinet
- **pantry**: walls log 0.7, wood-panel 0.3; floor rustic-plank; objects pantry-shelf, wood-cabinet, grain-sacks

#### garage

v1 `garageInteriors`; skins: abandoned 0.6, ransacked 0.4; north wall one row

- **workshop**: walls stud-plywood; floor concrete-floor; objects workbench-horizontal, paint-cans, shelving-rack-stocked-vertical, gas-can
- **bay**: walls stud-plywood; floor concrete-floor; objects car-on-blocks-vertical, car-on-blocks-horizontal, shelving-rack-stocked-vertical, shelving-rack-toppled-horizontal, workbench-vertical, lawnmower, tire-pile-2-variation-1, tire-pile-2-variation-2, tire-pile-3-variation-1

#### storefront

v1 `storefrontInteriors`; skins: video-rental, pharmacy, liquor, arcade, pawn-shop, laundromat, office; north wall one row

- **retail**: walls drywall-commercial 0.5, drywall-painted 0.3, drywall 0.2; floor vinyl-checker 0.5, vinyl-plain 0.5; objects vhs-wall-rack, pharmacy-counter-horizontal, checkout-counter-horizontal, checkout-counter-looted-horizontal, reception-desk-horizontal, reception-desk-ransacked-horizontal, bullpen-desk-terminal-horizontal, bullpen-desk-terminal-ransacked-horizontal, office-chair-facing-north, office-chair-toppled, filing-cabinet-metal, filing-cabinet-metal-ransacked, change-machine, change-machine-pried, pawn-tool-shelf, pawn-tool-shelf-looted, rifle-rack, soap-vending-machine, soap-vending-machine-smashed, shelf-run-stocked-horizontal, shelf-run-sparse-horizontal, shelf-run-empty-horizontal, shelf-run-toppled-horizontal, new-release-display-horizontal, return-box, beer-cases-horizontal, arcade-cabinet, arcade-cabinet-blue, arcade-cabinet-smashed, pinball-machine, pinball-machine-smashed, folding-table-horizontal, folding-table-strewn-horizontal, laundry-cart, laundry-cart-tipped
- **stock**: walls cinderblock 0.6, concrete 0.4; floor concrete-floor; objects stock-rack-stocked, stock-rack-sparse, stock-rack-empty, box-pallet-horizontal, box-stack, gun-safe, gun-safe-open, filing-cabinet-bank-horizontal, filing-cabinet-bank-ransacked-horizontal, filing-cabinet-metal, filing-cabinet-metal-ransacked

#### motel

v1 `motelInteriors`; skins: abandoned 0.5, ransacked 0.35, trashed 0.15; north wall one row

- **room**: walls cinderblock-painted 0.85, cinderblock 0.15; floor carpet-motel-burgundy 0.5, carpet-motel-brown 0.5; objects double-bed-vertical, nightstand, dresser-tv-horizontal, suitcase
- **bath**: walls cinderblock-painted 0.5, clinical 0.5; floor bath-tile; objects bathtub-horizontal, toilet, bathroom-sink

#### motel-office

v1 `motelOfficeInteriors`; skins: abandoned 0.6, ransacked 0.4; north wall one row

- **lobby**: walls cinderblock-painted; floor carpet-motel-brown 0.4, vinyl-plain 0.35, linoleum 0.25; objects vending-machine, vending-machine-smashed, front-desk-horizontal, wood-chair
- **back**: walls cinderblock-painted 0.6, wood-panel 0.4; floor carpet-thin 0.6, carpet-motel-brown 0.25, linoleum 0.15; objects desk-bean-can-horizontal, wood-cabinet, suitcase

#### cabin-shed

v1 `cabinInteriors`; skins: abandoned 0.6, ransacked 0.4; north wall one row; levels: trapdoor → root-cellar (0.6)

- **living**: walls log; floor rustic-plank 0.85, wood-plank 0.15; objects wood-stove, firewood-pile, single-bed-vertical, table-chairs, record-player-stand, rifle-rack, bookshelf
- **bedroom**: walls log; floor rustic-plank 0.8, wood-plank 0.2; objects single-bed-vertical, wood-cabinet
- **pantry**: walls log 0.7, wood-panel 0.3; floor rustic-plank; objects pantry-shelf, wood-cabinet, grain-sacks
- **shed**: walls stud-plywood 0.6, log 0.4; floor rustic-plank 0.6, packed-dirt 0.4; objects workbench-horizontal, tool-rack-saws-horizontal, firewood-stack-horizontal, chopping-block-axe, oil-drum-rusty, gas-can

#### kiosk

v1 `kioskInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall one row

- **shop**: walls drywall-commercial 0.7, cinderblock-painted 0.3; floor vinyl-checker 0.45, vinyl-plain 0.55; objects checkout-counter-horizontal, checkout-counter-looted-horizontal, drink-cooler, drink-cooler-broken, snack-shelf-run-horizontal, snack-shelf-run-looted-horizontal, shelf-run-sparse-horizontal, shelf-run-empty-horizontal, motor-oil-rack, motor-oil-rack-looted, coffee-station, beer-cases-horizontal
- **closet** (0.5 of floorplans): walls cinderblock 0.6, concrete 0.4; floor concrete-floor; objects box-stack, stock-rack-sparse, stock-rack-empty

#### farmhouse

v1 `farmhouseInteriors`; skins: abandoned 0.5, ransacked 0.35, boarded 0.15; north wall one row; levels: stairs-down → basement (0.45), cellar-door → root-cellar (0.8)

- **living**: walls wallpaper-floral 0.35, wood-panel 0.3, wallpaper-trellis 0.2, drywall-painted 0.15; floor rustic-plank 0.6, wood-plank 0.4; objects farmhouse-table-horizontal, wood-stove, firewood-pile, couch-horizontal, crt-tv-stand-horizontal, bookshelf
- **bedroom**: walls wallpaper-floral 0.45, wallpaper-trellis 0.3, drywall-painted 0.25; floor wood-plank 0.55, rustic-plank 0.25, carpet-beige 0.2; objects double-bed-vertical, nightstand, wood-cabinet
- **kitchen**: walls drywall-painted 0.45, wallpaper-trellis 0.35, wood-panel 0.2; floor linoleum 0.6, rustic-plank 0.4; objects fridge, fridge-open-broken, kitchen-counter-sink-horizontal, stove, preserve-shelf-vertical, pantry-shelf
- **bathroom**: walls drywall-painted 0.6, clinical 0.4; floor bath-tile 0.7, linoleum 0.3; objects bathtub-horizontal, toilet, bathroom-sink
- **hall** (0.33 of floorplans): walls wood-panel 0.5, drywall-painted 0.3, wallpaper-floral 0.2; floor rustic-plank 0.7, wood-plank 0.3; objects none

#### ranger-station

v1 `rangerInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row; levels: ladder-down → root-cellar (0.5)

- **office**: walls wood-panel 0.7, log 0.3; floor linoleum-green 0.8, rustic-plank 0.2; objects ranger-desk-radio-horizontal, ranger-desk-logbook-horizontal, wood-chair, filing-cabinet-metal, gun-locker, wood-stove
- **bunks**: walls log 0.6, wood-panel 0.4; floor rustic-plank; objects bunk-bed-vertical, gun-locker, wood-cabinet
- **storage**: walls stud-plywood 0.6, log 0.4; floor rustic-plank 0.7, packed-dirt 0.3; objects shelving-rack-stocked-vertical, firewood-pile, filing-cabinet-metal, gas-can

#### shanty

v1 `shantyInteriors`; skins: abandoned 0.6, ransacked 0.4; north wall one row; levels: dirt-hole → survivor-cache (0.35)

- **room**: walls scrap-patchwork 0.7, corrugated 0.15, stud-plywood 0.15; floor packed-dirt; objects sleeping-bag-vertical, sleeping-bag-torn-vertical, burn-barrel-lit, duffel-bag, milk-crate-seat, cans-pile, trash-bag-pile-variation-1, trash-bag-pile-variation-2

#### diner

v1 `dinerInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **dining**: walls diner-panel 0.8, drywall-commercial 0.2; floor diner-checker 0.85, vinyl-checker 0.15; objects diner-counter-horizontal, diner-counter-ransacked-horizontal, pie-case, pie-case-smashed, booth-horizontal, booth-ransacked-horizontal, booth-vertical, booth-ransacked-vertical, jukebox, jukebox-smashed, table-chairs
- **kitchen**: walls cinderblock-painted 0.7, clinical 0.3; floor kitchen-tile-greasy 0.85, linoleum 0.15; objects flat-top-grill-horizontal, flat-top-grill-wrecked-horizontal, fryer, fryer-wrecked, prep-table-horizontal, prep-table-ransacked-horizontal, fridge, fridge-open-broken
- **freezer**: walls steel 0.75, clinical 0.25; floor freezer-floor 0.8, concrete-floor 0.2; objects freezer-shelf, freezer-shelf-looted, freezer-shelf-vertical, freezer-shelf-looted-vertical

#### greenhouse

v1 `greenhouseInteriors`; skins: abandoned 0.35, overgrown 0.35, shattered 0.3; north wall one row

- **beds**: walls glass-greenhouse; floor packed-dirt; objects planter-row-dead-vertical, planter-row-growing-vertical, planter-row-overgrown-vertical, watering-can, clay-pots
- **aisle**: walls glass-greenhouse; floor gravel-floor 0.8, concrete-floor 0.2; objects watering-can
- **benches**: walls glass-greenhouse; floor gravel-floor 0.5, packed-dirt 0.5; objects potting-bench-dead-vertical, potting-bench-vertical, seed-shelf-vertical, potting-bench-dead-horizontal, potting-bench-horizontal, watering-can, clay-pots, grain-sacks

#### boathouse

v1 `boathouseInteriors`; skins: abandoned 0.45, ransacked 0.3, rotted 0.25; north wall one row

- **dock**: walls weathered-plank; floor dock-plank 0.85, rustic-plank 0.15; objects fish-cleaning-table-horizontal, tackle-box, crab-traps-stacked, rope-coil, bait-bucket, crab-trap, gas-can, battery-lantern
- **slip**: walls weathered-plank; floor swamp-water; objects rowboat-moored-horizontal, rowboat-half-sunk-horizontal

#### stilt-shack

v1 `stiltShackInteriors`; skins: abandoned 0.5, ransacked 0.3, rotted 0.2; north wall one row

- **room**: walls weathered-plank; floor dock-plank 0.8, rustic-plank 0.2; objects cot-vertical, hermit-journal-crate, wood-stove, firewood-pile, bait-bucket, crab-traps-stacked, tackle-box, cans-pile, battery-lantern

#### church

v1 `churchInteriors`; skins: abandoned 0.45, ransacked 0.35, desecrated 0.2; north wall tall; levels: stairs-down → crypt (0.6), ladder-up → bell-platform (0.9)

- **nave**: walls stone; floor stone-flag; objects altar-horizontal, pulpit, candelabra-lit, candelabra-toppled-vertical, floor-candles, pew-long-horizontal, pew-long-broken-horizontal, pew-short-horizontal, pew-short-broken-horizontal
- **chapel**: walls stone; floor stone-flag; objects pipe-organ-horizontal, candelabra-lit, candelabra-toppled-vertical, floor-candles
- **vestry**: walls stone 0.6, wood-panel-dark 0.4; floor wood-plank 0.5, rustic-plank 0.3, stone-flag 0.2; objects vestry-wardrobe, wood-cabinet, bookshelf

#### haunted-gallery

v1 `hauntedRoomInteriors`; skins: haunted; north wall tall

- **gallery**: walls haunted-wallpaper; floor haunted-parquet; objects knight-armor-statue, knight-armor-mace, gargoyle-statue, weeping-angel-statue, portrait-easel, chandelier-lit, iron-candelabrum-tall, candle-cluster-floor

#### haunted-library

v1 `hauntedRoomInteriors`; skins: haunted; north wall tall

- **library**: walls haunted-wallpaper; floor haunted-parquet; objects gothic-bookcase, gothic-bookcase-toppled, gothic-armchair, gothic-armchair-torn, grandfather-clock, iron-candelabrum-tall, skull-candle

#### haunted-parlour

v1 `hauntedRoomInteriors`; skins: haunted; north wall tall

- **parlour**: walls haunted-wallpaper; floor haunted-parquet; objects harpsichord, harpsichord-smashed, grandfather-clock, gothic-armchair, gothic-armchair-torn, chandelier-lit, jack-o-lantern, jack-o-lantern-rotten, iron-candelabrum-tall

#### haunted-dining

v1 `hauntedRoomInteriors`; skins: haunted; north wall tall

- **dining**: walls haunted-wallpaper; floor haunted-parquet; objects banquet-table-horizontal, banquet-table-overturned, gothic-armchair, gothic-armchair-torn, chandelier-lit, chandelier-fallen, iron-candelabrum-tall, pumpkin-pile, jack-o-lantern, jack-o-lantern-rotten

#### haunted-vestry

v1 `hauntedVestryInteriors`; skins: haunted; north wall tall; levels: trapdoor → haunted-crypt (1)

- **vestry**: walls gothic-stone; floor haunted-parquet; objects vestry-wardrobe, vestry-wardrobe-ransacked, wick-shrine, hooded-saint-statue, wax-effigy, ritual-bowl, candle-cluster-floor

#### mausoleum

v1 `mausoleumInteriors`; skins: abandoned 0.45, robbed 0.35, desecrated 0.2; north wall one row; levels: stairs-down → catacomb (0.7)

- **crypt**: walls stone; floor stone-flag; objects sarcophagus-effigy-horizontal, sarcophagus-vertical, sarcophagus-horizontal, skeleton-sprawled-horizontal, candelabra-lit, candelabra-toppled-vertical, funerary-urn, floor-candles, skeleton-slumped

#### crypt

v1 `cryptInteriors`; skins: abandoned 0.45, robbed 0.35, desecrated 0.2; north wall one row

- **vault**: walls stone; floor stone-flag; objects sarcophagus-effigy-horizontal, sarcophagus-vertical, sarcophagus-horizontal, candelabra-lit, candelabra-toppled-vertical, funerary-urn, floor-candles, skeleton-sprawled-horizontal, skeleton-slumped
- **ossuary** (0.5 of floorplans): walls stone; floor stone-flag; objects loculi-shelf-horizontal, funerary-urn, floor-candles

#### catacomb

v1 `catacombInteriors`; skins: abandoned 0.45, robbed 0.35, desecrated 0.2; north wall one row

- **gallery**: walls stone; floor stone-flag 0.8, packed-dirt 0.2; objects loculi-shelf-horizontal, sarcophagus-horizontal, funerary-urn, floor-candles, skeleton-sprawled-horizontal, skeleton-slumped
- **chamber** (0.33 of floorplans): walls stone; floor stone-flag; objects ossuary-altar-horizontal, floor-candles, loculi-shelf-horizontal, funerary-urn, sarcophagus-vertical

#### barracks

v1 `barracksInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **bunks**: walls military-block; floor concrete-military 0.75, linoleum-olive 0.25; objects bunk-bed-vertical, footlocker, wall-locker, bunk-bed-head-south-vertical, wall-locker-bank, arms-rack, gun-locker, folding-chair-steel
- **office**: walls military-block 0.75, cinderblock-painted 0.25; floor linoleum-olive; objects co-desk-horizontal, folding-chair-steel, flag-stand, filing-cabinet-metal
- **supply** (0.5 of floorplans): walls concrete 0.6, military-block 0.4; floor concrete-military; objects arms-rack, gun-locker, shelving-rack-stocked-vertical

#### mess-hall

v1 `messHallInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **mess**: walls military-block; floor linoleum-olive 0.7, concrete-military 0.3; objects serving-line-vertical, serving-line-horizontal, tray-stack, coffee-urn, mess-table-horizontal, tray-stack-scattered, folding-chair-steel
- **kitchen**: walls cinderblock-painted 0.5, military-block 0.3, clinical 0.2; floor kitchen-tile-greasy 0.85, concrete-military 0.15; objects range-horizontal, steam-kettle, flat-top-grill-horizontal, flat-top-grill-wrecked-horizontal, prep-table-horizontal, prep-table-ransacked-horizontal, fridge, fridge-open-broken
- **pantry**: walls concrete 0.7, military-block 0.3; floor concrete-military; objects pantry-shelf, pantry-shelf-vertical

#### radio-shack

v1 `radioShackInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **comms**: walls military-block 0.8, concrete 0.2; floor linoleum-olive 0.7, concrete-military 0.3; objects comms-desk-horizontal, folding-chair-steel, bullpen-desk-terminal-horizontal, equipment-rack, crt-terminal-stand, filing-cabinet-metal

#### pump-house

v1 `pumpHouseInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **pump**: walls concrete 0.45, cinderblock 0.35, steel 0.2; floor concrete-floor 0.55, concrete-military 0.35, metal-grate 0.1; objects pump-machinery, generator-broken, gauge-panel, valve-station, spare-parts-crate, tool-chest-rolling, parts-shelving-vertical, jerry-cans-olive, gas-can
- **transformer** (0.33 of floorplans): walls concrete 0.6, cinderblock 0.4; floor metal-grate 0.5, concrete-floor 0.35, concrete-military 0.15; objects transformer-box-olive, switchgear-cabinet, valve-station, spare-parts-crate

#### quonset

v1 `quonsetInteriors`; skins: supply 0.45, triage 0.35, ransacked 0.2; north wall tall

- **hut**: walls quonset 0.6, quonset-olive 0.4; floor concrete-military 0.8, packed-dirt 0.2; objects field-table-maps-horizontal, folding-chair-steel, army-tent-horizontal, triage-cot-vertical, iv-stand, supply-crate-stack-large, supply-crate-stack-wide, medical-crate, supply-crate-stack-small, ammo-crate-single, pallet-stack-variation-1, jerry-cans, oil-heater

#### gun-shop

v1 `gunShopInteriors`; skins: abandoned 0.4, looted 0.6; north wall one row

- **showroom**: walls drywall-commercial 0.6, wood-panel 0.25, drywall-painted 0.15; floor vinyl-checker 0.4, vinyl-plain 0.6; objects gun-counter-horizontal, gun-counter-smashed-horizontal, checkout-counter-horizontal, checkout-counter-looted-horizontal, ammo-shelf, ammo-shelf-looted, camping-shelf, camping-shelf-looted, ammo-rack, ammo-rack-looted, rifle-rack, mannequin-hunting-vest, shelf-run-sparse-horizontal, shelf-run-empty-horizontal
- **cage**: walls cinderblock 0.6, concrete 0.4; floor concrete-floor; objects gun-safe, gun-safe-open, gun-locker, gun-locker-open, ammo-shelf, ammo-shelf-looted, ammo-rack, ammo-rack-looted, stock-rack-sparse, stock-rack-empty, box-stack

#### auto-shop

v1 `autoShopInteriors`; skins: abandoned 0.6, ransacked 0.4; north wall one row; levels: grate-hole → service-pit (1)

- **bay**: walls cinderblock 0.45, corrugated 0.35, cinderblock-painted 0.2; floor concrete-floor; objects car-on-lift-vertical, car-on-blocks-horizontal, workbench-horizontal, tool-chest-rolling, air-compressor, engine-hoist, engine-block, workbench-vertical, tire-pile-2-variation-1, tire-pile-3-variation-1, tire-pile-3-variation-2, gas-can, oil-drum-rusty, shelving-rack-toppled-horizontal
- **parts**: walls stud-plywood 0.5, cinderblock 0.3, corrugated 0.2; floor concrete-floor; objects parts-shelving, shelving-rack-stocked, parts-shelving-vertical, shelving-rack-stocked-vertical, tire-single-variation-1, tire-pile-2-variation-2, paint-cans

#### motor-pool

v1 `motorPoolInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall

- **bays**: walls corrugated 0.6, military-block 0.4; floor concrete-military 0.6, concrete-floor 0.4; objects humvee-olive-static-vertical, humvee-tan-static-vertical, engine-hoist, engine-block, tool-chest-rolling, tire-pile-2-variation-1, tire-pile-3-variation-1, tire-pile-3-variation-2, gas-can, jerry-cans-olive, jerry-can-rack-horizontal, oil-drum-rusty, shelving-rack-toppled-horizontal
- **tools**: walls military-block 0.6, corrugated 0.4; floor concrete-military 0.7, concrete-floor 0.3; objects workbench-vertical, parts-shelving-vertical, tool-chest-rolling, air-compressor, wall-locker, shelving-rack-stocked-vertical

#### police

v1 `policeInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall tall; levels: stairs-down → evidence-room (0.7)

- **lobby**: walls cinderblock-painted 0.7, drywall-commercial 0.3; floor linoleum-green 0.85, vinyl-plain 0.15; objects front-desk-horizontal, office-chair, filing-cabinet-metal
- **bullpen**: walls cinderblock-painted 0.65, drywall-painted 0.35; floor linoleum-green; objects bullpen-desk-terminal-horizontal, office-chair-facing-north, office-chair, filing-cabinet-metal, bookshelf
- **armory**: walls cinderblock 0.6, concrete 0.4; floor concrete-floor; objects weapon-rack-horizontal, gun-locker, ammo-rack
- **cells**: walls cinderblock 0.7, concrete 0.3; floor concrete-floor; objects cell-bunk-vertical, cell-toilet

#### evidence-room

v1 `evidenceRoomInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall one row

- **intake**: walls cinderblock-painted 0.5, cinderblock 0.3, concrete 0.2; floor linoleum-green 0.6, concrete-floor 0.4; objects property-counter-horizontal, office-chair-facing-north, filing-cabinet-metal, evidence-locker, evidence-shelf-vertical, evidence-shelf-horizontal
- **lockup**: walls concrete 0.6, cinderblock 0.4; floor concrete-floor; objects evidence-shelf-horizontal, evidence-shelf-vertical, evidence-locker

#### command

v1 `commandInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall

- **briefing**: walls military-block; floor linoleum-olive 0.8, concrete-military 0.2; objects projection-screen, briefing-table-horizontal, projector-cart, chair-row-north-horizontal, chair-pair-north-horizontal
- **office**: walls military-block 0.7, cinderblock-painted 0.3; floor linoleum-olive 0.85, linoleum-green 0.15; objects bullpen-desk-terminal-horizontal, office-chair-facing-north, typewriter-desk-horizontal, folding-chair-steel, filing-cabinet-metal, crt-terminal-stand, bookshelf
- **records**: walls military-block 0.5, concrete 0.5; floor concrete-military 0.6, linoleum-olive 0.4; objects filing-cabinet-bank-horizontal, office-safe, filing-cabinet-metal
- **co**: walls military-block 0.6, cinderblock-painted 0.4; floor carpet-thin 0.85, linoleum-olive 0.15; objects co-desk-horizontal, office-chair-facing-north, flag-stand, office-safe, filing-cabinet-metal

#### barn

v1 `barnInteriors`; skins: abandoned 0.45, ransacked 0.35, rotted 0.2; north wall tall; levels: ladder-up → barn-loft (0.75)

- **stalls**: walls barn-board; floor packed-dirt; objects feed-trough-vertical, water-trough-vertical, stall-divider-horizontal, stall-divider-rotted-horizontal, hay-bale
- **aisle**: walls barn-board; floor packed-dirt 0.55, gravel-floor 0.3, concrete-floor 0.15; objects none
- **storage**: walls barn-board; floor packed-dirt 0.6, rustic-plank 0.4; objects hay-bale-round, hay-bale-stack-horizontal, hay-bale, workbench-horizontal, saddle-stand, tack-trunk, tractor-tire, disc-harrow-horizontal, grain-sacks, engine-block, gas-can

#### fire-station

v1 `fireStationInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall; levels: stairs-up → fire-dorm (0.6)

- **bay**: walls cinderblock-painted 0.6, cinderblock 0.4; floor concrete-military 0.65, concrete-floor 0.35; objects fire-truck-vertical, turnout-locker-bank, turnout-locker, hose-rack, fireman-pole, shelving-rack-stocked-vertical, tool-chest-rolling, gas-can
- **bunks**: walls cinderblock-painted 0.6, drywall-painted 0.4; floor linoleum-green 0.75, vinyl-plain 0.25; objects bunk-bed-vertical, footlocker, wall-locker
- **kitchen**: walls cinderblock-painted 0.55, drywall 0.45; floor kitchen-tile-greasy 0.55, linoleum 0.25, linoleum-green 0.2; objects fridge, fridge-open-broken, kitchen-counter-sink-horizontal, stove, kitchen-counter-horizontal, wood-table-horizontal, folding-chair-steel

#### warehouse

v1 `warehouseInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall

- **floor**: walls corrugated 0.7, cinderblock 0.3; floor concrete-floor 0.7, concrete-military 0.3; objects forklift-husk-vertical, warehouse-rack-stocked-horizontal, warehouse-rack-sparse-horizontal, warehouse-rack-empty-horizontal, warehouse-rack-stocked-short-horizontal, warehouse-rack-sparse-short-horizontal
- **dock**: walls corrugated 0.6, cinderblock 0.4; floor concrete-floor 0.7, concrete-military 0.3; objects pallet-wrapped-tower, crate-stack-wooden, pallet-stack-variation-1, pallet-stack-variation-2, pallet-flat-variation-1, pallet-flat-variation-2, box-pallet-horizontal, pallet-jack, oil-drum-rusty, forklift-husk-vertical
- **office**: walls cinderblock-painted 0.5, stud-plywood 0.3, drywall-commercial 0.2; floor vinyl-plain 0.6, linoleum 0.4; objects bullpen-desk-terminal-horizontal, office-chair-facing-north, filing-cabinet-metal

#### factory

v1 `factoryInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall; levels: stairs-up → control-room (0.8)

- **floor**: walls corrugated 0.6, concrete 0.2, cinderblock 0.2; floor concrete-floor 0.6, concrete-military 0.3, metal-grate 0.1; objects stamping-press, lathe-horizontal, injection-molder, conveyor-horizontal, conveyor-crates-horizontal, drill-press, parts-bin, tool-chest-rolling, workbench-horizontal, switchgear-cabinet, generator-broken, pallet-jack, crate-stack-wooden, oil-drum-rusty, oil-drum-rusty-cluster-3-variation-1
- **control**: walls cinderblock-painted 0.5, drywall-commercial 0.3, steel 0.2; floor vinyl-plain 0.6, linoleum 0.4; objects control-console-horizontal, office-chair-facing-north, bullpen-desk-terminal-horizontal, filing-cabinet-metal
- **lockers**: walls cinderblock-painted 0.5, cinderblock 0.3, clinical 0.2; floor medical-tile 0.4, linoleum-green 0.35, vinyl-checker 0.25; objects wall-locker-bank, bench-vertical, bench-horizontal, wall-locker

#### infirmary

v1 `infirmaryInteriors`; skins: abandoned 0.45, ransacked 0.35, quarantine 0.2; north wall one row

- **ward**: walls clinical 0.7, military-block 0.3; floor medical-tile-olive 0.7, medical-tile 0.3; objects hospital-bed-vertical, iv-stand, privacy-screen-vertical, triage-cot-vertical, hospital-bed-head-south-vertical, med-cabinet, gurney-vertical, biohazard-bin
- **exam**: walls clinical; floor medical-tile; objects exam-table-vertical, instrument-trolley, med-cabinet, balance-scale, biohazard-bin, filing-cabinet-metal, co-desk-horizontal, folding-chair-steel
- **isolation** (0.5 of floorplans): walls clinical 0.7, concrete 0.3; floor medical-tile 0.7, concrete-military 0.3; objects hospital-bed-vertical, gurney-vertical, iv-stand, biohazard-bin, medical-crate, lab-bench-horizontal

#### clinic

v1 `clinicInteriors`; skins: abandoned 0.45, ransacked 0.4, quarantine 0.15; north wall one row; levels: stairs-down → morgue (0.75)

- **waiting**: walls clinical 0.5, drywall-commercial 0.3, cinderblock-painted 0.2; floor vinyl-plain 0.45, medical-tile 0.35, linoleum 0.2; objects reception-desk-horizontal, filing-cabinet-metal, waiting-chairs-horizontal, waiting-chairs-north-horizontal, waiting-chairs-double-horizontal, vending-machine, wheelchair, gurney-vertical, biohazard-bin
- **corridor**: walls clinical; floor medical-tile; objects gurney-vertical, wheelchair
- **exam**: walls clinical; floor medical-tile 0.8, vinyl-plain 0.2; objects exam-table-vertical, instrument-trolley, med-cabinet, xray-viewer, balance-scale, biohazard-bin, office-chair, privacy-screen-vertical, lab-bench-horizontal
- **exam2**: walls clinical; floor medical-tile 0.8, vinyl-plain 0.2; objects exam-table-vertical, instrument-trolley, med-cabinet, xray-viewer, balance-scale, biohazard-bin, office-chair, privacy-screen-vertical, lab-bench-horizontal
- **surgery**: walls clinical; floor medical-tile; objects operating-table-vertical, surgical-lamp, anesthesia-machine, instrument-trolley, iv-stand, med-cabinet, biohazard-bin
- **pharmacy**: walls clinical 0.6, cinderblock 0.4; floor vinyl-plain 0.5, medical-tile 0.25, concrete-floor 0.25; objects pill-shelf, narcotics-cabinet

#### morgue

v1 `morgueInteriors`; skins: abandoned 0.45, ransacked 0.4, quarantine 0.15; north wall one row

- **morgue**: walls clinical; floor medical-tile; objects morgue-slab, morgue-slab-occupied, morgue-slab-bloodied, organ-scale, instrument-trolley, med-cabinet, gurney-vertical, biohazard-bin, body-bag-horizontal, filing-cabinet-metal
- **cooler** (0.5 of floorplans): walls clinical 0.6, steel 0.4; floor freezer-floor; objects body-bag-horizontal, gurney-vertical

#### armory

v1 `armoryInteriors`; skins: sealed 0.3, abandoned 0.4, ransacked 0.3; north wall one row

- **issue** (0.67 of floorplans): walls military-block 0.7, concrete 0.3; floor concrete-military; objects armorer-bench-horizontal, ranger-desk-logbook-horizontal, gun-locker
- **cage**: walls concrete 0.6, military-block 0.4; floor concrete-military 0.6, concrete-floor 0.4; objects rifle-rack-full-horizontal, launcher-rack-horizontal, grenade-locker, gun-safe, ammo-can-pallet-horizontal, supply-crate-stack-small

#### lab-entrance

v1 `labEntranceInteriors`; skins: abandoned 0.5, ransacked 0.35, lockdown 0.15; north wall tall; levels: bunker-stairs-down → blast-vestibule (1)

- **lobby**: walls bunker-concrete 0.55, military-block 0.45; floor concrete-military 0.85, bunker-plate 0.15; objects luggage-pile-horizontal, evac-crates-horizontal, stanchions-horizontal, suitcase-stack, duffel-bags, steamer-trunk, evac-crate, suitcase
- **checkpoint**: walls bunker-concrete 0.65, military-block 0.35; floor linoleum-olive 0.55, concrete-military 0.25, bunker-plate 0.2; objects security-desk-horizontal, office-chair-facing-north, monitor-bank-horizontal, crt-terminal-stand, turnstile, keycard-reader-post, equipment-rack, filing-cabinet-metal
- **vault**: walls bunker-steel 0.85, bunker-concrete 0.15; floor bunker-plate; objects keycard-reader-post, evac-crate, suitcase-stack

#### house-2story

v1 `house2StoryInteriors`; skins: abandoned 0.45, ransacked 0.35, boarded 0.2; north wall tall; levels: stairs-up → house-upstairs (1)

- **living**: walls wallpaper 0.3, wallpaper-floral 0.3, wallpaper-trellis 0.15, drywall-painted 0.15, wood-panel 0.1; floor wood-plank 0.55, carpet-beige 0.45; objects couch-horizontal, coffee-table-horizontal, crt-tv-stand-horizontal, crt-tv-smashed, bookshelf
- **kitchen**: walls drywall 0.4, drywall-painted 0.35, wallpaper-trellis 0.25; floor linoleum; objects fridge, fridge-open-broken, kitchen-counter-sink-horizontal, stove, kitchen-counter-horizontal
- **bathroom**: walls clinical 0.6, drywall-painted 0.4; floor bath-tile; objects bathtub-horizontal, toilet, bathroom-sink
- **hall**: walls drywall 0.5, drywall-painted 0.3, wallpaper 0.2; floor wood-plank 0.8, carpet-beige 0.2; objects none

#### house-upstairs

v1 `houseUpstairsInteriors`; skins: abandoned 0.45, ransacked 0.35, boarded 0.2; north wall one row

- **landing**: walls drywall 0.5, drywall-painted 0.3, wallpaper 0.2; floor carpet-beige 0.6, wood-plank 0.4; objects attic-ladder, linen-cabinet, hall-table, laundry-hamper
- **bedroom**: walls wallpaper-floral 0.35, wallpaper 0.25, wallpaper-trellis 0.2, drywall-painted 0.2; floor carpet-beige 0.65, wood-plank 0.35; objects double-bed-vertical, nightstand, dresser-horizontal, bookshelf, laundry-hamper
- **kids**: walls wallpaper-floral 0.35, wallpaper 0.25, wallpaper-trellis 0.2, drywall-painted 0.2; floor carpet-beige 0.5, wood-plank 0.5; objects kid-bed-vertical, toy-chest, toy-chest-open, kid-desk-horizontal, rocking-horse, toy-pile, bookshelf
- **bathroom**: walls clinical 0.6, drywall-painted 0.4; floor bath-tile; objects bathtub-horizontal, toilet, bathroom-sink, laundry-hamper

#### blast-vestibule

v1 `vestibuleInteriors`; skins: abandoned 0.5, ransacked 0.3, lockdown 0.2; north wall tall; levels: bunker-bulkhead → bunker-l1 (1)

- **airlock**: walls bunker-steel 0.75, bunker-concrete 0.25; floor bunker-plate; objects hazmat-rack-horizontal, decon-gantry-horizontal, decon-shower, suit-locker, door-console, decon-bench-horizontal, chem-drums, evac-crate

#### power-plant

v1 `powerPlantInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall; levels: stairs-down → power-plant-galleries (1)

- **hall**: walls bunker-steel 0.55, bunker-concrete 0.3, concrete 0.15; floor concrete-floor 0.4, bunker-plate 0.3, concrete-military 0.2, metal-grate 0.1; objects turbine-horizontal, sludge-vat, pump-machinery, generator-broken, switchgear-cabinet, sludge-manifold-horizontal, valve-station, gauge-panel, pipe-run-sludge-vertical, sludge-feeder, radioactive-barrels-horizontal, radioactive-barrel, radioactive-barrel-leaking, oil-drum-rusty, oil-drum-rusty-cluster-3-variation-1, crate-stack-wooden
- **control**: walls steel 0.4, cinderblock-painted 0.4, bunker-concrete 0.2; floor vinyl-plain 0.55, linoleum 0.45; objects reactor-console-horizontal, office-chair-facing-north, control-console-horizontal, bullpen-desk-terminal-horizontal, filing-cabinet-metal, chem-suit-stand
- **workshop**: walls cinderblock 0.4, concrete 0.3, bunker-steel 0.3; floor concrete-floor 0.6, concrete-military 0.4; objects sludge-workstation-horizontal, wall-locker-bank, wall-locker, chem-suit-stand, parts-bin, sludge-feeder, radioactive-barrel
- **trough**: walls bunker-steel; floor radioactive-sludge; objects none
- **catwalk**: walls bunker-steel; floor metal-grate; objects none

#### lab-records

v1 `labRecordsInteriors`; skins: abandoned 0.5, ransacked 0.35, lockdown 0.15; north wall tall

- **records**: walls bunker-concrete 0.7, military-block 0.3; floor concrete-military 0.55, linoleum-olive 0.45; objects filing-cabinet-bank-horizontal, archive-shelf-horizontal, archive-shelf-vertical, research-desk-horizontal, office-chair, printer-stand
- **vault** (0.5 of floorplans): walls bunker-steel; floor bunker-plate; objects office-safe, archive-shelf-vertical

#### lab-servers

v1 `labServersInteriors`; skins: abandoned 0.5, ransacked 0.35, lockdown 0.15; north wall tall

- **servers**: walls bunker-concrete 0.6, bunker-steel 0.4; floor raised-floor; objects server-rack-row-horizontal, server-rack, tape-drive, printer-stand, crt-terminal-stand
- **control** (0.5 of floorplans): walls bunker-concrete 0.6, drywall-commercial 0.4; floor raised-floor 0.5, linoleum-olive 0.3, carpet-thin 0.2; objects control-console-horizontal, office-chair-facing-north, tape-drive, filing-cabinet-metal

#### lab-meeting

v1 `labMeetingInteriors`; skins: abandoned 0.5, ransacked 0.35, lockdown 0.15; north wall tall

- **meeting**: walls drywall-commercial 0.6, bunker-concrete 0.4; floor carpet-thin 0.65, carpet-beige 0.15, linoleum-green 0.2; objects conference-table-horizontal, whiteboard-stand, projector-cart, coffee-cart, water-cooler, office-plant-dead

#### lab-office

v1 `labOfficeInteriors`; skins: abandoned 0.5, ransacked 0.35, lockdown 0.15; north wall one row

- **pool**: walls drywall-commercial 0.7, bunker-concrete 0.3; floor carpet-thin 0.75, linoleum-green 0.25; objects research-desk-horizontal, office-chair-facing-north, desk-pod-horizontal, cubicle, copier, printer-stand, filing-cabinet-metal, whiteboard-stand, office-plant-dead
- **office**: walls drywall-commercial 0.8, wood-panel 0.2; floor carpet-thin 0.6, carpet-beige 0.25, linoleum-green 0.15; objects research-desk-horizontal, office-chair-facing-north, archive-shelf-vertical, bookshelf, filing-cabinet-metal, office-safe, office-plant-dead
- **break** (0.5 of floorplans): walls drywall-commercial 0.7, cinderblock-painted 0.3; floor linoleum-olive 0.5, linoleum 0.3, linoleum-green 0.2; objects coffee-cart, water-cooler, fridge, vending-machine, office-plant-dead

#### specimen-hall

v1 `labL3Interiors`; skins: abandoned 0.45, ransacked 0.3, breached 0.25; north wall tall

- **decon**: walls bunker-steel 0.6, clinical 0.4; floor bunker-plate; objects decon-shower, suit-locker, chem-drums
- **tanks**: walls clinical 0.65, bunker-concrete 0.35; floor medical-tile; objects specimen-tank, tank-console, specimen-tank-large, gurney-vertical, body-bag-torn-horizontal

#### vivisection

v1 `labL3Interiors`; skins: abandoned 0.45, ransacked 0.3, breached 0.25; north wall tall

- **theater**: walls clinical; floor medical-tile; objects operating-table-vertical, surgical-lamp, anesthesia-machine, instrument-trolley, iv-stand, specimen-jar-shelf-horizontal, med-cabinet, lab-table-horizontal, gurney-vertical, biohazard-bin
- **prep**: walls clinical 0.7, bunker-concrete 0.3; floor medical-tile 0.8, vinyl-plain 0.2; objects med-cabinet, chemical-shelf-vertical, instrument-trolley, biohazard-bin

#### lab-cold-storage

v1 `labL3Interiors`; skins: abandoned 0.45, ransacked 0.3, breached 0.25; north wall tall

- **cold**: walls clinical 0.6, steel 0.4; floor medical-tile 0.7, concrete-military 0.3; objects freezer-shelf, freezer-shelf-vertical, specimen-jar-shelf-horizontal, morgue-slab-occupied, body-bag-horizontal, chemical-shelf-horizontal, gurney-vertical
- **freezer**: walls steel; floor freezer-floor; objects freezer-shelf-vertical, body-bag-horizontal

#### animal-pens

v1 `labL3Interiors`; skins: abandoned 0.45, ransacked 0.3, breached 0.25; north wall tall

- **kennel**: walls clinical 0.6, bunker-concrete 0.4; floor medical-tile 0.6, concrete-military 0.4; objects cage-bank-horizontal, rat-cage, lab-table-horizontal, exam-table-vertical, chemical-shelf-vertical, biohazard-bin
- **pen**: walls bunker-concrete 0.6, clinical 0.4; floor concrete-military 0.7, medical-tile 0.3; objects feed-trough-vertical, water-trough-vertical, hay-bale-burst, cage-bank-open-horizontal, skeleton-slumped

#### growing-nursery

v1 `labL3Interiors`; skins: abandoned 0.45, ransacked 0.3, breached 0.25; north wall tall

- **decon**: walls bunker-steel 0.6, clinical 0.4; floor bunker-plate; objects decon-shower, suit-locker, chem-drums
- **nursery**: walls clinical 0.75, bunker-concrete 0.25; floor medical-tile; objects growing-tube-row-horizontal, tank-console, growing-tube, specimen-tank, lab-table-horizontal, chemical-shelf-vertical

#### barn-loft

v1 `barnLoftInteriors`; skins: abandoned 0.45, ransacked 0.35, rotted 0.2; north wall tall

- **loft**: walls barn-board; floor rustic-plank; objects loft-railing-horizontal, loft-railing-short-horizontal, hay-bale-stack-horizontal, hay-bale-round, tack-trunk, hay-bale, grain-sacks

#### control-room

v1 `controlRoomInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall

- **overlook**: walls cinderblock-painted 0.5, drywall-commercial 0.3, steel 0.2; floor vinyl-plain 0.6, linoleum 0.4; objects control-console-horizontal, office-chair-facing-north, bullpen-desk-terminal-horizontal, filing-cabinet-metal, parts-bin

#### fire-dorm

v1 `fireDormInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall tall

- **dorm**: walls cinderblock-painted 0.6, drywall-painted 0.4; floor linoleum-green 0.75, vinyl-plain 0.25; objects fireman-pole-hole, bunk-bed-vertical, footlocker, wall-locker, turnout-locker, co-desk-horizontal

#### ruin

v1 `ruinInteriors`; skins: shelled 0.45, burnt 0.3, collapsed 0.25; north wall one row; levels: hole → rubble-basement (1)

- **hall**: walls concrete-shelled 0.75, concrete 0.15, cinderblock 0.1; floor concrete-shelled 0.8, concrete-floor 0.2; objects ceiling-beam-collapsed-horizontal, ceiling-beam-collapsed-vertical, concrete-slab-fallen-horizontal, sandbag-nest-horizontal, sandbag-nest-short-horizontal, ammo-crate-empty, rubble-pile-large, rubble-pile-brick-large, stair-stub-collapsed, couch-dusty-horizontal, table-dusty-horizontal, chair-dusty, wardrobe-dusty, bed-frame-dusty-vertical, filing-cabinet-toppled-horizontal, office-chair-toppled, rubble-pile-horizontal, rubble-pile-small, rubble-bricks
- **back** (0.33 of floorplans): walls concrete-shelled 0.7, cinderblock 0.3; floor concrete-shelled 0.7, concrete-floor 0.3; objects ceiling-beam-collapsed-vertical, sandbag-nest-short-horizontal, wardrobe-dusty, bed-frame-dusty-vertical, ammo-crate-empty, rubble-pile-horizontal, rubble-pile-small, rubble-bricks

#### basement

v1 `basementInteriors`; skins: storage 0.5, flooded 0.3, creepy 0.2; north wall one row

- **utility**: walls cinderblock 0.75, concrete 0.25; floor concrete-floor; objects water-heater, washer-dryer-horizontal, oil-furnace, holiday-totes
- **storage**: walls cinderblock 0.75, concrete 0.25; floor concrete-floor; objects workbench-horizontal, storage-shelf-stocked, storage-shelf-vertical, storage-shelf-toppled-horizontal, holiday-totes, stash-chest, bound-chair, floor-candles
- **stash** (0.33 of floorplans): walls cinderblock 0.6, concrete 0.4; floor concrete-floor 0.6, packed-dirt 0.4; objects stash-chest, holiday-totes

#### mine-office

v1 `mineSurfaceInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **office**: walls weathered-plank 0.6, stud-plywood 0.4; floor rustic-plank 0.7, wood-plank 0.3; objects mine-foreman-desk-horizontal, mine-payroll-safe, mine-payroll-safe-blown, mine-plan-table, mine-plan-table-askew, mine-shift-board, mine-shift-board-toppled-horizontal, mine-potbelly-stove, mine-potbelly-stove-cold, mine-coffee-crate

#### mine-assay

v1 `mineSurfaceInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **assay**: walls stone; floor stone-flag 0.7, packed-dirt 0.3; objects mine-assay-bench-horizontal, mine-assay-bench-smashed-horizontal, mine-ore-sample-shelf-horizontal, mine-silver-vein-rock, mine-quartz-vein-rock, ore-sacks

#### mine-hoist

v1 `mineSurfaceInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **hoist**: walls corrugated; floor gravel-floor 0.5, concrete-floor 0.5; objects mine-hoist-drum, mine-cable-reel, mine-wire-rope-coil, mine-chain-hoist-tripod, mine-wheel-sets, mine-pipe-valve-horizontal

#### mine-change

v1 `mineSurfaceInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **change**: walls weathered-plank 0.5, barn-board 0.5; floor rustic-plank; objects mine-bunk-pine-vertical, mine-bunk-triple-vertical, mine-bunk-pine-stripped-vertical, mine-lockers-pine, mine-lockers-pine-looted, mine-footlocker-pine, mine-footlocker-pine-rifled, mine-card-table-horizontal, mine-card-table-overturned-horizontal, mine-potbelly-stove, mine-potbelly-stove-cold, mine-lunch-pails

#### airport-terminal

v1 `airportTerminalInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall tall

- **checkin**: walls drywall-commercial; floor vinyl-plain 0.5, medical-tile 0.3, linoleum 0.2; objects checkin-counter-horizontal, ticket-kiosk, flight-info-monitor, stanchions-horizontal, waiting-chairs-north-horizontal, luggage-trolley, luggage-pile-horizontal, suitcase-stack, duffel-bags, vending-machine
- **baggage**: walls drywall-commercial 0.6, cinderblock-painted 0.4; floor vinyl-plain 0.5, concrete-floor 0.5; objects baggage-carousel, luggage-trolley, luggage-pile-horizontal, suitcase-stack, duffel-bags, flight-info-monitor
- **security**: walls drywall-commercial 0.6, clinical 0.4; floor medical-tile 0.6, vinyl-plain 0.4; objects xray-scanner-horizontal, metal-detector, security-desk-horizontal, stanchions-horizontal, luggage-pile-rifled-horizontal, suitcase-stack-rifled, duffel-bags-rifled
- **lounge**: walls drywall-commercial 0.5, glass 0.5; floor carpet-thin 0.7, vinyl-plain 0.3; objects gate-podium, flight-info-monitor, waiting-chairs-horizontal, waiting-chairs-double-horizontal, waiting-chairs-north-horizontal, luggage-pile-horizontal, suitcase-stack, duffel-bags

#### airport-tower

v1 `airportTowerInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall one row; levels: stairs-up → airport-tower-cab (1)

- **ops**: walls military-block 0.6, drywall-commercial 0.4; floor linoleum-olive 0.6, carpet-thin 0.4; objects comms-desk-horizontal, office-chair, equipment-rack, equipment-rack-lit, crt-terminal-stand, filing-cabinet-metal

#### airport-tower-cab

v1 `airportTowerCabInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall one row

- **cab**: walls glass; floor carpet-thin 0.6, linoleum-olive 0.4; objects atc-console-horizontal, atc-console-corner, radar-scope-console-horizontal, flight-strip-board-horizontal, signal-light-gun, binoculars-tripod, office-chair, equipment-rack

#### airport-hangar

v1 `airportHangarInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall tall

- **bay**: walls corrugated 0.55, quonset-olive 0.45; floor concrete-floor 0.7, concrete-military 0.3; objects utility-helicopter-horizontal, attack-helicopter-horizontal, light-plane-horizontal, fighter-jet-horizontal, jet-engine-stand, aircraft-jack, aircraft-wheel-dolly, drop-tank-cart-horizontal, parachute-table-horizontal, flight-gear-rack, tool-chest-rolling, engine-hoist, workbench-horizontal, parts-shelving
- **stores**: walls cinderblock 0.6, corrugated 0.4; floor concrete-military; objects parts-shelving-vertical, jerry-cans-olive

#### airport-shelter

v1 `airportHangarInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall tall

- **shelter**: walls bunker-concrete; floor concrete-military 0.6, concrete-shelled 0.4; objects fighter-jet-burnt-horizontal, bomb-cart-horizontal, drop-tank-cart-horizontal, bomb-trailer-horizontal, bomb-trailer-empty-horizontal, ammo-can-pallet-horizontal, launcher-rack-horizontal, work-light-tripod, work-light-tripod-red, work-light-tripod-dead, aircraft-jack

#### airport-gatehouse

v1 `airportGatehouseInteriors`; skins: abandoned 0.5, ransacked 0.5; north wall one row

- **post**: walls military-block; floor linoleum-olive 0.7, concrete-military 0.3; objects guard-desk-horizontal, office-chair, comms-desk-horizontal, weapon-rack-horizontal, gun-locker, filing-cabinet-metal
- **cell**: walls military-block; floor concrete-military; objects cell-bunk-vertical, cell-toilet

#### botanical-palm-house

v1 `botanicalPalmHouseInteriors`; skins: abandoned 0.35, overgrown 0.4, shattered 0.25; north wall tall

- **westWing**: walls glass-greenhouse; floor gravel-floor 0.7, packed-dirt 0.3; objects staging-bench-horizontal, staging-bench-vertical, heating-pipes-horizontal, seed-tray-rack-horizontal, seed-tray-stack, soil-sacks, mister-pump-drum
- **rotunda**: walls glass-greenhouse; floor stone-flag 0.75, gravel-floor 0.25; objects tropical-bed, lily-pond, palm-tub, urn-planter, hanging-basket-stand-horizontal, shepherds-hook-basket, mister-standpipe
- **eastWing**: walls glass-greenhouse; floor gravel-floor 0.7, packed-dirt 0.3; objects coal-boiler-cold, coal-boiler, staging-bench-horizontal, staging-bench-vertical, heating-pipes-horizontal, seed-tray-rack-horizontal, seed-tray-stack, soil-sacks, mister-pump-drum

#### botanical-glasshouse

v1 `botanicalGlasshouseInteriors`; skins: abandoned 0.35, overgrown 0.4, shattered 0.25; north wall one row

- **beds**: walls glass-greenhouse; floor packed-dirt; objects planter-row-dead-vertical, planter-row-growing-vertical, planter-row-overgrown-vertical, watering-can, clay-pots
- **staging**: walls glass-greenhouse; floor gravel-floor 0.8, concrete-floor 0.2; objects staging-bench-horizontal, hanging-basket-stand-horizontal, mister-standpipe, heating-pipes-horizontal
- **potting**: walls glass-greenhouse; floor gravel-floor 0.5, packed-dirt 0.5; objects potting-bench-dead-vertical, potting-bench-vertical, seed-shelf-vertical, compost-bin-horizontal, terracotta-pots-horizontal, soil-sacks, seed-tray-stack, hose-reel, compost-tumbler

#### botanical-potting-shed

v1 `botanicalPottingShedInteriors`; skins: abandoned 0.6, ransacked 0.4; north wall one row

- **shed**: walls stud-plywood 0.7, weathered-plank 0.3; floor packed-dirt 0.6, rustic-plank 0.4; objects potting-bench-horizontal, tool-rack-saws-horizontal, soil-sacks, compost-bin-horizontal, seed-tray-rack-horizontal, wheelbarrow, watering-can, clay-pots, seed-shelf-vertical

#### city-supermarket

v1 `citySupermarketInteriors`; skins: abandoned 0.35, looted 0.65; north wall one row

- **front**: walls drywall-commercial; floor vinyl-checker 0.6, vinyl-plain 0.4; objects checkout-lane-vertical, wall-freezer-row, wall-freezer-row-broken, bread-rack, bread-rack-empty, shopping-cart-upright, shopping-cart-tipped
- **produce**: walls drywall-commercial; floor vinyl-checker 0.6, vinyl-plain 0.4; objects produce-bin, produce-crate-stack-horizontal, milk-crate-stack, spilled-cans, broken-jar-spill
- **aisles**: walls drywall-commercial; floor vinyl-checker 0.6, vinyl-plain 0.4; objects aisle-gondola-stocked-horizontal, aisle-gondola-sparse-horizontal, aisle-gondola-looted-horizontal, gondola-endcap, spilled-cans, broken-jar-spill
- **deli**: walls drywall-commercial 0.6, clinical 0.4; floor vinyl-plain 0.7, kitchen-tile-greasy 0.3; objects deli-counter-horizontal, bread-rack, bread-rack-empty, stock-cart-vertical
- **freezer**: walls drywall-commercial 0.5, clinical 0.5; floor freezer-floor 0.85, vinyl-plain 0.15; objects freezer-island-horizontal, freezer-shelf-vertical, freezer-shelf-looted-vertical, milk-crate-stack
- **storeroom**: walls corrugated 0.7, cinderblock 0.3; floor concrete-floor; objects warehouse-rack-stocked-horizontal, warehouse-rack-sparse-horizontal, warehouse-rack-stocked-short-horizontal, warehouse-rack-sparse-short-horizontal, cardboard-baler, pallet-wrapped-tower, pallet-wrapped-tower-torn, stock-cart-vertical, pallet-jack, box-pallet-horizontal, box-stack, produce-crate-stack-horizontal, milk-crate-stack

#### city-office

v1 `cityOfficeInteriors`; skins: office; north wall one row

- **retail**: walls drywall-commercial 0.5, drywall-painted 0.3, drywall 0.2; floor vinyl-checker 0.5, vinyl-plain 0.5; objects vhs-wall-rack, pharmacy-counter-horizontal, checkout-counter-horizontal, checkout-counter-looted-horizontal, reception-desk-horizontal, reception-desk-ransacked-horizontal, bullpen-desk-terminal-horizontal, bullpen-desk-terminal-ransacked-horizontal, office-chair-facing-north, office-chair-toppled, filing-cabinet-metal, filing-cabinet-metal-ransacked, change-machine, change-machine-pried, pawn-tool-shelf, pawn-tool-shelf-looted, rifle-rack, soap-vending-machine, soap-vending-machine-smashed, shelf-run-stocked-horizontal, shelf-run-sparse-horizontal, shelf-run-empty-horizontal, shelf-run-toppled-horizontal, new-release-display-horizontal, return-box, beer-cases-horizontal, arcade-cabinet, arcade-cabinet-blue, arcade-cabinet-smashed, pinball-machine, pinball-machine-smashed, folding-table-horizontal, folding-table-strewn-horizontal, laundry-cart, laundry-cart-tipped
- **stock**: walls cinderblock 0.6, concrete 0.4; floor concrete-floor; objects stock-rack-stocked, stock-rack-sparse, stock-rack-empty, box-pallet-horizontal, box-stack, gun-safe, gun-safe-open, filing-cabinet-bank-horizontal, filing-cabinet-bank-ransacked-horizontal, filing-cabinet-metal, filing-cabinet-metal-ransacked

#### broadcast-transmitter-hall

v1 `broadcastTransmitterHallInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **floor**: walls military-block 0.7, concrete 0.3; floor concrete-military 0.75, concrete-floor 0.25; objects transmitter-bank, switchgear-cabinet, equipment-rack, gauge-panel, cable-run-horizontal, cable-run-vertical
- **control**: walls military-block 0.8, drywall-commercial 0.2; floor linoleum-olive 0.7, linoleum-green 0.3; objects control-console-lit-horizontal, folding-chair-steel, comms-desk-horizontal, tape-drive, filing-cabinet-metal

#### broadcast-studio

v1 `broadcastStudioInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **control**: walls drywall-commercial 0.7, drywall-painted 0.3; floor carpet-thin 0.6, vinyl-plain 0.4; objects mixing-console, folding-chair-steel, tape-reel-shelf, equipment-rack, tape-drive, cable-run-horizontal, cable-run-vertical
- **booth**: walls drywall-commercial 0.6, drywall-painted 0.4; floor carpet-beige 0.6, carpet-thin 0.4; objects on-air-sign, studio-desk-mic, folding-chair-steel, microphone-stand, tape-reel-shelf, cable-run-horizontal, cable-run-vertical

#### broadcast-generator-shed

v1 `broadcastGeneratorShedInteriors`; skins: abandoned 0.55, ransacked 0.45; north wall one row

- **shed**: walls concrete 0.6, military-block 0.4; floor concrete-floor 0.6, concrete-military 0.4; objects generator-running, generator-broken, switchgear-cabinet, gauge-panel, valve-station, spare-parts-crate

### Templates (fixed small rooms)

- **veteran-pristine**: walls concrete; floor set default concrete; 8x8; objects gun-wall (bunker-props), prepper-shelf-stocked (bunker-props), cot-vertical (bunker-props), ham-radio-desk-horizontal (bunker-props); wall lore checklist, wall_map
- **veteran-dead**: walls concrete; floor set default concrete; 8x8; objects prepper-shelf-sparse (bunker-props), ham-radio-desk-horizontal (bunker-props), cot-skeleton-vertical (bunker-props); wall lore tally_marks, last_words
- **veteran-raided**: walls concrete; floor set default concrete; 8x8; objects prepper-shelf-empty (bunker-props), skeleton-slumped (bunker-props), cot-bare-vertical (bunker-props), prepper-shelf-toppled-horizontal (bunker-props); wall lore bare_outline, empty_brackets
- **storm-cellar**: walls shored-earth; floor set cellar; 8x8; objects undefined (undefined), bench-horizontal (cellar-props), water-jug-crate-horizontal (cellar-props), bench-vertical (cellar-props), battery-lantern (cellar-props), water-jugs (cellar-props), emergency-kit-tote (cellar-props), weather-radio-crate (cellar-props); wall lore emergency_poster, shelter_sign
- **sewers**: entrance to network `sewers` (shared map); walls sewer-brick
- **mine**: entrance to network `mine`; walls mine-rock
- **mines-adit-timber**: entrance to network `mines-adit`; walls mine-rock
- **mines-adit-concrete**: entrance to network `mines-adit`; walls mine-rock
- **mines-adit-caved**: entrance to network `mines-adit`; walls mine-rock
- **mines-cave-rock**: entrance to network `mines-adit`; walls mine-rock
- **desert-cave**: entrance to network `mine`; walls mine-rock
- **mines-collar**: entrance to network `mines-workings` (shared map); walls mine-rock
- **mines-ground-hatch**: entrance to network `mines-raise`; walls mine-rock
- **mine-lamp-room**: walls shored-earth; floor set mines-room; 9x8; objects mine-lamp-rack-horizontal (mine-camp-props), mine-check-tag-board (mine-camp-props), mine-lockers-pine (mine-camp-props), mine-bunk-triple-vertical (mine-camp-props), mine-lunch-pails (mine-camp-props), mine-first-aid-box-opened (mine-camp-props); wall lore hard_hat_hooks, sign_out_board
- **mine-foreman-office**: walls shored-earth; floor set mines-room; 9x8; objects mine-foreman-desk-ransacked-horizontal (mine-camp-props), mine-shift-board (mine-camp-props), mine-plan-table-askew (mine-camp-props), mine-payroll-safe-blown (mine-camp-props), mine-potbelly-stove-cold (mine-camp-props); wall lore wall_map, tally_marks
- **mines-magazine-room**: walls mine-rock; floor set mines-room; 9x8; objects mine-powder-magazine-shelf-horizontal (mine-blasting-props), mine-dynamite-crate-stack-tall (mine-blasting-props), mine-powder-keg-stack (mine-blasting-props), mine-plunger-detonator (mine-blasting-props), mine-firing-wire-coil (mine-blasting-props), mine-powder-magazine-shelf-looted-horizontal (mine-blasting-props); wall lore mine_warning_sign, warning_signs
- **mine-hoist-room**: walls mine-rock; floor set mines-room; 10x8; objects mine-hoist-drum (mine-workings-props), mine-chain-hoist-tripod (mine-workings-props), mine-windlass-winze (mine-workings-props), mine-beam-pump (mine-workings-props), timber-pile-horizontal (mine-props); wall lore mine_warning_sign, lantern_hook
- **mine-powder-magazine**: walls mine-rock; floor set cellar; 8x8; objects dynamite-crate (mine-props), dynamite-crate-opened (mine-props), pickaxe-rack-picked-over-horizontal (mine-props), miner-lantern-post (mine-props), timber-pile-horizontal (mine-props), ore-sacks (mine-props); wall lore mine_warning_sign
- **vent-crawl**: entrance to network `vent-crawl` (shared map); walls duct-steel
- **storm-drain**: walls sewer-brick; floor set default concrete; 8x8; objects gauge-panel (utility-props), valve-station (utility-props), pump-machinery-wrecked (utility-props), spare-parts-crate-rifled (utility-props); wall lore pipe, drip_pipe
- **sewer-maintenance**: walls sewer-brick; floor set default concrete; 9x8; objects valve-station (utility-props), maintenance-locker (sewer-props), maintenance-locker-open (sewer-props), sluice-gate-wheel (sewer-props), maintenance-locker-looted (sewer-props), gauge-panel (utility-props), generator-broken (utility-props), spare-parts-crate (utility-props); wall lore hard_hat_hooks, breaker_panel
- **bell-platform**: walls stone; floor set belfry; 7x7; objects church-bell (church-props), bell-rope-coil (church-props); wall lore belfry_louver, belfry_louver_broken
- **service-pit**: walls concrete; floor set service-pit; 8x3; objects drain-pan (level-props), trouble-light (level-props); wall lore pit_lamp, pit_tool_tray, oil_streaks
- **rubble-basement**: walls concrete-shelled; floor set ruin-basement; 9x8; objects collapse-debris-cone (level-props), collapse-debris-cone-small (level-props), rubble-pile-small (ruin-props), concrete-slab-fallen-horizontal (ruin-props), chair-dusty (ruin-props); wall lore pipe_snapped, wall_breach_rubble
- **root-cellar**: walls shored-earth; floor set cellar; 8x8; objects potato-crate (cellar-props), preserve-shelf-full (cellar-props), cider-barrel-crock-horizontal (cellar-props), preserve-shelf-vertical (cellar-props), herb-drying-rack-horizontal (cellar-props); wall lore root_tendrils, root_tendrils_hanging
- **survivor-cache**: walls shored-earth; floor set cellar; 7x7; objects undefined (undefined), battery-lantern (cellar-props), sleeping-bag-vertical (bunker-props), water-jugs (cellar-props); wall lore scrawled_notes, tally_marks

### Networks (procedural tunnel maps)

#### sewers

walls sewer-brick 0.55, sewer-brick-arch 0.45; floors tunnel: metal-grate 0.6, concrete-floor 0.4; junction: concrete-floor 0.7, metal-grate 0.3; alcove: concrete-floor 0.8, concrete-shelled 0.2; channel: sewer-sludge; skins abandoned 0.6, ransacked 0.4

- **junction**: sluice-gate-wheel, valve-station, gauge-panel, maintenance-locker, pipe-run-vertical, pipe-run-sludge-vertical, debris-pile-washed-up, debris-pile-washed-up-horizontal, trash-bag-pile-variation-1, trash-bag-pile-variation-2, trash-bag-pile-variation-3, scrap-pile-variation-1, scrap-pile-variation-2, oil-drum-rusty
- **alcove**: cave-in-horizontal, cave-in-vertical, sewer-stash-box, rat-nest, spare-parts-crate, debris-pile-washed-up, trash-bag-pile-variation-1, scrap-pile-variation-3
- side rooms: Maintenance Room (sewer-maintenance, 0.7), Drain Valve Room (storm-drain, 0.6)
- deeper: Sewers — Main Line (grate-hole → sewers-main)

#### sewers-main

walls sewer-brick-arch 0.75, sewer-brick 0.25; floors tunnel: stone-flag 0.45, concrete-shelled 0.35, metal-grate 0.2; junction: stone-flag 0.5, concrete-shelled 0.5; alcove: packed-dirt 0.5, concrete-shelled 0.3, stone-flag 0.2; channel: sewer-sludge; skins abandoned 0.6, ransacked 0.4

- **junction**: sluice-gate-wheel, valve-station, maintenance-locker, pipe-run-vertical, pipe-run-sludge-vertical, debris-pile-washed-up, debris-pile-washed-up-horizontal, rat-nest, trash-bag-pile-variation-1, trash-bag-pile-variation-2, scrap-pile-variation-1, oil-drum-rusty
- **alcove**: cave-in-horizontal, cave-in-vertical, sewer-stash-box, rat-nest, debris-pile-washed-up, spare-parts-crate
- side rooms: Maintenance Room (sewer-maintenance, 0.85)

#### power-plant-galleries

walls bunker-steel 0.6, bunker-concrete 0.4; floors tunnel: metal-grate 0.8, bunker-plate 0.2; junction: concrete-floor 0.4, bunker-plate 0.4, metal-grate 0.2; alcove: concrete-floor 0.6, bunker-plate 0.4; channel: radioactive-sludge; skins abandoned 0.6, ransacked 0.4

- **junction**: valve-station, gauge-panel, sludge-manifold-horizontal, sludge-vat, radioactive-barrel, radioactive-barrel-leaking, sludge-feeder
- **alcove**: radioactive-barrels-horizontal, radioactive-barrel-leaking, spare-parts-crate, sludge-workstation-horizontal, chem-suit-stand, radioactive-barrel, radioactive-barrel-toppled
- deeper: Sludge Pipeline Galleries (bunker-bulkhead → sludge-galleries)

#### sludge-galleries

walls tunnel-rock 0.6, bunker-concrete 0.3, bunker-steel 0.1; floors tunnel: metal-grate 0.85, concrete-floor 0.15; junction: concrete-floor 0.5, concrete-shelled 0.3, metal-grate 0.2; alcove: concrete-shelled 0.55, concrete-floor 0.45; channel: radioactive-sludge; skins abandoned 0.55, ransacked 0.3, flooded 0.15

- **alcove**: chem-suit-cabinet, maintenance-cart-horizontal, radioactive-barrels-horizontal, radioactive-barrel-leaking, lead-drums-horizontal, spare-parts-crate, pipe-repair-kit
- **junction**: valve-station, gauge-post, gauge-panel, sludge-manifold-horizontal, radioactive-barrel, radioactive-barrel-leaking, lead-drums-horizontal, pipe-repair-kit, chem-suit-cabinet-empty
- **tunnel**: maintenance-cart-horizontal, gauge-post
- deeper: Level 4 — Boss Lair (bunker-bulkhead → boss-lair, shared)

#### bunker-l1

walls bunker-steel 0.55, bunker-concrete 0.45; floors tunnel: bunker-plate 0.85, concrete-military 0.15; junction: bunker-plate 0.7, concrete-military 0.3; alcove: concrete-military 0.6, bunker-plate 0.4; guard: concrete-military 0.55, bunker-plate 0.3, linoleum-olive 0.15; skins dark 0.55, overrun 0.3, restored 0.15

- **guard**: guard-desk-horizontal, office-chair-facing-north, monitor-bank-horizontal, sandbag-m60-horizontal, keycard-reader-post, wall-locker, gun-locker, work-light-tripod-red
- **junction**: sandbag-nest-u-horizontal, sandbag-nest-horizontal, desk-barricade-horizontal, staging-rack-horizontal, work-light-tripod-red, supply-crate-stack-wide, supply-crate-stack-small, ammo-crate-single, wall-locker, wall-locker-bank, body-bag-horizontal, body-bag-torn-horizontal
- **alcove**: supply-crate-stack-small, supply-crate-stack-wide, supply-crate-stack-large, wall-locker, footlocker, triage-cot-vertical, medical-crate, ammo-can-pallet-horizontal
- **tunnel**: wall-locker, filing-cabinet-metal, supply-crate-stack-small, ammo-crate-single, work-light-tripod-red, desk-barricade-breached-horizontal
- side rooms: Dormitory (barracks, 1), Armory (armory, 0.85), Mess (mess-hall, 0.8), Generator Room (pump-house, 1)
- deeper: Level 2 — Research Offices (bunker-stairs-down → lab-l2), Ventilation Ducts (wall-vent → vent-crawl, shared)

#### lab-l2

walls bunker-concrete; floors tunnel: linoleum-olive 0.55, linoleum-green 0.3, concrete-military 0.15; junction: linoleum-green 0.45, linoleum-olive 0.35, carpet-thin 0.2; alcove: concrete-military 0.6, linoleum-olive 0.4; skins abandoned 0.5, ransacked 0.35, lockdown 0.15

- **junction**: water-cooler, coffee-cart, copier, filing-cabinet-bank-horizontal, office-plant-dead, printer-stand
- **alcove**: filing-cabinet-bank-horizontal, archive-shelf-vertical, water-cooler
- side rooms: Records Room (lab-records, 1), Meeting Room (lab-meeting, 1), Computer Room (lab-servers, 1), Offices (lab-office, 1), Offices (lab-office, 0.5)
- deeper: Level 3 — Experiment Labs (bunker-stairs-down → lab-l3), Ventilation Ducts (wall-vent → vent-crawl, shared)

#### lab-l3

walls clinical 0.65, bunker-concrete 0.35; floors tunnel: medical-tile 0.8, medical-tile-olive 0.2; junction: medical-tile; alcove: medical-tile 0.7, concrete-military 0.3; skins abandoned 0.45, ransacked 0.3, breached 0.25

- **tunnel**: chemical-shelf-horizontal, chemical-shelf-vertical, centrifuge, tank-console, chem-drums, gurney-vertical
- **junction**: lab-table-horizontal, lab-bench-horizontal, centrifuge, chemical-shelf-horizontal, chemical-shelf-vertical, specimen-jar-shelf-horizontal, specimen-tank, tank-console, biohazard-bin, gurney-vertical, body-bag-torn-horizontal
- **alcove**: chemical-shelf-horizontal, chemical-shelf-vertical, chem-drums, specimen-jar-shelf-horizontal
- side rooms: Specimen Tank Hall (specimen-hall, 1), Vivisection Theater (vivisection, 0.8), Cold Storage (lab-cold-storage, 0.7), Animal Pens (animal-pens, 0.75), Growing-Tube Nursery (growing-nursery, 0.7)
- deeper: Ventilation Ducts (wall-vent → vent-crawl, shared), Level 4 — Boss Lair (bunker-stairs-down → boss-lair, shared)

#### boss-lair

walls bunker-infested 0.7, tunnel-rock 0.3; floors tunnel: bunker-plate 0.55, concrete-shelled 0.45; junction: bunker-plate 0.6, concrete-shelled 0.4; alcove: concrete-shelled 0.6, bunker-plate 0.4; lab: medical-tile 0.75, medical-tile-olive 0.25; arena: bunker-plate 0.7, concrete-shelled 0.3; brink: bunker-plate; pool: radioactive-sludge; skins festering 0.6, awakened 0.4

- **lab**: doctor-workstation-horizontal, doctor-workstation-wrecked-horizontal, brain-jar-stand, brain-jar-stand-smashed, brain-diagram-board, brain-diagram-board-toppled-horizontal, growing-tube-row-horizontal, growing-tube-row-burst-horizontal, specimen-tank-large, specimen-tank-large-shattered, research-desk-ransacked-horizontal, research-desk-horizontal, lab-table-ransacked-horizontal, lab-table-horizontal, tank-console-smashed, tank-console, chemical-shelf-vertical, chemical-shelf-looted-vertical, specimen-tank-swallowed, research-paper-pile, research-paper-scatter-horizontal
- **arena**: mg-emplacement-shielded, mg-emplacement-shielded-abandoned, mg-emplacement-shielded-wrecked, mg-pintle-sandbag-horizontal, mg-pintle-sandbag-abandoned-horizontal, mg-pintle-sandbag-wrecked-horizontal, radioactive-barrel-leaking, radioactive-barrel-toppled, sludge-vat-cracked
- **brink**: brain-stalk-root-horizontal
- **pool**: arm-anchor-stump, arm-anchor-stump-severed, arm-anchor-coil-horizontal, arm-anchor-coil-limp-horizontal
- **junction**: bear-trap, bear-trap-sprung, tentacle-growth-large, tentacle-growth-large-withered, pustule-cluster-horizontal, pustule-cluster-burst-horizontal
- **tunnel**: tripwire-horizontal, tripwire-triggered-horizontal, tripwire-vertical, tripwire-triggered-vertical, tripwire-wide-horizontal, tripwire-wide-triggered-horizontal, tripwire-wide-vertical, tripwire-wide-triggered-vertical, bear-trap, bear-trap-sprung, shotgun-trap, shotgun-trap-fired, tentacle-growth-small, tentacle-growth-small-severed
- **alcove**: pustule-sac, pustule-sac-burst
- side rooms: The Doctor's Study (lab-office, 0.9), Brood Nursery (growing-nursery, 0.6)
- deeper: Catwalk Ring (ladder-up → boss-lair-catwalk)

#### boss-lair-catwalk

walls bunker-infested; floors catwalk: catwalk-grating; pool: radioactive-sludge; skins festering 0.6, awakened 0.4

- **catwalk**: mg-pintle-sandbag-horizontal, mg-pintle-sandbag-abandoned-horizontal, mg-pintle-sandbag-wrecked-horizontal, mg-emplacement-shielded, mg-emplacement-shielded-abandoned, mg-emplacement-shielded-wrecked, supply-crate-stack-small, supply-crate-stack-wide, ammo-crate-single, radioactive-barrel

#### mine

walls mine-rock; floors tunnel: mine-stone 0.65, packed-dirt 0.35; junction: mine-stone 0.8, gravel-floor 0.2; alcove: packed-dirt 0.55, mine-stone 0.45; channel: swamp-water; skins abandoned 0.6, ransacked 0.4

- **tunnel**: mine-cart-horizontal, mine-cart-ore-horizontal, mine-cart-vertical, mine-cart-ore-vertical, miner-lantern-post, pickaxe-leaning, timber-pile-horizontal
- **junction**: mine-cart-ore-horizontal, mine-cart-horizontal, rail-buffer-stop, pickaxe-rack-horizontal, ore-pile, ore-sacks, timber-pile-horizontal, miner-lantern-post, battery-lantern, dynamite-crate
- **alcove**: cave-in, cave-in-large-horizontal, dynamite-crate, timber-pile-horizontal, ore-sacks, ore-pile, pickaxe-leaning, miner-skeleton-horizontal
- side rooms: Powder Magazine (mine-powder-magazine, 0.8)
- deeper: Lower Gallery (dirt-hole → mine-deep)

#### vent-crawl

walls duct-steel; floors tunnel: vent-duct; junction: vent-duct; alcove: vent-duct; skins dusty 0.5, fouled 0.3, breached 0.2

- **junction**: grille-bent, filter-pad, rat-nest, flashlight-dead, blower-housing
- **alcove**: skeleton-crawl-horizontal, skeleton-crawl-vertical, skull-bones, bones-scattered, stash-tin, stash-duffel, rat-nest, flashlight-dead

#### mine-deep

walls mine-rock; floors tunnel: mine-stone 0.6, rock 0.4; junction: rock 0.5, mine-stone 0.5; alcove: mine-stone 0.6, packed-dirt 0.4; channel: swamp-water; skins abandoned 0.5, ransacked 0.5

- **tunnel**: mine-cart-ore-horizontal, mine-cart-tipped-horizontal, mine-cart-ore-vertical, mine-cart-vertical, miner-lantern-post-out, timber-pile-scattered-horizontal, ore-pile, ore-sacks, rock-medium-variation-1, rock-medium-variation-2, rock-medium-variation-3
- **junction**: cave-in, cave-in-large-horizontal, mine-cart-ore-horizontal, mine-cart-tipped-horizontal, ore-pile, ore-sacks, rail-buffer-stop, pickaxe-rack-picked-over-horizontal, timber-pile-scattered-horizontal, miner-lantern-post-out, miner-skeleton-horizontal, dynamite-crate-opened, rock-cluster-2-variation-1, rock-cluster-2-variation-2
- **alcove**: cave-in, cave-in-large-horizontal, miner-skeleton-horizontal, skeleton-slumped, ore-sacks, ore-pile, dynamite-crate, timber-pile-scattered-horizontal

#### haunted-church

walls gothic-stone; floors -; skins haunted

- **apse**: altar-desecrated-horizontal, iron-candelabrum-tall, skull-candle, candle-cluster-floor
- **nave**: pew-long-broken-horizontal, pew-long-overturned-horizontal, candle-cluster-floor, candle-stand-out
- **west-arm**: knight-armor-statue, knight-armor-mace, weeping-angel-statue, coffin-on-bier, iron-candelabrum-tall, sarcophagus-vertical, knight-armor-toppled-horizontal, candle-cluster-floor
- **east-arm**: knight-armor-statue, knight-armor-mace, gargoyle-statue, coffin-on-bier-open, iron-candelabrum-tall, sarcophagus-vertical, knight-armor-toppled-horizontal, candle-cluster-floor
- **crossing**: chandelier-lit
- **tunnel**: iron-candelabrum-tall, candle-stand-out, knight-armor-statue, knight-armor-mace, knight-armor-toppled-horizontal, candle-cluster-floor, jack-o-lantern, jack-o-lantern-rotten, gargoyle-statue, weeping-angel-statue, hooded-saint-statue, hanging-censer-stand, chandelier-lit, funerary-urn, funerary-urn-smashed
- **junction**: wooden-coffin-horizontal, wooden-coffin-open-horizontal, skull-candle-cluster, knight-armor-statue, knight-armor-mace, iron-candelabrum-tall, pew-short-broken-horizontal, pew-short-overturned-horizontal, candle-cluster-floor
- **alcove**: sarcophagus-horizontal, sarcophagus-open-horizontal, skull-candle, candle-stand-out, reliquary-chest
- side rooms: Portrait Gallery (haunted-gallery, 1), Library (haunted-library, 1), Dining Hall (haunted-dining, 1), Parlour (haunted-parlour, 0.8), Vestry (haunted-vestry, 1)
- deeper: Crypt (stairs-down → haunted-crypt, shared)

#### haunted-crypt

walls crypt-stone; floors -; skins abandoned

- **tunnel**: wooden-coffin-horizontal, wooden-coffin-open-horizontal, wooden-coffin-broken-horizontal, wooden-coffin-vertical, wooden-coffin-open-vertical, funerary-urn, funerary-urn-smashed, skull-candle-cluster, tomb-slab-floor, rusted-chains-floor
- **junction**: sarcophagus-effigy-horizontal, sarcophagus-effigy-robbed-horizontal, sarcophagus-horizontal, sarcophagus-open-horizontal, coffin-stack, crypt-gate-iron, tomb-slab-broken, candelabra-lit, candelabra-toppled-vertical, floor-candles
- **alcove**: wooden-coffin-open-horizontal, wooden-coffin-broken-horizontal, reliquary-chest, skull-pile, bone-pile, scattered-skulls, skeleton-sprawled-horizontal
- side rooms: Vesper Family Vault (crypt, 1)
- deeper: Catacombs (hole → haunted-catacombs, shared), Catacombs (hole → haunted-catacombs, shared)

#### haunted-catacombs

walls ossuary-bone; floors -; skins abandoned

- **tunnel**: skull-pile, bone-pile, scattered-skulls, ossuary-pillar, skull-candle-cluster, bones-scattered, rusted-chains-floor
- **junction**: wick-altar, wax-effigy, ritual-bowl, iron-maiden, iron-maiden-open, hanging-cage, torture-rack-horizontal, stocks, skull-pyramid, bone-pile-large, ossuary-pillar, skull-candle-cluster
- **alcove**: bone-pile-large, skull-pyramid, skull-pile, bone-pile, scattered-skulls, wooden-coffin-broken-horizontal, reliquary-chest
- side rooms: Burial Gallery (catacomb, 0.9)
- deeper: The Hollow (dirt-hole → the-hollow, shared), The Hollow (dirt-hole → the-hollow, shared)

#### the-hollow

walls mine-rock; floors shrine: ossuary-dirt; shrine-rim: packed-dirt; skins abandoned

- **tunnel**: stalagmite, stalagmite-broken, stalagmite-cluster-horizontal, timber-prop-collapsed-horizontal, timber-crib, miner-lantern-post-out, miner-lantern-post, mine-cart-bones-horizontal, skulls-in-dirt-variation-1, skulls-in-dirt-variation-2, skulls-in-dirt-variation-3, bone-strewn-rubble, cave-mushroom-glow, rock-medium-variation-1, rock-medium-variation-2, rock-medium-variation-3
- **junction**: cave-in, cave-in-large-horizontal, ore-chute-wreck, webbed-corpse-horizontal, wax-pillar-cave, candle-niche-rock, skull-on-rock, stalagmite-cluster-horizontal, stalagmite, miner-skeleton-horizontal, cave-mushroom-glow
- **alcove**: cave-in, cave-in-large-horizontal, webbed-corpse-horizontal, rope-ladder-coil, skulls-in-dirt-variation-2, skulls-in-dirt-variation-3
- **shrine**: bone-altar-horizontal, bone-throne, wax-pillar-cave, skull-on-rock, skulls-in-dirt-variation-1, skulls-in-dirt-variation-3
- **shrine-rim**: candle-niche-rock, webbed-corpse-horizontal, stalagmite, stalagmite-broken

#### mines-adit

walls mine-rock; floors tunnel: mine-stone 0.6, packed-dirt 0.4; junction: mine-stone 0.7, gravel-floor 0.3; alcove: packed-dirt 0.6, mine-stone 0.4; skins abandoned 0.6, ransacked 0.4

- **tunnel**: mine-cart-horizontal, mine-cart-ore-horizontal, miner-lantern-post, miner-lantern-post-out, mine-timber-post-hook, mine-timber-crib-jack, mine-danger-sign-post, mine-rail-broken, mine-rail-crossing, mine-lunch-pails, mine-coffee-crate
- **junction**: mine-lamp-rack-horizontal, mine-lamp-rack-empty-horizontal, mine-check-tag-board, mine-check-tag-board-sparse, mine-shift-board, mine-shift-board-toppled-horizontal, mine-dynamite-crate-stack-horizontal, mine-dynamite-crate-pallet-horizontal, mine-dynamite-crate-full, mine-basket-hoist, mine-basket-hoist-dropped, mine-card-table-horizontal, mine-card-table-overturned-horizontal, mine-potbelly-stove, mine-potbelly-stove-cold, mine-cart-ore-horizontal, mine-cart-horizontal, miner-lantern-post, miner-lantern-post-out, mine-dynamite-sticks-scattered-variation-1, mine-dynamite-sticks-scattered-variation-2
- **alcove**: cave-in, cave-in-large-horizontal, mine-powder-keg, mine-powder-keg-stack, mine-powder-keg-cracked, mine-footlocker-pine, mine-footlocker-pine-rifled, mine-first-aid-box, mine-first-aid-box-opened, mine-stretcher-body-horizontal, ore-sacks, timber-pile-horizontal
- deeper: Upper Galleries (mine-drift → mines-galleries, shared)

#### mines-raise

walls mine-rock; floors tunnel: mine-stone 0.65, rock 0.35; junction: rock 0.55, mine-stone 0.3, gravel-floor 0.15; alcove: rock 0.5, packed-dirt 0.5; skins abandoned 0.5, ransacked 0.5

- **tunnel**: mine-silver-vein-rock, mine-iron-ore-rock, mine-quartz-vein-rock, mine-cart-ore-horizontal, mine-cart-tipped-horizontal, mine-timber-post-hook, mine-timber-crib-jack, mine-pipe-valve-horizontal, miner-lantern-post, miner-lantern-post-out, mine-rail-broken, mine-rail-crossing
- **junction**: mine-jaw-crusher-horizontal, mine-jaw-crusher-broken-horizontal, mine-stamp-mill-horizontal, mine-rail-switch, mine-rail-curve-ne, mine-rail-curve-nw, mine-rail-turntable, mine-silver-vein-rock-large, mine-silver-vein-rock-horizontal, mine-sluice-horizontal, mine-sluice-broken-horizontal, mine-hand-pump, mine-chain-hoist-tripod, mine-cage, mine-cage-crashed, mine-timber-set-horizontal, mine-timber-set-broken-horizontal, ore-pile, ore-sacks
- **alcove**: mine-charged-rock-face-horizontal, mine-blast-rubble-horizontal, mine-jackleg-drill, mine-drill-steel-rack-horizontal, mine-choked-raise, cave-in, mine-silver-vein-rock, mine-iron-ore-rock, mine-quartz-vein-rock, mine-plunger-detonator, mine-plunger-detonator-fired, mine-firing-wire-coil
- deeper: Ore Workings (mine-ladder-hole → mines-workings, shared)

#### mines-galleries

walls mine-rock; floors tunnel: mine-stone 0.6, packed-dirt 0.4; junction: mine-stone 0.7, gravel-floor 0.3; alcove: packed-dirt 0.6, mine-stone 0.4; skins abandoned 0.6, ransacked 0.4

- **tunnel**: mine-cart-horizontal, mine-cart-ore-horizontal, miner-lantern-post, miner-lantern-post-out, mine-timber-post-hook, mine-timber-crib-jack, mine-danger-sign-post, mine-rail-broken, mine-rail-crossing, mine-lunch-pails, mine-coffee-crate
- **junction**: mine-lamp-rack-horizontal, mine-lamp-rack-empty-horizontal, mine-check-tag-board, mine-check-tag-board-sparse, mine-shift-board, mine-shift-board-toppled-horizontal, mine-dynamite-crate-stack-horizontal, mine-dynamite-crate-pallet-horizontal, mine-dynamite-crate-full, mine-basket-hoist, mine-basket-hoist-dropped, mine-card-table-horizontal, mine-card-table-overturned-horizontal, mine-potbelly-stove, mine-potbelly-stove-cold, mine-cart-ore-horizontal, mine-cart-horizontal, miner-lantern-post, miner-lantern-post-out, mine-dynamite-sticks-scattered-variation-1, mine-dynamite-sticks-scattered-variation-2
- **alcove**: cave-in, cave-in-large-horizontal, mine-powder-keg, mine-powder-keg-stack, mine-powder-keg-cracked, mine-footlocker-pine, mine-footlocker-pine-rifled, mine-first-aid-box, mine-first-aid-box-opened, mine-stretcher-body-horizontal, ore-sacks, timber-pile-horizontal
- side rooms: Lamp Room (mine-lamp-room, 1), Foreman's Office (mine-foreman-office, 1), Powder Magazine (mines-magazine-room, 0.8)
- deeper: Ore Workings (mine-ladder-hole → mines-workings, shared), Ore Workings (mine-winze → mines-workings, shared), Flooded Deep (mine-winze → mines-flooded, shared)

#### mines-workings

walls mine-rock; floors tunnel: mine-stone 0.65, rock 0.35; junction: rock 0.55, mine-stone 0.3, gravel-floor 0.15; alcove: rock 0.5, packed-dirt 0.5; skins abandoned 0.5, ransacked 0.5

- **tunnel**: mine-silver-vein-rock, mine-iron-ore-rock, mine-quartz-vein-rock, mine-cart-ore-horizontal, mine-cart-tipped-horizontal, mine-timber-post-hook, mine-timber-crib-jack, mine-pipe-valve-horizontal, miner-lantern-post, miner-lantern-post-out, mine-rail-broken, mine-rail-crossing
- **junction**: mine-jaw-crusher-horizontal, mine-jaw-crusher-broken-horizontal, mine-stamp-mill-horizontal, mine-rail-switch, mine-rail-curve-ne, mine-rail-curve-nw, mine-rail-turntable, mine-silver-vein-rock-large, mine-silver-vein-rock-horizontal, mine-sluice-horizontal, mine-sluice-broken-horizontal, mine-hand-pump, mine-chain-hoist-tripod, mine-cage, mine-cage-crashed, mine-timber-set-horizontal, mine-timber-set-broken-horizontal, ore-pile, ore-sacks
- **alcove**: mine-charged-rock-face-horizontal, mine-blast-rubble-horizontal, mine-jackleg-drill, mine-drill-steel-rack-horizontal, mine-choked-raise, cave-in, mine-silver-vein-rock, mine-iron-ore-rock, mine-quartz-vein-rock, mine-plunger-detonator, mine-plunger-detonator-fired, mine-firing-wire-coil
- side rooms: Hoist Room (mine-hoist-room, 1)
- deeper: Flooded Deep (mine-ore-pass → mines-flooded, shared), Flooded Deep (mine-ladder-hole → mines-flooded, shared)

#### mines-flooded

walls mine-wet-rock; floors tunnel: rock 0.55, mine-stone 0.45; junction: rock 0.6, mine-stone 0.4; alcove: mine-stone 0.5, packed-dirt 0.5; channel: swamp-water; skins abandoned

- **tunnel**: mine-deep-seep-puddle, mine-deep-wet-sheen, mine-deep-runoff-puddle, mine-deep-timbers-drowned-horizontal, mine-deep-cart-sunk-horizontal, mine-deep-amber-fungus-post, mine-deep-dripstone-column, stalagmite, stalagmite-broken, stalagmite-cluster-horizontal, mine-deep-crystal-small-variation-1, mine-deep-crystal-small-variation-2, miner-lantern-post-out
- **junction**: mine-deep-pool-large, mine-deep-pool-horizontal, mine-deep-drowned-miner-horizontal, mine-deep-staff-gauge, mine-deep-hose-winze-horizontal, mine-beam-pump, mine-hand-pump, mine-deep-crystal-medium, mine-deep-crystal-boulder-horizontal, mine-deep-crystal-stump, mine-deep-giant-mushroom, mine-deep-mushroom-ring-horizontal, webbed-corpse-horizontal, skulls-in-dirt-variation-1, skulls-in-dirt-variation-2, mine-cage-crashed
- **alcove**: mine-deep-pool-small, mine-deep-seep-puddle, mine-deep-drowned-miner-horizontal, miner-skeleton-horizontal, mine-deep-crystal-large, mine-deep-crystal-medium, cave-in, cave-in-large-horizontal
- deeper: The Motherlode (mine-rope → mines-motherlode)

#### mines-motherlode

walls mine-crystal; floors geode: mine-stone; geode-rim: rock; nest: packed-dirt; tunnel: rock 0.6, mine-stone 0.4; skins abandoned

- **geode**: mine-deep-motherlode-geode, mine-deep-offering-circle, mine-deep-cage-crushed, mine-deep-crystal-large, mine-deep-crystal-medium, mine-deep-crystal-boulder-horizontal, mine-deep-crystal-small-variation-1, mine-deep-crystal-small-variation-2, skulls-in-dirt-variation-1, skulls-in-dirt-variation-3, bone-strewn-rubble
- **nest**: mine-deep-boss-nest, mine-deep-drowned-miner-horizontal
- **geode-rim**: mine-deep-crystal-large, mine-deep-crystal-medium, mine-deep-dripstone-column, mine-deep-crystal-small-variation-1, mine-deep-crystal-small-variation-2
- **tunnel**: mine-deep-crystal-medium, mine-deep-crystal-stump, mine-deep-crystal-small-variation-1, mine-deep-crystal-timber-set-horizontal
- **junction**: mine-deep-crystal-large, mine-deep-crystal-boulder-horizontal, mine-deep-giant-mushroom
- **alcove**: mine-deep-crystal-large, mine-deep-crystal-medium

## The v1 world as last generated

114 room maps under 17 overworld chunks. Map ids nest one segment per layer (`010-001-001-001-004-006-006-003_room` is 7 deep); shared network maps sit at the top of the chunk that made them.

| Depth | Rooms |
|---|---|
| 1 | 65 |
| 2 | 25 |
| 3 | 4 |
| 4 | 6 |
| 5 | 6 |
| 6 | 5 |
| 7 | 3 |

```
002_overworld
  002-001_room  Interior 1  19x12  walls: corrugated  links: door
  002-002_room  Interior 2  8x7  walls: concrete  links: door
  002-003_room  Root Cellar  8x8  walls: shored-earth--rough-damaged  links: stairs_up
003_overworld
  003-001_room  Sewers  47x42  walls: sewer-brick-arch--rough-damaged  links: bunker_ladder, door, ladder_hole_grate
    003-001-001_room  Maintenance Room  9x8  walls: sewer-brick--rough-damaged  links: door
    003-001-002_room  Drain Valve Room  8x8  walls: sewer-brick  links: door
    003-001-003_room  Main Line  52x33  walls: sewer-brick-arch--rough-damaged  links: ladder_up, door
      003-001-003-001_room  Maintenance Room  9x8  walls: sewer-brick  links: door
004_overworld
  004-001_room  Interior 1  14x10  walls: log, wood-panel  links: door, ladder_hole
    004-001-001_room  Storage Cellar  8x8  walls: shored-earth--rough-damaged  links: ladder_up
  004-002_room  Hidden Bunker  8x8  walls: concrete  links: bunker_ladder
  004-003_room  Dug Cache  7x7  walls: shored-earth  links: ladder_up
  004-004_room  Old Mine  28x29  walls: mine-rock  links: cellar_ladder, ladder_hole_dirt
    004-004-001_room  Lower Gallery  27x19  walls: mine-rock  links: ladder_up
005_overworld
  005-001_room  Interior 1  14x10  walls: concrete, drywall-commercial  links: door
  005-002_room  Interior 2  13x11  walls: concrete, drywall-commercial  links: door
  005-003_room  Interior 3  14x11  walls: cage, cinderblock, wood-panel  links: door
  005-005_room  Desert Cave  28x31  walls: mine-rock  links: doorway, ladder_hole_dirt
    005-005-001_room  Lower Gallery  28x32  walls: mine-rock  links: ladder_up
006_overworld
  006-001_room  Interior 1  9x8  walls: stud-plywood  links: doorway
007_overworld
  007-001_room  Storm Cellar  8x8  walls: shored-earth--rough-damaged  links: stairs_up
  007-002_room  Dug Cache  7x7  walls: shored-earth--rough-damaged  links: ladder_up
008_overworld
  008-001_room  Interior 1  14x11  walls: clinical, drywall, wallpaper, wallpaper-trellis  links: door, stairs_up_w2
    008-001-001_room  Upstairs  15x10  walls: clinical, drywall, wallpaper-floral  links: stairs_down_e2
  008-002_room  Interior 2  15x10  walls: drywall-painted, wallpaper, wallpaper-floral, wallpaper-trellis  links: door, stairs_down_s2
    008-002-001_room  Basement  12x7  walls: cinderblock  links: stairs_up_n2
  008-003_room  Interior 3  14x11  walls: clinical, drywall-painted, wallpaper-floral  links: door, stairs_up_n1
    008-003-001_room  Upstairs  13x9  walls: clinical, drywall, drywall-painted, wallpaper-floral  links: stairs_down_s1
  008-004_room  Hidden Bunker  8x8  walls: concrete  links: bunker_ladder
  008-005_room  Hidden Bunker  8x8  walls: concrete  links: bunker_ladder
009_overworld
  009-001_room  Interior 1  22x16  walls: cinderblock-painted, corrugated  links: door, stairs_up_w2
    009-001-001_room  Control Room  13x8  walls: cinderblock-painted  links: stairs_down_e2
  009-002_room  Interior 2  20x12  walls: cage, cinderblock, cinderblock-painted, drywall-commercial  links: door
  009-003_room  Interior 3  21x12  walls: cinderblock-painted, drywall-painted  links: door
  009-004_room  Interior 4  26x12  walls: cinderblock-painted, clinical  links: door, stairs_down_s1
    009-004-001_room  Morgue  13x8  walls: clinical  links: stairs_up_n1
  009-005_room  Interior 5  13x11  walls: cage, cinderblock, drywall-painted  links: door
  009-006_room  Interior 6  15x11  walls: cinderblock-painted, diner-panel, steel  links: door
  009-007_room  Interior 7  13x11  walls: cinderblock-painted, concrete  links: door
010_overworld
  010-001_room  Interior 1  20x12  walls: bunker-concrete, bunker-steel  links: door, stairs_down_w1
    010-001-001_room  Blast-Door Vestibule  11x7  walls: bunker-steel  links: doorway, stairs_up_e1
      010-001-001-001_room  Bunker Wing  37x20  walls: bunker-concrete, cage  links: doorway, door, wall_vent, stairs_down_w1
        010-001-001-001-001_room  Dormitory  17x9  walls: military-block  links: door
        010-001-001-001-002_room  Armory  9x8  walls: concrete  links: door
        010-001-001-001-003_room  Generator Room  8x7  walls: concrete  links: door
        010-001-001-001-004_room  Research Offices  38x30  walls: bunker-concrete  links: door, wall_vent, stairs_up_e1, stairs_down_s2
          010-001-001-001-004-001_room  Records Room  15x10  walls: bunker-concrete, bunker-steel  links: door
          010-001-001-001-004-002_room  Meeting Room  11x9  walls: drywall-commercial  links: door
          010-001-001-001-004-003_room  Computer Room  13x10  walls: bunker-concrete  links: door
          010-001-001-001-004-004_room  Offices  15x9  walls: drywall-commercial  links: door
          010-001-001-001-004-005_room  Offices  15x9  walls: drywall-commercial  links: door
          010-001-001-001-004-006_room  Experiment Labs  31x30  walls: bunker-concrete  links: door, wall_vent, stairs_up_n2, stairs_down_n2
            010-001-001-001-004-006-001_room  Specimen Tank Hall  24x11  walls: bunker-steel, clinical  links: door
            010-001-001-001-004-006-002_room  Vivisection Theater  18x12  walls: bunker-infested, clinical  links: door
            010-001-001-001-004-006-003_room  Animal Pens  19x11  walls: bunker-concrete, cage  links: door
            010-001-001-001-004-006-004_room  Growing-Tube Nursery  16x11  walls: clinical  links: door
            010-001-001-001-004-006-006_room  Boss Lair  46x42  walls: bunker-infested  links: door, ladder_up, stairs_up_s2
              010-001-001-001-004-006-006-001_room  The Doctor's Study  15x9  walls: bunker-concrete, wood-panel  links: door
              010-001-001-001-004-006-006-002_room  Brood Nursery  19x12  walls: bunker-infested  links: door
              010-001-001-001-004-006-006-003_room  Catwalk Ring  31x23  walls: bunker-infested  links: ladder_hole_grate
  010-002_room  Interior 2  9x8  walls: concrete  links: door
011_overworld
  011-001_room  Interior 1  11x14  walls: quonset  links: door
  011-002_room  Ventilation Ducts  48x35  walls: duct-steel  links: bunker_ladder, wall_vent
012_overworld
  012-001_room  Interior 1  61x42  walls: gothic-stone  links: doorway, door, stairs_down_e1
    012-001-001_room  Portrait Gallery  19x8  walls: haunted-wallpaper  links: door
    012-001-002_room  Library  13x11  walls: haunted-wallpaper  links: door
    012-001-003_room  Dining Hall  15x10  walls: haunted-wallpaper  links: door
    012-001-004_room  Parlour  11x10  walls: haunted-wallpaper  links: door
    012-001-005_room  Vestry  9x9  walls: gothic-stone  links: door, trapdoor
    012-001-006_room  Crypt  48x40  walls: crypt-stone--rough-damaged  links: ladder_up, door, stairs_up_w1, floor_hole
      012-001-006-001_room  Vesper Family Vault  13x8  walls: stone  links: door
      012-001-006-002_room  Catacombs  45x48  walls: ossuary-bone  links: ladder_up, door, ladder_hole_dirt
        012-001-006-002-001_room  Burial Gallery  18x5  walls: stone  links: door
        012-001-006-002-002_room  The Hollow  53x44  walls: mine-rock  links: ladder_up
013_overworld
  013-001_room  Flooded Deep  58x47  walls: mine-wet-rock  links: mine_cage_gate, mine_ladder_up, mine_rope_descent
    013-001-001_room  The Motherlode  41x28  walls: mine-crystal  links: mine_ladder_up
  013-002_room  Upper Galleries  58x46  walls: mine-rock--rocky-low-poly  links: door, doorway, mine_ladder_hole, mine_winze_hatch
    013-002-001_room  Lamp Room  9x8  walls: shored-earth--rough-damaged  links: door
    013-002-002_room  Foreman's Office  9x8  walls: shored-earth  links: door
    013-002-003_room  Powder Magazine  9x8  walls: mine-rock--rough-damaged  links: door
  013-003_room  Interior 3  13x8  walls: weathered-plank  links: door
  013-004_room  Interior 4  10x8  walls: corrugated  links: door
  013-005_room  Interior 5  13x8  walls: weathered-plank  links: door
  013-006_room  Timber Adit  16x19  walls: mine-rock--rough-damaged  links: doorway
  013-007_room  Concrete Adit  16x17  walls: mine-rock--bumpy-varying  links: doorway
  013-008_room  Caved Adit  16x17  walls: mine-rock--rough-damaged  links: doorway
  013-009_room  Quarry Cave  18x17  walls: mine-rock--rough-damaged  links: doorway
  013-010_room  Ore Workings  44x44  walls: mine-rock  links: mine_ladder_up, door, mine_ore_pass, mine_ladder_hole
    013-010-001_room  Hoist Room  10x8  walls: mine-rock--rough-damaged  links: door
  013-011_room  Prospect Raise  16x17  walls: mine-rock  links: mine_ladder_up, mine_ladder_hole
014_overworld
  014-001_room  Interior 1  30x14  walls: cinderblock-painted, drywall-commercial, glass  links: door
  014-002_room  Interior 2  12x8  walls: cage, military-block  links: door
  014-003_room  Interior 3  13x8  walls: military-block  links: door, stairs_up_s1
    014-003-001_room  Tower Cab  12x9  walls: glass  links: stairs_down_n1
  014-004_room  Interior 4  18x13  walls: cinderblock, corrugated  links: door
  014-005_room  Interior 5  17x12  walls: bunker-concrete  links: door
  014-006_room  Interior 6  18x13  walls: cinderblock, corrugated  links: door
015_overworld
  015-001_room  Potting Shed  9x7  walls: stud-plywood  links: door
  015-002_room  Long Greenhouse  18x9  walls: glass-greenhouse  links: door
  015-003_room  Potting Shed  9x7  walls: stud-plywood  links: door
  015-004_room  Interior 4  10x8  walls: glass-greenhouse  links: door
016_overworld
  016-001_room  Walk-up Apartments  12x9  walls: drywall-painted, wallpaper, wallpaper-trellis  links: door
  016-002_room  Interior 2  9x7  walls: concrete-shelled  links: door
  016-003_room  Interior 3  11x8  walls: concrete-scorched  links: door
  016-004_room  Walk-up Apartments  12x9  walls: drywall, drywall-painted, wallpaper, wallpaper-floral  links: door, stairs_down_w1
    016-004-001_room  Basement  12x7  walls: cinderblock, concrete  links: stairs_up_e1
  016-005_room  Walk-up Apartments  12x9  walls: drywall-painted, wallpaper  links: door
  016-006_room  Corner Shop  14x10  walls: concrete, drywall-commercial  links: door
  016-007_room  Office Tower  13x11  walls: concrete, drywall-commercial  links: door
  016-008_room  Walk-up Apartments  14x10  walls: drywall-painted, wallpaper-trellis  links: door
  016-009_room  Hollis Food King  28x20  walls: clinical, corrugated, drywall-commercial  links: door
017_overworld
  017-001_room  Transmitter Hall  17x10  walls: concrete, military-block  links: door
  017-002_room  Studio A  14x11  walls: drywall-commercial  links: door
  017-003_room  Generator Shed  9x7  walls: military-block  links: door
```

## Where each v1 type lives in the v2 YAML

| v1 type | v2 rooms |
|---|---|
| kind:house | 10 rooms: suburbs-house-kitchen, suburbs-house-living, suburbs-house-bedroom, suburbs-house-bathroom, suburbs-house-hall, gotham-city-apartment-kitchen, … |
| kind:trailer | 6 rooms: junkyard-yard-office-living, junkyard-yard-office-kitchen, junkyard-yard-office-bedroom, trailer-park-trailer-living, trailer-park-trailer-kitchen, trailer-park-trailer-bedroom |
| kind:cabin | 3 rooms: ranger-station-hunting-cabin-living, ranger-station-hunting-cabin-bedroom, ranger-station-hunting-cabin-pantry |
| kind:garage | 4 rooms: warehouse-district-garage-bay, warehouse-district-garage-workshop, suburbs-garage-bay, suburbs-garage-workshop |
| kind:storefront | 2 rooms: downtown-storefront-stock, downtown-storefront-retail |
| kind:motel | 4 rooms: downtown-motel-room, downtown-motel-bath, roadside-motel-motel-room, roadside-motel-motel-bath |
| kind:motel-office | 4 rooms: downtown-motel-office-back, downtown-motel-office-lobby, roadside-motel-motel-office-back, roadside-motel-motel-office-lobby |
| kind:cabin-shed | 4 rooms: log-cabin-cabin-living, log-cabin-cabin-bedroom, log-cabin-cabin-pantry, log-cabin-cabin-shed |
| kind:kiosk | 2 rooms: downtown-gas-kiosk-shop, downtown-gas-kiosk-closet |
| kind:farmhouse | 10 rooms: farm-farmhouse-kitchen, farm-farmhouse-living, farm-farmhouse-bedroom, farm-farmhouse-bathroom, farm-farmhouse-hall, abandoned-farm-farmhouse-kitchen, … |
| kind:ranger-station | 3 rooms: ranger-station-station-office, ranger-station-station-bunks, ranger-station-station-storage |
| kind:shanty | 2 rooms: junkyard-shack, trailer-park-shanty |
| kind:diner | 6 rooms: downtown-diner-dining, downtown-diner-kitchen, downtown-diner-freezer, roadside-motel-diner-dining, roadside-motel-diner-kitchen, roadside-motel-diner-freezer |
| kind:greenhouse | 3 rooms: farm-greenhouse-aisle, farm-greenhouse-beds, farm-greenhouse-benches |
| kind:boathouse | 2 rooms: lake-docks-boathouse-slip, lake-docks-boathouse-dock |
| kind:stilt-shack | 1 rooms: lake-docks-stilt-shack |
| kind:church | 3 rooms: stone-ruins-chapel-nave, stone-ruins-chapel, stone-ruins-chapel-vestry |
| kind:haunted-gallery | 1 rooms: graveyard-portrait-gallery |
| kind:haunted-library | 1 rooms: graveyard-library |
| kind:haunted-parlour | 1 rooms: graveyard-parlour |
| kind:haunted-dining | 1 rooms: graveyard-dining-hall |
| kind:haunted-vestry | 1 rooms: graveyard-vestry |
| kind:mausoleum | 1 rooms: graveyard-mausoleum |
| kind:crypt | 4 rooms: graveyard-vesper-family-vault, graveyard-vesper-family-vault-ossuary, stone-ruins-crypt-vault, stone-ruins-crypt-ossuary |
| kind:catacomb | 4 rooms: graveyard-burial-gallery, graveyard-burial-gallery-chamber, graveyard-catacomb-gallery, graveyard-catacomb-chamber |
| kind:barracks | 12 rooms: oil-field-crew-bunkhouse-bunks, oil-field-crew-bunkhouse-office, oil-field-crew-bunkhouse-supply, military-base-dormitory-bunks, military-base-dormitory-office, military-base-dormitory-supply, … |
| kind:mess-hall | 9 rooms: military-base-mess, military-base-mess-kitchen, military-base-mess-pantry, military-barracks-mess-hall-mess, military-barracks-mess-hall-kitchen, military-barracks-mess-hall-pantry, … |
| kind:radio-shack | 2 rooms: radio-tower-comms-hut, military-barracks-radio-shack |
| kind:pump-house | 6 rooms: military-base-generator-room-pump, military-base-generator-room-transformer, radar-domes-generator-room-pump, radar-domes-generator-room-transformer, pump-house-pump-house-pump, pump-house-pump-house-transformer |
| kind:quonset | 1 rooms: military-barracks-quonset |
| kind:gun-shop | 2 rooms: downtown-gun-shop-cage, downtown-gun-shop-showroom |
| kind:auto-shop | 2 rooms: warehouse-district-auto-shop-parts, warehouse-district-auto-shop-bay |
| kind:motor-pool | 2 rooms: motorpool-motor-pool-bays, motorpool-motor-pool-tools |
| kind:police | 4 rooms: downtown-police-lobby, downtown-police-bullpen, downtown-police-armory, downtown-police-cells |
| kind:evidence-room | 2 rooms: downtown-evidence-room-intake, downtown-evidence-room-lockup |
| kind:command | 4 rooms: military-barracks-command-briefing, military-barracks-command-office, military-barracks-command-records, military-barracks-command-co |
| kind:barn | 6 rooms: farm-barn-aisle, farm-barn-stalls, farm-barn-storage, abandoned-farm-barn-aisle, abandoned-farm-barn-stalls, abandoned-farm-barn-storage |
| kind:fire-station | 3 rooms: downtown-fire-station-bay, downtown-fire-station-bunks, downtown-fire-station-kitchen |
| kind:warehouse | 9 rooms: industrial-wasteland-warehouse-floor, industrial-wasteland-warehouse-dock, industrial-wasteland-warehouse-office, warehouse-district-warehouse-floor, warehouse-district-warehouse-dock, warehouse-district-warehouse-office, … |
| kind:factory | 3 rooms: industrial-wasteland-factory-floor, industrial-wasteland-factory-control, industrial-wasteland-factory-lockers |
| kind:infirmary | 6 rooms: military-barracks-infirmary-ward, military-barracks-infirmary-exam, military-barracks-infirmary-isolation, hospital-infirmary-ward, hospital-infirmary-exam, hospital-infirmary-isolation |
| kind:clinic | 6 rooms: hospital-clinic-waiting, hospital-clinic-corridor, hospital-clinic-exam, hospital-clinic-exam2, hospital-clinic-surgery, hospital-clinic-pharmacy |
| kind:morgue | 2 rooms: hospital-morgue, hospital-morgue-cooler |
| kind:armory | 6 rooms: military-base-armory-cage, military-base-armory-issue, military-barracks-armory-cage, military-barracks-armory-issue, radar-domes-armory-cage, radar-domes-armory-issue |
| kind:lab-entrance | 3 rooms: radar-domes-lab-lobby, radar-domes-lab-checkpoint, radar-domes-lab-vault |
| kind:house-2story | 4 rooms: suburbs-two-story-kitchen, suburbs-two-story-living, suburbs-two-story-bathroom, suburbs-two-story-hall |
| kind:house-upstairs | 4 rooms: suburbs-house-upstairs-landing, suburbs-house-upstairs-bedroom, suburbs-house-upstairs-kids, suburbs-house-upstairs-bathroom |
| kind:blast-vestibule | 2 rooms: military-base-bunker-entrance, radar-domes-blast-vestibule |
| kind:power-plant | 5 rooms: nuclear-power-plant-plant-hall, nuclear-power-plant-plant-control, nuclear-power-plant-plant-workshop, nuclear-power-plant-plant-trough, nuclear-power-plant-plant-catwalk |
| kind:lab-records | 4 rooms: military-base-records-room-records, military-base-records-room-vault, radar-domes-records-room-records, radar-domes-records-room-vault |
| kind:lab-servers | 4 rooms: military-base-computer-room-servers, military-base-computer-room-control, radar-domes-computer-room-servers, radar-domes-computer-room-control |
| kind:lab-meeting | 2 rooms: military-base-meeting-room, radar-domes-meeting-room |
| kind:lab-office | 21 rooms: nuclear-power-plant-the-doctors-study-pool, nuclear-power-plant-the-doctors-study-office, nuclear-power-plant-the-doctors-study-break, military-base-offices-pool, military-base-offices-office, military-base-offices-break, … |
| kind:specimen-hall | 4 rooms: military-base-specimen-tank-hall-decon, military-base-specimen-tank-hall-tanks, radar-domes-specimen-tank-hall-decon, radar-domes-specimen-tank-hall-tanks |
| kind:vivisection | 4 rooms: military-base-vivisection-theater, military-base-vivisection-theater-prep, radar-domes-vivisection-theater, radar-domes-vivisection-theater-prep |
| kind:lab-cold-storage | 4 rooms: military-base-cold-storage-cold, military-base-cold-storage-freezer, radar-domes-cold-storage-cold, radar-domes-cold-storage-freezer |
| kind:animal-pens | 4 rooms: military-base-animal-pens-kennel, military-base-animal-pens-pen, radar-domes-animal-pens-kennel, radar-domes-animal-pens-pen |
| kind:growing-nursery | 10 rooms: nuclear-power-plant-brood-nursery-decon, nuclear-power-plant-brood-nursery, military-base-growing-tube-nursery-decon, military-base-growing-tube-nursery, military-base-brood-nursery-decon, military-base-brood-nursery, … |
| kind:barn-loft | 2 rooms: farm-barn-loft, abandoned-farm-barn-loft |
| kind:control-room | 2 rooms: industrial-wasteland-control-room, oil-field-refinery-control-room |
| kind:fire-dorm | 1 rooms: downtown-fire-dorm |
| kind:ruin | 2 rooms: downtown-ruins-ruin-hall, downtown-ruins-ruin-back |
| kind:basement | 12 rooms: farm-basement-storage, farm-basement-utility, farm-basement-stash, abandoned-farm-basement-storage, abandoned-farm-basement-utility, abandoned-farm-basement-stash, … |
| kind:mine-office | 1 rooms: quarry-mines-foreman-office |
| kind:mine-assay | 1 rooms: quarry-mines-assay-office |
| kind:mine-hoist | 1 rooms: quarry-mines-hoist-house |
| kind:mine-change | 1 rooms: quarry-mines-change-house |
| kind:airport-terminal | 4 rooms: airport-terminal-checkin, airport-terminal-baggage, airport-terminal-security, airport-terminal-lounge |
| kind:airport-tower | 2 rooms: military-airfield-ops, airport-control-tower |
| kind:airport-tower-cab | 2 rooms: military-airfield-airport-tower-cab, airport-airport-tower-cab |
| kind:airport-hangar | 4 rooms: military-airfield-hangar-bay, military-airfield-hangar-stores, airport-hangar-bay, airport-hangar-stores |
| kind:airport-shelter | 1 rooms: military-airfield-aircraft-shelter |
| kind:airport-gatehouse | 2 rooms: military-airfield-gatehouse-post, military-airfield-gatehouse-cell |
| kind:botanical-palm-house | 3 rooms: botanical-gardens-palm-house-rotunda, botanical-gardens-palm-house-west-wing, botanical-gardens-palm-house-east-wing |
| kind:botanical-glasshouse | 3 rooms: botanical-gardens-glasshouse-staging, botanical-gardens-glasshouse-beds, botanical-gardens-glasshouse-potting |
| kind:botanical-potting-shed | 1 rooms: botanical-gardens-potting-shed |
| kind:city-supermarket | 6 rooms: downtown-supermarket-storeroom, downtown-supermarket-front, downtown-supermarket-produce, downtown-supermarket-aisles, downtown-supermarket-deli, downtown-supermarket-freezer |
| kind:city-office | 2 rooms: downtown-city-office-stock, downtown-city-office-retail |
| kind:broadcast-transmitter-hall | 2 rooms: radio-tower-transmitter-hall-floor, radio-tower-transmitter-hall-control |
| kind:broadcast-studio | 2 rooms: radio-tower-studio-booth, radio-tower-studio-control |
| kind:broadcast-generator-shed | 1 rooms: radio-tower-generator-shed |
| template:veteran-pristine | 1 rooms: log-cabin-mini-bunker |
| template:veteran-dead | 1 rooms: abandoned-farm-hidden-bunker |
| template:veteran-raided | 1 rooms: suburbs-hidden-bunker |
| template:storm-cellar | 1 rooms: farm-storm-cellar |
| template:sewers | 1 rooms: gotham-city-sewers |
| template:mine | 1 rooms: secret-mineshaft-mine |
| template:mines-adit-timber | 1 rooms: quarry-mines-timber-adit |
| template:mines-adit-concrete | 1 rooms: quarry-mines-concrete-adit |
| template:mines-adit-caved | 1 rooms: quarry-mines-caved-adit |
| template:mines-cave-rock | 1 rooms: quarry-mines-quarry-cave |
| template:desert-cave | 1 rooms: rock-caves-cave |
| template:mines-collar | 1 rooms: quarry-mines-workings |
| template:mines-ground-hatch | 1 rooms: quarry-mines-prospect-raise |
| template:mine-lamp-room | 1 rooms: quarry-mines-lamp-room |
| template:mine-foreman-office | 1 rooms: quarry-mines-foremans-office |
| template:mines-magazine-room | 1 rooms: quarry-mines-powder-magazine |
| template:mine-hoist-room | 1 rooms: quarry-mines-hoist-room |
| template:mine-powder-magazine | 2 rooms: rock-caves-powder-magazine, secret-mineshaft-powder-magazine |
| template:vent-crawl | 1 rooms: military-base-vent-crawl |
| template:storm-drain | 2 rooms: gotham-city-drain-valve-room, gotham-city-storm-drain |
| template:sewer-maintenance | 2 rooms: gotham-city-maintenance-room, gotham-city-maintenance-room-2 |
| template:bell-platform | 1 rooms: stone-ruins-bell-platform |
| template:service-pit | 1 rooms: warehouse-district-service-pit |
| template:rubble-basement | 1 rooms: downtown-ruins-rubble-basement |
| template:root-cellar | 5 rooms: farm-root-cellar, abandoned-farm-root-cellar, log-cabin-root-cellar, ranger-station-root-cellar, ranger-station-root-cellar-2 |
| template:survivor-cache | 2 rooms: junkyard-survivor-cache, trailer-park-survivor-cache |
| network:sewers | 1 rooms: gotham-city-sewers |
| network:sewers-main | 1 rooms: gotham-city-sewers-main |
| network:power-plant-galleries | 1 rooms: nuclear-power-plant-power-plant-galleries |
| network:sludge-galleries | 1 rooms: nuclear-power-plant-sludge-galleries |
| network:bunker-l1 | 2 rooms: military-base-bunker-l1, radar-domes-bunker-l1 |
| network:lab-l2 | 2 rooms: military-base-lab-l2, radar-domes-lab-l2 |
| network:lab-l3 | 2 rooms: military-base-lab-l3, radar-domes-lab-l3 |
| network:boss-lair | 3 rooms: nuclear-power-plant-boss-lair, military-base-boss-lair, radar-domes-boss-lair |
| network:boss-lair-catwalk | 3 rooms: nuclear-power-plant-boss-lair-catwalk, military-base-boss-lair-catwalk, radar-domes-boss-lair-catwalk |
| network:mine | 2 rooms: rock-caves-cave, secret-mineshaft-mine |
| network:vent-crawl | 2 rooms: military-base-vent-crawl, radar-domes-vent-crawl |
| network:mine-deep | 2 rooms: rock-caves-mine-deep, secret-mineshaft-mine-deep |
| network:haunted-church | 1 rooms: graveyard-haunted-church |
| network:haunted-crypt | 1 rooms: graveyard-haunted-crypt |
| network:haunted-catacombs | 1 rooms: graveyard-haunted-catacombs |
| network:the-hollow | 1 rooms: graveyard-the-hollow |
| network:mines-adit | 4 rooms: quarry-mines-timber-adit, quarry-mines-concrete-adit, quarry-mines-caved-adit, quarry-mines-quarry-cave |
| network:mines-raise | 1 rooms: quarry-mines-prospect-raise |
| network:mines-galleries | 1 rooms: quarry-mines-galleries |
| network:mines-workings | 1 rooms: quarry-mines-workings |
| network:mines-flooded | 1 rooms: quarry-mines-flooded |
| network:mines-motherlode | 1 rooms: quarry-mines-motherlode |
