# 02 — Can the game support 50+ simultaneous enemies?

## Answer: yes, comfortably. It already does ~800.

Measured by stress-spawning past the difficulty cap via a new test-only method,
`EnemySystem.debugSpawnMany()` (`src/systems/EnemySystem.ts:328`), which reuses the real
`spawnBatch` path — so every enemy gets its real sprite, 4 Graphics objects, AI state,
sounds, and pathfinding, exactly as a wave-spawned one would.

Harness: `node perfmeasure.mjs --debug --enemies N`. FPS/logic figures are from the
game's own `[PERF]` line (`src/index.ts:695`); see `00-baseline.md` for why the harness's
own `frameTimeMs` field is an artifact and unused.

| Requested | Live enemies | FPS | Logic ms/frame | `enemy=` ms | Display objects | Retained heap |
|---|---|---|---|---|---|---|
| 0 (baseline) | 35 | 60.0 | 0.2 – 1.9 | 0.1 | 126–161 | 19.1–20.5 MB |
| 50 | **67** | 60.0 | 0.3 – 0.4 | 0.2 | 404 | 22.1 MB |
| 100 | **117** | 60.0 | 1.6 – 1.7 | 1.5 – 1.6 | 653 | 24.7 MB |
| 200 | **260** | 60.0 | 0.2 – 0.7 | 0.0 – 0.6 | 1151 | 29.2 MB |
| 400 | **411** | 60.0 | 0.6 | 0.4 – 0.5 | 2127 | 38.9 MB |
| 800 | **814** | 60.0 | 1.4 – 2.8 | 1.2 – 2.6 | 4136 | 57.4 MB |

The frame budget at 60 FPS is 16.7 ms. At **814 enemies** the entire game logic uses
**2.8 ms — 17% of budget**. FPS never left 60.0 at any count. The loop is vsync-bound,
not CPU-bound.

## The 50-enemy boss fight: no blockers

Every hypothesised blocker was tested and none binds at 50:

| Suspected blocker | Verdict at ~50–67 enemies |
|---|---|
| Per-enemy allocations | Real but immaterial. 4 `Graphics` + 1 `Sprite` per enemy (`EnemySystem.ts:277-311`). ~2.5 MB heap for 67 enemies. |
| O(n²) proximity checks | Not reached. `enemy=` timing stayed at 0.2 ms. |
| Per-enemy pathfinding | Throttled to one A* per enemy per 0.5s (`ENEMY_AI_CONFIG.pathRecalcInterval`). At 67 enemies = 134 searches/s, absorbed without an FPS dip. |
| Display-object count | 404 objects at 67 enemies. Pixi batches these; no measurable cost. |
| Per-enemy Howler instances | Not per-enemy. `SoundSystem.getOrLoad` (`SoundSystem.ts:111`) caches one `Howl` per path, so N enemies of a type share one buffer. |

## Where it would actually break first

Not CPU. **Retained heap grows ~46 KB per live enemy** (57.4 MB at 814 vs 19 MB at 35 —
a clean linear fit). At 50–100 enemies that is +1.5–3 MB, irrelevant. Extrapolated, ~2000
enemies would add ~90 MB, which would matter — but that is 40× the boss-fight target.

The two per-enemy debug `Graphics` (`EnemySystem.ts:277-292`) are built with full stroked
geometry **even when the overlay is off**, and their `.x`/`.y` are written every frame
regardless of visibility. That is the only per-enemy waste worth naming, and it is ~40%
of the per-enemy display-object count. It cost nothing measurable at these counts, so it
is written up as a recommendation, not shipped — see
`04-recommended-not-implemented.md`.

## Caveat on what this does and doesn't prove

This measures **simulation and render cost of N enemies existing and pursuing the
player**. It does not model a designed boss encounter: 50 enemies all landing attacks,
each triggering blood particles, damage numbers, and sound simultaneously, is a heavier
per-frame path than steady-state chasing. The `combat=` timing did spike to 1.9 ms in one
baseline sample during melee, so effects — not enemy count — are the likelier pressure
point. Worth re-measuring once a real boss wave exists, but nothing in the current data
suggests 50 enemies is a risk.
