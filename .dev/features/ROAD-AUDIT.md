# Road Audit — fix `dirt-road`, fork a dedicated `path-tile-generator`

## Goal

The game has one road type, `dirt-road`. It works, but the art needs fixing. Do two things:

1. Fix the `dirt-road` art and re-import it into the game.
2. Fork `tools/ground-tile-generator/` into a new standalone tool, `tools/path-tile-generator/`,
   that generates road and path tilesets. It builds `dirt-road` plus several new path styles.
   **Only the fixed `dirt-road` gets imported.** The new styles stay in the tool's `output/` for a
   later import.

Don't create any new road *types in the game* in this task. You edit the one that exists and
stage art for the rest.

---

## Background (read before starting)

| What | Where |
|---|---|
| Project rules (build failures, asset rules, map rules) | `AGENTS.md`, especially "What fails the build" and "Maps & generated content" |
| Current road sheet (shipped) | `src/assets/sprites/tiles/ground/16x16-dirt-road.png` |
| Sheet registration | `src/assets/sprites/tiles/ground/tilesets.json`, entry `dirt-road`, `firstgid: 1141`, 5×4 grid |
| Tool that builds it today | `tools/ground-tile-generator/generate-ground-tiles.py` (`REPLACEMENTS["dirt-road"]`, `VARIANTS["dirt-road"]` ~line 283) + `README.md` |
| Current dirt-road overlay strip | `tools/ground-tile-generator/variants/dirt-road-variants.png` |
| Shared edge shape | `tools/ground-tile-generator/template-grayscale-16x16.png` |
| Map generator | `tools/seed-map-generator/` (`README.md`, `lib/tiles.mjs` sheet layout + `Material.DIRT_ROAD`, `lib/room.mjs` `applyCenterVariants`, `lib/config.mjs` `groundVariants` + where `DIRT_ROAD` is used, `lib/ground-overlay.mjs` tile resolve) |
| The bug, in game | `.dev/tmp/2-dirt-roads-look-odd.png` |
| Tile tracking list | `.dev/TILE-IDEAS.md` (the "Ground tiles" section, `Dirt road w/ tire ruts` line) |

### How a ground sheet works today

- 5 columns × 4 rows of 16×16 tiles, 20 gids per sheet (firstgids are 20 apart).
- Rows 0–2 hold the 15-tile edge set: a 3×3 edge/corner block plus inner (concave) corners. It is
  recolored from the shared grayscale template, so every terrain has the **same ragged/wavy edge**.
- Row 3, cols 0–3, holds 4 centre variants: the plain centre with an overlay strip composited on top.
  The map generator swaps plain centres for variants at random (`CONFIG.groundVariants`).
- Maps store raw gids. **Every generated map depends on the existing 1141–1160 gid layout.**

### What's wrong with `dirt-road`

1. **Bad overlay variants.** The four row-3 "tire rut" overlays show up as thin, ruler-straight
   1px lines (see screenshot). They clash with the chunky pixel-art style of the trees and ground.
   They also pick N/S or E/W at random instead of following the road's heading, so you get the
   horizontal-line tile in the middle of a vertical road. This is the existing TODO in `TILE-IDEAS.md`.
2. **Generic edges.** The road's edges reuse the wavy ground-biome template. That's tolerable for
   dirt, but a paved road, rail line or curb needs straight or style-specific edges. Road styles need
   their own edge art, which is the reason for the new tool.

---

## Constraints

- **Gid stability.** The new `dirt-road` sheet must keep the same filename, the same 5×4 layout, the
  same tile meaning per slot, and `firstgid: 1141`. Anything else breaks every map. If a style needs
  more pieces than 20 slots allow (e.g. diagonals), that applies only to the **new, unimported**
  styles. Note it in the README and don't change the `dirt-road` sheet's shape.
- **One owner per sheet.** Once `path-tile-generator` writes `16x16-dirt-road.png`, take `dirt-road`
  out of `ground-tile-generator` (its `REPLACEMENTS`/`VARIANTS` entries and
  `variants/dirt-road-variants.png`). Rerunning that tool must not overwrite or delete the sheet.
  Run it afterwards to confirm the other ground sheets come out byte-identical.
- **Unimported art never goes in `src/assets/`.** `assetUsage.test.ts` fails on unreferenced files.
  New styles live only in `tools/path-tile-generator/output/`. Follow the `--out` staging pattern
  `ground-tile-generator` already uses.
- **Tileable.** Every centre and centre variant must tile seamlessly with itself and its neighbours.
  Edge and corner pieces must meet the centre and each other with no seam or 1px misalignment.
  Overlays keep the 1px transparent margin the ground README describes, unless the feature has to
  continue across tiles (e.g. a rut). Then it must line up exactly at the tile border.
- **Art style.** Match the existing tiles: a limited palette, no thin 1px ruler lines, no
  anti-aliasing, and a muted, desaturated post-apocalyptic look. Only add detail if it looks right
  at game scale. "Plain" is better than "noisy".
- **Maps are generated.** Never hand-edit `src/assets/maps/*.json`. Change `tools/seed-map-generator`
  and regenerate.
- Match the existing tool's conventions: Python + PIL, a module docblock, a `README.md`, and
  hand-editable strip PNGs that are only redrawn on request.

---

## Phase 1 — Build the tool and the styles, then STOP for review

1. Create `tools/path-tile-generator/` by forking `ground-tile-generator`. Drop everything that isn't
   about paths. Give each path style its own **edge definition**, either a per-style grayscale
   template or procedural edge drawing, so it doesn't inherit the ground's wavy edge. Add a way to
   vary edge pixels along a run so long straight edges don't read as one repeated stamp.
2. Define these styles:
   - `dirt-road`: the fix. Remove the straight-line ruts, or redraw them so they look good in the
     game. Use soft, broken, 2px+ wheel ruts, packed-earth patches and pebbles. Keep a slightly
     irregular earthy edge, softer than the grass template. If ruts stay, make them heading-aware (see
     Phase 2) or drop them in favour of heading-neutral detail.
   - `gravel-path`: loose, irregular edge, scattered stones.
   - `dirt-path`: narrow footpath, softer and lighter than `dirt-road`.
   - `paved-road`: asphalt, straight hard edge or curb lip, plus cracked/potholed variants. Also lane
     markings (faded yellow centre dash, white edge line, N/S and E/W) as their own pieces or
     variants. See the `Pavement roads` TODO in `TILE-IDEAS.md`.
   - `rail-road`: ballast bed with ties and rails, N/S and E/W.
3. Each style must support straight runs (N/S, E/W), 90° turns, and the inner/outer corners of the
   existing 15-tile set. **Diagonal turns:** the current 15-tile set has no diagonal pieces. Propose
   which extra pieces a diagonal needs and draw them for the new styles in any extra rows you need.
   Don't add them to `dirt-road`.
4. Generate **one preview PNG**, `tools/path-tile-generator/output/preview.png`, at 4× nearest-neighbour
   scale. For each style, label it and show:
   - the raw sheet;
   - a sample layout composited over a real ground tile (grass or dirt from
     `src/assets/sprites/tiles/ground/`) with a straight N/S run, a straight E/W run, a 90° turn, a
     T/cross junction where applicable, and a diagonal (new styles);
   - for `dirt-road`, a before/after of the old and new art side by side.
5. **Stop.** Report the preview path, list the styles and any open design questions (diagonal piece
   set, rail/paved junctions), and wait for the human's feedback. Iterate on feedback with quick
   regenerate-and-preview loops. Don't start Phase 2 until the human explicitly approves.

## Phase 2 — Finalize and import `dirt-road` (after approval only)

1. Write the approved `16x16-dirt-road.png` to `src/assets/sprites/tiles/ground/`. Keep the
   `tilesets.json` entry unchanged unless the human approved a change.
2. Take `dirt-road` out of `ground-tile-generator` (see Constraints). Update its README if it mentions
   dirt-road.
3. Update `tools/seed-map-generator` **for `dirt-road` only**. If the final variants are directional,
   pick them by the road's local heading (N/S vs E/W from neighbouring `DIRT_ROAD` cells) instead of
   at random. Keep rng use deterministic, and expect downstream map diffs if rng calls change. Don't
   wire up any new styles.
4. Regenerate and verify:
   ```bash
   cd tools/seed-map-generator
   node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs
   node render-chunk.mjs 001_overworld   # eyeball a chunk with a dirt road
   ```
   then from the repo root: `npm run build` (runs `tsc`, tests incl. `assetUsage.test.ts`, vite build).
5. Docs:
   - `tools/path-tile-generator/README.md`: usage, sheet layout, styles, how to stage/import a style,
     and how the extra diagonal rows work.
   - `AGENTS.md` "Maps & generated content": one line saying path/road sheets come from
     `tools/path-tile-generator/` (edit its definitions, never the PNGs). Keep it in the file's terse
     style.
   - `.dev/TILE-IDEAS.md`: update the `Dirt road w/ tire ruts` line (note the new tool, resolve the
     heading TODO if fixed). Add each staged style as
     `- [ART_CREATED-PENDING-IMPORT] <style> (tools/path-tile-generator/output/<file>)`, putting
     `paved-road` under the existing `Pavement roads` entry and the rest in the Ground tiles section.

---

## Done when

- `tools/path-tile-generator/` exists with a README and builds every style deterministically.
- `output/` holds the staged sheets for `gravel-path`, `dirt-path`, `paved-road`, `rail-road` and the
  final `preview.png`. None of them are in `src/assets/`.
- The new `16x16-dirt-road.png` is shipped with the same gid layout. Its straight-line artifacts are
  gone, and `ground-tile-generator` no longer touches it.
- Maps are regenerated. `verify-maps.mjs` and `npm run build` pass.
- `AGENTS.md` and `TILE-IDEAS.md` are updated as above.

## Final report

Keep it short:
- files created/changed;
- the preview path;
- `verify-maps` and `npm run build` results (paste failures verbatim);
- the map diff scope (which maps changed and why);
- open follow-ups (e.g. importing the staged styles, diagonal support in the map generator).
