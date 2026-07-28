# Adding a New World Object

A **world object** is a large static prop — a vehicle, a wreck, a barricade — too big for one
16×16 tile. It ships as a slice of a category spritesheet under
`src/assets/sprites/world/map-tiles/`, with per-tile colliders traced from the artwork, and is
stamped onto a map's tile layer.

> Small single-tile props that open, break, or hold loot are **interactables**, not world
> objects. See "Adding an Interactable" in `CLAUDE.md` instead.

**Input:** a rough description from the human — e.g. "an overturned school bus", "a crashed
helicopter". Everything below is your job, not theirs.

---

## Checklist

### 1. Write the image prompt

Create `z-images/full-size-inspo/128x128-<name>.md` containing one paragraph. Fill in only the
middle sentence — keep the style scaffolding verbatim so every asset matches:

```
Flat 2D orthographic projection, straight top-down view, isolated asset on a flat solid neon green background, 8-bit retro pixel art style. <SUBJECT: one sentence, concrete, listing 4-8 visible features — silhouette, dominant colors, materials, distinguishing details, any insignia or damage>. Gothic apocalypse theme, hyper-saturated vibrant colors, stark contrast against dark backgrounds, clean silhouettes, thick distinct outlines. 128x128 resolution.. Output a square image (even if the sprite isn't square).
```

A worked subject sentence, from `128x128-tank.md`:

> A heavy military battle tank, dark olive-green hull with reactive armor blocks, long cannon
> barrel pointing forward, wide caterpillar treads, commander's hatch, smoke grenade launchers
> on turret sides, painted white star insignia on top.

Guidance:
- **Name features, not moods.** "rear doors hanging open, medical supplies spilling out" beats
  "looks abandoned" — the generator draws nouns.
- **Say the orientation.** Top-down props read as either a plan view (tank, seen from above) or
  a side elevation (humvee, seen from the flank). Both exist in the sheet; pick one and say so
  ("pointing forward", "viewed from the side").
- Keep the doubled period after `128x128 resolution.` and the trailing "Output a square image"
  line — that's what makes the output square and easy to crop.

### 2. Generate the image

Close Chrome completely first — the script drives your real profile and Chrome locks the
profile directory.

```bash
npm run gemini -- z-images/full-size-inspo/128x128-<name>.md
```

Output lands at `z-images/full-size-inspo/128x128-<name>.png` (1024×1024, neon backdrop).
Open it and check the silhouette reads clearly at a glance before continuing — if it's
mushy, reword the subject sentence and regenerate. Cheaper than fixing it downstream.

### 3. Slice it into tiles

Pick the tile footprint from the art's aspect ratio, then add a row to `OBJECTS` in
`prompts/tools/build-vehicle-tiles.py`:

```python
OBJECTS = [
    ('humvee-tan', 'z-images/full-size-inspo/128x128-humvee-tan.png', 6, 4, 0),
    ('tank-green', 'z-images/full-size-inspo/128x128-tank.png',       5, 6, 4),
    ('<name>',     'z-images/full-size-inspo/128x128-<name>.png',     5, 5, 10),
]
SHEET_COLS, SHEET_ROWS = 6, 15   # bump ROWS to cover the new row offset
```

Fields are `(name, source, tile cols, tile rows, row offset on the packed sheet)`. Choose
cols/rows so `cols/rows` ≈ the subject's aspect ratio (print it — the script reports subject
pixel size); the row offset is the previous object's offset plus its rows. Then:

```bash
python3 prompts/tools/build-vehicle-tiles.py
```

This regenerates `vehicles.png` + `vehicles.json` and prints a per-object summary. It also
writes a 5× preview to `/tmp/sheet-preview.png` — **look at it.** Nothing else catches a
mangled downscale.

No registration step: `TilesetSystem` auto-discovers every `map-tiles/*.json` (except the
`tilesets.json` registry) via `import.meta.glob` and derives the solid-GID list from the
per-tile `solid` flags.

#### ⚠️ Green removal — the one thing that goes wrong

The backdrop is neon green **and some subjects are green** (the tank is olive). A naive
"remove greenish pixels" filter eats ~5,500 interior pixels of the tank and hollows it out.

`build-vehicle-tiles.py` already handles this, in two narrow steps:

1. Seed removal only from pixels that are the backdrop color *outright* (within 40 of
   `(120,251,0)`). Subject olives cap around green channel 130; the backdrop needs ≥211, so
   there's a wide safety margin. Seeding globally (not just from the border) also clears neon
   trapped inside enclosed shapes, like the loop of the humvee's antenna.
2. Grow that region one step at a time through *fringe* pixels (green > 150) **only where they
   touch already-removed background**, so the anti-aliased halo goes but no interior pixel can
   be reached.

Then it keeps the largest remaining blob, which drops Gemini's sparkle watermark.

If you add a subject whose own color creeps toward neon (a lime-green car, a radioactive
barrel), verify before trusting the output:

```bash
python3 -c "
from PIL import Image
sh = Image.open('src/assets/sprites/world/map-tiles/vehicles.png'); px = sh.load()
neon = [(x,y) for y in range(sh.height) for x in range(sh.width)
        if px[x,y][3] and px[x,y][1] > 150 and px[x,y][1] > px[x,y][0]+40 and px[x,y][1] > px[x,y][2]+80]
print('neon pixels remaining:', len(neon), neon[:5])
"
```

Expect `0`. If the subject itself trips this, raise `FRINGE_GREEN` in the script until its
greens are safe and re-check the preview for a halo.

Colliders come free: each tile is marked `solid` when ≥20% of its pixels are opaque
(`SOLID_COVERAGE`), so the collision shape traces the silhouette instead of a blanket
rectangle — empty corners like the tank's track gaps stay walkable. Lower it for props players
should bump into more readily; raise it to let them slip past thin overhangs.

### 4. Place it on the map

Map layers are flat `width * height` arrays — 2,500 entries for a 50×50 map — so never
hand-edit them. Use `prompts/tools/map-object.py` (written for this; see below):

```bash
# What's already on the map, and where's a clear spot?
python3 prompts/tools/map-object.py show test_map_0_1 --from 16,22 --to 40,42
python3 prompts/tools/map-object.py find test_map_0_1 <name>

# Stamp it down (also appends the tileset to the map if missing)
python3 prompts/tools/map-object.py place test_map_0_1 <name> 20 34

# Changed your mind
python3 prompts/tools/map-object.py clear test_map_0_1 20 34 5 6
```

`place` refuses to overwrite existing tiles, interactables, or the player spawn, and names what
was in the way. `find` respects a one-tile pad so objects don't end up flush against walls.
`show` renders the layer as ASCII (`#` solid object tile, `o` walkable object tile, `X` other
wall, `I` interactable, `P` spawn) — the fastest way to sanity-check a placement.

Objects go on the `walls` layer, not `ground`: the bottom-most layer renders under
ground-level effects, and everything above it draws on top.

### 5. Verify

```bash
npx tsc --noEmit
python3 prompts/tools/map-object.py show test_map_0_1 --from <x-2>,<y-2> --to <x+w+2>,<y+h+2>
```

Then play-test it in the browser — this is the only check that proves the sprite renders at the
right scale and the colliders actually stop the player:

1. Set `DEBUG_MODE = true` in `src/constants.ts`
2. `npm run dev`
3. Drive to the object and walk into it. **Keyboard only — never `page.click()`.** See the
   "AI Play-Testing" section of `CLAUDE.md` for the harness and the arrow-key walking pattern.
4. Revert `DEBUG_MODE` to `false` before committing.

Watch for: sprite offset by a tile (row offset wrong in `OBJECTS`), player walking through it
(object landed on `ground` instead of `walls`), or player stuck on empty air (`SOLID_COVERAGE`
too low for a sprite with lots of overhang).

---

## Reference: `prompts/tools/map-object.py`

Already in the repo — this section is here so the tool is recoverable if it's ever lost.

```python
#!/usr/bin/env python3
"""
map-object.py — place, clear, and inspect multi-tile objects on a map's flat layer array.

Map layers are flat `width * height` arrays, so hand-editing them is impractical.
This resolves an object's tiles from its sheet descriptor and writes the GIDs at the
right indices, refusing to stomp anything already there.

Usage:
  python3 prompts/tools/map-object.py show   <map-id> [--from X,Y --to X,Y]
  python3 prompts/tools/map-object.py find   <map-id> <object-name> [--pad 1]
  python3 prompts/tools/map-object.py place  <map-id> <object-name> <X> <Y> [--layer walls] [--force]
  python3 prompts/tools/map-object.py clear  <map-id> <X> <Y> <W> <H> [--layer walls]
"""
import argparse
import glob
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAPS = os.path.join(ROOT, 'src/assets/maps')
SHEETS = os.path.join(ROOT, 'src/assets/sprites/world/map-tiles')


def load_sheets():
    """Every object-sheet descriptor under map-tiles/ (tilesets.json is the registry)."""
    sheets = []
    for path in sorted(glob.glob(os.path.join(SHEETS, '*.json'))):
        if os.path.basename(path) == 'tilesets.json':
            continue
        with open(path) as f:
            sheet = json.load(f)
        if 'objects' in sheet:
            sheets.append(sheet)
    return sheets


def find_object(name):
    for sheet in load_sheets():
        if name in sheet.get('objects', {}):
            return sheet, sheet['objects'][name]
    sys.exit(f'unknown object {name!r}; available: '
             f'{sorted(n for s in load_sheets() for n in s["objects"])}')


def solid_gids():
    return {t['gid']
            for sheet in load_sheets()
            for obj in sheet['objects'].values()
            for t in obj['tiles'].values() if t['solid']}


def map_path(map_id):
    path = os.path.join(MAPS, f'{map_id}.json')
    if not os.path.exists(path):
        sys.exit(f'no such map: {path}')
    return path


def load_map(map_id):
    with open(map_path(map_id)) as f:
        return json.load(f)


def save_map(map_id, m):
    with open(map_path(map_id), 'w') as f:
        json.dump(m, f, indent=2)
        f.write('\n')


def get_layer(m, name):
    for layer in m['layers']:
        if layer['name'] == name:
            return layer
    sys.exit(f'no layer {name!r}; map has {[l["name"] for l in m["layers"]]}')


def occupants(m, layer, ox, oy, cw, ch, pad=0):
    """Tiles in the footprint (plus optional padding) that already hold something."""
    w, h = m['width'], m['height']
    inter = {(i['x'], i['y']) for i in m.get('interactables', [])}
    busy = []
    for r in range(-pad, ch + pad):
        for c in range(-pad, cw + pad):
            x, y = ox + c, oy + r
            if not (0 <= x < w and 0 <= y < h):
                busy.append((x, y, 'out-of-bounds'))
            elif layer['data'][y * w + x]:
                busy.append((x, y, f'gid {layer["data"][y * w + x]}'))
            elif (x, y) in inter:
                busy.append((x, y, 'interactable'))
            elif (x, y) == (m['spawnX'], m['spawnY']):
                busy.append((x, y, 'player spawn'))
    return busy


def cmd_place(args):
    sheet, obj = find_object(args.object)
    cw, ch = obj['size']['x'], obj['size']['y']
    m = load_map(args.map)
    layer = get_layer(m, args.layer)

    busy = occupants(m, layer, args.x, args.y, cw, ch)
    if busy and not args.force:
        for x, y, why in busy[:10]:
            print(f'  ({x},{y}) occupied by {why}')
        sys.exit(f'{len(busy)} tile(s) occupied — pick another spot, or pass --force')

    w = m['width']
    for r in range(ch):
        for c in range(cw):
            gid = obj['tiles'][f'{args.object}-{c}-{r}']['gid']
            layer['data'][(args.y + r) * w + args.x + c] = gid

    if sheet['name'] not in m['tilesets']:
        m['tilesets'].append(sheet['name'])
        print(f'added tileset {sheet["name"]!r} to map')

    save_map(args.map, m)
    n_solid = sum(1 for t in obj['tiles'].values() if t['solid'])
    print(f'placed {args.object} ({cw}x{ch}, {n_solid} solid) at ({args.x},{args.y}) '
          f'on layer {args.layer!r} of {args.map}')


def cmd_clear(args):
    m = load_map(args.map)
    layer = get_layer(m, args.layer)
    w = m['width']
    n = 0
    for r in range(args.h):
        for c in range(args.w):
            i = (args.y + r) * w + args.x + c
            if layer['data'][i]:
                layer['data'][i] = 0
                n += 1
    save_map(args.map, m)
    print(f'cleared {n} tile(s) in {args.w}x{args.h} at ({args.x},{args.y})')


def cmd_find(args):
    _sheet, obj = find_object(args.object)
    cw, ch = obj['size']['x'], obj['size']['y']
    m = load_map(args.map)
    layer = get_layer(m, args.layer)
    sx, sy = m['spawnX'], m['spawnY']

    spots = []
    for oy in range(m['height'] - ch + 1):
        for ox in range(m['width'] - cw + 1):
            if not occupants(m, layer, ox, oy, cw, ch, pad=args.pad):
                spots.append((abs(ox - sx) + abs(oy - sy), ox, oy))
    spots.sort()

    print(f'{len(spots)} clear {cw}x{ch} spots (pad={args.pad}); nearest to spawn ({sx},{sy}):')
    for dist, ox, oy in spots[:10]:
        print(f'  ({ox},{oy})  {dist} tiles away')


def cmd_show(args):
    m = load_map(args.map)
    w, h = m['width'], m['height']
    solid = solid_gids()
    inter = {(i['x'], i['y']): i['type'] for i in m.get('interactables', [])}
    layers = {l['name']: l['data'] for l in m['layers']}
    walls = layers.get(args.layer, [0] * (w * h))

    x0, y0 = (0, 0) if not args.from_ else map(int, args.from_.split(','))
    x1, y1 = (w, h) if not args.to else map(int, args.to.split(','))

    print(f'{m["id"]}  {w}x{h}  spawn ({m["spawnX"]},{m["spawnY"]})  layer {args.layer!r}')
    print('  # solid object tile   o object tile, walkable   X other wall   I interactable   P spawn')
    for y in range(max(0, y0), min(h, y1)):
        row = ''
        for x in range(max(0, x0), min(w, x1)):
            gid = walls[y * w + x]
            if (x, y) == (m['spawnX'], m['spawnY']):
                row += 'P'
            elif (x, y) in inter:
                row += 'I'
            elif gid in solid:
                row += '#'
            elif gid and any(gid in {t['gid'] for o in s['objects'].values()
                                     for t in o['tiles'].values()} for s in load_sheets()):
                row += 'o'
            elif gid:
                row += 'X'
            else:
                row += '.'
        print(f'{y:3d} {row}')
    print('    ' + ''.join(str(x % 10) for x in range(max(0, x0), min(w, x1))))


parser = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
sub = parser.add_subparsers(dest='cmd', required=True)

p = sub.add_parser('place'); p.set_defaults(fn=cmd_place)
p.add_argument('map'); p.add_argument('object')
p.add_argument('x', type=int); p.add_argument('y', type=int)
p.add_argument('--layer', default='walls'); p.add_argument('--force', action='store_true')

p = sub.add_parser('clear'); p.set_defaults(fn=cmd_clear)
p.add_argument('map')
p.add_argument('x', type=int); p.add_argument('y', type=int)
p.add_argument('w', type=int); p.add_argument('h', type=int)
p.add_argument('--layer', default='walls')

p = sub.add_parser('find'); p.set_defaults(fn=cmd_find)
p.add_argument('map'); p.add_argument('object')
p.add_argument('--pad', type=int, default=1); p.add_argument('--layer', default='walls')

p = sub.add_parser('show'); p.set_defaults(fn=cmd_show)
p.add_argument('map')
p.add_argument('--from', dest='from_'); p.add_argument('--to')
p.add_argument('--layer', default='walls')

args = parser.parse_args()
args.fn(args)
```

---

## Worked example: the green tank

```bash
# 1. prompt file — see the template above
cat z-images/full-size-inspo/128x128-tank.md

# 2. generate (close Chrome first)
npm run gemini -- z-images/full-size-inspo/128x128-tank.md

# 3. add ('tank-green', '...128x128-tank.png', 5, 6, 4) to OBJECTS, then:
python3 prompts/tools/build-vehicle-tiles.py
#   128x128-tank.png: subject (614, 819)
#   tank-green: 5x6 tiles, 28/30 solid, gids 3125-3159

# 4. place it
python3 prompts/tools/map-object.py find  test_map_0_1 tank-green
python3 prompts/tools/map-object.py place test_map_0_1 tank-green 20 34

# 5. verify
npx tsc --noEmit
python3 prompts/tools/map-object.py show test_map_0_1 --from 18,32 --to 28,41
```

Existing objects to copy from: `humvee-tan` (side elevation, 6×4) and `tank-green` (plan view,
5×6) in `src/assets/sprites/world/map-tiles/vehicles.json`.
