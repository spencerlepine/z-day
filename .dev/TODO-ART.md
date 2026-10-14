# Art TODO

Cut-scene art, generate a bunch of 2d full-screen art scenes
Boss concept art - 2d sketches
Biome areas concept art..

### Redraw police cruiser and sedan art [STATUS: TODO]
- **Description:** The police cruiser and sedan art did not turn out good; redraw them. The cruiser is built from the sedan base model via include, so redraw the sedan first. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `sedan-horizontal`, `police-cruiser-horizontal`, `police-cruiser-vertical`, `police-cruiser-burnt-horizontal`, `police-cruiser-burnt-vertical`. Generator outputs: `.claude/tools/art/world/props/output/sedan-horizontal` `.claude/tools/art/world/props/output/police-cruiser-horizontal` `.claude/tools/art/world/props/output/police-cruiser-vertical` `.claude/tools/art/world/props/output/police-cruiser-burnt-horizontal` `.claude/tools/art/world/props/output/police-cruiser-burnt-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Coordinate with "Add car wrecks with lootable trunks", which builds new civilian cars on the same pipeline.

> Ported from TASK-DONE.md: [x] Police cruiser (sedan variant, both facings; + burnt) (pairs w/ police station) (new vehicles sheet 777001-777042: police-cruiser-horizontal / -burnt-horizontal 3x2, police-cruiser-vertical / -burnt-vertical 2x3, all from base model models/vehicles/sedan-horizontal via include; CONFIG.props families police-cruiser-station, 1-2 out front / beside `buildings-police`, and police-cruiser-wreck, 0-1 burnt one by a road in Region.DOWNTOWN chunks)

### Redraw ambulance art [STATUS: TODO]
- **Description:** The ambulance art did not turn out good; redraw it, intact and burnt, both facings. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `ambulance-horizontal`, `ambulance-vertical`, `ambulance-burnt-horizontal`, `ambulance-burnt-vertical`. Generator outputs: `.claude/tools/art/world/props/output/ambulance-horizontal` `.claude/tools/art/world/props/output/ambulance-vertical` `.claude/tools/art/world/props/output/ambulance-burnt-horizontal` `.claude/tools/art/world/props/output/ambulance-burnt-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

> Ported from TASK-DONE.md: [x] Ambulance wreck (both facings) (pairs w/ medical clinic) (vehicles 777011-777188: ambulance-horizontal 5x3, ambulance-burnt-horizontal 5x3, ambulance-vertical 2x5, ambulance-burnt-vertical 2x5; CONFIG.props families ambulance-clinic, 0-1 at a buildings-clinics front / side, and ambulance-wreck, 0-1 burnt one by a Region.DOWNTOWN road)

### Redraw fire truck art [STATUS: TODO]
- **Description:** The fire truck art did not turn out good; redraw it, intact and wrecked, both facings. The indoor firehouse-props truck may share the model. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `fire-truck-horizontal`, `fire-truck-vertical`, `fire-truck-wrecked-horizontal`, `fire-truck-wrecked-vertical`. Generator outputs: `.claude/tools/art/world/props/output/fire-truck-horizontal` `.claude/tools/art/world/props/output/fire-truck-vertical` `.claude/tools/art/world/props/output/fire-truck-wrecked-horizontal` `.claude/tools/art/world/props/output/fire-truck-wrecked-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

> Ported from TASK-DONE.md: [x] Fire truck wreck (both facings) (pairs w/ fire station bay doors) (indoor `firehouse-props` `fire-truck-vertical` / `fire-truck-wrecked-vertical` 3x6 in the fire station truck bay; outdoor: vehicles 777049-777195: fire-truck-horizontal 8x4, fire-truck-wrecked-horizontal 8x4, fire-truck-wrecked-vertical 3x6; CONFIG.props families fire-truck-station (0-1 before a fire station's bay doors / on its road) and fire-truck-wreck (0-1 by a Town Center road))

### Redraw car-on-blocks art [STATUS: TODO]
- **Description:** The car-on-blocks art (garage / auto shop) did not turn out good; redraw it, intact and stripped, both facings. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `car-on-blocks-horizontal`, `car-on-blocks-vertical`, `car-on-blocks-stripped-horizontal`, `car-on-blocks-stripped-vertical`. Generator outputs: `.claude/tools/art/world/props/output/car-on-blocks-horizontal` `.claude/tools/art/world/props/output/car-on-blocks-vertical` `.claude/tools/art/world/props/output/car-on-blocks-stripped-horizontal` `.claude/tools/art/world/props/output/car-on-blocks-stripped-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Likely reuses the redrawn sedan model; do after the police cruiser and sedan task.

> Ported from TASK-DONE.md: [x] Car on a jack / up on blocks, no wheels (both facings) (pairs w/ auto repair shop open bay) (vertical facing done: garage-props `car-on-blocks-vertical` 2x3 + `-stripped-vertical`, detached garage; horizontal done: garage-props 98116-98166 `car-on-blocks-horizontal` 3x2 nose east + `-stripped-horizontal`, `CONFIG.furnitureSets.garage` bay (crosswise in a 2-car plan, 0.4) and `['auto-shop']` bay beside the lift, 0.35) (auto repair shop open bay done: garage-props `car-on-lift-vertical` 3x3 two-post lift + `-stripped-vertical` / `lift-empty-vertical`, `CONFIG.furnitureSets['auto-shop']`)

### Redraw arcade cabinet art [STATUS: TODO]
- **Description:** Redraw the arcade cabinet and arcade cabinet row art, smashed and unsmashed (retail-props, arcade storefront skin). The arcade cabinet part of TASK-DONE's "Store shelves" entry was moved here; the rest of that entry stays in TASK-DONE. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `arcade-cabinet`, `arcade-cabinet-blue`, `arcade-cabinet-smashed`, `arcade-cabinet-row-horizontal`, `arcade-cabinet-row-smashed-horizontal`. Generator outputs: `.claude/tools/art/world/props/output/arcade-cabinet` `.claude/tools/art/world/props/output/arcade-cabinet-blue` `.claude/tools/art/world/props/output/arcade-cabinet-smashed` `.claude/tools/art/world/props/output/arcade-cabinet-row-horizontal` `.claude/tools/art/world/props/output/arcade-cabinet-row-smashed-horizontal`. The agent should propose mockups for me to pick before shipping.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** `arcade-cabinet-blue` included as an arcade cabinet colour variant; confirm.

> Ported from TASK-DONE.md (Store shelves entry): storefront skins done: retail-props 95138-95274 arcade cabinets / cabinet row (each + damaged twin), `CONFIG.furnitureSets.storefront` arcade skin

### Redraw diner booth art [STATUS: TODO]
- **Description:** Redraw the diner booth art, intact and ransacked (diner-props). No TASK-DONE entry of its own. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `booth-vertical`, `booth-ransacked-vertical`. Generator outputs: `.claude/tools/art/world/props/output/booth-vertical` `.claude/tools/art/world/props/output/booth-ransacked-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

### Redraw beer cases art [STATUS: TODO]
- **Description:** Redraw the beer cases art (retail props). No TASK-DONE entry of its own. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `beer-cases-horizontal`. Generator outputs: `.claude/tools/art/world/props/output/beer-cases-horizontal`. The agent should propose mockups for me to pick before shipping.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

### Section: ground decal sheets

### Redraw boss-lair-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `boss-lair-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `content/art-v2/world/indoor/interior-floor-decor/boss-lair-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw bunker-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `bunker-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `content/art-v2/world/indoor/interior-floor-decor/bunker-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw armory-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `armory-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `content/art-v2/world/indoor/interior-floor-decor/armory-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw floor-garage-pit ground sheet [STATUS: TODO]
- **Description:** Redo the art for `floor-garage-pit`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `content/art-v2/world/indoor/interior-floors/floor-garage-pit.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw lower-level-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `lower-level-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `content/art-v2/world/indoor/interior-floor-decor/lower-level-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw shop-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `shop-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `content/art-v2/world/indoor/interior-floor-decor/shop-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Section: outdoor buildings

### Redraw autoshops-block-white building [STATUS: TODO]
- **Description:** Redo the art for `autoshops-block-white`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/autoshops-block-white`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw autoshops-block-blue building [STATUS: TODO]
- **Description:** Redo the art for `autoshops-block-blue`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/autoshops-block-blue`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw blast-bunkers-blast-bunker building [STATUS: TODO]
- **Description:** Redo the art for `blast-bunkers-blast-bunker`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/blast-bunkers-blast-bunker`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw blast-bunkers-blast-bunker-blasted building [STATUS: TODO]
- **Description:** Redo the art for `blast-bunkers-blast-bunker-blasted`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/blast-bunkers-blast-bunker-blasted`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw box-medium-house building [STATUS: TODO]
- **Description:** Redo the art for `box-medium-house`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/box-medium-house`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw box-garage-store building [STATUS: TODO]
- **Description:** Redo the art for `box-garage-store`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/box-garage-store`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw concrete-foundation building [STATUS: TODO]
- **Description:** Redo the art for `concrete-foundation`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/concrete-foundation`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw box-small building [STATUS: TODO]
- **Description:** Redo the art for `box-small`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/box-small`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw diners-diner-flat building [STATUS: TODO]
- **Description:** Redo the art for `diners-diner-flat`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/diners-diner-flat`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw diners-diner-railcar building [STATUS: TODO]
- **Description:** Redo the art for `diners-diner-railcar`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/diners-diner-railcar`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw diners-diner-vestibule building [STATUS: TODO]
- **Description:** Redo the art for `diners-diner-vestibule`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/diners-diner-vestibule`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw labs-lab-concrete building [STATUS: TODO]
- **Description:** Redo the art for `labs-lab-concrete`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/labs-lab-concrete`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw labs-lab-panel building [STATUS: TODO]
- **Description:** Redo the art for `labs-lab-panel`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/labs-lab-panel`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw labs-lab-vestibule building [STATUS: TODO]
- **Description:** Redo the art for `labs-lab-vestibule`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/labs-lab-vestibule`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw police-block building [STATUS: TODO]
- **Description:** Redo the art for `police-block`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/police-block`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw police-brick building [STATUS: TODO]
- **Description:** Redo the art for `police-brick`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/police-brick`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw police-brick-fortified-2 building [STATUS: TODO]
- **Description:** Redo the art for `police-brick-fortified-2`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/police-brick-fortified-2`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw ruins-corner-west building [STATUS: TODO]
- **Description:** Redo the art for `ruins-corner-west`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/ruins-corner-west`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw ruins-broken-front building [STATUS: TODO]
- **Description:** Redo the art for `ruins-broken-front`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/ruins-broken-front`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw ruins-shelled-block building [STATUS: TODO]
- **Description:** Redo the art for `ruins-shelled-block`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/ruins-shelled-block`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw trailers-trailer-tipped building [STATUS: TODO]
- **Description:** Redo the art for `trailers-trailer-tipped`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/buildings/output/trailers-trailer-tipped`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Place existing props around outdoor building fronts [STATUS: TODO]
- **Description:** Most buildings stand bare; the haunted church works because of its baked hedge and fence. Dress building fronts with props that already exist in `.claude/tools/art/world/props/models/`, no new art. Per family: diners (diner-sign-faded/broken, dumpster-green, trash-can-knocked-over, newspaper-box-red, bench-horizontal), lab (chain-link-fence with gate gap, keycard-reader-post-locked, jersey-barrier-cracked, boom-gate-lowered, generator-running), police (police-cruiser, jersey-barrier, road-barricade-toppled, flagpole-tattered, concrete-bollard), shops/city (shopping-cart-tipped, cart-corral, newspaper-box, bench, concrete-planter-smashed, payphone-pole, parking-meter), clinics (ambulance, wheelchair-tipped, gurney-overturned, biohazard-bin, bus-stop-shelter), firestations (fire-truck-wrecked, fire-hydrant, hose-rack, flagpole-tattered-half-mast), gas/autoshops (gas-pump-island-smashed, gas-price-sign-broken, ice-machine, jerry-can-rack, car-on-blocks, tire-pile, oil-drum-cluster), warehouses/motorpools (pallet stacks, crate-stack-wooden, forklift-husk, container stacks, tractor-wreck, engine-hoist), bunkers (sandbag-wall set, concertina-wire, searchlight-tripod, warning-sign-restricted, ammo/supply crates), trailers/homes/cabins (propane-tank, clothesline, mailbox, burn-barrel, picket-fence-broken, firewood-stack, chopping-block-axe), churches/mausoleums (iron-fence set, gravestones, hedge, statues, lamp-post-small-rusted), barns/silos/sheds (farm-fence, hay-bale-stack, water-trough, scarecrow, tall-grass-dry), port/boathouses (mooring-bollard, hawser-coil, life-ring-post, rowboats, dock-planks), motels (motel-sign, ice-machine, vending-machine, suitcase), mines/train-station/airport (existing mine-yard, platform and apron prop sets). Open question per family is whether to bake them into the building model (like the haunted church) or place them through the map generator's `buildings:` prop families.
- **Effort:** L
- **Parallelizable:** yes
- **Model:** smart
- **Type:** map generator config / tile placement
- **Needs design doc:** yes
- **Open questions:** Bake into building models vs. map-generator prop families? Which families get a front set first (suggest the Phase 1 pilots: shops, warehouses, concrete)?

### Storefront and facility signposts (new props) [STATUS: TODO]
- **Description:** New sign objects for building fronts, in `.claude/tools/art/world/props`: A-frame / sandwich board (diners, shops, kiosks, city), hand-painted GUNS & AMMO board (gunshops), red-cross sign on post (clinics), hazmat warning sign on post (lab, pumphouses/vents; check `warning-sign-restricted` first and reuse if it fits), station-number sign post (firestations), precinct sign post with blue lamp (police), hanging garage sign board (autoshops; check `roadside-signs` coverage first), churchyard signboard with service times (churches), motel room-number plaques, awning/shop-sign post per trade, flyer-covered pillar (kiosks), umbrella/awning pole for market stalls (kiosks). Each in a worn/faded variant.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Which of these already exist in `roadside-signs` / `signs` / `street-props` (the audit only checked names)?

### Heavy vehicle husks (new props) [STATUS: TODO]
- **Description:** New vehicle objects in `.claude/tools/art/world/props` for industrial and military front yards: tow-truck wreck (hook and boom; horizontal and vertical, for autoshops), olive 2.5-ton military truck husk (motorpools), box/semi trailer parked at a dock door (warehouses). Reuse the existing `vehicles/` and `city-vehicles/` conventions (burnt/wrecked variants).
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Horizontal and vertical orientation for each, or horizontal only to start?

### Bay, dock and entrance fixtures (new props) [STATUS: TODO]
- **Description:** New fixtures at building entrances: loading-dock bumper row with yellow bollards (warehouses), concrete blast-door apron slab / ramp (blast-bunkers, bunkers), stubby concrete bollard pair (box, concrete), ambulance bay canopy (clinics), decon tent / airlock canopy (lab; `decon-shower` already exists in `vestibule-props`, check it first), curbside drop-off canopy sign (airport), picnic table for pavilion canopies, squeegee bucket stand (gas canopies). Check `concrete-bollard` and the `canopies` models first.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Which are canopies (building models) and which are objects?

### Ground stain and wear decals for building fronts (new) [STATUS: TODO]
- **Description:** New ground decals in front of buildings: skid-mark apron (autoshops, motorpools, gas canopies; `oil-stain-variation-*` already exists in `decals/`, reuse it), sludge-puddle runoff (pumphouses; `puddles/` may already cover it), worn dirt path to the door (outhouses, trailers, homes), overgrown / dead lawn patch (homes), yellow platform-edge line (train-station), ground-radial copper mesh (radio and broadcast compounds). Draw as 3/4-view foreshortened ground decals. Check `tools/ground-decal*` and the decal sheets in "Section: ground decal sheets" first, to reuse what exists.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Do any of these belong in the existing ground decal sheets rather than as objects?

### Barriers and war-damage extras (new props) [STATUS: TODO]
- **Description:** New defensive and ruin pieces: czech-hedgehog tank trap for bunkers (`czech-hedgehog` already exists in `airfield-props`: reuse it, only a cluster variant would be new), low sandbag revetment curve at an arch door (quonsets; first check whether the existing `sandbag-wall-*` set covers curves, which would make this a placement task for police, gunshops and guardshacks), sagging camo net draped over a building end (quonsets), floodlight on pole (guardshacks), scorched tree stump (ruins), rebar wall stub sticking from rubble (ruins).
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Reuse existing `sandbag-wall-*` and `rubble-pile-*` before drawing anything here.

### Yard and porch furniture (new props) [STATUS: TODO]
- **Description:** New residential and small-farm yard objects: front-stoop slab and wooden porch steps (homes, trailers), broken porch swing (homes), folding / plastic lawn chair pair (trailers, motels), plastic kiddie pool (trailers), tipped outdoor patio table and chairs (diners), rain barrel (greenhouses), split-log woodpile against a wall (sheds), tipped wheelbarrow (sheds, barns; `wheelbarrow` exists in the botanical set, so reuse it first), toilet-paper roll nailed on a post and lime bucket (outhouses), grease / cooking-oil drum (diners).
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Which porch pieces are baked `kind: porch` blocks in the building model instead of objects?

### Farm, shanty and waterfront props (new) [STATUS: TODO]
- **Description:** New objects for rural and waterfront buildings: blue tarp lean-to wing on poles (shanties; `tarp-lean-to` already exists in `woods-props`, reuse it, only a blue variant would be new), pallets nailed upright as a yard fence (shanties), rotted grain-spill heap at the silo chute (silos), grain auger leaning into a silo (silos), slumped feed-sack pile (silos), overturned boat hull on trestles (boathouses).
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** None.

### Wall-mounted building fixtures (new) [STATUS: TODO]
- **Description:** New fixtures that sit on a building's wall rather than on the ground: exterior service ladder with cage (roof-accessories), downspout run at the wall edge, wall-mounted conduit runs (box, concrete), tall rusted exhaust vent stack (vents), boarded-window plywood decals (city, shops), barred-window shutter / roll-down grate decals (gunshops), coiled hose on the pavement (firestations; `hose-reel` already exists in `greenhouse-props` and `botanical-props`, check it first), stone lantern / cemetery torch post (mausoleums). Wall-mounted ones may be better as building-generator `parts` or `wall_decal` features than as objects.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Which of these are generator `parts` (building model) and which are object tiles?

### Section: outdoor walls

### Redraw hedge outdoor wall [STATUS: TODO]
- **Description:** Redo the art for `hedge`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `.claude/tools/art/world/structures/outdoor-walls/output/16x16-outdoor-walls-hedge.png`. Walls sheets are append-only.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Fix hallway sprites using default grayscale art [STATUS: ??? can't find it]
- **Description:** The hallway pieces fall back to the default grayscale art. I think the indoor art tools never created a section for the hallway pieces. Add hallway sections to the generators and regenerate with proper themed art. Tools: `.claude/tools/art/world/terrain/ground` and `.claude/tools/art/world/structures/interior-walls`. Keep existing gids stable (sheets are append-only).
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Confirm which tool is missing the hallway section (ground, walls, or both); target materials/themes for hallways.
- **Context:** Initial grep (not a full read): `.claude/tools/art/world/terrain/ground` has no hallway handling at all; `.claude/tools/art/world/structures/interior-walls` only mentions hallways as a mockup plan shape (`mockup.py`: `('hallway', room(16, 4, doors=[2]))`, README line 24), not as a themed piece/section. Likely both tools are missing it. Unverified: that the in-game fallback is the default grayscale template (`.claude/tools/art/world/terrain/ground/template-grayscale-16x16.png`).

### Build static wreck variations for the tank [STATUS: TODO]
- **Description:** Create burnt, damaged and abandoned static variations of the tank, no turret, in both olive and tan colorways and all 4 facings, built from the existing 3D models. Wire them into map generation (the `army-vehicle` props family) and DEV_TEST_PLACEMENTS. Closes the "burnt / damaged variants TODO" noted for the static tank in TASK-DONE.
- **Effort:** L
- **Parallelizable:** yes
- **Model:** fast
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Whether wrecks replace or sit alongside the intact stills in the army-vehicle family; spawn weights.

### Build static wreck variations for the humvee [STATUS: TODO]
- **Description:** Same as the tank wrecks task, for the humvee: burnt, damaged and abandoned static variations, no turret, olive and tan, all 4 facings, wired into map generation and DEV_TEST_PLACEMENTS. The later Medical Humvee task forks from these. The old "Humvee" bullet (finalize art, hull-only/turret variants, static vs mountable spawn) was stale and is dropped.
- **Effort:** L
- **Parallelizable:** yes
- **Model:** fast
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Same as tank. Should run before the Medical Humvee task.

### Build static medical humvee [STATUS: TODO]
- **Description:** A static olive-green "medical" humvee: red cross markings and a stretcher/box on the back, no turret, horizontal and vertical facings only. Ship intact plus burnt and damaged versions, forking from the humvee wreck variations once those exist. Wire into map generation near clinics/infirmary and into DEV_TEST_PLACEMENTS.
- **Effort:** M
- **Parallelizable:** no (depends on the humvee wreck variations task; shares the army-vehicle props family)
- **Model:** fast
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Exact placement rules (which chunks/buildings).

### Add water depth shading [STATUS: TODO]
- **Description:** Regular water (ponds, lakes, rivers) should get darker toward the middle and deeper areas, using more shades than the current one or two fill colors. Swamp water and indoor liquids are out of scope. Needs new ground tile sheets plus map-gen distance-from-shore logic; water edges and sunken-pond pieces must keep working.
- **Effort:** M
- **Parallelizable:** no (ground tiles, map generation, water edge pieces)
- **Model:** smart
- **Type:** ground tile
- **Needs design doc:** no
- **Open questions:** Number of depth steps; whether animated water frames need a variant per shade.

### Add per-style window variants and door states for interior walls [STATUS: TODO]
- **Description:** Remaining work from the shared interior/environment wall sets in .claude/tools/art/world/structures/interior-walls: more per-style window variants and door states (open/closed/locked/blast/roll-up). Coordinate with the "Replace boilerplate gray door wall decor" task so door looks and states are done together, not twice.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** fast
- **Type:** indoor room change
- **Needs design doc:** no
- **Open questions:** Which wall styles get which window variants; classification filled from my recommendation; confirm. Sequencing with the gray door task.
