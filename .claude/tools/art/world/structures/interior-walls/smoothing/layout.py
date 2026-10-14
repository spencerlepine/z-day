"""
A committed room's layout, independent of how it was skinned.

Reads `src/assets/maps/<id>.json` and collapses every wall gid to its TEMPLATE piece name (decor, weathered twins and wall
shapes all collapse to the base piece), so the layout, and its hash, are the same however the room's skin rolled. The map
generator computes the same hash from the template gids before it skins (`lib/nibble-walls.mjs` `layoutHash`); keep the two
in step.
"""
import glob
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
# The game's interior wall sheets (shipped with --ship), in their content/art folder.
WALLS = ROOT / 'content' / 'art' / 'world' / 'indoor' / 'interior-walls'
MAPS = ROOT / 'src' / 'assets' / 'maps'

MASS = ('void_fill', 'mass_', 'face_end')   # the mass-wall family the nibble reshapes
SKIP_PREFIX = ('floor_', 'unused_')


def template_names():
    d = json.load(open(WALLS / 'indoor-rooms.json'))
    return [t['name'] for t in next(iter(d['objects'].values()))['tiles'].values() if not t['name'].startswith(SKIP_PREFIX)]


def base_of(name, bases):
    c = [b for b in bases if name.startswith(b)]
    return max(c, key=len) if c else None


def sheet_tiles(sheet):
    """gid -> piece name for one sheet JSON (by sheet name), or {}."""
    f = WALLS / f'{sheet}.json'
    if not f.exists():
        return {}
    d = json.load(open(f))
    return {t['gid']: t['name'] for t in next(iter(d['objects'].values()))['tiles'].values()}


def material_of(tilesets):
    """The flat material sheet a room's walls are drawn in (a wall shape's `--shape` and `-ext` stripped)."""
    for ts in tilesets:
        nm = ts if isinstance(ts, str) else ts['name']
        if nm.startswith('indoor-rooms-') and not nm.endswith('-ext'):
            return nm[len('indoor-rooms-'):].split('--')[0]
    return None


def load(map_id):
    m = json.load(open(MAPS / f'{map_id}.json'))
    bases = template_names()
    names = {}
    for ts in m['tilesets']:
        nm = ts if isinstance(ts, str) else ts['name']
        if nm.startswith(('indoor-rooms-', 'indoor-wall-extras-', 'indoor-nibble-', 'indoor-bevel-')):
            names.update(sheet_tiles(nm))
    W, H = m['width'], m['height']
    layers = {l['name']: l['data'] for l in m['layers'] if 'data' in l}
    S, B = layers['structures'], layers['ground-base']
    objects = np.array(layers.get('objects', [0] * (W * H)), bool).reshape(H, W)
    piece = np.full((H, W), '', object)
    for i, g in enumerate(S):
        n = names.get(g & 0x0FFFFFFF) if g else None
        if n and not n.startswith(SKIP_PREFIX):
            piece[i // W, i % W] = base_of(n, bases) or ''
    base = np.array(B, bool).reshape(H, W)
    # a baked nibble room carries floor under its carved corners (patches/<id>.json `floorFrom`): that floor was not in the layout
    for ts in m['tilesets']:
        nm = ts if isinstance(ts, str) else ts['name']
        for sheet, suffix in (('indoor-nibble-', ''), ('indoor-bevel-', '.bevel')):
            patch = HERE / 'patches' / f'{map_id}{suffix}.json'
            if nm == f'{sheet}{map_id}' and patch.exists():
                for cell in json.load(open(patch))['floorFrom']:
                    base[int(cell) // W, int(cell) % W] = False
    return dict(id=map_id, W=W, H=H, piece=piece, base=base, objects=objects, material=material_of(m['tilesets']),
                interactables=m.get('interactables', []), spawn=(m.get('spawnX'), m.get('spawnY')))


def layout_hash(room):
    """sha1 of (W, H, per cell: floor under it, template piece name): what `lib/nibble-walls.mjs` hashes before the skin."""
    cells = [[int(room['base'][y, x]), room['piece'][y, x]] for y in range(room['H']) for x in range(room['W'])]
    return hashlib.sha1(json.dumps([room['W'], room['H'], cells], separators=(',', ':')).encode()).hexdigest()


def candidates():
    """Map ids of rooms with mass walls in their committed layout."""
    out = []
    for f in sorted(glob.glob(str(MAPS / '*_room.json'))):
        mid = Path(f).stem
        try:
            room = load(mid)
        except Exception:
            continue
        n = sum(1 for p in room['piece'].flat if p.startswith('mass_'))
        if n and room['material']:
            out.append(mid)
    return out


def is_mass(piece):
    return piece == 'void_fill' or piece.startswith('mass_') or piece.startswith('face_end')
