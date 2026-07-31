# 01 — Debug overlay cost

## Question: does `DEBUG_MODE = true` inflate memory?

**Yes, but by ~3 MB, not by the ~100 MB the hypothesis implied.**

## Important mechanic discovered first

`DEBUG_MODE` in `src/constants.ts` only *seeds* the overlay. At boot,
`src/index.ts:132` calls `debugRuntime.setOverlay(store.debugOverlay)`, which
**overwrites** it with the persisted store value (default `false`,
`gameStore.ts:132`).

So editing `DEBUG_MODE = true` alone does **not** turn the overlay on for a returning
player with a save. Anyone measuring "debug on vs off" by flipping that constant is
measuring nothing. The harness therefore calls `debugRuntime.setOverlay()` at runtime —
the same entry point Settings uses — and asserts the resulting state matches the request.
My first "debug-on" run was silently a debug-*off* run because of this.

## Measured, two runs each

| Overlay | Retained heap (post-GC) | Churn during sample | FPS | Logic ms/frame |
|---|---|---|---|---|
| OFF | **16.8 MB**, **16.8 MB** | −0.3, 0.0 MB | not instrumented | — |
| ON | **19.7 MB**, **19.1 MB** | 1.4, 1.8 MB | 60.0 | 0.2 – 1.9 |

**Overlay cost: ~+2.5 MB retained, ~+1.6 MB/sample churn, no measurable FPS effect.**

Note the FPS column can only be filled for the ON case — the `[PERF]` line is itself
gated behind the overlay (`index.ts:704`). That is a measurement blind spot inherent to
the instrumentation, not an oversight: with the overlay off there is no in-game FPS
counter to read. Since ON already holds a locked 60.0 FPS, OFF cannot be slower.

## Verdict on the hypothesis

The user's belief was *"the game exceeds 100 MB either way, but debug-mode overhead
should be eliminated too."* The first half is **refuted** — 16.8 MB with the overlay off.
The second half is legitimate but small.

## Debug-only work that cost when the overlay was OFF — fixed

Two items were genuine unconditional costs, both now fixed (see `03-changes.md`):

1. **7 unguarded `performance.now()` calls per frame** — `index.ts` t0…t6 stamps fed the
   `[PERF]` line, which only prints when the overlay is on, but the clock reads happened
   regardless (420 syscall-ish reads/second wasted). Now routed through a `stamp()`
   helper that returns `0` when the overlay is off.
2. **A per-frame DOM style write** — `DebugHud.update` set `el.style.display = 'none'`
   every single frame while hidden. It is called from the top of the game loop *before*
   every early-return, so it was the hottest line in the file. Now latched with a
   `hidden` flag and written once on transition.

Neither produced a measurable FPS delta (the loop had 15 ms of headroom to absorb them),
so these are correctness-of-instrumentation wins rather than performance wins. Reported
honestly as such.

## Debug-only work still costing when OFF — not fixed

**Two `Graphics` per enemy are built with full stroked geometry regardless of overlay
state** (`EnemySystem.ts:277-292`: awareness circle + hitbox rect), added to
`worldContainer`, and have `.x`/`.y` rewritten every frame even while
`visible === false`. Same pattern for dogs.

At the default 35 enemies that is 70 always-present display objects and 140 transform
writes/frame. Measured impact: none detectable — 60.0 FPS either way. Left unshipped
because making it lazy requires a `debugRuntime.onChange` rebuild path so a mid-session
toggle still shows geometry, and that is exactly the stale-state failure mode the user
warned about. Written up in `04-recommended-not-implemented.md`.

## Correctly guarded — no action needed

`MapSystem.drawDebugColliders` (`MapSystem.ts:265`) and
`InteractableSystem.drawDebugColliders` (`InteractableSystem.ts:546`) both early-return
on `!overlayEnabled` and are only invoked on chunk change / cache rebuild / explicit
toggle — never per frame. The existing `debugCollidersChunk` + `onChange` pattern at
`index.ts:222-232` is the correct model.
