# Implement every open tile from the TODO list (master orchestrator)

You are working on **Z-Day**, a 2D top-down zombie survival RPG that runs in the browser (Vite +
PixiJS). It's set in the 1990s, post-apocalyptic, gothic and rainy. The route runs woods → road →
suburbs → downtown → industrial/junkyard → swamp → sewers → hospital → military base →
underground lab. Repo root: `/home/spenlep/workplace/z-day` (paths below are relative to it; the
`/home/ec2-user/...` paths inside `TILE-IDEAS.md` are stale, use the repo root).

This file is read by **two kinds of agent**:

- **You, the master** (whoever was handed this file): you work through **every** open item in
  **`.dev/TILE-IDEAS.md`** by delegating each item to its own sub-agent, **at most 4 in flight at
  once**, looping until nothing is left. You never do the art or code yourself. Read
  [Master: the loop](#master-the-loop).
- **Item agents** (the sub-agents you spawn): each takes **one** item from nothing to placed in the
  generated world. Read [Item agent: procedure](#item-agent-procedure).

Both obey [Hard rules](#hard-rules).

The pipeline for one item is:

**model → sprite sheet → `src/assets/sprites` → map generator config places it → checked off in
the list.**

It stops at the generator config. **The maps are not regenerated in this run**; someone else does
that later.

Be direct. This is a production line, not a research project. Read only what a step needs, make
the obvious call yourself, and keep moving.

---

## Hard rules

- **Never play test. Never wait for human approval.** This applies to the master and every
  sub-agent. Generate the art, put it in the map, move on.
  - Don't start the dev server or any browser (`npm run dev`, `vite`, `vite preview`, puppeteer,
    playwright, `tools/browser-play-tester/*`, the `run` skill). This overrides any README,
    `CLAUDE.md`, skill or docblock that suggests checking in the browser.
  - Don't pause for the user to review a mockup, preview or sheet, and don't ask "does this look
    right?". Judge the art yourself and proceed.
  - The only checks are `npx tsc --noEmit`, `npm test`, and **looking at PNGs directly** with the
    Read tool. Upscale tiny ones first, e.g.
    `python3 -c "from PIL import Image; i=Image.open('X.png'); i.resize((i.width*4,i.height*4),0).save('/tmp/x4.png')"`.
- **Don't ask the user anything.** The run is unattended start to finish. Ambiguity (e.g. the list
  says "Sedan Car" twice and the second block clearly means a pickup truck), placement, density,
  variant counts and naming are your call. Take the most likely reading and record it under
  "Decisions" in your report.
- **Never run map generation or `vite build`.** No `generate-maps.mjs`, `verify-maps.mjs`,
  `gen-minimap.mjs`, `render-chunk.mjs`, or `npm run build`. They are slow and conflict with other
  agents in the repo. This overrides `AGENTS.md`'s "edit and regenerate".
- `AGENTS.md` at the repo root is binding. These are the rules that bite here:
  - **Never hand-edit `src/assets/maps/*.json` or any sprite PNG.** Edit the generator or model
    (regeneration happens later, not in this run).
  - **Dead code fails the build** (`noUnusedLocals`). Use enums for fixed sets. New content is a
    data edit, not a new `switch`.
  - **`assetUsage.test.ts` fails on an unreferenced file under `src/assets/`.** Scratch work goes
    in `output/` or `/tmp`, never in `src/assets/`.
  - **Gid blocks must not overlap** (`tileGids.test.ts`).
  - **Object sheets are append-only.** Never reorder or remove entries, because maps store gids.
- Keep the generator deterministic from `CONFIG.seed`. Biome objects must stay a pure function of
  the world tile, so chunks and the world minimap agree.
- **Don't commit or stage.** The working tree holds the user's uncommitted work.
- **Up to 4 item agents edit the repo at the same time.** Shared files (`TILE-IDEAS.md`,
  `tools/seed-map-generator/lib/config.mjs`, sheet YAMLs, the README gid table, `tilesets.json`,
  `InteractableRegistry.ts`):
  - Re-read the exact region fresh right before every edit; never edit from a stale copy.
  - Make small, targeted `Edit`s. Never `Write` a whole shared file.
  - Don't revert, reformat or "fix" another agent's in-progress change. If it breaks your build,
    see "Foreign failures" in the item procedure.
- Art style for everything:
  - 3/4 top-down (35° camera), 16-bit pixel art, 16 px = 1 tile = 1 m.
  - Muted earth tones: rust, olive drab, faded fabric, worn blacks. No bright or saturated colours,
    no pure black or white.
  - Thick solid outline, flat cel shading, no gradients or dithering.
  - Colours come from the tool's palette file, never inline.
  - The game is dark and grey, so a prop should read against grass, dirt and gravel.
  - No graffiti or tagged layers.

---

## Status tags in `TILE-IDEAS.md`

| tag | meaning | master action |
|---|---|---|
| `[TODO]` | open | **pick up** |
| `[STATUS: SPRITE_CREATED, NEED TO IMPORT]` | art staged, not imported | **pick up** (item agent skips Art) |
| `[IN-PROGRESS]` | claimed by an in-flight item agent | skip |
| `[x]` / `[DONE]` | done | skip |
| `[BLOCKED]` | gave up this run; reason in a trailing `(BLOCKED: …)` note | skip |
| `[IGNORE_FUTURE_FEATURE]` | out of scope | skip, never touch |

**What counts as one item:**

- A top-level `- [TODO] …` line **together with its indented sub-bullets** is one item. The
  sub-bullets are its variants (e.g. "Small radio tower" + medium / full / snapped).
- A `[TODO]` **sub-bullet under a done (`[x]`/`[DONE]`) parent** is its own item (e.g. "Outdoor
  ground decals overlay", "Tall cabinets as lootable containers").
- Lines starting `->` and section headers are notes, not items.
- Many `[TODO]` lines carry a `(partial: …)` / `(… done: …)` note. That part exists; the item is
  only the remainder.

---

## Master: the loop

Your context holds **item names, claims, and one-line outcomes**, never file dumps or full
reports. Don't read the art tools, the generator or the sheets yourself.

### Start

1. Read `.dev/TILE-IDEAS.md` once in full.
2. Any `[IN-PROGRESS]` left over from a crashed earlier run: reset it to `[TODO]` (you are the only
   master). Note them for the final report.
3. Build the **queue**: every actionable item (see the status table), top to bottom in file order.
   For each, note one line: `section | kind guess | likely target sheet`. Kind guess is one of
   ground material / decal / static object / interactable (see the kind table in Step 0 below).
   Target-sheet guess comes from the section and its done neighbours (e.g. Town / Roads →
   `street-props`, Farm → a farm sheet, Cemetery → a cemetery sheet).

### Dispatch (keep 4 in flight)

While fewer than 4 item agents are running and the queue has a dispatchable item:

1. Take the **first** queue item that doesn't conflict with anything in flight:
   - not the same likely target sheet as an in-flight item (sheet YAML order is the gid);
   - at most **one ground material** in flight (they all touch `tilesets.json` and `Material`);
   - at most **one interactable** in flight (they all touch `InteractableRegistry.ts`).
   If every remaining item conflicts, wait for a completion.
2. **Claim it:** re-read that line of `TILE-IDEAS.md` and change its tag to `[IN-PROGRESS]`
   (only the top-level line; for a `NEED TO IMPORT` item, replace that tag with
   `[IN-PROGRESS]` and keep the note text so the item agent sees the staging path).
3. Spawn a background `general-purpose` agent with this brief, filled in:

   ```
   You are an item agent for Z-Day. Repo root: /home/spenlep/workplace/z-day.
   Read .dev/TILE-IMPLEMENT-FROM-TODO-LIST.md and follow the sections "Hard rules",
   "Status tags in TILE-IDEAS.md" and "Item agent: procedure" exactly. Ignore "Master: the loop".
   Up to 3 other item agents are editing the repo right now.

   Your item (verbatim from .dev/TILE-IDEAS.md, section "<section header>"; the master has
   already tagged it [IN-PROGRESS]):
   <the item line and its sub-bullets, verbatim, with the ORIGINAL tag>

   Master's guess (override if wrong): kind <kind>, target sheet <sheet>.
   Other items in flight (don't touch their sheets): <item -> sheet, ...>

   End with the report format in "Item agent: procedure > Report". Nothing else.
   ```

### On each completion

1. Read the report's **Status** line. Don't re-verify the item's work yourself.
2. **DONE / PARTIAL:** confirm (one `grep`) that the item's line in `TILE-IDEAS.md` is no longer
   `[IN-PROGRESS]`. If it still is, `SendMessage` the same agent to finish close-out.
3. **FAILED** with a fixable cause it names (e.g. "tsc error in my config edit"):
   `SendMessage` the **same** agent with the specific fix to make. At most **2 fix rounds** per
   item. After that, or if the cause isn't fixable in this run: make sure the line is tagged
   `[BLOCKED]` with a short `(BLOCKED: …)` note, and make sure the agent left the repo building
   (its report says so, or ask it to revert only its own changes).
4. Record one line: `item | status | sheet + gids | one-line note`.
5. **Loop:** re-read `TILE-IDEAS.md` (other agents edited it) and rebuild the queue from what is
   still `[TODO]` / `NEED TO IMPORT`, then go back to Dispatch.

### Stop

When the queue is empty and nothing is in flight:

1. Run `npx tsc --noEmit && npm test` once; read only the tail. If it fails, spawn **one**
   `general-purpose` fixer with the failing output, the Hard rules section, and the list of items
   done this run. At most 2 fix rounds. Don't hand-fix it yourself.
2. Give the final report:
   - **Done:** one line per item: item → sheet, object names, gids.
   - **Partial / Blocked:** one line per item, with the reason.
   - **Decisions:** the notable calls the item agents made (merge their Decisions lines; drop the
     trivial ones).
   - **Look at:** up to one sheet PNG per new or extended sheet. Information only; don't wait.
   - **Follow-ups:** maps need regenerating (always); mechanics not built, variants skipped, weak
     art, stale `[IN-PROGRESS]` resets from the start.
   - **Final check:** tsc / test tail.

---

## Item agent: procedure

You own **one** item, end to end: plan, recon, art, integration, close-out. Do the work yourself;
you may use one read-only `Explore` sub-agent for Recon to save context. Gate your own work at
each step (below) and don't move on past a failing gate.

**Foreign failures.** `npx tsc --noEmit` or `npm test` may fail because of another in-flight
agent's half-finished edit. If every failure is in code you didn't touch, wait about a minute and
re-run once. If it still fails outside your changes, don't fix it: note it in your report and
treat your own gate as passed.

### Step 0: Classify and plan

1. Read the item's line. The section header says which tool it belongs to. If it's tagged
   `NEED TO IMPORT`, the art exists at the staging path in its note: skip Step 2's rendering, check
   the staged PNGs and model files, and go straight to appending them to the sheet.
2. Pick its **kind**:

| kind | examples | art tool | lands in |
|---|---|---|---|
| **Ground material** | asphalt, sidewalk, mud, bog, concrete, grate, sludge, lab floor, biomass creep | `tools/ground-tile-generator/` | `src/assets/sprites/tiles/ground/16x16-<name>.png` + `tilesets.json` |
| **Ground decal** | blood, oil, scorch, litter | `tools/object-tile-generator/` (flat 1×1 objects) | object sheet, placed on the `ground-decor` layer (no collision) |
| **Static object** | nature, cars, tires, cones, barriers, furniture, tentacles | `tools/object-tile-generator/` | `src/assets/sprites/tiles/objects/static/16x16-<sheet>.png` + `<sheet>.json` |
| **Interactable** | hatch, generator, ladder, sewer hole | `tools/object-tile-generator/` for the art | `src/assets/sprites/tiles/objects/interactable/` + `InteractableRegistry.ts` |

3. Write a **plan of 10 lines or fewer** (keep it in your own context):
   - **Object names.** Lowercase-kebab, matching the existing pattern. Examples:
     `sedan-red-horizontal`, `sedan-red-burnt-vertical`, `tire-pile-2-variation-1`.
   - **Variants and facings.** A sheet takes only a model's first `views` angle, so **each facing
     is its own model file**. Derive variants (colours, burnt, damaged) from one base model with
     `include:` and material overrides; never model each one from scratch.
   - **Cells per object.** Use the README's standard size classes where they fit. A car is roughly
     2×1 horizontal or 1×2 vertical; a shipping container 3×2 or 2×3.
   - **Target sheet.** Append to an existing sheet if the family fits, or name a new one. Group by
     theme: `vehicles`, `street-props`, `junk`, `military`, `lab`, `furniture`, `decals`. Don't make
     a sheet per item. Don't append to a sheet the master listed as in flight for another item.
   - **Placement** (fill in the table below).

**Placement table:**

| question | answer |
|---|---|
| Regions / rooms | `Region.FOREST`, `Region.DOWNTOWN` or `Region.SWAMP`, or named rooms from `CONFIG.rooms` (Industrial Zone, Town Center, Factory Grounds, Warehouse District, Residential South, Suburban West, Southern Fields, Outskirts, The Dead Zone), or interiors |
| Anchor | Pick one or more: open ground · forest edge · water edge · along a path/road · beside a building's south or side wall (never north) · inside a walled compound · inside a fence pen · against an interior wall · scattered in a cluster with its kin |
| Frequency | Per-block chance (biome roles) or per-chunk count range (structure-anchored). Say roughly how many land per chunk |
| Footing | Which ground it may stand on (`Footing` enum; man-made props usually want gravel/dirt/asphalt, which may need a new `Footing`) |
| Grouping | Alone, in pairs, or in clusters (tire piles near tires, cones in a row, cars in a lot). Which existing objects it pairs with (the item's "pairs w/" note) |
| Never | Doors and their approach, a building's door apron, spawn, boss arena, the walkable route, water |

Rules of thumb:
- **Nature** goes through the biome catalogue.
- **Man-made outdoor props** go near structures and paths. Downtown and industrial get the most;
  forest gets a rare wreck by a road; swamp gets junk and decay.
- **Furniture** goes in interiors.
- **Infection art** (tentacles, ooze, biomass) gathers toward the lab and The Dead Zone.
- **"Pairs w/ <building>"** that doesn't exist in the generator yet: place it where the closest
  existing structure is (e.g. a gas pump with Town Center buildings) and note it as a follow-up.
- **Frequency starts sparse.** A prop reads as placed when it's rare, and as noise when it's
  everywhere.

### Step 1: Recon (read-only, brief of 25 lines or fewer)

Answer only what your kind needs:

1. **Closest existing model to copy**, and the palette ramps that fit. Look in
   `tools/object-tile-generator/models/` and `palettes/objects.yaml`.
   For ground: the `REPLACEMENTS` / `VARIANTS` entries in
   `tools/ground-tile-generator/generate-ground-tiles.py` closest in feel.
2. **Next free gid block** (new sheet or new ground material only). Read every `firstgid` and
   `max_tiles` / `size` in `src/assets/sprites/tiles/objects/*/*.json` and
   `src/assets/sprites/tiles/ground/tilesets.json`, **and** the README table in
   `tools/object-tile-generator/README.md` "Sheets and gids" (other agents reserve there first).
   - Ground sheets take 20 gids each inside the reserved ground block 1001-3000.
   - Object sheets are spaced in 100/300 blocks.
   - **Reserve it now:** for a new object sheet, add its row to the README gid table immediately
     (re-read fresh first). Another agent may be picking a block at the same moment; the table is
     the claim. For ground, register it in `tilesets.json` as soon as you've picked it.
3. **Where in the generator the item hooks in.** `CONFIG` is in
   `tools/seed-map-generator/lib/config.mjs`; the phases are the other `lib/*.mjs` modules
   (`generate-maps.mjs` is only the entry point). Give file + line numbers and say whether the
   existing hooks are enough or a new one is needed:
   - for biome objects: `Flora`, `Footing`, `ObjectRole`, and `CONFIG.biome.objects` (`sheets`,
     `kinds`, `grids`, `flora`);
   - for ground: `Material`, `MATERIAL_FIRSTGID`, and `CONFIG.groundOverlay` / `groundVariants` /
     `structureGround` / `paths`;
   - for structures: `CONFIG.buildings` / `wallCompounds` / `interactables` / `decor` / `interiors`;
   - for man-made props: the `CONFIG.props` block and its pass `placeChunkProps`
     (`lib/props.mjs`). Which existing family or anchor is closest?
4. **What `tools/seed-map-generator/verify-maps.mjs` and `gen-minimap.mjs` need for this kind.** For
   example, the minimap colour of a new material, or footing checks.
5. **For an interactable only:** how an existing comparable def is wired. Cover
   `src/entities/world/InteractableRegistry.ts` (`InteractableType`, `sprites`), its sheet JSON in
   `objects/interactable/`, and how the generator places it. Does the item's behaviour already
   exist, or is it a new mechanic?

### Step 2: Art

#### Static object, decal or interactable art: `tools/object-tile-generator/`

**Read `tools/object-tile-generator/README.md` and its `CLAUDE.md` first**, and follow them. They're
short and binding: cells, foot, collider and the art rules. Then:

1. Write `models/<kind>/<name>.object.yaml`, one per object. Copy the closest model from recon and
   keep `px_per_m: 16` and the shared camera.
   - **Collider:** only where it should block, at the foot. A cone or tire is a small foot box; a
     car is the body's ground footprint. Decals get `box: null`.
2. Run `python3 -m objgen render models/<kind>/<name>.object.yaml` and **look at**
   `output/<name>/preview.png` at 1× and 3×.
   - It must read as the thing at 1× (game scale).
   - Zero `WARNING`s.
   - **No more than 4 render rounds per model.** After that, take the best version and flag it.
3. Append to `sheets/<sheet>.sheet.yaml` (re-read it fresh first; append at the end only). For a
   new sheet, copy an existing one and give it:
   - the `firstgid` you reserved in Recon;
   - `max_tiles` with headroom for future variants;
   - a fitting `minimap_color`.
4. Run `python3 -m objgen sheet sheets/<sheet>.sheet.yaml` and look at `output/sheets/<sheet>.png`.

Interactables live in `objects/interactable/`, which uses a different JSON format. If objgen can't
write that format directly, render with objgen and adapt the output to the format of an existing
interactable sheet. Don't hand-paint.

#### Ground material: `tools/ground-tile-generator/`

1. Add the terrain to `REPLACEMENTS`, with a muted colour that sits beside the existing ones.
2. Add four centre-tile texture variants to `VARIANTS`, using the existing ops. An animated one
   (sludge, bog water) uses `{"frames": n, "ops": [...]}` like water, and must loop seamlessly.
3. Register its sheet in `src/assets/sprites/tiles/ground/tilesets.json` at the 20-gid
   `firstgid` from Recon, in the same shape as its neighbours. If it blocks like water, add the
   matching `colliders`.
4. Run `cd tools/ground-tile-generator && python3 generate-ground-tiles.py`. Look at the 4×
   upscaled `16x16-<name>.png` and its variant strip.
5. **Decals are not ground materials.** They're 1×1 objects; see the kind table in Step 0.

#### Art gate

Look at the sheet PNG (upscaled) and one or two previews. Ask:

- Does it read as the item?
- Does it fit the palette and outline style of the neighbouring sheets?
- Is anything clipped?

Fix and re-render (within the 4-round cap), then move on.

### Step 3: Integration

Hook the item into the map generator per the placement table. Read **only the sections recon
pointed to**: `lib/config.mjs` is about 9000 lines with thorough docblocks. Re-read each region
fresh right before editing it; other agents are editing the same file.

Pick the path by kind:

- **Biome object (nature, or anything that should also show up in the world-map gaps):**
  1. Add the sheet to `CONFIG.biome.objects.sheets`.
  2. Add a `kinds` rule. **An object name no rule matches throws**, so the rule must cover every
     name in the sheet.
  3. Add a `Flora` member if it's a new family.
  4. Add its weights in `flora` for each region.
  5. Add a new `Footing` only if the existing ones can't express where it stands.
- **Man-made prop:**
  - Add a family to `CONFIG.props` (placed by `placeChunkProps` in `lib/props.mjs`), as data.
  - Only if no existing anchor fits, add one generically in `lib/props.mjs`. Keep the walkability
    guarantee: never strand a door, crate, spawn or boss.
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
- **Indoor-only item** (furniture, indoor props): add it to the matching `CONFIG.furnitureSets`
  entry, as data. See `.dev/features/INDOOR-ROOM-CHECKLIST.md` for which room uses which set.
- **Every kind:** make sure the sheet is in each chunk's `tilesets` list wherever it's placed. A
  chunk renders only the sheets it lists; see `tilesets:` in `generateRoom` (`lib/room.mjs`).

#### Integration gate

1. `npx tsc --noEmit && npm test`; read only the tail. Fix your own failures (see "Foreign
   failures" above for anyone else's).
2. Re-read your own `CONFIG` diff against the placement table: right regions, anchor, footing,
   sparse frequency, the sheet in `tilesets`, and every sheet object matched by a rule.
3. That's the whole gate. The maps aren't regenerated, so there's no count table or minimap to check.

### Step 4: Close out

1. Re-read `.dev/TILE-IDEAS.md` fresh and edit **only your item's lines**:
   - **Done:** replace `[IN-PROGRESS]` with `[x]` and add a short pointer in the existing style,
     e.g. `- [x] Orange cone (street-props 7410-7412: traffic-cone-standing, …; CONFIG.props family
     traffic-cone, rows of 2-4 beside paths in Region.DOWNTOWN chunks)`.
   - Mark each sub-bullet that's actually done `[x]`. **Leave anything not done** as `[TODO]` with
     a short `(TODO: …)` note. If the main object shipped but a variant didn't, the parent is
     still `[x]` and the leftover sub-bullet stays `[TODO]` (the master will pick it up as its own
     item next loop, so only leave it if it's genuinely doable later).
   - **Gave up:** replace `[IN-PROGRESS]` with `[BLOCKED]` and add `(BLOCKED: <reason>)`. Revert
     only your own half-done edits so the repo still builds.
2. Update an `AGENTS.md`, tool `CLAUDE.md` or README line only if you changed a rule it states, e.g.
   a new props anchor or a new gid block. Follow `AGENTS.md`'s "Maintaining this file" rules.

### Report

End with this and nothing else (15 lines or fewer):

```
Status: DONE | PARTIAL | FAILED
Item: <item name>
Sheet + gids: <sheet> <first-last>, objects: <name (cells)>, …
Placement: <regions, anchor, intended count per chunk>
Files changed: <paths>
Decisions: <calls you made where this prompt left a choice>
Look at: <1-2 PNG paths>
Checks: <tsc + test tail, one line each; note foreign failures>
Follow-ups: <mechanic not built, variant skipped, weak art, missing parent building>
TILE-IDEAS.md: <new tag on your line>
```
