"""
Outdoor wall sheets: the grayscale `walls` template re-skinned in every material, with damaged and
overgrown variants. See README.md.

    python3 generate-outdoor-walls.py                 # every material, to output/ only
    python3 generate-outdoor-walls.py brick hedge     # just these (mockups too)
    python3 generate-outdoor-walls.py --ship          # also into content/art-v2/world/outdoor/structures/walls-fence
    python3 generate-outdoor-walls.py --preview-only brick   # quick look: one small grass patch of that
                                                      # material (default: the first), 3x, in output/preview-only/
"""
import copy
import json
import random
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from lumpy import lumpify
from materials import MATERIALS
from paint import Damage, paint
from template import CAP, FILL, HERE, OUTLINE, T, Cell, load_classes, load_pieces

# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(['git', 'rev-parse', '--show-toplevel'], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
# The game's outdoor wall sheets (shipped with --ship), in their art-v2 folder.
WALLS = ROOT / 'content' / 'art-v2' / 'world' / 'outdoor' / 'structures' / 'walls-fence'
sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art'))
from served_paths import ground_sheet  # noqa: E402  (ground sheets by name, via the registry)
OUTPUT = HERE / 'output'
MOCKUPS = OUTPUT / 'mockups'

# Gid ranges: each material owns 1000 gids from its firstgid; its sheet uses BLOCK_SIZE per block.
# Append-only once shipped: a new material takes the next free thousand, a new block goes after the last.
FIRSTGIDS = {'brick': 50001, 'concrete': 51001, 'stone': 52001, 'sandstone': 53001, 'hedge': 54001}
GID_SPAN = 1000

# Blocks, each a full copy of the template's 4x4 layout. (suffix, tier, what is drawn)
BLOCKS = [
    ('', 'intact', 'the intact piece'),
    ('_weathered', 'intact', 'intact, weathered: stains and a chip or two, for breaking up a long run'),
    ('_damaged_1', 'partial', 'cracked'),
    ('_damaged_2', 'partial', 'cracked and chipped'),
    ('_damaged_3', 'partial', 'cracked, a unit knocked out'),
    ('_damaged_4', 'heavy', 'crumbling: ragged top, units knocked out'),
    ('_damaged_5', 'heavy', 'crumbling: ragged top, holes'),
    ('_damaged_6', 'heavy', 'crumbling: deep bites, long cracks'),
    ('_overgrown_1', 'overgrown', 'intact, overgrown'),
    ('_overgrown_2', 'overgrown', 'crumbling and overgrown'),
]
BLOCK_SIZE = 16
SPRAY = (112, 54, 46)


def damage(cell, mat, intact, b, seed):
    """Draws block `b` of a piece from its intact image. Recipes per material family."""
    suffix, tier, _ = BLOCKS[b]
    if b == 0 or cell.blank:
        return intact
    if suffix == '_overgrown_2':
        base = damage(cell, mat, intact, 5, seed)
    else:
        base = intact
    d = Damage(cell, mat, base, seed * 31 + b)
    kind = mat['face']['kind']
    r = d.rng
    if tier == 'overgrown':
        d.overgrow(0.6 if b == 8 else 0.85)
        return d.img
    if kind == 'leaves':
        if suffix == '_weathered':
            d.dead_patch(3)
        elif tier == 'partial':
            d.dead_patch(r.randint(3, 5))
            if b >= 3:
                d.dead_patch(3, bare=True)
            if b == 4:
                d.notch(3, 1)
        else:
            d.notch(r.randint(3, 5), 2)
            if b != 5:
                d.notch(r.randint(2, 4), 2)
            d.dead_patch(r.randint(4, 6), bare=True)
            d.dead_patch(r.randint(4, 6))
        return d.img
    if suffix == '_weathered':
        d.stain(3 if kind == 'panel' else 2)
        if r.random() < 0.5:
            d.chip(2, on=(CAP,))
        return d.img
    if tier == 'partial':
        d.crack(r.randint(4, 6))
        if b >= 3:
            d.chip(r.randint(2, 3), on=(CAP,))
            d.crack(r.randint(3, 5))
        if b == 4:
            if kind == 'panel':
                d.rebar(d.chip(r.randint(4, 6), on=(FILL,)) or set())
            else:
                d.missing_unit()
        if kind == 'panel' and b == 3 and r.random() < 0.3:
            d.spray_x(SPRAY)
        return d.img
    # heavy
    d.notch(r.randint(3, 5), 2)
    if b != 6:
        d.notch(r.randint(2, 4), 2)
    if kind == 'panel':
        d.rebar(d.chip(r.randint(6, 9), on=(FILL,)) or set())
        d.chip(r.randint(3, 5))
    else:
        for _ in range(2 if b == 5 else 1):
            d.missing_unit()
        d.chip(r.randint(3, 5))
    d.crack(r.randint(5, 8))
    if b == 7:
        d.crack(r.randint(5, 8))
    return d.img


def build(mat, classes, pieces):
    """The material's sheet image and every piece's image per block: {(block, index): array}."""
    if mat.get('lumpy'):
        classes = lumpify(classes, mat['lumpy'])
    images = {}
    sheet = np.zeros((len(BLOCKS) * 4 * T, 4 * T, 4), np.uint8)
    for p in pieces:
        cell = Cell(classes[p['cy'] * T:(p['cy'] + 1) * T, p['cx'] * T:(p['cx'] + 1) * T])
        p['cell'] = cell
        intact = paint(cell, mat)
        for b in range(len(BLOCKS)):
            im = damage(cell, mat, intact, b, p['index'] + 1)
            check(cell, intact, im, mat['name'], p['name'], b)
            images[(b, p['index'])] = im
            y0 = (b * 4 + p['cy']) * T
            sheet[y0:y0 + T, p['cx'] * T:(p['cx'] + 1) * T] = im
    return Image.fromarray(sheet, 'RGBA'), images


def check(cell, intact, im, mname, pname, b):
    """Damage stays inside the silhouette and leaves every connecting edge exactly as the intact piece."""
    outside = (cell.c == 0) & (im[..., 3] > 0)
    if outside.any():
        raise SystemExit(f'{mname} {pname} block {b}: draws outside the template silhouette')
    keep = cell.protected(2)
    if (im[keep] != intact[keep]).any():
        raise SystemExit(f'{mname} {pname} block {b}: damage reaches a connecting edge')


def sheet_json(mat, template, obj_name, obj, pieces, firstgid):
    name = f"{template['name']}-{mat['name']}"
    objects = {}
    for b, (suffix, tier, what) in enumerate(BLOCKS):
        tiles = {}
        for p in pieces:
            tile = {
                'name': p['name'] + suffix,
                # The template's description once, on the intact piece; a variant points back at it.
                'description': p['description'] if b == 0 else f"{what.capitalize()} {p['name']}: the block-0 piece's "
                f"silhouette, connecting edges and collider, which its description explains.",
                'gid': firstgid + b * BLOCK_SIZE + p['index'],
                'position': {'x': p['cx'] * T, 'y': (b * 4 + p['cy']) * T},
                'size': {'x': T, 'y': T},
                'solid': copy.deepcopy(p['solid']),
            }
            tiles[f"{name}-{p['cx']}-{b * 4 + p['cy']}"] = tile
        block = (obj_name + suffix) if suffix else obj_name
        objects[block] = {
            'description': f"{obj['description']} {mat['label']}, {what} ({tier}).",
            'position': {'x': 0, 'y': b * 4},
            'size': {'x': 4, 'y': 4},
            'tiles': tiles,
        }
    return {
        'name': name,
        'description': f"{mat['label']} outdoor wall: {mat['summary']}. Generated by .claude/tools/art/world/structures/outdoor-walls from the "
                       f"grayscale `walls` template — never hand-edit. Block k (rows 4k-4k+3) is the template's layout, so "
                       f"firstgid + 16k + (walls gid - {template['firstgid']}) is that piece in block k; block 0 is intact, "
                       f"1 weathered, 2-4 partly damaged, 5-7 heavily damaged, 8-9 overgrown. Every block keeps the "
                       f"template's colliders.\n\n{template['description']}",
        'image': f"/art/world/outdoor/structures/walls-fence/outdoor-walls-{mat['name']}.png",
        'tileWidth': T,
        'tileHeight': T,
        'size': {'x': 4, 'y': 4 * len(BLOCKS)},
        'firstgid': firstgid,
        'objects': objects,
        **({'bulletCanPenetrate': True} if mat.get('bullet_can_penetrate') else {}),
    }


# --- previews ---------------------------------------------------------------------------------------------

def ground_tiles(name):
    sheet = Image.open(ground_sheet(name)).convert('RGBA')
    centre = sheet.crop((T, T, 2 * T, 2 * T))
    variants = [sheet.crop((i * T, 3 * T, (i + 1) * T, 4 * T)) for i in range(4)]
    return centre, variants


def compound(cw, ch, notches, gaps, pad=1):
    """
    A wall compound's cells the way `stampWallCompound` derives them — footprint edge, diagonal elbows
    filled from the courtyard, gaps cut — then pieced by the map generator's own autotiler.
    Returns (width, height, {(x, y): template gid}).
    """
    W, H = cw + 2 * pad, ch + 2 * pad
    fp = [[1] * cw for _ in range(ch)]
    for nw, nh, east, south in notches:
        for lx in range(nw):
            for ly in range(nh):
                fp[ch - 1 - ly if south else ly][cw - 1 - lx if east else lx] = 0
    has = lambda x, y: 0 <= x < cw and 0 <= y < ch and fp[y][x] == 1
    wall, yard = set(), set()
    for x in range(cw):
        for y in range(ch):
            if has(x, y):
                edge = any(not has(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                (wall if edge else yard).add((x, y))
    for x, y in list(wall):
        for dx in (-1, 1):
            for dy in (-1, 1):
                if (x + dx, y + dy) not in wall or (x + dx, y) in wall or (x, y + dy) in wall:
                    continue
                e = (x + dx, y) if (x + dx, y) in yard else (x, y + dy) if (x, y + dy) in yard else None
                if e:
                    yard.discard(e)
                    wall.add(e)
    wall -= set(gaps)
    at = lambda p: (p[1] + pad) * W + p[0] + pad
    req = json.dumps({'width': W, 'height': H, 'wall': [at(p) for p in wall], 'yard': [at(p) for p in yard]})
    out = subprocess.run(['node', str(HERE / 'autotile.mjs')], input=req, stdout=subprocess.PIPE,
                         universal_newlines=True, check=True).stdout
    return W, H, {(int(i) % W, int(i) // W): gid for i, gid in json.loads(out).items()}


# Every corner, every step piece, both band ends (the south gap) and a rail's dead ends (the east gap).
PATCH = dict(cw=14, ch=11, notches=[(1, 1, True, False), (2, 2, False, True), (1, 1, True, True), (2, 2, False, False)],
             gaps=[(6, 10), (7, 10), (13, 5), (13, 6)])
SMALL = dict(cw=9, ch=7, notches=[(1, 1, True, False), (1, 1, False, True)], gaps=[(4, 6), (5, 6)])

# Per-cell block choice in the previews: (cumulative chance, blocks) per level.
LEVELS = {
    'intact': [(1.0, [0, 0, 0, 1])],
    'heavy': [(0.7, [2, 3, 4, 5, 6, 7]), (1.0, [0, 1])],
    'overgrown': [(0.6, [8, 8, 9]), (0.8, [2, 3, 4]), (1.0, [0, 1])],
}


def pick_block(level, rng):
    r = rng.random()
    for chance, blocks in LEVELS[level]:
        if r < chance:
            return rng.choice(blocks)
    return 0


def draw_patch(layout, images, firstgid_template, ground, level, seed=7):
    W, H, gids = layout
    centre, variants = ground_tiles(ground)
    im = Image.new('RGBA', (W * T, H * T))
    rng = random.Random(seed)
    for y in range(H):
        for x in range(W):
            r = rng.random()
            im.paste(variants[int(r * 40) % 4] if r < 0.1 else centre, (x * T, y * T))
    rng = random.Random(seed + 1)
    for (x, y), gid in sorted(gids.items()):
        b = pick_block(level, rng)
        tile = images[(b, gid - firstgid_template)]
        im.alpha_composite(Image.fromarray(tile, 'RGBA'), (x * T, y * T))
    return im


def label(im, text, pad=14):
    out = Image.new('RGBA', (im.width, im.height + pad), (40, 40, 40, 255))
    out.paste(im, (0, pad))
    ImageDraw.Draw(out).text((3, 2), text, fill=(230, 230, 230, 255))
    return out


def grid(rows, gap=6, bg=(40, 40, 40, 255)):
    widths = [max(r[c].width for r in rows if c < len(r)) for c in range(max(len(r) for r in rows))]
    heights = [max(i.height for i in r) for r in rows]
    out = Image.new('RGBA', (sum(widths) + gap * (len(widths) + 1), sum(heights) + gap * (len(rows) + 1)), bg)
    y = gap
    for r, h in zip(rows, heights):
        x = gap
        for c, i in enumerate(r):
            out.paste(i, (x, y))
            x += widths[c] + gap
        y += h + gap
    return out


SHORT = {
    'top_left_wall_corner': 'NW corner', 'top_middle_wall_edge': 'N run', 'top_right_wall_corner': 'NE corner',
    'band_end_west': 'end W', 'middle_left_wall_edge': 'W rail', 'wall_interior': '(interior)',
    'middle_right_wall_edge': 'E rail', 'band_end_east': 'end E', 'bottom_left_wall_corner': 'SW corner',
    'bottom_middle_wall_edge': 'S run', 'bottom_right_wall_corner': 'SE corner', 'unused_2': '(unused)',
    'step_west_to_south': 'step W>S', 'step_west_to_north': 'step W>N', 'step_east_to_south': 'step E>S',
    'step_east_to_north': 'step E>N',
}


def sheet_preview(mat, images, pieces, s=4):
    blocks = []
    for b, (suffix, tier, what) in enumerate(BLOCKS):
        cells = []
        for p in pieces:
            bg = Image.new('RGBA', (T, T), (68, 94, 78, 255))
            bg.alpha_composite(Image.fromarray(images[(b, p['index'])], 'RGBA'))
            big = bg.resize((T * s, T * s), Image.NEAREST)
            d = ImageDraw.Draw(big)
            solid = p['solid']
            boxes = [] if solid is False else [solid] if isinstance(solid, dict) else solid
            for bx in boxes:
                d.rectangle([bx['x'] * s, bx['y'] * s, (bx['x'] + bx['width']) * s - 1, (bx['y'] + bx['height']) * s - 1],
                            outline=(255, 60, 60, 255))
            cells.append(label(big, f"{p['index'] + b * BLOCK_SIZE:>3} {SHORT.get(p['name'], p['name'][:10])}", 12))
        rows = [[cells[r * 4 + c] for c in range(4)] for r in range(4)]
        blocks.append(label(grid(rows, 3), f"block {b}: {(suffix or 'intact').lstrip('_')} ({tier})"))
    return grid([blocks[i:i + 2] for i in range(0, len(blocks), 2)], 10, (60, 60, 60, 255))


def template_images(classes, pieces):
    tpl = np.array(Image.open(HERE / 'template' / f'{T}x{T}-outdoor-walls.png').convert('RGBA'))
    out = {}
    for p in pieces:
        im = tpl[p['cy'] * T:(p['cy'] + 1) * T, p['cx'] * T:(p['cx'] + 1) * T]
        for b in range(len(BLOCKS)):
            out[(b, p['index'])] = im
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    ship = '--ship' in sys.argv
    unknown = set(args) - {m['name'] for m in MATERIALS}
    if unknown:
        raise SystemExit(f'unknown material(s): {sorted(unknown)}')
    mats = [m for m in MATERIALS if not args or m['name'] in args]
    classes = load_classes()
    template, obj_name, obj, pieces = load_pieces()
    tfirst = template['firstgid']
    if '--preview-only' in sys.argv:
        out = OUTPUT / 'preview-only'
        out.mkdir(parents=True, exist_ok=True)
        small = compound(**SMALL)
        for mat in mats[:1] if not args else mats:
            _, images = build(mat, classes, pieces)
            path = out / f"{mat['name']}.png"
            draw_patch(small, images, tfirst, 'grass', 'intact').resize(
                (small[0] * T * 3, small[1] * T * 3), Image.NEAREST).save(path)
            print(f'preview: {path}')
        return
    MOCKUPS.mkdir(parents=True, exist_ok=True)
    big = compound(**PATCH)
    small = compound(**SMALL)
    used = set(big[2].values())
    missing = [p['name'] for p in pieces if p['index'] + tfirst not in used and not Cell(
        classes[p['cy'] * T:(p['cy'] + 1) * T, p['cx'] * T:(p['cx'] + 1) * T]).blank]
    if missing:
        raise SystemExit(f'the preview compound never places {missing}')
    by_mat = {}
    for mat in mats:
        if mat['name'] not in FIRSTGIDS:
            raise SystemExit(f"{mat['name']}: no firstgid in FIRSTGIDS")
        firstgid = FIRSTGIDS[mat['name']]
        if len(BLOCKS) * BLOCK_SIZE > GID_SPAN:
            raise SystemExit('the blocks overflow a material\'s gid span')
        sheet, images = build(mat, classes, pieces)
        data = sheet_json(mat, template, obj_name, obj, pieces, firstgid)
        for dest in [OUTPUT] + ([WALLS] if ship else []):
            sheet.save(dest / f"outdoor-walls-{mat['name']}.png")
            (dest / f"outdoor-walls-{mat['name']}.json").write_text(json.dumps(data, separators=(',', ':')) + '\n')
        by_mat[mat['name']] = images
        sheet_preview(mat, images, pieces).save(MOCKUPS / f"{mat['name']}-sheet-4x.png")
        rows = []
        for level in ('intact', 'heavy', 'overgrown'):
            rows.append([label(draw_patch(big, images, tfirst, g, level).resize(
                (big[0] * T * 3, big[1] * T * 3), Image.NEAREST), f"{mat['label']} - {level} - {g}")
                for g in ('grass', 'dirt', 'gravel', 'sand')])
        grid(rows).save(MOCKUPS / f"{mat['name']}-patch-3x.png")
        print(f"{mat['name']}: gids {firstgid}-{firstgid + len(BLOCKS) * BLOCK_SIZE - 1} ({len(BLOCKS)} blocks)")
    if not args:
        by_mat = {'template': template_images(classes, pieces), **by_mat}
        cols = []
        for name, images in by_mat.items():
            cols.append([label(draw_patch(small, images, tfirst, 'grass', level).resize(
                (small[0] * T * 3, small[1] * T * 3), Image.NEAREST), f'{name} - {level}') for level in ('intact', 'heavy')])
        grid([list(r) for r in zip(*cols)]).save(MOCKUPS / 'compare-3x.png')
    print(f"wrote {OUTPUT}" + (f" and {WALLS}" if ship else '') + f": {', '.join(m['name'] for m in mats)}")


if __name__ == '__main__':
    main()
