# RPG Agent: Headless Training & Video Replays

Oct 4, 2026 · @spencer

> **Status (Oct 5, 2026): the game side is done** (milestones 1–2): the frozen contract, the fixed timestep, record/live mode, `tick(n)` and the reference recorder all work and are tested. **All remaining work is the AI tool in `tools/ai-player/`** (milestones 3–7). Treat the game as a black box behind `window.__zdayAgent`; don't change game code for the AI except a contract-safe addition (append-only, with a `schema_version` bump if a contract test must change).

## Summary

Feasible on a laptop, with Python for training. The game keeps running in JavaScript; Python drives it through a small reset/step API (the **agent bridge**, built and frozen as contract v1) and evolves a small neural network over generations, about 20 games in parallel. Today the bridge runs in headless Chromium; a faster headless Node sim can replace it later behind the same API.

The one hard requirement is a **fixed timestep**: the game advances in constant 1/60 s ticks, never by wall-clock time. That makes training fast (run ticks as fast as the CPU allows) and makes video recording work at any capture speed.

**Replays are videos, not input logs.** Replay files (seed + inputs) break whenever code, maps or tile art change, and they need the old build to play. Instead, each generation records 5 members playing a fresh game in the real browser build, as MP4. Every effect, animation and menu is in the video, and it plays forever no matter how the game changes.

The hardest part will not be the plumbing. It will be keeping the fitness honest: survival time alone rewards hiding, so rooms discovered, enemy kills and items collected push the agent to explore, fight and loot.

The biggest long-term risk is the **contract**. Once the controller input, observation and event formats exist and an agent is trained against them, they cannot break or be reverted. The contract covers only the core mechanics (below), is content-agnostic so new enemies, rooms and loot don't change it, and is locked in by unit tests that must never be edited to pass.

**Goal:** an agent that survives longest while discovering the most rooms, killing enemies and collecting items, starting every run from a fresh game. Training resumes at the last generation after any stop, and each generation leaves 5 gameplay videos (the best member + 4 random). A **play mode** loads the latest committed model and plays the game live in a visible browser at normal speed.

The AI lives in `tools/ai-player/`, a standalone Python project inside the game repo. It never becomes part of the game itself: it plays only through the frozen contract, like an external controller. That keeps it portable, including toward a future where an AI and a human share a multiplayer world.

## Game overview

**Core mechanics (in the contract, never change):**

- One life, no respawn.
- Hunger bar; food must be eaten regularly.
- Health bar; damage and bleeding debuffs; recover with medicine/bandages or by sleeping.
- Day/night cycle; sleeping only at night, in beds or a placed sleeping bag.
- Spawn in the forest; collect food, bandages, hand-held weapons, then firearms (stronger).
- Tools (crowbar, hatchet, …) unlock doors/fences; keys from chests unlock doors/areas.
- Tame dogs to build a small army.
- Building mode: place barbed wire, sleeping bag, chest to make a base to return to.
- Rooms have limited resources, so the player must keep moving; idling in one area eventually starves.

**Not targeted by the AI (may exist, not in the contract):** farms, traps, larger bases, repairing machines (generator, motor) to unlock areas, XP and skill tree, secret areas and 1×1 crawl tunnels, boss fights and special items, the lab final-boss progression. Niche mechanics like mounted weapons are also out of scope. The agent may stumble into these through the normal controller, but no observation field or event is designed around them.

**Content changes freely.** Mobs, map layout, loot tables and story will change over time. A trained agent must keep surviving when enemies or rooms are added or removed, which drives the contract rules below.

## Architecture

&#91;embedded content: system architecture · training loop and replay pipeline\]

The top row trains: Python sends controller inputs, the game (headless Chromium today, headless Node later) returns observations and events, as fast as the backend allows. The bottom row is a separate recorder process: it loads saved member weights, plays them in headless Chromium and writes MP4s. Training never waits for it.

## Game contract v1 (built, frozen)

The game side is done. Everything Python touches goes through the contract in `src/contract/`, pinned by the tests in `src/__tests__/contract/`. **The code is the source of truth**; this section is the overview. When they disagree, the code and its tests win, and this doc gets updated.

### API: the agent bridge

`window.__zdayAgent`, present in dev builds and in `npm run bootstrap:ai-training-build` builds only (never in the normal release build).

| Call | Returns | Notes |
| --- | --- | --- |
| `meta()` | `schema_version`, `game_version`, `tick_rate` (60), every enum list, observation sizes | size the network from this, never hardcode |
| `ready()` | promise | resolves when assets are loaded and the first tick can run |
| `attach()` / `detach()` | none | while attached, bridge frames **replace** keyboard and gamepad input |
| `setFrame(frame)` | none | held for every following tick until changed; invalid frames throw |
| `tick(n, { render? })` | `{ observation, events, done }` | runs exactly `n` ticks of 1/60 s, renders once (or not at all with `render: false`, for training); `events` covers all `n` ticks |
| `observe()` | observation | no time passes |
| `drainEvents()` | events since last drain | |

**Episode start.** Load the page with `?record=1`: it skips the title screens, starts a fresh new game (the real new-game state, empty inventory), stops the game's own loop, fixes the viewport at 1280×720, mutes audio, and uses an in-memory save, so it never touches the player's IndexedDB save. A new game is a page reload. In record mode, time advances only through `tick(n)`. That serves both training and video recording.

> Note: "fresh new game" is `freshEpisodeState()` in `gameStore.ts`: the human new game (map, spawn, health, hunger, hour) minus its DEV TESTING kit, so no items, weapons, gear or collectibles. The human new game still ships that kit; agents never see it. `tick(n)` validates `n` (a positive integer) and returns `{ observation, events, done }`; `tick(n, { render: false })` skips drawing. `?record=1` without the bridge in the build is ignored.

`getState()` / `hash()` (state snapshots and checksums) were dropped: videos replace replay files, so nothing re-simulates a past game.

### Controller frame (the only input)

```json
{ "dpad": "none|up|down|left|right|up_left|up_right|down_left|down_right",
  "pressed": ["A", "B", "X", "Y", "L", "R", "ZL", "ZR", "PLUS", "MINUS"] }
```

`pressed` is the **held** set; "just pressed" is derived by the game from the previous tick. To tap a button, hold it for one decision and release it the next. Diagonals set both axes. Unknown buttons, duplicates, extra keys or bad types throw.

| Button | Gameplay | Menus |
| --- | --- | --- |
| A | attack | confirm |
| B | roll (equip when standing still) | back / close |
| X | use, interact, pick up, tame, consume | item action |
| Y | open inventory | |
| L / ZL, R / ZR | cycle weapon slot left / right | tab / cursor step |
| MINUS | open map | zoom out (map) |
| PLUS | pause | zoom in (map) |
| d-pad | move (aim while mounted) | cursor |

The same mapping drives keyboard and gamepad for humans (`src/components/Input.ts` is the only place raw key codes live). Input is modal (`input_mode` in the observation): the same button means different things in gameplay, inventory, map, dialog, pause and mounted modes.

### Observation (fixed shape, categories only)

| Group | Fields |
| --- | --- |
| `player` | `x, y` (tiles), `facing`, `hp`, `hp_max`, `hp_frac`, `hunger`, `hunger_max`, `hunger_frac`, `stamina_frac`, `debuffs` (16 flags by `DebuffCategory`), `is_rolling`, `is_mounted`, `is_sleeping` |
| `world` | `time_of_day` (0..1), `is_night`, `can_sleep_here`, `room_id`, `rooms_discovered`, `world_tick`, `frame_index` |
| `tiles` | 15×15 `TileCategory` grid centred on the player |
| `entities` | 16 nearest slots: `category`, `dx`, `dy`, `dist`, `vx`, `vy`, `hp_frac`, `hostile`, `alerted`, `threat`, `toughness`, `reach`, `speed_ratio`, `type_id`; sorted by distance with a stable tiebreak, padded with `none` |
| `inventory` | 128 slots in grid order: `category`, `count`, `item_id`; plus `inventory_capacity` (the current backpack's size) |
| `equipped` | `active_slot`, 5 `weapons`, `headgear`, `armor`, `shoes`, `backpack` (each `category`, `item_id`) |
| `menu` | `surface`, `input_mode`, `cursor {row, col}` (-1 when none), `sub_mode`, `tab`, `building`, `build_cursor {dx, dy}`, `build_valid` |
| `dogs` | `tamed`, `cap` |
| `done` | true once dead |

**Categories (v1, append-only):**

- Tile: `floor, wall, water, door_open, door_locked, fence_locked, bed, chest, hazard, placed_object, unknown`
- Entity: `none, enemy, boss, animal, dog_wild, dog_tamed, ground_item, interactable, placed_object`
- Item: `none, food, medicine, bandage, melee, firearm, ammo, throwable, tool, key, buildable, armor, other`
- Debuff: `bleeding, starving, burning, poisoned, shocked, other`
- Menu surface: `none, inventory, chest, map, pause, dialog, build, mounted, dead`
- Input mode: `gameplay, inventory, pause, dialog, map, mounted`
- Inventory sub-mode: `none, default, item_action, slot_select`

**Strength signals (fight or flee).** Each entity carries generic, relative numbers computed from its stats, so the agent can judge any opponent it has never seen:

- `threat`: its damage per hit ÷ player `hp_max`, clamped 0..1. How much one hit hurts.
- `toughness`: hits needed to kill it with the player's current weapon, scaled 0..1 (e.g. `hits / 20`, clamped). How long the fight lasts.
- `reach`: its attack range in tiles, scaled 0..1 (`tiles / TILE_GRID`). Melee is near 0, grenades and guns are high.
- `speed_ratio`: its speed ÷ player speed, scaled 0..1 (`ratio / 2`). Above 0.5 means it outruns the player.
- `vx`, `vy`: its velocity in tiles per second, which shows whether it's approaching.

Without these, a weak zombie and a boss at full health look alike (`hp_frac = 1`).

**The policy reads categories, never ids.** `type_id`, `item_id` and `room_id` exist for stats, video labels and room counting only. A new zombie is just another `enemy` and a new food is just `food`, so content changes don't change what the network sees.

### Events (what happened)

Each event is `{ type, tick, data }`. `tick` is the world tick, which doesn't advance while a menu, pause or dialog freezes the world.

| Event | Data | Used for |
| --- | --- | --- |
| `room_entered` | `room_id`, `first_visit` | fitness: rooms discovered |
| `enemy_killed` | `enemy_type`, `is_boss`, `source` | fitness: every hostile counts 1, bosses included |
| `item_picked_up` | `item_id`, `count`, `item_category`, `source` (`ground`/`chest`/`placed`), `first_collection` | fitness: sum `count` where `first_collection` |
| `player_died` | `cause` | ends the episode (fires once) |
| `animal_killed` | `animal_type` | stats; deer, rodents, crows, wild dogs, kept apart from enemies |
| `damage_taken` | `amount`, `source`, `damage_type` | stats, video overlay |
| `healed` | `amount`, `source` | stats |
| `debuff_added`, `debuff_removed` | `debuff` (category), `debuff_type` | stats (bleeding) |
| `item_used` | `item_id`, `item_category` | stats (food eaten, bandages used) |
| `item_equipped` | `item_id`, `slot`, `slot_index`, `equipped` | stats |
| `item_dropped` | `item_id`, `count` | stats |
| `chest_opened` | `chest_id` | stats |
| `door_unlocked` | `door_id`, `item_id` | stats |
| `sleep_started`, `sleep_ended` | `bed_id` / `hp_restored` | stats |
| `sleep_refused` | `reason` (`daytime`/`combat`) | stats |
| `dog_tamed`, `dog_died` | `dog_id` | stats |
| `object_placed` | `item_id`, `x`, `y` | stats |
| `menu_opened`, `menu_closed` | `surface` | stats, debugging |

`first_collection` is false for anything the player dropped and picked back up (and for picking a placed object back up), so items collected can't be farmed. Events are emitted at the game's existing choke points (one damage path, one consume path), so new content emits them automatically.

### Timing

Game logic advances only in fixed 1/60 s ticks (`runTick()` in `src/index.ts`, `TICK_RATE` in `src/contract/meta.ts`). For humans, the browser loop accumulates real time and runs whole ticks, so the game feels the same at any refresh rate. Door transitions, ground-item lifetimes and in-game pop-ups count world time, not wall time. `src/__tests__/timing.test.ts` fails the build on any new `Date.now`, `performance.now`, `setTimeout`, `setInterval` or `requestAnimationFrame` outside its allowlist.

**Every game differs.** Gameplay rolls use a seeded stream (`src/Rng.ts`), but each new world mints a fresh `worldSeed`, so every episode is a different game. Replays stay videos. Re-scoring on a fixed seed would need the bridge to set `worldSeed` (not exposed today).

### Stability rules

- **Additive only.** New fields, events and category values may be appended. Nothing is renamed, reordered, removed, retyped or given a new meaning. A breaking change is a new `schema_version` and a new training run.
- **Fixed sizes.** Grid, slot counts and flag lengths never change; unused slots are padded.
- **Controller is closed.** Buttons and d-pad values never change; new mechanics map onto existing buttons.
- **Core mechanics only.** Nothing outside the core mechanics list gets an observation field the policy depends on.
- **New content must map to a category.** `categories.test.ts` fails if a new item, enemy or interactable has no contract category.

### Contract tests

`src/__tests__/contract/`. If one fails after a game change, the game change is wrong. They cover:

- the frozen `meta()` lists, written out literally, with appends allowed;
- controller frame validation;
- the input mapping in every mode, just-pressed edges and bridge override;
- each fitness event firing exactly once, including the drop and re-pick case and `player_died` once;
- observation shape, ranges and stable ordering;
- every content item mapping to a category, plus a brand-new dummy enemy/item mapping with no code change;
- the core mechanics (hunger, bleeding/bandage, medicine, sleep day/night, locked doors, taming);
- the fixed step under 30/60/144 Hz and uneven frame timings.

They use small synthetic fixtures, never the real maps or loot tables, so content changes never touch them.

### Video recording support

`tools/record-demo/record.mjs` (Node + Playwright + ffmpeg, own `package.json`) is the reference recorder: `npm run bootstrap:ai-training-build && npx vite preview`, then `node tools/record-demo/record.mjs --seconds 60 --policy walk`. It is the template for the Python recorder in `tools/ai-player/` (see Video replays), which supersedes it once built.

### Future backend: headless Node sim

Not built. For speed, the simulation would be split from Pixi rendering so `node headless/server.js` runs ticks with no browser (newline-delimited JSON over stdin/stdout), exposing the same `meta / reset / step` shape. Python's env class hides which backend it uses, so switching changes nothing else. Build it only if measured Chromium games/hour is too slow.

## Training approach

Use neuroevolution: a population of small neural networks, where each generation plays fresh games and the best scorers become the parents of the next. It matches the generation model, needs no GPU, and stops and resumes cleanly between generations.

**One generation:**

1. Load the parent weights from the last saved generation (random weights at generation 0).
2. Make 25 members: the parent unchanged, plus 24 mutated copies (small random noise added to every weight).
3. Play all 25 in fresh games (map start, empty inventory), about 20 at a time in parallel.
4. Score each with the fitness below.
5. The best member (or the average of the top 5) becomes the new parent. Save it, save all 25 members' weights for this generation (tens of KB each) for the recorder, start the next generation.

**Fitness** (the only reward):

```latex
\text{fitness} = \text{minutes alive (world time)} + w_r \cdot \text{rooms discovered} + w_k \cdot \text{enemy kills} + w_i \cdot \text{items collected} + w_t \cdot \text{tiles visited} - w_{idle} \cdot \text{idle minutes}
```

| Term | Counted from | Rule |
| --- | --- | --- |
| Time alive | world ticks until `player_died` or cap | absolute minutes, paused ticks excluded |
| Rooms discovered | `room_entered` | unique room ids per game |
| Enemy kills | `enemy_killed` | every enemy counts 1, bosses included, no per-type weighting |
| Items collected | `item_picked_up` | cumulative over the whole game, not the final inventory; each world item instance counts once, so drop and re-pick earns nothing |
| Tiles visited | `player.x/y`, `world.room_id` | unique (room, whole tile) cells stepped on per game |
| Idle minutes | `player.x/y` | world ticks within 1.5 tiles of one spot, past the first 300 in a row |

Start with weights where survival dominates: 1 room ≈ 1 minute, 1 kill ≈ 0.25 min, 1 item ≈ 0.1 min. All weights live in `config.yaml` and change without touching the game.

**World ticks only.** The world pauses while the inventory is open, so paused ticks earn no survival. They still count toward the episode cap, so an agent that sits in the menu just runs out of time. Equipping and eating stay free in world time, which is how the game already works for humans.

- **Episode cap.** Every game ends at death or `max_ticks` (1 hour of game time: \`max\_ticks\` = 216,000 at 60 ticks/s), or a strong agent never finishes and a generation never ends.
- **Rooms stop hiding.** Survival alone teaches "stand still somewhere safe". The weight `w` sets the trade-off; start where 1 new room is worth about 1 minute survived.
- **Idling and laps.** Rooms alone did not stop it: once the mobs settle far away, standing still (or circling a safe room) outlives any explorer. Idle minutes cost more than a minute alive earns, and tiles reward ground covered, which a lap stops paying after one pass.
- **Unique rooms only.** Count each room once per game, so walking back and forth through a door earns nothing.
- **No farming.** Kills and items reward progress only because rooms have limited resources. If enemies respawn endlessly somewhere, the kill weight must stay small enough that farming loses to starving; watch kills per minute in the stats.
- **Lucky winners.** One member can win by chance (a kind enemy spawn). Every game is already different (unseeded randomness), and re-scoring the carried-over parent in a fresh game keeps luck from sticking.
- **Copy-the-best vs top-k.** Copying only the single best works but is greedy and noisy. Averaging the top 5 (or OpenAI-ES / CMA-ES) usually climbs steadier. Make it a config switch and start with copy-the-best.

**Raising the cap later (1 h → 3 h).** It is one number in `config.yaml`, safe to change between generations, if three things hold:

- **Score in absolute minutes, not a fraction of the cap.** Then a 50-minute run scores the same under a 1 h or 3 h cap, and fitness history stays comparable across the change.
- **The network never sees the cap.** Don't feed it "time remaining" or time scaled by the cap; give it in-game signals (hunger, HP) instead. Then raising the cap changes nothing it was trained on.
- **Log the cap per generation** in `state.json` and each video's sidecar JSON, so charts and videos show where it changed.

It can also raise itself: when, say, 80% of a generation hits the cap, multiply it by 1.5. With 100+ rooms, the room term keeps separating strong agents long before the cap does, so expect to need this late, not early.

**Cost of a longer cap:** a generation lasts as long as its longest survivor, so a 3 h cap makes late generations about 3× longer. Early generations die fast and stay cheap.

| Piece | Choice | Why |
| --- | --- | --- |
| Backend | one headless Chromium page per game via the agent bridge (Playwright); headless Node sim later | built today; same API either way |
| Parallelism | worker pool, `workers` = CPU cores (20 configurable) | more workers than cores just queues; same total time |
| Policy | small network: tile grid + player stats in, d-pad × button out; \~10–50k weights | evolution works best with small networks |
| Actions | d-pad (9) × one button or none (11) | finite controller, as designed |
| Action repeat | hold each choice for 4 ticks | 4× fewer network calls |
| Episode | reset = reload `?record=1`: new game, map start, empty inventory; ends at death or cap | nothing carries between runs |

**Compute.** A generation takes as long as its longest-surviving game, so game speed (ticks/second per backend) sets everything. Measure it first: a 1-hour game is 216,000 ticks, about 22 s at 10,000 ticks/s or 3.6 min at 1,000 ticks/s. Batch decisions with `tick(4)` to cut Python↔browser round trips; pass `render: false` during training. No GPU needed; a CPU-heavy EC2 instance with more cores is the upgrade path.

## Stop and resume

Training saves at the end of every generation, so you can close the laptop at any point and lose at most the generation in progress.

- **Saved each generation:** `state/latest.npz` (parent weights) and `state/state.json` (generation number, random-generator state, fitness history). Written to a temp file, then renamed, so a crash never leaves a half-written save.
- **On start:** `python evolve.py` reads `state.json` and continues at the next generation. A generation interrupted mid-way is discarded and replayed from the start.
- **Stopping:** Ctrl+C finishes nothing and loses nothing beyond the current generation. Laptop sleep just pauses the processes.
- **Kept forever:** the videos and the weights of every recorded generation (so any video can be re-recorded later, as a new game on the current build). These stay local (git-ignored).
- **Committed to git:** only promoted models in `tools/ai-player/models/` (see Model files).

## Video replays

**What gets recorded.** Each generation picks 5 members: the best (new parent) plus 4 random others, so videos show both the winner and the typical agent. The recorder plays each one's weights in a **fresh game** in the real browser build. It is the same brain, not the exact scored episode, so the video's result can differ from the training score. Each MP4 gets a sidecar JSON with generation, member, training fitness, the video run's own stats (time alive, rooms, kills, items), the episode cap and the game's git commit.

**Real-time speed is not needed.** The recorder owns the clock. Per video frame it advances the game exactly 2 ticks (1/30 s of game time), takes a screenshot and pipes it to ffmpeg at a fixed 30 fps. Capturing can run slower or faster than real time; the MP4 always plays at normal speed, with no dropped frames or stutter. Same idea as stepping one tick per captured frame, just at 30 fps.

**How (record mode):**

1. Playwright opens the game in headless Chromium with `?record=1`. The game skips the title screens, starts a fresh game, and stops its own `requestAnimationFrame` loop.
2. The page exposes the dev bridge (`window.__zdayAgent`: `observe()`, `setFrame()`, `drainEvents()`) plus `tick(n)`, which runs the game loop `n` times at the fixed 1/60 s and renders once.
3. Python loop per decision (action repeat 4): `observe()` → policy → `setFrame(frame)` → `tick(2)`, screenshot → `tick(2)`, screenshot.
4. Screenshot the **whole page**, not just the canvas: the HUD, inventory and menus are DOM. Start with Playwright `page.screenshot`; switch to CDP `HeadlessExperimental.beginFrame` if capture is too slow.
5. Frames stream to `ffmpeg -f image2pipe -framerate 30 … -c:v libx264 -crf 23` → `gen_0040_m07.mp4`. Pixel art compresses well.
6. On `player_died` or the cap, the recorder stops, writes the sidecar JSON and moves to the next video.

**Never blocks training.** The recorder is its own process (1–2 browsers, 1–2 cores) reading `runs/<run>/members/gen_XXXX/`. If it falls behind, it skips to the newest generation. `config.yaml` knobs:

| Knob | Default | Why |
| --- | --- | --- |
| `record_every` | 1 | record every Nth generation; raise it if the recorder can't keep up |
| `videos_per_generation` | 5 | best + 4 random |
| `video_max_minutes` | 10 | strong agents live an hour; long videos are slow to record and to watch |
| `ticks_per_frame` | 2 | 2 = normal speed at 30 fps; 4 = 2× timelapse at the same cost |
| `video_resolution` | 1280×720 | fixed viewport so every video matches |

**No audio.** Headless capture has no usable sound output, so videos are silent. Adding audio would mean real-time screen recording; defer.

**Watching.** Open the MP4s directly. Optional ffmpeg extras: `xstack` the 5 videos into one collage (best large, 4 small), and concatenate the best member's clip from generation 1, 10, 40, … into a progress video.

**Same runner as training.** Training also drives headless Chromium through the bridge, so the recorder is the training runner with screenshots switched on.

## Play mode

Load a committed model and let it play, for fun and for judging it by eye. No reward, no training.

- **Command:** `python -m ai_player play [--model models/latest] [--record out.mp4] [--restart]`.
- **Visible browser.** Playwright launches **headed** Chromium (`headless=False`) on `?record=1&live=1`. That is the real game window with the full UI, and sound is on (`live=1` keeps audio and lets the viewport follow the window).
- **Normal speed, same timing as training.** Python stays in lockstep: every 1/60 s of wall time it calls `tick(1)`, and every 4 ticks it observes and picks a new frame. Behavior matches training exactly (each action held 4 ticks), and rendering is smooth because the game draws every tick. A tick that takes longer than 1/60 s just slows the game slightly; it never skips.
- **On death, pause.** At `done`, Python stops ticking. The page stays on the death screen, the terminal prints the run's stats (time alive, rooms, kills, items), and the window stays open until Ctrl+C. `--restart` starts a fresh game instead.
- **Human takeover (optional, later).** `detach()` hands control back to the keyboard mid-run.
- **Fallback: record it.** `--record` captures the same session to MP4 with the video pipeline (whole-page screenshots each frame). If the headed window doesn't work on a machine, it runs headless and only records.
- **Strict model check.** Play refuses a model whose `schema_version` or `meta()` lists don't match the running game, with a clear message, instead of playing badly.

## Model files

Each promoted model is two small files in `tools/ai-player/models/`, committed to git:

- `<name>.npz`: weights. About 10–50k float32 values is 40–200 KB; even 1M would be 4 MB.
- `<name>.json`: `schema_version`, the `meta()` lists it was trained on, network shape, observation encoder version, generation, fitness, episode cap, training date, game commit.

`latest` is the newest promotion and `best` is the best-ever fitness. Promote by hand (`python -m ai_player promote`) or every N generations, **not every generation**: every committed version of a binary stays in git history forever. Small files committed now and then stay cheap (200 KB × 100 promotions ≈ 20 MB). Switch to Git LFS only if models pass a few MB. Training runs (`runs/`), videos and per-member weights are git-ignored.

**One encoder, shared.** The code that turns an observation into network inputs (one-hot categories, fractions) lives in one module used by both training and play, and its version is stored in the model JSON. If the encoder changes, old models are refused rather than misread.

**Short memory, in the encoder.** The network only sees the current frame, so with nothing else it would walk back through the door it came from and loop between two rooms. The encoder keeps a little state for each episode, resets it at episode start, and adds a few inputs:

| Input | Computed from | Why |
| --- | --- | --- |
| `entry_dx, entry_dy` | player position when the current room was entered, minus the position now (scaled, clamped) | knows which way it came in, so it can pick a different door |
| `room_seen_before` | `first_visit` of the latest `room_entered` | "been here, keep moving" |
| `ticks_since_new_room` | ticks since `rooms_discovered` last rose, `min(t / 3600, 1)` | pressure to leave builds the longer it goes without finding a new room |
| `prev_action` | last controller frame (a few one-hot bits) | steadier movement, less jitter |

All four come from fields that already exist, so there's no contract change. Nothing about rooms is saved with the model or across episodes: `room_id` is compared only within the current game, never fed to the network, so renaming rooms or changing the map doesn't matter. Rooms with limited resources already force the agent to keep moving, so it doesn't need a map of visited rooms or route planning.

## Future: multiplayer

Long-term idea: an AI player and humans in the same world, permadeath, players free to fight each other for loot. Nothing is built for it, and the AI is **not** trained against other players. Instead:

- **Other players look like enemies.** A hostile player is observed as `enemy`, with the same strength signals (`threat` from their weapon, `toughness` from their HP and armor, `reach` from their weapon range, `speed_ratio`, velocity). A friendly one is `hostile: false`. PvP reuses the combat system, so to the AI it's just another mob, and fight-or-flee learned against zombies carries over.
- **The fitness already fits.** Killing a player is a kill, their dropped loot is items collected, and dying ends the run.
- **The AI stays an external client.** It only sends controller frames and reads observations, so in multiplayer it becomes a bot client controlling its own player. Later and additive: an optional `player_id` on `setFrame` / `observe` / events, defaulting to the local player.

**Gaps to cover through content, not contract:**

- **Gun-wielding opponents.** Today's enemies are melee plus two thrown abilities (`throwGrenade`, `fireball`); none shoots like a player with a firearm. Before multiplayer, add a ranged "armed survivor" style enemy so training includes fast, long-reach attackers.
- **Fleeing opponents and opponents that loot.** Players run and heal; zombies don't. Expect some fine-tuning once real players exist.

## Repo layout and storage

One repo. The game holds the contract and bridge (built); the AI is a standalone Python project under `tools/`, like the other generators.

```
z-day/
  src/contract/                 # contract v1: frame, events, observation, categories, meta
  src/__tests__/contract/       # contract tests, never edited to pass
  tools/record-demo/            # reference recorder (Node + Playwright + ffmpeg)
  npm run bootstrap:ai-training-build          # build with the agent bridge; copy dist/ into tools/ai-player/game-build/, served by `npx vite preview --outDir`
  headless/server.js            # future: headless Node sim, same API

  tools/ai-player/              # standalone Python project (own pyproject.toml, README)
    ai_player/env/game_env.py   # reset/step/meta over one backend (Chromium bridge now, Node later)
    ai_player/env/encoder.py    # observation -> network inputs; shared by train and play
    ai_player/env/fitness.py    # time alive + rooms + kills + items
    ai_player/train/evolve.py   # generation loop: mutate, evaluate, select, save, resume
    ai_player/train/workers.py  # pool of N game backends running in parallel
    ai_player/record/recorder.py  # background: Playwright + ffmpeg, 5 videos per generation
    ai_player/play/play.py      # play mode: headed browser, lockstep at normal speed
    config.yaml                 # population, workers, mutation, reward weights, max ticks, video knobs
    models/latest.npz + .json   # committed: promoted models only
    models/best.npz + .json
    runs/<run_name>/            # git-ignored
      state/latest.npz          # parent weights, overwritten each generation
      state/state.json          # generation number, RNG state, fitness history
      members/gen_0040/m00.npz … m24.npz   # weights for the recorder; pruned to recorded gens
      videos/gen_0040/m03.mp4 + m03.json   # 5 per recorded generation
      logs/fitness.csv          # best / mean fitness per generation
```

> Measured (Oct 5, reference recorder, 60 s walk demo, headless SwiftShader, no Chromium flags needed): **7.3 MB per game minute** at CRF 23 (the painted intro cutscene costs more than gameplay), **7.2 capture fps** (CDP `Page.captureScreenshot` PNG with `optimizeForSpeed`; `page.screenshot()` was 5.5 fps). So 1 minute of video takes about 4 minutes to capture. Budget from these, not the estimate below.

**Size estimate:** 720p pixel-art H.264 is roughly 1–3 MB per minute. Early generations die in seconds, so their videos are tiny. At the 10-minute cap, 5 videos ≈ 50–150 MB per generation; recording every 10th of 1,000 generations ≈ 5–15 GB. Measure the real rate on the first runs and tune `record_every` and `video_max_minutes`. Weights are tens of KB each.

## Milestones

1. ~~**Contract + tests.**~~ Done: controller frame, events, observation, categories, `meta()`, contract tests.
2. ~~**Fixed timestep + record mode.**~~ Done: 1/60 s ticks, `?record=1`, `tick(n)`, reference recorder.
3. **Python env + worker pool.** `game_env.py` over the Chromium bridge; run 20 random-input games in parallel; measure ticks/s and games per hour. If too slow, build the headless Node sim.
4. **Evolution loop.** One generation end to end: mutate, score, select, save. Kill it mid-generation and confirm it resumes at the right generation.
5. **Recording.** `recorder.py` (port of `tools/record-demo/record.mjs`): 5 MP4s per generation in the background. Measure capture speed and MB per minute.
6. **Play mode.** `python -m ai_player play` on the latest committed model: headed browser, normal speed, pause on death, optional `--record`.
7. **Long runs.** Tune room/kill/item weights, mutation size and episode cap over many laptop sessions; promote models into `models/` along the way.

## Risks

- **Timing leaks.** A system reading wall-clock time or frame delta makes the browser/recorder behave differently from training. Mitigated by the fixed-step contract test and `timing.test.ts`.
- **Chromium is slow and heavy.** Each game is a full browser (hundreds of MB, software WebGL). Measure first; the headless Node sim is the fix.
- **Recorder falls behind.** Long-lived agents make long videos. Mitigated by `video_max_minutes`, `record_every` and skip-to-newest.
- **Slow generations.** A generation lasts as long as its longest survivor. Cap the episode and keep the game backend fast.
- **Pause exploit.** Opening the inventory pauses the world, so an agent could "survive" forever inside a menu. Handled: fitness counts world ticks only, while the episode cap counts every tick.
- **Fitness exploits.** Hiding in a safe spot, or flipping through one door. Unique rooms per game and the episode cap cover both.
- **No memory.** The network sees one frame at a time and would backtrack between rooms. Handled by the short-memory inputs in the encoder (entry direction, room seen before, ticks since new room, previous action).
- **Lucky winners.** A weak member can win once by chance. Fresh games every generation, re-score the parent, consider top-k parents, or average 2–3 games per member.
- **Video ≠ scored run.** The recorded game is a new episode, so a member that scored well may die early on video. Expected; the sidecar shows both numbers.
- **Contract drift.** A refactor quietly changes an observation field or event, and trained agents degrade with no error. Mitigated by the contract tests, category-only policy inputs, and additive-only schema changes.

## Open questions

- [x] Logic now runs in fixed 1/60 s ticks; `Math.random` stays unseeded (not needed for video replays).
- [x] Inventory, HUD and menus are DOM, so the recorder screenshots the whole page, not just the canvas.
- [ ] Chromium bridge speed: ticks/s per game and games/hour on the laptop? This decides whether to build the headless Node sim.
  - First numbers (one headless browser, cloud desktop, no GPU): `tick(4, { render: false })` ≈ **1,500–1,700 ticks/s** (~25× real time); rendering each call drops to ≈ 37 ticks/s. Train with `render: false`. Still to measure: 20 in parallel on the laptop.
  - Python env (Oct 5, cloud desktop, 16 cores shared with another heavy job, load avg 25–80): returning `JSON.stringify(tick(...))` instead of the raw object took one game from ≈ 380 to ≈ 1,200 ticks/s (Playwright's object serialization was the cost). Random-input games: ≈ 520 ticks/s for 1 worker; ≈ 1,000 ticks/s **total** for 4, 8 or 16 workers, so it stopped scaling at 4 under that load. Generation 0 (25 random networks, 8 workers) took 525 s. Re-measure on an idle machine before deciding on the Node sim.
- [ ] How much game logic reads Pixi objects (`sprite.x`, `getBounds()`)? This sizes the headless Node refactor, if needed.
- [ ] **Can the agent survive without menus?** Evolution rarely discovers multi-step menu sequences (open inventory → move cursor → select → use). Check that eating, bandaging and equipping work from the slot bar in gameplay (L/R to pick a slot, X to use). If they don't, early agents will starve no matter what. This is the biggest learning risk.
- [ ] **Encoder size.** Raw one-hot of every field is ~5k+ inputs (128 inventory slots alone is ~1.7k). Summarize in `encoder.py` (e.g. counts per item category, nearest food/medicine) so the network stays at 10–50k weights. Include the short-memory inputs from day one. Adding them later bumps the encoder version and makes existing models get refused. Encoder only, not a contract change.
- [ ] **Story pauses.** Cutscenes and dialogs (new-game intro, room entry) freeze the world until the agent pages them with A. Random early agents may lose episodes there. Watch the first videos; if it's a problem, add a record-mode flag to auto-skip them.
  - Note: B skips a whole cutscene (the hint reads "D Next / X Skip" on keyboard = A / B). The reference recorder's walk policy pages with A.
  - The new game opens on the intro dialog (world tick 0), so `tools/ai-player` taps B through it on reset (`game.skip_intro`); later dialogs stay the agent's job. Random generation-0 networks mostly open a menu and stay there: 22 of 25 ended `frozen` (world frozen for `max_frozen_ticks`, an episode end the tool adds so they don't hold the generation until the cap).
- [x] **Quit to title.** Pause is disabled in record and live mode (PLUS does nothing in gameplay or the inventory; it still zooms the map), so an agent can't reach Quit. Main Menu on the death screen still exists, but death already ends the episode (`done`).
- [ ] **Play mode on a real GPU.** Live mode renders every tick; in headless SwiftShader that's only ~24 ticks/s, so verify the headed window holds 60 on the laptop. The headed `--live` path of `record.mjs` was not run (no display on the build machine).
- [ ] Roughly how many minutes does a good player spend per new room? This sets the room weight w_r.
- [ ] Laptop specs: CPU cores and RAM? This decides how many of the 20 games truly run at once.
