# Z-Day performance investigation — summary

Branch `perf-debug`, 3 commits. `npm run build` passes. `DEBUG_MODE` is back to `false`.
**Not merged to `main`** — that's yours to do.

---

## 1. Was 120–130 MB too high?

**I could not reproduce 120–130 MB, and the number that matters measured 17 MB.**

Every run, overlay off, post-GC: **16.8 MB JS heap** — the same metric your overlay's
`MEM:` line prints (`DebugHud.ts:59`). With the overlay on: 19.1–19.7 MB.

I tried three ways to reach 120 MB and could not:

| Attempt | Result |
|---|---|
| 3-minute soak, continuous movement + combat | heap **flat at 17.8–18.5 MB** — no growth curve |
| GPU texture memory (hooked `texImage2D`) | **45.5 MB** decoded, real — but off-heap, invisible to `performance.memory` |
| OS RSS | dominated by unrelated Chrome processes; not attributable |

JS heap (~17 MB) + GPU textures (~45 MB) ≈ **63 MB**, and nothing in the game sums them
into one readout.

**So: 17 MB is not too high for a 2D pixel game — it's low. But there is one real
finding behind your instinct:** 43 PNGs are **1024×1024** while rendering into 16×16
tiles. Only 11 of them had uploaded in the session I measured, and those 11 alone are
**44.2 MB — 97% of all texture memory.** That is genuine waste and the single biggest
memory lever in the codebase. It's GPU memory, not heap, so fixing it won't change the
`MEM:` number at all. You've deferred asset work, so it's written up as R1 in
`04-recommended-not-implemented.md` rather than done.

**One open question I could not close:** where your 120–130 MB reading came from. Most
likely a browser Task Manager / DevTools row (renderer + GPU + extensions + devtools),
not the game's overlay. If you can tell me which readout showed it, I can chase the gap.

## 2. Final numbers vs. baseline

**On the headline memory question: no improvement, because there was no problem to fix.**
Heap was 16.8 MB before my changes and 16.8 MB after. I'm not going to claim a win I
didn't measure.

What did measurably improve is an **unbounded leak** that would have degraded long
sessions:

| Metric | Before | After |
|---|---|---|
| `AnimationSystem.states` over a 3-min soak (35 live enemies) | **179 → 235**, monotonic, no ceiling | **bounded at 38** |
| Retained heap | 16.8 MB | 16.8 MB (unchanged) |
| FPS | 60.0 | 60.0 |
| Logic ms/frame | 0.2–1.9 | 0.2–1.9 |

The heap total barely moved (~100 bytes/entry), which is exactly why it hid inside a flat
18 MB graph. But it had no ceiling, so it mattered.

## 3. Ranked root causes and what resolved each

1. **`AnimationSystem.states` never released for enemies, dogs, or particles** — unique
   never-reused ids, `reset()` only ever called from `PlayerSystem`
   (`AnimationSystem.ts:31, 71`). **Fixed** — release added at all three removal sites.
   Verified: 235-and-climbing → bounded at 38, and correctly collapsing 38 → 11 across a
   map transition.
2. **One-shot ambient `Howl`s never unloaded** (`MusicSystem.ts:180`) — bypassed the
   system's own cache; Howler retains every instance. **Fixed** via `once('end') → unload()`.
   Code-verified, not MB-quantified (too slow to isolate in 3 minutes) — stated as such.
3. **Debug-overlay work running while the overlay was off** — 7 unguarded
   `performance.now()` calls/frame and a per-frame DOM style write from the hottest line in
   the loop. **Fixed.** Measured effect: **none** — 15 ms of headroom absorbed both. Shipped
   as cleanup, explicitly **not** claimed as a speedup.
4. **43 oversized textures (~44 MB GPU)** — the real memory story. **Not fixed** (deferred
   asset work). R1.
5. **Everything the static audit flagged as CPU cost** — physics concats, 650
   registry lookups/frame, unhoisted `buildIsSolid`, linear-scan A*, per-frame HUD string
   keys. All **real and located**, all **left unshipped**: total game logic is 0.2–2.8 ms
   of a 16.7 ms budget, so these optimise time the game already spends idle. Shipping them
   would mean touching combat/physics/AI for zero user-visible gain. R3–R7.

**Also answered:** dropping to 30 FPS would be a **pure downgrade** — no effect on
retained memory (orthogonal to tick rate) and near-zero on CPU (the loop already idles
85–99% of each frame). You'd pay smoothness and input latency for nothing. Don't do it.

## 4. Can it handle 50+ enemies?

**Yes — comfortably. It already runs ~800 at 60 FPS.** Measured, not estimated, by
stress-spawning through the real `spawnBatch` path:

| Live enemies | FPS | Logic ms/frame | Retained heap |
|---|---|---|---|
| 35 (default) | 60.0 | 0.2 – 1.9 | 19.1 MB |
| **67** | **60.0** | **0.3 – 0.4** | 22.1 MB |
| 117 | 60.0 | 1.6 – 1.7 | 24.7 MB |
| 411 | 60.0 | 0.6 | 38.9 MB |
| **814** | **60.0** | **1.4 – 2.8** | 57.4 MB |

At 814 enemies the whole simulation uses 17% of the frame budget. Every hypothesised
blocker was tested and none binds at 50: pathfinding is already throttled to one A* per
enemy per 0.5 s, Howler caches one buffer per sound path (not per enemy), and 400 display
objects is nothing to Pixi. Cost is ~46 KB heap per live enemy — so 50 enemies is +2 MB.

**Nothing is left to fix for your boss fight.** One caveat: this measures 50 enemies
*chasing*, not 50 all landing hits at once with blood, damage numbers, and sound firing
together. `combat=` did spike to 1.9 ms during melee, so **effects, not enemy count**, are
the likelier pressure point. Worth a re-measure once a real boss wave exists.

## 5. Verified by play-test / left unverified

**Verified** (`DEBUG_MODE = true` during runs, then reverted; zero page errors throughout):

| Requirement | Evidence |
|---|---|
| Enter the game | `__enemySystem` live after `KeyD` |
| Movement | (550,530) → (509,528) |
| Combat / kill | `enemy killed` + `loot dropped` logs |
| Loot pickup | `[DEBUG] item pickup: bone x1`, count 0 → 1 |
| Inventory open / scroll / close | `gameplay → inventory`, `inventory → gameplay` |
| Map transition | `map transition: → overworld_1 spawn tile:(33,42)` |
| Chunk repopulates after transition | enemies 13 → 2, `animStates` 16 → 5, movement live in new map |
| `npm run build` | passes |

**Left unverified / caveats — stated plainly:**

- **The 120–130 MB figure itself.** Never reproduced. Needs one datapoint from you.
- **The A2 ambient-`Howl` fix is code-verified, not MB-measured.** Its leak rate (one per
  10–60 s) is too slow to isolate in a 3-minute soak.
- **No FPS number exists for overlay-OFF**, because the `[PERF]` line is itself gated
  behind the overlay (`index.ts:704`). Overlay-ON is already a locked 60.0, so OFF cannot
  be slower — but it's an inferred bound, not a measurement.
- **The harness's own `frameTimeMs` field is an artifact** — it returned an identical
  5.56 ms mean in every run including 814 enemies. All frame conclusions come from the
  game's `[PERF]` line instead. The field is left in the JSON but is not load-bearing.
- **Dog behaviour was not specifically exercised.** `DogSystem.clearAll` got an
  `animationSystem.reset()` call; it's on the same verified transition path, but I didn't
  tame a dog and confirm it follows across rooms.
- Measurements are from one machine, one browser, one window size, GPU-accelerated headed
  Chrome.

## 6. Gotchas worth keeping

Two traps cost me invalid measurements, and would mislead anyone repeating this:

1. **`DEBUG_MODE` does not control the overlay at runtime.** `index.ts:132` overwrites it
   from the persisted store (`debugOverlay`, default `false`). Editing the constant alone
   measures nothing — my first "debug-on" run was silently a debug-off run. Toggle
   `debugRuntime.setOverlay()` and **assert** the result.
2. **Headless Chrome falls back to software WebGL** (SwiftShader), making frame times
   meaningless — and a run can silently never leave the title screen. My first baseline
   reported "17.8 MB / 199 FPS" from the title screen. `perfmeasure.mjs` now runs headed
   and hard-fails if it isn't in gameplay.

## Files

`00-baseline.md` · `01-findings-game-loop.md` · `01-findings-memory-retention.md` ·
`01-findings-debug-overlay.md` · `02-enemy-scaling.md` · `03-changes.md` ·
`04-recommended-not-implemented.md`
