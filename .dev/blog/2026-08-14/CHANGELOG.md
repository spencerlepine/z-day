# v0.1.33

Large architecture refactor day, plus explosives, gear slots, and the inventory map.

- **Entity base classes** — Entity/CombatEntity bases and an AiActor mixin extracted to share code across enemies, dogs, and the player. (refactor)
- **Player facade** — Player entity facade introduced and bar rendering shared across the UI. (refactor)
- **Single sources of truth** — CollisionWorld is now the one authority on what is solid, all enemy damage goes through EnemySystem.damageEnemy, and the interactable reach test is shared. (refactor)
- **Shared AI mechanics** — AI logic moved into a shared module, removing EnemySystem/DogSystem duplication. (refactor)
- **Data-driven enemy abilities** — ability system with ground smash, ability selection, and cooldowns; grenade throwing migrated onto it; committed abilities clear when the player dies. (new ability system, grenade throw reworked, fix)
- **Code hygiene** — Direction module extracted, ItemMetadata fully typed, enemy animation loading fixed, and the build now fails on unused locals and parameters. (refactor / tooling)
- **Explosives** — fuel cans and propane tanks with chain explosions, a new dynamite throwable, and C4 reworked as a proximity charge. (new; C4 reworked)
- **Explosion feedback** — camera and sound feedback for explosions fixed. (fix)
- **Inventory build mode** — place objects from the inventory. (new)
- **Credits screen** — in-game credits. (new)
- **Boots slot** — boots are a dedicated gear slot that stacks with body armor. (improved, previously shared the armor slot)
- **Map in inventory** — map moved from the pause menu into a tabbed inventory panel. (refactor)

## Screenshot TODOs

- [ ] **Chain explosion of fuel cans and propane tanks** — explosive objects chaining. *How to capture:* check out `c4fc38f` (v0.1.33); enable DEBUG_MODE in a worktree edit of `src/constants.ts` for the dev inventory, place/find fuel cans and propane tanks near each other and shoot one; capture mid-blast. Suggested filename: `chain-explosion-v0.1.33.png`
- [ ] **Dynamite and proximity C4** — new dynamite throwable and reworked C4. *How to capture:* at `c4fc38f`, throw dynamite; place C4 and show the proximity charge armed. Suggested filename: `dynamite-c4-v0.1.33.png`
- [ ] **Inventory with map tab and boots slot** — tabbed inventory containing the map, with a dedicated boots slot. *How to capture:* at `c4fc38f`, open inventory, equip boots + body armor, shoot the equipment view; second shot on the map tab. Suggested filename: `inventory-map-tab-boots-v0.1.33.png`
- [ ] **Inventory build mode** — placing objects from the inventory. *How to capture:* at `6ede719`+, open inventory, choose a placeable object, enter build mode and capture the placement preview. Suggested filename: `inventory-build-mode-v0.1.33.png`
- [ ] **Credits screen** — the new in-game credits. *How to capture:* at `6ede719`+, open from title or pause menu. Suggested filename: `credits-screen-v0.1.33.png`
- [ ] **Ground smash ability** — enemy ground-smash ability telegraph. *How to capture:* at `b0a56fc`+, find an enemy type with the ground smash ability (check `src/systems/actors` ability data) and get aggro. Suggested filename: `enemy-ground-smash-v0.1.33.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
