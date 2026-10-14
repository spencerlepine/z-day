# art/world/structures/doors

Draws the door interactable frames onto the wall art they sit in, so a door matches its walls. Writes
`doors` and `doors-boarded` atlases (PNG + JSON) to `output/`, and with `--ship` into
`content/art-v2/world/indoor/interior-doors/` (`doors`) and `content/art-v2/world/outdoor/structures/building-doors/` (`doors-boarded`), auto-discovered by `SpriteAtlas.ts`.

```bash
cd .claude/tools/art/world/structures/doors
python3 generate-doors.py          # sheets + output/preview-6x.png
python3 generate-doors.py --ship   # also into content/art-v2
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 generate-doors.py --preview-only indoor-drywall
```

Needs numpy and pillow (`pip install -r requirements.txt`; `.claude/tools/art/characters/body-sheets/.venv` has both).

## Frames

All 16x16, south-facing, no `solid` (a door blocks its cell, as before). Each has `-closed`, `-open` (the
dark gap, the leaf swung to the hinge) and `-highlight`.

- `doors-type-<type>-*`: the registry defaults (`InteractableRegistry.ts`), on the template building shell
  of `building-and-door`. `door` and `wooden_door` also have `-closed-lower-storey` / `-open-lower-storey`.
- `doors-indoor-<material>-*`: one per `indoor-rooms-<material>` sheet, on its `wall_run_north` piece. Materials
  are grouped into themes (`INDOOR_THEMES`): house, commercial, steel, clinical, stone, mine, sewer, plank, infested.
- `doors-indoor-<material>--<shape>-*`: the same on each shaped sheet's `wall_run_north` (interior-wall-generator
  `indoor-rooms-<material>--<shape>`), for rooms the map generator draws in that wall shape. `--walls-from DIR` reads the
  indoor wall sheets from a folder (e.g. `"$(git rev-parse --show-toplevel)/.claude/tools/art/world/structures/interior-walls/output"`) instead of the shipped ones.
- `doors-outdoor-<material>-*`: district links in an outdoor wall ring, on `top_middle_wall_edge`.
- `doors-boarded`: every `buildings-*-doors` frame with planks nailed across it, `<frame>-boarded`.

The map generator picks frames by name (`tools/v2-map-generator/lib/config/doors.mjs`).
