#!/usr/bin/env python3
"""
VOID HOLES: holes in the ground that drop into complete darkness, behind a visible bank — the
`void-ledges` object sheet. The outdoor twin of .claude/tools/art/world/terrain/ledges/indoor's void: the rock face
dithers into black at its foot and the hole is solid black, so it looks as if you could fall in.

    cd .claude/tools/art/world/terrain/ledges/outdoor
    python3 void.py            # to output/ only, for looking at (void-*)
    python3 void.py --ship     # into content/art/world/shared/voids + void-pieces.lock.json + void-ledges.keys.json
    LEDGE_VOID_MAPS=60 python3 void.py      # quick iteration (default 1500 per kind)
    python3 void.py --preview-only [shore]   # quick look: the scene on one shore (default: the first) at 1x in
                                         # output/preview-only/, LEDGE_VOID_MAPS default 40; no sheet, keys or lock

It is `sunken.py` with the water swapped for the dark: the same hole model (`heightfield.render_levels`),
bodies ("holes"), kinds (`b` a half-height bank, `B2` / `B3` a cliff two / three rows tall, here without
the bump of rocks), keys (`sunken.water_key`, '~' hole / '.' ground) and shape rules (`sunken.water_problems`,
mirrored for the map generator in .claude/tools/data/maps/lib/sunken-water.mjs). What differs:

- A hole cell is OPAQUE black (`VOID`): pieces paint the whole cell, so no ground tile is needed under it.
- The rock face's last rows dither into the black (an ordered Bayer ramp, as the indoor `kf`), so the wall
  seems to go on down forever; the foot has no outline, bump or cast shadow.
- Hole cells are solid (a whole 16 px box, as the indoor void cell) and a bullet flies over a pure-black
  cell or a half-height bank; a cliff face is hard from outside, with `bulletOutward` as for water.
"""

import json
import math
import os
import random
import sys
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import bullet_outward
import heightfield
import outline
import sunken
from sunken import T, KINDS, SHORES, EARTH, OUTLINE, frame, keyed_cells, water_key, water_problems, clean_water

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
OUTPUT = HERE / 'output'
# The game's void-ledge sheets (shipped with --ship), in their content/art folder.
VOIDS = sunken.ROOT / 'content' / 'art' / 'world' / 'shared' / 'voids'

SHEET_NAME = 'void-ledges'
FIRSTGID = 47001     # after `yard-props` / `decals` (46101-46416); the sheet owns 47001-49048, before 50001
# 47001-50000 holds only 5 blocks, so the shores past the first four live in a second sheet of the same layout
# (shore m of it is block m - FIRST_SHORES; 55001-58096 is free: between `outdoor-walls-hedge` and `indoor-rooms-drywall`).
FIRST_SHORES = 4
SHEET2_NAME = 'void-ledges-2'
SHEET2_FIRSTGID = 55001
COLUMNS = 8
BLOCK = 512          # gids per shore palette: piece i of shore m is FIRSTGID + m * BLOCK + i
MAX_TILES = 4096
LOCK = HERE / 'void-pieces.lock.json'
KEYS_FILE = f'{SHEET_NAME}.keys.json'
MAPS = int(os.environ.get('LEDGE_VOID_MAPS', 40 if '--preview-only' in sys.argv else 1500))   # random holes per kind
SEED = 9

VOID = (9, 9, 13)    # the interior tool's void black (skin.VOID)
MINIMAP = '#0a0a0e'
FADE = 8             # px at the foot of a face that dither into the black (one level, as indoors)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16


def colour(shore, key):
    if key == 'k':
        return VOID + (255,)
    return sunken.colour(shore, key)


def tile_image(shore, flat):
    im = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    px = im.load()
    for i, k in enumerate(flat):
        if k is not None:
            px[i % T, i // T] = colour(shore, k)
    return im


# ─────────────────────────────────────────────────────────────────────────────
# Render and cut
# ─────────────────────────────────────────────────────────────────────────────

def is_rock(k):
    return k is not None and (k == 'O' or k[0] == 'e')


def render_scene(hole, kind, x0, y0, w, h):
    """(keys, solid, behind) of a whole hole over cells x0.., y0.. (w x h), its cells black."""
    spec = KINDS[kind]
    levels = {c: -(spec[0] if spec else 1) for c in hole}
    if spec is None:
        with heightfield.profile(heightfield.SUNKEN):
            keys, solid, behind, surface = heightfield.render_levels(levels, x0, y0, w, h)
    else:
        keys, solid, behind, surface = heightfield.render_levels(levels, x0, y0, w, h, walled=False)
    inside = np.zeros((h * T, w * T), bool)
    for (x, y) in hole:
        if x0 <= x < x0 + w and y0 <= y < y0 + h:
            inside[(y - y0) * T:(y - y0 + 1) * T, (x - x0) * T:(x - x0 + 1) * T] = True
    none = lambda: np.vectorize(lambda k: k is None, otypes=[bool])(keys)
    # Top-coloured paint of the hole's own level is the open hole reaching into a ground cell (a north-facing corner).
    for j, i in zip(*(surface < 0).nonzero()):
        if keys[j, i] is not None and keys[j, i][0] == 't':
            keys[j, i] = 'k'
    # The ground's top lying in a hole cell (the brow, a rounded corner) is painted in the ground's colour.
    keys[inside & (surface >= 0) & none()] = 't1'
    # A rock face's foot fades into the dark: per column, the last FADE px of each run of rock that ends in a hole cell.
    rock = np.vectorize(is_rock, otypes=[bool])(keys)
    Hs, Ws = rock.shape
    for x in range(Ws):
        y = 0
        while y < Hs:
            if not rock[y, x]:
                y += 1
                continue
            top = y
            while y < Hs and rock[y, x]:
                y += 1
            bottom = y - 1
            if not inside[bottom, x]:
                continue
            fade = min(FADE, (2 * (bottom - top + 1)) // 3)
            for yy in range(bottom - fade + 1, bottom + 1):
                if (yy - (bottom - fade)) / fade > BAYER[(yy + y0 * T) % 4, (x + x0 * T) % 4]:
                    keys[yy, x] = 'k'
    # Everything else in a hole cell is the void; its cast shadows vanish into it.
    keys[inside & (none() | (keys == 'sh') | (keys == 'q1'))] = 'k'
    return keys, solid, behind, inside


def add_void(hole, kind, pieces, empty):
    """Render a hole and collect its cells by `water_key`; raises if a key draws two ways."""
    box = frame(hole)
    xs, ys = [x for x, _ in box], [y for _, y in box]
    x0, y0, w, h = min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
    keys, solid, behind, _ = render_scene(hole, kind, x0, y0, w, h)
    cells = set(keyed_cells(hole))
    for cy in range(h):
        for cx in range(w):
            x, y = x0 + cx, y0 + cy
            sl = (slice(cy * T, (cy + 1) * T), slice(cx * T, (cx + 1) * T))
            k16 = keys[sl]
            drawn = any(v is not None for v in k16.flat)
            if (x, y) not in cells:
                if drawn:
                    raise AssertionError(f'a hole drew outside its keyed cells at {(x, y)}')
                continue
            key = water_key(hole, kind, x, y)
            if not drawn:
                if key in pieces:
                    raise AssertionError(f'void key {key} draws both nothing and a piece')
                empty.add(key)
                continue
            if key in empty:
                raise AssertionError(f'void key {key} draws both nothing and a piece')
            boxes = ((0, 0, T, T),) if (x, y) in hole else tuple(map(tuple, outline.cell_boxes(solid[sl], behind[sl])))
            entry = (tuple(k16.flat), boxes)
            if key in pieces and pieces[key] != entry:
                raise AssertionError(f'void key {key} draws two ways — the key window is not enough')
            pieces[key] = entry


def enumerate_void(count, seed=SEED):
    pieces, empty = {}, set()
    for kind in KINDS:
        rng = random.Random(seed + len(kind) * 101 + sum(map(ord, kind)))
        for _ in range(count):
            add_void(sunken.random_water(rng, kind), kind, pieces, empty)
    return pieces, empty


# ─────────────────────────────────────────────────────────────────────────────
# Slots, sheet
# ─────────────────────────────────────────────────────────────────────────────

RETIRED = ((None,) * (T * T), ())


def slot_void(pieces, write_lock, empty=frozenset()):
    """Group keys by what they draw into slots, keeping every slot the lock holds (gids never move)."""
    lock = json.loads(LOCK.read_text()) if LOCK.exists() else []
    slots, placed = [], set()
    for item in lock:
        keys = [k for k in item['keys'] if k in pieces]
        if not keys and all(k in empty for k in item['keys']):
            slots.append([item['name'], set(), RETIRED])
            continue
        if not keys:
            if '--ship' in sys.argv:
                raise SystemExit(f'void lock slot {item["name"]} lost all its keys: the family no longer draws it')
            slots.append([item['name'], set(), None])   # a quick run: keep its place, draw nothing
            continue
        groups = {}
        for k in keys:
            groups.setdefault(pieces[k], []).append(k)
        content = max(groups, key=lambda c: len(groups[c]))
        slots.append([item['name'], set(groups[content]), content])
        placed.update(groups[content])
    by_content = {}
    for key, entry in pieces.items():
        by_content.setdefault(entry, []).append(key)
    taken = {item['name'] for item in lock}
    for content, keys in sorted(by_content.items(), key=lambda kv: min(kv[1])):
        new = [k for k in keys if k not in placed]
        if not new:
            continue
        home = next((sl for sl in slots if sl[2] == content), None)
        if home is None:
            n = len(slots)
            while f'void-{n:03d}' in taken | {sl[0] for sl in slots}:
                n += 1
            home = [f'void-{n:03d}', set(), content]
            slots.append(home)
        home[1].update(new)
        placed.update(new)
    if write_lock:
        LOCK.write_text(json.dumps([{'name': n, 'keys': sorted(k), **({'retired': True} if c is RETIRED else {})}
                                    for n, k, c in slots], indent=0) + '\n')
    return [(n, sorted(k), c if c is not None else RETIRED) for n, k, c in slots]


def all_void(pixels):
    return all(p == 'k' for p in pixels)


def sheet_of(m):
    """(name, firstgid, block within the sheet) of shore m."""
    return (SHEET_NAME, FIRSTGID, m) if m < FIRST_SHORES else (SHEET2_NAME, SHEET2_FIRSTGID, m - FIRST_SHORES)


def build_sheet(slots, empty):
    assert len(slots) <= BLOCK, f'{len(slots)} void pieces overflow the {BLOCK}-tile block'
    assert len(SHORES) * BLOCK <= MAX_TILES
    per_sheet = {SHEET_NAME: [], SHEET2_NAME: []}
    for m, shore in enumerate(SHORES):
        per_sheet[sheet_of(m)[0]].append(m)
    sheets = {}
    for name, ms in per_sheet.items():
        if not ms:
            continue
        rows = math.ceil(len(ms) * BLOCK / COLUMNS)
        sheets[name] = [Image.new('RGBA', (COLUMNS * T, rows * T), (0, 0, 0, 0)), {}, rows]
    key_tiles, images = {}, []
    for m, shore in enumerate(SHORES):
        sname, firstgid, block = sheet_of(m)
        sheet, objects, _ = sheets[sname]
        tiles, ims = {}, {}
        for i, (name, keys, (pixels, boxes)) in enumerate(slots):
            index = block * BLOCK + i
            col, row = index % COLUMNS, index // COLUMNS
            im = tile_image(shore, pixels)
            ims[name] = im
            sheet.paste(im, (col * T, row * T))
            facing = bullet_outward.water_cliff_facing(keys) if boxes else None
            tiles[f'{sname}-{col}-{row}'] = {
                'name': name, 'gid': firstgid + index,
                'position': {'x': col * T, 'y': row * T}, 'size': {'x': T, 'y': T},
                'solid': sunken.solid_json(boxes),
                **({'minimapColor': MINIMAP} if boxes else {}),
                # A bullet flies over the dark, and over a half-height bank, but not a vertical cliff (B2 / B3 keys).
                **({'bulletCanPenetrate': True} if boxes and (all_void(pixels) or all(k.startswith('b:') for k in keys)) else {}),
                **({'bulletOutward': facing} if facing and not all_void(pixels) else {}),
            }
            key_tiles.setdefault(shore['name'], []).append({'name': name, 'gid': firstgid + index, 'keys': keys})
        objects[shore['name']] = {
            'description': f"Void hole banks on a {shore['name']} ground.",
            'position': {'x': 0, 'y': block * BLOCK // COLUMNS},
            'size': {'x': COLUMNS, 'y': BLOCK // COLUMNS},
            'tiles': tiles,
        }
        images.append(ims)
    out = []
    for name, (sheet, objects, rows) in sheets.items():
        out.append((name, sheet, {
            'name': name,
            'description': (
                'Void holes: the bank round a hole in the ground that drops into complete darkness — a half-height rocky '
                'bank, or a vertical cliff two or three rows tall whose face fades into black. The hole is opaque black '
                'and solid (a bullet flies over it). One object per ground, each a block of '
                f'{BLOCK} tiles in the same order. Pieces are found by the key of the cell they stand in, kept out of this '
                "file in the ledge generator's void keys file. Generated by .claude/tools/art/world/terrain/ledges/outdoor "
                '(`python3 void.py --ship`) — edit its model and palettes and rebuild, never this PNG.'
                + (f' The grounds past the first {FIRST_SHORES} live in this second sheet, `{SHEET2_NAME}`, since 47001-50000 holds no more blocks.' if name == SHEET2_NAME else '')
            ),
            'image': f'/art/world/shared/voids/{name}.png',
            'tileWidth': T, 'tileHeight': T,
            'size': {'x': COLUMNS, 'y': rows},
            'firstgid': dict(zip((SHEET_NAME, SHEET2_NAME), (FIRSTGID, SHEET2_FIRSTGID)))[name],
            'objects': objects,
        }))
    keydata = {
        'description': (
            "How the map generator finds the `void-ledges` sheets' pieces. Per ground, per piece: `keys` — the "
            "hole's kind (`kinds`: b a half-height bank, B2 / B3 a cliff two / three rows tall), "
            "':', then per cell of the cell's window '~' (the hole) or '.' (ground), row-major: 5x5 round the cell "
            'for a bank, `cliffWindow` for a cliff. The same keys as `water-ledges`. `emptyKeys` are cells that draw nothing; '
            'any other key is a shape the sheet cannot draw. The gids are global; `sheets` says which sheet file holds '
            'which grounds. Generated with the sheet; never edit.'
        ),
        'sheet': SHEET_NAME,
        'sheets': {n: [SHORES[m]['name'] for m in ms] for n, ms in per_sheet.items() if ms},
        'kinds': {k: ({'rows': v[0]} if v else {'rows': 0}) for k, v in KINDS.items()},
        'keyWindow': 2 * outline.KEY_R + 1,
        'cliffWindow': {'width': 2 * outline.KEY_R + 1, 'up': outline.CLIFF_UP, 'down': outline.KEY_R},
        'emptyKeys': sorted(empty),
        'shores': key_tiles,
    }
    return out, keydata, images


# ─────────────────────────────────────────────────────────────────────────────
# Previews: assembled from the cut pieces over the real ground tiles
# ─────────────────────────────────────────────────────────────────────────────

def compose(ground, images, bodies, shore, W, H, by_key, empty):
    """A scene of `bodies` [(hole, kind)] from the sheet's pieces, looked up exactly as the map generator does."""
    im = Image.new('RGBA', (W * T, H * T))
    for y in range(H):
        for x in range(W):
            im.paste(ground.shore[shore], (x * T, y * T))
    used = set()
    for hole, kind in bodies:
        for c in keyed_cells(hole):
            k = water_key(hole, kind, *c)
            if k in by_key:
                im.alpha_composite(images[by_key[k]], (c[0] * T, c[1] * T))
                used.add(by_key[k])
            elif k not in empty:
                raise ValueError(f'no void piece for cell {c} (key {k})')
    return im, used


class Ground:
    def __init__(self):
        sheet = lambda n: Image.open(sunken.ground_sheet(n)).convert('RGBA')
        self.shore = {s['name']: sheet(s['name']).crop((T, T, 2 * T, 2 * T)) for s in SHORES}


def save(im, name, scale=3):
    im.save(OUTPUT / f'{name}-1x.png')
    im.resize((im.width * scale, im.height * scale), Image.NEAREST).save(OUTPUT / f'{name}-{scale}x.png')


def preview_only(pieces, empty, W, H, bodies):
    """The scene on one shore, 1x, in output/preview-only/; the sheet, keys and lock are not written."""
    names = [a for a in sys.argv[1:] if not a.startswith('--')]
    m = next((i for i, sh in enumerate(SHORES) if sh['name'] == names[0]), None) if names else 0
    if m is None:
        raise SystemExit(f'unknown shore {names[0]}')
    slots = slot_void(pieces, write_lock=False, empty=empty)
    _, _, *rest = build_sheet(slots, empty)
    images = rest[-1]
    by_key = {k: name for name, keys, _ in slots for k in keys}
    im, _ = compose(Ground(), images[m], bodies, SHORES[m]['name'], W, H, by_key, empty)
    out = OUTPUT / 'preview-only' / f"void-patch-{SHORES[m]['name']}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out)
    print(f'preview: {out}')
    return 0


def main():
    ship = '--ship' in sys.argv
    pieces, empty = enumerate_void(MAPS)
    W, H, bodies = sunken.scene()
    for hole, kind in bodies:
        add_void(hole, kind, pieces, empty)
    if '--preview-only' in sys.argv:
        return preview_only(pieces, empty, W, H, bodies)
    slots = slot_void(pieces, write_lock=ship, empty=empty)
    built, keydata, images = build_sheet(slots, empty)
    OUTPUT.mkdir(exist_ok=True)
    dest = VOIDS if ship else OUTPUT
    for name, sheet, data in built:
        sheet.save(dest / f'{name}.png')
        (dest / f'{name}.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')
    (HERE if ship else OUTPUT).joinpath(KEYS_FILE).write_text(json.dumps(keydata, separators=(',', ':')) + '\n')
    by_key = {k: name for name, keys, _ in slots for k in keys}
    ground = Ground()
    used = set()
    for m, shore in enumerate(SHORES):
        im, u = compose(ground, images[m], bodies, shore['name'], W, H, by_key, empty)
        used |= u
        save(im, f'void-patch-{shore["name"]}')
    # The sheet, 4x, colliders in red, walk-behind boxes (starting below y 0) in blue.
    s, pad = 4, 12
    prev = Image.new('RGBA', (COLUMNS * (T * s + pad), math.ceil(len(slots) / COLUMNS) * (T * s + pad + 10)), (60, 60, 60, 255))
    d = ImageDraw.Draw(prev)
    for i, (name, _, (pixels, boxes)) in enumerate(slots):
        col, row = i % COLUMNS, i // COLUMNS
        x, y = col * (T * s + pad), row * (T * s + pad + 10)
        bg = ground.shore['grass'].copy()
        bg.alpha_composite(images[0][name])
        prev.paste(bg.resize((T * s, T * s), Image.NEAREST), (x, y + 10))
        d.text((x, y), name, fill=(230, 230, 230, 255))
        for bx, by, bw, bh in boxes:
            d.rectangle([x + bx * s, y + 10 + by * s, x + (bx + bw) * s - 1, y + 10 + (by + bh) * s - 1],
                        outline=(60, 120, 255, 255) if by > 0 else (255, 60, 60, 255))
    prev.save(OUTPUT / 'void-sheet-4x.png')
    print(f'wrote {dest}: {SHEET_NAME}: {len(slots)} pieces x {len(SHORES)} ground(s) ({len(pieces)} keys, {len(empty)} empty), '
          f'gids {FIRSTGID}-{FIRSTGID + (min(len(SHORES), FIRST_SHORES) - 1) * BLOCK + len(slots) - 1}'
          + (f' and {SHEET2_FIRSTGID}-{SHEET2_FIRSTGID + (len(SHORES) - FIRST_SHORES - 1) * BLOCK + len(slots) - 1}' if len(SHORES) > FIRST_SHORES else '')
          + f'; the scene uses {len(used)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
