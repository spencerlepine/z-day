# v0.4.0

Vehicles, weather and darkness: humvee, night vision, void darkness, haunted house.

- **Mountable humvee** — new: second vehicle mount with idle and fire animations.
- **Tank art pass** — improved: reworked tank hull art and sentry M1919 model.
- **Weather system** — new: weather effects and config wired into lighting.
- **Save slots UI** — new: screen for choosing and managing the save slots introduced on 10-05.
- **Night vision goggles and void darkness** — new: NVG item plus a void-darkness render system for dark underground areas; minimap and map markers adjusted.
- **Haunted house** — new: outdoor haunted house building and poison ball VFX/enemy ability.
- **Asset voting tool** — new: `tile-art-voter` web tool to vote on and categorize ground, building, wall and path tiles (viewed / to-delete lists).
- **Project docs and task triage** — refactor: reorganized docs, triaged TODOs, added RNG module.
- **AI player docs** — refactor: simplified ai-player training documentation.

## Screenshot TODOs

- [ ] **Mountable humvee** — second vehicle mount with idle and fire animations. Check out `a205b46`. *How to capture:* find the humvee placement (see `src/entities/world/MountedWeaponRegistry.ts`), mount it and fire; capture idle and firing frames. Suggested filename: `mounted-humvee-v0.4.0.png`
- [ ] **Tank art pass** — reworked tank hull. Check out `99cde20`. *How to capture:* mount the tank and capture; compare with `010de19` for before. Suggested filename: `tank-art-pass-v0.4.0.png`
- [ ] **Weather effects** — new weather system wired into lighting. Check out `99cde20`. *How to capture:* in the overworld, force or wait for rain/fog (see `src/systems/world/WeatherSystem.ts` and `src/entities/world/LightingConfig.ts`); capture the full scene. Suggested filename: `weather-v0.4.0.png`
- [ ] **Save slots screen** — screen for choosing and managing save slots. Check out `99cde20`. *How to capture:* from the title screen go to the slot screen (`src/ui/screens/ChooseSlotScreenUI.ts`, `SaveDataScreenUI.ts`) with 2-3 filled slots. Suggested filename: `save-slots-v0.4.0.png`
- [ ] **Night vision goggles and void darkness** — NVG item and the dark underground render. Check out `a46b613`. *How to capture:* give/equip NVG (item id in `src/entities/items/ItemId.ts`), enter a void-dark area (underground/cellar), capture with and without NVG, plus the minimap. Suggested filename: `nvg-void-darkness-v0.4.0.png`
- [ ] **Haunted house exterior** — new outdoor building. Check out `3e74baa`. *How to capture:* find the haunted house on the overworld and frame the full exterior. Suggested filename: `haunted-house-v0.4.0.png`
- [ ] **Poison ball VFX** — enemy ability projectile. Check out `3e74baa`. *How to capture:* approach the haunted house enemy that casts it; capture the projectile mid-flight. Suggested filename: `poison-ball-v0.4.0.png`
- [ ] **Tile art voter tool** — web tool for voting on tiles. Check out `9d7aa9d`. *How to capture:* run the app in `tools/tile-art-voter` (see its README) and capture the grid. Suggested filename: `tile-art-voter-v0.4.0.png`
