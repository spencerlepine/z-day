# CLAUDE.md

This tool turns text-defined 3D particle models into pre-rendered pixel-art VFX sprite sheets
(smoke, fire, explosions, gas, trail particles) for the game. A fork of
`.claude/tools/art/characters/body-sheets/`.

**Read `README.md` in full before doing anything.** For a request like "make a sparks effect",
follow its section *Making a new effect*.

Non-negotiables:

- A new effect is a new `models/<effect-id>.model`. Engine code in `vfxgen/` stays generic;
  change it only for features every effect benefits from, and document them in the README.
- Colours from `palettes/vfx.yaml` (add ramps there); `palettes/apocalypse.yaml` is a verbatim
  copy of sprite-generator's - re-copy it, never edit it. Keep `elevation: 35` and `scale: 16`.
- Effects are see-through particles, not solid objects: gas gets `alpha` + `thin_alpha` /
  `edge_alpha`; fire is emissive and opaque. Never pure white.
- Look at your output at 1x (`strip`); trail particles also in `preview/<effect>-trail.gif`.
  `python -m vfxgen build` must finish with **zero warnings**.
- Sheets stay in `output/`. Never copy them into `content/art-v2/` until the game references them
  (the asset-usage test fails the build on unreferenced files).
