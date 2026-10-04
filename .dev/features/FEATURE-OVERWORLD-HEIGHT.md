# Feature: Overworld height illusion (one-level ledges + stairs)

## Goal

Make the flat overworld *read* as having raised ground. Add **ledges**: one-tile-tall cliff edges
that connect seamlessly with each other and with the ground on both sides. Add **stairs**: the only
way between the low ground and the raised ground. The world stays flat. The illusion comes
entirely from art plus colliders:

- **Ledge tiles are solid.** They have colliders, nothing can walk through them, and the player
  cannot jump or climb them.
- **Stair tiles have no collider.** Walking onto one looks like walking up onto the next level.
- **A raised area can be entered and left only by its stairs.** Every other cell of its edge
  blocks movement.

Scope for this task: **one level of height only** (ground → plateau). Later work may add 1-3 levels
and dynamic staircases. Keep the data model open to that, but don't build it now.

## Before you start: read these

1. `CLAUDE.md` (repo root): build gates, the rule that maps are never hand-edited, the
   `CollisionWorld` choke point, `MapSystem.getPlayableMask`, and the asset rules.
2. `tools/seed-map-generator/README.md` in full, especially "The layered ground system". The
   `ground-decor` layer's own row already says "stairs to come".
3. `tools/object-tile-generator/CLAUDE.md` + `README.md` ("How objects fit the map", "Sheets and gids").
4. `tools/ground-tile-generator/README.md`. It covers the 15-tile edge template, which is the
   current autotile approach for ground.
5. `tools/seed-map-generator/lib/tiles.mjs`: `WALL`. The outdoor wall is a 4x4 **autotile** with step
   pieces, so it is the closest existing example of "border pieces that connect seamlessly",
   including concave/convex turns. `lib/collision.mjs` shows how a gid gets real collider boxes.
6. Reference art (look at each image):
   - `.dev/stair-ui-ref.png`: the target look. Raised grass plateaus with a brown dirt/rock cliff
     face on the south side, a thin lip on the north and east/west sides, and stairs cut into the
     face.
   - `.dev/assets/sprites/sample-tilesets/7_grass_cliff.png`: the closest match. A grass top, a
     rock cliff face, and inner/outer corner pieces that blend back into grass.
   - `.dev/assets/sprites/sample-tilesets/8_cave.png`: a raised rock rim, and its corner pieces
     joining the next ground tile seamlessly.
   - Use these as style references only. Never copy them into `src/assets/`.

The working tree has large **uncommitted** map-generator and tile changes from earlier work.
Build on top of them. Don't revert or reformat files you aren't changing.

**Another agent is working at the same time.** It is adding scatter tiles (bushes, rocks) to the
map, so it may make small edits to `tools/seed-map-generator/` (`config.mjs`, the biome/object
modules), to `tools/object-tile-generator/` sheets, and to the regenerated `src/assets/maps/*.json`.
Both sides' edits should be small and shouldn't conflict, but expect files to change under you:
- Re-read a file right before you edit it. Make targeted `Edit`s, never whole-file rewrites of
  shared files, and never revert or "clean up" changes you didn't make.
- Keep your work in your own modules where you can (a new `lib/` phase, your own `CONFIG` block,
  your own sheet). Only append to an object-tile sheet yaml. Never reorder entries, because
  either agent's gids would shift.
- Map JSON and the minimap are generated output. If they changed since you last ran, just
  regenerate; don't merge them by hand. If `verify-maps.mjs` or the build fails on something
  outside your feature, check whether it's the other agent's in-progress work before "fixing" it.
  Report it to the user instead of changing their code.
- In your final report, list the files you touched so the two changes can be committed separately.

**Git: never commit.** No `git commit`, `git push`, `git stash`, `git reset`, `git checkout -- <file>`
or branch switching. All of these would take or destroy the other agent's uncommitted work. You
may `git add` **only files you created or changed** (never `git add -A` / `git add .`). Leave
everything else unstaged, and the user will commit.

## Design decisions (already made)

- **Perspective rule.** The camera looks from the south. So a plateau's **south** edge shows a full
  one-tile cliff face, while its **north, east and west** edges show only a thin lip/rim (see the
  reference image). Corners must join the face and lip pieces with no seams or gaps.
- **Stair facings: south, east, west only. There is no north-facing stair.** A stair on a plateau's
  north edge would go down away from the camera and break the illusion. The generator must
  therefore always give a plateau a stair on its S, E or W edge, and must never need a north one.
- **First pass materials: grass top over a dirt/rock face**, plus stairs in all three facings.
  The other edge materials wait until the user approves this pass (see "Later" below).
- **Ledge = solid, stair = walkable.** Collision goes through the existing per-gid collider path
  into `CollisionWorld`. Don't add a second collision system or any notion of "level" to the
  runtime. If the art and colliders are right, the game needs no code changes. If you think one is
  needed, explain why in your checkpoint.

## Decisions you must make (and justify in your checkpoint)

- **Which generator builds the art.** These tiles are a hybrid. They autotile like ground, but have
  low-poly depth like objects (rocky faces, stair treads). Options: extend
  `tools/ground-tile-generator/`, add a ledge/stair sheet to `tools/object-tile-generator/`, or
  add a small new generator under `tools/`. Pick the one that gives seamless autotiling with the
  least special-casing, and follow that tool's own CLAUDE.md/README rules.
- **Which map layer each piece goes on** (e.g. ledges in `objects`, stairs in `ground-decor`).
  Also decide whether any ledge piece needs `overhead` walk-behind so draw order looks right when
  the player stands just below a south face.
- **The tile set needed for a full autotile**: straight face/lip edges, outer and inner corners,
  and stair-to-ledge joins on each side of each stair facing. List the pieces before drawing them.

## Steps

1. **Design and build the tiles** (grass/dirt ledge + S/E/W stairs). Render them in the game's
   palette and 16px grid, with zero generator warnings.
2. **Look at the art and stop at checkpoint 1.** Compose a test patch outside `src/assets/` (e.g.
   in `.dev/assets/` or `/tmp`): a rectangular plateau, an L-shaped plateau (so it has an inner
   corner), and one stair of each facing. View it at 1x and 3x and fix any seams. Then **stop and
   show the user** the image path, the piece list, and your generator/layer decisions. Wait for
   approval before touching the map generator.
3. **Import the tiles** into `src/assets/sprites/tiles/` (sheet PNG + JSON, and a
   `tilesets.json` entry if ground). Sheets are append-only, and don't reorder existing gids.
   Every shipped file must be referenced, or `assetUsage.test.ts` fails.
4. **Generate plateaus in the map generator** (`tools/seed-map-generator/`). Add a new phase module
   in `lib/` with its knobs in `CONFIG` (`lib/config.mjs`). Place a few plateaus on suitable
   overworld chunks, each with at least one stair, and keep them clear of doors, buildings, rivers,
   trails, forest openings and transition triggers. Then:
   - Extend `verify-maps.mjs` to assert: every plateau has at least one S/E/W stair. The plateau
     interior can be reached from the low ground **only** through a stair (flood from the plateau
     with the stair cells blocked must not reach low ground). No north stair exists. Every
     existing reachability check still passes.
   - Adding rng calls changes every downstream map. That's expected, but say so in your summary.
   - Regenerate: `cd tools/seed-map-generator && node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs`.
5. **Verify in the real game.** Run `npm run build`; it must pass. Then take in-game screenshots
   with `tools/browser-play-tester/map-shots.mjs`. This host needs Xvfb + SwiftShader, and Vite can serve a
   regenerated map as HTML (check content types, and `mv` a bad file out and back in). Also use
   `node render-chunk.mjs <map>` for whole-chunk views. Check every corner type and every stair
   facing for seams. Walk into a ledge to confirm it blocks, and walk up a stair to confirm it
   passes.

## Done when

- [ ] Checkpoint 1 approved by the user.
- [ ] Ledge + S/E/W stair tiles are shipped and referenced, with zero generator warnings.
- [ ] Plateaus appear on at least two overworld chunks. `verify-maps.mjs` enforces the stair-only
      access rule and the no-north-stair rule.
- [ ] `npm run build` passes.
- [ ] Screenshots show seamless edges and corners, a blocking ledge, and walkable stairs.

## Final report

Give the user:

- the screenshot paths;
- the piece list and the generator and layer choices, with reasons;
- which maps changed and why (including rng-driven churn);
- any game-code change and why it was unavoidable;
- anything deferred;
- the files you staged, and any you changed but left unstaged (e.g. map JSON that also contains
  the other agent's output). Don't commit.

If a `CLAUDE.md` rule changes (e.g. a new generator location), update it in the same change,
following its "Maintaining this file" section.

## Later (not this task)

Once the grass/dirt pass is approved, the same piece set will be repeated for grass/rock, sand,
and sand/rock edges. Then multi-level (2-3) plateaus may follow. Build the art so a new material is
a palette/model swap, not a redraw of every piece.
