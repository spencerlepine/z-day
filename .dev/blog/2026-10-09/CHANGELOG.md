# v0.5.4

Art overhaul and map rebuild: all item sprites redrawn, indoor ledges and doors, tooling cleanup.

- **Item sprites overhaul** — rebuilt: all item sprites redrawn, plus new stair sprites replacing placeholders.
- **Indoor ledges, water and cliffs** — new: ledge, water and cliff tiles for indoor rooms; refined later in the day.
- **Door art and hallways** — new: door sprites, north-facing hallway, and wall decals decoupled from walls.
- **Hedge bush sprite** — improved: redrawn hedge bush art.
- **Map rebuild** — refactor: all maps regenerated and map versions bumped to pick up the new tiles and stairs.
- **How-to guide** — new: in-game Guide screen reworked with screenshots (movement, combat, loot, explore, mounted weapons, bosses).
- **ESLint and Prettier** — new: lint and formatting setup, with a codebase-wide formatting pass.
- **Create v2 map tool** - start building out the new map generation tool, with noise + voroni, overhauled to be optimal and maintainable, the v1 was getting to be sphagetti and the AI agents couldn't navigate it.
 
## Screenshot TODOs

- [ ] **Redrawn item sprites** — all item sprites redrawn. Check out `1737af1` (compare with `1737af1~`). *How to capture:* open the inventory with a broad range of items (or the item-sprite-generator sheet in `.claude/tools/art/items/icons`); capture before and after. Suggested filename: `item-sprites-overhaul-v0.5.4.png`
- [ ] **New stair sprites** — replace placeholders. Check out `1737af1`. *How to capture:* find a staircase in a building or mine and frame it. Suggested filename: `stairs-v0.5.4.png`
- [ ] **Indoor ledges, water and cliffs** — new indoor tiles. Check out `447958d`. *How to capture:* load an indoor room with ledges/water (cellar, mine, or generated room maps) and frame them. Suggested filename: `indoor-ledges-water-v0.5.4.png`
- [ ] **Door art and north-facing hallway** — new door sprites and hallway. Check out `445c8de`. *How to capture:* enter a building and frame the door and hallway; also an exterior door. Suggested filename: `doors-hallway-v0.5.4.png`
- [ ] **Hedge bush sprite** — redrawn hedge. Check out `e271410`. *How to capture:* frame a hedge near a house in the overworld. Suggested filename: `hedge-bush-v0.5.4.png`
- [ ] **How-to guide screen** — Guide screen with screenshots. Check out `10cc7b2`. *How to capture:* open the Guide from the title or pause menu (`src/ui/screens/GuideScreenUI.ts`) and capture a page or two. Suggested filename: `guide-screen-v0.5.4.png`
