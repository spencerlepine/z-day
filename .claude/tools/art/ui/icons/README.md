# art/ui/icons

Draws the HUD's **16×16 status icons** (debuffs, buffs): the shape alone on transparency, no cell
fill or border (the game paints those from `BUFF_DEFS` / `DEBUFF_DEFS` `theme`). Each icon is a
hand-placed pixel grid in `icons/<sheet>/<frame-name>.icon.yaml`; the tool adds the outline,
colours it from `palettes/icons.yaml`, checks it, and previews it in the real HUD.

```
icons/<sheet>/<frame>.icon.yaml ──► python3 -m icongen render [frames]  ──► output/<frame>.png, contact.png, overlay.png
                                    python3 -m icongen import <sheet>    ──► content/art-v2/ui/icons/status-effects/<buffs|debuffs>/<sheet>.png + .json
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 -m icongen render --preview-only <icon>
```

Run from this folder. Needs numpy, pillow, pyyaml. `<sheet>` is a folder under `icons/` and is also
the atlas name (`debuff-icons`, `buff-icons-power`, `buff-icons-element`); `<frame>` is the
SpriteAtlas frame name the defs use.

## Rules

- **16×16 frame, 14×14 art max**, centred (`offset: [x, y]` nudges). The 1 px outline (`palettes/icons.yaml`
  `outline`) is added around the silhouette, never drawn by hand, so every icon has the same border.
  Thickness and corner style are set once in the palette file.
- **At most 3 ramps** per icon (the key below), 3-4 tones each, darkest to lightest. Ramps are
  lifted: the dark work is done by the outline, since the cell fill behind is dark.
- **Theme colours are the meaning**: flame, blood, toxic, spark, volt, meat, water, powder. Reuse a
  ramp before adding one; new ramps go in `palettes/icons.yaml`, never inline.
- **Contrast**: the icon's mean colour must be >= 70 (RGB distance) from its cell fill, else `render`
  warns. Fix the ramps, or the fill in the def. Import refuses while any warning stands.
- Flat cel shading: no gradients or dithering. Keep detail >= 2 px wide; a 1 px feature is only for
  sparks and drips.
- Distinguish a debuff from a buff by the cell (red rim), not the art; lightning is shared by shock,
  electricity and stamina on purpose.

## Icon file

```yaml
label: Burning
ramps: [flame]        # up to 3, from palettes/icons.yaml
art: |                # one char per pixel, rows must be equal width
  ....1.....
```

| key | meaning |
|---|---|
| `.` | transparent |
| `1 2 3 4` | ramp 1, darkest to lightest |
| `a b c d` | ramp 2 |
| `w x y z` | ramp 3 |
| `#` | an outline-coloured pixel inside the art (eye sockets, seams) |

## Previews (read at 1x and in the cell)

- `contact.png`: per icon, the old art, 1×, 8×, and in the HUD cell at game size and ×1.5.
- `overlay.png`: the stat-HUD screenshot (`.dev/tmp/stat-hud-wit-icon.png`) with every icon in the
  status row, buffs then afflictions. Cell fills are read from the defs' source.

`import` writes only `<sheet>.png` + `.json`, packed as a 16 px strip, and refuses to drop a frame
the existing sheet has or to define one that lives in another sheet.
