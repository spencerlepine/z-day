# v0.3.14

Buildings, indoor rooms, and a UI redesign: a large art and generator push.

- **Outdoor building generator** — new tool producing building sprites with roofs and walls; buildings added for cabins, houses, garages, sheds, greenhouses, concrete structures, trailers, silos, ranger stations, bunkers, boathouses, churches, warehouses, autoshops, barracks, diners, and fire stations. (new, first implementation)
- **Interior wall generator** — new tool generating interior wall tiles with materials, decor, and weathering. (new)
- **Object tile generator models** — furniture and prop sets per room type: house, cabin, trailer, motel, retail, garage, station, church, diner, medical, quonset, mess, command, warehouse, barn, clinic, yard, ruins, lab entrance, plus loot containers, fences, and stone walls. (new)
- **Indoor rooms** — new indoor floor tiles, textures, wall decals, floor decals, and expanded room maps for each building type. (new / expanded)
- **Cellar hatch** — cellar props, interior registry, and cellar hatch interactable. (new)
- **Map generator** — renamed to seed-map-generator, updated to place all new building types and improved map borders and rooms. (refactor / improved)
- **Ground tile variants** — additional ground tiles and variants for farm and building lots. (new)
- **Tall ledges** — tall ledge tile support, with a new ledge tile generator. (new)
- **UI redesign** — simplified styles with new icons, rarity outlines, equipment silhouettes, world tooltip bubbles, and updated inventory, chest, dialog, minimap, and stat HUDs. (rebuilt, revamped from earlier styling)
- **Enemy animations and audio** — new zombie types (hunchback, lurcher, naked, scientist) with animation sheets and sound effects. (new)
- **World sound effects** — sleep, cardboard break, toolbox open/close. (new)
- **State refactor** — gameStore moved into a state directory. (refactor)
- **Docs reorganization** — feature, audit, and prompt docs moved into structured .dev folders. (chore)

## Screenshot TODOs

- [ ] **Outdoor building lineup** — new building sprites (cabin, house, garage, church, warehouse, diner, fire station, bunker, silo, etc.). Check out `10e9462`. *How to capture:* run `python3 -m bldgen mockups` in `.claude/tools/art/world/structures/buildings` (see README) and capture a contact sheet from `output/mockups/`; alternatively walk the overworld to a settlement and frame several buildings. Suggested filename: `outdoor-buildings-v0.3.14.png`
- [ ] **Church and fire station exteriors** — representative civic buildings with roofs and walls. Check out `e41f49b` (church) and `10e9462` (fire station). *How to capture:* locate each in the overworld (map generator places them) and capture the exterior at normal game zoom. Suggested filename: `church-firestation-v0.3.14.png`
- [ ] **Indoor room interiors** — furniture/prop sets per room type (house, diner, clinic, church, lab, warehouse). Check out `9b96385` or `c57410b`. *How to capture:* enter several buildings through their doors and capture one interior each (house, diner, medical clinic, church); aim for 3-4 shots combined into a collage if desired. Suggested filename: `indoor-rooms-v0.3.14.png`
- [ ] **Interior wall materials** — generated interior walls with materials, decor and weathering. Check out `4308202`. *How to capture:* run `python3 generate-interior-walls.py` in `.claude/tools/art/world/structures/interior-walls` and capture the sheets in `output/` or an in-game room with decorated walls. Suggested filename: `interior-walls-v0.3.14.png`
- [ ] **Cellar hatch** — cellar hatch interactable and cellar props. Check out `54055fe`. *How to capture:* find a building with a cellar hatch, capture the hatch on the ground with the interact prompt, then the cellar below. Suggested filename: `cellar-hatch-v0.3.14.png`
- [ ] **UI redesign: inventory and HUD** — simplified styles, rarity outlines, equipment silhouettes, new icons. Check out `cc22b97` (compare with `a9cc641~` for before). *How to capture:* open inventory with items of mixed rarity and some equipment equipped; capture the full overlay. Also a gameplay shot showing the stat HUD and minimap. Suggested filename: `ui-redesign-inventory-v0.3.14.png`
- [ ] **World tooltip bubble and chest/dialog UI** — new world tooltip bubbles, chest and dialog overlays. Check out `cc22b97`. *How to capture:* walk near a loot container for the tooltip bubble, open a chest for the chest overlay, talk to an NPC for dialog. Suggested filename: `ui-tooltips-chest-v0.3.14.png`
- [ ] **New zombie types** — hunchback, lurcher, naked, scientist. Check out `9b96385`. *How to capture:* spawn or find each zombie type (see `src/entities/actors/EnemyTypes.ts`); capture one of each in view, or open Monsterdex. Suggested filename: `new-zombies-v0.3.14.png`
- [ ] **Tall ledges** — tall ledge tiles. Check out `8aa5c63`. *How to capture:* find a tall ledge in the overworld or run the ledge tile generator in `.claude/tools/art/world/terrain/ledges/outdoor` and capture the sheet. Suggested filename: `tall-ledges-v0.3.14.png`
