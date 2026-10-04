# Implement a tile from the TODO list

You are working on **Z-Day**, a 2D top-down zombie survival RPG that runs in the browser (Vite +
PixiJS). It's set in the 1990s, post-apocalyptic, gothic and rainy. The route runs woods → road →
suburbs → downtown → industrial/junkyard → swamp → sewers → hospital → military base →
underground lab.

The user names one item (or a few) from **`.dev/TILE-IDEAS.md`**. Take it from nothing to placed in
the generated world:

**model → sprite sheet → `src/assets/sprites` → map generator places it → maps regenerated →
checked off in the list.**

Be direct. This is a production line, not a research project. Read only what a step needs, make
the obvious call yourself, and keep moving. The user wants the item in the game, plus a short list
of the choices you made.

---

## Hard rules

- **No in-game testing.** Don't start the dev server or any browser (puppeteer, playwright,
  `tools/browser-play-tester/*`, the `run` skill). The checks are: the generator's own verifier, the build,
  and **looking at PNGs directly** with the Read tool. Upscale tiny ones first, e.g.
  `python3 -c "from PIL import Image; i=Image.open('X.png'); i.resize((i.width*4,i.height*4),0).save('/tmp/x4.png')"`.
- `AGENTS.md` at the repo root is binding. These are the rules that bite here:
  - **Never hand-edit `src/assets/maps/*.json` or any sprite PNG.** Edit the generator or model,
    then regenerate.
  - **Dead code fails the build** (`noUnusedLocals`). Use enums for fixed sets. New content is a
    data edit, not a new `switch`.
  - **`assetUsage.test.ts` fails on an unreferenced file under `src/assets/`.** Scratch work goes
    in `output/` or `/tmp`, never in `src/assets/`.
  - **Gid blocks must not overlap** (`tileGids.test.ts`).
  - **Object sheets are append-only.** Never reorder or remove entries, because maps store gids.
- Keep the generator deterministic from `CONFIG.seed`. Biome objects must stay a pure function of
  the world tile, so chunks and the world minimap agree.
- **Don't commit or stage.** The working tree holds the user's uncommitted work.
- Art style for everything:
  - 3/4 top-down (35° camera), 16-bit pixel art, 16 px = 1 tile = 1 m.
  - Muted earth tones: rust, olive drab, faded fabric, worn blacks. No bright or saturated colours,
    no pure black or white.
  - Thick solid outline, flat cel shading, no gradients or dithering.
  - Colours come from the tool's palette file, never inline.
  - The game is dark and grey, so a prop should read against grass, dirt and gravel.

---

## How to run this: you orchestrate, subagents do the work

Your context holds **decisions and gate results, not file dumps**. Every step marked
**(subagent)** goes to a fresh `general-purpose` subagent with a self-contained brief. A subagent
can't see this conversation. Each brief must include:

- the item line(s) from `TILE-IDEAS.md`, verbatim;
- the **Hard rules** section above, verbatim;
- this file's section for its step;
- the handoff from earlier steps: names, gids, paths and decisions made.

Ask each subagent to end with a **report of 15 lines or fewer**: files changed, names/gids, command
output tails, PNG paths to look at, and anything it couldn't do.

**When to run in parallel.** If the user named several items, their **Art** steps may run in
parallel, but only if they write to different sheets. Two items going into the same sheet run one
after the other, because the sheet YAML is append-only and order is the gid. **Integration** always
runs one item at a time: everything edits `generate-maps.mjs`.

**Gate each step yourself before moving on.** If a gate fails, continue the **same** subagent with
the specific failure (SendMessage); don't start over. Give each step **at most 2 fix rounds**. If
it's still failing after that, stop that item, leave the repo building, and report it.

**Ask the user only** when the item itself is ambiguous in a way that changes the art. Example: the
list says "Sedan Car" twice, and the second block clearly means a pickup truck. Placement, density,
variant counts and naming are your call: decide, and list the decisions in the final report.

---

## Step 0: Classify and plan (you, ~2 minutes)

1. Read the item's line in `.dev/TILE-IDEAS.md`. The section header says which tool it belongs to.
2. Pick its **kind**:

| kind | examples | art tool | lands in |
|---|---|---|---|
| **Ground material** | asphalt, sidewalk, mud, bog, concrete, grate, sludge, lab floor, biomass creep | `tools/ground-tile-generator/` | `src/assets/sprites/tiles/ground/16x16-<name>.png` + `tilesets.json` |
| **Ground decal** | blood, oil, scorch, litter | `tools/object-tile-generator/` (flat 1×1 objects) | object sheet, placed on the `ground-decor` layer (no collision) |
| **Static object** | nature, cars, tires, cones, barriers, furniture, tentacles | `tools/object-tile-generator/` | `src/assets/sprites/tiles/objects/static/16x16-<sheet>.png` + `<sheet>.json` |
| **Interactable** | hatch, generator, ladder, sewer hole | `tools/object-tile-generator/` for the art | `src/assets/sprites/tiles/objects/interactable/` + `InteractableRegistry.ts` |

3. Write a **plan of 10 lines or fewer**:
   - **Object names.** Lowercase-kebab, matching the existing pattern. Examples:
     `sedan-red-horizontal`, `sedan-red-burnt-vertical`, `tire-pile-2-variation-1`.
   - **Variants and facings.** A sheet takes only a model's first `views` angle, so **each facing
     is its own model file**. Derive variants (colours, burnt, damaged) from one base model with
     `include:` and material overrides; never model each one from scratch.
   - **Cells per object.** Use the README's standard size classes where they fit. A car is roughly
     2×1 horizontal or 1×2 vertical; a shipping container 3×2 or 2×3.
   - **Target sheet.** Append to an existing sheet if the family fits, or name a new one. Group by
     theme: `vehicles`, `street-props`, `junk`, `military`, `lab`, `furniture`, `decals`. Don't make
     a sheet per item.
   - **Placement** (fill in the table below).

**Placement table.** Write it into the plan, then carry it into the Integration brief:

| question | answer |
|---|---|
| Regions / rooms | `Region.FOREST`, `Region.DOWNTOWN` or `Region.SWAMP`, or named rooms from `CONFIG.rooms` (Industrial Zone, Town Center, Factory Grounds, Warehouse District, Residential South, Suburban West, Southern Fields, Outskirts, The Dead Zone), or interiors |
| Anchor | Pick one or more: open ground · forest edge · water edge · along a path/road · beside a building's south or side wall (never north) · inside a walled compound · inside a fence pen · against an interior wall · scattered in a cluster with its kin |
| Frequency | Per-block chance (biome roles) or per-chunk count range (structure-anchored). Say roughly how many land per chunk |
| Footing | Which ground it may stand on (`Footing` enum; man-made props usually want gravel/dirt/asphalt, which may need a new `Footing`) |
| Grouping | Alone, in pairs, or in clusters (tire piles near tires, cones in a row, cars in a lot). Which existing objects it pairs with |
| Never | Doors and their approach, a building's door apron, spawn, boss arena, the walkable route, water |

Rules of thumb:
- **Nature** goes through the biome catalogue.
- **Man-made outdoor props** go near structures and paths. Downtown and industrial get the most;
  forest gets a rare wreck by a road; swamp gets junk and decay.
- **Furniture** goes in interiors.
- **Infection art** (tentacles, ooze, biomass) gathers toward the lab and The Dead Zone.
- **Frequency starts sparse.** A prop reads as placed when it's rare, and as noise when it's
  everywhere.

---

## Step 1: Recon (subagent, `Explore`, read-only; skip if a previous run's handoff covers it)

Ask for a **brief of 25 lines or fewer** answering the following. Paths are relative to the repo
root.

1. **Closest existing model to copy**, and the palette ramps that fit. Look in
   `tools/object-tile-generator/models/` and `palettes/objects.yaml`.
   For ground: the `REPLACEMENTS` / `VARIANTS` entries in
   `tools/ground-tile-generator/generate-ground-tiles.py` closest in feel.
2. **Next free gid block.** Read every `firstgid` and `max_tiles` / `size` in
   `src/assets/sprites/tiles/objects/*/*.json` and `src/assets/sprites/tiles/ground/tilesets.json`.
   - Ground sheets take 20 gids each inside the reserved ground block 1001-3000 (currently 1001-1120).
   - Object sheets are spaced in 100/300 blocks; check the README table in
     `tools/object-tile-generator/README.md` "Sheets and gids".
3. **Where in `tools/seed-map-generator/generate-maps.mjs` the item hooks in.** Give line numbers and
   say whether the existing hooks are enough or a new one is needed:
   - for biome objects: `Flora`, `Footing`, `ObjectRole`, and `CONFIG.biome.objects` (`sheets`,
     `kinds`, `grids`, `flora`);
   - for ground: `Material`, `MATERIAL_FIRSTGID`, and `CONFIG.groundOverlay` / `groundVariants` /
     `structureGround` / `paths`;
   - for structures: `CONFIG.buildings` / `wallCompounds` / `interactables` / `decor` / `interiors`.
   - Also check: does a **props pass** for man-made objects already exist? An earlier run of this
     prompt may have added one, e.g. `CONFIG.props`. If so, how is it configured?
4. **What `tools/seed-map-generator/verify-maps.mjs` and `gen-minimap.mjs` need for this kind.** For
   example, the minimap colour of a new material, or footing checks.
5. **For an interactable only:** how an existing comparable def is wired. Cover
   `src/entities/world/InteractableRegistry.ts` (`InteractableType`, `sprites`), its sheet JSON in
   `objects/interactable/`, and how the generator places it. Does the item's behaviour already
   exist, or is it a new mechanic?

---

## Step 2: Art (subagent)

### Static object, decal or interactable art: `tools/object-tile-generator/`

The brief must tell it to **read `tools/object-tile-generator/README.md` and its `CLAUDE.md`
first**, and follow them. They're short and binding: cells, foot, collider and the art rules. Then:

1. Write `models/<kind>/<name>.object.yaml`, one per object. Copy the closest model from recon and
   keep `px_per_m: 16` and the shared camera.
   - **Collider:** only where it should block, at the foot. A cone or tire is a small foot box; a
     car is the body's ground footprint. Decals get `box: null`.
2. Run `python3 -m objgen render models/<kind>/<name>.object.yaml` and **look at**
   `output/<name>/preview.png` at 1× and 3×.
   - It must read as the thing at 1× (game scale).
   - Zero `WARNING`s.
   - **No more than 4 render rounds per model.** After that, take the best version and flag it.
3. Append to `sheets/<sheet>.sheet.yaml`. For a new sheet, copy an existing one and give it:
   - the next free `firstgid` from recon;
   - `max_tiles` with headroom for future variants;
   - a fitting `minimap_color`.
4. Run `python3 -m objgen sheet sheets/<sheet>.sheet.yaml` and look at `output/sheets/<sheet>.png`.
5. **New sheet:** add its row to the README's gid table.

Interactables live in `objects/interactable/`, which uses a different JSON format. If objgen can't
write that format directly, render with objgen and adapt the output to the format of an existing
interactable sheet. Don't hand-paint.

**Report:** model paths, sheet name, `firstgid`, every object name with its cells, and the preview
PNG paths.

### Ground material: `tools/ground-tile-generator/`

1. Add the terrain to `REPLACEMENTS`, with a muted colour that sits beside the existing ones.
2. Add four centre-tile texture variants to `VARIANTS`, using the existing ops. An animated one
   (sludge, bog water) uses `{"frames": n, "ops": [...]}` like water, and must loop seamlessly.
3. Register its sheet in `src/assets/sprites/tiles/ground/tilesets.json` at the next free 20-gid
   `firstgid`, in the same shape as its neighbours. If it blocks like water, add the matching
   `colliders`.
4. Run `cd tools/ground-tile-generator && python3 generate-ground-tiles.py`. Look at the 4×
   upscaled `16x16-<name>.png` and its variant strip.
5. **Decals are not ground materials.** They're 1×1 objects; see the table in Step 0.

### Your gate (you)

Read the sheet PNG (upscaled) and one or two previews yourself. Ask:

- Does it read as the item?
- Does it fit the palette and outline style of the neighbouring sheets?
- Is anything clipped?

Send back specific fixes, or move on.

---

## Step 3: Integration (subagent)

Hook the item into the map generator per the placement table. The brief must tell it to read
**only the sections of `generate-maps.mjs` that recon pointed to.** The file is about 6000 lines
with thorough docblocks.

Pick the path by kind:

- **Biome object (nature, or anything that should also show up in the world-map gaps):**
  1. Add the sheet to `CONFIG.biome.objects.sheets`.
  2. Add a `kinds` rule. **An object name no rule matches throws**, so the rule must cover every
     name in the sheet.
  3. Add a `Flora` member if it's a new family.
  4. Add its weights in `flora` for each region.
  5. Add a new `Footing` only if the existing ones can't express where it stands.
- **Man-made prop:**
  - **If a props pass exists:** extend its data.
  - **If not:** build it once, generically, as data. That means:
    - a `CONFIG.props` block, one entry per prop family: sheet, objects, regions, anchor, count or
      chance, footing, grouping, clearance;
    - one placement pass, called from `generateRoom`, that tries each entry's anchor. Run it
      **after** structures and **before** containers, and keep the walkability guarantee: never
      strand a door, crate, spawn or boss;
    - anchors that each mean an existing query: near a building's south or side wall, inside a
      compound, along a path cell, open ground.

    Make it so the next prop is purely a data edit, and document the block in a docblock like
    `CONFIG`'s other sections.
- **Ground material:**
  1. Add it to `Material` and `MATERIAL_FIRSTGID`.
  2. Lay it down per the plan:
     - as a patch (`groundOverlay.patches`);
     - as a path material (`paths.material`);
     - as a structure floor (`structureGround.floorMaterials`);
     - or as a new region rule, as data.
  3. Respect the two-layer, grass-gap rule (`materialGap`): two different overlay materials never
     touch.
  4. Add it to `groundVariants.materials`.
  5. Teach `verify-maps.mjs` and `gen-minimap.mjs` about it, if recon said they need it.
- **Decal:** place it on the `ground-decor` layer (see `CONFIG.decor`), as data, sparse.
- **Interactable:**
  1. Add a member to the `InteractableType` enum and a def in `InteractableRegistry.ts`, reusing an
     existing behaviour. For example: a hatch or ladder is a door/transition, and a generator is a
     solid static def for now.
  2. Add a placement entry in `CONFIG.interactables` (or the props pass).
  3. **If the item needs a mechanic that doesn't exist** (repairing, for instance): ship the art
     and a non-functional def, and list the mechanic as follow-up. Don't build the mechanic.
- **Every kind:** make sure the sheet is in each chunk's `tilesets` list wherever it's placed. A
  chunk renders only the sheets it lists; see `tilesets:` in `generateRoom`.

**Verify.** All three commands must pass:

```bash
cd tools/seed-map-generator && node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs
cd ../.. && npm run build
```

The generator takes ~5 s. The build runs `tsc`, all vitest suites including `tileGids` and
`assetUsage`, and `vite build`.

**Placement evidence, in place of a play test.** With a one-off node snippet (don't commit it),
count the item's gids per map in `src/assets/maps/*.json` and print a per-map table. Also report:

- 2-3 sample tile coordinates;
- for each sample, the ground gid under it and its nearest neighbour object.

The result should match the plan's regions and rough frequency: zero where it shouldn't be, and
not hundreds where "rare" was asked for. Tune the numbers and regenerate until it does.

**Report:** `CONFIG` keys added or changed, new enum members, verify and build tails, the count
table, the sample coordinates.

### Your gate (you)

1. Re-run the generate + verify + minimap chain and `npm run build` yourself. Read only the tail of
   the output.
2. Check the count table against the plan.
3. Read `src/assets/maps/world-minimap.debug.png`. Biome objects and ground should show up where
   planned; man-made props in chunks may be too small to see, which is fine.

---

## Step 4: Close out (you)

1. In `.dev/TILE-IDEAS.md`, mark the item done in place. Prefix it with `[x] ` and add a short
   pointer, e.g.:
   `- [x] Orange cone (street-props: traffic-cone-1..3, downtown + industrial)`.
   Mark each sub-bullet that's actually done. **Leave anything not done unmarked**, with a short
   `(TODO: …)` note.
2. Update an `AGENTS.md`, tool `CLAUDE.md` or README line only if you changed a rule it states, e.g. a new props pass
   or a new gid block. Follow the "Maintaining this file" rules.

Then give the final report:

- **Done:** the item; its sheet, names and gids.
- **Placement:** regions, anchor, count per chunk.
- **Decisions you made** where this prompt left a choice.
- **Look at:** 2-3 PNG paths (sheet, preview, minimap).
- **Follow-ups:** a mechanic not built, a variant skipped, art that's weak.
