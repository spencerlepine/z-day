# Performance Improvements — Deferred Backlog

Findings from the July 2026 performance investigation (branch `perf-debug`) that were
**deliberately not implemented**. Full evidence lives in `investigration/`.

## Read this first: why almost nothing here was shipped

The game was measured, not guessed at. The numbers that justify the "don't bother yet"
verdicts below:

| Metric | Measured value |
|---|---|
| JS heap, in-game, post-GC | **16.8 MB** (overlay off) · 19.1–19.7 MB (on) |
| Heap over a 3-min combat soak | **flat** — 17.8–18.5 MB, no growth |
| FPS | **60.0**, locked, at every enemy count tested |
| Total game logic per frame | **0.2 – 2.8 ms of a 16.7 ms budget** |
| Enemies at 60 FPS | **814** (17% of frame budget) |
| GPU texture memory | 45.5 MB, of which **44.2 MB is 11 oversized textures** |

**The loop idles 85–99% of every frame.** Every CPU item below optimises time the game
already throws away waiting for vsync. Revisit them when a measurement says they cost
something — not before.

**Re-measure with:** `tools/play-tester/perfmeasure.mjs`
(`--debug` / `--enemies N` / `--soak N`), `texprobe.mjs` for GPU texture memory.

### Two traps that invalidate measurements

1. **`DEBUG_MODE` in `constants.ts` does not control the overlay at runtime.**
   `index.ts:132` overwrites it from the persisted store (`debugOverlay`, default
   `false`). Editing the constant alone measures nothing. Call
   `debugRuntime.setOverlay()` and **assert** the result.
2. **Headless Chrome falls back to software WebGL** (SwiftShader) and can silently never
   leave the title screen. Run headed and hard-fail if `__enemySystem` is absent.

---

## Tier 1 — The only large lever

### R1. Downscale the 43 oversized PNGs → reclaims ~44 MB GPU

**The single biggest memory win in the codebase, and the only one that isn't rounding error.**

43 files under `src/assets/sprites/` are **1024×1024** (verified with `file`) but render
into 16×16 tiles — 4.19 MB decoded RGBA each, ~99.99% of pixels discarded by the sampler.
Affected: most of `items/` (`bandage`, `pistol`, `bread`, `axe`, `ammo-*`, …), all of
`world/interactable-objects/*-closed`, `ui/player-portrait/body-armor`. `items/bone.json`
is the one file following the documented 16×16 spec — and is **4096× smaller**.

`SpriteAtlas.preloadAll()` (`SpriteAtlas.ts:150-155`, called unconditionally at
`index.ts:167-168`) eagerly resolves every globbed sheet, so an item the player never
encounters still costs full price.

**Measured:** a real session uploaded 30 textures / 45.5 MB decoded, of which **44.2 MB
was 11 textures ≥512px**. Resizing reclaims ~97% of texture memory now, and avoids
~120 MB more as players reach the remaining 34 files.

**Important:** this is **GPU/renderer memory, not JS heap.** It will not change the debug
overlay's `MEM:` number at all. Don't measure this fix with that readout.

- **Payoff:** ~44 MB GPU now; ~120 MB avoided at full content reach
- **Risk:** none to code — pure asset resize. The sibling JSON `size`/`frames` must be
  updated to match.
- **Complementary, lower value:** drop `preloadAll()` for the existing lazy
  `getTextureAsync()` (`SpriteAtlas.ts:111-126`). Trades boot cost for a possible
  first-use hitch. Do the resize first; this may then be unnecessary.

---

## Tier 2 — Worth doing if CPU pressure ever appears

### R2. Build enemy/dog debug `Graphics` lazily

`EnemySystem.ts:277-292` constructs **two stroked `Graphics` per enemy** (awareness
circle + hitbox rect) **regardless of overlay state**, adds both to `worldContainer`, and
rewrites `.x`/`.y` **every frame while `visible === false`** (`:392-399`). Same for dogs.
At 35 enemies: 70 always-present display objects, 140 wasted transform writes/frame.

**Measured cost: none detectable** (60.0 FPS either way).

- **Fix:** construct only when `debugRuntime.overlayEnabled`, plus a
  `debugRuntime.onChange` subscriber that builds geometry on a mid-session toggle; skip
  position writes when off.
- **Risk: low-med.** The lazy path is exactly the stale-overlay failure mode
  `constants.ts:31-35` documents — a mid-session toggle would reveal empty Graphics if the
  rebuild hook is missed.

### R3. Physics: don't concat colliders before knowing you need them

`components/Physics.ts:70` runs `colliders.concat(extraColliders)` **unconditionally**,
though the only consumer is the `if` on the next line. Called per moving entity per frame
with ~109 interactable colliders → at 35 enemies ≈ **4,300 element copies/frame**. Plus
two `{...entity}` literals per call (`:46-47`) and two more per nudge iteration.

- **Fix:** move the `concat` inside the branches; pass the two arrays as a pair to
  `tryCornerNudge`; reuse a module-scope scratch AABB.
- **Risk: low** — semantics identical. But physics is high-blast-radius code.

### R4. One reused collider scratch array in the game loop

`index.ts:679-680` allocates **two full arrays per frame**
(`interactableSystem.getColliders().concat(placingSystem.getColliders())` — once for
enemies, again for dogs), plus a duplicate pair in the death branch (`:534-535`).
`PlayerSystem` adds a third, and a fourth while rolling, where `enemyColliders()` `.map`s
**35 fresh objects/frame**.

Note: the underlying `getColliders()` calls are **already cached** behind dirty flags
(`InteractableSystem.ts:176`, `PlacingSystem.ts:186`) — only the `.concat` allocates.

- **Fix:** one persistent `dynamicColliders: AABB[]` refilled in place per frame.
- **Risk: low-med.** Requires auditing that no callee retains the array across frames
  (`buildIsSolid` copies into a Set, Physics only reads — but check `PlayerSystem`'s roll path).

### R5. Interactables: cache `def` on the entry, share one near-player list

Six independent full passes over up to 109 interactables per frame
(`InteractableSystem.ts:197, 209, 250, 95, 423, 465`), each doing a string-keyed
`INTERACTABLE_DEFS[...]` lookup, most doing `Math.sqrt` → ~650 lookups and ~545 sqrt per
frame. All six radii are ≤2 tiles, while the cull pass at `:197` already computes distance
over a 16-tile radius.

**Measured: `interact=0.0–0.2 ms`.**

- **Fix:** resolve `def` once in `spawnForChunk`, store on `ActiveInteractable`; build one
  `nearby[]` in the existing cull pass and have the other five iterate it; compare
  `distSq` to `radius²`.
- **Invalidation (required if implemented):** `nearby[]` must rebuild **every frame** (it
  depends on player position); cached `def` invalidates in `spawnForChunk`/`clearAll`; the
  cull radius (16 tiles) must stay ≥ the largest interact radius (~2 tiles).
- **Risk: low-med.** This feeds the loot → tame → consume priority chain in CLAUDE.md; a
  stale `nearby[]` would make on-screen prompts lie.

### R6. AI: hoist `buildIsSolid`, drop redundant lookups, cap A*

- `AiShared.ts:49-62` — `buildIsSolid` allocates a `Set` + closure and inserts ~109
  entries **per enemy per path recalc**, producing an **identical** set for every enemy in
  the same frame (~70×/s at 35 enemies).
- `EnemySystem.ts:581, 737, 785` — `getChunk(getState().currentMap)` **per chasing enemy
  per frame**, when `this.currentChunkRef` already holds it (`:213`).
- `EnemySystem.ts:364` — `currentChunk` assigned and **never used**. Dead code, safe delete.
- `Pathfinding.ts:68-71` — open list is a plain array with a **linear min-scan**; grids
  reach 93×82 = 7,626 cells. An enemy with `path === null` re-paths **every frame** until
  `boredTimeout` (6 s).

**Measured: `enemy=0.0–2.6 ms` even at 814 enemies.**

- **Risk: low** for the hoists and the dead-code delete; **med** for the A* budget — it's
  behavioural (enemies re-path later), so it needs play-feel review, not just a benchmark.
- **`AiShared.ts` is shared with `DogSystem`** — CLAUDE.md warns changes there change
  both. Add a parameter rather than special-casing one caller.

### R7. Small allocation cleanups

| Item | Evidence | Fix | Risk |
|---|---|---|---|
| `HudSlotBar.render` builds `join(',')` keys every frame purely to decide *not* to re-render | `ui/HudSlotBar.ts:243-247` | numeric revision counter bumped by store inventory/equip actions | low-med |
| `activeTracers = filter(...)` allocates a new array every frame even when empty | `CombatSystem.ts:763` | in-place backwards splice | low |
| `getOpenTiles` + `shuffled()` allocate thousands of objects **per spawn wave** | `AiShared.ts:152, 181` | cache open tiles per chunk id; sample k indices instead of shuffling all | low |
| `isNearPlayer`'s default param allocates when omitted | `ObjectCulling.ts:32` | latent trap only — both current callers pass `center` | low |

---

## Tier 3 — Explicitly do NOT do

### Do not drop the loop to 30 FPS

Evaluated and rejected. It would be a **pure downgrade**:

- **Zero effect on retained memory** — heap and tick rate are orthogonal. Textures,
  atlases, audio buffers, and store data are allocated once regardless.
- **Near-zero effect on CPU** — CPU is not the constraint. The loop already idles 85–99%
  of every frame. You'd halve work that is already free and pay with half the visual
  smoothness plus added input latency.

### Leave these alone

- **Map chunk / collider / solid-grid caches are never evicted** (`MapSystem.ts:67-77`);
  `unloadChunk()` (`:120`) has zero callers and is dead code. Benign at 10 maps / 612 KB
  (~2–4 MB; `solidGridCache` already uses `Uint8Array`). Adding eviction risks a
  stale-chunk bug for no measurable gain. **Revisit if the map count grows ~10×.**
- **Sound/music caches are unbounded** (`SoundSystem.ts:111`, `MusicSystem.ts:239`) but
  lazy — reaching the bound requires playing all 299 SFX. Correct design as-is.
- **Enemies don't call `sprite.destroy()`** — this is correct. Textures are shared atlas
  frames owned by `SpriteAtlas`/`AnimationSystem`; destroying them would corrupt other users.
- **The 500 kB bundle-size warning** from `npm run build` is load-time, not runtime, and
  out of scope for this investigation.

---

## Open question, still unresolved

The investigation was prompted by a reported **120–130 MB** heap. It was never reproduced
— JS heap measured **16.8 MB** every run, and a 3-minute soak stayed flat. JS heap
(~17 MB) + GPU textures (~45 MB) ≈ 63 MB, and no single in-game readout sums them.

Most likely the figure came from a browser Task Manager / DevTools row (renderer + GPU +
extensions + devtools), not the game's own `MEM:` line. **If that number reappears, note
which readout produced it** — that's the missing datapoint.

## Known measurement gaps

- **No FPS figure exists for overlay-OFF** — the `[PERF]` line is itself gated behind the
  overlay (`index.ts:704`). Overlay-ON is a locked 60.0, so OFF cannot be slower, but
  that's an inferred bound, not a measurement.
- **50 enemies was measured *chasing*, not all attacking at once.** `combat=` spiked to
  1.9 ms during melee, so **effects, not enemy count**, are the likelier pressure point
  for a real boss wave. Re-measure once one exists.
- **Dog-following across rooms was not specifically exercised** in the verification runs.
- All numbers are from one machine, one browser, one window size, GPU-accelerated headed
  Chrome.
