# wall-decal-generator

Every interior wall DECOR kind (fake windows, posters, vents, grime, lore props) as a transparent,
material-independent overlay sheet: `16x16-wall-decals.png` + `wall-decals.json` (sheet `wall-decals`,
firstgid 4000001, slot k = cell k at 10 per row, gid = 4000001 + k). Each tile's `base` is the wall piece
it draws over. The painters stay in `tools/interior-wall-generator/decor.py` (`DECOR` is append-only; a
pinned `at` slot is a decal's identity, so gids never move).

```bash
cd tools/wall-decal-generator
../character-sprite-generator/.venv/bin/python generate-wall-decals.py                  # output/ only
../character-sprite-generator/.venv/bin/python generate-wall-decals.py --sat 0.7 --val 0.85
../character-sprite-generator/.venv/bin/python generate-wall-decals.py --materials drywall log
../character-sprite-generator/.venv/bin/python generate-wall-decals.py --ship           # into src/assets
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
