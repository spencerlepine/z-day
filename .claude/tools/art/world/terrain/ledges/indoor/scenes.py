"""
The mockups: placements assembled from the cut sheets BY KEY, exactly as the map generator will place them —
over the material's real room art (its `indoor-rooms-<material>` floor and wall ring, from the shipped sheets) and
the real liquid ground tiles. Every placement here is also fed to the enumeration (`placements`), so every key the
mockups need is in the sheets.

Scenes (output/):
  room-<material>-3x.png     a factory-scale room: loading platform, indent, sludge pool, void pit, a cliff pit
  corners-3x.png             one set of outlines in every corner style
  elevation-3x.png           raised 1, 2, 3 levels, south / east / west stairs
  indent-3x.png              recessed 1-3 levels, a pool at the bottom of one, stairs down
  multilayer-3x.png          pyramid rings: 4 up and 3 down — 8 face / 8 flat / 8 face / 8 flat
  cliffs-3x.png              pits 1-3 rows to a lower floor (cliff stairs) and to a void, a raised block
  railed-3x.png              the same with the safety railing along every drop, in steel, timber and iron
  liquid-3x.png              square and rocky pools in water, green sludge, brown sludge
  sheet-<material>-4x.png    every piece of the first style, colliders red (walk-behind blue)
  materials-3x.png           one small scene in every interior material: the 1:1 check
"""
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import outline
from fence import kind_of as fence_kind
from outline import T, rect

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art'))
from served_paths import ground_sheet, object_sheet, object_sheet_png  # noqa: E402  (sheets by name)
OUTPUT = HERE / 'output'

_spec = importlib.util.spec_from_file_location('iwg_mockup', ROOT / '.claude' / 'tools' / 'art' / 'world' / 'structures' / 'interior-walls' / 'mockup.py')
iwg_mockup = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(iwg_mockup)

ROOM_MATERIALS = ['concrete', 'bunker-steel', 'corrugated', 'mine-rock', 'sewer-brick']
LIQUIDS = ['water', 'radioactive-sludge', 'sewer-sludge']


# ─────────────────────────────────────────────────────────────────────────────
# Placements: (levels, liquid, cliffs, stairs, liquid kind); stairs (cells, facing, rows)
# ─────────────────────────────────────────────────────────────────────────────

def P(levels, liquid=(), cliffs=None, stairs=(), fluid='sewer-sludge', railed=False):
    return dict(levels=levels, liquid=set(liquid), cliffs=cliffs or {}, stairs=list(stairs), fluid=fluid, railed=railed)


def fill(cells, v):
    return {c: v for c in cells}


def pyramid(x0, y0, w, h, n, sign=1):
    lv = {}
    for k in range(n):
        for c in rect(x0 + k, y0 + k, x0 + w - 1 - k, y0 + h - 1 - k):
            lv[c] = sign * (k + 1)
    return lv


def room_scene():
    """26 x 17, factory scale. Floor cells are 1..24 x 1..15 inside the wall ring."""
    out = []
    # A raised loading platform along the north wall, a south stair.
    out.append(P(fill(rect(2, 2, 9, 5), 1), stairs=[([(5, 5), (6, 5), (7, 5)], 's', 1)]))
    # An indent with an east stair down into it from the west.
    lv = fill(rect(14, 2, 22, 6), -1)
    out.append(P(lv, stairs=[([(13, 3), (13, 4)], 'e', 1)]))
    # A sludge pool in a concrete tank.
    out.append(P(fill(rect(3, 9, 8, 12), -1), liquid=rect(3, 9, 8, 12), fluid='radioactive-sludge'))
    # A bottomless pit, two rows of wall.
    pit = rect(17, 10, 21, 13)
    out.append(P(fill(pit, -4), cliffs=fill(pit, 'v'), railed=True))
    # A one-row cliff down to a sunken bay, with a stair.
    bay = rect(11, 10, 14, 13)
    out.append(P(fill(bay, -2), cliffs=fill(bay, 'c'), stairs=[([(12, 9), (13, 9)], 's', 1)]))
    return 26, 17, out


def corner_shapes(x, y):
    """Rectangle, L, diagonal staircase, notch, cross — raised one level, each at its own spot."""
    shapes = [rect(x, y, x + 4, y + 3),
              rect(x + 7, y, x + 12, y + 1) | rect(x + 7, y + 2, x + 8, y + 4),
              {(x + 14 + 2 * j + i, y + j) for j in range(4) for i in range(4)},
              rect(x + 22, y, x + 28, y + 3) - rect(x + 24, y, x + 25, y + 1),
              rect(x + 32, y + 1, x + 37, y + 2) | rect(x + 34, y - 1, x + 35, y + 4)]
    return [outline.clean(s) for s in shapes]


def elevation_scene():
    out = [P(fill(rect(2, 2, 7, 5), 1), stairs=[([(4, 5), (5, 5)], 's', 1)])]
    lv = pyramid(10, 2, 9, 7, 2)
    out.append(P(lv, stairs=[([(13, 8), (14, 8)], 's', 1), ([(18, 4), (18, 5)], 'e', 1), ([(15, 7), (16, 7)], 's', 1)]))
    lv = pyramid(22, 1, 11, 9, 3)
    out.append(P(lv, stairs=[([(22, 4), (22, 5)], 'w', 1), ([(26, 9), (27, 9)], 's', 1), ([(28, 8), (29, 8)], 's', 1),
                             ([(26, 7), (27, 7)], 's', 1)]))
    return 35, 12, out


def indent_scene():
    out = [P(fill(rect(2, 3, 7, 6), -1), stairs=[([(4, 2), (5, 2)], 's', 1)])]
    lv = pyramid(10, 3, 9, 7, 2, -1)
    out.append(P(lv, stairs=[([(13, 2), (14, 2)], 's', 1), ([(9, 6), (9, 7)], 'e', 1), ([(14, 3), (15, 3)], 's', 1)]))
    lv = pyramid(22, 2, 11, 9, 3, -1)
    liq = {c for c, v in lv.items() if v == -3}
    out.append(P(lv, liquid=liq, fluid='water', stairs=[([(25, 1), (26, 1)], 's', 1), ([(33, 5), (33, 6)], 'w', 1),
                                                       ([(28, 2), (29, 2)], 's', 1)]))
    return 35, 13, out


def multilayer_scene():
    return 30, 14, [P(pyramid(2, 2, 12, 10, 4)), P(pyramid(17, 2, 11, 10, 3, -1))]


def cliff_scene():
    out = []
    for i, n in enumerate((1, 2, 3)):
        x = 2 + i * 9
        pit = rect(x, 2, x + 6, 2 + n + 3)
        out.append(P(fill(pit, -2 * n), cliffs=fill(pit, 'c'), stairs=[([(x + 2, 1), (x + 3, 1)], 's', n)]))
    for i, n in enumerate((1, 2, 3)):
        x = 2 + i * 9
        pit = rect(x, 12, x + 6, 12 + n + 1)
        out.append(P(fill(pit, -2 * n), cliffs=fill(pit, 'v')))
    block = rect(29, 3, 34, 6)
    out.append(P(fill(block, 2), cliffs=fill(block, 'u'), stairs=[([(31, 6), (32, 6)], 's', 1)]))
    return 37, 19, out


def liquid_scene():
    out = []
    for i, fluid in enumerate(LIQUIDS):
        x = 2 + i * 10
        pool = outline.clean(rect(x, 2, x + 6, 6) - {(x, 2), (x + 6, 6)} - rect(x + 5, 2, x + 6, 3))
        out.append(P(fill(pool, -1), liquid=pool, fluid=fluid))
    return 32, 9, out


def scenes():
    corners = [P(fill(s, 1)) for s in corner_shapes(2, 2)]
    return {'room': room_scene(), 'corners': (41, 9, corners), 'elevation': elevation_scene(), 'indent': indent_scene(),
            'multilayer': multilayer_scene(), 'cliffs': cliff_scene(), 'liquid': liquid_scene(),
            'materials': (16, 9, [P(fill(rect(2, 2, 6, 4), 1), stairs=[([(3, 4), (4, 4)], 's', 1)]),
                                  P(fill(rect(9, 3, 13, 6), -1), liquid=rect(9, 3, 13, 6), fluid='water')])}


def placements():
    """Every scene placement, for the enumeration: (levels, liquid, cliffs)."""
    return [(p['levels'], p['liquid'], p['cliffs']) for _, (_, _, ps) in scenes().items() for p in ps]


# ─────────────────────────────────────────────────────────────────────────────
# Assembly, by key (the map generator's lookup)
# ─────────────────────────────────────────────────────────────────────────────

class Lookup:
    def __init__(self, keydata):
        self.level, self.cliff, self.int = {}, {}, {}
        for p in keydata['pieces']:
            for k in p['keys']:
                self.int[k] = p['name']
            for k in p['levelKeys']:
                self.level[k] = p['name']
            for k in p['cliffKeys']:
                self.cliff[k] = p['name']
        self.empty = set(keydata['emptyLevelKeys']) | set(keydata['emptyCliffKeys']) | set(keydata['emptyKeys'])

    def cells(self, p):
        """Cell -> piece name for a placement, then its stairs over it. Raises on a key the sheets lack."""
        levels, liquid, cliffs = p['levels'], p['liquid'], p['cliffs']
        out = {}
        for (x, y) in outline.keyed_cells(levels, cliffs):
            if cliffs and outline.near_cliff(cliffs, x, y):
                k, table = outline.cliff_key(levels, liquid, cliffs, x, y), self.cliff
            else:
                k, table = outline.level_key(levels, liquid, x, y), self.level
            if k in table:
                out[(x, y)] = table[k]
            elif k not in self.empty:
                raise ValueError(f'no piece for cell {(x, y)} (key {k})')
        for cells, facing, rows in p['stairs']:
            for i, (x, y) in enumerate(cells):
                if facing == 's':
                    part = 'w' if i == 0 else 'e' if i == len(cells) - 1 else 'mid'
                    out[(x, y)] = f'stair-s-{part}'
                    drop = levels.get((x, y), 0) - levels.get((x, y + 1), 0)
                    for r in range(1, drop // 2 + 1):
                        pit = cliffs.get((x, y + r)) == 'c'
                        out[(x, y + r)] = f'stair-s-{part}-' + (('foot-pit' if pit else 'foot') if r == drop // 2 else 'cont')
                    below = (x, y + max(1, drop // 2 + (0 if drop > 1 else 1)))
                    if drop == 1 and out.get(below) == 'shadow-s':
                        del out[below]       # no shadow line across the stair's foot
                else:
                    part = 'n' if i == 0 else 's' if i == len(cells) - 1 else 'mid'
                    out[(x, y)] = f'stair-{facing}-{part}'
                    front = (x + (1 if facing == 'e' else -1), y)
                    if out.get(front) == 'shadow-e':
                        del out[front]
        return out


def load_room_sheet(material):
    data = json.loads(object_sheet(f'indoor-rooms-{material}').read_text())
    sheet = Image.open(object_sheet_png(f'indoor-rooms-{material}')).convert('RGBA')
    (obj,) = data['objects'].values()
    return {t['name']: sheet.crop((t['position']['x'], t['position']['y'], t['position']['x'] + T, t['position']['y'] + T))
            for t in obj['tiles'].values()}


def liquid_tile(name):
    return Image.open(ground_sheet(name)).convert('RGBA').crop((T, T, 2 * T, 2 * T))


def compose(material, images, lookup, W, H, placements, style_of=lambda i: None):
    """A room W x H in `material`'s wall ring and floor, the placements on it. `images`: {style: {name: arr}}."""
    room = load_room_sheet(material)
    _, _, floor, struct = iwg_mockup.room(W, H, doors=[W // 2])
    im = Image.new('RGBA', (W * T, H * T), (28, 28, 38, 255))
    for (x, y), name in floor.items():
        im.alpha_composite(room[name], (x * T, y * T))
    first = next(iter(images))
    for i, p in enumerate(placements):
        for c in p['liquid']:
            im.alpha_composite(liquid_tile(p['fluid']), (c[0] * T, c[1] * T))
    for i, p in enumerate(placements):
        ims = images[style_of(i) or first]
        for (x, y), name in sorted(lookup.cells(p).items(), key=lambda kv: (kv[0][1], kv[0][0])):
            if 0 <= x < W and 0 <= y < H:
                name = name + '+rail' if p['railed'] and name + '+rail' in ims else name
                im.alpha_composite(Image.fromarray(ims[name], 'RGBA'), (x * T, y * T))
    for (x, y), name in sorted(struct.items(), key=lambda kv: (kv[0][1], kv[0][0])):
        im.alpha_composite(room[name], (x * T, y * T))
    return im


def label(im, text, scale=3):
    im = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    out = Image.new('RGBA', (im.width, im.height + 16), (40, 40, 40, 255))
    out.paste(im, (0, 16))
    ImageDraw.Draw(out).text((4, 2), text.replace('\u2014', '-').encode('latin-1', 'replace').decode('latin-1'), fill=(230, 230, 230, 255))
    return out


def stack(ims, cols=1):
    rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
    w = max(sum(i.width for i in r) for r in rows)
    h = sum(max(i.height for i in r) for r in rows)
    out = Image.new('RGBA', (w, h), (40, 40, 40, 255))
    y = 0
    for r in rows:
        x = 0
        for i in r:
            out.paste(i, (x, y))
            x += i.width
        y += max(i.height for i in r)
    return out


def sheet_preview(images, keydata, s=4, pad=10):
    from stairs import PIECES
    boxes = {}
    for p in keydata['pieces']:
        boxes[p['name']] = p
    names = list(PIECES) + [p['name'] for p in keydata['pieces']]
    cols = 16
    prev = Image.new('RGBA', (cols * (T * s + pad), -(-len(names) // cols) * (T * s + pad + 10)), (60, 60, 60, 255))
    d = ImageDraw.Draw(prev)
    lv_boxes = keydata.get('_boxes', {})
    for i, name in enumerate(names):
        col, row = i % cols, i // cols
        x, y = col * (T * s + pad), row * (T * s + pad + 10)
        bg = Image.new('RGBA', (T, T), (128, 128, 122, 255))
        bg.alpha_composite(Image.fromarray(images[name], 'RGBA'))
        prev.paste(bg.resize((T * s, T * s), Image.NEAREST), (x, y + 10))
        d.text((x, y), name[:12], fill=(230, 230, 230, 255))
        for bx, by, bw, bh in lv_boxes.get(name, ()):
            d.rectangle([x + bx * s, y + 10 + by * s, x + (bx + bw) * s - 1, y + 10 + (by + bh) * s - 1],
                        outline=(60, 120, 255, 255) if by > 0 else (255, 60, 60, 255))
    return prev


def run(by_material, keydata, mats, styles_of, boxes):
    lookup = Lookup(keydata)
    keydata = dict(keydata, _boxes=boxes)
    sc = scenes()
    names = [m['name'] for m in mats]
    OUTPUT.mkdir(exist_ok=True)
    for m in ROOM_MATERIALS:
        if m in by_material:
            W, H, ps = sc['room']
            st = styles_of(m)
            im = compose(m, by_material[m], lookup, W, H, ps, style_of=lambda i: st[1] if i >= 3 and len(st) > 1 else st[0])
            label(im, f'{m} — room: platform + S stair, indent + E stair, sludge pool, void pit (2 rows), cliff bay + stair').save(OUTPUT / f'room-{m}-3x.png')
    base = 'concrete' if 'concrete' in by_material else names[0]
    W, H, ps = sc['cliffs']
    rows = []
    for m in [base] + [x for x in ('mine-rock', 'crypt-stone') if x in by_material and x != base]:
        rp = [dict(p, railed=True) for p in ps]
        rows.append(label(compose(m, by_material[m], lookup, W, H, rp), f'{m} - cliffs, railed ({fence_kind(m)} safety railing)'))
    stack(rows).save(OUTPUT / 'railed-3x.png')
    for scene in ('elevation', 'indent', 'multilayer', 'cliffs', 'liquid'):
        W, H, ps = sc[scene]
        rows = []
        for m in ([base, 'mine-rock'] if scene == 'liquid' and 'mine-rock' in by_material else [base]):
            st = styles_of(m)
            style = 'rough' if scene == 'liquid' and 'rough' in st else st[0]
            rows.append(label(compose(m, by_material[m], lookup, W, H, ps, style_of=lambda i, s=style: s), f'{m} — {scene} ({style})'))
        stack(rows).save(OUTPUT / f'{scene}-3x.png')
    W, H, ps = sc['corners']
    rows = []
    for m in [base] + (['mine-rock'] if 'mine-rock' in by_material and base != 'mine-rock' else []):
        for style in styles_of(m):
            rows.append(label(compose(m, by_material[m], lookup, W, H, ps, style_of=lambda i, s=style: s), f'{m} — {style}'))
    stack(rows).save(OUTPUT / 'corners-3x.png')
    W, H, ps = sc['materials']
    tiles = [label(compose(m, by_material[m], lookup, W, H, ps), m, 2) for m in names]
    stack(tiles, 4).save(OUTPUT / 'materials-3x.png')
    for m in names:
        if m in ROOM_MATERIALS or m == base:
            sheet_preview(by_material[m][styles_of(m)[0]], keydata).save(OUTPUT / f'sheet-{m}-4x.png')
