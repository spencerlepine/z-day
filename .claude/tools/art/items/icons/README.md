# item-sprite-generator

Turns small 3D models written as text (`models/<category>/<item>.item.yaml`) into the game's
**24×24 item sprites**: one square frame per item, dark 1 px outline, lit by the world's camera and
light, in a high-contrast palette so loot stands out from the muted world.

It is `.claude/tools/art/world/props` (objgen) with item defaults on top. The shape format, SDF
parts, groups, regions, cel bands, AO, selout and outline are objgen's, imported unchanged (see
objgen's README, "Object file reference"). Added here:

- **24 px frame and auto-fit**: `px_per_m` is chosen so the outlined art's long side is 22 px, then
  it is centred, leaving 1 px clear all round. Every item gets the same footprint whatever its size;
- **`tilt`** on the whole item, for the diagonal lay of long items;
- **`palette: items`** (default) and `enforce_palette: true` (default);
- **previews** of the item on the five test grounds with the game's runtime rim, and in slots;
- **`import`**: writes one item's PNG + JSON into `content/art/items/<category>/`.

```
models/<category>/<item>.item.yaml ──► python3 -m itemgen render <item>   ──► output/<item>/<item>.png + preview.png
                                       python3 -m itemgen render --all
                                       python3 -m itemgen contact [items] ──► output/contact.png (old vs new)
                                       python3 -m itemgen import <item>   ──► content/art/items/<category>/<item>.png + .json
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 -m itemgen render --preview-only <item>
```

Run from this folder. Needs numpy, pillow, pyyaml (`pip install -r requirements.txt`). An item
renders in ~1-4 s; `render --all` uses every core. Deterministic: same file, same pixels.

The style rules (why 24, why the outline, contrast) are in
`.dev/features/ITEM-SPRITE-STYLE-AND-PIPELINE.md` and summarised below. The approved mockups are in
`.dev/mockups/item-sprites/`.

---

## Rules

### Size and frame

- 24×24, one frame per item. The engine stretches a ground drop into a 12×12 world-px box
  (`GROUND_ITEM_SIZE`, `ItemSystem.ts`) and a slot icon into 12 slot-art px (`SlotCell.ts`), so 24 is
  exactly 2 texels per pixel in both.
- The fit is automatic. Model at any real-world scale; only proportions matter.

### Palette and contrast (`palettes/items.yaml`)

- Ramps run darkest to lightest, 4-5 tones, and span **≥ ~100 luma**; the darkest tone ≤ ~60.
  Exception: `polymer` (span 78), only for the black parts of a gun or battery.
- **One saturated accent per item** (signal red, label orange, brass, copper, signal blue, caution
  yellow...). Everything else neutral: steel, gunmetal, polymer, wood, plastic, leather, khaki, paper.
- No all-olive or all-green items. `olive_drab` is for military items, with a steel accent.
- Dark items (guns, batteries) need a bright top edge: gunmetal's top tone is 175 luma.
- New ramps go in `palettes/items.yaml`, never inline (the build warns on inline colours).

### Drawing

- **Exaggerate what identifies the item**: an axe head, a key's bow and bits, a can's label band.
  Thin parts need a radius of ≥ ~1.5 px at the fitted scale, or they flicker away (the build warns
  when a material ends up with no pixels).
- **Long items** (melee weapons, tools, keys) are modelled in profile along +x and tilted up-right
  with `tilt: [35..40, 0]`. **Pistols and revolvers** lie in profile pointing right, untilted: they
  are short enough to fill 22 px that way. **Long guns** (rifles, shotgun, launchers, flamethrower)
  follow the long-item pattern: profile along +x, `tilt: [35..40, 0]`, muzzle up-right, stock
  down-left. Untilted they come out 22 px wide and only 8-10 px tall; tilted, the diagonal uses the
  square frame, so barrel, magazine and stock get a real thickness. Exaggerate the magazine, stock and
  barrel furniture a little, and keep the muzzle/barrel at least ~1.5 px thick. **Containers,
  cans, boxes** stand up at the camera's 3/4 (no tilt; `yaw` may turn them a little).
- No ground shadow, gradients or dithering. Flat cel bands as in the world art.

### Checks (look at every preview)

`render` writes `output/<item>/preview.png`: the current game art, the sprite at 1x and 4x, at 4x
on grass, forest-floor, dirt, concrete-floor and wood-plank; then as a ground drop at zoom 4 with
the runtime rim (idle grey, then the white pickup rim); then in a 1080p slot (plain, selected, rare,
legendary). Read it at 1x and 4x. A build must give **zero warnings**:

| warning | fix |
|---|---|
| touches the frame edge | should not happen after the fit; report it |
| colour(s) not in the palette | `enforce_palette` was turned off, or a colour is inline |
| inline colour | add a ramp to `palettes/items.yaml` and name it |
| material has no pixels | the part is too thin or hidden: thicken it, or drop the material |
| long side is N px, not 22 | the fit did not converge; report it |
| semi-transparent pixels | items have no ground shadow; remove `shadow` |

---

## Item file reference

YAML. Same as an objgen object file (units are metres; `+x` east/screen right, `+y` north/away,
`+z` up; nothing renders below `z = 0`, which is also handy for flattening a can's bottom), minus
the map keys (`cells`, `foot`, `box`, `collider`, `views`), plus:

| key | meaning |
|---|---|
| `name` | the item's **sprite frame name** (`sprite` in `content/data/items/<category>.yaml`), lowercase-kebab; same as the file name |
| `description` | free text |
| `category` | asset folder under `content/art/items/` (default: the model's folder name); `projectiles` ships to `content/art/world/shared/projectiles/` instead |
| `palette` | default `items` |
| `enforce_palette` | default `true` |
| `tilt` | `[pitch, roll]` degrees: tips the whole item about the origin (pitch > 0 lifts +x; roll > 0 leans the top away from the camera, < 0 toward it; e.g. `[0, -40]` shows a disc face-up). Keep tilted parts above `z = 0` (model them around `z ≈ 0.75`), or add `lift: 1`: objgen slices off anything below the ground plane, which a tilt swings the low end (a stock, a handle) under, so `lift` (metres) raises the tilted item clear of it. Long guns use it. |
| `lift` | metres, default 0; see `tilt` |
| `yaw` | degrees: turns the item about the vertical before the camera sees it |
| `render` | renderer overrides; item defaults: `supersample: 4`, `inner_lines: selout`, `depth_jump: 0.1`, `ao: {strength: 0.5, threshold: 0.35}` |
| `materials`, `groups`, `parts` | objgen's |

`px_per_m` and the frame size are set by the fit; do not set them.

```yaml
name: axe
render: {depth_jump: 0.1, ao: {strength: 0.5, threshold: 0.35}}
materials:
  wood: {ramp: wood}
  head: {ramp: steel}
  edge: {ramp: steel, bands: [0.4, 0.6, 0.8, 0.9], priority: 2}
groups:
  haft: {k: 0.0}
  head: {k: 0.02, join: 0.0}
tilt: [40, 0]
parts:
  - {name: haft, group: haft, mat: wood, cone: {a: [-0.6, 0, 0.75], b: [0.42, 0, 0.75], r1: 0.055, r2: 0.05}}
  - name: blade
    group: head
    mat: head
    box: {c: [0.36, 0, 0.66], half: [0.1, 0.04, 0.16], radius: 0.02}
    regions:
      - {where: "z < 0.55", mat: edge}
```

Tips that carry over from the pilots (`models/`):

- A label band or stripe is a `region` on the body (`beans`), not a separate part.
- A raised detail that must not vanish gets `priority: 2-3` on its material (`med-kit` cross).
- Holes (key bow, trigger guard, grenade ring) are `op: subtract` parts.
- Cap a cylinder's top with a subtract box so the top face reads flat (`beans`, `batteries`).
- A different `bands:` on the same ramp makes a lid or a bevel read as its own surface.

---

## Import (one item at a time)

`python3 -m itemgen import <item>` re-renders the item and, only if there are zero warnings,
writes `content/art/items/<category>/<item>.png` and its single-frame `.json` (frame name =
file name), which `SpriteAtlas` discovers automatically. `--dry-run` prints the two paths only.

- It never deletes, and only writes those two files.
- It refuses when the frame name is already defined in a different sheet (e.g. `school-bag` inside
  `armor/backpacks.json`, `exploding-potato` in `throwables/16x16-exploding-potato.json`): remove
  the old frame there first, by hand.
- An item with no art yet (`rawMeat` uses `PLACEHOLDER-SLUG`) also needs its `sprite` set in
  its `content/data/items/<category>.yaml` entry.
- Out of scope: projectile, thrown-flight and placed-in-world sprites that draw at their native size
  (`_projectileSprite`: `rocket-tiny`, `flare-small`, `tank-shell`). They keep their own art.

The model yaml is the record; commit it. `output/` is git-ignored.

`ITEM-CHECKLIST.md` tracks every item sprite in the game and its status.
