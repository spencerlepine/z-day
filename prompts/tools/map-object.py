#!/usr/bin/env python3
"""
map-object.py — place, clear, and inspect multi-tile objects on a map's flat layer array.

Map layers are flat `width * height` arrays, so hand-editing them is impractical.
This resolves an object's tiles from its sheet descriptor and writes the GIDs at the
right indices, refusing to stomp anything already there.

Usage:
  python3 tools/map-object.py show   <map-id> [--from X,Y --to X,Y]
  python3 tools/map-object.py find   <map-id> <object-name> [--pad 1]
  python3 tools/map-object.py place  <map-id> <object-name> <X> <Y> [--layer walls] [--force]
  python3 tools/map-object.py clear  <map-id> <X> <Y> <W> <H> [--layer walls]

Examples:
  python3 tools/map-object.py find  test_map_0_1 tank-green
  python3 tools/map-object.py place test_map_0_1 tank-green 20 34
  python3 tools/map-object.py show  test_map_0_1 --from 16,22 --to 40,42
  python3 tools/map-object.py clear test_map_0_1 20 34 5 6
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
