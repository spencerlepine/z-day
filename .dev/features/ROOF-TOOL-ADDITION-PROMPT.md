## Role

You are extending `tools/outdoor-building-generator` so it can build a wide variety of roofs (shapes and rooftop accessories) that look good as pixel-art tiles in this game's projection. You are building **tool capability and foundation**, not final art. A later AI agent will use what you build to make the real buildings from `FEATURE-OUTDOOR-BUILDINGS-TODO.md`.

## Read First (in this order)

1. `tools/outdoor-building-generator/CLAUDE.md` (the tool's rules, which you must follow)
2. `tools/outdoor-building-generator/README.md`, all of it. The most important sections are "The projection", "Roofs", "Conditions", "Sheets", and "Roadmap".
3. `tools/outdoor-building-generator/bldgen/roofs.py`, `model.py` (the flat roof and `ROOFS`), `features.py` (chimney, `roof_moss`, `roof_hole`), and `textures.py`
4. `tools/outdoor-building-generator/models/roofs/*.building.yaml` and `palettes/buildings.yaml`
5. `.dev/features/FEATURE-OUTDOOR-BUILDINGS-TODO.md`, the master building checklist you will update in Part 2
6. Reference art (see below). Open every image.

## Current State (verify this yourself)

The tool is further along than "flat roofs only":
- **Flat**: parapet ring, fascia, recessed deck (`roof_tar` and others). The user likes this look.
- **Pitched (phase 5, done)**: `gable` (ridge x/y), `hip`, `shed` (lean-to), and `quonset`, with `shingles`, `tin`, and `sod` roof patterns, `crease`, and `logs` walls. Models are in `models/roofs/` (gable-house, front-gable, hip-house, lean-to, quonset, log-cabin).
- **Existing roof features**: `chimney`, `roof_moss`, `roof_hole`, `rim_bite`, `char`, and the condition recipes.

Before writing any code, run `python3 -m bldgen mockups models/roofs` and look at the output. Then write down which roof types still need to be added and which existing ones need work. Don't rebuild anything that already works.

## Hard Constraint: Additive Only

**Every existing flat-roof and pitched-roof result must stay pixel-identical.** The user likes what is there now. Extend it, don't restyle it.

- Defaults must not change. A new parameter must default to the current behaviour.
- The tool is deterministic ("same file, same pixels"), so prove nothing changed:
  1. Before your first code change, copy `output/` to a baseline, e.g. `output-baseline/` (git-ignored, outside `output/`). Get it by running `mockups` for `models/box`, `models/shapes`, and `models/roofs`, `overlays`, and `render` for every existing model.
  2. After each chunk of work, regenerate the same set and pixel-diff it against the baseline (a short numpy/PIL script is fine). Any difference is a regression you must fix before going on. The only exception is a difference the user has explicitly approved.
- Do not edit existing `models/**` files or existing `sheets/*.sheet.yaml` entries. Gids are append-only. Put new demo models in a new family folder, e.g. `models/roofs2/` or `models/roof-accessories/`.
- `bldgen/` stays generic, as `CLAUDE.md` requires. New roof builders go in `ROOFS` / `roofs.py`, new accessories go in `features.py`, and colours go in `palettes/buildings.yaml`.

## Art Direction

The goal is roofs that **read well as pixel art at this camera angle and tile together cleanly**, not realistic 3D models. The reference games have worked out seam joins, tile-able edges, and the perspective illusion. Follow them loosely for perspective, silhouette, and how roof pieces meet.

Reference art:
- `.dev/features/1-roof-examples-ref.png`, `.dev/features/2-roof-examples-ref.png`
- `.dev/tmp/*`. The overworld shots are `abandoned-suburbs-overworld.png`, `abandoned-warehouse-overworld.png`, `tldrawFile*.png`, and `Gemini_Generated_Image_*.jpeg`. Ignore `2-dirt-roads-look-odd.png`, which is unrelated.
- Accessories: `.dev/tmp/roof-hole-and-vent-fan.png`, `.dev/tmp/roof-rocks.png`, `.dev/tmp/roof-fan-and-moss.png`

Rules that come from the projection (see README):
- A building is still exactly `W x (D + h)` cells, plus whatever extra rows a pitched roof grows upward. The bottom D rows are the collider and the upper rows are walk-behind. Roofs must not overhang a neighbour's cells.
- Only top and south faces are visible. Check every roof in the S/E/W/N facings.
- The roof must still read with `--shadow-enabled false`.

## Scope

### A. Roof shapes (brainstorm and extend; candidates, not a mandate)
Steep pitch (church/chapel, gothic), shallow pitch, gambrel (barn), mansard, rounded/barrel variants, saltbox or asymmetric gable, cross-gable/valley joins on L/T shapes (the seam where two roof blocks meet), dormers, steeple/spire stub (church `h2`, steeple reaching `h3`), gas-station canopy (a flat roof on posts), and the concrete/rebar ruined roof edge the README lists as a follow-up.

### B. Rooftop accessories (mostly flat roofs)
These come from the references: AC units, vent fans and turbine vents, roof hatch, pipes/stacks, gravel/rocks, puddles, moss patches, holes, satellite dish, water tank stub, skylight, and solar/sheet scrap. Pitched roofs get a chimney at most, plus perhaps a vent pipe or a missing-shingle patch. Suggest any you think are missing.

Accessories should be placeable from a model as `features` entries, like the existing `chimney` and `roof_moss`. A condition recipe may also scatter them.

### Out of scope
Final texturing/materials polish, shipping sheets (`--ship`), editing `src/assets`, map generation, and interiors. Don't git stage or commit anything.

## Workflow

1. **Audit**: take the baseline snapshot, render the existing roof mockups, and review them against the references.
2. **Plan**: create `.dev/features/ROOFS-TO-DRAW.md`, which is currently empty. Use the format below. Group items into small chunks, roughly one roof type or a few accessories per chunk. Send it to the user for a quick OK before you write code.
3. **For each chunk**:
   - Implement it in `bldgen/` and add a demo model in the new family folder.
   - Run `mockups` for that family. Look at every image at 1x and 3x, check for **zero warnings**, and run the regression diff.
   - Send the user the absolute paths of the preview PNGs: `overview-3x.png`, `facings-3x.png`, `street-3x.png`, `conditions-3x.png`, and a close-up if useful. Add one line per image saying what to look at.
   - Mark the item `[PENDING-APPROVAL]` and wait for feedback. Iterate until the user approves, then mark it `[DONE]`. Don't start the next chunk until the current one is approved.
4. **Document the tool**: in `README.md`, update the "Roofs" section (new types and spec keys), the "Overlays" section (new accessories), and the "Roadmap". Keep the README's existing style.
5. **Update the building prompt** (Part 2 below).

## Part 2: Make `FEATURE-OUTDOOR-BUILDINGS-TODO.md` roof-aware

Do this after the tool chunks are approved. It is edit-only; don't change statuses.
- Add a short "Roofs" guideline subsection. It should cover the available roof types and accessories, how to pick one for a building, the spec keys to use, and a pointer to README "Roofs" and `ROOFS-TO-DRAW.md`.
- On each checklist building line, add an inline roof note, e.g. `roof: gable shingle, chimney` or `roof: flat tar + AC units, vent fan; abandoned: gravel, moss, hole`. Include variations where they make sense, such as church `steep gable + steeple`, barn `gambrel`, quonset `quonset tin`, and gas canopy `flat on posts`.
- Update the "Cross-cutting variant layers → Roof types" line to reflect what now exists.

## `ROOFS-TO-DRAW.md` format

```markdown
# Roofs to draw
Status: [TODO] | [IN-PROGRESS] | [PENDING-APPROVAL] | [DONE]

## Existing (baseline, must stay pixel-identical)
- [DONE] flat parapet (tar) ...
- [DONE] gable / hip / shed / quonset ...

## Chunk 1: <name>
- [TODO] <roof type or accessory>: spec keys, used by <buildings>, notes
```

## Definition of Done

- Every planned item in `ROOFS-TO-DRAW.md` is `[DONE]` (approved by the user) or has been explicitly deferred.
- The regression diff against the baseline shows zero changed pixels for all existing models.
- The mockup runs give zero warnings, and the README documents every new roof type and accessory.
- `FEATURE-OUTDOOR-BUILDINGS-TODO.md` has the roof guideline section and a roof note on every building line.
- Final message: a summary listing what was added, the paths of the new mockups, any deferred items, and any open questions.
