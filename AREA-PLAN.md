# Task: Migrate V1 area content (buildings, props, decor, walls, paths) into the V2 YAML content

## Goal

Fill in the YAML content for every overworld **area** in `content/data/world/areas/*.yaml`. Each area should list everything that belongs in it: buildings, props, decor, decals, walls/fences, and the kinds of paths/roads it has. Back each area with prop definitions in `content/data/world/props/`.

The V1 map generator hard-coded all of this in its source. V1 was detailed and fully playable. Its areas had garbage cans, tires, roads, many building shapes, etc. We are moving that knowledge out of generator code and into YAML. The YAML becomes the single source of the world's lore and contents.

This is **content only**. Placement algorithms come later (see Out of scope).

## Background

- **V1** = old seed map generator. All its per-area content is hard-coded in `.mjs` config.
- **V2** = new chunk-based free-roam map generator. It already reads part of the area YAML. Its placement algorithms are still being built.
- In v0.6.8 (commit `2e5f76fd`), the art was reorganized into `content/art/` with new folder and file names. The asset set is the same as V1; only names and paths changed. Use the mapping file below to translate V1 art names to V2 paths.

## Sources

| What | Path | Use |
|---|---|---|
| V1 generator (read-only reference) | `.dev/seed-map-generator/` (was `tools/seed-map-generator/` before commit `d860a0b6`) | Source of truth for what each area contained. Key files: `lib/config/rooms.mjs` (the 17 V1 areas, called "rooms", e.g. `Town Center`, `Southern Fields`, `Vesper Mine`, each with an `AreaType`), `lib/config/area-types.mjs`, `lib/config/districts.mjs`, `lib/config/buildings.mjs`, `lib/config/props/*.mjs` (prop families keyed by `where.rooms` / area type), `lib/config/world.mjs` (`sheets` list), `lib/config/{mines,haunted,bunkers,containers,doors}.mjs`. Read `README.md` first. |
| V1 tilesheets (optional, visual reference only) | `/Users/notspencer/workplace/old-z-day-art/z-day/src/assets/sprites/tiles` at commit `fcb7cb9e7af8971e01692da6fd11fc29a86bfb41` | Look at V1 art only if a name is unclear. Before checkout, note the current branch and confirm the tree is clean. Restore that branch afterwards. Never commit in that repo. |
| V1 to V2 art mapping | `.dev/tmp/art-v1-to-v2-mapping.json` | `moves`: V1 file to V2 path (string), or `{split}`, `{merge}`, `{retire}`. Read `_readme` first. |
| V2 generator (read-only, do not modify) | `.claude/tools/data/maps/` | `lib/config/area-content.ts` reads `fits`, `nearWater`, `zones`, `paths` and `buildings` from the area YAML. `lib/config/buildings.ts` resolves building slots. |
| Area YAML (main output) | `content/data/world/areas/*.yaml`, schema in `_common.yaml` | 45 areas in 8 group files. |
| Building YAML | `content/data/world/buildings/*.yaml`, schema in `_common.yaml` | Building ids that areas reference. |
| Prop YAML (to create) | `content/data/world/props/` | Only a `TODO.txt` exists. It lists the intended fields. |
| Biome YAML (pattern to copy) | `content/data/biomes/*.yaml` | Already uses `sheets` + `props` rules (`block`, `chance`, `objects`). Area `props`/`decals` use the same shape. |
| Other YAML | `content/data/maps/overworld.yaml` (map id to area id; the 17 V1 map ids `001`–`017` keep their numbers), `content/data/weather`, `content/data/world/rooms` | Context only. |
| Area checklist | `.dev/TODO-AREAS.md` | Per area: the expected buildings, objects, walls and rooms, plus art status (`[x]` exists, `[TODO]` missing). Use it to decide what each area should contain and what art is missing. |
| V2 art | `content/art/world/outdoor/biome/{props,decor,path-roads,terrain}`, `content/art/world/outdoor/structures/{buildings,building-doors,props,walls-fence,bridge,connectors,...}`, `content/art/world/shared/*`, ground registry `content/art/world/tilesets.json` | Object sheet JSON (`objects.<name>` with `description`, `size`, `footprint`, `tiles[].solid`) tells you what an object is and whether it has a hitbox. |
| Schema enforcement | `content/content.test.ts` | Checks ids, cross-references, `_common.yaml` schemas, served asset paths, and that every placed object name is in exactly one of the entry's listed `sheets`. Also prints an informational placeholder report. |

## Current state (verified 2026-10-15)

- All 45 areas exist with `id`, `nameKey`, `fits`, `nearWater`, `zones` and `paths`.
- `buildings` is filled for most areas. It is empty for 6: 2 in `dry`, 1 in `town`, 2 in `water`, 1 in `wilderness`.
- **`sheets`, `props` and `decals` are empty (`[]`) in every area.** That is the main gap.
- `content/data/world/props/` has no entries yet.
- No area field exists yet for walls/fences or for a list of possible path/road types.
- Baseline: `npx vitest run content/content.test.ts` shows **13 failures that existed before this task**. All are in `data/biomes/*` and `data/maps/overworld.yaml`. **None are in areas.** Do not add new failures. You do not need to fix those 13.

## Types of outdoor art

Every area should cover each type below that applies to it:

- **Puddles / oil spills**: flat ground decor.
- **Objects (hitbox)**: garbage can, tire stack, shipping container, lamp post, ...
- **Decor (no hitbox)**: bushes, small rocks, other small walk-through things.
- **Buildings**: large combined tilesets that render a whole building, from hospital to shed. Usually easy: one building sheet per family, referenced by building id.
- **Walls**: waist-high (stone wall), 1-tile tall (alley wall), or half-height hedge. These autotile with corner pieces and seamless joins. List which wall materials an area uses. Do not try to describe tile layouts.
- **Fences**: chain-link, picket, wrought iron, etc. They use the same autotile/corner logic as walls.
- **Building doors**: drawn on building fronts. They carry room-transition logic. **Leave that logic alone.** Keep any existing `enters` / door wiring as-is. Door work is a separate follow-up task.
- **Roads / paths**: rail, dirt, paved, gravel, sidewalk. These are ground tiles drawn over terrain, with no hitbox. Only **list which path/road types an area may have, with a likelihood** (e.g. a weighted list). Where roads go and how they connect is out of scope.

## Scope

**In scope**

1. Design the prop schema (`content/data/world/props/_common.yaml`) and any new area fields (walls/fences, possible paths with weights). Document them the same way the existing `_common.yaml` files do: a commented field list plus a type template.
2. Populate `world/props/*.yaml` with the outdoor props and decor the areas use. Group them in files by family, the way buildings are grouped. Start from the fields in `world/props/TODO.txt`. Take hitbox/size from the sheet JSON instead of copying it.
3. For every area, fill in `sheets`, `props`, `decals`, the new wall/fence and path fields, and any missing `buildings`.

**Out of scope (do not do)**

- Do not change the V2 generator (`.claude/tools/data/maps`) or regenerate maps.
- Do not place anything on a map, and do not write placement or clustering logic.
- Do not route roads or connect paths.
- Do not change door / room-transition logic, and do not change indoor rooms or furniture.
- Do not draw real art. Use placeholders (below).
- Do not change the shape of the fields the V2 generator reads: `fits`, `nearWater`, `zones`, `paths` and `buildings`. Changing them breaks `area-content.ts`. If you need more information (e.g. several path types with weights), add a **new** field instead of changing `paths`.

## Placeholder art (missing art must not block the YAML)

Write the YAML for everything an area should have, even when the art is not drawn yet. This lets us wire up everything now and find/replace later. The test's placeholder report then becomes the art checklist.

- Every art folder has a `sprite-placeholder.png` + `sprite-placeholder.json` (frame `PLACEHOLDER-SLUG`) + `TODO.txt`. Example: `content/art/world/outdoor/structures/bridge/`.
- For missing art, reference the placeholder sheet of the art folder where the real art will live by its served path. Example: `/art/world/outdoor/structures/bridge/sprite-placeholder.json`.
- If no folder fits a new art category, create one. Copy the three bridge files into it and rewrite its `TODO.txt` to describe the needed art.
- Give each placeholder object the descriptive name the real object will have (e.g. `pumpjack-*`, `car-wreck-sedan-*`). Add a `# TODO(art): <what is needed>` comment on that line. The test picks up `TODO(art)` lines.
- Known test gap: `sprite-placeholder.json` is not a loadable object sheet. When an entry lists one, the "every object it places is in exactly one of its listed sheets" check **skips all of that entry's object names**, including real ones. Do not let placeholders silently disable validation of real objects. If needed, make a minimal change to `content.test.ts` so real-sheet objects are still checked when an entry also lists a placeholder sheet.

## Steps

1. **Map V1 to V2.** Build a table of each V1 room (name + `AreaType` in `rooms.mjs`) and its V2 area id. Use `overworld.yaml` map ids and `.dev/TODO-AREAS.md` (it gives each area's map id, e.g. `Junkyard — 009`). For each V1 room, collect its buildings, prop families, decor, decals, walls, fences and path materials from the V1 config. Translate every art name to V2 with the mapping JSON. Save the table as `.dev/tmp/area-migration-map.md`; it is a working file, not shipped.
2. **Schema + one worked example. Then stop for review.** Write `world/props/_common.yaml`, add the new area fields to `world/areas/_common.yaml`, and fully populate **one** V1 area end to end. Use a rich one: `junkyard` or `suburbs`. Run the test. Report the schema and the example to the user. **Wait for approval** before step 3.
3. **Migrate the V1 areas.** Fill in every area that had V1 content. Match V1 contents as closely as the V2 art allows.
4. **Brainstorm the remaining areas.** For areas that never existed in V1, fill them in from `.dev/TODO-AREAS.md` and the theme. Use existing V2 art where it fits and placeholders where it is missing.
5. **Verify** (below) and report.

## Rules

- Every id you reference must exist (`buildings`, prop ids, biome ids in `fits`, `effects`). Every served path must exist. The tests enforce this.
- Every area entry must list every field in `_common.yaml`. Use the empty value (`[]`, `null`) where a field does not apply.
- Use the same id style, comment density and YAML formatting as the existing files: one-line flow maps for short items, a top-of-file comment for each group file.
- Area `sheets` list every object sheet that the area's `props`/`decals` draw from, so the test can resolve each object name.
- Prefer existing V2 art over a placeholder. Use a placeholder only when no shipped object fits.
- If V1 had something that has no clear V2 equivalent or no area to belong to, write it down in the report. Do not invent a mapping silently.

## Verification

```bash
npx vitest run content/content.test.ts   # `npm test` is a no-op stub; run vitest directly
npx eslint content --ext .ts             # only if you touched content.test.ts
```

Done when:
- no test fails that was not among the 13 baseline failures, and every `data/world/areas/*` and `data/world/props/*` test passes;
- every one of the 45 areas has non-empty `sheets` and `props` (or a comment saying why not, e.g. a water-only area);
- `git diff --stat` shows no changes under `.claude/tools/data/maps/` or `src/`.

## Deliverables / final report

1. The changed files: `content/data/world/areas/*.yaml`, `content/data/world/props/*.yaml` (+ `_common.yaml`), any new placeholder art folders, and `content.test.ts` if you changed it.
2. A short report containing:
   - the schema you chose for props and the new area fields, and why;
   - a per-area table: buildings / props / decals / walls / paths counts, and how many objects are placeholders;
   - the placeholder list (copy it from the test's `PLACEHOLDERS` annotation). This is the art to-do list;
   - V1 content that you dropped or could not map, with the reason;
   - the test result compared with the 13-failure baseline.
3. Do not commit unless asked.
