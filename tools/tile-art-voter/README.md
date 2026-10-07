# tile-art-voter

Local web app for approving / disapproving the art of 9 generator tools, 6 items at a time.
Pick the tool from the dropdown (defaults to `object-tile-generator`, or `?tool=<key>`).

```
npm install
npm start          # http://localhost:3456  (PORT=... to override)
```

What an "item" is per tool, and which image(s) the voter shows, is hard-coded in `tools.js`:

| tool | item | shown |
|---|---|---|
| object-tile-generator | `output/<id>/` | `<id>.png` (4×) + `preview.png` |
| character-sprite-generator | `output/<id>/` | `preview/*.gif`, else `game/*.png` |
| ground-tile-generator | `src/assets/sprites/tiles/ground/16x16-<name>.png` (minus path sheets) | sheet (+ `-frames`) at 4× |
| interior-wall-generator | `output/16x16-indoor-rooms-<m>.png` | `mockups/<m>-sheet-4x.png` |
| ledge-tile-generator | `output/16x16-<id>.png` | `materials/<m>-patch-3x.png`, water: `water-patch-anim-3x.gif` |
| outdoor-building-generator | `output/<id>/` | `preview.png` |
| outdoor-wall-generator | `output/16x16-outdoor-walls-<m>.png` | `mockups/<m>-patch-3x.png` |
| path-tile-generator | `output/16x16-<name>.png` | sheet at 4× |
| vfx-animation-generator | `output/<id>/` | `preview/<id>.gif` + `preview/<id>_strip.png` |

Per tool, in `data/<tool>/`:

- `viewed.json`: master list with `viewed` and `spriteHash` (hash of the shown images + the item's
  source sheet/frames). Every batch load re-scans: new items appear unviewed, and an item whose hash
  changed is reset to unviewed (and dropped from `to-delete.json`).
- `to-delete.json`: disapproved items (`itemTitle`, `itemId`, `artGeneratorFilePath`). Hand this to
  an agent to delete them; the voter itself never deletes anything.

Approve All only approves cards not yet voted on. Enter = Approve All, Z = undo last vote.
