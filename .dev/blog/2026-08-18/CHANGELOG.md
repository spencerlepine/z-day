# v0.3.0

Reworked enemy art and boss fight, then the groundwork for in-game story content.

- **New zombie sprites** — redrawn bloater, revenant, and other zombie animations; unused animation sheets removed. (rebuilt)
- **Rodent enemy** — new rodent enemy. (new)
- **Buffs** — buff system with tests. (new)
- **Boss fight improvements** — boss fight reworked and tuned. (improved)
- **Branding** — page title, credits screen, favicon, and touch icon updated. (improved)
- **Killshot indicator** — sizing adjusted. (fix)
- **Story modal system** — boilerplate modals for signs, dialog, and cutscenes. (new, first implementation)

## Screenshot TODOs

- [ ] **Redrawn zombie sprites** — bloater, revenant and other zombies (before-vs-after against v0.2.5). *How to capture:* check out `f49d9f9` (v0.2.6); find each zombie type and frame them close; before at `c9d1f78`. Suggested filename: `new-zombie-sprites-v0.3.0.png`
- [ ] **Rodent enemy** — new rodent. *How to capture:* at `f49d9f9`+, find a rodent in the world (grep rodent in `src/systems` for spawn tables). Suggested filename: `rodent-enemy-v0.3.0.png`
- [ ] **Reworked boss fight** — tuned boss encounter. *How to capture:* at `f49d9f9`+, trigger boss as in v0.2.5 and capture mid-fight. Suggested filename: `boss-fight-v0.3.0.png`
- [ ] **Story modal system** — sign, dialog and cutscene modals. *How to capture:* at `68df1dc` (v0.3.0), trigger the intro cutscene on a fresh game (it is dismissed with X), and interact with a sign/dialog; see `src/ui/overlays/` (StoryOverlay, DialogOverlay, CutsceneOverlay). Suggested filename: `story-modals-v0.3.0.png`
- [ ] **Updated credits screen and branding** — credits/title with new favicon. *How to capture:* at `0aaa8ff`+, open credits. Suggested filename: `credits-branding-v0.3.0.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
