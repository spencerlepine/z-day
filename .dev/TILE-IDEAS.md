
## Tile Ideas

> Already have: grass, dirt, gravel, sand, forest floor, water, ground rocks · fir/hemlock/oak/prunus
> trees (+ dead), logs, boulders, 1 shrub · walls, building+door, indoor rooms, fence, sign, containers.
> Below = what's still missing for each area in the plot (woods → road → suburbs → downtown → industrial/
> junkyard → swamp → sewers → hospital → military base → underground lab).

Ground tiles: - /home/ec2-user/workplace/z-day/tools/ground-tile-generator
- [TODO] Pavement roads
  - [TODO] Cracked/potholed asphalt variants (decay)
  - [TODO] Lane markings: faded yellow center dash, white edge line (N/S + E/W)
- [x] Concrete sidewalk / curb edge (suburbs, downtown, base), thin (no height needed, could be visual edge though 1-2px) (ground: sidewalk 1121-1140, Material.SIDEWALK overlay; path material in TOWN + DESERT chunks; TODO: curb edge uses the wavy shared template, not a straight lip; TODO: military base doesn't exist yet)
- [x] Dirt road w/ tire ruts (woods → town path) (ground: dirt-road 1141-1160, Material.DIRT_ROAD overlay; every chunk-link opening trail (3 wide, gravel in a desert), Pinewood Trail's trail, half of FOREST paths; TODO: rut variants pick N/S or E/W at random, not along the road's heading)
- [x] Dead/brown grass patches (ground: dead-grass 1161-1180, Material.DEAD_GRASS; patches in FIELD + RIVER chunks — Outskirts East, Southern Fields, The Dead Zone) (TODO: military-base outskirts once that area exists)
- [x] Swamp bog/muck ground + swamp water (see swamp idea above) (ground: bog 1181-1200, Material.BOG, animated bubbling variant; swamp-water 1201-1220, Material.SWAMP_WATER, liquid + water colliders, 2 animated variants; new `CONFIG.regionGround`: SWAMP chunks get bog noise patches and draw all their water — and the world map's swamp-side water — as swamp water; TODO: bog has no slow/sink mechanic, it is plain walkable ground)
- [x] Concrete floor, cracked (warehouses, bunkers, parking lots) (ground: concrete-floor 1221-1240, Material.CONCRETE_FLOOR; new `regionGround.floors`: DOWNTOWN compound / pen / door-apron floors roll gravel 0.4, concrete 0.4, dirt 0.2 — Industrial Zone, Factory Grounds, Warehouse District; TODO: bunkers + warehouse interiors once those exist, interiors use their own floor sheet)
- [x] Metal grate / catwalk floor (ground gids 1241-1260, Material.METAL_GRATE; structure-floor roll of Industrial Zone + Factory Grounds via rooms[].floors) (TODO: sewer + lab floors once those areas exist)
- [TODO] Sewer sludge water, brown green (animated, like water-frames)
- [TODO] Lab / hospital floor (dirty checker or white tile, cracked)
- [TODO] Biomass creep ground (purple/red flesh ooze spreading from the base center — the tentacle "infection" zone)
- [TODO] Ground decals (overlay, no collision): blood splatter, oil stain, scorch mark, scattered litter/newspaper, shell casings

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

**Town / Roads**
- [TODO] Building roof(s)
- [TODO] Stair N/S
- [TODO] Stair E/W
- [TODO] Sedan Car (one of these, for each color: red, blue, olive green, gray, white)
  - [TODO] Sedan Car (both vertical/horizontal facing)
  - [TODO] Burnt Sedan Car
  - [TODO] Damaged Sedan Car (broken into) (both vertical/horizontal facing)
- [TODO] Sedan Car (one of these, for each color: red, blue, black, gray, white)
  - [TODO] Sedan Truck (both vertical/horizontal facing)
  - [TODO] Burnt Sedan Truck
  - [TODO] Damaged Sedan Truck (broken into) (both vertical/horizontal facing)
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
- [TODO] Boarded-up window (wall overlay — sells the "survivors were here" feel)

**Industrial / Junkyard**
- [x] Oil drum: rusty, toxic-green leaking (single tile, + cluster of 3) (industrial-props 7116 oil-drum-rusty 1x1, 7133-7134/7149-7150 oil-drum-rusty-cluster-3-variation-1 2x2; CONFIG.props families oil-drum-industrial (compound wall / building side / KIN of containers), oil-drum-cluster-industrial (KIN of drums/containers, <=1 per chunk), oil-drum-swamp (KIN of swamp tires/carts, else open); 12 total) (TODO: toxic-green leaking variant)
- [x] Wooden pallet (flat + stacked) (industrial-props: pallet-flat-variation-1..2 7132/7135 walk-through on ground-decor, pallet-stack-variation-1..2 7136/7137; families pallet-stack-industrial / pallet-flat-industrial, industrial chunks, wall + KIN of containers/drums)
- [x] Scrap metal pile (junk: scrap-pile-variation-1..3, gids 7717-7738; families scrap-pile-industrial (KIN of tires/drums, compounds, industrial rooms) + scrap-pile-swamp) (TODO: no junkyard room / boss arena exists yet — place around it once it does)
- [TODO] Crushed car stack
- [TODO] Chain-link fence w/ gate gap

**Military Base**
- [x] Sandbag wall (straight, corner, end cap) (military 10701-10710: sandbag-wall-horizontal, sandbag-wall-vertical, sandbag-wall-corner-ne/-nw/-se/-sw, sandbag-wall-end-west/-east/-north/-south; CONFIG.props family `sandbag-emplacement` — line/L/U runs facing a path via the `emplacement` block, one per chunk in The Dead Zone, Outskirts East, Factory Grounds) (TODO: military base placement once that room exists)
- [x] Concertina / barbed wire coil (military 10711-10714/10729: concertina-wire-horizontal (2x1), concertina-wire-vertical (1x2), concertina-wire-single; CONFIG.props families `concertina-wire-kin` (KIN of sandbag-emplacement, 1-2 coils) and `concertina-wire-run` (2-3 piece east-west run beside a path), The Dead Zone, Outskirts East, Factory Grounds) (TODO: military base placement once that room exists; north-south runs need kin to grow south beside a N-S road)
- [TODO] Military truck / Humvee (olive drab, both facings; + burnt) (first Humvee art rejected and removed 2026-10-04 — redo the models before importing)
- [x] Tank (static wreck) (military 10717-10780: tank-wreck-horizontal / -burnt-horizontal 4x3, tank-wreck-vertical / -burnt-vertical 3x4; CONFIG.props family `tank-wreck` — 0-1 per chunk on open ground or beside a path, The Dead Zone, Outskirts East, Factory Grounds) (TODO: military base placement once that room exists)
- [x] Guard tower (multi-tile) (military: guard-tower-wooden 3x5, gids 10765-10831; family `guard-tower`, KIN of sandbag-emplacement / compound, checkpoint chunks 002/006/010, very rare)
- [x] Army tent (olive, multi-tile) (military: army-tent-horizontal 3x2, army-tent-vertical 2x3, army-tent-collapsed-horizontal 3x2, gids in 10744-10802; family `army-tent`, 0-1 per checkpoint chunk 002/006/010, KIN of sandbags else open ground) (TODO: military base placement once a base room exists)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Ammo crate / supply crate stack (static decor; lootable one is a container) (military: ammo-crate-single, supply-crate-stack-small, supply-crate-stack-wide, supply-crate-stack-large; staging: tools/object-tile-generator/output/staging/ammo-crate.sheet.yaml)
- [TODO] Searchlight
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Warning sign: "RESTRICTED AREA" / radiation trefoil (military: warning-sign-restricted-variation-1, warning-sign-radiation-variation-1; staging: tools/object-tile-generator/output/staging/warning-sign.sheet.yaml)

**Underground Lab / Infection**
- [TODO] Tentacle growth bursting from ground (small/medium/large; static, maybe idle wobble)
- [TODO] Tentacle growth through wall (wall overlay)
- [TODO] Ooze puddle / pustule cluster
- [TODO] Specimen tank (glass tube w/ zombie inside; intact + shattered)
- [TODO] Radioactive barrel (glowing green — pairs w/ sludge + chem-suit gate)

**Indoor furniture** (houses, stores, hospital, bunkers)
- [TODO] Store shelves (stocked / empty / knocked over)
- [TODO] Bed, sleeping bag, bunk bed (ties into sleep idea)
- [TODO] Desk, chair, table (+ overturned)
- [TODO] Couch, CRT TV (+ TV wall for the cut-scene reference)
- [TODO] Kitchen counter, fridge, stove
- [TODO] Filing cabinet, metal locker
- [TODO] Bookshelf
- [TODO] Wall calendar ("Day 20" intro), posters/research diagrams, blood symbols on wall (plot clues)
- [TODO] Hospital bed, gurney, IV stand
- [TODO] Lab table w/ beakers, computer terminal (CRT), server rack
- [TODO] Cardboard box pile
- [TODO] Corpse / skeleton remains (2-3 poses — gothic tone, no gameplay)

Interactable World Object: - /home/ec2-user/workplace/z-day/tools/object-tile-generator
- [TODO] Ladder down hole ground tile
- [TODO] Ladder up wall tile
- [TODO] Sewer hole ground tile
- [TODO] Bunker hatch (player's starting bunker exit)
- [TODO] Generator (broken → repaired, for repair idea)
