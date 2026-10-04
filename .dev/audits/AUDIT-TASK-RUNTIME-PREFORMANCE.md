# Task: Z-Day Performance Audit

> **Standalone, repeatable task.** Hand this file to an agent with no other context and it
> should be able to build, run, play-test, measure, and produce a report. Nothing here
> depends on the current state of game logic — only on the harness contracts in
> "Instrumentation contracts" below. If one of those contracts has drifted, fix the
> contract reference in this file as part of the audit.

## Role

You are a performance engineer auditing a browser game. Your job this run is to **measure
and report**, not to optimise. You may edit code freely for instrumentation, but every
such edit is temporary and must be reverted before you finish.

The output is a single report that a *different* agent — with no memory of this run — can
use to implement fixes. That means every finding needs `file:line`, a measured number, and
enough surrounding explanation to act on.

## Read first

1. `CLAUDE.md` at the repo root — architecture map (`entities/` = data/tuning,
   `systems/` = per-frame behavior + PixiJS objects, `state/gameStore.ts` = persisted
   Zustand store, `src/index.ts` = wiring + game loop).
2. `tools/browser-play-tester/README.md` — the play-test harness. **Keyboard input only.**
3. Any prior `PREFORMANCE-REPORT-*.md` in `.dev/`, if one exists — this task's own previous
   output. The most recent is your baseline for regression comparison.

## Scope: what is and is not a performance concern

This game is under active development. Several things look like problems but are known,
accepted, and **explicitly out of scope** — do not report them:

- **Asset file counts and organisation.** Many small `.png`s, unconsolidated tilesheets,
  `.wav` instead of `.ogg`/`.mp3`, a large `dist/`. Known, deferred, intentional.
- **Bundle-size warnings from `vite build`.** See "Build & load" below for the standing
  verdict and the only conditions under which it becomes a finding.
- **Code style, naming, dead code, or architecture** unless a measurement attributes cost
  to it.
- **Anything whose measured cost is zero.** If the loop idles through it, it is not a
  finding. Note it in an appendix if you like, but it does not go in the problems list.

In scope: anything that costs frame time, grows without bound, retains memory that isn't
needed, or degrades how the game *feels* to play.

## Target thresholds

These are the pass/fail bars. Report each as **PASS / WATCH / FAIL** with the measured
number beside it. `WATCH` means within 20% of the fail bar.

### Frame budget

| Metric | Target | Fail |
|---|---|---|
| FPS, normal gameplay | 60.0 locked | < 58 sustained |
| Total game logic per frame (`logic=` in the `[PERF]` line) | < 4 ms | > 8 ms |
| Any single subsystem per frame (`combat=`, `interact=`, `player=`, `enemy=`, `item=`, `hud=`) | < 2 ms | > 4 ms |
| Frame time p95 | < 20 ms | > 33 ms (a dropped frame) |
| Frame time max (excluding the first 2 s after load / a map transition) | < 33 ms | > 100 ms (a visible hitch) |
| Input-to-response latency, subjective | no perceptible lag | any perceptible lag |

The frame budget at 60 FPS is 16.7 ms, and the renderer needs part of it. Treat 8 ms of
game logic as the point where the game stops having comfortable headroom.

### Memory

| Metric | Target | Fail |
|---|---|---|
| JS heap retained after GC, in gameplay | < 60 MB | > 150 MB |
| Heap growth over a 3-minute soak (post-GC, start vs. end) | < 5 MB | > 20 MB, or any monotonic curve with no ceiling |
| GPU texture memory (decoded RGBA) | < 100 MB | > 300 MB |
| Per-live-enemy heap cost | < 100 KB | > 500 KB |
| Any unbounded collection (map/cache/array keyed by entity id) | bounded, or bounded by a real ceiling | grows monotonically across a soak |

**An unbounded collection is a FAIL even if the MB number is small.** A leak that costs
100 bytes per entry still has no ceiling. This is the single most valuable class of finding
in this audit — see "Leak sweep" below.

### Scale

| Metric | Target | Fail |
|---|---|---|
| Simultaneous enemies at 60 FPS | ≥ 100 | < 50 |
| Enemies all attacking at once (effects + sound firing together) at 60 FPS | ≥ 25 | < 10 |
| Display objects in `worldContainer` | < 2000 | > 10000 |
| Map/room transition duration | < 500 ms | > 2 s, or a visible black frame |

### Debug-overlay overhead

The overlay is a dev tool, but its cost must be near-zero **when off**, and it must not be
so expensive when on that it distorts every measurement taken with it.

| Metric | Target | Fail |
|---|---|---|
| Heap delta, overlay ON vs. OFF | < 5 MB | > 20 MB |
| Logic ms delta, overlay ON vs. OFF | < 1 ms | > 3 ms |
| Work performed while overlay is OFF | none | any per-frame allocation, timing call, or DOM write |

### Playability (subjective, but report it)

Numbers can all pass while the game feels bad. Play it and answer:

- Does movement feel responsive, or is there input lag?
- Any stutter when entering combat, killing an enemy, opening the inventory, or crossing a
  map boundary?
- Does the game get worse the longer you play it? (This is the soak's subjective twin.)
- Does anything visibly pop in late — sprites, tiles, sound?

## Instrumentation contracts

These are the hooks the harness depends on. Verify each still exists before relying on it;
if one has moved, note it in the report so this file can be updated.

| Hook | Where | Notes |
|---|---|---|
| `[PERF]` console line | `src/index.ts` (~:731) | Emits FPS, frameTime, per-subsystem ms, sprite count. **Gated behind the overlay being on** — there is no overlay-off FPS number without adding one. |
| `debugRuntime.setOverlay(bool)` | `src/constants.ts` | The **only** correct way to toggle the overlay. |
| `window.__debugRuntime` | `src/index.ts:122` | Runtime toggle from Puppeteer. |
| `window.__gameStore` | `src/index.ts:121` | Read/mutate persisted state. |
| `window.__enemySystem` | `src/index.ts:262` | Stress-spawning; also the liveness check for "are we actually in gameplay". |
| `window.__animationSystem` | `src/index.ts:263` | Leak-sweep target (`.states` size). |
| `window.__itemSystem` | `src/index.ts:281` | |

### Two traps that silently invalidate measurements

Both of these silently produce garbage numbers. Guard against them
explicitly and state in the report that you did.

1. **`DEBUG_MODE` in `constants.ts` does not control the overlay at runtime.**
   `src/index.ts:134` overwrites it from the persisted store (`debugOverlay`, default
   `false`). Editing the constant alone measures nothing. Call
   `__debugRuntime.setOverlay(...)` and **assert the result** before measuring.
2. **Headless Chrome falls back to software WebGL** (SwiftShader), making frame times
   meaningless — and a run can silently sit on the title screen forever while reporting
   healthy-looking numbers. **Run headed**, and **hard-fail if `window.__enemySystem` is
   absent** before recording anything.

## Method

### 0. Setup

```bash
npm install
npm run build                      # must pass; note the time and any warnings
npm run dev                        # background; default http://localhost:5173
cd tools/browser-play-tester && npm install
```

Work on a throwaway branch (`git checkout -b perf-audit-<date>`) so instrumentation edits
are trivially revertible. Carry over any existing uncommitted changes rather than stashing
them. **Do not merge to `main`.**

### 1. Baseline, before touching anything

```bash
cd tools/browser-play-tester
node perfmeasure.mjs                       # overlay off
node perfmeasure.mjs --debug               # overlay on
node texprobe.mjs                          # GPU texture memory + decoded sizes
```

`perfmeasure.mjs [--debug] [--enemies N] [--soak N] [--label NAME] [url]` emits JSON to
stdout and appends to `output/perf-results.jsonl`. Record the exact commands you ran —
the report must be reproducible.

Known harness caveat: `perfmeasure.mjs`'s own `frameTimeMs` field has previously returned a
constant regardless of load. **Cross-check it against the game's `[PERF]` line** and if
they disagree, trust `[PERF]` and say so.

### 2. Full play-test pass

```bash
node playtest.mjs                          # scripted: enter → combat → loot → inventory
```

Then drive the game yourself for the things the script doesn't cover, and watch for hitches
as you go. Cover at minimum:

- enter game from title
- movement in open space and against walls
- combat: attack, kill, loot drop, pickup
- inventory: open, navigate grid, equip, close
- a ranged/thrown weapon if one exists (effects are a known pressure point)
- at least one map/room transition, and confirm the new chunk repopulates
- pause menu and world map overlay
- any friendly-NPC / companion behavior across a transition

Note the wall-clock cost of each transition and any frame spike in the `[PERF]` stream.

### 3. Soak test

```bash
node perfmeasure.mjs --soak 180 --label soak
```

Compare post-GC heap at start vs. end, and check every sampled collection for a monotonic
curve. A flat total heap does **not** clear a leak — see the next step.

### 4. Leak sweep — the highest-value part of this audit

Enumerate every long-lived collection keyed by something transient (entity id, sprite id,
sound path, map id) and check whether entries are ever released. For each, sample its
`.size` / `.length` at intervals over the soak and across a map transition.

Look for the shape, not the size: a collection that goes 40 → 90 → 150 with no ceiling is a
FAIL regardless of MB. A collection that rises and then collapses at a transition is
correct.

Candidate categories (find the current instances yourself; do not assume this list is
complete or still accurate):

- animation state keyed by entity id
- audio instances (per-play `Howl`s that bypass a cache are the classic offender)
- pooled or per-entity display objects
- chunk / collider / grid caches
- event listeners and store subscriptions
- timers and intervals

For each collection found, report: the identifier, `file:line` of both insert and any
release site (or "no release site"), the sampled growth curve, and whether a map
transition clears it.

### 5. Scale test

```bash
node perfmeasure.mjs --enemies 50  --label stress-50
node perfmeasure.mjs --enemies 100 --label stress-100
node perfmeasure.mjs --enemies 400 --label stress-400
```

Then the harder case the enemy-count number does not cover: **many enemies attacking
simultaneously**, with blood, damage numbers, and sound all firing together. Effects have
previously been the real pressure point, not entity count. Get the player surrounded and
sample `combat=` during sustained melee.

Report heap-per-enemy and the enemy count at which FPS first drops below 58.

### 6. Overlay on/off comparison

Measure both. Additionally, read the loop and identify any work that runs **while the
overlay is off** — unguarded `performance.now()` calls, display objects constructed
unconditionally, DOM writes, per-frame string building. Report each with `file:line` even
if its measured cost is zero, flagged as cleanup rather than as a speedup.

### 7. Build & load

Record: `npm run build` duration, main chunk size (raw + gzipped), total `dist/` size, and
time-to-interactive from page load to `__enemySystem` being live.

Standing verdict on the chunk-size warning: **safe to ignore.** The chunk is mostly PixiJS,
needed on frame one; code-splitting it would only delay first render, and the 500 kB
default is tuned for content sites, not games. It becomes a finding only if:

- main chunk > ~1.5 MB → recommend `import()` for genuinely lazy features
- time-to-interactive > 5 s → the highest-leverage fix is audio format, not JS

Never recommend `manualChunks` on PixiJS — splitting it can reorder module init and break
extension registration.

### 8. Regression check

If a prior `PREFORMANCE-REPORT-*.md` exists, diff your numbers against the most recent one.
Call out any metric that got worse, and attribute it to commits since that report if you can
(`git log`). If none exists, say so — this run becomes the baseline.

## Output

Write `/Users/spenlep/workplace/z-day/.dev/PREFORMANCE-REPORT-<YYYY-MM-DD-HHMM>.md`.

The reader is another agent with **zero context** who must implement fixes from this file
alone. Optimise for that: no "as discussed", no references to your own process, every
finding self-contained.

### Required structure

```markdown
# Performance Report — <timestamp>

## Verdict
One paragraph. Is the game within performance limits and reasonable to play? Yes/no,
and the one thing that most needs attention (or "nothing").

## Environment
Commit SHA, branch, dirty/clean, OS, browser + version, GPU-accelerated y/n, window size,
node version. Exact commands run. Any harness contract that had drifted.

## Threshold scorecard
Every threshold from the task, with measured value and PASS / WATCH / FAIL.
Include the trap-avoidance confirmations (overlay asserted on, in-gameplay asserted).

## Measurements
Raw numbers: baseline (overlay on/off), soak curve, scale table, texture table,
build/load. Tables, not prose.

## Problems found
Ranked by measured impact. One subsection each:

### P<n>. <one-line title>  [severity: critical | high | medium | low]
- **Symptom** — what a player or a metric actually observes
- **Threshold breached** — which one, measured vs. target
- **Location** — `file:line` for every relevant site
- **Mechanism** — why it costs what it costs; enough detail to fix without re-investigating
- **Measured cost** — MB, ms/frame, or growth rate. If estimated, say "estimated".
- **Suggested fix** — direction only, not a diff
- **Invalidation requirement** — if the fix involves a cache, where it MUST invalidate.
  Chunk/room transitions are the known failure mode: a cache that isn't re-triggered on
  transition produces stale-state bugs.
- **Risk & blast radius** — what else touches this code. Flag anything shared between
  systems, and anything on the physics / combat / input-priority paths.
- **How to verify the fix** — the specific command and the number that must change

## Confirmed healthy
What was measured and found fine, with numbers. This is as important as the problems —
it stops the next agent from optimising something that costs nothing.

## Regression vs. previous run
Metric-by-metric diff against the most recent prior report, if one exists, with any
regression attributed to commits since. Otherwise: "no prior report — this is the baseline".

## Deferred
Real costs found that are NOT worth fixing yet, with the measured number that justifies
deferring and the threshold at which they'd become worth doing. Carry forward anything a
previous report deferred, re-checked against this run's numbers.

## Measurement gaps
What you could not measure, and why. Anything inferred rather than measured, labelled as
inferred. Any number from a single sample.

## Cleanup confirmation
- [ ] All instrumentation edits reverted (`git status` clean, or only intended changes)
- [ ] `DEBUG_MODE` back to its committed value in `src/constants.ts`
- [ ] Persisted `debugOverlay` left as found
- [ ] `npm run build` passes
- [ ] Dev server stopped
```

## Rules

- **Measure, don't speculate.** Never report a cost you didn't measure without labelling it
  an estimate. Never report an improvement you didn't measure.
- **Report honestly.** "No problems found" is a valid and valuable outcome. So is
  "inconclusive" — with the numbers that were inconclusive.
- **Zero measured cost = not a problem.** Say so plainly rather than padding the list.
- **This run does not ship fixes.** Instrumentation only, reverted at the end. If you find
  something so severe it should be fixed immediately, put it at the top of the report and
  say so — don't fix it silently.
- **Instrumentation must not itself distort the measurement.** A `console.log` in the hot
  loop changes what you're measuring. Sample outside the loop, or count into a variable and
  read it from Puppeteer.
- **Keyboard input only** in the harness. Never `page.click()` / `page.hover()`.
- **Delegate breadth to sub-agents** to keep your context clean — e.g. one each for
  leak sweep, hot-path read, texture/audio retention, scale stress. Sub-agents return
  findings with `file:line` and numbers, never file dumps. Do the writing yourself so the
  report has one voice and one severity scale.
- **Keep this task file current.** If an instrumentation contract moved, a threshold proved
  wrong, or a step was useless, update this file. It is meant to be run repeatedly for the
  life of the project.
