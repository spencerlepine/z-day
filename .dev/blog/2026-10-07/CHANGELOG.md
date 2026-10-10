# v0.4.1

Underground content and the first balance pass: mines, port, train station, haunted house dungeon.

- **Mine areas, levels 14-17** — new: generated map areas with mine systems, adits and multi-level rooms, with verification script updates.
- **Mines, port and train station art** — new: building tiles and props for mines, port and train station.
- **Haunted house dungeon** — new: dungeon layers beneath the haunted house with new rooms, audio and sprites.
- **Swamp zombie** — new: enemy type with AI and ability changes in `EnemySystem`.
- **Mounted weapon fixes** — fix: reworked parts of the mounted weapon system and registry; tooltips now shown for mounted weapons during combat.
- **Balance pass and loot table tests** — new: balance documentation, loot table tests and tuning of enemies, items, interactables and difficulty.
- **Registry refactor** — refactor: registry lookups and sprite metadata references cleaned up.
- **Play-test TODOs and task lists** — chore: inventory progression and special item TODOs recorded; task tracking updated.

## Screenshot TODOs

- [ ] **Mine levels** — generated mine areas (levels 14-17) with adits and multi-level rooms. Check out `abf07e5`. *How to capture:* load the mine maps (levels 14-17 under `src/assets/maps/`) via map transition, or use `node render-chunk.mjs <map id>` in `tools/seed-map-generator`; capture a shaft/adit and a multi-level room. Suggested filename: `mines-v0.4.1.png`
- [ ] **Port and train station** — new building tiles and props. Check out `6757b1d`. *How to capture:* locate the port and train station maps/areas and capture each exterior. Suggested filename: `port-train-station-v0.4.1.png`
- [ ] **Haunted house dungeon** — dungeon layers below the haunted house. Check out `9498d5b`. *How to capture:* enter the haunted house and descend into the dungeon; capture a room with the dark atmosphere. Suggested filename: `haunted-dungeon-v0.4.1.png`
- [ ] **Swamp zombie** — new enemy type. Check out `da4fea6`. *How to capture:* find one in swamp areas or spawn it (`src/entities/actors/EnemyTypes.ts`); capture it using its ability if possible. Suggested filename: `swamp-zombie-v0.4.1.png`
- [ ] **Mounted weapon tooltip in combat** — tooltips shown for mounted weapons. Check out `3e78759`. *How to capture:* mount a weapon and engage enemies; capture the tooltip over the HUD. Suggested filename: `mounted-weapon-tooltip-v0.4.1.png`
