# v0.3.8

Survival systems, inventory overhaul, indoor rooms, and progression items.

- **Menu fixes and UI tweaks** — pause/title/credits menu bug fixes and UI polish. (fix / improved)
- **Crosshair indicator** — new crosshair and hit feedback tweaks (blood, hit flash, kill shot). (new / improved)
- **Music and credits** — new music track with credit and license files, and a credit-usage test. (new)
- **Codebase restructure** — project layout reorganized and collider sizes updated. (refactor)
- **Persistent loot drops** — dropped items now persist in the world. (fix)
- **Indoor rooms** — indoor rooms built with a new tilesheet. (rebuilt, replaces the earlier indoor art)
- **Inventory UI overhaul** — tabs, floating item tooltip, and a two-phase equip mode. (rebuilt)
- **Chests** — chest object with its own inventory. (new)
- **Bleeding debuff** — new debuff plus placeholder items. (new)
- **Hunger** — hunger stat with a progress bar. (new)
- **Radar HUD** — in-game radar showing nearby enemies. (new)
- **Progression items** — collectible items that gate the radar HUD, inventory tabs, and keyed doors. (new)

## Screenshot TODOs

- [ ] **Inventory UI overhaul** — tabs, floating item tooltip, two-phase equip mode. *How to capture:* check out `cd6c567` (v0.3.8); enable DEBUG_MODE in `src/constants.ts` in the worktree (dev inventory holds every item and unlocks tabs), open inventory, hover an item for the tooltip, then press A/D to enter equip mode. Suggested filename: `inventory-overhaul-tooltip-v0.3.8.png`
- [ ] **Radar HUD** — radar showing nearby enemies. *How to capture:* at `cd6c567` with the radar progression item (dev inventory), stand near several enemies; frame the minimap/radar. Suggested filename: `radar-hud-v0.3.8.png`
- [ ] **Hunger bar and bleeding debuff** — hunger progress bar in the stat HUD and bleeding status. *How to capture:* at `cd6c567`, let hunger drop or wait; take damage from an enemy for bleeding. Suggested filename: `hunger-bleeding-hud-v0.3.8.png`
- [ ] **Indoor rooms with new tilesheet** — rebuilt indoor art (before-vs-after against v0.3.0). *How to capture:* at `73f00a1`+, walk through a building door and frame the interior. Suggested filename: `indoor-rooms-tilesheet-v0.3.8.png`
- [ ] **Chest inventory** — chest overlay with its own inventory. *How to capture:* at `1a33a9c`+, interact with a chest (W). Shot of `ChestOverlay`. Suggested filename: `chest-inventory-v0.3.8.png`
- [ ] **New crosshair** — crosshair with hit feedback. *How to capture:* at `cd6c567`, aim at an enemy with a gun and fire. Suggested filename: `crosshair-hit-feedback-v0.3.8.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
