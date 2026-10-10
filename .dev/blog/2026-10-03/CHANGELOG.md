# v0.3.14

Map generator overhaul, mountable weapons, crow NPC, and a big item/audio pass.

- **Map generator v1 rewrite** — rebuilt around a modular lib (biomes, rivers, noise, ground plan/overlay/underlay, structures, interiors, openings, collision, containers, world layout) with biome objects and chunk render/verify tools. (rebuilt, revamped from the earlier generator)
- **Mountable weapons** — mounted .50cal turret system with fire/idle animations, overheat, mount/dismount interaction, and slot bar integration. (new, first implementation)
- **Crow NPC** — ambient crow with fly/idle sprites, caw and wing-flap sounds, behavior tests. (new)
- **Deer NPC** — buck with idle/walk/run/eat/death animations, DeerSystem AI, and bleat/snort/hooves/distress sounds. (new)
- **Player sprites** — player sheets moved to 32x32 with death animation; enemy profile pictures for the Monsterdex. (improved)
- **Terrain object sprites** — oak, fir, hemlock, prunus trees and other static terrain objects. (new)
- **Items expansion** — dozens of new items including projectile weapons (rockets) with sprites. (new)
- **Audio overhaul** — firearm, explosive, footstep, ambient loop/oneshot and music SFX added with license files; sound effects converted from wav/mp3 to ogg. (new / refactor)
- **Water edge cliffs and sunken water** — new tiles for water-edge cliffs and sunken water terrain. (new)
- **Tile GIDs and animation** — tile GID tweaks, plus tile animation, map discovery, and map transition tests. (improved)
- **Tooling cleanup** — generated VFX output files removed from version control. (chore)

## Screenshot TODOs

- [ ] **Mounted .50cal turret** — first mountable weapon with fire/idle animations, overheat and slot bar integration. Check out `a9cc641`. *How to capture:* find/place a mounted turret in the world (look at `src/entities/world/MountedWeaponRegistry.ts` and the interactable registry for a dev placement), interact to mount, then fire at enemies; capture both the mounted idle and mid-fire muzzle flash with the HUD/overheat bar. Suggested filename: `mounted-50cal-v0.3.14.png`
- [ ] **Deer NPC** — new buck with idle/walk/run/eat animations. Check out `aed21ea`. *How to capture:* walk around a forest biome on the overworld until a deer (DeerSystem) spawns; capture it idle or eating at close range. Suggested filename: `deer-npc-v0.3.14.png`
- [ ] **Crow NPC** — ambient crow with fly/idle sprites. Check out `dd86173`. *How to capture:* walk the overworld until a crow appears; capture it perched and, if possible, mid-flight. Suggested filename: `crow-npc-v0.3.14.png`
- [ ] **Map generator v1 biomes and terrain objects** — rebuilt generator with biome objects, new oak/fir/hemlock/prunus trees. Check out `a3deaf5`. *How to capture:* run `node render-chunk.mjs` in `tools/seed-map-generator` (see its README) or load the overworld in game and frame a forest biome showing the varied tree species. Suggested filename: `biome-trees-v0.3.14.png`
- [ ] **Water edge cliffs and sunken water** — new tiles for cliffs along water and sunken water. Check out `2b90a25`. *How to capture:* find a lake/river edge on the overworld in game (or `render-chunk.mjs` output) and frame the cliff edge. Suggested filename: `water-edge-cliffs-v0.3.14.png`
- [ ] **Monsterdex with enemy portraits** — enemy profile pictures added. Check out `2f89a1b`. *How to capture:* encounter several enemy types, open inventory overlay > Monsterdex and capture the list with portraits. Suggested filename: `monsterdex-portraits-v0.3.14.png`
