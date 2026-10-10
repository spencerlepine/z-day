# v0.3.12

Monsterdex, dynamic lighting, and an AI/collision audit.

- **Monsterdex** — new bestiary tracking encountered enemies, surfaced in the inventory overlay. (new, first implementation)
- **Lighting system** — light map and lighting renderer with configurable light sources and darkness. (new, first implementation)
- **Actor AI/collision audit** — repath gating, hysteresis, shared wander/flee/step logic, soft body separation, path budget, frame clamp. (refactor)
- **Player spritesheet 32x32** — player sprites moved from 16x16 to 32x32 for all actions (idle, walk, run, roll, attack, interact, death); old sheets archived. (rebuilt, higher res)
- **Dog companion sprites** — malinois and malinois-vest variants with idle/walk/run/attack at 24x24. (new / revamped from 16x16 dog)
- **Map biomes** — map generation enhanced with biome-based terrain, tree tileset updates. (improved, biomes v1)
- **Dirt/gravel patches** — fixed patch placement in map generation. (fix)
- **HUD/UI sizing** — improved styles and scaling of in-game HUD components; added UI scale and minimap tests. (improved)
- **HUD asset set** — inventory slots, stat icons, key hint icons, map markers, buff/debuff icons, loading animations; map open/close SFX. (new)
- **Title logo** — new logo variants with outlines and adjusted title screen styling. (improved)

## Screenshot TODOs

- [ ] **Monsterdex page** — new bestiary in the inventory overlay listing encountered enemies with entries. Check out `8826db4`. *How to capture:* start a game, kill/encounter a few zombies (enemy profile pictures arrive 10-03, so entries may use placeholders at this commit), open the inventory overlay (`src/ui/overlays/InventoryOverlay.ts`) and switch to the Monsterdex tab/page; frame the full list plus one selected entry. Suggested filename: `monsterdex-v0.3.12.png`
- [ ] **Dynamic lighting at night** — first light map + lighting renderer with darkness and light sources. Check out `8826db4`. *How to capture:* load the overworld and advance to dark/night (or use a dark interior room); frame the player with a light source (lantern/flashlight) so the lit circle against darkness is visible. Lighting toggle lives in `lightingRuntime` in `src/constants.ts` (Settings). Suggested filename: `lighting-night-v0.3.12.png`
- [ ] **Dog companion malinois** — new 24x24 malinois and malinois-vest sprites (idle/walk/run/attack). Check out `09ab066`. *How to capture:* get the dog companion in game (DogSystem), zoom/crop near the player while it walks and idles; ideally both the vest and plain variants. Suggested filename: `dog-malinois-v0.3.12.png`
- [ ] **Player 32x32 sprites** — player sheets upgraded from 16x16 to 32x32. Check out `2f89a1b` (shipped with 10-03 work, but sheet change is listed here) or `09ab066`. *How to capture:* in-game close crop of the player walking/attacking; optionally compare against the pre-change commit's sprite. Suggested filename: `player-32x32-v0.3.12.png`
- [ ] **Title screen with new logo** — logo variants with outlines and adjusted title styling. Check out `be551a7`. *How to capture:* launch the game (`npm run dev`) and capture the title screen (`src/ui/screens/TitleScreenUI.ts`) full-window. Suggested filename: `title-logo-v0.3.12.png`
- [ ] **HUD overhaul with new asset set** — sized/scaled HUD, inventory slots, stat icons, key hint icons, buff/debuff icons. Check out `1ff72cf`. *How to capture:* in gameplay, take a full-window shot showing the HUD stats and slot bar; then open the inventory for the slot art. Suggested filename: `hud-assets-v0.3.12.png`
