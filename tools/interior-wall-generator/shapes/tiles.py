"""
Cutting a shaped scene into tiles, and putting tiles back together to prove they join.

A shape is drawn across whole rooms (shapes/shipped.py). Every placement of a template piece, in every floorplan,
must come out the same, or the piece is not a tile of its own. `Harvest` collects each piece's tile and its spill
tiles (the art it paints in the floor cells beside it) from every placement and records any placement that
disagrees. `assemble` then rebuilds a floorplan from the tiles alone, and `verify` compares that with the shaped
scene pixel for pixel: that is the build-time check that every shaped piece meets its neighbours on its profile.
"""
import numpy as np

from shapes.scene import PAD, Scene, base_of
from template import T

SPILL_DIRS = {'s': (0, 1), 'e': (1, 0), 'w': (-1, 0)}


def cell_crop(layer, cx, cy):
    return layer[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]


class Harvest:
    def __init__(self):
        self.tiles = {}    # (piece name, variant) -> RGBA tile
        self.spills = {}   # (piece name, variant, 's'|'e'|'w') -> RGBA tile
        self.conflicts = []

    def put(self, store, key, tile, where):
        old = store.get(key)
        if old is None:
            store[key] = tile.copy()
        elif not np.array_equal(old, tile):
            self.conflicts.append((key, where, int((old != tile).any(-1).sum())))

    def scene(self, name, sc, layer, cells, v=0, keep=lambda x, y: True):
        """Every placement of a base piece in `sc`, shaped (as variant `v`) into `layer`."""
        walls = {pos: n for n, ps in sc.cells_of.items() for pos in ps}
        for (cx, cy), pname in walls.items():
            if pname not in cells or not keep(cx, cy):  # a decor / opening variant: its base piece is harvested instead
                continue
            where = f'{name}@{cx - PAD},{cy - PAD}'
            self.put(self.tiles, (pname, v), cell_crop(layer, cx, cy), where)
            for d, (dx, dy) in SPILL_DIRS.items():
                n = (cx + dx, cy + dy)
                if n in walls:
                    continue
                tile = cell_crop(layer, *n)
                if (tile[..., 3] > 0).any():
                    self.put(self.spills, (pname, v, d), tile, where + d)


def assemble(plan, images, by_name, cells, tiles, spills, pick=lambda name, x, y: 0):
    """The plan's wall layer rebuilt from tiles alone: each wall cell its tile, each free cell beside a wall its
    spill tile. `pick(name, x, y)` chooses the variant of a run piece."""
    sc = Scene(plan, images, by_name, cells)
    layer = np.zeros_like(sc.wall)
    walls = {pos: n for n, ps in sc.cells_of.items() for pos in ps}
    for (cx, cy), pname in walls.items():
        base = base_of(pname, cells)
        v = pick(base, cx - PAD, cy - PAD)
        v = v if (base, v) in tiles else 0
        cell_crop(layer, cx, cy)[:] = tiles[(base, v)] if (base, v) in tiles else cell_crop(sc.wall, cx, cy)
        for d, (dx, dy) in SPILL_DIRS.items():
            n = (cx + dx, cy + dy)
            tile = spills.get((base, v, d))
            if n in walls or tile is None:
                continue
            box = cell_crop(layer, *n)
            if (box[..., 3] > 0).any():
                raise SystemExit(f'spill of {pname} {d} overlaps another spill at {n}')
            box[:] = tile
    return sc, layer


def verify(label, shaped, rebuilt):
    diff = (shaped != rebuilt).any(-1)
    if diff.any():
        ys, xs = np.nonzero(diff)
        raise SystemExit(f'{label}: tiles do not rebuild the shaped plan - {int(diff.sum())} px differ, first at '
                         f'px ({xs[0] - PAD * T},{ys[0] - PAD * T})')


def ring_diff(a, b, axes):
    """Pixels of tile `a` that differ from `b` on the cell edges named in `axes` ('h': left/right columns, 'v': top/bottom rows)."""
    bad = np.zeros(a.shape[:2], bool)
    if 'h' in axes:
        bad[:, [0, T - 1]] = True
    if 'v' in axes:
        bad[[0, T - 1], :] = True
    return int(((a != b).any(-1) & bad).sum())
