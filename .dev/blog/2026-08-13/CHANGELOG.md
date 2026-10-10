# v0.1.15

Gamepad support, grenade-thrower fixes, and a rebuilt zoom and ground rendering pipeline.

- **Gamepad support** — full controller support with input source detection and hints that adapt to keyboard, gamepad, or mobile. (new, first implementation)
- **Grenade thrower fixes** — repositioning, line-of-sight colliders, and projectile hitbox corrected. (fix)
- **Mobile control hints** — hint display fixed for mobile. (fix)
- **Interact pose animation** — new player pose for looting, opening doors, and taming dogs. (new)
- **Viewport-driven zoom** — zoom now derives from the viewport, with tighter camera zoom limits. (rebuilt, replaces fixed zoom)
- **Layered ground rendering** — ground drawn in layers using 15-edge transition tiles. (rebuilt, replaces single-layer tiles)
- **Colored ground tiles** — color added to ground tiles. (improved)
- **Asset organization** — shipped assets reorganized, experiments moved to .dev, sound folders consolidated. (refactor)
- **Resource links** — color palette and tilesheet links added to docs. (docs)

## Screenshot TODOs

- [ ] **Layered ground with 15-edge transition tiles** — ground drawn in layers with smooth transitions, now colored (before-vs-after against v0.1.8 flat single-layer tiles). *How to capture:* check out `af917a4` (v0.1.15); load the overworld and frame a grass/dirt/water boundary at default zoom; for before, repeat at `6e40134`. Suggested filename: `layered-ground-transitions-v0.1.15.png`
- [ ] **Viewport-driven zoom** — zoom derived from viewport size. *How to capture:* at `8b71107`+, take the same scene at two viewport sizes (e.g. 1280x720 and 1920x1080 via Puppeteer `setViewport`). Suggested filename: `viewport-zoom-v0.1.15.png`
- [ ] **Interact pose** — player looting/opening a door. *How to capture:* at `8105032`+, stand at a chest or door, press W (interact) and capture the pose frame (use a burst of screenshots). Suggested filename: `interact-pose-v0.1.15.png`
- [ ] **Gamepad input hints** — HUD key hints adapting to gamepad. *How to capture:* at `af917a4`, emulate a gamepad (Puppeteer/Chrome DevTools virtual gamepad or inject a `navigator.getGamepads` stub) and press a button; capture the hints. Suggested filename: `gamepad-hints-v0.1.15.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
