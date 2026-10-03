
## Tile Ideas

> Already have: grass, dirt, gravel, sand, forest floor, water, ground rocks · fir/hemlock/oak/prunus
> trees (+ dead), logs, boulders, 1 shrub · walls, building+door, indoor rooms, fence, sign, containers.
> Below = what's still missing for each area in the plot (woods → road → suburbs → downtown → industrial/
> junkyard → swamp → sewers → hospital → military base → underground lab).

Ground tiles: - /home/ec2-user/workplace/z-day/tools/generate-ground-tiles
- [TODO] Pavement roads
  - [TODO] Cracked/potholed asphalt variants (decay)
  - [TODO] Lane markings: faded yellow center dash, white edge line (N/S + E/W)
- Concrete sidewalk / curb edge (suburbs, downtown, base), thin (no height needed, could be visual edge though 1-2px) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (staged: sidewalk; TODO: curb edge uses the wavy shared template, not a straight lip)
- Dirt road w/ tire ruts (woods → town path) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (staged: dirt-road)
- Dead/brown grass patches (decay, base outskirts) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (staged: dead-grass)
- Swamp bog/muck ground + swamp water (see swamp idea above) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (staged: bog + swamp-water, both animated)
- Concrete floor, cracked (warehouses, bunkers, parking lots) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (staged: concrete-floor)
- Metal grate / catwalk floor (sewer, lab, industrial) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (staged: metal-grate)
- [TODO] Sewer sludge water, brown green (animated, like water-frames)
- [TODO] Lab / hospital floor (dirty checker or white tile, cracked)
- [TODO] Biomass creep ground (purple/red flesh ooze spreading from the base center — the tentacle "infection" zone)
- [TODO] Ground decals (overlay, no collision): blood splatter, oil stain, scorch mark, scattered litter/newspaper, shell casings

Static World Object: - /home/ec2-user/workplace/z-day/tools/object-tile-generator
**Nature**
- Variation of bushes
  - Dense bush, dead/brown bush, thorny bramble [STATUS: SPRITE_CREATED, NEED TO IMPORT] (bush-dense-variation-1/2, bush-dead-variation-1/2, bramble-variation-1/2, output/pending/bush-variants/)
- Tall grass / fern clumps (forest floor filler) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (tall-grass-variation-1, tall-grass-variation-2, tall-grass-dry, fern-clump-variation-1, fern-clump-variation-2, output/pending/tall-grass-ferns/)
- Tree stumps (oak/fir/hemlock — only prunus has one) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (oak-stump-small, fir-stump-small, hemlock-stump-small, output/pending/tree-stumps/)
- Mossy rock variants (swamp/forest) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (rock-mossy-medium-variation-1, rock-mossy-medium-variation-2, rock-mossy-large-variation-1, rock-mossy-large-variation-2, rock-mossy-cluster-2-variation-1, output/pending/mossy-rocks/)
- Cattails / reeds (lake + swamp edges) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (cattails-variation-1, cattails-variation-2, cattails-dry, reeds-variation-1, reeds-variation-2, reeds-dry, output/pending/cattails-reeds/)
- Dead swamp tree w/ hanging moss [STATUS: SPRITE_CREATED, NEED TO IMPORT] (swamp-tree-medium-dead, swamp-tree-medium-dead-bleached, swamp-tree-large-dead, swamp-tree-large-dead-bleached, output/pending/swamp-dead-trees/)
- Mushroom cluster (forest floor, swamp) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (mushroom-cluster-variation-1, mushroom-cluster-variation-2, mushroom-cluster-swamp, output/pending/mushroom-clusters/)
- Lily pads (on water) [STATUS: SPRITE_CREATED, NEED TO IMPORT] (lily-pad-variation-1, lily-pad-variation-2, lily-pad-small-variation-1, lily-pad-flower-variation-1, lily-pad-cluster-variation-1, lily-pad-cluster-variation-2, output/pending/lily-pads/)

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
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Shipping Container (industrial-props: shipping-container-horizontal-rust, shipping-container-horizontal-olive, shipping-container-horizontal-bluegrey, shipping-container-vertical-rust, shipping-container-vertical-olive, shipping-container-vertical-bluegrey; staging: tools/object-tile-generator/output/staging/shipping-container.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Small Lamp post (street-props: lamp-post-small, lamp-post-small-rusted, lamp-post-small-bent; staging: tools/object-tile-generator/output/staging/lamp-post.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Garbage bin (can clyindar single tile) (street-props: trash-can-lid-on, trash-can-open, trash-can-knocked-over, trash-can-rusty-lid-on; staging: tools/object-tile-generator/output/staging/trash-can.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Garbage bin (box shape) (street-props: trash-bin-box-green, trash-bin-box-grey; staging: tools/object-tile-generator/output/staging/trash-bin-box.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Orange cone (street-props: traffic-cone-standing, traffic-cone-standing-grimy, traffic-cone-tipped; staging: tools/object-tile-generator/output/staging/traffic-cone.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] 1 tire (3 variations) (junk: tire-single-variation-1, tire-single-variation-2, tire-single-variation-3; staging: tools/object-tile-generator/output/staging/tire-single.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Pile of 2 tires (3 variations) (junk: tire-pile-2-variation-1..3; staging: tools/object-tile-generator/output/staging/tire-pile-2.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Pile of 3 tires (3 variations) (junk: tire-pile-3-variation-1, tire-pile-3-variation-2, tire-pile-3-variation-3; staging: tools/object-tile-generator/output/staging/tire-pile-3.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Telephone pole (no wires, just standalone pole) (street-props: telephone-pole-variation-1, telephone-pole-leaning; staging: tools/object-tile-generator/output/staging/telephone-pole.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Trash bag pile (2-3 variations) (junk: trash-bag-pile-variation-1, trash-bag-pile-variation-2, trash-bag-pile-variation-3; staging: tools/object-tile-generator/output/staging/trash-bag-pile.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Dumpster, large (alley/warehouse) (street-props: dumpster-green-horizontal, dumpster-blue-horizontal, dumpster-green-vertical, dumpster-blue-vertical; staging: tools/object-tile-generator/output/staging/dumpster.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Wooden road barricade (sawhorse w/ stripes) (barriers: road-barricade-horizontal, road-barricade-vertical, road-barricade-toppled; staging: tools/object-tile-generator/output/staging/road-barricade.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Concrete jersey barrier (N/S + E/W) (barriers: jersey-barrier-horizontal, jersey-barrier-vertical, jersey-barrier-horizontal-cracked, jersey-barrier-vertical-cracked; staging: tools/object-tile-generator/output/staging/jersey-barrier.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Fire hydrant (street-props: fire-hydrant-red, fire-hydrant-yellow; staging: tools/object-tile-generator/output/staging/fire-hydrant.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Mailbox (suburbs) (street-props: mailbox-standing, mailbox-standing-bluegrey, mailbox-leaning; staging: tools/object-tile-generator/output/staging/mailbox.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Payphone (90s flavor) (street-props: payphone-pole; staging: tools/object-tile-generator/output/staging/payphone.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Stop sign / street-name sign (street-props: stop-sign-variation-1, stop-sign-bent, street-name-sign-variation-1, street-name-sign-bent; staging: tools/object-tile-generator/output/staging/street-sign.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Bench / bus stop (street-props: bench-horizontal, bench-vertical, bus-stop-shelter; staging: tools/object-tile-generator/output/staging/bench-bus-stop.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Shopping cart (tipped over variant) (street-props: shopping-cart-upright, shopping-cart-tipped; staging: tools/object-tile-generator/output/staging/shopping-cart.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Picket fence (suburbs; straight + corner + broken gap) (fences: picket-fence-horizontal, picket-fence-vertical, picket-fence-corner-east-south, picket-fence-corner-west-south, picket-fence-corner-east-north, picket-fence-corner-west-north, picket-fence-broken-horizontal, picket-fence-broken-vertical; staging: tools/object-tile-generator/output/staging/picket-fence.sheet.yaml)
- [TODO] Boarded-up window (wall overlay — sells the "survivors were here" feel)

**Industrial / Junkyard**
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Oil drum: rusty, toxic-green leaking (single tile, + cluster of 3) (industrial-props: oil-drum-rusty, oil-drum-rusty-cluster-3-variation-1; staging: tools/object-tile-generator/output/staging/oil-drum.sheet.yaml) (TODO: toxic-green leaking variant)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Wooden pallet (flat + stacked) (industrial-props: pallet-flat-variation-1..2, pallet-stack-variation-1..2; staging: tools/object-tile-generator/output/staging/pallet.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Scrap metal pile (junkyard boss arena filler) (junk: scrap-pile-variation-1, scrap-pile-variation-2, scrap-pile-variation-3; staging: tools/object-tile-generator/output/staging/scrap-pile.sheet.yaml)
- [TODO] Crushed car stack
- [TODO] Chain-link fence w/ gate gap

**Military Base**
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Sandbag wall (straight, corner, end cap) (military: sandbag-wall-horizontal, sandbag-wall-vertical, sandbag-wall-corner-ne/-nw/-se/-sw, sandbag-wall-end-west/-east/-north/-south; staging: tools/object-tile-generator/output/staging/sandbag-wall.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Concertina / barbed wire coil (military: concertina-wire-horizontal, concertina-wire-vertical, concertina-wire-single; staging: tools/object-tile-generator/output/staging/concertina-wire.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Military truck / Humvee (olive drab, both facings; + burnt) (military: humvee-horizontal, humvee-vertical, humvee-burnt-horizontal, humvee-burnt-vertical, humvee-tan-horizontal, humvee-tan-vertical; staging: tools/object-tile-generator/output/staging/humvee.sheet.yaml) (TODO: military truck)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Tank (static wreck) (military: tank-wreck-horizontal, tank-wreck-vertical, tank-wreck-burnt-horizontal, tank-wreck-burnt-vertical; staging: tools/object-tile-generator/output/staging/tank-wreck.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Guard tower (multi-tile) (military: guard-tower-wooden; staging: tools/object-tile-generator/output/staging/guard-tower.sheet.yaml)
- [STATUS: SPRITE_CREATED, NEED TO IMPORT] Army tent (olive, multi-tile) (military: army-tent-horizontal, army-tent-vertical, army-tent-collapsed-horizontal; staging: tools/object-tile-generator/output/staging/army-tent.sheet.yaml)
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
