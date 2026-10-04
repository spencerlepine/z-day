# Map Border Improvement

## Goal

Make every overworld chunk's border **look like the world carries on** while **logically sealing the
player in**. Three fixes, in order:

1. **Border width** — the ground doesn't reach far enough; on a big screen the navy-blue void
   (no tiles) is visible past the edge.
2. **Tree density** — forest borders and big forest areas are too sparse; the player can walk through
   gaps and, in places, reach the edge of the map.
3. **Border variety** — borders are trees only. Use the newer art (ledges/cliffs, sunken water,
   outdoor walls, fences, boulders, logs, junk/props) to vary them per area type, so the perimeter
   is noisy and organic, never a visible straight line — but still impassable.

The border is a **visual illusion plus a logical wall**: past the playable edge, tiles keep rendering
to the edge of the screen, but the player can't walk there. The only exceptions are the openings
(trails / `area_exit` triggers) and artless doorways — gaps the player can walk into.

## Read first

- `AGENTS.md` (root) — design rules, especially "Maps & generated content".
- `tools/seed-map-generator/README.md` — read **"Forest borders"**, **"The layered ground system"**
  (the shell/margin and view paragraph), **"Structures: the wall perimeter…"**, and
  **"What `verify-maps.mjs` checks"** in full before touching code.

## Where the code lives

**The border code is in `tools/seed-map-generator/`, not `tools/outdoor-wall-generator/`.**
`outdoor-wall-generator` only paints the grayscale `walls` template into material sheets
(`walls-<material>`); the map generator places them (`skinWalls`, `CONFIG.wallMaterials`). Touch the
art tool only if a new sheet is genuinely required.

| Concern | File / symbol |
|---|---|
| Ring, ground shell, map size from ring | `lib/perimeter.mjs` — `generateBaseAndPerimeter`, `chunkMapSize`, `chunkShellMargin`, `borderReach`, `borderKindOf` |
| Forest band (seal lattice, deep fill, edge dressing) + leak test | `lib/forest-border.mjs` — `placeForestBorder`, `borderLeakTest`, `borderZones` |
| Tree size by depth, deep-fill candidates | `lib/forest-depth.mjs` |
| Sealing lattice, colliders, object catalogue | `lib/biome-objects.mjs` — `BORDER_LATTICE`, `OBJECT_TILE_COLLIDERS` |
| Openings / trails / triggers | `lib/openings.mjs` |
| Groves inside FOREST / FOREST_PATH chunks | `lib/area-content.mjs` — `planGroves`, `placeGroves` |
| Ledges/cliffs, sunken water | `lib/plateaus.mjs`, `lib/sunken-water.mjs` |
| Man-made props | `lib/props.mjs`, `CONFIG.props` |
| Tuning | `lib/config.mjs` — `groundBase`, `perimeter`, `border` (`border.forest.*`), `areaTypes[*].border`, `biome.forests` |
| Border kinds | `lib/vocabulary.mjs` — `BorderKind` (`FOREST`, `WALL`), `AreaType` |
| Runtime view cap | `src/systems/render/ViewportSystem.ts` (32×18 tiles max), `src/systems/world/TileCullingSystem.ts` (`CULL_MARGIN`) |

## Important: validation already exists and currently passes

Don't write a new border validator from scratch. These already exist:

- `borderLeakTest` (generator) floods a 12×14 px player box against real collider boxes and throws on a leak.
- `verify-maps.mjs` checks **containment** (pixel flood from spawn never reaches the outer 2 tiles or
  the void, except through `area_exit` triggers), **the view** (35×21 tiles of `ground-base` around
  every reachable tile), the playable mask, and opening width.

As of the last run, **all of these pass on the committed maps**, yet the human sees the void and
walkable gaps in-game. So the first job is to **reproduce each symptom and find why the checks miss
it**: a check that's wrong, a case it doesn't cover (e.g. groves inside the ring, `*_room` maps,
camera/zoom, culling), or a gap that only *looks* walkable. Fix the cause, then **tighten the
check** so it would have caught it. Report what you found.

## Constraints

- **Other agents are working in this repo at the same time** (uncommitted edits in `config.mjs`,
  `props.mjs`, `structures.mjs`, `containers.mjs`, `plateaus.mjs`, `room.mjs`, `verify-maps.mjs`,
  object sheets, …). Keep edits scoped to border code and the `border`/`groundBase`/`perimeter`
  sections of `config.mjs`. Never revert, reformat or "clean up" code you didn't write. Re-read a
  file right before editing it. Don't commit unless asked.
- **Never hand-edit `src/assets/maps/*.json`** — regenerate them.
- **Determinism:** one seeded `rng()` stream; adding/moving `rng()` calls changes every downstream
  map. Border placement uses `cellHash` of world tiles — keep using it for new border logic.
- **Object/ledge/wall sheets are append-only** (gids are stored in maps). Never delete the
  `*.lock.json` files in `tools/ledge-tile-generator/`.
- Keep the existing depth-sizing (trees get bigger further from the playable edge).
- Respect `MapSystem.getPlayableMask` and the openings: the trail must stay walkable and
  ≤ 5 tiles open across, every trigger reachable, every arrival clear.
- Don't make playable areas (groves' walkable ground, clearings, trails) dense — density goes in the
  border band and in non-walkable forest mass.
- No unused assets in `src/assets/` (build fails); dead code fails `tsc`.

## Part 1 — Border width (void visible on big screens)

1. Reproduce: run the game (`npm run dev`) and use `tools/browser-play-tester/map-shots.mjs` at a
   large canvas (e.g. 3840×2160 and an ultrawide like 3440×1440) standing at the playable edge of
   several chunks, at an opening's trigger, and in a corner of the ring. Note where the void shows.
2. Find the cause (shell margin `chunkShellMargin` / `groundBase`, map size `chunkMapSize`,
   `border.forest.view` vs the real view cap, culling, or something else).
3. Fix so ground always extends past what any allowed view can see from any reachable point, with a
   noisy outer edge (keep the map corners empty — the minimap relies on silhouettes).

## Part 2 — Tree density and sealing

1. Reproduce the walkable gaps (screenshot + tile coords). Check border bands **and** groves.
2. Increase coverage in the border band and big forest masses: lean much more on the 2–4 tree
   cluster sprites (`ObjectRole.CLUSTER`, trios, pairs) — raise `sizeByDepth.clusterShare`,
   `edgeChance`, deep-fill packing, and/or `depth` as needed. Keep size-by-depth.
3. The perimeter must be closed by colliders; visual density is a separate goal on top of that.

## Part 3 — Border variety (ledges, cliffs, water, walls, fences, rocks)

**Before implementing, send the human a short design and wait for approval:** which border
elements per `AreaType` (FOREST, FIELD, TOWN, DESERT, RIVER, FOREST_PATH) and per region, and how
they mix along one chunk's perimeter. Starting ideas:

- forest/forest-path: trees, plus boulders, logs, cliff faces;
- field: hedges/fences (`walls-hedge`, `fences`), tree clumps, ledges;
- town: brick/concrete walls, barriers, junk piles, shipping containers;
- desert: sandstone walls, `ledges-sand` cliffs, rocks (nothing grows on sand);
- river/swamp: sunken water banks, reeds, dead trees.

Rules for the design:

- The seal can be built from anything with a collider (trees, ledges, cliffs, walls, fences, water,
  even a boulder that leaves a slot narrower than the 12 px player). The validator checks colliders,
  not object type.
- Hide the line: vary the element along the perimeter in noisy runs, push it in and out (bumps),
  layer non-blocking dressing (ground cover, crowns, decor) over it, and let the outer band carry on
  as believable scenery.
- Extend `BorderKind` / `areaTypes[*].border` data-driven style (config, not new `switch`es);
  reuse `plateaus.mjs` / `sunken-water.mjs` / `skinWalls` / props pipelines rather than duplicating them.
- Keep the existing `borderLeakTest` + verify containment authoritative for every border kind.

## Verify (after each part)

```bash
cd tools/seed-map-generator
node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs
node render-chunk.mjs --shrink 2      # whole-map PNGs in /tmp/z-day-renders
cd ../.. && npm run build             # tsc + tests (asset usage) + vite build
```

Then in-game screenshots (`map-shots.mjs`) at the same spots as the reproduction. All must pass;
don't weaken a check to make it pass.

## Deliverable

Report back with:

1. **Root causes** for Part 1 and Part 2, and why the existing checks missed them.
2. **Changes** per part — files, config keys, and any check added or tightened in `verify-maps.mjs`
   / `borderLeakTest`.
3. **Evidence** — before/after screenshot paths (big screen, edge, opening, a few chunks of different
   area types) and the `verify-maps.mjs` summary lines.
4. Part 3's approved design and what was implemented vs deferred.
5. Anything that touched files other agents are editing, and any tuning the human should try by eye.
