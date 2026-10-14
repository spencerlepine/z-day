# CLAUDE.md

Turns text-defined 3D models into the game's map object sheets (trees, shrubs; later props).

**Read `README.md` in full before doing anything**, "How objects fit the map" above all: an object
is a rectangle of whole cells that no other object may share, and its colliders are only the foot.

Non-negotiables:

- A new object is a new `models/<kind>/<file>.object.yaml`. `objgen/` stays generic; change it
  only for features every object benefits from, and document them in the README.
- Colours come from `palettes/objects.yaml` (add ramps there). Keep `px_per_m: 16` and the
  shared camera/light.
- Use the standard cells/foot/box for the size class (README table).
- Look at every `preview.png` you produce at 1x and 3x; a build must have **zero warnings**.
- Sheets are append-only (`sheets/*.sheet.yaml`): reordering changes gids that maps store.
- Commit the models, the sheet yaml, and the generated PNG + JSON in `content/art-v2/`.
