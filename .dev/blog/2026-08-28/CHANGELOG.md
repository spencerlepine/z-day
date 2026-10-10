# v0.3.11

New weapons and real art for the remaining placeholder items.

- **New weapons** — additional weapons added. (new)
- **Player sprite cleanup** — player animation sheets flattened and unused armor/default sprite sets and files removed. (refactor)
- **Placeholder item sprites** — real sprites for the last 17 placeholder items, replacing the placeholders. (new art)

## Screenshot TODOs

- [ ] **Real sprites for former placeholder items** — 17 newly drawn item sprites in the inventory. *How to capture:* check out `78142ab` (v0.3.11); enable DEBUG_MODE in `src/constants.ts` in the worktree (dev inventory lists every item), open inventory and scroll the grid so the newly-arted items are visible (see commit diff `git show --stat 78142ab` for names). Suggested filename: `item-sprites-17-new-v0.3.11.png`
- [ ] **New weapons** — newly added weapons. *How to capture:* at `78142ab`, identify new weapons via `git log -p -3 -- src/ | grep -i weapon` or the diff against v0.3.8, show them in the inventory and in-hand in gameplay. Suggested filename: `new-weapons-v0.3.11.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
