# Integrate the New Music (v0.4.5)

**Status:** proposal, nothing executed. Source: `tools/bg-music-generator/output/` (24 songs). Target: `src/assets/sfx/music/`.

## Where music comes from today

- Every map gets its sound from `ambientMusic` (clear weather) and `rainMusic` (rain), in the map JSON. `MusicSystem` plays `rainMusic ?? ambientMusic`.
- **Almost no map has music.** 119 of 136 maps set only `rainMusic`, so clear weather is silent. Only the haunted graveyard and the mine set `ambientMusic`.
- The tracks are six CC "beds" in `sfx/ambient/loops/` (`forest, town, swamp, interior, church-nave, underground`). The generator's own comment calls them "a quiet bed, not music".
- The maps are generated. The values live in `tools/seed-map-generator/lib/config/{ambience,haunted,mines}.mjs`, so **edit the generator config, not the JSON**.
- Bosses: only the Brute has a `boss` block (`EnemyTypes.ts:785`, `music: boss.ogg`). `bosses = {}` in `bunkers.mjs` is empty, so no boss is placed yet.
- Title, death sting and victory sting (all Kevin MacLeod CC BY) have no replacement and stay.

## Assignment

A room inherits its overworld's track unless a row below overrides it.

| New track | Replaces / adds to |
|---|---|
| `day-20` | 001 Outskirts West and 002 Outskirts East, plus their interiors (the start area) |
| `safe-room-embers` | Hidden Bunkers (004-002, 008-005, 008-006), Root Cellar 002-003, Storm Cellar 007-001, Dug Caches |
| `woods-hollow-pines` | 004 Pinewood Trail, 015 Conservatory Gardens, 013 Vesper Mine overworld and surface buildings |
| `suburbs-cul-de-sac` | 008 Residential South and its interiors |
| `swamp-bog-light` | 007 Southern Fields |
| `river-gray-current` | 014 Hollis County Airport (swamp region, no river map exists, so this is a judgement call) |
| `industrial-rust-line` | 003 Industrial Zone, 006 Factory Grounds, and their interiors |
| `sewers-runoff` | 003-004 Sewers (all 4 rooms) |
| `railroad-last-freight` | 009 Warehouse District and its interiors |
| `hospital-ward-9` | 009-005 Evidence Room and 009-007 Morgue (no hospital map; swap if one is added) |
| `downtown-gray-overpass` | 005 Town Center and its interiors |
| `abandoned-city-concrete-hollow` | 016 Hollis Old City and its interiors |
| `graveyard-ashen-chapel` | 012 Haunted Graveyard, church rooms, crypt, catacombs (replaces `church-nave` and the crypt's `underground`) |
| `mineshaft-lantern-depth` | Mine L1: 013-002 Upper Galleries, 013-008/009/010 adits, 004-004 Old Mine |
| `mineshaft-2-black-vein` | Mine L2: 013-011 Ore Workings, 013-012 Prospect Raise |
| `mineshaft-3-the-bottom` | Mine L3 and L4: 013-001 Flooded Deep, 013-001-001 Motherlode |
| `military-perimeter` | 011 Fort Ridgeway and 010 The Dead Zone overworlds |
| `military-2-lockdown` | Fort interiors (011-001/002/003), Dead Zone blast-door vestibule and bunker wing (010-001…-001-001) |
| `lab-specimen` | Lab L2 Research Offices, L3 Experiment Labs, and the Level 4 Boss Lair rooms |
| `radio-tower-dead-air` | 017 WKZD Radio Hill and its interiors |
| `boss-3-overload` | Brute: replaces `boss.ogg` |
| `boss-brainstem`, `boss-2-scrap-titan`, `final-boss-zombiedoctor` | Copied in, **unwired**. They sit in the asset folder until those bosses exist |

All 24 tracks are copied in; 21 are wired now. Result: all 136 maps have a bed in clear weather and in rain. `rainMusic` is dropped, and thunder stays in `rainSounds`.

## Steps

1. **Copy** the 24 `.ogg` files (36.5 MB) into `src/assets/sfx/music/`. Leave out the `.wav` and `.loop.json` files; the `.wav` files stay in the tool's `output/`.
2. **Trim the four boss tracks** to their loop region (`loop_start_seconds` → end, from `.loop.json`) with ffmpeg. `MusicSystem` uses `Howl.loop(true)`, which loops the whole file and seeks to a random point on entry, so a 4-bar intro would replay on every loop. The 20 non-boss tracks have `loop_start = 0` and need nothing. Spot-check the loop seam in-browser.
3. **Generator config**
   - `ambience.mjs`: replace `rainMusic` with `ambientMusic`. Add a per-chunk table keyed by chunk index (like `bosses`) giving each overworld its track.
   - Interiors (`interiors.mjs:1129`) and room-less overworld rooms inherit the parent chunk's track.
   - `mines.mjs`: split `MINE_AMBIENCE` into one constant per level.
   - `haunted.mjs`: set the church and underground ambience to `ashen-chapel`.
   - `terrain.mjs`: set ambience on the sewer, military, lab and boss-lair networks.
4. **Regenerate maps.** The tree currently has 143 uncommitted map changes, including deletions. Commit or reconcile those first, then regenerate and check that the diff touches only the music fields.
5. **Boss wiring:** set `EnemyTypes.ts` `boss.music` to `/sfx/music/boss-3-overload.ogg`. Keep `victory-sting`.
6. **Remove old audio:** delete `sfx/ambient/loops/*` (6 files, 8.3 MB) and `boss.ogg`. For every song deleted, also delete its license/credits file in the same step.
7. **Credits UI:** the entries in `CreditsScreenUI.ts` were hand-written, so **the user edits them manually**; do not edit that file. Remove only the entries for the deleted songs ("Wretched Destroyer" and any removed bed authors). Keep the entries and license files for songs still in the game (title, death sting, victory sting, any leftover). After the user's edit, check that no credit remains for a deleted file and none is missing for a kept one. The new tracks are generated by our own tool, so add one `generated-music-license.txt` and a "Original score" credit line (user adds the line).
8. **Tests:** add a test that every `ambientMusic`, `rainMusic` and `boss.music` path resolves to a file on disk, and re-run the determinism and mapDiscovery suites.
9. **Version and commit:** `v0.4.5: integrate generated music` (the TODO already names a `v0.4.5` commit for the generator tool).

## Risks and open questions

- **Repo size:** +36.5 MB of binary in git (`.git` is already 399 MB). Using lower-bitrate oggs (~96 kbps, roughly -40%) is worth considering.
- **Variety:** only 20 area tracks cover 17 zones plus the sublevels. Rooms sharing a parent track mean long stays in one zone replay the same ~75-110 s loop. That is acceptable for now.
- **Mix:** `MUSIC_VOLUME` (0.3) was tuned for quiet beds. The new tracks are normalised to -16 LUFS, so re-tune after a listen.
- **Needs your call:** the airport → `river-gray-current` mapping, the morgue-only `hospital-ward-9`.
