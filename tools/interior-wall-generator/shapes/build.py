"""
Turning a shape into tiles: the default tile of every wall piece, extra tiles for the surroundings that change it,
interchangeable variants of the run pieces, and the spill tiles each piece paints in the floor beside it.

`layout()` works out which tiles exist and which context/variant/spill each is, from one reference material (the
geometry does not depend on colour); `render()` paints that same layout in any material and checks that every
context of a group still comes out identical. `rebuild()` lays a floorplan out from tiles alone, the way the map
generator does, for the build-time seam check.
"""
from collections import Counter

import numpy as np

from shapes.contexts import NEIGHBOURS, context_key, map_plans, plan_grid
from shapes.plans import all_plans
from shapes.scene import PAD, Scene
from shapes.shipped import RUN_PIECES, SHAPES, SPILLS, VARIANTS, VARIED
from shapes.tiles import cell_crop
from template import T

FLOOR = 'floor_plain_b'
DIRS = {'s': (0, 1), 'w': (-1, 0), 'e': (1, 0)}  # spill directions, in the order their layers stack
STACK = ('s', 'w', 'e')


def parse_key(key):
    head, toks = key.split('|')
    return head.rstrip('+'), head.endswith('+'), toks.split(',')


def mini_plan(key, force=None):
    """The 3x3 floorplan of a context: its piece in the middle, its 8 neighbours round it."""
    name, under, toks = parse_key(key)
    floor, struct = {}, {(1, 1): name}
    if under:
        floor[(1, 1)] = FLOOR
    for i, ((dx, dy), t) in enumerate(zip(NEIGHBOURS, toks)):
        pos = (1 + dx, 1 + dy)
        t = (force or {}).get(i, t)
        if t == 'V':
            continue
        if t == 'F':
            floor[pos] = FLOOR
        else:
            struct[pos] = t.rstrip('+')
            if t.endswith('+'):
                floor[pos] = FLOOR
    return 3, 3, floor, struct


def with_neighbour(key, d, token):
    """`key` with the neighbour in direction `d` (an (dx, dy)) replaced by `token`."""
    name, under, toks = parse_key(key)
    toks[NEIGHBOURS.index(d)] = token
    return f"{name}{'+' if under else ''}|" + ','.join(toks)


class Shaper:
    """One material's flat pieces, ready to be shaped."""

    def __init__(self, kit):
        self.kit = kit

    def scene(self, plan):
        return Scene(plan, self.kit.images, self.kit.by_name, self.kit.cells)

    def render(self, shape, v, key, force=None):
        """The shaped 3x3 around a context: (scene, layer, owner map)."""
        sc = self.scene(mini_plan(key, force))
        layer, owner = SHAPES[shape](sc, v)
        return sc, layer, owner

    def tile(self, shape, v, key):
        sc, layer, _ = self.render(shape, v, key)
        return cell_crop(layer, 1 + PAD, 1 + PAD).copy()

    def spill(self, shape, v, key, d):
        """What the piece in `key` paints in the cell beside it in direction `d` (that cell made bare floor)."""
        dx, dy = DIRS[d]
        sc, layer, owner = self.render(shape, v, with_neighbour(key, (dx, dy), 'F'))
        cx, cy = 1 + PAD + dx, 1 + PAD + dy
        out = np.zeros((T, T, 4), np.uint8)
        mine = cell_crop(owner, cx, cy) == (1 + PAD) * 4096 + (1 + PAD)
        src = cell_crop(layer, cx, cy)
        out[mine] = src[mine]
        return out if (out[..., 3] > 0).any() else None


def census(cells):
    """How often each context occurs across every interior map and floorplan: (Counter, plans by name)."""
    counts = Counter()
    plans = dict(all_plans())
    plans.update(dict(map_plans(cells)))
    for name, plan in plans.items():
        grid, struct = plan_grid(plan)
        for (x, y) in struct:
            counts[context_key(grid, x, y)] += 1
    return counts, plans


def layout(shaper, shape, cells):
    """Which tiles a shape has, from the reference material `shaper`: defaults, context tiles, variants, spills."""
    counts, plans = census(cells)
    by_piece = {}
    for key, n in counts.items():
        by_piece.setdefault(parse_key(key)[0], []).append((n, key))
    default = {p: max(ks)[1] for p, ks in by_piece.items()}
    default_tile = {p: shaper.tile(shape, 0, k) for p, k in default.items()}
    extras, seen, ctx = [], {}, {}
    for key in sorted(counts):
        p = parse_key(key)[0]
        t = shaper.tile(shape, 0, key)
        if np.array_equal(t, default_tile[p]):
            continue
        h = (p, t.tobytes())
        if h not in seen:
            seen[h] = len(extras)
            extras.append(dict(kind='ctx', piece=p, key=key))
        ctx[key] = seen[h]
    variants, spills = {}, {}
    for p, k in default.items():
        if shape in VARIED and p in RUN_PIECES:
            ids = []
            for v in range(1, VARIANTS):
                ids.append(len(extras))
                extras.append(dict(kind='variant', piece=p, key=k, v=v))
            variants[p] = ids
        if shape in SPILLS:
            for v in range(VARIANTS if (shape in VARIED and p in RUN_PIECES) else 1):
                for d in STACK:
                    if shaper.spill(shape, v, k, d) is not None:
                        spills[f'{p}:{v}:{d}'] = len(extras)
                        extras.append(dict(kind='spill', piece=p, key=k, v=v, d=d))
    return dict(shape=shape, default=default, extras=extras, ctx=ctx, variants=variants, spill=spills,
                contexts=len(counts), counts=dict(counts)), plans


def render(shaper, shape, lay):
    """The layout painted in this shaper's material: (default tiles, extra tiles). Checks every context of a group
    renders the same as the group's representative."""
    default = {p: shaper.tile(shape, 0, k) for p, k in lay['default'].items()}
    extra = []
    for e in lay['extras']:
        if e['kind'] == 'spill':
            extra.append(shaper.spill(shape, e['v'], e['key'], e['d']))
        else:
            extra.append(shaper.tile(shape, e.get('v', 0), e['key']))
    for key, i in lay['ctx'].items():
        if not np.array_equal(shaper.tile(shape, 0, key), extra[i]):
            raise SystemExit(f"{shape}: context {key} does not match its group in {shaper.kit.mat['name']}")
    for key in lay['counts']:
        p = parse_key(key)[0]
        if key not in lay['ctx'] and not np.array_equal(shaper.tile(shape, 0, key), default[p]):
            raise SystemExit(f"{shape}: context {key} is not the default of {p} in {shaper.kit.mat['name']}")
    return default, extra


def stack(layers):
    """Spill layers composited the way the shaping paints them: an opaque pixel covers what is below, a shadow
    (partly see-through) only fills where there is nothing."""
    out = np.zeros_like(layers[0])
    for l in layers:
        take = (l[..., 3] == 255) | ((l[..., 3] > 0) & (out[..., 3] == 0))
        out[take] = l[take]
    return out


def rebuild(shaper, plan, lay, default, extra, pick=lambda name, x, y: 0):
    """A floorplan's wall layer built from tiles alone, as the map generator places them."""
    sc = shaper.scene(plan)
    grid, struct = plan_grid(plan)
    w, h, floor, _ = plan
    out = np.zeros_like(sc.wall)
    spills = {}
    for (x, y), name in struct.items():
        key = context_key(grid, x, y)
        i = lay['ctx'].get(key)
        tile = extra[i] if i is not None else default[name]
        v = pick(name, x, y)
        if i is None and v and name in lay['variants']:
            tile = extra[lay['variants'][name][v - 1]]
        cell_crop(out, x + PAD, y + PAD)[:] = tile
        for d in STACK:
            dx, dy = DIRS[d]
            n = (x + dx, y + dy)
            j = lay['spill'].get(f'{name}:{v if i is None else 0}:{d}')
            if j is None or n in struct or n not in floor:
                continue
            spills.setdefault(n, {})[d] = extra[j]
    for (x, y), by_dir in spills.items():
        cell_crop(out, x + PAD, y + PAD)[:] = stack([by_dir[d] for d in STACK if d in by_dir])
    return sc, out


def ring_check(lay, default, extra):
    """Every variant meets any neighbour where its default does: same pixels on the cell edges it joins. A foot piece
    (`face_end`) joins nothing below it: its spill tiles, which belong to the same variant, take over there."""
    bad = []
    both = ('face_fill', 'mass_face_start')
    top_only = ('face_end', 'face_end_alt')
    horizontal = ('wall_run_north', 'wall_run_south', 'mass_cap_north', 'face_fill', 'face_end', 'face_end_alt',
                  'mass_face_start')
    for p, ids in lay['variants'].items():
        mask = np.zeros((T, T), bool)
        if p in horizontal:
            mask[:, [0, T - 1]] = True
        if p in both or p not in horizontal:
            mask[[0, T - 1], :] = True
        if p in top_only:
            mask[0, :] = True
        for i in ids:
            if ((extra[i] != default[p]).any(-1) & mask).any():
                bad.append((p, i))
    return bad
