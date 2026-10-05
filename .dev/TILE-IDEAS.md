
## Tile Ideas

> Already have: grass, dirt, gravel, sand, forest floor, water, ground rocks · fir/hemlock/oak/prunus
> trees (+ dead), logs, boulders, 1 shrub · walls, building+door, indoor rooms, fence, sign, containers.
> Below = what's still missing for each area in the plot (woods → road → suburbs → downtown → industrial/
> junkyard → swamp → sewers → hospital → military base → underground lab).

Ground tiles: - /home/ec2-user/workplace/z-day/tools/ground-tile-generator
- [TODO] Pavement roads
  - [x] paved-road (ground: paved-road 2201-, Material.PAVED_ROAD, tools/path-tile-generator; TOWN paths; 45° chamfers on staircases)
  - [x] Cracked/potholed asphalt variants (decay) (paved-road variants: crack, pothole, patch, oil stain)
  - [x] Lane markings: faded yellow center dash, white edge line (N/S + E/W) (LANE_DASH_NS/EW down a 3-wide road's middle, `_LINED` edge set — the line follows the curb round corners; TODO: no 45° dash)
- [x] Concrete sidewalk / curb edge (suburbs, downtown, base), thin (no height needed, could be visual edge though 1-2px) (ground: sidewalk 1121-1140, Material.SIDEWALK overlay; path material in TOWN + DESERT chunks; TODO: curb edge uses the wavy shared template, not a straight lip; TODO: military base doesn't exist yet)
- [x] Dirt road w/ tire ruts (woods → town path) (ground: dirt-road 1141-1160, Material.DIRT_ROAD overlay; every chunk-link opening trail (3 wide, gravel in a desert), Pinewood Trail's trail, half of FOREST paths; art from tools/path-tile-generator: soft earthy edge, broken 2px ruts #1 N/S + #2 E/W laid along the road's heading (`CONFIG.groundVariants.headings`), plain at junctions)
- [x] Dirt footpath (ground: dirt-path 2001-, Material.DIRT_PATH, tools/path-tile-generator; FOREST + FIELD paths)
- [x] Gravel path (ground: gravel-path 2101-, Material.GRAVEL_PATH, tools/path-tile-generator; DESERT paths)
- [x] Railroad (ground: rail-road 2301-, Material.RAIL_ROAD, tools/path-tile-generator; `rooms[].rail` — an L-shaped line across Outskirts East, lib/rail.mjs; track by lib/path-dressing.mjs: straights, sharp + wide turns, switches, crossing, 45°; TODO: no straight↔45° transition piece, no buffer stop at a line's end)
- [x] Dead/brown grass patches (ground: dead-grass 1161-1180, Material.DEAD_GRASS; patches in FIELD + RIVER chunks — Outskirts East, Southern Fields, The Dead Zone) (TODO: military-base outskirts once that area exists)
- [x] Swamp bog/muck ground + swamp water (see swamp idea above) (ground: bog 1181-1200, Material.BOG, animated bubbling variant; swamp-water 1201-1220, Material.SWAMP_WATER, liquid + water colliders, 2 animated variants; new `CONFIG.regionGround`: SWAMP chunks get bog noise patches and draw all their water — and the world map's swamp-side water — as swamp water; TODO: bog has no slow/sink mechanic, it is plain walkable ground)
- [x] Concrete floor, cracked (warehouses, bunkers, parking lots) (ground: concrete-floor 1221-1240, Material.CONCRETE_FLOOR; new `regionGround.floors`: DOWNTOWN compound / pen / door-apron floors roll gravel 0.4, concrete 0.4, dirt 0.2 — Industrial Zone, Factory Grounds, Warehouse District; bunkers (player + hidden veteran) and warehouse interiors use the interior `indoor-rooms-concrete` sheet's floor instead)
- [x] Metal grate / catwalk floor (ground gids 1241-1260, Material.METAL_GRATE; structure-floor roll of Industrial Zone + Factory Grounds via rooms[].floors) (TODO: sewer + lab floors once those areas exist)
- [TODO] Sewer sludge water, brown green (animated, like water-frames)
- [TODO] Lab / hospital floor (dirty checker or white tile, cracked)
- [TODO] Biomass creep ground (purple/red flesh ooze spreading from the base center — the tentacle "infection" zone)
- [TODO] Ground decals (overlay, no collision): blood splatter, oil stain, scorch mark, scattered litter/newspaper, shell casings (indoor: `floor-stains` house decals; `floor-litter` 1721 — straw, mud puddle, splinters, batteries, wrappers, grit — storm cellar, + tin_cans / burnt_paper / cigarette_butts / blanket_scrap — scrap shanty; `cabin-floor-decals` 1841 — bear_skin (3x2), hearth_ash, wood_chips, mud_prints, pine_needles, candle_wax, shell_casings — log cabin, farmhouse mud tracks; `floor-garage` 1901 — oil stains, oil slick, tire marks, drain grate, paint lines — detached garage; `dock-floor-decals` 1781 — rot holes, missing plank, damp rot, wet prints, fish scales/guts, rope, bait, `dock_edge` lip — boathouse; `church-floor-decals` 1861 — red aisle runner 1x3 (+ worn / torn), candle wax, hymnal pages, dust, stained-glass shards, splinters, blood, blood drag, `blood_circle` (2x2) — church; `military-floor-decals` 2441 — painted center line 1x3 / 3x1 (+ worn), boot prints, brass, dog tags, cigarette butts, paperwork, MRE wrappers, playing cards, blood, glass — barracks / military rooms; `storefront-floor-decals` 1583-1592 — rubber `counter_mat` 3x1 (+ worn), shell_casings, loose_ammo, shotgun_shells, ammo_box — gun shop; outdoor overlay still TODO)

Static World Object: - /home/ec2-user/workplace/z-day/tools/object-tile-generator
**Nature**
- [x] Variation of bushes
  - [x] Dense bush, dead/brown bush, thorny bramble (shrubs sheet gids 5602-5607: bush-dense-variation-1/2 = Flora.BUSH, bush-dead-variation-1/2 = Flora.DEAD_BUSH, bramble-variation-1/2 = Flora.BRAMBLE; biome scatter: forest brambles, downtown dead bushes, swamp dead bushes + brambles)
- [x] Tall grass / fern clumps (forest floor filler) (ground-cover sheet 6501-6505: tall-grass-variation-1/2, tall-grass-dry, fern-clump-variation-1/2; walk-through, on ground-decor via ObjectRole.GROUND_COVER; forest = green grass + ferns, town = mostly dry, swamp = dry + ferns)
- [x] Tree stumps (oak/fir/hemlock — only prunus has one) (oak-trees 4783 / fir-trees 5383 / hemlock-trees 5083: oak-stump-small, fir-stump-small, hemlock-stump-small; Flora.STUMP pool, all regions)
- [x] Mossy rock variants (swamp/forest) (boulders 5912-5916: rock-mossy-medium/large-variation-1 + cluster-2-variation-1 = Flora.MOSSY_ROCK in FOREST scatter; rock-mossy-medium/large-variation-2 = Flora.SWAMP_ROCK in SWAMP scatter)
- [x] Cattails / reeds (lake + swamp edges) (ground-cover sheet 6506-6511/6522-6524: cattails-variation-1/2, cattails-dry, reeds-variation-1/2, reeds-dry; new ObjectRole.SHORE on land beside water, all regions, swamp densest)
- [x] Dead swamp tree w/ hanging moss (swamp-trees sheet 6801: swamp-tree-medium-dead, -medium-dead-bleached, -large-dead, -large-dead-bleached; Flora.SWAMP_TREE, DEAD role in Region.SWAMP)
- [x] Mushroom cluster (ground-cover: mushroom-cluster-variation-1/-2 6512-6513 forest floor, mushroom-cluster-swamp 6514 swamp; GROUND_COVER role, Flora.MUSHROOM / SWAMP_MUSHROOM)
- [x] Lily pads (on water) (ground-cover 6515-6520: lily-pad-variation-1/2, lily-pad-small-variation-1, lily-pad-flower-variation-1, lily-pad-cluster-variation-1/2; ObjectRole.FLOATING on open water, forest/town/swamp)
- [x] Puddle (static, walk-through, no collider, visual only) (ground-cover: Flora.PUDDLE, GROUND_COVER role on FULL_DIRT, forest/town/swamp)
  - [x] Single puddle, 3 sizes (small / medium / large) (puddle-small-variation-1 6521, puddle-medium-variation-1 6525, puddle-large-variation-1 6526-6527)
  - [x] Puddle pair, small + medium side by side, slightly overlapping (3 variations) (puddle-pair-variation-1/2/3 6528-6529, 6530-6531, 6533-6534)

**Town / Roads**
- [TODO] Sedan Car (one of these, for each color: red, blue, olive green, gray, white)
  - [TODO] Sedan Car (both vertical/horizontal facing)
  - [TODO] Burnt Sedan Car
  - [TODO] Damaged Sedan Car (broken into) (both vertical/horizontal facing)
- [TODO] Sedan Car (one of these, for each color: red, blue, black, gray, white)
  - [TODO] Sedan Truck (both vertical/horizontal facing)
  - [TODO] Burnt Sedan Truck
  - [TODO] Damaged Sedan Truck (broken into) (both vertical/horizontal facing)
- [TODO] School bus (2 colors for each: Yellow & Rusted color)
  - [TODO] Short bus (4 directions)
  - [TODO] Long bus (4 directions)
- [x] Shipping Container (industrial-props 7101-7148: shipping-container-horizontal-{rust,olive,bluegrey} 3x2, shipping-container-vertical-{rust,olive,bluegrey} 2x3; new generic `CONFIG.props` pass (lib/props.mjs, PropAnchor, Footing.PAVED): flush against compound walls / building side walls in Industrial Zone, Factory Grounds, Warehouse District, 1-3 groups of 1-2 per chunk (8 total))
- [x] Small Lamp post (street-props 7401-7448: lamp-post-small, lamp-post-small-rusted, lamp-post-small-bent; CONFIG.props family `lamp-post-small`, PATH anchor in TOWN + DESERT chunks)
- [x] Garbage bin (can clyindar single tile) (street-props: trash-can-lid-on, trash-can-open, trash-can-knocked-over, trash-can-rusty-lid-on, gids 7404-7407; CONFIG.props family `trash-can`, building south/side walls + paths in town/desert chunks)
- [x] Garbage bin (box shape) (street-props: trash-bin-box-green, trash-bin-box-grey, 1x2, gids 7408/7424, 7409/7425; CONFIG.props family `trash-bin-box`, building south/side walls in town/desert chunks)
- [x] Orange cone (street-props 7410-7412: traffic-cone-standing, traffic-cone-standing-grimy, traffic-cone-tipped; CONFIG.props family `traffic-cone`, rows of 2-4 beside paths in Region.DOWNTOWN chunks)
- [x] 1 tire (3 variations) (junk 7701-7703: tire-single-variation-1..3; CONFIG.props families tire-single-industrial / -swamp / -forest-road)
- [x] Pile of 2 tires (3 variations) (junk 7704-7706: tire-pile-2-variation-1..3; CONFIG.props family tire-pile-2 via new PropAnchor.KIN, a tile from the single tires, <=1 per chunk)
- [x] Pile of 3 tires (3 variations) (junk 7707-7711: tire-pile-3-variation-1..3; props family `tire-pile-3`, KIN beside industrial tires / 2-tire piles, industrial rooms only)
- [x] Telephone pole (no wires, just standalone pole) (street-props 7413/7414 cols, 1x4: telephone-pole-variation-1, telephone-pole-leaning; CONFIG.props telephone-pole-town (path, town/desert) + telephone-pole-trail (rare, forest/field trails))
- [x] Trash bag pile (junk: trash-bag-pile-variation-1..3, gids 7712-7715; family `trash-bag-pile`: KIN of trash-can/trash-bin-box + building south/side wall, town chunks)
- [x] Dumpster, large (alley/warehouse) (street-props: dumpster-green/blue-horizontal/vertical, gids 7415-7429; families dumpster-town (side/south wall) + dumpster-industrial (compound/side wall))
- [x] Wooden road barricade (sawhorse w/ stripes) (barriers 10101-10132: road-barricade-horizontal, road-barricade-vertical, road-barricade-toppled; CONFIG.props family `road-barricade`, beside paths in town/industrial chunks)
- [x] Concrete jersey barrier (N/S + E/W) (barriers 10106-10127: jersey-barrier-horizontal/-vertical/-horizontal-cracked/-vertical-cracked; props families jersey-barrier-street (path) + jersey-barrier-compound, Region.DOWNTOWN)
- [x] Fire hydrant (street-props: fire-hydrant-red 7428, fire-hydrant-yellow 7440; CONFIG.props family `fire-hydrant`, path anchor, town chunks, 0-2 per chunk)
- [x] Mailbox (suburbs) (street-props: mailbox-standing, mailbox-standing-bluegrey, mailbox-leaning, gids 7441/7457, 7444/7460, 7447/7463; family `mailbox`, Residential South, beside the path south of a house, else its front yard)
- [x] Payphone (90s flavor) (street-props: payphone-pole, gids 7448/7464; family `payphone`, town chunks, beside a path or a building side wall, rare: 0-1 per chunk)
- [x] Stop sign / street-name sign (street-props 7449-7452/7465-7468: stop-sign-variation-1, stop-sign-bent, street-name-sign-variation-1, street-name-sign-bent; family `street-sign`, beside paths in town chunks, 1-2 per chunk)
- [x] Bench / bus stop (street-props 7453-7506: bench-horizontal, bench-vertical, bus-stop-shelter 3x3; families `bench` + `bus-stop-shelter`, town chunks, path / building-front, shelter ≤1 per chunk)
- [x] Shopping cart (tipped over variant) (street-props: shopping-cart-upright 7456, shopping-cart-tipped 7458-7459; families shopping-cart-town / -swamp, building fronts + open ground in towns, strays in swamp junk)
- [x] Picket fence (fences: picket-fence-horizontal/-vertical/-corner-*/-broken-*, gids 10401-10408; front-yard fences round houses in Residential South via `picket-fence-yard`, PropAnchor.YARD)
- [x] Readable sign (interactable/signs atlas: sign-wooden, sign-road-metal, sign-trailhead, each + a -side (east/west-facing) turn, all + -highlight; `wooden_sign` instances pick art per area type via `structures.signs.art`)
  - [x] Wooden sign
  - [x] Metal / gray road sign
  - [x] Mini billboard, like a hiking trailhead
- [TODO] Gas pump island (2 pumps on a curb, intact + smashed/tipped) (pairs w/ gas station canopy)
- [TODO] Gas station price sign on a pole (1x3, faded/broken numbers) (pairs w/ gas station)
- [TODO] Ice machine + soda vending machine (1x1 each, against a wall) (pairs w/ motel, gas station kiosk) (soda vending machine done: motel-furniture `vending-machine` 1x2 + smashed twin, 97001-, motel office; ice machine still TODO)
- [TODO] Motel / diner roadside sign on a pole (neon, broken letters, 2x3) (pairs w/ motel, diner)
- [TODO] Newspaper vending box (1x1, few colors) (pairs w/ newsstand, diner, storefronts)
- [x] AC condenser unit, ground-level (1x1, rusty) (street-props: ac-condenser-rusty-variation-1/-2, gids 7469-7470; CONFIG.props family ac-condenser, TOWN/DESERT building side + south walls, 1-2 per chunk) (TODO: no building kinds, so not targeted at homes/storefronts/clinic specifically)
- [TODO] Clothesline w/ hanging rags (2x1 / 1x2) (pairs w/ mobile home, homes)
- [TODO] Propane tank (1x2 horizontal, white/rusty) (pairs w/ mobile home, log cabin, barn)
- [TODO] Satellite dish, ground-pole '90s (1x1) (pairs w/ mobile home, homes)
- [TODO] Basketball hoop on a pole (1x2) (pairs w/ detached garage driveway)
- [TODO] Police cruiser (sedan variant, both facings; + burnt) (pairs w/ police station)
- [TODO] Fire truck wreck (both facings) (pairs w/ fire station bay doors)
- [TODO] Ambulance wreck (both facings) (pairs w/ medical clinic)

**Industrial / Junkyard**
- [x] Oil drum: rusty, toxic-green leaking (single tile, + cluster of 3) (industrial-props 7116 oil-drum-rusty 1x1, 7133-7134/7149-7150 oil-drum-rusty-cluster-3-variation-1 2x2; CONFIG.props families oil-drum-industrial (compound wall / building side / KIN of containers), oil-drum-cluster-industrial (KIN of drums/containers, <=1 per chunk), oil-drum-swamp (KIN of swamp tires/carts, else open); 12 total) (TODO: toxic-green leaking variant)
- [x] Wooden pallet (flat + stacked) (industrial-props: pallet-flat-variation-1..2 7132/7135 walk-through on ground-decor, pallet-stack-variation-1..2 7136/7137; families pallet-stack-industrial / pallet-flat-industrial, industrial chunks, wall + KIN of containers/drums)
- [x] Scrap metal pile (junk: scrap-pile-variation-1..3, gids 7717-7738; families scrap-pile-industrial (KIN of tires/drums, compounds, industrial rooms) + scrap-pile-swamp) (TODO: no junkyard room / boss arena exists yet — place around it once it does)
- [TODO] Crushed car stack
- [x] Chain-link fence w/ gate gap
- [x] Electrical transformer box + caged substation fence w/ "HIGH VOLTAGE" sign (industrial-props: transformer-box-olive 7138 / transformer-box-rusted 7140 2x2, substation-caged 7151 3x3; CONFIG.props families transformer-box-industrial + substation-industrial, industrial rooms, <=1 each per chunk) (TODO: pair with pump house / substation building once it exists; sign is iconography only, no legible text)
  - [x] Pad-mount transformer box, standalone (olive + rusted grey)
  - [x] Caged substation: transformer inside a chain-link cage, "HIGH VOLTAGE" warning sign on the south fence
- [TODO] Above-ground pipe run (straight, corner, valve wheel; rusty, green sludge drip variant — the sludge pipeline to the boss lair) (pairs w/ pump house)
- [DONE] Engine block on the ground + jerry can (1x1 each) (pairs w/ auto repair shop, motor pool garage) (garage-props `gas-can` + `engine-block`)
- [TODO] Car on a jack / up on blocks, no wheels (both facings) (pairs w/ auto repair shop open bay) (vertical facing done: garage-props `car-on-blocks-vertical` 2x3 + `-stripped-vertical`, detached garage; horizontal still TODO) (auto repair shop open bay done: garage-props `car-on-lift-vertical` 3x3 two-post lift + `-stripped-vertical` / `lift-empty-vertical`, `CONFIG.furnitureSets['auto-shop']`)

**Military Base**
- [x] Sandbag wall (straight, corner, end cap) (military 10701-10710: sandbag-wall-horizontal, sandbag-wall-vertical, sandbag-wall-corner-ne/-nw/-se/-sw, sandbag-wall-end-west/-east/-north/-south; CONFIG.props family `sandbag-emplacement` — line/L/U runs facing a path via the `emplacement` block, one per chunk in The Dead Zone, Outskirts East, Factory Grounds) (TODO: military base placement once that room exists)
- [x] Concertina / barbed wire coil (military 10711-10714/10729: concertina-wire-horizontal (2x1), concertina-wire-vertical (1x2), concertina-wire-single; CONFIG.props families `concertina-wire-kin` (KIN of sandbag-emplacement, 1-2 coils) and `concertina-wire-run` (2-3 piece east-west run beside a path), The Dead Zone, Outskirts East, Factory Grounds) (TODO: military base placement once that room exists; north-south runs need kin to grow south beside a N-S road)
- [TODO] Military truck / Humvee (olive drab, both facings; + burnt) (first Humvee art rejected and removed 2026-10-04 — redo the models before importing)
- [x] Tank (static wreck) (military 10717-10780: tank-wreck-horizontal / -burnt-horizontal 4x3, tank-wreck-vertical / -burnt-vertical 3x4; CONFIG.props family `tank-wreck` — 0-1 per chunk on open ground or beside a path, The Dead Zone, Outskirts East, Factory Grounds) (TODO: military base placement once that room exists)
- [x] Guard tower (multi-tile) (military: guard-tower-wooden 3x5, gids 10765-10831; family `guard-tower`, KIN of sandbag-emplacement / compound, checkpoint chunks 002/006/010, very rare)
- [x] Army tent (olive, multi-tile) (military: army-tent-horizontal 3x2, army-tent-vertical 2x3, army-tent-collapsed-horizontal 3x2, gids in 10744-10802; family `army-tent`, 0-1 per checkpoint chunk 002/006/010, KIN of sandbags else open ground) (TODO: military base placement once a base room exists)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Ammo crate / supply crate stack (static decor; lootable one is a container)
  - [x] Lootable versions: ammo_crate_stack (crowbar chest) + supply_crate_stack (smash), 3 variations x 4 facings each, loot-containers atlas; `MILITARY_CONTAINERS` on the shelled chunks (Outskirts East, Factory Grounds, The Dead Zone) (military: ammo-crate-single, supply-crate-stack-small, supply-crate-stack-wide, supply-crate-stack-large; staging: tools/object-tile-generator/output/staging/ammo-crate.sheet.yaml)
- [TODO] Searchlight
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Warning sign: "RESTRICTED AREA" / radiation trefoil (military: warning-sign-restricted-variation-1, warning-sign-radiation-variation-1; staging: tools/object-tile-generator/output/staging/warning-sign.sheet.yaml)
- [TODO] Boom gate / gate arm, red-white striped (horizontal 3x1 + vertical 1x3; raised + lowered + snapped) (pairs w/ guard shack)
- [TODO] Flagpole w/ tattered US flag (1x3) (pairs w/ barracks, police station, fire station)
- [TODO] Radio antenna mast / lattice stub (1x3, ≤3 tall) (pairs w/ radio shack)
- [TODO] Blast-door warning stripes floor decal (yellow/black hazard, walk-through) (pairs w/ blast-door bunker, lab surface entrance)

**Woods / Swamp (building-adjacent)**
- [x] Firewood stack + chopping block w/ axe (woods-props: firewood-stack-horizontal 15101 2x1, chopping-block-axe 15103 1x1; CONFIG.props families firewood-forest (building side/south or open, forest rooms, 0-1/chunk) + chopping-block-forest (KIN of firewood)) (indoor firewood pile done: cabin-furniture `firewood-pile` 1x1 beside the log cabin's wood stove) (indoor reuse: the cabin side shed's `shed` zone places both, `CONFIG.furnitureSets.cabin.zones.shed`) (hanging saws/axe tool board done: cabin-furniture `tool-rack-saws-horizontal` 93026-93027 2x1 + `tool-rack-saws-empty-horizontal` 93028-93029 picked-over twin, against the cabin side shed's wall) (log cabin + ranger station interiors exist; ranger storage reuses cabin firewood-pile)
- [x] Burn barrel / campfire ring, smoldering (junk 7716/7723-7725: burn-barrel-variation-1..2, campfire-ring-variation-1..2, 1x1; CONFIG.props families `burn-barrel-industrial` / `-town` / `-swamp` (0-1 per chunk, KIN of scrap piles / oil drums / trash bags, else building side / compound / open) and `campfire-ring-wild` (0-1 per chunk, open dirt/grass or by a trail, Outskirts, Pinewood Trail, Southern Fields)) (survivor scrap shanty pairing done: shanty-props `burn-barrel-lit` / `burn-barrel-cold` 89001-89002, static glow, `CONFIG.furnitureSets.shanty`) (TODO: animated `smolder` flicker on top)
- [TODO] Tarp lean-to / clothesline of rags (2x2) (pairs w/ survivor scrap shanty)
- [TODO] Wooden dock / pier planks (straight + end, N/S + E/W, broken-plank variant) (pairs w/ boathouse)
- [x] Rowboat (beached, half-sunk, flipped) (woods-props: rowboat-beached-horizontal 15104 / rowboat-flipped-horizontal 15108 4x2, rowboat-half-sunk-horizontal 15112 3x2 on water; families rowboat-shore + rowboat-sunk via PropAnchor.WATER_EDGE, forest + swamp rooms) (boathouse: moored / swamped afloat in the slip, `dock-props` 91001 / 91005, + half-sunk; TODO: vertical facings)

**Farm**
- [TODO] Hay bales (round + square, single + stack) (pairs w/ barn)
- [TODO] Water trough (2x1, rusty) (pairs w/ barn)
- [TODO] Rusted tractor wreck (both facings) (pairs w/ barn)
- [TODO] Scarecrow (1x2) (pairs w/ greenhouse, farm plots)
- [TODO] Crop rows, dead + growing (ground overlay; ties to the "build farms" idea) (pairs w/ greenhouse, barn) (indoor object version done: farmhouse-furniture raised planter beds 1x3 `planter-row-growing-vertical` / `-dead` / `-overgrown` / `-smashed`, plus greenhouse potting benches, seed shelf, watering cans, clay pots, placed by `CONFIG.furnitureSets.greenhouse`; outdoor ground-overlay crop rows still TODO)

**Cemetery / Church**
- [TODO] Gravestones (3-4 shapes: rounded, cross, broken, tipped) (pairs w/ church, mausoleum)
- [TODO] Wrought-iron fence + gate (straight, corner, broken) (pairs w/ cemetery around church, mausoleum)
- [x] Church interior props (church-props sheet 99501-: pews long 4x1 / short 3x1 + broken / overturned, altar 3x2 + desecrated, pulpit 1x2 + smashed, brass floor candelabra 1x2 lit + toppled, floor-candle cluster 1x1, pipe organ 3x2 + smashed, vestment wardrobe 1x2 + ransacked; `CONFIG.furnitureSets.church`; candelabra / floor candles generic for the mausoleum)
- [TODO] Open grave / dirt mound (2x1) (pairs w/ cemetery)

**Underground Lab / Infection**
- [TODO] Tentacle growth bursting from ground (small/medium/large; static, maybe idle wobble)
- [TODO] Tentacle growth through wall (wall overlay)
- [TODO] Ooze puddle / pustule cluster
- [TODO] Specimen tank (glass tube w/ zombie inside; intact + shattered)
- [TODO] Radioactive barrel (glowing green — pairs w/ sludge + chem-suit gate)

**Indoor furniture** (houses, stores, hospital, bunkers)
- [x] Store shelves (stocked / empty / knocked over) (bunker steel-shelving version done: bunker-props `prepper-shelf-stocked` / `-sparse` / `-empty` 2x2, `prepper-shelf-toppled-horizontal` 2x1, hidden veteran bunkers; root-cellar preserve-jar shelves done: cellar-props `preserve-shelf-full` / `-sparse` 2x2, `preserve-shelf-vertical` 1x2; cabin pantry shelf done: cabin-furniture `pantry-shelf` 1x1 + `pantry-shelf-looted`, burlap `grain-sacks`; retail store shelf runs done: retail-props sheet 95001- `shelf-run-stocked-horizontal` / `-sparse` / `-empty` 3x2 gondolas + `shelf-run-toppled-horizontal` 3x1, per-shop `medicine-shelf-run-horizontal` / `liquor-shelf-run-horizontal`, wall shelves `vhs-wall-rack` / `pill-shelf` / `bottle-shelf` 2x2 (+ looted / smashed), checkout counter + register 3x1 (+ looted), pharmacy counter, drink cooler (+ broken), placed by `CONFIG.furnitureSets.storefront`, generic storefront interior; gas station kiosk done: retail-props `snack-shelf-run-horizontal` 3x2 (+ looted), `motor-oil-rack` 1x2 (+ looted), `coffee-station` 1x1 (+ ransacked), `CONFIG.furnitureSets.kiosk`) (TODO: vertical gondola runs)
  - [x] Shop storage / stockroom shelving (back-room metal racks of boxed stock; a lootable variant would be a container type) (garage metal racks done: garage-props `shelving-rack-stocked` / `-sparse` 2x2, vertical, `-toppled-horizontal`; storefront stock room done: retail-props `stock-rack-stocked` / `-sparse` / `-empty` 2x2 pallet racks, `box-stack` 1x1, `box-pallet-horizontal` 2x1, stock `containerTypes` cartons / steel boxes / crates) (TODO: lootable rack container type)
- [x] Bed, sleeping bag, bunk bed (ties into sleep idea) (bunk bed done: station-furniture `bunk-bed-vertical` 1x2 + `bunk-bed-stripped-vertical`, 96009, ranger station bunk room; sleeping bag done: bunker-props sheet `sleeping-bag-vertical`, 15401; army cot done: `cot-vertical` / `cot-bare-vertical` 1x2, hidden veteran bunkers, reused by the stilt shack; double bed done: house-furniture `double-bed-vertical` 2x2 + `double-bed-ransacked-vertical`, nightstand, dresser, single-story house; narrow twin bed done: trailer-furniture `narrow-bed-vertical` 1x2 + `narrow-bed-ransacked-vertical`, trailer interior; pine single bed done: cabin-furniture `single-bed-vertical` 1x2 + `single-bed-ransacked-vertical`, log cabin; torn sleeping bag done: shanty-props `sleeping-bag-torn-vertical` 1x2, scrap shanty; motel room reuses the house double bed + nightstand; barracks bunk rows done: station-furniture `bunk-bed-head-south-vertical` (+ stripped) for south-wall rows, `footlocker` 1x1 (+ rifled) at each bunk's end, `CONFIG.furnitureSets.barracks`)
- [x] Desk, chair, table (+ overturned) (trailer fold-down table done: trailer-furniture `fold-down-table-horizontal` 2x1 + `fold-down-table-collapsed-horizontal`; chair + free-standing table done: cabin-furniture `wood-chair` 1x1, `wood-table-horizontal` 2x1, `table-chairs` 2x2 + `table-chairs-overturned`, log cabin; big farmhouse table done: farmhouse-furniture `farmhouse-table-horizontal` 3x2 + `farmhouse-table-overturned-horizontal`, farmhouse; desks done: station-furniture ranger radio / logbook desks 2x1 (+ ransacked), `co-desk-horizontal` 2x1 steel officer's desk (+ ransacked), `folding-chair-steel` 1x1 (+ knocked over), barracks CO office; police bullpen desk + CRT terminal `bullpen-desk-terminal-horizontal` 2x1 (+ ransacked) / swivel `office-chair` (+ toppled, facing-north), police-props, police station)
- [x] Couch, CRT TV (+ TV wall for the cut-scene reference) (house-furniture sheet 15601-: `couch-horizontal` 3x1, `crt-tv-stand-horizontal` 2x1, `coffee-table-horizontal`, ransacked `couch-overturned-horizontal` / `crt-tv-stand-empty-horizontal` / `crt-tv-smashed`; placed per zone by `CONFIG.furnitureSets.house`, lib/furniture.mjs, single-story house; box TV on a cabinet: trailer-furniture `counter-box-tv-horizontal` 2x1 + `counter-box-tv-smashed-horizontal`, trailer interior; TV on a dresser: motel-furniture 2x1 + ransacked twin, motel room) (TODO: dedicated TV wall for the cut-scene reference)
- [x] Kitchen counter, fridge, stove (house-furniture sheet: `kitchen-counter-horizontal`, `kitchen-counter-sink-horizontal`, `fridge`, `fridge-open-broken` 2x1, `fridge-overturned`, `stove`; kitchen zone of `CONFIG.furnitureSets.house`; trailer kitchenette: trailer-furniture `mini-fridge` / `mini-fridge-open` 1x1, `kitchenette-counter-horizontal` 2x1 hot-plate counter, `CONFIG.furnitureSets.trailer`; diner kitchen line: diner-props `flat-top-grill-horizontal` 2x1 / `fryer` 1x1 / `prep-table-horizontal` 2x1 (+ wrecked/ransacked) + walk-in `freezer-shelf` 2x2 / `freezer-shelf-vertical` 1x2 (+ looted), `CONFIG.furnitureSets.diner`) (TODO: not lootable yet)
- [x] Filing cabinet, metal locker (metal filing cabinet + gun locker done: station-furniture `filing-cabinet-metal` 1x1 (+ ransacked) / `gun-locker` 1x2 (+ open), 96011 / 96013, ranger station; plastic storage cabinet done: trailer-furniture `plastic-cabinet` 1x1 + `plastic-cabinet-ransacked`, trailer bedroom; wooden cupboard done: cabin-furniture `wood-cabinet` 1x1 + `wood-cabinet-ransacked`, log cabin; tall oak vestment wardrobe done: church-props `vestry-wardrobe` 1x2 + `vestry-wardrobe-ransacked`, church vestry; steel wall lockers done: station-furniture `wall-locker` 1x2 / `wall-locker-bank` 2x2 (+ doors wrenched open), olive `arms-rack` 2x2 emptied (+ one rifle left), `flag-stand` 1x2 (+ knocked over), barracks; gun safe done: retail-props `gun-safe` 1x2 + `gun-safe-open`, gun shop cage)
  - [TODO] Tall cabinets as lootable containers: 1x2-cell objects standing against a wall, art fills about the lower 1.5 cells (not a full cube); need north-wall placement indoors, which `containers.mjs` currently forbids outside (no container against a building's north wall)
- [TODO] Bookshelf
  - [TODO] Indoor bookshelves / cabinets against a wall, ~1.5 cells tall: 1x2-cell object, art in the lower ~1.5 cells; needs indoor north-wall placement (see tall cabinets above)
- [TODO] Wall calendar ("Day 20" intro), posters/research diagrams, blood symbols on wall (plot clues) (calendar, blood symbol, wall map, generic poster done as wall decor in tools/interior-wall-generator — north runs, partitions, mass faces; pinned by map gen's lore pins: the bunker's calendar, Residential South's blood mark; the hidden veteran bunkers' `checklist`, `tally_marks`, `last_words`, `bare_outline`, `empty_brackets` via `CONFIG.bunkerTemplates[*].lore`. military `propaganda_poster` / `propaganda_poster_torn` + `duty_roster` decor done (barracks, firstgid+374..381). Research diagrams / zombie-design posters still TODO)
- [TODO] Hospital bed, gurney, IV stand
- [TODO] Lab table w/ beakers, computer terminal (CRT), server rack (CRT terminal on a desk done: police-props `bullpen-desk-terminal-horizontal`, police station; lab table / server rack still TODO)
- [x] Cardboard box pile (lootable, smash: cardboard_box_pile, 4 facings, loot-containers atlas; building side/south walls + interiors; sfx cardboard-break)
- [x] Corpse / skeleton remains (2-3 poses — gothic tone, no gameplay) (bunker-props sheet: `cot-skeleton-vertical` 1x2 laid out on a cot under a blanket, `skeleton-slumped` 1x1 sat against a wall; placed by the hidden veteran bunkers' `CONFIG.bunkerTemplates` furniture) (TODO: a floor-sprawled pose for crypts / vents)

Interactable World Object: - /home/ec2-user/workplace/z-day/tools/object-tile-generator
- [TODO] Ladder down hole ground tile
- [x] Ladder up wall tile (interactable/bunker-hatch atlas: bunker-ladder-up; `bunker_ladder` InteractableType — walked into, the bunker room's exit at the end of its door slot) (wooden `cellar_ladder` variant: interactable/cellar-hatch atlas `cellar-ladder-up`, storm cellar + root cellar) (TODO: other rooms' ladders, e.g. sewer shafts, once those rooms exist)
- [TODO] Sewer hole ground tile
- [x] Bunker hatch (player's starting bunker exit) (interactable/bunker-hatch atlas: bunker-hatch-closed / -open, models/bunker-hatch/ in tools/object-tile-generator; `bunker_hatch` InteractableType — opened by hand, walked over, the open shaft is the way down; placed by map gen's `CONFIG.bunkers` / `placeBunker`) (the way back out is the `bunker_ladder`, see Ladder up wall tile) (reused as-is by the hidden veteran bunkers, `CONFIG.bunkerTemplates`, chunks 3 + 7) (wooden slanted-door `cellar_hatch` variant: interactable/cellar-hatch atlas `cellar-hatch-closed` / `-open`, models/cellar-hatch/; storm cellar, chunk 6, and root cellar, chunk 1, via template `hatchType`)
- [TODO] Generator (broken → repaired, for repair idea)
- [x] Loot container art (replace the grayscale placeholders; atlas `loot-containers`, models/loot-containers/; in-reach highlight is now a runtime outline, no baked frames)
  - [x] wooden crate, metal crate, metal box: closed / open, 4 facings (south north east west) (TODO: open-north on metal crate / metal box reads almost closed)
  - [x] wooden barrel, metal barrel: closed / open, 1 facing (round)
  - [x] per-facing `sprites` override from each placement's `normal` (containers.mjs `FACED_FRAMES`)
- [x] Toolbox (new lootable container type: small red-rust steel toolbox, garages / workshops / pickup beds; tools and crafting loot) (toolbox, chest opened by hand, 4 facings; compounds, building sides, interiors; sfx toolbox-open/close) (TODO: pickup beds once vehicles exist)
