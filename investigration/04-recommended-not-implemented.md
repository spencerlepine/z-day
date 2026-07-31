# 04 — Recommended, not implemented

Ordered by payoff. Every item here was found with file:line evidence but **not shipped**,
because measurement showed the game has ~15 ms of spare frame budget and ~17 MB heap —
so none of them buys anything a player would notice today. They become relevant if the
game later grows a real CPU or memory constraint.

---

## R1. Downscale the 43 oversized PNGs — the only large memory lever

**Evidence:** 43 files under `src/assets/sprites/` are **1024×1024** (verified with
`file`) but render into 16×16 tiles — 4.19 MB decoded RGBA each, ~99.99% of pixels
discarded by the sampler. Examples: all of `items/bandage|pistol|bread|axe|ammo-*`,
`world/interactable-objects/*-closed`, `ui/player-portrait/body-armor`. One file,
`items/bone.json`, follows the documented 16×16 spec and is **4096× smaller**.

`SpriteAtlas.preloadAll()` (`SpriteAtlas.ts:150-155`, called unconditionally at
`index.ts:167-168`) eagerly resolves every sheet the glob finds, so an item the player
never encounters still costs full price.

**Measured, not estimated:** a real session uploaded **30 textures / 45.5 MB decoded**, of
which **44.2 MB was 11 textures ≥512px** (9 at 1024², 2 at 896×1200). Resizing those to
their true render size would reclaim **~44 MB of GPU memory — ~97% of all texture
memory** — and more as the player meets the remaining 34 oversized files.

**Why deferred:** you explicitly deferred asset optimisation. Also note it is GPU/renderer
memory, **not** JS heap, so it will not move the overlay's `MEM:` number at all.

**Payoff:** ~44 MB GPU now, ~120 MB avoided at full content reach. **Risk: none to code**
(pure asset resize; the JSON `size`/`frames` must be updated to match).

**Complementary, lower value:** drop `preloadAll()` in favour of the already-existing lazy
`getTextureAsync()` (`SpriteAtlas.ts:111-126`). Trades boot cost for a possible first-use
hitch. Resizing alone is the better lever — do that first and this may be unnecessary.

---

## R2. Build enemy/dog debug `Graphics` lazily

**Evidence:** `EnemySystem.ts:277-292` constructs **two `Graphics` with full stroked
geometry per enemy** (awareness circle + hitbox rect) **regardless of overlay state**,
adds both to `worldContainer`, and rewrites their `.x`/`.y` **every frame even while
`visible === false`** (`:392-399`). Same pattern for dogs.

At 35 enemies: 70 permanently-present display objects, 140 wasted transform writes/frame.
At 814 enemies: ~1600 objects (measured `sprites=4136` total).

**Measured cost: none detectable** — 60.0 FPS with or without.

**Fix:** construct only when `debugRuntime.overlayEnabled`, plus a
`debugRuntime.onChange` subscriber that builds geometry on a mid-session toggle. Skip the
position writes when off.

**Why deferred:** the lazy-build path is exactly the stale-overlay failure mode
`constants.ts:31-35` documents and you warned about — an overlay toggled on mid-session
would show empty Graphics if the rebuild hook is missed. Not worth that risk for an
unmeasurable gain. **Risk: low-med.**

---

## R3. Physics: don't concat colliders before knowing you need them

**Evidence:** `components/Physics.ts:70` runs
`colliders.concat(extraColliders)` **unconditionally**, though the only consumer is the
`if` on the next line. Called for every moving entity every frame with ~109 interactable
colliders. At 35 enemies ≈ **37 arrays × ~115 refs ≈ 4,300 element copies/frame**. Plus
two `{...entity}` object literals per call (`:46-47`) and two more per nudge iteration
(`:105`, `:114`).

**Fix:** move the `concat` inside the branches; pass the two arrays as a pair to
`tryCornerNudge`; reuse a module-scope scratch AABB. **Risk: low** — semantics identical.

**Why deferred:** it's inside the `player`/`enemy` timings, measured at 0.0–0.6 ms total.
Physics is high-blast-radius code; not worth touching for 0 ms of user-visible gain.

---

## R4. One reused collider scratch array in the game loop

**Evidence:** `index.ts:679-680` allocates **two full arrays per frame**:
`interactableSystem.getColliders().concat(placingSystem.getColliders())`, once for
enemies and again for dogs (plus a duplicate pair in the death branch, `:534-535`).
`PlayerSystem` adds a third, and a fourth while rolling — where `enemyColliders()`
`.map`s **35 fresh objects/frame**.

Note the underlying `getColliders()` calls are **already cached** behind dirty flags
(`InteractableSystem.ts:176`, `PlacingSystem.ts:186`) — only the `.concat` allocates.

**Fix:** one persistent `dynamicColliders: AABB[]` refilled in place per frame.

**Why deferred:** ~230 slots/frame is nothing at 15 ms headroom, and it needs an audit
that no callee retains the array across frames (`buildIsSolid` copies into a Set; Physics
only reads — but `PlayerSystem`'s roll path needs checking). **Risk: low-med.**

---

## R5. Interactables: cache `def` on the entry and share one near-player list

**Evidence:** six independent full passes over up to 109 interactables per frame
(`InteractableSystem.ts:197, 209, 250, 95, 423, 465`), each doing a string-keyed
`INTERACTABLE_DEFS[...]` lookup and most doing `Math.sqrt` — ~650 lookups and ~545 sqrt
per frame. All six radii are ≤2 tiles while the cull pass at `:197` already computes
distance over a 16-tile radius.

**Fix:** resolve `def` once at `spawnForChunk` and store it on `ActiveInteractable`; build
one `nearby[]` in the existing cull pass and have the other five iterate that; compare
`distSq` to `radius²` instead of `sqrt`.

**Invalidation if implemented:** `nearby[]` must be rebuilt every frame (it depends on
player position), and the cached `def` invalidated in `spawnForChunk`/`clearAll`. The cull
radius (16 tiles) must stay ≥ the largest interact radius (~2 tiles).

**Why deferred:** measured `interact=0.0–0.2 ms`. **Risk: low-med** — this feeds the
interaction-priority chain (loot → tame → consume) documented in CLAUDE.md, and a stale
`nearby[]` would make prompts lie.

---

## R6. AI: hoist `buildIsSolid`, drop redundant chunk lookups, cap A*

**Evidence:**
- `AiShared.ts:49-62` — `buildIsSolid` allocates a `Set` + closure and inserts ~109
  entries **per enemy per path recalc**, producing an **identical** set for every enemy in
  the same frame (~70×/s at 35 enemies).
- `EnemySystem.ts:581, 737, 785` — `getChunk(getState().currentMap)` **per chasing enemy
  per frame**, when `this.currentChunkRef` already holds it (`:213`).
- `EnemySystem.ts:364` — `currentChunk` assigned and **never used**. Dead code.
- `Pathfinding.ts:68-71` — open list is a plain array with a **linear min-scan**; grids
  reach 93×82 = 7,626 cells. An enemy with `path === null` re-paths **every frame** until
  `boredTimeout` (6 s).

**Fix:** hoist `buildIsSolid` to once per frame in `EnemySystem.update`; pass the chunk
down; delete the dead line; binary heap for the open list; cap expansions + a global
per-frame path budget.

**Why deferred:** `enemy=0.0–2.6 ms` even at 814 enemies. **`AiShared.ts` is shared with
`DogSystem`** — CLAUDE.md warns changes there change both. The A* budget is also
behavioural (enemies re-path later), so it needs play-feel review, not just a benchmark.
**Risk: low for the hoists, med for the A* budget.**

---

## R7. Small allocation cleanups

| Item | Evidence | Fix | Risk |
|---|---|---|---|
| `HudSlotBar.render` builds `join(',')` keys every frame purely to decide *not* to re-render | `ui/HudSlotBar.ts:243-247` | numeric revision counter bumped by store inventory/equip actions | low-med |
| `activeTracers = filter(...)` allocates a new array every frame even when empty | `CombatSystem.ts:763` | in-place backwards splice | low |
| `getOpenTiles` + `shuffled()` allocate thousands of objects **per spawn wave** | `AiShared.ts:152, 181` | cache open tiles per chunk id; sample k indices instead of shuffling all | low |
| `isNearPlayer`'s default param allocates when omitted | `ObjectCulling.ts:32` | latent trap only — both callers pass `center` | low |

---

## R8. Explicitly do NOT do: drop to 30 FPS

Called out because it was proposed. It would be a **pure downgrade**:

- **Zero effect on retained memory** — heap and tick rate are orthogonal. Textures,
  atlases, audio buffers and store data are allocated once regardless.
- **Near-zero effect on CPU**, because CPU is not the constraint: the loop already idles
  85–99% of every frame. You would halve work that is already free and pay with half the
  visual smoothness plus added input latency.

---

## R9. Left alone deliberately

- **Map chunk / collider / solid-grid caches are never evicted** (`MapSystem.ts:67-77`);
  `unloadChunk()` (`:120`) has zero callers and is dead code. Benign at 10 maps / 612 KB
  (~2–4 MB, and `solidGridCache` already uses `Uint8Array`). Adding eviction risks a
  stale-chunk bug for no measurable gain. Revisit if the map count grows 10×.
- **Sound/music caches are unbounded** (`SoundSystem.ts:111`, `MusicSystem.ts:239`) but
  lazy — reaching the bound requires playing all 299 SFX. Correct design as-is.
- **Enemies don't call `sprite.destroy()`** — correct. Textures are shared atlas frames
  owned by `SpriteAtlas`/`AnimationSystem`; destroying them would corrupt other users.
- **The 500 kB bundle-size warning** from `npm run build` is a load-time, not runtime,
  concern and out of scope here.
