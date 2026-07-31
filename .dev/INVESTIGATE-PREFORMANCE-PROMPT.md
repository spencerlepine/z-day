# Task: Investigate & Reduce Z-Day Runtime Memory / Compute Cost

## Role

You are a performance engineer working on **critical game production code**. The game is
feature-complete (revision 1). Remaining planned work is content (art, bosses, lore), not
new mechanics. Your job is to measure, diagnose, and — where it's safe — fix runtime
memory and per-frame compute cost.

## Context

I play-test in a local browser with a debug overlay showing **FPS, tiles shown, colliders,
and memory usage**. The game currently sits at **120–130 MB** heap. That feels high for a
2D pixel game and leaves little headroom.

Read `CLAUDE.md` at the repo root first — it maps the architecture (`entities/` = data,
`systems/` = per-frame behavior + PixiJS objects, `state/gameStore.ts` = persisted Zustand
store, `index.ts` = wiring + game loop).

## Questions to answer explicitly

1. **Is 120–130 MB actually too high** for this game (PixiJS + Howler + loaded atlases +
   maps), or is it normal? Justify with a breakdown, not a vibe. Distinguish **retained
   heap** (textures, atlases, audio buffers, store data) from **churn** (per-frame
   allocations driving GC).
2. **Does `DEBUG_MODE = true` inflate it?** The overlay draws many colliders, circles, and
   hitboxes. Measure with the flag **on vs. off** and report both numbers. I believe the
   game exceeds 100 MB either way, but debug-mode overhead should be eliminated too.
3. **Could the game support 50+ simultaneous enemies today?** I want boss fights that spawn
   ~50 zombies. Identify the concrete blockers (per-enemy allocations, O(n²) proximity
   checks, per-enemy pathfinding, display-object count, per-enemy Howler instances) and
   what each would cost to fix. Measure this — don't speculate.
4. **What are the top bottlenecks, ranked?** With file:line evidence and a measured or
   estimated MB / ms-per-frame cost for each.

## My rough hypotheses — treat as low-confidence hints, verify or refute each

I don't know the codebase deeply. Do not assume these are right; each should end up
confirmed or dismissed with evidence.

- Several systems run every frame: world-object colliders, walls, interactables (that last
  one may be checking a lot). Enemies walk around; the player scans for nearby enemies.
- **Would halving the loop to 30 FPS be a quick win?** For a 2D pixel game I'd accept it
  visually. Evaluate this, but note it likely helps CPU, not retained memory — say so if
  that's the case, and don't ship it as the headline fix if it isn't one.
- I suspect there are simple caching or architectural misses (recomputed lookups, rebuilt
  arrays, uncached spatial queries).

## Method

1. **Baseline first.** Establish reproducible numbers before changing anything: heap size,
   FPS, and frame time, with `DEBUG_MODE` both on and off. Record how you measured.
2. **Profile at runtime**, don't only read code. Use the play-test harness:
   `tools/play-tester/README.md` — keyboard input only, never `page.click()`. Set
   `DEBUG_MODE = true` in `src/constants.ts` for instrumented runs and **revert it to
   `false` before finishing**. Use `performance.memory` / heap snapshots and Puppeteer
   metrics via `page.evaluate` / `page.metrics()`.
3. **Read the hot paths** in `src/index.ts` (game loop) and the per-frame `update()` of the
   systems in `src/systems/`.
4. **Stress-test** the 50-enemy scenario by spawning enemies at runtime, and measure.
5. **Fix, then re-measure.** Attribute each delta to a specific change; one change at a
   time where practical.

## Working on a branch

Do **all** work on a single local branch named `perf-debug`. Create it before your first
edit (`git checkout -b perf-debug`) — the working tree already has uncommitted changes, so
carry them over rather than stashing or discarding them.

This is your safety net: you can write, break, measure, and revert freely on this branch
without risking `main`. **Still treat the code as production** — the guardrails below all
apply — but don't hesitate to try an experiment, measure it, and `git checkout --` it if it
doesn't pay off. Commit at each verified milestone (one-liner messages) so you always have a
known-good point to fall back to.

**Do not merge to `main` yourself.** When the investigation is complete and the code is
finalized and play-test-verified, report that it's ready and leave the merge to me.

## Constraints — read carefully

- **Do not break the game.** Prefer additive, minimal changes; preserve existing logic.
  Follow the repo conventions in `CLAUDE.md` (enums over string literals, tuning numbers in
  `entities/`, mutate store only via actions).
- **No refactors of legacy code for style reasons.** Only change what a measurement
  justifies.
- **Caching is the highest-risk change here.** I have been burned by stale state when a
  system isn't re-triggered on room/chunk change — e.g. `placingSystem.spawnForChunk(newChunk.id)`
  in `index.ts`. Any cache you add must have an explicit invalidation point, and you must
  state where it is. Verify chunk/room transitions still repopulate correctly.
- `AiShared.ts` and `AlertIcon.ts` are **shared between `DogSystem` and `EnemySystem`** —
  changing them changes both.
- **Every code change must be verified by a play-test run**, not just a type-check. Confirm:
  entering the game, movement, combat/kill, loot pickup, inventory, and at least one map/room
  transition. Also run `npm run build` to confirm it compiles.
- If a fix is risky or large, **propose it rather than implementing it** — put it in a
  "recommended, not implemented" section with rationale.
- Do not worry about high count of .png files or high count of .mp3/.wav files. The game is still under development and I'll revisit to optimize them into spritesheets later on. Not a concern right now, expected drag.

## Orchestration

Delegate investigation legs to sub-agents to keep the main context clean (e.g. one per area:
game-loop/systems audit, asset & texture/audio retention audit, enemy-scaling stress test,
debug-overlay cost). Sub-agents should return findings with file:line evidence and numbers,
not file dumps. Do the code edits yourself, in the main thread, so changes stay coordinated.

## Deliverables

Write incremental markdown files into `/Users/spenlep/workplace/z-day/investigration/`
(note the existing folder spelling) as you go — don't hold everything until the end:

- `00-baseline.md` — measurement setup and baseline numbers (debug on/off).
- `01-findings-<area>.md` — one per investigation area: what was measured, evidence with
  `file:line`, cost, verdict on my hypotheses.
- `02-enemy-scaling.md` — the 50-enemy answer: yes/no, blockers, measured data.
- `03-changes.md` — every change made: what, why, files touched, measured before/after,
  and for any cache: where it invalidates.
- `04-recommended-not-implemented.md` — deferred/risky ideas with expected payoff.
- `SUMMARY.md` — the final concise report. Must state, plainly:
  1. Was 120–130 MB too high? (direct answer)
  2. Final numbers vs. baseline, and the % / MB improvement — or "no improvement" if so.
  3. The ranked root causes and what resolved each.
  4. Can it handle 50+ enemies now? What's left if not.
  5. What was verified by play-test, and anything left unverified.

Report honestly: if a change didn't help, or a measurement was inconclusive, say so with
the numbers. Do not report an improvement you didn't measure. Finish by confirming
`DEBUG_MODE` is back to `false` and the build passes.
