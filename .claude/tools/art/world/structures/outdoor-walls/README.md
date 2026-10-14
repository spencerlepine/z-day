# art/world/structures/outdoor-walls

Redraws the grayscale `walls` autotile (`template/`) in real materials — brick, concrete, stone,
sandstone, hedge — each with weathered, damaged and overgrown variants, into
`content/art-v2/world/outdoor/structures/walls-fence/outdoor-walls-<material>.png` + `outdoor-walls-<material>.json`
(sheet name `walls-<material>`). The map generator picks the template piece and then moves it to the
same piece of a material's block (`skinWalls`, `CONFIG.wallMaterials` in `tools/v2-map-generator`).

```bash
cd .claude/tools/art/world/structures/outdoor-walls
python3 generate-outdoor-walls.py                # every material, to output/ only, for looking at
python3 generate-outdoor-walls.py brick hedge    # just these
python3 generate-outdoor-walls.py --ship         # into content/art-v2/world/outdoor/structures/walls-fence too (then regenerate the maps)
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 generate-outdoor-walls.py --preview-only brick
```

Needs numpy and pillow (`pip install -r requirements.txt`) and node (the previews call the map
generator's autotiler). A run takes about five seconds. Look at, per material,
`output/mockups/<material>-sheet-4x.png` (every piece of every block, labelled, colliders in red) and
`<material>-patch-3x.png` (a compound — every corner, step and band end, a gap in a band and in a
rail — intact, heavily damaged and overgrown, on grass, dirt, gravel and sand), and
`output/mockups/compare-3x.png` (every material beside the template; full runs only).

## How it works

- **The template is the source of truth.** `template.py` reads `template/16x16-outdoor-walls.png` as
  pixel classes by its three tones (lightest cap, middle fill, darkest outline) and `outdoor-walls.json`
  for the pieces, names, descriptions and colliders. Nothing about a piece's shape is in code: edit the
  template and rerun, and every material follows.
- **Textures are 16-periodic** (`materials.py`), functions of a pixel's cell coordinates — and, on the
  face, of its depth below the cap — so courses, joints and leaves run on unbroken from piece to piece
  and line up on every piece. A cap pixel's stroke direction is the longer of its two runs. A palette
  is a material's dict; keep it clear of the boulder and mossy-rock ramps in `palettes/objects.yaml`.
- **Damage only removes or recolours** (`paint.py`): cracks, chips, knocked-out units, spalls with
  rebar, die-back, bites out of the top (the outline redrawn along the new edge, at least one cap pixel
  left behind), moss. Never outside the template's silhouette, never at the base, and never within
  2px of a connecting side, so a damaged piece joins an intact or damaged neighbour exactly. The build
  fails if a variant breaks either rule.
- **Blocks.** A sheet is 4 columns, one 4×4 block per variant, each the template's layout:
  0 intact, 1 weathered, 2-4 partly damaged, 5-7 heavily damaged, 8 overgrown, 9 damaged and
  overgrown (`BLOCKS`). Piece k of block b is `firstgid + 16b + k`; tile names are the template's
  plus `_weathered`, `_damaged_N`, `_overgrown_N`.
- **Lumpy edges** (`lumpy.py`): a material with a `lumpy` profile (hedge) has its straight outer edges bumped out
  by that 16-periodic profile before painting; base and connecting edges stay flat.
- **Colliders are copied** from the template JSON into every block; a crumbling wall still blocks.

## Rules

- Never edit the PNG or JSON; edit the template, a palette or a recipe and rebuild with `--ship`.
- Never delete `template/`. The shipped `walls` sheet (4181-4196) stays grayscale: maps store its gids
  and the map generator pieces walls from it.
- **Gids are append-only.** Each material owns 1000 gids (`FIRSTGIDS`): brick 50001, concrete 51001,
  stone 52001, sandstone 53001, hedge 54001. A new material takes the next free thousand; a new block
  goes after the last one, never between.
