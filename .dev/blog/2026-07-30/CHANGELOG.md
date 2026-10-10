# v0.1.3

v0.1.0 release milestone (version set to v1.0.0), companion dog, and new gear.

- **v0.1.0 release milestone** — game version bumped to v1.0.0. (milestone)
- **Companion dog** — AI, taming with persistence, spawn restoration, following and bone interaction. (new)
- **Backpack equipment** — backpack slot, ground item labels and walk-behind tile rendering. (new)
- **Roll dash** — player roll with auto-equip; enemy alert icon; improved flee AI with pathfinding. (new / improved)
- **Walk animation speed** — scales with the player's movement speed stat. (new)
- **Ghillie suit and crocs** — camouflage ghillie suit and tactical crocs. (new)
- **Armor stat multipliers** — armor boosts stats, shown in the UI. (new)
- **Rounded map tiles** — softened tile edges on maps. (improved)
- **Save import/export** — export and import of save files. (new)
- **Map zoom (v0.1.1)** — toggle between room view and world view. (new)
- **Performance harness (v0.1.2)** — heap and frame profiling tooling. (new)
- **Memory leak fix (v0.1.3)** — animation state released on entity removal. (fix)
- **Dev inventory** — all item variants and rarities for testing. (chore)

## Screenshot TODOs

- [ ] **Companion dog** — a tamed dog following the player. *How to capture:* check out `2f256b6` (v0.1.3); find a dog, interact with a bone (dev inventory has all items; see `DEV_INITIAL_INVENTORY` in `src/state/gameStore.ts`, active with DEBUG_MODE), tame it, then frame player + dog. Suggested filename: `companion-dog-v0.1.3.png`
- [ ] **Backpack and ghillie suit/crocs** — player wearing backpack, ghillie suit and tactical crocs. *How to capture:* at `2f256b6` equip those from the dev inventory, shot of the player (and inventory equipment panel). Suggested filename: `gear-backpack-ghillie-crocs-v0.1.3.png`
- [ ] **Roll dash and alert icon** — player mid-roll plus enemy alert icon. *How to capture:* at `557729b`+, approach an enemy until the alert icon shows, press X (roll). Suggested filename: `roll-dash-alert-icon-v0.1.3.png`
- [ ] **Map zoom: room vs world view** — before/after toggle. *How to capture:* at `8c7ac45`+, use the map-zoom toggle in game (see Input.ts at that commit) and shoot both views. Suggested filename: `map-zoom-room-world-v0.1.3.png`
- [ ] **Rounded map tiles** — softened tile edges. *How to capture:* at `6f7c2c0`+, shot of a terrain border area (e.g. grass/water edge). Suggested filename: `rounded-tiles-v0.1.3.png`
- [ ] **Armor stat multipliers in UI** — boosted stats shown in inventory. *How to capture:* at `24dfc2e`+, equip armor from the dev inventory and open the stats page. Suggested filename: `armor-stat-multipliers-v0.1.3.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
