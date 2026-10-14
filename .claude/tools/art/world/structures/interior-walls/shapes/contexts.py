"""
Neighbourhoods: which tile a shaped wall piece needs depends on what stands round it.

A wall piece's edge pixels depend on what it joins (a partition meeting a side wall, a pier meeting a band): the
shape reads the silhouette a few pixels past the cell edge. So a shaped sheet holds, for a piece, a DEFAULT tile
(its most common surroundings) and, for the rarer surroundings, extra tiles; a lookup table says which is which.

A surrounding ("context") is the 8 neighbours of the cell. Each is the base name of the wall piece standing there
(suffixed `+` when floor lies under it, as under a pier or partition, but not under a perimeter wall), or `F` for
bare floor, or `V` for void. The map generator computes the same key from its layers, so this module and
`.claude/tools/data/maps/lib/wall-shapes.mjs` must agree on `context_key`.
"""
import glob
import json
from pathlib import Path

from shapes.scene import base_of
from template import ROOT

# The game's interior wall sheets (shipped with --ship), in their content/art folder.
WALLS = ROOT / 'content' / 'art' / 'world' / 'indoor' / 'interior-walls'
MAPS = ROOT / 'src' / 'assets' / 'maps'
NEIGHBOURS = [(-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)]


def token(cell):
    """cell: None (void), 'F' (floor) or (name, floor_under)."""
    if cell is None:
        return 'V'
    if cell == 'F':
        return 'F'
    return cell[0] + ('+' if cell[1] else '')


def context_key(grid, x, y):
    """`piece|t0,t1,...,t7` for the wall cell at (x, y); `grid(x, y)` is the cell kind (see `token`)."""
    name, under = grid(x, y)
    return f"{name}{'+' if under else ''}|" + ','.join(token(grid(x + dx, y + dy)) for dx, dy in NEIGHBOURS)


def plan_grid(plan):
    """The cell grid of a mockup floorplan (w, h, floor, struct)."""
    w, h, floor, struct = plan

    def grid(x, y):
        if (x, y) in struct:
            return (struct[(x, y)], (x, y) in floor)
        return 'F' if (x, y) in floor else None
    return grid, struct


def sheet_names():
    """gid -> piece name for every interior wall sheet (flat, shaped, their ext and extras sheets), by sheet name."""
    out = {}
    for pat in ('indoor-rooms-*.json', 'indoor-wall-extras-*.json'):
        for f in glob.glob(str(WALLS / pat)):
            d = json.load(open(f))
            o = next(iter(d['objects'].values()))
            out[d['name']] = {t['gid']: t['name'] for t in o['tiles'].values()}
    return out


def map_plans(cells):
    """Every interior map's walls as a floorplan: (map id, (w, h, floor, struct)), base piece names only."""
    sheets = sheet_names()
    plans = []
    for f in sorted(glob.glob(str(MAPS / '*_room.json'))):
        m = json.load(open(f))
        layers = {l['name']: l for l in m['layers'] if 'data' in l}
        if 'structures' not in layers:
            continue
        names = {}
        for ts in m['tilesets']:
            nm = ts['name'] if isinstance(ts, dict) else ts
            if nm in sheets:
                names.update(sheets[nm])
        W, H = m['width'], m['height']
        S, B = layers['structures']['data'], layers['ground-base']['data']
        floor, struct = {}, {}
        for y in range(H):
            for x in range(W):
                if B[y * W + x]:
                    floor[(x, y)] = 'floor_plain_b'
                n = names.get(S[y * W + x] & 0x0FFFFFFF)
                if n and not n.startswith(('floor_', 'unused_')):
                    struct[(x, y)] = base_of(n, cells)
        if struct:
            plans.append((Path(f).stem, (W, H, floor, struct)))
    return plans
