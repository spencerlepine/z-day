# v0.4.8

Play-test polish day: new mobs, inventory UI, lock-on, music and map connectivity.

- **Inventory UI** — rebuilt: sort and filter, improved layout, consume ghost animation; stair object bugs fixed.
- **Enemy lock-on** — new: combat lock-on targeting with key hint support.
- **Key hint HUD and loot popup** — improved: reworked key hint layout, repositioned loot popup and mounted weapon title.
- **Journal stats** — new: kill count and days alive in the Journal page.
- **Bat mob** — new: passive bat with its own AI system (underground and haunted house).
- **Bear spritesheet** — new: bear character art.
- **Music generator and theme** — new: first music generator tool and a new theme track, wired into `MusicSystem`.
- **Exploding potatoes** — new: throwable item with slot bar support.
- **Battery-powered lights** — new: battery-powered lights and power pack item.
- **GPU acceleration warning** — new: banner on the title screen when GPU acceleration is unavailable.
- **Room connecting paths** — improved: new link ledge, trail lead and world link logic in the map generator for more varied room connections.
- **Play-test bug fixes and balance** — fix: bug fixes and balance changes after play testing.
- **Docs and cleanup** — chore: article and commit message docs added; unused files and art removed from `.dev`.

## Screenshot TODOs

- [ ] **Inventory sort and filter** — rebuilt inventory with sort/filter and new layout. Check out `ae2f689`. *How to capture:* open the inventory with a populated bag, activate a filter and sort; capture the full overlay. Suggested filename: `inventory-sort-filter-v0.4.8.png`
- [ ] **Consume ghost animation** — item ghost animation when consumed. Check out `c454863`. *How to capture:* use a consumable from inventory and grab the frame mid-animation (may need recording or a paused frame). Suggested filename: `consume-ghost-v0.4.8.png`
- [ ] **Enemy lock-on** — combat lock-on with key hint. Check out `c1aa1e8`. *How to capture:* approach an enemy and engage lock-on; capture the lock indicator and key hint. Suggested filename: `enemy-lock-on-v0.4.8.png`
- [ ] **Key hint HUD and loot popup** — reworked layout and repositioned loot popup and mounted weapon title. Check out `dcd47a1`. *How to capture:* pick up an item for the loot popup; mount a weapon for the title; full-window shot. Suggested filename: `key-hint-loot-popup-v0.4.8.png`
- [ ] **Journal stats** — kill count and days alive. Check out `096450b`. *How to capture:* open the Journal page after some kills. Suggested filename: `journal-stats-v0.4.8.png`
- [ ] **Bat mob** — passive bat. Check out `7e25137`. *How to capture:* enter an underground area or haunted house; capture a bat in flight. Suggested filename: `bat-mob-v0.4.8.png`
- [ ] **Bear spritesheet** — bear art. Check out `428b1af`. *How to capture:* view the generated sheet under `.claude/tools/art/characters/body-sheets` output. Suggested filename: `bear-sprites-v0.4.8.png`
- [ ] **Battery-powered lights** — battery lights and power pack. Check out `9ae7cec`. *How to capture:* place a battery light in a dark room, capture the lit area. Suggested filename: `battery-lights-v0.4.8.png`
- [ ] **GPU acceleration warning banner** — banner on title screen. Check out `9ae7cec`. *How to capture:* launch with hardware acceleration disabled (e.g. Chromium `--disable-gpu`) and capture the title screen. Suggested filename: `gpu-warning-banner-v0.4.8.png`
- [ ] **Exploding potatoes** — throwable item. Check out `e23fe93`. *How to capture:* equip in the slot bar, throw at a group of zombies and capture the explosion. Suggested filename: `exploding-potato-v0.4.8.png`
