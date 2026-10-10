# v0.0.34

UI overhaul, mobile joystick, and move to individual sprite files.

- **Tactical UI styling** — inventory, pause menu and HUD slots restyled. (improved)
- **Screen manager** — title, pause, settings and dialog screens under one manager. (new / rebuilt from the standalone pause menu)
- **Virtual joystick** — analog joystick with deadzone replaces the mobile D-pad. (rebuilt)
- **Play-test driver** — Puppeteer driver with DEBUG logging for automated play-testing. (new)
- **Code clarity** — enums, constants and documentation pass. (refactor)
- **Gemini asset generation** — tool for generating art assets. (new)
- **Individual sprite files** — items, weapons, doors, crates, barrels and fences moved off category spritesheets to per-object images; vehicle object sheet added. (rebuilt from atlases)

## Screenshot TODOs

- [ ] **Tactical UI: inventory** — restyled inventory (before-vs-after against v0.0.26 look). *How to capture:* check out `540e5bd` (v0.0.34), populate items via the dev/initial inventory in `src/state/gameStore.ts`, open inventory. Suggested filename: `tactical-inventory-v0.0.34.png`
- [ ] **Tactical UI: HUD slots** — restyled slot bar in gameplay. *How to capture:* at `540e5bd` with items equipped, shot of gameplay with the bottom HUD in frame. Suggested filename: `tactical-hud-slots-v0.0.34.png`
- [ ] **Screen manager screens** — title, pause and settings screens in the new style (three shots). *How to capture:* at `634d708`+, title on boot; press P in-game for pause; open Settings from it. Suggested filename: `screens-title-pause-settings-v0.0.34.png` (or per-screen suffix)
- [ ] **Virtual joystick** — analog joystick replacing the mobile D-pad. *How to capture:* at `2a12a66`+, emulate a touch device in Chrome and touch-drag the left side of the screen mid-game. Suggested filename: `virtual-joystick-v0.0.34.png`
- [ ] **Individual weapon/door/crate/barrel/fence sprites** — new per-object art. *How to capture:* at `540e5bd`, inventory shot with weapons plus a world shot of doors, crates, barrels and fences. Suggested filename: `individual-sprites-v0.0.34.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
