# Art TODO

Cut-scene art, generate a bunch of 2d full-screen art scenes
Boss concept art - 2d sketches
Biome areas concept art..

Non-launch-blocking art redraws, moved from TASK-TODO.md.

### Design item sprite art style and pipeline [STATUS: DOC READY, IMPLEMENTATION TODO]
- **Description:** Item sprites (loot drops and inventory items) need their own style: a palette like the other art but with more contrast, since world objects (trees, ground) share one style and items need to stand out. Black outlines are an open question; the agent should mock items with and without outlines for me to pick. Current item art is a mess: mixed sizes (24x24, 32x, all AI-generated), some good but needing a resize, some needing a full redraw, some good but with weak contrast and a samey green/grunge palette. Produce a 1-page design doc covering palette and contrast rules, sizing standard, outline decision and the pipeline plan for task "Build item-sprite-generator". No game code.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** yes
- **Open questions:** Outline vs no outline (mockups decide); target sprite size.
- **Design doc (approved):** `.dev/features/ITEM-SPRITE-STYLE-AND-PIPELINE.md`. Decided: 24×24 px, dark 1 px outline `#12100e`, palette `.dev/mockups/item-sprites/palettes/items.yaml` (mockups and scratch renderer in `.dev/mockups/item-sprites/`). This is a NEW tool, `tools/item-sprite-generator/`, which reuses the object-tile-generator renderer (objgen). It is not an extension of object-tile-generator. Continue from that doc and build out the tool.

### Build item-sprite-generator with one pilot item [STATUS: TODO]
- **Description:** Build a pipeline mirroring tools/object-tile-generator (own tools/ dir and CLAUDE.md, append-only outputs): the AI turns an idea into a 3D model and iterates, a Python script renders the sprite sheet and imports it into the game's item atlas. Meant to recreate any item art piece one by one as I choose. Prove it with a single pilot item. Do not migrate the whole item asset pack. Follows the design doc from "Design item sprite art style and pipeline".
- **Effort:** L
- **Parallelizable:** yes (new isolated tool dir plus one item's atlas files)
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no (uses the design task's doc)
- **Design doc:** `.dev/features/ITEM-SPRITE-STYLE-AND-PIPELINE.md` (approved). A NEW tool, `tools/item-sprite-generator/`, that reuses the object-tile-generator renderer; continue from that doc.
- **Open questions:** Design done; pilot item still to choose (med-kit or axe suggested).

### Redraw stairs up/down sprites [STATUS: TODO]
- **Description:** The stairs up/down sprites (wood, steel, stone, concrete in the vertical-links atlas) should read clearly as vertical transitions, in the same spirit as the ladder-up fix. Sized as a medium feature, separate from the ladder task. Agent should propose mockups before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Effort, model and design-doc fields filled from my recommendation (you only said "medium"); confirm. Exact problem with the current stairs art not specified.

### Model the floor stair shapes (replace placeholders) [STATUS: TODO]
- **Description:** The floor stairs (`stairs_<down|up>_<facing><length>`, `stairDefs` in InteractableRegistry.ts) come in 16 shapes. Only `stairs-down-n2` has art (it reuses `stairs-down` from the vertical-links atlas). The other 15 draw the placeholder icon in every cell, from `src/assets/sprites/tiles/objects/interactable/stairs-placeholder.png`, written by `tools/object-tile-generator/placeholders/stairs-placeholder.py`. Model each one in `models/vertical-links/` and add it to `sheets/vertical-links.sheet.yaml` under the same frame name. Then delete it from the placeholder script's `SHAPES` and rerun the script. Facing is the way the player walks onto the flight. A down flight sinks away in that direction; an up flight rises. Frame sizes: length 1 = 16x16; length 2 = 16x32 (n/s) or 32x16 (e/w). Every frame has `solid: []`. Do this together with "Redraw stairs up/down sprites" so all the stairs share one look.
  - Down, length 1: `stairs-down-n1`, `stairs-down-s1`, `stairs-down-e1`, `stairs-down-w1`
  - Down, length 2: `stairs-down-s2`, `stairs-down-e2`, `stairs-down-w2`
  - Up, length 1: `stairs-up-n1`, `stairs-up-s1`, `stairs-up-e1`, `stairs-up-w1`
  - Up, length 2: `stairs-up-n2`, `stairs-up-s2`, `stairs-up-e2`, `stairs-up-w2`
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Styles (decided):** every shape in every style, i.e. 45 more frames on top of the 15 above. For each of `stone`, `concrete` and `steel`, add all 15 shapes as `stairs-<down|up>-<facing><length>-<style>` (e.g. `stairs-up-e2-steel`), matching the existing `stairs-down-stone` naming. Map each one in `CONFIG.interiors.levels.styles` (tools/seed-map-generator `lib/config/interiors.mjs`) under its type, e.g. `stairs_up_e2: 'stairs-up-e2-steel'`. Today each style maps only `stairs_down_n2`.
- **Mirroring (decided):** each east frame can be a horizontally flipped copy of its west frame (and the reverse), so only one of each e/w pair needs modelling. North and south can NOT be flipped: the 3/4 view makes them different drawings, so model both.
- **Open questions:** None.

### Replace boilerplate gray door interactable sprite [STATUS: TODO]
- **Description:** The generic door interactable (indoor/overworld) still uses a boilerplate gray door sprite. Replace it with themed door variants (wood, steel, etc.). The agent should propose mockups and I pick before anything ships. Sibling task covers the wall-decor doors in interior-wall-generator.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Which themes/variants to ship; per-building mapping not decided.

### Replace boilerplate gray door wall decor (interior-wall-generator) [STATUS: TODO]
- **Description:** The wall-decor doors generated by tools/interior-wall-generator also use a boilerplate gray door look. Replace with themed variants (wood, steel, etc.), coordinated with the door interactable sprite task so both match. The agent should propose mockups and I pick before anything ships.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Sequence relative to the interactable door task (share themes). Classification copied from the interactable task; confirm.

### Redraw police cruiser and sedan art [STATUS: TODO]
- **Description:** The police cruiser and sedan art did not turn out good; redraw them. The cruiser is built from the sedan base model via include, so redraw the sedan first. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `sedan-horizontal`, `police-cruiser-horizontal`, `police-cruiser-vertical`, `police-cruiser-burnt-horizontal`, `police-cruiser-burnt-vertical`. Generator outputs: `tools/object-tile-generator/output/sedan-horizontal` `tools/object-tile-generator/output/police-cruiser-horizontal` `tools/object-tile-generator/output/police-cruiser-vertical` `tools/object-tile-generator/output/police-cruiser-burnt-horizontal` `tools/object-tile-generator/output/police-cruiser-burnt-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Coordinate with "Add car wrecks with lootable trunks", which builds new civilian cars on the same pipeline.

> Ported from TASK-DONE.md: [x] Police cruiser (sedan variant, both facings; + burnt) (pairs w/ police station) (new vehicles sheet 777001-777042: police-cruiser-horizontal / -burnt-horizontal 3x2, police-cruiser-vertical / -burnt-vertical 2x3, all from base model models/vehicles/sedan-horizontal via include; CONFIG.props families police-cruiser-station, 1-2 out front / beside `buildings-police`, and police-cruiser-wreck, 0-1 burnt one by a road in Region.DOWNTOWN chunks)

### Redraw ambulance art [STATUS: TODO]
- **Description:** The ambulance art did not turn out good; redraw it, intact and burnt, both facings. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `ambulance-horizontal`, `ambulance-vertical`, `ambulance-burnt-horizontal`, `ambulance-burnt-vertical`. Generator outputs: `tools/object-tile-generator/output/ambulance-horizontal` `tools/object-tile-generator/output/ambulance-vertical` `tools/object-tile-generator/output/ambulance-burnt-horizontal` `tools/object-tile-generator/output/ambulance-burnt-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

> Ported from TASK-DONE.md: [x] Ambulance wreck (both facings) (pairs w/ medical clinic) (vehicles 777011-777188: ambulance-horizontal 5x3, ambulance-burnt-horizontal 5x3, ambulance-vertical 2x5, ambulance-burnt-vertical 2x5; CONFIG.props families ambulance-clinic, 0-1 at a buildings-clinics front / side, and ambulance-wreck, 0-1 burnt one by a Region.DOWNTOWN road)

### Redraw fire truck art [STATUS: TODO]
- **Description:** The fire truck art did not turn out good; redraw it, intact and wrecked, both facings. The indoor firehouse-props truck may share the model. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `fire-truck-horizontal`, `fire-truck-vertical`, `fire-truck-wrecked-horizontal`, `fire-truck-wrecked-vertical`. Generator outputs: `tools/object-tile-generator/output/fire-truck-horizontal` `tools/object-tile-generator/output/fire-truck-vertical` `tools/object-tile-generator/output/fire-truck-wrecked-horizontal` `tools/object-tile-generator/output/fire-truck-wrecked-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

> Ported from TASK-DONE.md: [x] Fire truck wreck (both facings) (pairs w/ fire station bay doors) (indoor `firehouse-props` `fire-truck-vertical` / `fire-truck-wrecked-vertical` 3x6 in the fire station truck bay; outdoor: vehicles 777049-777195: fire-truck-horizontal 8x4, fire-truck-wrecked-horizontal 8x4, fire-truck-wrecked-vertical 3x6; CONFIG.props families fire-truck-station (0-1 before a fire station's bay doors / on its road) and fire-truck-wreck (0-1 by a Town Center road))

### Redraw car-on-blocks art [STATUS: TODO]
- **Description:** The car-on-blocks art (garage / auto shop) did not turn out good; redraw it, intact and stripped, both facings. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `car-on-blocks-horizontal`, `car-on-blocks-vertical`, `car-on-blocks-stripped-horizontal`, `car-on-blocks-stripped-vertical`. Generator outputs: `tools/object-tile-generator/output/car-on-blocks-horizontal` `tools/object-tile-generator/output/car-on-blocks-vertical` `tools/object-tile-generator/output/car-on-blocks-stripped-horizontal` `tools/object-tile-generator/output/car-on-blocks-stripped-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Likely reuses the redrawn sedan model; do after the police cruiser and sedan task.

> Ported from TASK-DONE.md: [x] Car on a jack / up on blocks, no wheels (both facings) (pairs w/ auto repair shop open bay) (vertical facing done: garage-props `car-on-blocks-vertical` 2x3 + `-stripped-vertical`, detached garage; horizontal done: garage-props 98116-98166 `car-on-blocks-horizontal` 3x2 nose east + `-stripped-horizontal`, `CONFIG.furnitureSets.garage` bay (crosswise in a 2-car plan, 0.4) and `['auto-shop']` bay beside the lift, 0.35) (auto repair shop open bay done: garage-props `car-on-lift-vertical` 3x3 two-post lift + `-stripped-vertical` / `lift-empty-vertical`, `CONFIG.furnitureSets['auto-shop']`)

### Redraw arcade cabinet art [STATUS: TODO]
- **Description:** Redraw the arcade cabinet and arcade cabinet row art, smashed and unsmashed (retail-props, arcade storefront skin). The arcade cabinet part of TASK-DONE's "Store shelves" entry was moved here; the rest of that entry stays in TASK-DONE. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `arcade-cabinet`, `arcade-cabinet-blue`, `arcade-cabinet-smashed`, `arcade-cabinet-row-horizontal`, `arcade-cabinet-row-smashed-horizontal`. Generator outputs: `tools/object-tile-generator/output/arcade-cabinet` `tools/object-tile-generator/output/arcade-cabinet-blue` `tools/object-tile-generator/output/arcade-cabinet-smashed` `tools/object-tile-generator/output/arcade-cabinet-row-horizontal` `tools/object-tile-generator/output/arcade-cabinet-row-smashed-horizontal`. The agent should propose mockups for me to pick before shipping.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** `arcade-cabinet-blue` included as an arcade cabinet colour variant; confirm.

> Ported from TASK-DONE.md (Store shelves entry): storefront skins done: retail-props 95138-95274 arcade cabinets / cabinet row (each + damaged twin), `CONFIG.furnitureSets.storefront` arcade skin

### Redraw diner booth art [STATUS: TODO]
- **Description:** Redraw the diner booth art, intact and ransacked (diner-props). No TASK-DONE entry of its own. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `booth-vertical`, `booth-ransacked-vertical`. Generator outputs: `tools/object-tile-generator/output/booth-vertical` `tools/object-tile-generator/output/booth-ransacked-vertical`. The agent should propose mockups for me to pick before shipping.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

### Redraw beer cases art [STATUS: TODO]
- **Description:** Redraw the beer cases art (retail props). No TASK-DONE entry of its own. Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Items: `beer-cases-horizontal`. Generator outputs: `tools/object-tile-generator/output/beer-cases-horizontal`. The agent should propose mockups for me to pick before shipping.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** none

## Art redraws (one task per spritesheet, so none get forgotten)

### Section: ground decal sheets

### Redraw boss-lair-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `boss-lair-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `src/assets/sprites/tiles/ground/16x16-boss-lair-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw bunker-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `bunker-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `src/assets/sprites/tiles/ground/16x16-bunker-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw armory-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `armory-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `src/assets/sprites/tiles/ground/16x16-armory-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw floor-garage-pit ground sheet [STATUS: TODO]
- **Description:** Redo the art for `floor-garage-pit`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `src/assets/sprites/tiles/ground/16x16-floor-garage-pit.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw lower-level-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `lower-level-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `src/assets/sprites/tiles/ground/16x16-lower-level-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw shop-floor-decals ground sheet [STATUS: TODO]
- **Description:** Redo the art for `shop-floor-decals`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `src/assets/sprites/tiles/ground/16x16-shop-floor-decals.png`.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Section: outdoor buildings

### Redraw autoshops-block-white building [STATUS: TODO]
- **Description:** Redo the art for `autoshops-block-white`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/autoshops-block-white`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw autoshops-block-blue building [STATUS: TODO]
- **Description:** Redo the art for `autoshops-block-blue`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/autoshops-block-blue`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw blast-bunkers-blast-bunker building [STATUS: TODO]
- **Description:** Redo the art for `blast-bunkers-blast-bunker`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/blast-bunkers-blast-bunker`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw blast-bunkers-blast-bunker-blasted building [STATUS: TODO]
- **Description:** Redo the art for `blast-bunkers-blast-bunker-blasted`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/blast-bunkers-blast-bunker-blasted`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw box-medium-house building [STATUS: TODO]
- **Description:** Redo the art for `box-medium-house`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/box-medium-house`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw box-garage-store building [STATUS: TODO]
- **Description:** Redo the art for `box-garage-store`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/box-garage-store`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw concrete-foundation building [STATUS: TODO]
- **Description:** Redo the art for `concrete-foundation`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/concrete-foundation`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw box-small building [STATUS: TODO]
- **Description:** Redo the art for `box-small`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/box-small`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw diners-diner-flat building [STATUS: TODO]
- **Description:** Redo the art for `diners-diner-flat`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/diners-diner-flat`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw diners-diner-railcar building [STATUS: TODO]
- **Description:** Redo the art for `diners-diner-railcar`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/diners-diner-railcar`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw diners-diner-vestibule building [STATUS: TODO]
- **Description:** Redo the art for `diners-diner-vestibule`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/diners-diner-vestibule`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw labs-lab-concrete building [STATUS: TODO]
- **Description:** Redo the art for `labs-lab-concrete`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/labs-lab-concrete`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw labs-lab-panel building [STATUS: TODO]
- **Description:** Redo the art for `labs-lab-panel`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/labs-lab-panel`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw labs-lab-vestibule building [STATUS: TODO]
- **Description:** Redo the art for `labs-lab-vestibule`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/labs-lab-vestibule`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw police-block building [STATUS: TODO]
- **Description:** Redo the art for `police-block`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/police-block`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw police-brick building [STATUS: TODO]
- **Description:** Redo the art for `police-brick`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/police-brick`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw police-brick-fortified-2 building [STATUS: TODO]
- **Description:** Redo the art for `police-brick-fortified-2`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/police-brick-fortified-2`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw ruins-corner-west building [STATUS: TODO]
- **Description:** Redo the art for `ruins-corner-west`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/ruins-corner-west`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw ruins-broken-front building [STATUS: TODO]
- **Description:** Redo the art for `ruins-broken-front`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/ruins-broken-front`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw ruins-shelled-block building [STATUS: TODO]
- **Description:** Redo the art for `ruins-shelled-block`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/ruins-shelled-block`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Redraw trailers-trailer-tipped building [STATUS: TODO]
- **Description:** Redo the art for `trailers-trailer-tipped`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-building-generator/output/trailers-trailer-tipped`. Building art ships without waiting for mockup approval.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Section: outdoor walls

### Redraw hedge outdoor wall [STATUS: TODO]
- **Description:** Redo the art for `hedge`: I didn't like the art style and/or the colors need adjusting (not sure which). Keep the existing art in the game until the redraw lands; redraw in place so gids stay the same. Generator output: `tools/outdoor-wall-generator/output/16x16-outdoor-walls-hedge.png`. Walls sheets are append-only.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Style vs colors: decide when picked up.

### Adjust interior wall decal color palette and regenerate all [STATUS: TODO]
- **Description:** Adjust the color palette for the wall decals in tools/interior-wall-generator and regenerate ALL of them. The colors are a little too bright against the rest of the game: not as subtle and saturated as the art style we're aiming for. Keep existing gids stable (sheets are append-only) and regenerate every shipped `indoor-rooms-<material>` sheet so the decals stay consistent.
- **Effort:** M
- **Parallelizable:** no (regenerates every interior wall sheet)
- **Model:** smart
- **Type:** UI bug
- **Needs design doc:** no
- **Open questions:** Target palette (how much to desaturate and darken); mockups before regenerating everything.

### Decouple wall decal art from wall pieces into its own tool [STATUS: TODO]
- **Description:** Wall decal art is currently drawn manually onto ALL wall pieces at build time in tools/interior-wall-generator. Split it into a new, separate tool so decals are generated independently of the wall pieces. In game, add simple static layering logic: wall (background layer), decal (foreground layer). Sheets are append-only; keep existing gids stable. Related: "Adjust interior wall decal color palette and regenerate all" (do this first or fold it in, since the decal sheets get regenerated either way).
- **Effort:** L
- **Parallelizable:** no (touches every interior wall sheet and the map layering)
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** yes
- **Open questions:** Decal gid/atlas layout and how maps reference the decal layer; migration of existing maps off baked-in decals.

### Add north-facing door openings (interior-wall-generator) [STATUS: TODO]
- **Description:** Create north-facing door openings. They don't show a literal door; they are a light or hallway-like gap that makes it obvious the player can walk through. Example: the haunted house entrance, a south-facing door leading to a south-facing door. Needs a design pass on how the opening reads when viewed from the south side in 3/4 perspective. The agent should propose mockups for me to pick before shipping.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Exact look of the gap (light spill vs. dark hallway); how it pairs with the south-facing door in the haunted house case.
- **Context:** Motivating case is the haunted house entrance: a south-facing door leads to another south-facing door, so the inner one needs a north-facing opening. It should not draw a literal door; a light or hallway-like gap that makes it obvious the player can walk through. Tool: `tools/interior-wall-generator`.

### Fix hallway sprites using default grayscale art [STATUS: TODO]
- **Description:** The hallway pieces fall back to the default grayscale art. I think the indoor art tools never created a section for the hallway pieces. Add hallway sections to the generators and regenerate with proper themed art. Tools: `tools/ground-tile-generator` and `tools/interior-wall-generator`. Keep existing gids stable (sheets are append-only).
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Confirm which tool is missing the hallway section (ground, walls, or both); target materials/themes for hallways.
- **Context:** Initial grep (not a full read): `tools/ground-tile-generator` has no hallway handling at all; `tools/interior-wall-generator` only mentions hallways as a mockup plan shape (`mockup.py`: `('hallway', room(16, 4, doors=[2]))`, README line 24), not as a themed piece/section. Likely both tools are missing it. Unverified: that the in-game fallback is the default grayscale template (`tools/ground-tile-generator/template-grayscale-16x16.png`).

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

### Add softer-cornered building model variations [STATUS: TODO]
- **Description:** Buildings always have hard-edged box corners. More CHAMFER/BEVEL on vertical edge corners, and top horizontal edge corners. Add more variation to the building models the generator outputs: footprint variety (chamfered/rounded corners, L/T shapes, stepped or angled walls) combined with softened corner rendering (bevel/rounded edges). Keep the existing hard-edge models and add the new ones alongside (sheets are append-only). Pilot on a few types (warehouses, shops, concrete blocks), then expand. Footprint changes affect lot placement, doors and sheets, and building art ships without waiting for mockup approval.
- **Effort:** L
- **Parallelizable:** no (outdoor-building-generator tool, building sheets, map-gen footprints)
- **Model:** smart
- **Type:** outdoor building change
- **Needs design doc:** yes
- **Open questions:** Which tool features are needed (non-rectangular footprints vs rounded corner shaders); which families after the pilot.

### Add rounder indoor walls (sewer) [STATUS: TODO]
- **Description:** Indoor walls are hard-cornered. Make them rounder, starting with the sewer, through the indoor wall/room generation. Needs a design doc covering how rounded corners fit the wall sheets and the interior generator.
- **Effort:** L
- **Parallelizable:** no (interior wall generator, interior map generation)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** none

### Add bumpy cave walls to the indoor room generator [STATUS: TODO]
- **Description:** The indoor room generator should produce bumpy, irregular walls for caves (like cliff rocky walls) instead of straight lines. Needs a design doc.
- **Effort:** L
- **Parallelizable:** no (interior generator, wall sheets)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** none

### Add half-height indoor ledges and holes [STATUS: TODO]
- **Description:** Indented half-height holes for interiors that add depth: basically an indoor cliff/ledge feature, with a waist-high metal fence along the ledge over a big drop (industrial factory, silo). Needs a design doc.
- **Effort:** L
- **Parallelizable:** no (interior generator, collision, rendering depth)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** Fence as part of this task or a follow-up.

### Add per-style window variants and door states for interior walls [STATUS: TODO]
- **Description:** Remaining work from the shared interior/environment wall sets in tools/interior-wall-generator: more per-style window variants and door states (open/closed/locked/blast/roll-up). Coordinate with the "Replace boilerplate gray door wall decor" task so door looks and states are done together, not twice.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** fast
- **Type:** indoor room change
- **Needs design doc:** no
- **Open questions:** Which wall styles get which window variants; classification filled from my recommendation; confirm. Sequencing with the gray door task.
