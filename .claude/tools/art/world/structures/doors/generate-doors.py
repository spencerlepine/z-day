#!/usr/bin/env python3
"""Door leaves for the door interactables, painted onto the wall art they sit in.

Every door frame is a 16x16 cell: the wall face with a doorway cut into it and a leaf in the gap.
Backgrounds are read from the shipped wall sheets (never hand-edited), so a door matches its walls:
  - indoor-rooms-<material>   the `wall_run_north` piece       -> doors-indoor-<material>-*
  - outdoor-walls-<material>  the `top_middle_wall_edge` piece -> doors-outdoor-<material>-*
  - building-and-door         the template shell's wall face   -> doors-type-<type>-*[-lower-storey]
and a second sheet re-draws every outdoor-building door (`buildings-*-doors`) boarded up.

  python3 generate-doors.py            # preview + sheets into output/
  python3 generate-doors.py --ship     # sheets also into content/art-v2 (doors: world/indoor/interior-doors/, doors-boarded: world/outdoor/structures/building-doors/)
  python3 generate-doors.py --preview-only indoor-drywall   # quick look: closed + open of the frames whose
                                       # name contains that (default: the first door type), 6x, in
                                       # output/preview-only/; writes nothing else
"""
import argparse
import glob
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = subprocess.run(['git', 'rev-parse', '--show-toplevel'], cwd=HERE,
                      capture_output=True, text=True, check=True).stdout.strip()
sys.path.insert(0, os.path.join(ROOT, '.claude', 'tools', 'art'))
from served_paths import object_sheet, object_sheet_png  # noqa: E402  (shipped sheets, by name)
# The interior wall sheets the indoor doors are drawn on: the shipped ones, or --walls-from.
INDOOR_SRC = os.path.join(ROOT, 'content/art-v2/world/indoor/interior-walls')
# Where each door atlas ships (content/art-v2): `doors` (indoor, outdoor-wall and default type doors) with
# the interior doors; `doors-boarded` (built from the buildings' door atlases) with the building doors.
SHIP_DIRS = {'doors': 'world/indoor/interior-doors', 'doors-boarded': 'world/outdoor/structures/building-doors'}
BUILDING_DOORS = os.path.join(ROOT, 'content/art-v2/world/outdoor/structures/building-doors')
OUT = os.path.join(HERE, 'output')
TILE = 16
COLUMNS = 32

# Doorway box (casing outer edge) and the leaf inside it. The wall's cap is rows 0-4; the face starts at row 5.
BX0, BX1, BY0 = 3, 12, 5
LX0, LX1, LY0 = 4, 11, 6
VOID = [(26, 22, 20), (18, 15, 14)]
WHITE = (255, 255, 255)

# Leaf palettes: main, dark, light, trim (casing), hardware.
PAL = {
    'house': dict(main=(176, 138, 96), dark=(120, 88, 58), light=(206, 172, 128), trim=(236, 228, 208), hw=(222, 190, 96)),
    'commercial': dict(main=(126, 134, 142), dark=(78, 84, 92), light=(168, 176, 184), trim=(60, 64, 70), hw=(214, 218, 222)),
    'steel': dict(main=(98, 108, 96), dark=(58, 66, 58), light=(138, 150, 134), trim=(44, 48, 44), hw=(196, 200, 188)),
    'clinical': dict(main=(226, 232, 232), dark=(160, 170, 172), light=(250, 252, 252), trim=(130, 142, 146), hw=(120, 190, 190)),
    'stone': dict(main=(112, 80, 52), dark=(70, 48, 30), light=(148, 110, 74), trim=(140, 136, 128), hw=(40, 38, 36)),
    'mine': dict(main=(124, 96, 62), dark=(76, 56, 34), light=(160, 128, 88), trim=(62, 46, 30), hw=(86, 86, 90)),
    'sewer': dict(main=(112, 84, 62), dark=(70, 50, 38), light=(150, 112, 80), trim=(66, 74, 60), hw=(176, 140, 96)),
    'plank': dict(main=(132, 100, 66), dark=(80, 58, 36), light=(168, 134, 94), trim=(98, 74, 48), hw=(54, 52, 52)),
    'infested': dict(main=(84, 92, 86), dark=(44, 50, 46), light=(118, 128, 120), trim=(40, 36, 44), hw=(160, 60, 80)),
    'vault': dict(main=(110, 114, 120), dark=(60, 64, 70), light=(160, 164, 170), trim=(44, 46, 52), hw=(214, 188, 96)),
    'warehouse': dict(main=(150, 144, 130), dark=(96, 90, 78), light=(190, 184, 168), trim=(74, 70, 62), hw=(200, 160, 60)),
}

# Wall material -> theme. A material's `-ext` sheet shares its base's door.
INDOOR_THEMES = {
    'house': ['drywall', 'drywall-painted', 'wallpaper', 'wallpaper-floral', 'wallpaper-trellis', 'wood-panel', 'wood-panel-dark',
              'log', 'haunted-wallpaper', 'diner-panel'],
    'commercial': ['drywall-commercial', 'cinderblock', 'cinderblock-painted', 'concrete', 'concrete-scorched', 'concrete-shelled',
                   'glass', 'glass-greenhouse', 'corrugated', 'scrap-patchwork'],
    'steel': ['steel', 'bunker-steel', 'bunker-concrete', 'military-block', 'quonset', 'quonset-olive', 'duct-steel', 'cage'],
    'clinical': ['clinical'],
    'stone': ['stone', 'gothic-stone', 'crypt-stone', 'ossuary-bone'],
    'mine': ['mine-rock', 'mine-wet-rock', 'mine-crystal', 'tunnel-rock', 'shored-earth'],
    'sewer': ['sewer-brick', 'sewer-brick-arch'],
    'plank': ['barn-board', 'weathered-plank', 'stud-plywood'],
    'infested': ['bunker-infested'],
}
OUTDOOR_THEMES = {'brick': 'house', 'concrete': 'commercial', 'stone': 'stone', 'sandstone': 'stone', 'hedge': 'plank'}
# door type -> (theme, painter detail)
TYPE_DOORS = {
    'door': ('house', 'panels'),
    'wooden_door': ('plank', 'braced'),
    'metal_door': ('steel', 'seam'),
    'industrial_door': ('commercial', 'keyplate'),
    'vault_door': ('vault', 'wheel'),
    'warehouse_door': ('warehouse', 'rollup'),
    'lab_door': ('clinical', 'hazard'),
}
LOWER_STOREY_TYPES = ['door', 'wooden_door']


def put(img, x, y, c):
    if 0 <= x < TILE and 0 <= y < TILE:
        img[y, x] = (*c, 255)


def rect(img, x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(img, x, y, c)


def outline(img, x0, y0, x1, y1, c):
    for x in range(x0, x1 + 1):
        put(img, x, y0, c)
        put(img, x, y1, c)
    for y in range(y0, y1 + 1):
        put(img, x0, y, c)
        put(img, x1, y, c)


def dark_void(img):
    rect(img, LX0, LY0, LX1, 14, VOID[0])
    rect(img, LX0, 13, LX1, 14, VOID[1])
    rect(img, LX0, 15, LX1, 15, (46, 40, 34))


def leaf_detail(img, theme, detail):
    p = PAL[theme]
    main, dark, light, hw = p['main'], p['dark'], p['light'], p['hw']
    rect(img, LX0, LY0, LX1, 15, main)
    outline(img, LX0, LY0, LX1, 15, dark)
    if theme == 'house' or detail == 'panels':
        for y0, y1 in ((7, 9), (11, 14)):
            outline(img, 5, y0, 10, y1, dark)
            rect(img, 6, y0 + 1, 9, y1 - 1, light)
        put(img, 10, 11, hw)
    elif detail == 'braced' or theme == 'plank':
        for x in (6, 8, 10):
            for y in range(LY0 + 1, 15):
                put(img, x, y, dark)
        rect(img, LX0 + 1, 8, LX1 - 1, 8, dark)
        rect(img, LX0 + 1, 13, LX1 - 1, 13, dark)
        put(img, 9, 11, hw)
        if detail == 'braced':
            for i in range(8):  # a cross board nailed over the planks: the boarded look
                put(img, 4 + i, 7 + i, dark)
                put(img, 4 + i, 6 + i, light)
    elif theme == 'commercial' and detail == 'keyplate':
        rect(img, 6, 7, 9, 9, (88, 110, 124))
        outline(img, 6, 7, 9, 9, dark)
        rect(img, 5, 11, 10, 11, hw)
        rect(img, 9, 12, 10, 14, (220, 190, 70))
        put(img, 9, 13, dark)
    elif theme == 'commercial':
        rect(img, 6, 7, 9, 9, (110, 140, 160))
        outline(img, 6, 7, 9, 9, dark)
        rect(img, 5, 11, 10, 11, hw)
        rect(img, LX0 + 1, 14, LX1 - 1, 14, dark)
    elif theme == 'steel' or detail == 'seam':
        rect(img, LX0 + 1, 10, LX1 - 1, 10, dark)
        for x, y in ((5, 7), (10, 7), (5, 14), (10, 14), (5, 12), (10, 12)):
            put(img, x, y, light)
        rect(img, 9, 11, 10, 11, hw)
        if detail == 'seam':
            rect(img, 6, 7, 9, 8, light)
    elif theme == 'vault':
        outline(img, 5, 7, 10, 14, dark)
        rect(img, 6, 8, 9, 13, light)
        rect(img, 7, 9, 8, 12, hw)
        rect(img, 5, 10, 10, 10, dark)
        rect(img, 7, 7, 8, 14, dark)
        rect(img, 7, 10, 8, 11, hw)
        for x, y in ((5, 7), (10, 7), (5, 14), (10, 14)):
            put(img, x, y, hw)
    elif theme == 'warehouse':
        for y in range(7, 15, 2):
            rect(img, LX0 + 1, y, LX1 - 1, y, dark)
        rect(img, 7, 14, 8, 14, hw)
        rect(img, LX0 + 1, 6, LX1 - 1, 6, light)
    elif theme == 'clinical':
        rect(img, 6, 7, 9, 9, (130, 190, 196))
        outline(img, 6, 7, 9, 9, dark)
        rect(img, LX0 + 1, 14, LX1 - 1, 14, dark)
        put(img, 10, 11, hw)
        if detail == 'hazard':
            for i, x in enumerate(range(5, 11)):
                rect(img, x, 11, x, 12, (232, 196, 40) if i % 2 == 0 else (40, 36, 34))
    elif theme == 'stone':
        for x in (LX0, LX1):
            put(img, x, LY0, p['trim'])
        for y in (8, 12):
            rect(img, LX0 + 1, y, LX1 - 1, y, hw)
        rect(img, 7, 6, 8, 6, light)
        put(img, 9, 10, hw)
        put(img, 9, 11, hw)
    elif theme == 'mine':
        for x in (6, 9):
            for y in range(LY0 + 1, 15):
                put(img, x, y, dark)
        for y in (8, 13):
            rect(img, LX0 + 1, y, LX1 - 1, y, hw)
    elif theme == 'sewer':
        rect(img, LX0 + 1, 7, LX1 - 1, 7, dark)
        rect(img, LX0 + 1, 14, LX1 - 1, 14, dark)
        outline(img, 6, 8, 9, 12, hw)
        rect(img, 7, 9, 8, 11, dark)
        for x, y in ((5, 8), (10, 8), (5, 12), (10, 12)):
            put(img, x, y, light)
    elif theme == 'infested':
        rect(img, LX0 + 1, 10, LX1 - 1, 10, dark)
        put(img, 9, 11, light)
        for x, y in ((4, 6), (5, 6), (4, 7), (4, 8), (5, 7), (6, 6), (11, 14), (10, 14), (11, 13), (11, 12)):
            put(img, x, y, hw)
        for x, y in ((6, 7), (4, 9), (10, 13)):
            put(img, x, y, (112, 40, 62))


def draw_door(bg, theme, detail, state, highlight=False):
    """One 16x16 RGBA frame: `bg` with a doorway and its leaf (closed), or the dark gap and the leaf swung back (open)."""
    img = bg.copy()
    p = PAL[theme]
    outline(img, BX0, BY0, BX1, 15, p['trim'])
    rect(img, BX0, 15, BX1, 15, p['trim'])
    if state == 'closed':
        leaf_detail(img, theme, detail)
    else:
        dark_void(img)
        rect(img, LX0, LY0, LX0 + 1, 15, p['dark'])
        rect(img, LX0, LY0, LX0, 15, p['main'])
        put(img, LX0 + 1, 11, p['hw'])
    if highlight:
        outline(img, BX0 - 1, BY0 - 1, BX1 + 1, 15, WHITE)
        for y in range(BY0 - 1, 16):
            put(img, BX0 - 1, y, WHITE)
            put(img, BX1 + 1, y, WHITE)
    return img


def tile_at(sheet, x, y):
    return np.array(sheet.crop((x, y, x + TILE, y + TILE)).convert('RGBA'))


def named_tile(json_path, png_path, name):
    data = json.load(open(json_path))
    for obj in data['objects'].values():
        for t in obj.get('tiles', {}).values():
            if t['name'] == name:
                return tile_at(Image.open(png_path), t['position']['x'], t['position']['y'])
    return None


def shell_background(storey):
    """The template shell's wall face: its four wall rows (roof-edge strip, or plain wall for a lower storey) over a flat face."""
    sheet = Image.open(object_sheet_png('building-and-door')).convert('RGBA')
    cell = tile_at(sheet, 16, 64) if storey else tile_at(sheet, 0, 48)
    bg = cell.copy()
    face = tuple(cell[8, 15][:3])
    rect(bg, 0, 4, 15, 15, face)
    return bg


def pack(frames):
    rows = -(-len(frames) // COLUMNS)
    sheet = np.zeros((rows * TILE, COLUMNS * TILE, 4), dtype=np.uint8)
    meta = {}
    for i, (name, img) in enumerate(frames):
        x, y = (i % COLUMNS) * TILE, (i // COLUMNS) * TILE
        sheet[y:y + TILE, x:x + TILE] = img
        meta[name] = {'x': x, 'y': y, 'w': TILE, 'h': TILE}
    return sheet, meta


def add_triple(frames, prefix, bg, theme, detail):
    for state in ('closed', 'open'):
        frames.append((f'{prefix}-{state}', draw_door(bg, theme, detail, state)))
    frames.append((f'{prefix}-highlight', draw_door(bg, theme, detail, 'closed', highlight=True)))


def build_doors():
    frames = []
    for t, (theme, detail) in TYPE_DOORS.items():
        add_triple(frames, f'doors-type-{t}', shell_background(False), theme, detail)
    for t in LOWER_STOREY_TYPES:
        theme, detail = TYPE_DOORS[t]
        for state in ('closed', 'open'):
            frames.append((f'doors-type-{t}-{state}-lower-storey', draw_door(shell_background(True), theme, detail, state)))
    skipped = []
    for theme, materials in INDOOR_THEMES.items():
        for m in materials:
            bg = named_tile(os.path.join(INDOOR_SRC, f'indoor-rooms-{m}.json'), os.path.join(INDOOR_SRC, f'indoor-rooms-{m}.png'), 'wall_run_north')
            if bg is None:
                skipped.append(m)
                continue
            add_triple(frames, f'doors-indoor-{m}', bg, theme, 'plain')
            # A shaped room (interior-wall-generator shapes) draws its door in its own shaped wall: one set per shape sheet.
            for jpath in sorted(glob.glob(os.path.join(INDOOR_SRC, f'indoor-rooms-{m}--*.json'))):
                shape = os.path.basename(jpath)[len(f'indoor-rooms-{m}--'):-len('.json')]
                if shape.endswith('-ext'):
                    continue
                sbg = named_tile(jpath, os.path.join(INDOOR_SRC, f'indoor-rooms-{m}--{shape}.png'), 'wall_run_north')
                if sbg is not None:
                    add_triple(frames, f'doors-indoor-{m}--{shape}', sbg, theme, 'plain')
    for m, theme in OUTDOOR_THEMES.items():
        bg = named_tile(str(object_sheet(f'outdoor-walls-{m}')), str(object_sheet_png(f'outdoor-walls-{m}')), 'top_middle_wall_edge')
        if bg is None:
            skipped.append(f'outdoor-{m}')
            continue
        add_triple(frames, f'doors-outdoor-{m}', bg, theme, 'plain')
    if skipped:
        print(f'  skipped (no wall piece): {", ".join(skipped)}')
    return frames


PLANK_COL = [(112, 82, 50), (150, 114, 74), (54, 38, 24)]


def board_up(frame, state):
    """Nail two planks across an outdoor-building door frame (closed / highlight) or leave their broken stubs (open)."""
    img = frame.copy()
    main, light, dark = PLANK_COL
    for y0 in (6, 11):
        if state == 'open':
            for xs in ((1, 3), (12, 14)):
                rect(img, xs[0], y0, xs[1], y0 + 1, main)
                rect(img, xs[0], y0, xs[1], y0, light)
            continue
        rect(img, 1, y0, 14, y0 + 1, main)
        rect(img, 1, y0, 14, y0, light)
        rect(img, 1, y0 + 2, 14, y0 + 2, dark)
        for x in (2, 13):
            put(img, x, y0 + 1, dark)
    return img


def build_boarded():
    frames = []
    for jpath in sorted(glob.glob(os.path.join(BUILDING_DOORS, 'buildings-*-doors.json'))):
        data = json.load(open(jpath))
        sheet = Image.open(os.path.join(BUILDING_DOORS, os.path.basename(data['image']))).convert('RGBA')
        for name, f in data['frames'].items():
            state = name.rsplit('-', 1)[-1]
            if not name.endswith(('door-closed', 'door-open', 'door-highlight')):
                continue
            frames.append((f'{name}-boarded', board_up(tile_at(sheet, f['x'], f['y']), 'open' if state == 'open' else 'closed')))
    return frames


def write(name, frames, description, ship):
    sheet, meta = pack(frames)
    h, w = sheet.shape[:2]
    doc = {
        'name': name,
        'description': description,
        'image': f'/art/{SHIP_DIRS[name]}/{name}.png',
        'size': {'w': w, 'h': h},
        'frames': meta,
    }
    for d in [OUT] + ([os.path.join(ROOT, 'content/art-v2', SHIP_DIRS[name])] if ship else []):
        os.makedirs(d, exist_ok=True)
        Image.fromarray(sheet).save(os.path.join(d, f'{name}.png'))
        with open(os.path.join(d, f'{name}.json'), 'w') as fh:
            json.dump(doc, fh, indent=2)
            fh.write('\n')
    print(f'  {name}: {len(frames)} frames, {w}x{h}')
    return sheet


def preview(frames, path=None):
    keep = [(n, i) for n, i in frames if n.endswith('-closed') or n.endswith('-open')]
    cols = min(12, len(keep))
    rows = -(-len(keep) // cols)
    sheet = np.zeros((rows * TILE, cols * TILE, 4), dtype=np.uint8)
    sheet[:] = (40, 40, 40, 255)
    for i, (_, img) in enumerate(keep):
        sheet[(i // cols) * TILE:(i // cols + 1) * TILE, (i % cols) * TILE:(i % cols + 1) * TILE] = img
    im = Image.fromarray(sheet)
    im.resize((im.width * 6, im.height * 6), Image.NEAREST).save(path or os.path.join(OUT, 'preview-6x.png'))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--ship', action='store_true', help='also write the sheets into content/art-v2')
    ap.add_argument('--preview-only', nargs='?', const='', metavar='MATCH',
                    help='quick look: closed + open of the frames whose name contains MATCH (default: the first door '
                         'type), 6x, in output/preview-only/; writes nothing else')
    ap.add_argument('--walls-from', help='read the indoor wall sheets from this folder (e.g. interior-wall-generator/output) instead of the shipped ones')
    args = ap.parse_args()
    global INDOOR_SRC
    if args.walls_from:
        INDOOR_SRC = os.path.abspath(args.walls_from)
    os.makedirs(OUT, exist_ok=True)
    doors = build_doors()
    if args.preview_only is not None:
        match = args.preview_only or doors[0][0].rsplit('-', 1)[0]
        keep = [(n, i) for n, i in doors if match in n][:12]
        if not keep:
            sys.exit(f'no door frame name contains {match!r}')
        path = os.path.join(OUT, 'preview-only', f'{match}.png')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        preview(keep, path)
        print(f'preview: {path}')
        return
    write('doors', doors, 'Door interactable frames, each a south-facing doorway with its leaf cut into the wall art it sits in: doors-type-<type> (the registry defaults, on the template building shell, plus -lower-storey), doors-indoor-<material> (per interior wall material) and doors-outdoor-<material> (district links in an outdoor wall ring), each closed / open / highlight. Generated by .claude/tools/art/world/structures/doors - never hand-edit.', args.ship)
    preview(doors)
    boarded = build_boarded()
    write('doors-boarded', boarded, 'Every outdoor-building door frame (buildings-*-doors) boarded up with planks, named <frame>-boarded: a boarded wooden_door on a building that otherwise draws an intact door. Generated by .claude/tools/art/world/structures/doors - never hand-edit.', args.ship)


if __name__ == '__main__':
    sys.exit(main())
