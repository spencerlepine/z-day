# v0.2.5

Map generation overhaul, new launcher weapons, UI/UX pass, and the first boss.

- **Map generation overhaul** — nested indoor rooms and grayscale terrain tiles. (rebuilt from the earlier generator)
- **Grenade launcher and potato launcher** — two new ammo-based weapons. (new)
- **Water interaction** — throwables sink in water instead of exploding, and shots pass over rivers. (fix)
- **UI/UX overhaul** — new HUD frames (stat HUD, slot bar), new title screen background, and various bug fixes. (improved)
- **Asset usage test** — test that checks shipped assets are actually used. (new)
- **Codebase audit** — audit and cleanup of the codebase done with Fable. (refactor)
- **Boss enemy** — new boss enemy type with boss fight mechanics. (new, first implementation)

## Screenshot TODOs

- [ ] **Nested indoor rooms and grayscale terrain** — rebuilt map generation. *How to capture:* check out `c9d1f78` (v0.2.5); enter a building door to show an indoor room, plus an overworld shot. Suggested filename: `map-gen-nested-indoors-v0.2.5.png`
- [ ] **New HUD frames and title screen** — stat HUD, slot bar, new title background (two shots). *How to capture:* at `13465d5`+, title screen on boot; gameplay with HUD. Suggested filename: `ui-overhaul-title-hud-v0.2.5.png`
- [ ] **Grenade and potato launcher** — launcher firing. *How to capture:* at `8749216`+, equip the launchers with ammo from the dev inventory (DEBUG_MODE in `src/constants.ts`) and fire at enemies. Suggested filename: `launchers-v0.2.5.png`
- [ ] **Boss fight** — first boss enemy. *How to capture:* at `c9d1f78`, find where the boss spawns (grep boss in `src/systems` for the spawn map/trigger) and capture boss plus its health UI. Suggested filename: `boss-first-v0.2.5.png`
- [ ] **Throwable sinking in water** — grenade landing in a river without exploding. *How to capture:* at `fca9c14`+, throw a grenade into a river tile. Suggested filename: `throwable-sinks-water-v0.2.5.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
