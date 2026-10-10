# v0.0.26

Item depth, audio, performance, mobile support and persistence.

- **Weapons and items** — rarity tiers, 40+ items and new interactables, extending the original item set. (improved)
- **Interactables** — unified durability and state, fence segments, directional checks, equipped-item requirements and better feedback. (refactor / fix)
- **Inventory and map menus** — redesigned with better visuals; drop placement improved; drops now go by slot instead of item ID. (improved / fix)
- **Pause menu** — first implementation of an in-game pause menu. (new)
- **Sprite atlases** — sprites consolidated into category spritesheets with auto-discovered atlases. (refactor)
- **Music and sound** — ambient music with crossfading, intermittent ambient sounds, background tracks, walk sounds, a full SFX set and a sound debug overlay. (new)
- **Rendering performance** — tile culling renders only the visible viewport; tiles prerendered on transitions. (new)
- **Camera** — smooth follow with lag and camera shake. (new)
- **Typography** — DotGothic16 font. (new)
- **Mobile and PWA** — touch controls, PWA installability and audio gesture unlock. (new)
- **Hosting** — AWS CDK stack for CloudFront/S3 static hosting. (new)
- **Save persistence** — game state moved from localStorage to IndexedDB; save reset on version bump fixed. (rebuilt)

## Screenshot TODOs

- [ ] **Inventory with rarity tiers** — redesigned inventory showing the 40+ items with rarity-colored outlines. *How to capture:* check out `8510d51` (v0.0.26, day's last commit); the inventory needs items, so use the dev/initial inventory in `src/state/gameStore.ts` (DEBUG_MODE or edit the initial state in the worktree) and open the inventory. Suggested filename: `inventory-rarity-tiers-v0.0.26.png`
- [ ] **Redesigned map menu** — improved map menu visuals. *How to capture:* at `8510d51`, open the map from the pause/menu key and screenshot. Suggested filename: `map-menu-redesign-v0.0.26.png`
- [ ] **Pause menu (first implementation)** — the new in-game pause menu with DotGothic16 font. *How to capture:* at `babe377` or later, press P/Escape in gameplay. Suggested filename: `pause-menu-first-v0.0.26.png`
- [ ] **Sound debug overlay** — debug overlay visualising active audio. *How to capture:* at `8c31f86`+, enable `DEBUG_MODE` in `src/constants.ts` (worktree edit) and walk around so ambient/music tracks play. Suggested filename: `sound-debug-overlay-v0.0.26.png`
- [ ] **Fence segments and new interactables** — fences, barrels, crates in a scene. *How to capture:* at `02c0d67`+, walk to a map area with fences/interactables, frame several together. Suggested filename: `fences-interactables-v0.0.26.png`
- [ ] **Mobile touch controls** — on-screen touch controls. *How to capture:* at `eb1c70b`+, load in Chrome with device emulation (e.g. 844x390 touch, Puppeteer `page.emulate`), start the game and shoot the HUD. Suggested filename: `mobile-touch-controls-v0.0.26.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
