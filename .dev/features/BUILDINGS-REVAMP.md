# Buildings Revamp

## Goal

Outdoor buildings in Z-Day look too alike: same box silhouettes, same hard 90° edges, same templates reused across
unrelated types (a police station reads like an apartment block). Make them more varied and less boxy, through
**opt-in** additions to the building generator. Keep every shipped building pixel-identical unless the human approves
redrawing it.

The task is loosely defined and covers several separate problems. First split it into scoped workstreams, prototype
each one, and get the human's approval before shipping anything.

## Problems to address

| # | Workstream | Problem |
|---|---|---|
| W1 | Template variety | Families reuse the same templates. Police, apartments and shops share silhouettes, roofs and wall treatments. |
| W2 | Roof edges | Every roof / parapet edge is a hard 90°. Add bevel / chamfer / rounded options on the top horizontal edges. |
| W3 | Vertical wall joins | Every vertical corner is a hard 90°. Add chamfered, rounded or indented corners. |
| W4 | Masonry depth | Brick and stone read flat. Add slight shading and real 1px indent lines (mortar, course lines) with highlight / shadow. |
| W5 | Footprint variety | Mostly rectangles. Add chamfered or rounded footprint corners, L / T shapes, stepped or angled walls. This affects lots, doors and colliders. |
| W6 | Front props | Most buildings stand bare. The haunted house works because it has bushes, a fence and more around it. **Brainstorm only**: list the world objects each family would need. Building them is a follow-up task. Write one entry per object group into `/home/spenlep/workplace/z-day/.dev/TODO-ART.md`, matching the existing entry format there (`### <title> [STATUS: TODO]`, Description / Effort / Parallelizable / Model / Type / Needs design doc / Open questions). |

Scope is **every building family** the generator outputs (`output/`, ~110 models), not just the ones named here.
Prototype on the pilot families first: `warehouses`, `shops`, `concrete`, plus the families in
[Known bad buildings](#known-bad-buildings) and any other bad buildings your Phase 1 audit finds. Roll out to the
remaining families after the human approves the pilot.

## Read first

- `/home/spenlep/workplace/z-day/tools/outdoor-building-generator/CLAUDE.md` and `README.md`, **in full**. The most
  important sections are "The projection", "Model file", "Roofs", "Conditions", "Layers" and "Sheets" (the gid table).
  Existing features to reuse before you write new code: `blocks` (L/T shapes), `chamfer`, `prism` parts, `kind: porch`,
  roof types and `extend`.
- `bldgen/` (`model.py`, `roofs.py`, `features.py`, `conditions.py`, `sheet.py`, `mockup.py`), `palettes/buildings.yaml`,
  `models/<family>/`, `sheets/*.sheet.yaml`.
- Existing art: `/home/spenlep/workplace/z-day/tools/outdoor-building-generator/output/` (one folder per model).
- World objects / props: `/home/spenlep/workplace/z-day/tools/object-tile-generator/` (README, `models/`). Read-only for
  this task, used for W6.
- Map placement (v1): `/home/spenlep/workplace/z-day/tools/seed-map-generator/` (README,
  `lib/config/buildings.mjs` = `CONFIG.buildings.sheets`, `lib/config/rooms.mjs` = `rooms[].art`,
  `lib/config/districts.mjs`, `lib/districts.mjs` / `lib/houses.mjs` = lot placement and `placeSheetBuilding`).
- `/home/spenlep/workplace/z-day/.dev/TODO-ART.md` (format for W6 entries).

## Hard rules

- **Do not `git add` or `git commit` anything.**
- **Do not run the full `npm run build`.** Other AI agents share this repo, and a full build may pick up their
  half-finished tool code or break their work. Run only targeted checks on files you touched (e.g.
  `npx vitest run <test-file>`). Hand the full build to the human (see Phase 4).
- **Do not run full map generation** (`node generate-maps.mjs`, `npm run build:maps`, `gen-minimap.mjs`) for the same
  reason. You may run `node render-chunk.mjs <map-id> --out <dir>` on the maps that already exist. It only reads them.

## Constraints

- Gids are append-only. Never reorder, move or edit a shipped sheet entry. New variants are **new appended entries**.
  A sheet that runs out of room gets a `<sheet>-layers`-style overflow sheet, or a new sheet on the next free 10000
  block after the highest block in use. Check the README gid table **and** every `sheets/*.sheet.yaml`. Don't assume
  the table is complete.
- Every new generator feature is **opt-in**, controlled by new model / block keys that default off, so existing models
  render exactly as before. Prove it: render every existing shipped sheet to `output/` (no `--ship`) before and after
  your `bldgen/` changes, and confirm the PNG + JSON are byte-identical. The only allowed exception is a model the
  human explicitly approves for an in-place redraw (see Known bad buildings).
- Keep `bldgen/` generic: change it only for features any building could use, and document each one in the README.
  New buildings are new `models/<kind>/<name>.building.yaml` files. Colours and materials come from
  `palettes/buildings.yaml` (add ramps there, no hard-coded colours).
- Never hand-edit generated PNG/JSON or `src/assets/maps/*.json`. Edit models, palettes or `bldgen/`, then rerun.
- Mockups and previews go in `tools/outdoor-building-generator/output/mockups/revamp/` (git-ignored) or `.dev/assets/`,
  **never** `src/assets/`. `src/__tests__/assetUsage.test.ts` fails on any asset nothing references.
- Don't `--ship` a sheet the map generator doesn't place yet (same asset-usage test).
- Keep the 3/4 grid projection: footprint W x D at height h is exactly W x (D + h) cells. Rounded or angled shapes
  must be foreshortened the same way as existing `prism` parts.
- Reuse existing on-theme art and features before drawing new art or writing new code.
- Python: use `/home/spenlep/workplace/z-day/tools/character-sprite-generator/.venv/bin/python -m bldgen ...`. System
  `python3` is 3.7, too old.
- A build must produce **zero warnings**.
- Keep the diff scoped: extend the tool, don't refactor unrelated legacy code.

## Phase 1: Research, breakdown and mockups

1. Read everything in "Read first". Open the existing output of **every** model in
   `tools/outdoor-building-generator/output/` at 1x and 3x.
2. Diagnose. Audit every model against W1-W5 and add any other bad buildings you find to the known-bad list, marked
   as found by you. For each known-bad building, write one line on what is wrong with it. For W1, list which families share
   templates (same model, same block layout, same roof or wall treatment) and why they look alike.
3. Turn each workstream (W1-W5) into a scoped task: the generator feature or model change it needs, the families it
   touches, whether it changes footprints / colliders / doors, and its effort (S/M/L).
4. For **each workstream W1-W5**, make **3 distinct versions** (A/B/C) so the human can steer between ideas. Show each
   version:
   - on at least two contrasting pilot buildings (e.g. a brick shop and a concrete warehouse);
   - with all four facings (S/E/W/N) at 3x and an `intact` + one damaged condition;
   - on real ground with the player sprite for scale, using the existing `mockup.py` pipeline;
   - beside the current version of the same building (before | after).
5. For W5, also render a `maptest`-style check for each version: footprint (red) / walk-behind (blue) cells, the door
   cell, and a player sorted behind and in front of the building.
6. Render one overview sheet: the pilot families before and after, with all of W1-W5 combined in the best-guess
   versions.
7. W6: draft the prop lists per family (5-10 items each, reusing existing object-tile-generator objects where they
   exist). **Don't write to TODO-ART.md yet.** Include the lists in the Phase 2 report.
8. Look at every PNG yourself at 1x and 3x before you show it. Fix seams, broken corners, wrong foreshortening and
   shadow errors first.

## Phase 2: STOP for human approval

Stop here. Don't touch `bldgen/` defaults, ship sheets, or change the map generator until the human signs off. Report:

- every preview PNG as its own **absolute path**, one per line, grouped by workstream and version. No globs;
- one line per version saying what it does differently;
- the diagnosis from Phase 1 step 2 (known-bad buildings, template overlap);
- the scoped task list from Phase 1 step 3;
- for each known-bad building, your proposal: in-place redraw (same gids, shipped art changes) or a new appended
  variant that replaces it in the map config. Recommend one;
- the gid plan: which sheets get appended entries, which need a new sheet or overflow, and the exact firstgid blocks;
- the W5 impact on map placement (lot sizes, door snapping, colliders) and how you plan to handle it;
- the W6 prop lists;
- open questions.

Then iterate on the human's feedback, regenerating mockups (still 3 versions where they ask for alternatives), until
they approve the version of each workstream, the families in scope, the known-bad decisions, the gid plan and the prop
lists.

## Phase 3: Generator and sheets (after approval only)

- Implement the approved features in `bldgen/` as opt-in keys. Run the byte-identical check on every existing shipped
  sheet and report the result.
- Author the approved model variants and append their sheet entries (including the condition / layer variants the
  family already ships, e.g. fortified, mossy).
- Regenerate the dependent art that must match. Check door atlases and the `<sheet>-doors` frames. If a new footprint
  moves a door, check the matching interior entry as well.
- Write the approved W6 entries into `/home/spenlep/workplace/z-day/.dev/TODO-ART.md`.
- Update the README: new model keys, the gid table rows, and any new validation.
- Check every sheet's `-preview-2x.png` and `-maptest-3x.png` at 1x and 3x.
- `--ship` only the sheets that Phase 4 will place.

## Phase 4: Integrate into the v1 map

Map generator: `tools/seed-map-generator/` (v1, **not** `seed-map-generator-v2`).

- Add the new variants to `CONFIG.buildings.sheets` and the relevant `rooms[].art` weights so the pilot districts roll
  them alongside (or in place of, for the approved known-bad replacements) the old ones. Leave every other district
  unchanged.
- If W5 shipped, make sure lot placement, door snapping and colliders handle the new footprints.
- Run only targeted checks (unit tests for the files you touched). **Don't regenerate maps or run the full build.**
- Render before-images now with `node render-chunk.mjs <map-id> --out <dir>` for 3-4 affected chunks (Town Center,
  Industrial Zone / Warehouse District, The Dead Zone).
- STOP and hand off to the human with the exact commands to run:
  ```bash
  cd /home/spenlep/workplace/z-day/tools/seed-map-generator && node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs
  cd /home/spenlep/workplace/z-day && npm run build
  ```
  When the human confirms these passed, render the same chunks again as after-images and look at them.

## Done when

- The approved workstreams are shipped for the approved families. All other shipped sheets are byte-identical to
  before.
- Doors, colliders and walk-behind sorting are correct on every new variant (maptest checked). Zero build warnings.
- W6 prop entries are in `.dev/TODO-ART.md`.
- Map config is updated, and the human has run the map regen, `verify-maps.mjs` and `npm run build` successfully.
- Final report: what shipped (families x features, sheets, gid blocks), files changed, absolute paths to before/after
  renders of the affected chunks (one per line), the byte-identical check result, and anything skipped or still open.
  The human reviews it all by hand.

## Known bad buildings

These are examples the human has noticed so far, **not an exhaustive list**. Expect to find more in the Phase 1 audit.
Diagnose each one in Phase 1 and propose a fix in Phase 2. Outputs are under
`/home/spenlep/workplace/z-day/tools/outdoor-building-generator/output/<id>/`.

- `autoshops-block-white`
- `autoshops-block-blue`
- `blast-bunkers-blast-bunker`
- `blast-bunkers-blast-bunker-blasted`
- `box-medium-house`
- `box-garage-store`
- `concrete-foundation`
- `box-small`
- `diners-diner-flat`
- `diners-diner-railcar`
- `diners-diner-vestibule`
- `labs-lab-concrete`
- `labs-lab-panel`
- `labs-lab-vestibule`
- `police-block`
- `police-brick`
- `police-brick-fortified-2`
- `ruins-corner-west`
- `ruins-broken-front`
- `ruins-shelled-block`
- `trailers-trailer-tipped`

Found in Phase 1 audit (same W1-W5 treatment plus the round-2 items; `concrete-foundation` and
`trailers-trailer-tipped` above are the same group):

- `bunkers-bunker-medium`
- `bunkers-bunker-medium-blasted`
- `bunkers-pillbox-small`
- `bunkers-pillbox-small-blasted`
- `concrete-foundation-small`
- `concrete-medium-block`
- `concrete-medium-blown`
- `concrete-medium-shelled`
- `concrete-medium-stub`
- `concrete-small-block`
- `concrete-small-gutted`
- `concrete-small-shelled`
- `trailers-trailer-cream`
- `trailers-trailer-rusted`
- `trailers-trailer-white`
- `roof-accessories-abandoned-store`
- `roof-accessories-flat-store`
- `roof-accessories-gable-house`
- `roof-accessories-radio-shack`
- `roof-accessories-scatter-house`
- `roof-accessories-small-shop`
- `roof-accessories-warehouse`

## Rejected

- W5-C (round / V-cut end, `footprint-c`): rejected. The generator code is kept; no model or sheet uses it.

## Round 2 status

Implemented behind flags; mockups in `tools/outdoor-building-generator/output/mockups/revamp/round2`;
nothing shipped. Flags are global (`bldgen/flags.py`). **Defaults decided** (approved to ship in place for all
buildings, same gids): lip inset-wide (3/2), ledges (w 2, storeys), base seeded, round-px on, varied brick
normal strength without quoins, corner-half where a model has `corner_r`; chamfer and cap off (lip wins).
`--legacy` turns all of it off (old pixels, the regression baseline); `--round2` is the full preset.
Not shipped yet.

| # | Feature | Keys | Flag |
|---|---|---|---|
| 1 | Inset roof lip | `roof.lip: inset`, `lip_w`, `lip_h` | `--roof-lip inset-wide\|inset-tall` |
| 2 | Wide roof chamfer | `roof.edge: chamfer`, `edge_w` 4-6, `edge_blend` | `--roof-chamfer 4..6` |
| 3 | Storey ledges | `ledge: {w, mat, storeys}` | `--ledges` |
| 4 | Dark roof cap | `roof.cap: overhang`, `cap_w`, `cap_mat` | `--roof-cap dark` |
| 5 | Half-size corner cuts | `corner_r: 6`, `cut_step: 2` | `--corner-half` |
| 6 | Seeded base elements | `base: {kinds, seed}` | `--base seeded` |
| 7 | Rounded silhouette corner pixels | `round_px` | `--round-px` |
| 8 | Varied brick (+ quoins) | material `brick_varied`, `quoin` | `--brick-varied`, `--brick-quoin`, `--brick-strength` |
| 9 | All-buildings preview | none | `mockups-all`, `mockups-contact` |

Item 1 wins over item 4 when both are on. Full run: `mockups-all --out output/mockups/baseline` (no
flags) and `mockups-all --round2 --out output/mockups/round2`, then `mockups-contact`
(`round2/contact-<group>-{1x,3x}.png`, `round2/overview-round2-3x.png`).
