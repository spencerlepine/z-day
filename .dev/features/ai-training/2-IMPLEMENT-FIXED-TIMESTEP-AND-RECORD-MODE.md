# Task 2: Fixed Timestep and Record Mode

You are working in the Z-Day game repo (`~/workplace/z-day`). Make game logic advance in fixed 1/60 s ticks instead of wall-clock frame time, then add a **record mode** where an external script owns the clock, steps the game tick by tick and screenshots it into an MP4 that plays at normal speed no matter how fast capture runs.

This is groundwork for AI training videos: each generation, a recorder plays 5 trained agents in fresh games and saves MP4s. Replay files (seed + inputs) were rejected because they break whenever code, maps or art change; a video is self-contained forever.

## Read first

- `.dev/features/ai-training/RPG Agent Headless Training & Replay Design.md`: sections **Timing and randomness** and **Video replays**.
- `.dev/features/ai-training/1-IMPLEMENT-CONTRACT.md`: task 1, which this builds on. It added `src/contract/` (controller frame, events, observation, `meta()`), routed all input through `Input.setFrame`, and added the dev bridge `window.__zdayAgent`. Read the code it produced, not just the doc. If task 1 isn't merged yet, stop and report.
- `AGENTS.md`: repo rules, dependency ladder, choke points, what fails the build. Note "Gameplay timers are `dt`-driven, never wall-clock" and "IndexedDB: never write per frame".
- `src/index.ts` `gameLoop()` (around line 1100): today's loop runs once per `requestAnimationFrame` with `rawDt = min(realDelta, MAX_FRAME_DT)`.
- `src/systems/render/RenderSystem.ts`: the Pixi `Application` setup.

## Scope

**In scope:**

1. **Fixed timestep:** logic runs in exact `SIM_DT = 1/60` ticks in the browser, with rendering decoupled.
2. **Remove wall-clock leaks** from gameplay and from anything visible during play.
3. **Record mode** (`?record=1`): fresh game, no internal loop, `tick(n)` on the bridge, fixed viewport, muted, isolated from the player's save.
4. **A reference recorder** in `tools/record-demo/` (Node + Playwright + ffmpeg) that proves the pipeline end to end.
5. **Tests** that pin the fixed step and block new wall-clock use.

**Out of scope:** seeded RNG / removing `Math.random` (videos don't need it), the headless Node sim, `getState()`/`hash()`, Python and training code, audio in videos.

**Must not change:** the game must feel the same to a human. Movement speed, attack timing, hunger drain, day length and every other per-second rate stay identical in real seconds.

## Current state (audited)

- One logic pass per `requestAnimationFrame`, with variable `rawDt` clamped by `MAX_FRAME_DT = 1/20` (`src/constants.ts`). Every system already takes `dt`, so most of the work is in the driver, not the systems.
- Wall-clock uses found (re-audit; the list may be incomplete):
  - `TransitionSystem.ts:136–142`: door transitions wait on `requestAnimationFrame` / `setTimeout`. **Gameplay-affecting**: a transition would stall or finish in wall time while recording.
  - `ItemSystem.ts:488,548` + `gameStore.ts:326,1285`: ground-item despawn uses `Date.now()` (`spawnedAt`, `GROUND_ITEM_LIFETIME`). **Gameplay-affecting**: under record mode or training, items vanish at the wrong game time.
  - `Popups.ts:39`: heal popup removed by `setTimeout`. Visible on video.
  - `DogSystem.ts:489`: tame date (`Date.now()`). Probably a cosmetic timestamp; confirm.
  - `gameStore.ts:1526` `lastSaveTimestamp`, `BootOverlay`, loading-screen fades, `MusicSystem`: outside live play or audio-only; fine to keep.
  - CSS animations/transitions in in-game DOM HUD/overlays run on wall time. Audit them.
- `RenderSystem` creates a Pixi `Application` that renders on its own ticker unless told otherwise.
- `freshDefaultState` seeds `DEV_INITIAL_INVENTORY` / `DEV_INITIAL_EQUIPPED`. The AI contract says a fresh game starts with an **empty inventory**. Find out what a real new game starts with and make record mode use exactly that.
- Playwright is not installed in the repo; `ffmpeg` is on the PATH.

## Design (follow unless you find a concrete blocker; if you do, stop and report)

### 1. Fixed timestep

- Add `SIM_DT = 1 / 60` beside `MAX_FRAME_DT` in `constants.ts`, and make `meta().tick_rate` read it.
- Split today's `gameLoop` into:
  - **`runTick()`**: exactly one logic iteration at `SIM_DT`, every existing branch unchanged (dead, pause, story, transition, chest, map, inventory, build, sleep, live). It reads one controller frame, and it ends with `input.clearJustPressed()` and the contract tick counters from task 1. No other code advances game time.
  - **`renderFrame()`**: everything purely visual that should run once per displayed frame (camera transform sync, Pixi render). Decide carefully what is logic and what is presentation; when in doubt, it's logic and stays in `runTick`.
  - **Browser driver**: on `requestAnimationFrame`, `acc += min(realDelta, MAX_FRAME_DT)`; while `acc >= SIM_DT`, run `runTick()` and subtract; then `renderFrame()`. Cap catch-up at 3 ticks per frame. No interpolation in v1 (pixel art).
- **Input latching:** on a 120–144 Hz display some animation frames run zero ticks. A key pressed and released between ticks must still register as one press on the next tick. The keyboard/gamepad frame sources latch presses until a tick consumes them. Test this.
- The Pixi `Application` stops auto-rendering; `renderFrame()` calls `app.render()` in one place.
- After this, `rawDt` no longer exists in the loop. Systems receive `SIM_DT`. Keep their `dt` parameters (the design stays `dt`-driven); just never feed them wall time.

### 2. Wall-clock leaks

- `TransitionSystem`: count fade/wait steps in ticks driven by `runTick`, not `requestAnimationFrame`/`setTimeout`. Same visual length at 60 ticks/s.
- Ground-item lifetime: measure in world time, not `Date.now()`. Constraint: `spawnedAt` is persisted, there are no migrations (AGENTS.md), and saves must not be written per frame. A workable shape: a persisted world-clock seconds field written only at the existing coarse save points, with `spawnedAt` stamped from it; treat legacy values far above the world clock as "spawned now". Pick the simplest correct option and explain it in the report.
- `Popups` and any other in-game DOM timing: drive by `dt` from `runTick` (like `PickupLogHUD` already does) instead of `setTimeout`.
- CSS animations on in-game surfaces: list them. In record mode, set `animation-play-state: paused` / disable transitions globally on in-game surfaces if they'd look wrong at variable capture speed; otherwise leave them and note it.
- Cosmetic real-world timestamps (tame date, save time) may stay `Date.now()`; add each to the allowlist in the timing test with a one-line reason.

### 3. Record mode (`?record=1`)

- **Bridge availability:** the bridge loads when `import.meta.env.DEV` **or** the build sets `VITE_AGENT_BRIDGE=1`. Add `npm run build:record` (`vite build --mode record` with that flag) so the recorder can use a fast production build via `vite preview`. The normal `npm run build` still ships without the bridge.
- **Boot:** skip the title, load, guide and settings screens and the boot/loading fades, and start a **fresh new game** directly. Story scenes and dialogs still happen; the agent operates them through frames like any other menu.
- **Save isolation (critical):** record mode never reads or writes the player's IndexedDB save. Use an in-memory storage adapter for the store's persistence in record mode. Test that a record-mode session leaves the stored save untouched.
- **No internal loop:** the `requestAnimationFrame` driver doesn't start. Time advances only through the bridge.
- **Bridge additions** (on `window.__zdayAgent`):
  - `ready(): Promise<void>`: resolves when assets are loaded and the first tick can run.
  - `tick(n: number): { observation, events, done }`: runs `runTick()` exactly `n` times using the frame set by `setFrame` (held for all `n`), then `renderFrame()` once. Returns the observation after the last tick and every event from the `n` ticks. `tick(n, { render: false })` skips the render entirely, for training, where nobody watches and software WebGL is the main cost; measure ticks/s with and without it.
  - `setFrame`, `observe`, `drainEvents`, `meta` from task 1 stay unchanged.
- **Fixed presentation:** viewport 1280×720, device scale factor 1, a fixed UI scale, screen shake on (it's part of the look), debug overlay off. Audio muted (`Howler.mute(true)`), skipping music/sound loading if that's easy.
- **`&live=1` (play mode):** same as record mode (fresh game, no internal loop, bridge-driven ticks, in-memory save), except audio stays on and the viewport follows the window instead of a fixed 1280×720. Used by the AI play mode in a visible (headed) browser, which calls `tick(1)` every 1/60 s of wall time.
- `?record=1` is ignored unless the bridge is present.

### 4. Reference recorder: `tools/record-demo/`

A standalone tool with its own `package.json` (like `tools/seed-map-generator/`), so Playwright never enters the game's dependencies.

- `node record.mjs --url http://localhost:4173/?record=1 --seconds 60 --out out/demo.mp4 [--ticks-per-frame 2] [--policy random|walk] [--live]`
- `--live`: opens a headed browser on `?record=1&live=1`, ticks in real time (`tick(1)` every 1/60 s), and keeps the window open on death until Ctrl+C. It proves play mode works.
- Launch headless Chromium (viewport 1280×720), `await ready()`. Then per video frame: choose a frame from the demo policy every 4 ticks (`random` = random d-pad + button; `walk` = hold one direction, open/close the inventory now and then), `tick(ticksPerFrame)`, `page.screenshot()` of the **whole page** (HUD and menus are DOM), and write the PNG to `ffmpeg -f image2pipe -framerate 30 -i - -c:v libx264 -pix_fmt yuv420p -crf 23`.
- Stop at `done` or the time limit. Write a sidecar `demo.json`: ticks run, game seconds, frames, capture wall time, capture fps, file size, MB per game minute, git commit, event counts by type.
- Check that WebGL works in headless Chromium (try the default, then `--use-angle=swiftshader`), and note which flags were needed and the capture fps of each.
- The real recorder will be Python in `tools/ai-player/`; keep this script small and readable as its reference.

### 5. Tests (`src/__tests__/`)

- **`contract/fixedStep.test.ts`** (contract test, same header rule as task 1):
  - one `runTick()` advances world time by exactly `SIM_DT`;
  - the driver accumulator, fed 1 s of fake animation frames at 30, 60, 144 and uneven 7–40 ms intervals, runs 60 ticks (±1 at the boundary) every time;
  - catch-up caps at 3;
  - a hunger drain over 600 ticks equals the same drain under every frame-timing pattern;
  - `meta().tick_rate === 60`.
- **`inputLatch.test.ts`**: a press and release inside one zero-tick frame becomes exactly one `justPressed` on the next tick; a held key across many zero-tick frames gives one press.
- **`timing.test.ts`** (build guard, like `assetUsage.test.ts`): scan `src/` (excluding tests) for `Date.now`, `performance.now`, `setTimeout`, `setInterval` and `requestAnimationFrame`. It fails on any hit not in an explicit allowlist of `{ file, reason }` entries (boot/loading UI, audio, the browser driver, cosmetic timestamps, debug perf stamps). New gameplay code can't sneak wall time back in.
- **`recordMode.test.ts`**: URL/env gating (no bridge → `?record=1` ignored), the fresh-game state used by record mode (empty inventory per the contract), and save isolation with the mocked `idb-keyval`.

## Constraints

- Follow AGENTS.md: the dependency ladder (run its grep checks), `noUnusedLocals`, enums over string unions, docblocks over comments, never persist transient values, and IndexedDB only at coarse points.
- Don't touch `src/contract/` types or task 1's contract tests except to add `SIM_DT` to `meta()` if task 1 hardcoded it.
- Suggested order:
  1. `runTick`/`renderFrame` split plus the driver, playtested by hand on 60 Hz and, if available, 120 Hz or higher;
  2. wall-clock fixes plus the timing test;
  3. record-mode boot, save isolation and bridge `tick`;
  4. the recorder tool;
  5. measurements.
- Add one short AGENTS.md line: logic advances only in `runTick` at `SIM_DT`; `timing.test.ts` allowlists wall-clock use.

## Done when

- `npm run build` and `npm run build:record` both pass.
- Human play feels unchanged (walk speed, roll, attack cadence, day length, door transitions, item despawn), on keyboard and controller.
- `npm run build:record && npx vite preview` plus `node tools/record-demo/record.mjs --seconds 60 --policy walk` produces an MP4 whose `ffprobe` duration is 60 s (±1 frame) at 30 fps whatever the capture speed, showing the HUD, a room transition and the inventory opening.
- The player's existing IndexedDB save is unchanged after a recording.
- The final report includes:
  - capture fps, MB per game minute and the Chromium flags used;
  - every wall-clock site and how it was resolved (fixed or allowlisted);
  - the ground-item lifetime design;
  - how the new-game start state was resolved;
  - any decision that differs from this doc.
