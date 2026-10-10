# v0.0.50

World map generation and a large combat and polish pass.

- **Minimap and world map** — build-time minimap generator and canvas-rendered world map with room discovery. (new)
- **Procedural world generator** — 10 interconnected maps with debug HUD; later expanded with larger rooms, denser interactables and vehicle ground fill. (new)
- **Military vehicles** — vehicles and collidable objects placed in world maps. (new)
- **Enemy AI** — bloater throws grenades during chase, bored-state behavior, chase wobble and pathfinding fixes. (new / fix)
- **Combat feedback** — kill-shot reticle, floating damage numbers, hit flash, ghost-path corner nudging, interactable labels. (new)
- **Key legend HUD** — on-screen key press legend. (new)
- **Inventory** — two pages with armor stats display. (improved)
- **Gameplay fixes** — player speed timing, weapon spread, item scatter, throwable accuracy, spawn position matching the overworld map. (fix)
- **Mobile** — viewport height fix. (fix)
- **Settings and UI** — consolidated component styles; settings persisted to store; debug toggle always shown. (refactor / fix)
- **Build tooling** — consolidated build tools, NW.js desktop build, asset path fix. (new / refactor)
- **Interactable sprites** — migrated to individual images per object. (refactor)

## Screenshot TODOs

- [ ] **World map with room discovery** — canvas-rendered world map with discovered rooms. *How to capture:* check out `e6d3dfa` (v0.0.50); walk through several rooms/doors then open the map from the menu. Suggested filename: `world-map-discovery-v0.0.50.png`
- [ ] **Procedural world with debug HUD** — 10 interconnected maps with debug HUD. *How to capture:* at `e6d3dfa`, enable Debug Mode in Settings (toggle always shown from `c6fdf0c`) and screenshot gameplay. Suggested filename: `procedural-world-debug-hud-v0.0.50.png`
- [ ] **Military vehicles** — vehicles and collidable objects placed in world maps. *How to capture:* at `b333205`+, explore generated rooms until a vehicle ground-fill area appears; frame the vehicles. Suggested filename: `military-vehicles-v0.0.50.png`
- [ ] **Combat feedback** — kill-shot reticle, floating damage numbers, hit flash. *How to capture:* at `6d2fd09`+, aim at an enemy until nearly dead and fire/attack; capture a frame with numbers and reticle. Suggested filename: `combat-feedback-v0.0.50.png`
- [ ] **Bloater grenade throw** — bloater throwing a grenade during chase. *How to capture:* at `a1fe9aa`+, find a bloater, get aggro, capture grenade in flight. Suggested filename: `bloater-grenade-v0.0.50.png`
- [ ] **Key legend HUD and two-page inventory** — on-screen key legend, plus inventory page 2 with armor stats. *How to capture:* at `46b83be`/`3e7db38`+, gameplay shot with legend; open inventory and switch pages. Suggested filename: `key-legend-inventory-v0.0.50.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
