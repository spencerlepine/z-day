# Task: Rounded / transitional wall tiles in the map generator

## Your role

You are working in the Z-Day repo (`/Users/spenlep/workplace/z-day`). Read `CLAUDE.md`
first — it documents the map JSON format, the tileset system, and the code conventions
you must follow (notably: **always use enums / named constants, never bare string or
magic-number literals in comparisons**).

Your deliverable has two halves:

1. **Art (the open-ended half).** There is currently **no rounded wall art at all**. You
   need to propose how to slice a rounded-wall tile sheet, and then generate **placeholder
   greybox PNGs** so the code half can be built and seen working today. The human will
   repaint over your placeholders later, so the *layout* you choose matters more than the
   pixels.
2. **Code (the mechanical half).** Apply the same bitmask machinery that already rounds the
   *ground* to the wall layer. This part is a known quantity — a working, reviewed
   reference implementation for ground already exists in the same file.

Read the whole brief before starting. **Half 1 is where the real decisions are; do not
rush it to get to the code.** See "Checkpoint" — surface the sheet layout decision for
sign-off before sinking effort into the full generator pass.

The goal, in the human's words: improve the visuals of the walls surrounding the map, and
make it possible to add **structures that don't have hard corners**.

---

## Background: what already exists (read this code first)

A ground-tile rounding pass landed recently and **is the template for this work**. Read it
before designing anything:

- `tools/map-generation/generate-maps.mjs` — the generator (~1500 lines). The section
  titled `Rounded / transitional ground tiles` contains:
  - `Material` / `TERRAIN_PRECEDENCE` — material stacking order
  - `TRANSITION_SHEETS` — `(top|background) -> {rounded, donut}` sheet lookup
  - `CARDINAL_TILE_TABLE` — the 4-bit neighbour bitmask → `{shape, row, col}` table
  - `DIAGONAL_TILE_TABLE` — the concave / inner-corner cases
  - `labelMaterialBlobs` / `eraseUndersizedBlobs` — small-feature suppression
  - `applyGroundTransitions` — the post-pass itself, called from `generateRoom` step 10b
  - **A `// FUTURE: rounded walls` comment block** — a previous agent's sketch of this
    exact task. Read it. Treat it as a starting hypothesis to verify, **not** as gospel;
    it was written without the benefit of actually attempting the work.
- `tools/map-generation/README.md` — has a "Rounded ground tiles" section documenting the
  knobs. Add an equivalent section for walls.
- `src/systems/TilesetSystem.ts` — the top-of-file doc comment is the authoritative spec
  for GIDs, `solid`, `overhead` / `overheadGids`, and `tileCollider`. **Read it carefully;
  the collider model is the crux of this task.**
- `src/assets/sprites/world/map-tiles/tilesets.json` — the tileset registry.

### The ground pass in one paragraph

Every generation stage writes only plain whole-tile material GIDs. A single post-pass then
walks the finished ground layer, and for each cell builds a bitmask of which of its 8
neighbours are "same-or-higher precedence material", looks that mask up in a table, and
rewrites the cell to a tile from a 3×3 sheet. Two *shapes* of 3×3 sheet cover all cases: a
ROUNDED sheet (convex / outer corners, for the outside of a blob) and a DONUT sheet
(concave / inner corners, for where material wraps around a hole). Cases no 3×3 sheet can
express (one-tile-wide spurs, stray tiles) fall back to the plain tile.

**The 3×3 sheet convention, which you should reuse:**

```
gid = firstgid + (row * 3) + col        // row-major, 0-indexed

ROUNDED sheet                        DONUT sheet
row 0: tl_round   top      tr_round  row 0: tl_inner  top_inner  tr_inner
row 1: left       fill     right     row 1: left_in   hole       right_in
row 2: bl_round   bottom   br_round  row 2: bl_inner  bot_inner  br_inner
```

The ground pass also uses each ROUNDED sheet's **center tile as the plain fill GID** for
that material, which guarantees fill and transition tiles are pixel-identical and therefore
seamless. Consider doing the same for walls.

⚠️ **Off-by-one warning:** `firstgid` is local index **0**, so the center tile (row 1,
col 1) is `firstgid + 4`, *not* `firstgid + 3`. This exact mistake was made and caught
during the ground work. Write a pre-flight assertion that checks your GID arithmetic
against `tilesets.json` before generating any maps.

---

## Background: how walls work today

Walls live in `layers[1]` (`name === 'walls'`) of each `src/assets/maps/overworld_*.json`.
Two wall GIDs are written by the generator, plus a building wall from a shared sheet:

| Purpose | GID | CONFIG key | Notes |
|---|---|---|---|
| Map perimeter wall ring | `3204` | `perimeter.wallGid` | `stone-wall` tileset; full-tile solid |
| Walk-behind wall run | `3206` | `overheadWalls.gid` | `stone-wall-overhead`; `overhead: true` + 2px base collider |
| Building walls | `1746` | `buildings.wallGid` | a single tile out of the big 24×24 `buildings` sheet |

Their registry entries:

```json
{ "name": "stone-wall", "image": "/sprites/world/map-tiles/stone-wall.png",
  "tileWidth": 64, "tileHeight": 64, "columns": 1, "rows": 1,
  "firstgid": 3204, "solid": [3204] }

{ "name": "stone-wall-overhead", "image": "/sprites/world/map-tiles/stone-wall.png",
  "tileWidth": 64, "tileHeight": 64, "columns": 1, "rows": 1,
  "firstgid": 3206, "solid": [3206], "overhead": true,
  "tileCollider": { "x": 0, "y": 14, "width": 16, "height": 2 } }
```

Relevant generator functions: `generateCircularPerimeter`, `sealPerimeterGaps`,
`fillGrassSkirt`, `computeInterior`, `generateBuilding`, `placeOverheadWalls`,
`placeConnectionDoor`, `generateRoom`.

**GID space:** `tilesets.json` currently ends at `3330`; auto-discovered object sheets start
at `5001`. So `3331`–`5000` is free. Follow the existing convention of one aligned block per
sheet (the ground sheets sit at `3271`, `3281`, `3291`, `3301`, `3311`, `3321` — i.e. spaced
by 10).

### ⚠️ `stone-wall.png` has the same latent bug the floors just had

`stone-wall.png` is a **64×64 image declared as `columns: 1, rows: 1`** in a 16px-tile map.
The engine computes its region arithmetically (`srcTileW = texture.source.width / columns`),
so it samples the whole 64×64 image into one 16px cell — i.e. **the wall is currently
rendered downscaled 4×**. That is exactly why the old `grass.png` / `dirt.png` /
`gravel.png` looked coarse and obviously-repeating; replacing them with native-16px tiles
was the single biggest visual win of the ground work.

**So: your new wall sheet must be authored at native 16×16 per tile** (a 3×3 sheet is
48×48 px, matching the ground sheets). Do not perpetuate the 64×64-in-one-cell pattern.
Mention in your report whether the *existing* `stone-wall` entry should also be re-cut to
16px — but treat that as a **separate follow-up**, not part of this change, since it
affects every already-generated map.

---

## Half 1 — Art: propose a wall sheet layout, then greybox it

**This is the part the human explicitly does not know how to break down, and it is where
your judgement is most wanted.** Walls are harder than floors for a specific reason:

> A floor tile is **flat** — it has no height, so a floor transition only has to blend two
> textures within a square. A wall in this 3/4-perspective game has a **top face and a
> visible side / front face**, and it occupies vertical screen space. Rounding a wall corner
> therefore changes *silhouette*, not just texture. A convex corner tile must show the top
> face curving round AND the side face foreshortening — and the tile at a wall's bottom
> edge is where its front face is drawn.

### Questions you must answer explicitly in your proposal

1. **Is a 3×3 sheet even sufficient for walls, or do you need more?** Consider: does the art
   need a separate row for "wall bottom edge showing its front face" vs "wall top edge
   showing its top face"? Many top-down games need a 4-row or 4×4 layout for walls where
   3×3 suffices for floors. **Recommend one and justify it.** If you propose something other
   than 3×3, say precisely what changes in the shared bitmask tables — and prefer keeping
   the *table* shape and adding a row over rewriting the lookup logic.
2. **How thick is the wall run you are rounding?** `generateCircularPerimeter` writes a ring
   roughly **3 tiles thick** (`dist > radius - 3`). A 3-thick ring has both an outer face
   and an inner face, which is why *both* ROUNDED and DONUT shapes are needed. Verify the
   real thickness by inspecting generated maps rather than trusting this sentence.
3. **What is the "background" for a wall transition?** For ground, a transition tile bakes
   the neighbouring material into its opaque background. For a wall, the neighbour is
   *floor* — and there are now three floor materials (grass / dirt / gravel). Options, with
   the trade-off you must weigh:
   - **(a) Transparent-background wall sheet.** One wall sheet, drawn on the walls layer
     over whatever ground is beneath. Far fewer sheets to paint (1 vs 3 per wall type) and
     no combinatorial explosion. Requires the rounded corners to be alpha-antialiased
     against *unknown* ground — usually fine, since walls already layer above ground.
     **This is very likely the right answer; say so if you agree.**
   - **(b) Opaque `-with-<material>` sheets**, mirroring the ground approach — 3× the art
     per wall type, and the generator must know which ground material each wall tile sits
     on. Note the ground pass runs *after* walls today, so ordering would have to change.
   Pick one, state the trade-off, and be explicit that (a) is a deliberate departure from
   the ground approach *because walls are on a separate layer above the floor* — that
   difference is the entire justification.
4. **Which wall types get rounded?** Perimeter (`3204`) is the obvious win the human asked
   for. Buildings (`1746`) is the stated future goal ("structures that don't have hard
   corners"). Walk-behind runs (`3206`) are horizontal-only and may not need corners at all.
   Recommend a scope order, and prefer landing perimeter first over doing all three
   half-well.

### Then: generate placeholder greybox PNGs

Write a small, committed, re-runnable script (e.g.
`tools/map-generation/gen-placeholder-wall-tiles.mjs`) that emits the sheets. Do **not**
hand-place pixels in a one-off throwaway, and do not commit a binary you can't regenerate.

- Use `pngjs` — already a dependency, used by `tools/map-generation/gen-minimap.mjs`.
- Native **16×16 per tile**.
- Make the greybox *readable at a glance* so silhouette bugs are obvious: distinct flat
  colors per tile role (e.g. top face vs side face vs corner), a 1px darker outline, and
  ideally a tiny letter or arrow baked in per tile (`TL`, `T`, `TR`, …). Placeholder art
  where every tile looks the same makes wrong-tile bugs invisible — that is the whole point
  of greyboxing.
- Obviously-fake colors (magenta / grey checks) are good: nobody will mistake them for final
  art, and any tile you *forgot* to emit shows up as a hole.
- Write them to `src/assets/sprites/world/map-tiles/` following the existing naming pattern
  (`48x48-<material>-rounded.png`, `48x48-<material>-donut.png`) — so e.g.
  `48x48-stone-wall-rounded.png`. Adjust the dimension prefix if your layout differs.

Also produce a **contact-sheet PNG** (all tiles, scaled up ~8×, labelled) written to `tmp/`,
so the human can see your proposed slicing in one image without launching the game.
Reference it in your report.

---

## Checkpoint — surface the layout before the full implementation

After Half 1, **report**: your proposed layout, the answers to the four questions above, and
the contact sheet. Then either wait for the human, or — if they've told you to run
start-to-finish — proceed, but make the layout decision **loud at the top of your final
report** so it can be revisited cheaply. Do not bury it.

Rationale: the art layout is the expensive-to-change decision here. The code is
straightforward once the layout is fixed, and it's wasted effort if the layout is wrong.

---

## Half 2 — Code: the wall rounding pass

### What to implement

1. **A second post-pass over `wallLayer`**, mirroring `applyGroundTransitions`. Keep every
   existing stage writing plain wall GIDs, then rewrite them in one place at the end. Reuse
   `CARDINAL_TILE_TABLE` / `DIAGONAL_TILE_TABLE` — the in-blob predicate becomes "is a wall
   of this type" instead of terrain precedence. **Extract and share** rather than
   copy-paste; if the tables need a wall-specific variant, add a parameter, don't fork the
   logic.
2. **Register the new sheets in `tilesets.json`**, with correct `solid` entries and
   `tileCollider` boxes (see the collider section below — this is the hard part).
3. **New `CONFIG.wallTransitions` block** near `CONFIG.perimeter`, following the existing
   commented-knob style. At minimum: an `enabled` on/off toggle so the old square output is
   reproducible, plus whichever knobs your layout needs. Mirror the naming of
   `CONFIG.groundTransitions`.
4. **Update the `// FUTURE: rounded walls` comment** — replace it with the real thing, and
   leave a fresh forward-looking note for whatever you *didn't* do (e.g. building walls, if
   you scope those out).

### ⚠️ Ordering constraints you must respect

These are load-bearing. Getting them wrong produces maps that look fine but are broken.

- **`sealPerimeterGaps` must keep running BEFORE your pass.** It guarantees the wall ring is
  watertight by writing `wallGid` into gaps. Your pass must be **strictly cosmetic** — it
  may only swap a wall GID for a differently-shaped wall GID, never clear a cell to `0`, and
  never make a previously-solid cell non-solid. If rounding a corner would open a diagonal
  leak the player can walk through, keep the square tile.
- **`placeConnectionDoor` compares `wallLayer[...] === wallGid` directly** (around line
  1037). It runs *before* your pass today, which is why that's currently safe. Either keep
  that ordering, or widen it to a set-membership test over all wall GIDs. Verify which;
  don't assume.
- **Many call sites test `wallLayer[i] === 0` / `!== 0`**, which stays valid under new wall
  GIDs. **Do not** introduce any new `=== wallGid` comparison; add an `isWallGid(gid)` /
  `WALL_GIDS` set predicate instead. Grep for `wallGid` and audit every hit before you
  finish.
- `computeInterior`, `footprintInside`, and every object-placement function depend on the
  wall layer's *solidity*, not its GIDs. Run your pass **after** all placement so nothing
  moves as a result of rounding.

### ⚠️ Colliders — the genuinely hard part

`tileCollider` is currently **per-tileset, not per-GID** (`TilesetDef.tileCollider` applies
to every tile in the sheet; see `TilesetSystem.getTileCollider`, which is just
`this.gidToTileset(gid)?.tileCollider`). A rounded convex corner tile is only ~half solid,
so reusing a full-tile collider leaves an **invisible square lip** the player collides with
where the art shows open floor.

Your options, in rough order of preference:

- **(a) Accept full-tile colliders for now.** Rounded walls are then *visually* rounded but
  *physically* square. For an outer perimeter corner the player can never reach, this may be
  completely invisible in practice — and it is by far the smallest diff. **Strongly consider
  this**, and if you take it, prove it: show where a player could and couldn't notice, and
  document the limitation.
- **(b) One tileset per collider shape.** Since `tileCollider` is per-sheet, splitting the
  corner tiles into their own small tilesets gives each a distinct box with **zero engine
  changes**. Costs more registry entries and more GID bookkeeping.
- **(c) Make `tileCollider` accept a per-GID map** (`{ [gid]: box }`) in `TilesetSystem`.
  The most correct, and the only runtime change contemplated here. If you do this: it
  touches `getTileCollider`, and `MapSystem` caches colliders per chunk (`colliderCache`,
  `subTileColliderCache`, `getSolidGrid`) — verify the caches key off GID correctly and that
  `getSolidGrid`'s "full-tile solid wins over sub-tile box" logic still holds. Keep it
  backward compatible: a plain `TileCollider` object must keep working.

Pick one, justify it, and **do not silently ship a collider mismatch** — if you take (a),
say so prominently.

A related subtlety: a diagonal gap between two rounded corners can become walkable if
colliders shrink. Wall rings exist to be sealed. Check `Physics` / `getSolidGrid` behaviour
on diagonal movement before shrinking anything. Note `Pathfinding.ts` already refuses
diagonal moves that clip a solid corner (line ~100) — the player's collision path may not
be equally strict, so verify both.

---

## Guardrails

- **Ground is done — do not change `applyGroundTransitions`' behaviour.** Refactoring it to
  *share* table / helper code with walls is welcome and expected; changing what it *outputs*
  is not. The generated ground must be identical for a given seed. Verify with a fixed
  `CONFIG.seed` before/after.
- **One `walls` layer**, as today. No new layers.
- **Additive changes; preserve existing logic.** Don't refactor the generator wholesale.
  Keep the diff reviewable by a human.
- **Don't hand-edit generated map JSON.** Regenerate.
- **Don't touch the ground transition sheets or their `tilesets.json` entries.**
- Placeholder art is explicitly expected to be ugly. Don't spend effort making it pretty;
  spend it making the *slicing* right and legible.

---

## Verification (do all of these)

1. Regenerate: `node generate-maps.mjs` from `tools/map-generation/`. Must exit 0 with no
   unintended warnings.
2. Regenerate the minimap: `node gen-minimap.mjs`. It resolves every wall GID to an average
   color, so it must not crash on new GIDs and must still look like recognizable terrain.
3. **Audit every emitted GID** against `tilesets.json`: every wall GID resolves to a
   tileset, every one is listed in the map's `tilesets` array, and every solid wall GID has
   a `solid` entry. A missing `solid` entry produces a wall you can walk through — the most
   likely bug in this task, and invisible in a screenshot. Script this check.
4. `npx vite build` must pass. **Note:** `npm run build` currently fails on a
   **pre-existing, unrelated** error in `src/__tests__/spawnPosition.test.ts` (missing
   `@types/node` for `fs` / `path` / `__dirname`). That is not yours; don't fix it, don't let
   it block you, and don't report it as a new failure.
5. **Prove the perimeter is still sealed.** Write a check that flood-fills from the map edge
   and asserts it cannot reach the interior — the same invariant `sealPerimeterGaps`
   enforces. Run it on all 10 maps.
6. **Look at the result.** `npm run dev`, then screenshot a generated overworld room
   (Puppeteer MCP tools are available; the title screen's first `button` is New Game, and
   entering gameplay needs a `KeyD` keydown/keyup dispatched on `document`). Confirm rounded
   perimeter corners, no missing / black tiles, and no visible seams. An offline renderer
   that composites map JSON + tilesets straight to a PNG is a much faster iteration loop —
   the ground work used one and it caught tile-choice bugs well before the browser did.
7. **Walk into the rounded corners in-game** and confirm collision matches the art as well
   as your chosen collider option claims it does.

---

## Report back with

- **Your sheet layout decision, up front and prominent** — the grid, what each cell is, and
  the answers to the four questions in Half 1.
- The contact-sheet PNG path, and a screenshot of walls in-game.
- The files you changed, and a one-paragraph explanation of the wall selection algorithm and
  how it shares code with the ground pass.
- The new `CONFIG` knobs and their defaults.
- **Which collider option you chose and its exact consequence** — if the art and the physics
  disagree anywhere, say where.
- Proof the ground output is unchanged for a fixed seed, and that all 10 perimeters are
  still sealed.
- Anything you deliberately left out, any adjacency that falls back to a square tile, and
  what the *next* agent would need to pick up (building walls, re-cutting the legacy 64×64
  `stone-wall.png`, per-GID colliders).
