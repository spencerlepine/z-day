#!/usr/bin/env python3
"""
add-object.py — Add a new world object to misc.png/misc.json from a source image.

Takes a source PNG (typically 128×128 with neon-green backdrop from Gemini),
removes the backdrop, downscales to a tile grid, and appends it to the
game's misc spritesheet.

Usage:
  python3 add-object.py <source-image.png> <object-name> [--cols N] [--rows N]

Examples:
  python3 add-object.py ~/Downloads/truck.png army-truck
  python3 add-object.py ~/Downloads/tank.png tank-green --cols 5 --rows 6
"""
import argparse
import json
import os
import sys
from collections import deque
from PIL import Image

TILE = 16
NEON = (120, 251, 0)
BACKDROP_TOL = 40
FRINGE_GREEN = 150
SOLID_COVERAGE = 20  # % opaque pixels for a tile to block movement

GAME_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SHEET_PNG = os.path.join(GAME_ROOT, 'src/assets/sprites/world/map-tiles/misc.png')
SHEET_JSON = os.path.join(GAME_ROOT, 'src/assets/sprites/world/map-tiles/misc.json')


def is_backdrop(p):
    return all(abs(p[i] - NEON[i]) <= BACKDROP_TOL for i in range(3))


def is_fringe(p):
    return p[1] > FRINGE_GREEN and p[1] > p[0] + 40 and p[1] > p[2] + 80


def key_out_backdrop(path):
    """Remove neon-green backdrop, keep largest blob, return cropped subject."""
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    px = im.load()

    bg = bytearray(w * h)
    q = deque()
    for y in range(h):
        for x in range(w):
            if is_backdrop(px[x, y]):
                bg[y * w + x] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not bg[ny * w + nx] and is_fringe(px[nx, ny]):
                bg[ny * w + nx] = 1
                q.append((nx, ny))

    label = bytearray(w * h)
    best, best_n = [], 0
    for sy in range(h):
        for sx in range(w):
            if bg[sy * w + sx] or label[sy * w + sx]:
                continue
            blob = []
            label[sy * w + sx] = 1
            stack = [(sx, sy)]
            while stack:
                x, y = stack.pop()
                blob.append((x, y))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and not bg[ny * w + nx] and not label[ny * w + nx]:
                        label[ny * w + nx] = 1
                        stack.append((nx, ny))
            if len(blob) > best_n:
                best, best_n = blob, len(blob)

    out = Image.new('RGBA', (w, h))
    op = out.load()
    for x, y in best:
        op[x, y] = px[x, y]

    xs = [p[0] for p in best]
    ys = [p[1] for p in best]
    crop = out.crop((min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    print(f'Subject size: {crop.size[0]}x{crop.size[1]}px')
    return crop


def pick_tile_dims(crop_w, crop_h):
    """Auto-pick tile cols/rows from aspect ratio, max 8 in either dimension."""
    aspect = crop_w / crop_h
    best_score = float('inf')
    best = (4, 4)
    for cols in range(2, 9):
        for rows in range(2, 9):
            score = abs((cols / rows) - aspect)
            if score < best_score:
                best_score = score
                best = (cols, rows)
    return best


def to_tiles(crop, cols, rows):
    """Downscale to an exact tile grid, preserving pixel-art hard edges."""
    cw, ch = crop.size
    cp = crop.load()

    bleed = crop.copy()
    bp = bleed.load()
    for y in range(ch):
        for x in range(cw):
            if cp[x, y][3]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < cw and 0 <= ny < ch and cp[nx, ny][3]:
                    r, g, b, _ = cp[nx, ny]
                    bp[x, y] = (r, g, b, 0)
                    break

    small = bleed.resize((cols * TILE, rows * TILE), Image.LANCZOS)
    sp = small.load()
    for y in range(rows * TILE):
        for x in range(cols * TILE):
            r, g, b, a = sp[x, y]
            sp[x, y] = (r, g, b, 255) if a >= 128 else (0, 0, 0, 0)
    return small


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('source', help='Source PNG image path')
    parser.add_argument('name', help='Object name (e.g. army-truck)')
    parser.add_argument('--cols', type=int, help='Tile columns (auto-detected if omitted)')
    parser.add_argument('--rows', type=int, help='Tile rows (auto-detected if omitted)')
    args = parser.parse_args()

    if not os.path.exists(args.source):
        sys.exit(f'Source not found: {args.source}')

    # Load existing sheet
    if not os.path.exists(SHEET_JSON):
        sys.exit(f'Sheet descriptor not found: {SHEET_JSON}')

    with open(SHEET_JSON) as f:
        desc = json.load(f)

    if args.name in desc.get('objects', {}):
        sys.exit(f'Object "{args.name}" already exists in {SHEET_JSON}')

    # Process source image
    crop = key_out_backdrop(args.source)
    cols = args.cols or pick_tile_dims(crop.size[0], crop.size[1])[0]
    rows = args.rows or pick_tile_dims(crop.size[0], crop.size[1])[1]
    tiles_img = to_tiles(crop, cols, rows)

    # Load existing sheet PNG
    sheet = Image.open(SHEET_PNG).convert('RGBA')
    sheet_cols = desc['size']['x']
    sheet_rows = desc['size']['y']
    firstgid = desc['firstgid']

    # Determine where to append (next available row)
    new_row_off = sheet_rows

    # Widen sheet if new object is wider
    new_sheet_cols = max(sheet_cols, cols)

    # New total rows
    new_sheet_rows = sheet_rows + rows

    # Create new sheet
    new_sheet = Image.new('RGBA', (new_sheet_cols * TILE, new_sheet_rows * TILE), (0, 0, 0, 0))
    new_sheet.paste(sheet, (0, 0))
    new_sheet.paste(tiles_img, (0, new_row_off * TILE))

    # Build tile entries
    sp = new_sheet.load()
    obj_tiles = {}
    for r in range(rows):
        for c in range(cols):
            sx, sy = c * TILE, (new_row_off + r) * TILE
            opaque = sum(1 for y in range(sy, sy + TILE)
                         for x in range(sx, sx + TILE) if sp[x, y][3])
            obj_tiles[f'{args.name}-{c}-{r}'] = {
                'gid': firstgid + (new_row_off + r) * new_sheet_cols + c,
                'position': {'x': sx, 'y': sy},
                'size': {'x': TILE, 'y': TILE},
                'solid': opaque * 100 // (TILE * TILE) >= SOLID_COVERAGE,
            }

    # Update descriptor
    desc['size']['x'] = new_sheet_cols
    desc['size']['y'] = new_sheet_rows
    desc['objects'][args.name] = {
        'position': {'x': 0, 'y': new_row_off},
        'size': {'x': cols, 'y': rows},
        'tiles': obj_tiles,
    }

    # Recalculate GIDs for ALL objects if sheet width changed
    if new_sheet_cols != sheet_cols:
        for obj_name, obj in desc['objects'].items():
            row_off = obj['position']['y']
            obj_cols = obj['size']['x']
            obj_rows = obj['size']['y']
            for r in range(obj_rows):
                for c in range(obj_cols):
                    key = f'{obj_name}-{c}-{r}'
                    if key in obj['tiles']:
                        obj['tiles'][key]['gid'] = firstgid + (row_off + r) * new_sheet_cols + c

    # Save
    new_sheet.save(SHEET_PNG)
    with open(SHEET_JSON, 'w') as f:
        json.dump(desc, f, indent=2)
        f.write('\n')

    # Preview
    preview_path = '/tmp/sheet-preview.png'
    new_sheet.resize((new_sheet.width * 5, new_sheet.height * 5), Image.NEAREST).save(preview_path)

    gids = [t['gid'] for t in obj_tiles.values()]
    solid = sum(1 for t in obj_tiles.values() if t['solid'])
    print(f'Added "{args.name}": {cols}x{rows} tiles, {solid}/{len(gids)} solid, '
          f'gids {min(gids)}-{max(gids)}')
    print(f'Sheet: {new_sheet_cols}x{new_sheet_rows} tiles ({new_sheet.width}x{new_sheet.height}px)')
    print(f'Saved: {SHEET_PNG}')
    print(f'Saved: {SHEET_JSON}')
    print(f'Preview: {preview_path}')


if __name__ == '__main__':
    main()
