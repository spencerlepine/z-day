# 01 — Game loop & per-frame compute

## Headline: the loop is not CPU-bound. There is no bottleneck to fix.

Measured from the game's own instrumentation (`src/index.ts:704`):

| Scenario | FPS | Total logic ms/frame | % of 16.7 ms budget |
|---|---|---|---|
| Default (35 enemies) | **60.0** | 0.2 – 1.9 | 1 – 11% |
| 67 enemies | 60.0 | 0.3 – 0.4 | 2% |
| 117 enemies | 60.0 | 1.6 – 1.7 | 10% |
| 411 enemies | 60.0 | 0.6 | 4% |
| 814 enemies | 60.0 | 1.4 – 2.8 | 8 – 17% |

Per-system breakdown at default load: `combat` 0.0–1.9, `interact` 0.0–0.2,
`player` 0.0–0.3, `enemy` 0.0–0.6, `item` 0.0–0.1, `hud` 0.0–0.3 ms.

**The game spends ~14–16 ms of every 16.7 ms frame idle, waiting for vsync.** Any
micro-optimisation to the numbers above buys zero user-visible improvement — it converts
idle time into idle time.

This is why almost nothing from the static audit was shipped. Under the repo rule *"only
change what a measurement justifies"*, an optimisation to a 0.4 ms path with 15 ms of
headroom is not justified.

## Verdict on each hypothesis

### "Several systems run every frame — interactables may be checking a lot"

**Confirmed as a code pattern, refuted as a problem.** `InteractableSystem.update` plus
the HUD do 5–6 independent full passes over up to 109 interactables per frame, each doing
a string-keyed `INTERACTABLE_DEFS[...]` lookup and a `Math.sqrt` — roughly 650 lookups
and 545 sqrt per frame (`InteractableSystem.ts:197, 209, 250, 95, 423, 465`).

Measured cost: **`interact=0.0–0.2 ms`**. Real but ~1% of budget. Modern JS does hundreds
of thousands of such ops per millisecond. Not shipped.

### "Would halving the loop to 30 FPS be a quick win?"

**No — and you were right to suspect it isn't the headline fix.**

- It **cannot help retained memory at all.** Frame rate and heap are orthogonal; textures,
  atlases, audio buffers, and store data are all allocated once regardless of tick rate.
- It **cannot meaningfully help CPU either**, because CPU is not the constraint: the loop
  already idles 85–99% of each frame. Halving the tick rate would halve work that is
  already free, and cost you half your visual smoothness plus input latency for it.

Recommendation: **don't do it.** This would be a pure downgrade.

### "There are simple caching or architectural misses"

**Confirmed they exist; none is currently costing anything measurable.** Real findings,
all with file:line, all left unshipped:

| Finding | Evidence | Measured cost |
|---|---|---|
| `Physics.resolveCollision` concats the full collider list on **every** entity every frame, before knowing it's needed | `components/Physics.ts:70` | inside `player`/`enemy` timings, 0.0–0.6 ms |
| Two full `.concat()` per frame to build enemy/dog collider lists (and again in the dead-branch at `:525`) | `index.ts:679, 680` | not separable from the above |
| Per-chasing-enemy `getChunk(getState().currentMap)` when the chunk is already in hand as `this.currentChunkRef` | `EnemySystem.ts:581, 737, 785` | within `enemy=0.0–0.6 ms` |
| Dead assignment: `currentChunk` computed and never used | `EnemySystem.ts:364` | negligible |
| `HudSlotBar.render` builds `join(',')` dedup keys every frame to decide *not* to render | `ui/HudSlotBar.ts:243-247` | within `hud=0.0–0.3 ms` |
| `CombatSystem.activeTracers = filter(...)` allocates a new array every frame even when empty | `CombatSystem.ts:763` | within `combat` |
| `buildIsSolid` rebuilds an identical `Set` per enemy per path recalc | `AiShared.ts:49-62` | within `enemy=` |
| A* open list is a linear min-scan, not a heap | `components/Pathfinding.ts:68-71` | absorbed; throttled to 2 searches/enemy/s |
| `getOpenTiles` + `shuffled()` allocate thousands of objects per spawn wave | `AiShared.ts:152, 181` | per-wave, not per-frame |

These are all legitimate engineering observations and I'd fix several in a codebase under
CPU pressure. Here, shipping them would mean touching combat, physics, and AI — the
highest-risk files in the game — to reclaim time the game is already throwing away.
Full write-ups with payoff estimates in `04-recommended-not-implemented.md`.

## Things already done well (no action)

- `TileCullingSystem.update` early-returns on sub-tile camera movement
  (`TileCullingSystem.ts:128-135`) and only iterates the visible rect, recycling through
  a sprite pool. The full-map tile count is computed once per chunk, latched.
- `ObjectCulling.isNearPlayer` correctly uses **squared** distance (`ObjectCulling.ts:32`).
- Both `getColliders()` implementations are **already cached** behind dirty flags
  (`InteractableSystem.ts:176`, `PlacingSystem.ts:186`) — the arrays are not rebuilt per
  frame, so the original suspicion about `index.ts:679-680` was half right: the `.concat`
  allocates, but the underlying lists do not rebuild.
- Enemy pathfinding **is** throttled (`ENEMY_AI_CONFIG.pathRecalcInterval = 0.5s`).
- The game loop's mode branches early-return aggressively, so menus/pause/dialog skip the
  whole simulation.
