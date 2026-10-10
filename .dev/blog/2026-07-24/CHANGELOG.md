# v0.0.9

Core gameplay loop: enemies, combat, inventory, maps, guns and throwables.

- **Enemies and AI** — first implementation of enemy spawning with awareness and attack states. (new)
- **Combat system** — first implementation of melee combat with health bars. (new)
- **Wave spawning** — wave-based enemy spawning with multi-variant enemies and sprite assets; difficulty tiers refactored. (new)
- **Inventory system** — first implementation of items, equipment, consumables and loot drops. (new)
- **Map features** — doors, interactables (barrels, chests), map transitions and a minimap menu. (new)
- **Ranged combat** — guns with ammo and barbed wire placement. (new)
- **Throwables** — grenades, molotov and C4, plus split ammo types. (new)
- **Visual effects** — blood effects, layered ground effects rendering, dust impacts, improved fire visuals. (new)
- **Audio** — spatial audio falloff. (new)
- **Docs and cleanup** — systems documented and code cleaned up. (refactor)

## Screenshot TODOs

- [ ] **Melee combat with health bars** — first enemy encounter: zombie with a health bar over its head during a melee swing. *How to capture:* check out `885f26b` (v0.0.2) or later in the day (`6b0793a`, v0.0.9 is the day's final commit), run dev server, walk to the nearest enemy and attack. Frame player + enemy + bars. Suggested filename: `melee-combat-healthbars-v0.0.9.png`
- [ ] **Inventory screen with equipment and loot** — first inventory UI (items, equipment, consumables) after killing an enemy for a drop. *How to capture:* at `6b0793a` kill an enemy, pick up its loot, open the inventory (A key at later versions; check `src/components` input handling at that commit). Suggested filename: `inventory-first-ui-v0.0.9.png`
- [ ] **Minimap menu and map features** — minimap menu plus doors/barrels/chests in a room. *How to capture:* at `6b0793a` open the map/minimap menu from the pause/menu key, then a second shot standing next to a door and a barrel/chest. Suggested filename: `minimap-doors-interactables-v0.0.9.png`
- [ ] **Throwables and fire effects** — grenade/molotov/C4 with blood, dust impact and improved fire visuals. *How to capture:* at `6b0793a` equip a molotov or grenade (items come from loot/starting inventory; see `src/state/gameStore.ts` initial state), throw at a cluster of enemies and capture mid-fire/explosion. Suggested filename: `throwables-fire-effects-v0.0.9.png`
- [ ] **Guns and barbed wire** — ranged combat with a gun firing and a barbed-wire placement. *How to capture:* at `f111c33`+ equip a gun with ammo, shoot at enemies approaching, place barbed wire on the ground in front. Suggested filename: `guns-barbed-wire-v0.0.9.png`

Setup note: use `git worktree add` at the given commit, `npm install && npm run dev` (Vite, http://localhost:5173), screenshot via Puppeteer (see `tools/browser-play-tester/`, e.g. `playtest.mjs`) or a browser. Keyboard (at later versions): arrows move, D attack, W interact/pickup, A inventory, X back/roll, Q/E scroll slots; older commits may differ, so check `src/components/Input.ts` at that commit.
