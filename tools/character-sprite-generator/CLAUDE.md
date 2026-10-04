# CLAUDE.md

This repo turns text-defined 3D models into pixel-art sprite sheets for a 1990s
post-apocalyptic top-down game.

**Read `README.md` in full before doing anything.** For any request like "generate a model of
X and output the sheets", follow its section *Making a new character* step by step.

Non-negotiables:

- A new character is a new `models/<name>.model` file. Engine code in `spritegen/` stays
  generic; change it only for features every character benefits from, and document them in
  the README.
- Use colours from `palettes/apocalypse.yaml` (add ramps there if needed); keep the shared
  camera (`elevation: 35`), light and outline style.
- Produce all five sheets (idle, walk, run, attack, death) with the frame counts in the README's
  *Required sheets* table, unless the request says otherwise.
- Look at your output: `preview` → `rest.png` at 1×/3×; `strip` for each animation;
  the final build must have **zero frame-edge warnings**.
- Commit `models/<name>.model` together with `output/<name>/`.
