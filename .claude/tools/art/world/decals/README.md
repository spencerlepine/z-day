# wall-decal-generator

Every interior wall DECOR kind (fake windows, posters, vents, grime, lore props) as a transparent,
material-independent overlay sheet: `16x16-wall-decals.png` + `wall-decals.json` (sheet `wall-decals`,
firstgid 4000001, slot k = cell k at 10 per row, gid = 4000001 + k). Each tile's `base` is the wall piece
it draws over. The painters stay in `.claude/tools/art/world/structures/interior-walls/decor.py` (`DECOR` is append-only; a
pinned `at` slot is a decal's identity, so gids never move).

```bash
cd .claude/tools/art/world/decals
PY="$(git rev-parse --show-toplevel)/.claude/tools/art/characters/body-sheets/.venv/bin/python"   # the shared venv
$PY generate-wall-decals.py                  # output/ only
$PY generate-wall-decals.py --sat 0.7 --val 0.85
$PY generate-wall-decals.py --materials drywall log
$PY generate-wall-decals.py --ship           # into content/art-v2/world/indoor/interior-wall-decals
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 generate-wall-decals.py --preview-only poster --materials log
```

(System `python3` is 3.7; the decor painters need 3.9+.)

## How it works

- **Difference matting** (`matte.py`): each painter is run over the same cell filled with two flat greys;
  the two results give per-pixel coverage and colour independent of the wall. Exact for opaque paint, glows
  and multiplicative shadows; lightening and per-channel wall tints are approximated.
- **Palette grade** (`matte.GRADE_SAT` / `GRADE_VAL`): desaturates and darkens decal colour. Alpha untouched.
  interior-wall-generator's baked decor rows use the same graded decals (`composite` over the base piece).
- **Validation**: a decal may only be non-transparent on FACE pixels.
- **Outputs** in `output/`: the sheet (graded + `-ungraded`), `regression.txt` (ungraded composite vs the
  legacy bake) and `mockups/` (sheet on checker; per material, legacy / decoupled / decoupled-graded).
