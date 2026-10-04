# RPG Agent: Headless Training & Replay Design

Oct 4, 2026 · @spencer

## Summary

Feasible on a laptop, with Python for training. The game keeps running in JavaScript (Node.js, headless); Python drives it through a small step/reset API and evolves a small neural network over generations, about 20 games in parallel.

The one hard requirement is **determinism**: same seed + same inputs = same game, every time. With that, a replay is just a seed plus a list of controller inputs (kilobytes, not gigabytes), and the browser build can re-run it with graphics on to produce video.

The hardest part will not be the plumbing. It will be keeping the fitness honest: survival time alone rewards hiding, so unique rooms visited pushes the agent to explore, and food, health and combat matter only because they keep it alive.

**Goal:** an agent that survives longest while visiting the most rooms, starting every run from a fresh game. Training resumes at the last generation after any stop, and each generation leaves 25 replays for a 5×5 collage video.

## Architecture

&#91;embedded content: system architecture · training loop and replay pipeline\]

The top row trains: Python sends controller inputs, Node returns observations and events, thousands of times per second. The bottom row only ever reads replay files, so recording and video never slow training down.

## Game API contract (frozen v1)

The game exposes a pure simulation core, separate from rendering and DOM input. Everything the agent and the replayer touch goes through these five calls:

| Call | Input | Returns |
| --- | --- | --- |
| `reset(seed)` | integer seed; always a new game at the map start, empty inventory | first observation |
| `step(input)` | one controller frame (below) | observation, events this tick, `done` |
| `getState()` | none | full serializable game state (for checkpoints and desync checks) |
| `hash()` | none | short checksum of the state |
| `meta()` | none | game version, tick rate, button list, schema version |

**Controller frame** (the only thing that can change the game):

```json
{ "dpad": "none|up|down|left|right|up_left|up_right|down_left|down_right",
  "pressed": ["A", "B", "X", "Y", "L", "R", "ZL", "ZR", "PLUS", "MINUS"] }
```

**Observation** is structured data, not pixels: player position/HP/facing, a local tile grid around the player (e.g. 15×15 tile IDs), nearby entities, open menu and cursor position, inventory slots, equipped items. No rendering needed, so it runs fast.

**Events** are things the game already knows happened this tick (`item_picked_up`, `chest_opened`, `damage_taken`, `enemy_killed`, `area_entered`). The reward function in Python is built from these, so tuning rewards never requires changing the game.

Because the contract is frozen, add a `schema_version` and design the observation and event lists generously now; extra fields cost nothing, missing ones cost a contract change.

## Fitting it into the PixiJS game

The rule: game state lives in plain JavaScript objects, and PixiJS only draws them. Then the same simulation runs in Node with no canvas, and in the browser with Pixi drawing each tick.

**Three seams to cut in the current code:**

1. **Loop.** Game logic advances only through `sim.step(input)` at a fixed 1/60 s. In the browser, `app.ticker` accumulates real time, calls `step()` the right number of times, then renders. Ticker `deltaTime` never reaches game logic.
2. **State vs sprites.** Positions, HP, hitboxes and inventory live on plain objects (`state.player.x`), not on `sprite.x` or `getBounds()`. A render function copies state to sprites each frame. Collisions use plain rectangles or the tile grid.
3. **Input.** Keyboard and gamepad handlers stop acting on the game directly. They fill one controller frame per tick (the `{ dpad, pressed }` object above), and game logic reads only that. Headless runs and replays set the frame directly; one key map turns key presses and arrows into buttons.

```js
// browser: real keys/gamepad -> frame -> sim -> draw
const frame = readInput(keyboard, gamepad, KEYMAP); // { dpad, pressed }
const events = sim.step(frame);
renderer.sync(sim.state);

// headless (Node): Python -> frame -> sim, no renderer
const events = sim.step(JSON.parse(line));
```

**DOM menus** are fine if their state (which menu is open, cursor, slots) lives in the sim and the DOM only displays it. Menu navigation happens through the controller frame, never click handlers.

**Feedback loop (event bus).** The sim gets one function, `emit(type, data)`, called wherever something happens. Events collect in a per-tick queue that `step()` returns and then clears.

| Event | Data | Used for |
| --- | --- | --- |
| `room_entered` | room id | fitness (unique rooms) |
| `player_died` | cause | ends the episode |
| `damage_taken` | amount, source | stats, video overlay |
| `enemy_killed` | enemy type | stats, video overlay |
| `item_picked_up`, `chest_opened` | item id | stats |
| `item_used`, `item_equipped` | item id | stats |

Fitness needs only `room_entered` and `player_died`. The rest is free per-generation stats (kills per run, food eaten) and on-screen labels in replay videos. Because the map layout is fixed, room ids are stable across every game.

**If the refactor is too big:** run the unchanged game in headless Chromium (Playwright), drive input and read events through a `window.__sim` hook. It needs almost no game changes, but each game is a full browser (hundreds of MB of RAM), so 20 in parallel is heavy and slow. Good for a proof of concept, not weeks of training.

## Determinism and replay format

Record inputs, not frames. If the simulation is deterministic, replaying the input log reproduces the run exactly, at about 50–300 KB per 1-hour run instead of hundreds of MB of state.

What the game code must guarantee:

- **Fixed timestep.** The loop advances by a constant tick (e.g. 1/60 s), never by `requestAnimationFrame` delta or `Date.now()`. The browser just calls `step()` on a timer; headless calls it as fast as possible.
- **Seeded RNG.** Replace every `Math.random()` with one seeded generator (e.g. mulberry32) owned by the game state. Zombie spawns and loot stay random across games (a new seed per run), but replaying a seed reproduces them exactly.
- **No hidden inputs.** No wall-clock time, no DOM state, no unordered iteration that can differ between runs.
- **Same code path.** Headless and browser builds share the exact same simulation modules; only rendering and input differ.

Replay file (one per recorded run):

```json
{
  "schema_version": 1,
  "game_version": "git:3f2a9c1",
  "run_id": "gen_0040_m07",
  "generation": 40,
  "member": 7,
  "seed": 918273,
  "tick_rate": 60,
  "action_repeat": 4,
  "inputs": "<run-length encoded controller frames>",
  "checksums": { "0": "a91f", "600": "3c07", "1200": "e4b2" },
  "trace": [[0, 12, 40], [4, 12, 41]],
  "summary": { "ticks_survived": 5400, "rooms_visited": 9, "fitness": 12.6, "done_reason": "death" }
}
```

- **inputs** is run-length encoded (`[[frame, count], …]`), since agents repeat the same input for many ticks.
- **checksums** are `hash()` every N ticks. The replayer compares them and stops with a clear error on desync, instead of silently showing the wrong game.
- **trace** is an optional cheap position log `[tick, x, y]`; it lets you draw all 25 runs as ghosts on one map without re-simulating.
- **game\_version** pins the replay to the build that made it. Keep that build (git tag) so old replays stay playable.

## Training approach

Use neuroevolution: a population of small neural networks, where each generation plays fresh games and the best scorers become the parents of the next. It matches the generation model, needs no GPU, and stops and resumes cleanly between generations.

**One generation:**

1. Load the parent weights from the last saved generation (random weights at generation 0).
2. Make 25 members: the parent unchanged, plus 24 mutated copies (small random noise added to every weight).
3. Play all 25 in fresh games (map start, empty inventory), about 20 at a time in parallel.
4. Score each with the fitness below.
5. The best member (or the average of the top 5) becomes the new parent. Save it, save all 25 replays, start the next generation.

**Fitness** (the only reward):

```latex
\text{fitness} = \text{minutes survived (world time)} + w \cdot \text{unique rooms visited}
```

**World ticks only.** The world pauses while the inventory is open, so paused ticks earn no survival. They still count toward the episode cap, so an agent that sits in the menu just runs out of time. Equipping and eating stay free in world time, which is how the game already works for humans.

- **Episode cap.** Every game ends at death or `max_ticks` (1 hour of game time: \`max\_ticks\` = 216,000 at 60 ticks/s), or a strong agent never finishes and a generation never ends.
- **Rooms stop hiding.** Survival alone teaches "stand still somewhere safe". The weight `w` sets the trade-off; start where 1 new room is worth about 1 minute survived.
- **Unique rooms only.** Count each room once per game, so walking back and forth through a door earns nothing.
- **Lucky winners.** One member can win by chance (a kind enemy spawn). Using a new seed each generation and re-scoring the carried-over parent keeps luck from sticking.
- **Copy-the-best vs top-k.** Copying only the single best works but is greedy and noisy. Averaging the top 5 (or OpenAI-ES / CMA-ES) usually climbs steadier. Make it a config switch and start with copy-the-best.

**Raising the cap later (1 h → 3 h).** It is one number in `config.yaml`, safe to change between generations, if three things hold:

- **Score in absolute minutes, not a fraction of the cap.** Then a 50-minute run scores the same under a 1 h or 3 h cap, and fitness history stays comparable across the change.
- **The network never sees the cap.** Don't feed it "time remaining" or time scaled by the cap; give it in-game signals (hunger, HP) instead. Then raising the cap changes nothing it was trained on.
- **Log the cap per generation** in `state.json` and each replay, so charts and videos show where it changed.

It can also raise itself: when, say, 80% of a generation hits the cap, multiply it by 1.5. With 100+ rooms, the room term keeps separating strong agents long before the cap does, so expect to need this late, not early.

**Cost of a longer cap:** a generation lasts as long as its longest survivor, so a 3 h cap makes late generations about 3× longer. Early generations die fast and stay cheap.

| Piece | Choice | Why |
| --- | --- | --- |
| Bridge | one Node process per game, newline-delimited JSON over stdin/stdout | simplest; each process is one fresh game |
| Parallelism | worker pool, `workers` = CPU cores (20 configurable) | more workers than cores just queues; same total time |
| Policy | small network: tile grid + player stats in, d-pad × button out; \~10–50k weights | evolution works best with small networks |
| Actions | d-pad (9) × one button or none (11) | finite controller, as designed |
| Action repeat | hold each choice for 4 ticks | 4× fewer network calls |
| Episode | `reset(seed)`: new game, map start, empty inventory; ends at death or cap | nothing carries between runs |

**Compute.** A generation takes as long as its longest-surviving game, so game speed (ticks/second headless) sets everything. Measure it first: a 1-hour game is 216,000 ticks, about 22 s at 10,000 ticks/s headless or 3.6 min at 1,000 ticks/s. No GPU needed; a CPU-heavy EC2 instance with more cores is the upgrade path.

## Stop and resume

Training saves at the end of every generation, so you can close the laptop at any point and lose at most the generation in progress.

- **Saved each generation:** `state/latest.npz` (parent weights) and `state/state.json` (generation number, random-generator state, fitness history). Written to a temp file, then renamed, so a crash never leaves a half-written save.
- **On start:** `python evolve.py` reads `state.json` and continues at the next generation. A generation interrupted mid-way is discarded and replayed from the start.
- **Stopping:** Ctrl+C finishes nothing and loses nothing beyond the current generation. Laptop sleep just pauses the processes.
- **Kept forever:** the replays. Weights are overwritten each generation; keeping a copy of the best-ever parent (tens of KB) is cheap insurance.

## Replay rendering and collage video

The browser build gets a replay mode: load a replay JSON, call `reset(seed)`, then feed the recorded inputs into `step()` instead of the real controller, with rendering on. Checksums are verified as it plays.

1. **Watch one run:** open `index.html?replay=ckpt0040_run07.json` with play/pause/speed controls.
2. **Export video:** a Playwright script (Python) opens replay mode in headless Chromium and captures the canvas, stepping the game one tick per captured frame so output is smooth regardless of machine speed. Frames go to ffmpeg → MP4.
3. **Collage (two styles):**
   - *Grid:* render the 25 runs to separate clips, then `ffmpeg -filter_complex xstack` into a 5×5 grid. Each cell shows that agent's own camera.
   - *Ghosts:* one shared map with 25 coloured player sprites, drawn from the `trace` positions. Best for seeing how paths diverge. It needs only the map renderer, not 25 simulations.
4. **Progress video:** concatenate collages from generation 1, 10, 40, … to show learning over time.

## Repo layout and storage

Two repos, as planned. The game repo gains a headless entry point and a replay mode; everything else lives in the AI repo.

```
my-project/
  src/*.js              # existing game
  src/sim/              # pure simulation core (no DOM, no canvas)
  headless/server.js    # reads JSON lines on stdin, calls reset/step, writes results
  replay/               # browser replay mode + controls

ai-training-repo/
  env/game_process.py   # spawns headless/server.js, one fresh game per run
  env/fitness.py        # survival time + unique rooms
  evolve.py             # generation loop: mutate, evaluate, select, save, resume
  workers.py            # pool of N Node processes running games in parallel
  render/video.py       # Playwright + ffmpeg export, grid and ghost collages
  config.yaml           # population, workers, mutation size, room weight, max ticks
  runs/<run_name>/
    state/latest.npz    # parent weights, overwritten each generation
    state/state.json    # generation number, RNG state, fitness history
    replays/gen_0040/m00.json … m24.json   # kept forever
    logs/fitness.csv    # best / mean fitness per generation
```

**Size estimate:** a 1-hour run is about 54,000 decisions (action repeat 4), roughly 50–300 KB run-length encoded. 25 replays ≈ 2–8 MB per generation, so 1,000 generations ≈ 2–8 GB; gzipping the JSON cuts that 5–10×. Weights are tens of KB and overwritten. Record the game repo's commit in each run so old replays can be played on the build that made them.

## Milestones

1. **Headless core.** Split simulation from rendering; `node headless/server.js` runs random inputs. Measure ticks/second.
2. **Determinism test.** Run the same seed + random inputs twice; every checksum must match. Then replay it in the browser and confirm it looks right. Do this before any ML.
3. **Worker pool.** Python runs 20 random-input games in parallel, each a fresh game; measure games per hour.
4. **Evolution loop.** One generation end to end: mutate, score, select, save. Kill it mid-generation and confirm it resumes at the right generation.
5. **Recording + video.** 25 replays per generation, grid and ghost collages.
6. **Long runs.** Tune room weight, mutation size and episode cap over many laptop sessions.

## Risks

- **Hidden nondeterminism** (a stray `Math.random`, timing-based physics) breaks replays. Mitigated by checksums and milestone 2.
- **Slow generations.** A generation lasts as long as its longest survivor. Cap the episode and keep the headless game fast.
- **Pause exploit.** Opening the inventory pauses the world, so an agent could "survive" forever inside a menu. Handled: fitness counts world ticks only, while the episode cap counts every tick.
- **Fitness exploits.** Hiding in a safe spot, or flipping through one door. Unique rooms per game and the episode cap cover both.
- **Lucky winners.** A weak member can win once by chance. New seed each generation, re-score the parent, consider top-k parents.
- **Frozen contract.** Changing the game later invalidates old replays unless their build is kept. Tag every build used for training.

## Open questions

- [ ] How much game logic reads Pixi objects today (`sprite.x`, `getBounds()`, the Pixi ticker)? This sizes the refactor.
- [ ] Does movement use the ticker's `deltaTime`, and where are `Math.random` or `Date.now` used?
- [ ] Are the inventory and menus DOM elements or Pixi?
- [ ] Roughly how many minutes does a good player spend per new room? This sets the room weight w.
- [ ] Laptop specs: CPU cores and RAM? This decides how many of the 20 games truly run at once.
