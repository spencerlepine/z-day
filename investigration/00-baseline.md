# 00 — Baseline measurements

Branch `perf-debug`. Dev server: `npm run dev` (Vite, :5173).

## How this was measured

New harness: `tools/play-tester/perfmeasure.mjs` (keyboard input only, never
`page.click()`). Run as:

```
node perfmeasure.mjs [--debug] [--enemies N] [--soak SECONDS] --label NAME
```

What it does, and why each part matters:

- **Headed Chrome, not headless.** The first attempt used `headless: 'shell'` and
  produced garbage: Chrome fell back to software WebGL (SwiftShader) and the run never
  even reached gameplay. `playtest.mjs` runs headed for the same reason.
- **Asserts it actually got in-game** (`__enemySystem` present) and throws otherwise.
  The first invalid baseline reported "17.8 MB / 199 FPS" from the *title screen*. Any
  measurement harness for this game needs this guard.
- **Overlay is toggled at runtime, not via the constant.** `index.ts:126` calls
  `debugRuntime.setOverlay(store.debugOverlay)` during boot, so editing `DEBUG_MODE`
  in `constants.ts` is *overridden by the persisted store value* (default `false`).
  The harness calls `debugRuntime.setOverlay()` after entering the game — the same
  entry point Settings uses — and asserts the resulting state matches what was asked.
- **Heap is read after a forced GC** (`HeapProfiler.collectGarbage` over CDP) so
  retained heap is separated from churn. `performance.memory.usedJSHeapSize` is the
  same number the in-game overlay's `MEM:` line shows (`src/ui/DebugHud.ts:59`).

Supporting probes: `texprobe.mjs` (hooks `texImage2D` to count real GPU texture
uploads), `rss.mjs` (OS-level RSS).

### Frame timing: use the in-game `[PERF]` line, not the harness `frameTimeMs`

The harness wraps `requestAnimationFrame` to sample frame deltas. Its `mean` came out
**identically 5.56 ms in every single run** (including 260 enemies), which is not
credible — the wrapper is also catching non-game rAF callbacks and title-screen frames.
**That field is an artifact and is not used for any conclusion below.**

The trustworthy source is the game's own instrumentation at `src/index.ts:695`, which
prints real per-system timings and is only emitted when the overlay is on. All frame
conclusions come from those `[PERF]` lines.

## Baseline numbers

| Run | Retained heap (after GC) | In-game FPS | Logic ms/frame | sprites |
|---|---|---|---|---|
| Debug overlay **OFF** | **16.8 – 17.9 MB** | (not instrumented when off) | — | — |
| Debug overlay **ON** | **20.5 MB** | **59.3 – 60.0** | **0.2 – 1.9 ms** | 126–161 |

Frame budget at 60 FPS is 16.7 ms. Measured game logic uses **0.2–1.9 ms of it**, i.e.
**~1–11%**. The loop is not CPU-bound; it is idle-waiting on vsync.

Debug overlay cost: **~+3 MB retained heap**, no measurable FPS change (both pinned at
60). See `01-findings-debug-overlay.md`.

## The headline discrepancy: I cannot reproduce 120–130 MB

Reported: 120–130 MB. Measured JS heap, every run, overlay either way: **16–21 MB**.
Reconciliation attempts:

- **3-minute soak with continuous movement + combat** (`--soak 180`): retained heap
  **flat at 17.8–18.5 MB** for the whole run. No growth curve. So it is not a slow leak
  reaching 120 MB.
- **GPU texture memory is real but off-heap.** `texprobe.mjs` counted **30 texture
  uploads totalling 45.5 MB decoded RGBA**, of which **44.2 MB is 11 textures ≥512px**
  (9 at 1024×1024, 2 at 896×1200). This does **not** appear in
  `performance.memory` — so the overlay's `MEM:` line cannot be reporting it.
- **OS RSS** is dominated by unrelated Chrome processes (2.4 GB at title with many tabs)
  and is not attributable to this game.

**JS heap (≈18 MB) + GPU textures (≈45 MB) ≈ 63 MB** — still short of 120–130 MB, and
the two are not summed by any single readout in the game.

Most likely explanation for the user's number: the `MEM:` line shows
`usedJSHeapSize / totalJSHeapSize`, and `totalJSHeapSize` (the *reserved* heap, always
larger than used) was 25.7–30.3 MB here. Neither figure reaches 120 MB in this
environment. Their reading probably comes from a browser Task Manager figure (which
includes GPU/renderer overhead, extensions, and devtools) rather than the game's own
overlay. **This needs one datapoint from the user to close — see SUMMARY.md.**

## Asset finding that stands regardless

43 PNGs under `src/assets/sprites/` are **1024×1024** but are rendered into 16×16 tiles
— 4.19 MB decoded RGBA each. `SpriteAtlas.preloadAll()` (`SpriteAtlas.ts:150-155`,
called unconditionally at `index.ts:161-162`) eagerly decodes every sheet the glob
finds, so unused items cost full price. Only 9 of the 43 were observed uploading in a
single-room session, so the *rest* are latent cost that materializes as the player
encounters more content. This is genuine and worth fixing, but note the user has
explicitly deferred asset optimization — see `04-recommended-not-implemented.md`.

## Enemy scaling headline

`--enemies 200` → **260 live enemies, still 60.0 FPS, logic 0.7 ms/frame, 1151
sprites**. See `02-enemy-scaling.md`.
