# 03 — Changes made

All on branch `perf-debug`. `npm run build` passes. Every change play-test verified
(see bottom). Commits are one-liners, one per verified milestone.

Guiding rule: **only change what a measurement justifies.** Because the loop turned out
to have 15 ms of spare headroom per frame (`01-findings-game-loop.md`), the large
optimisation list from the static audit was deliberately **not** shipped — it would mean
touching combat/physics/AI to reclaim time the game already wastes on vsync. Those are in
`04-recommended-not-implemented.md`.

## A. Production fixes

### A1. Release animation state when an entity or particle is removed

**Why:** `AnimationSystem.states` (`AnimationSystem.ts:31`) is keyed by a unique,
never-reused entity id. Nothing released enemy, dog, or particle entries, so the map grew
for the whole session — an unbounded leak.

**Files:**
- `src/systems/EnemySystem.ts` — `killEnemy()` and `clearAll()` now call
  `animationSystem.reset(enemy.id)`
- `src/systems/DogSystem.ts` — `clearAll()` now calls `animationSystem.reset(dog.id)`
- `src/systems/EffectSystem.ts` — `update()` (on particle expiry) and `clearAll()` now
  call `animationSystem.reset(p.id)`

**Measured before/after** — 3-minute soak, continuous movement + combat, live enemies
pinned at 35 both times:

| | `animStates` over 3 min | Retained heap |
|---|---|---|
| Before | **179 → 235**, monotonic, no ceiling | 17.8 – 18.5 MB |
| After | **bounded at 38** (tracks live entities) | 16.3 – 18.1 MB |

Heap total barely moved (~100 bytes/entry) — reported honestly: this fixes an unbounded
growth curve, not the 120 MB question.

**Invalidation point:** this change *is* the invalidation — it is release-on-removal at
the same sites that already remove the sprite from the container. No new cache added.
Verified across a real map transition: `animStates` correctly collapsed 38 → 11 on
entering `overworld_1` and rebuilt as that chunk populated, confirming `clearAll()`
releases and `spawnForChunk` repopulates.

### A2. Unload one-shot ambient sounds

**Why:** `MusicSystem.playRandomAmbient` (`MusicSystem.ts:180`) builds a fresh `Howl` per
playback, bypassing its own `getOrLoad` cache, and never unloaded it. Howler retains every
instance in a global registry, so each ambient permanently held a decoded buffer.

**File:** `src/systems/MusicSystem.ts` — added
`howl.once('end', () => howl.unload())` and the same on `'loaderror'`.

**Verification:** code-verified + build + play-test (no audio regressions, no page errors).
**Not quantified in MB** — the growth rate (one leak per 10–60 s) is too slow to isolate
in a 3-minute window. Reported as a code-verified fix, not a measured one.

### A3. Declare `Howl.unload()` in the type shim

**File:** `src/howler.d.ts`. The hand-written declaration omitted `unload()`, which exists
at runtime; A2 failed `tsc` without it. Additive, with a doc comment.

## B. Debug-overlay overhead removed (correctness, not speed)

### B1. Skip clock reads when the overlay is off

**Why:** 7 `performance.now()` calls per frame (`index.ts` t0…t6) fed the `[PERF]` line,
which only prints when the overlay is on — but the reads happened unconditionally.

**File:** `src/index.ts` — added a local `const perf = debugRuntime.overlayEnabled` and a
`stamp()` helper returning `0` when off; t0…t6 now call `stamp()`.

### B2. Stop writing a DOM style every frame

**Why:** `DebugHud.update` set `el.style.display = 'none'` on *every frame* while hidden.
It runs from the top of the game loop before every early-return — the hottest line in the
file.

**File:** `src/ui/DebugHud.ts` — added a `hidden` latch so the write happens once on
transition.

**Measured effect of B1+B2: none detectable.** FPS was already pinned at 60.0 with ~15 ms
headroom, which absorbed both. Shipped because they are unconditional waste with
near-zero risk, but **explicitly not claimed as a performance improvement.**

## C. Test-only instrumentation

Needed to measure at all; all additive and inert in normal play.

| File | Addition | Purpose |
|---|---|---|
| `src/systems/EnemySystem.ts` | `debugSpawnMany(count)` | stress-spawn past the difficulty cap via the real `spawnBatch` path |
| `src/systems/AnimationSystem.ts` | `debugStateCount()` | sample `states.size` to detect the A1 leak |
| `src/index.ts` | `window.__gameStore`, `__debugRuntime`, `__enemySystem`, `__animationSystem`, `__itemSystem` | harness hooks; store mutations still go through store actions |

`window.__debugRuntime` specifically exists because `DEBUG_MODE` cannot be used to toggle
the overlay for measurement — `index.ts:132` overwrites it from the persisted store. See
`01-findings-debug-overlay.md`.

### New harness files (`tools/play-tester/`)

- `perfmeasure.mjs` — heap + frame sampling, `--debug` / `--enemies N` / `--soak N`.
  Asserts it reached gameplay and that the overlay state matches the request, because the
  first run of each silently didn't.
- `texprobe.mjs` — hooks `texImage2D` to measure real GPU texture uploads.
- `verify.mjs`, `verifydoor.mjs`, `verifyloot4.mjs` — the play-test verification set below.
- `tools/play-tester/.gitignore` — ignores `output/` so screenshots and logs stay untracked.

## Play-test verification

Ran with `DEBUG_MODE = true`, then reverted to `false` (confirmed) and rebuilt.

| Requirement | Result | Evidence |
|---|---|---|
| Enter the game | PASS | `__enemySystem` present after `KeyD` |
| Movement | PASS | position (550,530) → (509,528) |
| Combat / kill | PASS | `enemy killed` + `loot dropped` logs |
| Loot pickup | PASS | `[DEBUG] item pickup: bone x1`, count 0 → 1 |
| Inventory open/scroll/close | PASS | `gameplay → inventory`, `inventory → gameplay` |
| Map/room transition | PASS | `map transition: → overworld_1 spawn tile:(33,42)` |
| Chunk repopulates after transition | PASS | enemies 13 → 2, `animStates` 16 → 5, movement live in new map |
| Page errors | **none** across all runs | — |
| `npm run build` | PASS | — |

Loot pickup initially read as a failure because the dev inventory starts with 60 filled
slots; freeing slots via `removeFromInventoryAt` then dropping through the real
`spawnDropBatch` path confirmed pickup works.
