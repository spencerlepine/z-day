"""
Grayscale outdoor-wall boilerplate: the `walls` template redrawn in the indoor boilerplate's flat
palette (outline, white cap, sage face, grey ground), a sample map pieced by the map generator's own
autotiler, and a keyed preview. Writes to .dev/assets/sprites/outdoor-walls-boilerplate/.

    python3 generate-boilerplate.py
"""
import copy
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

from template import CAP, FILL, HERE, OUTLINE, T, Cell, load_classes, load_pieces

# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(['git', 'rev-parse', '--show-toplevel'], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
OUT = ROOT / '.dev' / 'assets' / 'sprites' / 'outdoor-walls-boilerplate'
SHEET_NAME = 'walls-outdoor-palette'
PNG_NAME = f'{T}x{T}-outdoor-walls-palette.png'

INK = (58, 58, 80)
CAP_TOP = (248, 248, 248)
CAP_LIP = (232, 231, 237)       # the cap's last row before the face: its rounded front edge
FACE = (156, 169, 158)
FACE_SHADE = (140, 149, 148)    # the face's first row, in the cap's shadow
GROUND = (210, 209, 214)
GROUND_FLECK = (191, 190, 196)
PAVING = (232, 231, 237)
GROUT = (210, 209, 214)

# Ground row appended under the template's 4x4: (name, description, painter)
GROUND_TILES = [
    ('ground_plain', 'Outdoor ground, flat grey with a few flecks. The fill outside a compound. Walkable.', 'ground'),
    ('ground_plain_alt', 'Outdoor ground, same grey with its flecks moved, for breaking up a large area. Walkable.', 'ground_alt'),
    ('yard_paving', 'Yard paving, light grey slabs with a grout seam on its north and west edges, so it tiles into a grid. The fill inside a compound. Walkable.', 'paving'),
    ('yard_paving_worn', 'Yard paving with one slab darker, for breaking up a large yard. Walkable.', 'paving_worn'),
]

# '#' wall, '.' yard (inside a compound), ' ' outside. Pieced by autotile.mjs, so this is drawn
# exactly the way a map is: every corner, all four steps, both band ends (the south gate), a rail's
# dead ends (the east gap), and a free-standing band and rail beside it.
LAYOUT = [
    '                       ',
    '    ###########        ',
    '    #.........##  #### ',
    '  ###..........#       ',
    '  #............#       ',
    '  #............#    #  ',
    '  #............     #  ',
    '  #............     #  ',
    '  #............#    #  ',
    '  ###..........#       ',
    '    #.........##       ',
    '    ####  ######       ',
    '                       ',
]

# Key colour per piece, in sheet order (row-major over the 4x5 sheet).
KEY = {
    'top_left_wall_corner': (232, 120, 120), 'top_middle_wall_edge': (170, 100, 100),
    'top_right_wall_corner': (232, 160, 110), 'band_end_west': (130, 220, 230),
    'middle_left_wall_edge': (140, 160, 240), 'middle_right_wall_edge': (240, 200, 130),
    'band_end_east': (90, 150, 220), 'bottom_left_wall_corner': (200, 240, 160),
    'bottom_middle_wall_edge': (150, 200, 120), 'bottom_right_wall_corner': (240, 240, 150),
    'step_west_to_south': (180, 120, 200), 'step_west_to_north': (210, 150, 190),
    'step_east_to_south': (110, 190, 160), 'step_east_to_north': (60, 120, 200),
    'ground_plain': (225, 225, 225), 'ground_plain_alt': (205, 205, 205),
    'yard_paving': (225, 215, 180), 'yard_paving_worn': (205, 190, 150),
}
S = 2  # preview scale


def paint_wall(classes):
    """Template classes to the flat palette, with the two shading rows at the cap's front edge."""
    h, w = classes.shape
    out = np.zeros((h, w, 4), np.uint8)
    below = np.zeros_like(classes)
    below[:-1] = classes[1:]
    above = np.zeros_like(classes)
    above[1:] = classes[:-1]
    for cls, rgb in ((OUTLINE, INK), (CAP, CAP_TOP), (FILL, FACE)):
        out[classes == cls] = (*rgb, 255)
    out[(classes == CAP) & (below == FILL)] = (*CAP_LIP, 255)
    out[(classes == FILL) & (above == CAP)] = (*FACE_SHADE, 255)
    return out


def paint_ground(kind):
    t = np.zeros((T, T, 4), np.uint8)
    if kind.startswith('ground'):
        t[:] = (*GROUND, 255)
        flecks = [(2, 3), (9, 1), (13, 7), (5, 11), (11, 13)] if kind == 'ground' else [(4, 2), (12, 4), (7, 8), (1, 13), (14, 12)]
        for x, y in flecks:
            t[y, x] = t[y, x + 1] = (*GROUND_FLECK, 255)
    else:
        t[:] = (*PAVING, 255)
        if kind == 'paving_worn':
            t[1:8, 9:16] = (*GROUND, 255)
        t[0, :] = t[:, 0] = t[8, :] = (*GROUT, 255)
        t[0:8, 8] = t[8:16, 4] = t[8:16, 12] = (*GROUT, 255)
    return t


def build_sheet():
    classes = load_classes()
    sheet = np.zeros((5 * T, 4 * T, 4), np.uint8)
    sheet[:4 * T] = paint_wall(classes)
    for i, (_, _, kind) in enumerate(GROUND_TILES):
        sheet[4 * T:, i * T:(i + 1) * T] = paint_ground(kind)
    return sheet, classes


def build_json(classes):
    data, obj_name, obj, pieces = load_pieces()
    out = copy.deepcopy(data)
    first = data['firstgid']
    out['name'] = SHEET_NAME
    out['image'] = f'/art/world/outdoor/structures/walls-fence/{PNG_NAME}'
    out['size'] = {'x': 4, 'y': 5}
    out['description'] = (
        "Grayscale boilerplate of the outdoor `walls` autotile — the same 4x4 pieces, layout, gids and colliders, "
        "redrawn in the indoor boilerplate's flat palette, plus a ground row (gids "
        f"{first + 16}-{first + 19}) so a sample map can be drawn from this sheet alone.\n\n"
        "FOUR COLOURS CARRY EVERYTHING. Dark #3A3A50 is outline. White #F8F8F8 is a wall's TOP, its cap, with a "
        "#E8E7ED lip on its last row. Sage #9CA99E is a wall's SOUTH-FACING SIDE, with its first row #8C9594 in the "
        "cap's shadow. Grey is ground: speckled outside a compound, paved inside.\n\n" + data['description'])
    o = out['objects'][obj_name]
    o['size'] = {'x': 4, 'y': 5}
    for i, (name, desc, _) in enumerate(GROUND_TILES):
        o['tiles'][f'{obj_name}-{i}-4'] = {
            'name': name, 'description': desc, 'gid': first + 16 + i,
            'position': {'x': i * T, 'y': 4 * T}, 'size': {'x': T, 'y': T}, 'solid': False}
    return out


def autotile():
    """LAYOUT pieced by the map generator: returns (W, H, {(x, y): gid})."""
    H, W = len(LAYOUT), len(LAYOUT[0])
    wall = [y * W + x for y in range(H) for x in range(W) if LAYOUT[y][x] == '#']
    yard = [y * W + x for y in range(H) for x in range(W) if LAYOUT[y][x] == '.']
    req = json.dumps({'width': W, 'height': H, 'wall': wall, 'yard': yard})
    res = subprocess.run(['node', str(HERE / 'autotile.mjs')], input=req, stdout=subprocess.PIPE,
                         universal_newlines=True, check=True).stdout
    return W, H, {(int(i) % W, int(i) // W): gid for i, gid in json.loads(res).items()}


def build_map(first):
    W, H, walls = autotile()
    ground, structures = [], []
    for y in range(H):
        for x in range(W):
            alt = (x * 7 + y * 13) % 11 == 0
            if LAYOUT[y][x] == '.':
                ground.append(first + 18 + alt)
            else:
                ground.append(first + 16 + alt)
            structures.append(walls.get((x, y), 0))
    empty = [0] * (W * H)
    return {
        'id': 'sample_outdoor_16', 'name': 'Sample Outdoor Walls (16px)',
        'globalPosistion': {'x': 0, 'y': 0}, 'width': W, 'height': H, 'tileSize': T,
        'difficulty': 'safe', 'indoor': False, 'spawnX': 9, 'spawnY': 6, 'tilesets': [SHEET_NAME],
        'layers': [{'name': 'ground-base', 'data': ground}, {'name': 'ground-overlay', 'data': empty},
                   {'name': 'ground-decor', 'data': empty}, {'name': 'objects', 'data': empty},
                   {'name': 'structures', 'data': structures}],
    }


def tile_of(sheet, k):
    cx, cy = k % 4, k // 4
    return Image.fromarray(sheet[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T], 'RGBA')


def glyph(cell, hand):
    """9x9 icon: the piece's path from its centre to each side it connects on, N/S on its stroke column."""
    g = Image.new('RGBA', (9, 9), (*INK, 255))
    px = g.load()
    for x in range(1, 8):
        for y in range(1, 8):
            px[x, y] = (255, 255, 255, 255)
    ink = (*INK, 255)
    col = {None: 4, 'L': 5, 'R': 3}[hand]
    px[col, 4] = ink
    for side, pts in (('N', [(col, y) for y in range(0, 5)]), ('S', [(col, y) for y in range(4, 9)]),
                      ('W', [(x, 4) for x in range(0, col + 1)]), ('E', [(x, 4) for x in range(col, 9)])):
        if cell.connects[side]:
            for p in pts:
                px[p] = ink
    return g


def keyed(base, cells_at, names, cells):
    """`base` (already scaled) with every cell tinted by its piece and stamped with its glyph."""
    im = base.copy()
    for (x, y), k in cells_at.items():
        name = names[k]
        if name not in KEY:
            continue
        tint = Image.new('RGBA', (T * S, T * S), (*KEY[name], 150))
        im.alpha_composite(tint, (x * T * S, y * T * S))
        if k < 16:
            hand = 'L' if 'left' in name or 'west_to' in name else 'R' if 'right' in name or 'east_to' in name else None
            g = glyph(cells[k], hand).resize((9 * S, 9 * S), Image.NEAREST)
            im.alpha_composite(g, (x * T * S + 7, y * T * S + 7))
    return im


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sheet, classes = build_sheet()
    Image.fromarray(sheet, 'RGBA').save(OUT / PNG_NAME)
    sheet_json = build_json(classes)
    (OUT / 'outdoor-walls-palette.json').write_text(json.dumps(sheet_json, indent=2) + '\n')
    first = sheet_json['firstgid']
    sample = build_map(first)
    (OUT / 'sample_outdoor_16.json').write_text(json.dumps(sample, indent=2) + '\n')

    tiles = sorted(next(iter(sheet_json['objects'].values()))['tiles'].values(), key=lambda t: t['gid'])
    names = {t['gid'] - first: t['name'] for t in tiles}
    cells = {k: Cell(classes[(k // 4) * T:(k // 4 + 1) * T, (k % 4) * T:(k % 4 + 1) * T]) for k in range(16)}

    sheet_im = Image.fromarray(sheet, 'RGBA').resize((4 * T * S, 5 * T * S), Image.NEAREST)
    W, H = sample['width'], sample['height']
    map_im = Image.new('RGBA', (W * T, H * T))
    map_cells = {}
    for layer in ('ground-base', 'structures'):
        data = next(l['data'] for l in sample['layers'] if l['name'] == layer)
        for i, gid in enumerate(data):
            if gid:
                map_im.alpha_composite(tile_of(sheet, gid - first), ((i % W) * T, (i // W) * T))
                if layer == 'structures':
                    map_cells[(i % W, i // W)] = gid - first
    map_im = map_im.resize((W * T * S, H * T * S), Image.NEAREST)
    sheet_cells = {(k % 4, k // 4): k for k in range(20)}

    gap = 32
    pw = sheet_im.width + gap + map_im.width
    ph = max(sheet_im.height, map_im.height)
    out = Image.new('RGBA', (pw, 2 * ph + gap), (255, 255, 255, 255))
    out.alpha_composite(sheet_im, (0, 0))
    out.alpha_composite(map_im, (sheet_im.width + gap, 0))
    out.alpha_composite(keyed(sheet_im, sheet_cells, names, cells), (0, ph + gap))
    out.alpha_composite(keyed(map_im, map_cells, names, cells), (sheet_im.width + gap, ph + gap))
    out.save(OUT / 'tilesheet-outdoor-example.png')
    print(f'wrote {OUT}')


if __name__ == '__main__':
    main()
