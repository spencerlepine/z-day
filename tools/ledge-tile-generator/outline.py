"""
Plateau geometry and pieces: the cell-mask OUTLINE, the shape rules, the 5x5 cell KEY, and the
enumeration that cuts rendered plateaus into keyed sheet pieces. The drawing itself is heightfield.py.

- `loops(R)` — the boundary of the cell mask R, as clockwise loops (screen y down) through cell
  corners; `round_corners` turns every corner into a quarter circle of half a cell (`ROUND`), the way
  the ground sheets round theirs. A one-cell stair-step is then a convex and a concave arc sharing the
  step's edge, so a stepped edge meanders in S-curves.
- `problems(R)` — the shape rules a drawable mask obeys; the map generator applies the same ones.
- `cell_key(R, x, y)` — what a cell looks like is a function of the 5x5 mask around it (a wall reaches
  at most a cell into its neighbours, a face hangs one row down), so those 25 bits are the piece's key.
  The map generator computes the same key and finds the piece in the sheet; `merge_strict` asserts that
  one key never draws two ways, so the key can't silently be too small.
- `random_shape` — the family of plateaus the pieces are enumerated from.

Each cell's collider is one plain box (`cell_boxes`) from the top of the cell, so a rock tile never
depth-sorts (TilesetSystem sorts any tile with a box below y 0, which would draw a wall over a player
standing on the plateau) — except a pure north-edge cell, whose box starts a pixel down so a player
behind it is drawn behind it.
"""


import numpy as np

T = 16
KEY_R = 2             # the key window: cells x-2..x+2, y-2..y+2


# ─────────────────────────────────────────────────────────────────────────────
# Shape rules
# ─────────────────────────────────────────────────────────────────────────────

def problems(R):
    """Why mask R can't be drawn (empty if it can). The map generator applies the same rules."""
    out = []
    has = lambda x, y: (x, y) in R
    for (x, y) in R:
        # Every cell in a 2x2 block: no one-cell arms, which have no piece.
        if not any(all(has(x + dx + i, y + dy + j) for i in (0, 1) for j in (0, 1)) for dx in (-1, 0) for dy in (-1, 0)):
            out.append(f'one-cell arm at {(x, y)}')
        # A face hangs 1 cell below the top: the next part of the plateau must be 2+ cells further down.
        if not has(x, y + 1) and has(x, y + 2):
            out.append(f'face sandwiched at {(x, y + 1)}')
        # A run of cliff face is 2+ cells long: a one-cell face between two rounded corners pinches
        # into a blob. (North rims may step by single cells; they meander well.)
        bottom = lambda cx: has(cx, y) and not has(cx, y + 1)
        if bottom(x) and not bottom(x - 1) and not bottom(x + 1):
            out.append(f'one-cell face at {(x, y + 1)}')
    xs = [x for x, _ in R]
    ys = [y for _, y in R]
    for x in range(min(xs) - 1, max(xs) + 1):
        for y in range(min(ys) - 1, max(ys) + 1):
            a, b, c, d = has(x, y), has(x + 1, y), has(x, y + 1), has(x + 1, y + 1)
            if (a and d and not b and not c) or (b and c and not a and not d):
                out.append(f'cells touching only diagonally at {(x, y)}')
    return out


# ─────────────────────────────────────────────────────────────────────────────
# Outline
# ─────────────────────────────────────────────────────────────────────────────

def loops(R):
    """Clockwise (screen y down) boundary loops of R through cell corners, collinear runs merged."""
    nxt = {}
    for (x, y) in R:
        if (x, y - 1) not in R:
            nxt[(x, y)] = (x + 1, y)
        if (x + 1, y) not in R:
            nxt[(x + 1, y)] = (x + 1, y + 1)
        if (x, y + 1) not in R:
            nxt[(x + 1, y + 1)] = (x, y + 1)
        if (x - 1, y) not in R:
            nxt[(x, y + 1)] = (x, y)
    # (A vertex with two outgoing edges is a diagonal-only touch, which `problems` rejects.)
    seen = set()
    out = []
    for start in sorted(nxt):
        if start in seen:
            continue
        loop = []
        v = start
        while v not in seen:
            seen.add(v)
            loop.append(v)
            v = nxt[v]
        out.append(simplify(loop))
    return out


def simplify(loop):
    """Drop repeated and collinear points of a closed loop."""
    pts = []
    for p in loop:
        if not pts or pts[-1] != p:
            pts.append(p)
    while len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    changed = True
    while changed and len(pts) > 2:
        changed = False
        for i in range(len(pts)):
            a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
            if (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) == 0:
                pts.pop(i)
                changed = True
                break
    return pts


def unit(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = max(abs(dx), abs(dy))
    return (dx // n, dy // n), n


ROUND = 8          # corner radius, px: half a cell, so the two arcs of a one-cell step meet
ARC_STEPS = 8      # segments per quarter circle


def round_corners(loop):
    """Replace every corner of a cell-corner loop (in cells) with a quarter circle, in PIXELS."""
    n = len(loop)
    out = []
    for i in range(n):
        a, b, c = loop[i - 1], loop[i], loop[(i + 1) % n]
        (ux, uy), _ = unit(a, b)
        (wx, wy), _ = unit(b, c)
        vx, vy = b[0] * T, b[1] * T
        p = (vx - ux * ROUND, vy - uy * ROUND)          # where the arc leaves the incoming edge
        q = (vx + wx * ROUND, vy + wy * ROUND)          # and joins the outgoing one
        cx, cy = p[0] + wx * ROUND, p[1] + wy * ROUND   # its centre
        a0 = np.arctan2(p[1] - cy, p[0] - cx)
        a1 = np.arctan2(q[1] - cy, q[0] - cx)
        turn = (a1 - a0 + np.pi) % (2 * np.pi) - np.pi  # the quarter turn, either way
        for k in range(ARC_STEPS + 1):
            ang = a0 + turn * k / ARC_STEPS
            out.append((snap(cx + ROUND * np.cos(ang)), snap(cy + ROUND * np.sin(ang))))
    return out


def snap(v):
    """
    A coordinate on the 1/64-px grid. Exactly representable, so a pixel's offset from it is exact
    wherever the plateau sits: without it the arcs' rounding error grew with the world position and a
    pixel on a threshold drew differently in two places, breaking "a key draws one way".
    """
    return round(float(v) * 64) / 64


def is_face(a, b):
    """A segment a->b of a clockwise loop faces south — its outward normal (dy, -dx) points down."""
    return a[0] - b[0] > 1e-9


def dedupe(pts):
    """Drop repeated consecutive points of a closed loop."""
    clean = []
    for p in pts:
        if not clean or abs(p[0] - clean[-1][0]) > 1e-9 or abs(p[1] - clean[-1][1]) > 1e-9:
            clean.append(p)
    if abs(clean[0][0] - clean[-1][0]) < 1e-9 and abs(clean[0][1] - clean[-1][1]) < 1e-9:
        clean.pop()
    return clean


# ─────────────────────────────────────────────────────────────────────────────
# Pieces: colliders, keys, enumeration
# ─────────────────────────────────────────────────────────────────────────────

MIN_SOLID = 24   # px: a cell holding less rock than this (a sliver spilled past a wall) gets no collider


def cell_boxes(solid, behind):
    """
    A cell's collider: ONE box — across the columns its rock covers, from the top of the cell to its
    lowest solid pixel — or none for a sliver. Deliberately plain: a collider needn't follow every
    curve of the rocks, and a box that starts at y 0 is what keeps a ledge tile from depth-sorting.

    The exception is a cell holding nothing but a north edge (all its solid pixels `behind`): its box
    starts a pixel down, which makes the tile WALK-BEHIND (TilesetSystem.getDepthBaseline) — someone on
    the low ground north of the edge is drawn behind it, the edge over their feet, as the raised ground
    would hide them; someone on the top, south of the line, still in front. The 1 px above can't let a
    player through. A cell holding only the tufts such an edge frays past its cell gets a 1 px strip
    at its bottom, for the same reason.
    """
    if solid.sum() < MIN_SOLID:
        if not solid.any() and behind.any():
            # Only the tufts a north edge frays past its cell: a 1 px strip along the bottom, under
            # them, so the tile sorts — someone standing there is behind the tufts — and the strip
            # meets the edge's own box below.
            cols = np.nonzero(behind.any(axis=0))[0]
            return [[int(cols.min()), T - 1, int(cols.max() - cols.min() + 1), 1]]
        return []
    cols = np.nonzero(solid.any(axis=0))[0]
    rows = np.nonzero(solid.any(axis=1))[0]
    y0 = 1 if not (solid & ~behind).any() else 0
    return [[int(cols.min()), y0, int(cols.max() - cols.min() + 1), int(rows.max()) + 1 - y0]]


def cell_key(R, x, y):
    """The 25-bit key of cell (x, y): its 5x5 mask neighbourhood, row-major from (x-2, y-2)."""
    k = 0
    bit = 0
    for dy in range(-KEY_R, KEY_R + 1):
        for dx in range(-KEY_R, KEY_R + 1):
            if (x + dx, y + dy) in R:
                k |= 1 << bit
            bit += 1
    return k


def keyed_cells(R):
    """
    The cells the map generator looks up: every cell within one of the top (a concave corner's fillet
    reaches into the notch cell), and the row below those (the face hangs a cell down).
    """
    near = {(x + dx, y + dy) for (x, y) in R for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    return sorted(near | {(x, y + 1) for (x, y) in near})


# ─────────────────────────────────────────────────────────────────────────────
# The shape family the pieces are enumerated from
# ─────────────────────────────────────────────────────────────────────────────

def rect(x0, y0, x1, y1):
    return {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}


def stair_cut(R, corner, size, x0, y0, x1, y1, tread=None):
    """
    Remove a stair-stepped triangle of `size` cells from one corner of the box x0..x1, y0..y1. A
    south corner's steps are `tread` 2 cells wide (a cliff face is 2+ cells long), a north one's 1.
    """
    tread = tread or (1 if corner in ('nw', 'ne') else 2)
    for i in range(size * tread):
        for j in range(size - i // tread):
            x = x0 + i if corner in ('nw', 'sw') else x1 - i
            y = y0 + j if corner in ('nw', 'ne') else y1 - j
            R.discard((x, y))


def random_shape(rng):
    """One plateau of the family: up to three rectangles, stair-cut corners, notches, steps."""
    R = set()
    for n in range(rng.choice([1, 1, 2, 2, 3])):
        w, h = rng.randint(4, 12), rng.randint(3, 8)
        if not R:
            x0, y0 = 0, 0
        else:
            bx, by = rng.choice(sorted(R))
            x0, y0 = bx - rng.randint(0, w - 1), by - rng.randint(0, h - 1)
        part = rect(x0, y0, x0 + w - 1, y0 + h - 1)
        for corner in ('nw', 'ne', 'sw', 'se'):
            if rng.random() < 0.6:
                stair_cut(part, corner, rng.randint(1, min(w, h) - 1), x0, y0, x0 + w - 1, y0 + h - 1)
        R |= part
    if R and rng.random() < 0.4 and max(x for x, _ in R) - min(x for x, _ in R) >= 8:
        # A notch out of a side, possibly with stair-cut sides.
        xs, ys = [x for x, _ in R], [y for _, y in R]
        nx = rng.randint(min(xs) + 2, max(xs) - 2)
        nw = rng.randint(2, 4)
        if rng.random() < 0.5:
            for x in range(nx, nx + nw):
                for y in range(min(ys), min(ys) + rng.randint(1, 2)):
                    R.discard((x, y))
        else:
            for x in range(nx, nx + nw):
                for y in range(max(ys) - rng.randint(0, 1), max(ys) + 1):
                    R.discard((x, y))
    return R


def valid_shape(rng, tries=200):
    for _ in range(tries):
        R = random_shape(rng)
        if len(R) < 8 or problems(R):
            continue
        return R
    raise RuntimeError('no valid shape')


def shape_found(R, render):
    """
    Render plateau R; its keyed cells as [(cell_key, entry or None)] (None: draws nothing) - a dict of them per edge style when
    the render draws several (`per_style`).
    """
    (x0, y0, w, h), cells, key_of = shape_cut(R)
    return per_style(render(R, x0, y0, w, h), lambda keys, solid, behind: cut_cells(keys, solid, behind, x0, y0, w, h, cells, key_of, 'a plateau'))


def shape_cut(R):
    """What plateau R's render is cut by: the cells it spans (x0, y0, w, h), its keyed cells, and their keys."""
    xs, ys = [x for x, _ in R], [y for _, y in R]
    x0, y0 = min(xs) - 3, min(ys) - 3
    return (x0, y0, max(xs) - x0 + 4, max(ys) - y0 + 5), set(keyed_cells(R)), remember(lambda x, y: cell_key(R, x, y))


def level_cut(levels, cliffs=None):
    """`shape_cut` for a level map: a cell's key is its `level_key`, or near a cliff (is cliff key, key)."""
    xs, ys = [x for x, _ in levels], [y for _, y in levels]
    x0, y0 = min(xs) - 3, min(ys) - 3
    key_of = (lambda x, y: (True, cliff_key(levels, cliffs, x, y)) if near_cliff(cliffs, x, y) else (False, level_key(levels, x, y))) \
        if cliffs is not None else (lambda x, y: level_key(levels, x, y))
    return (x0, y0, max(xs) - x0 + 4, max(ys) - y0 + MAX_RAISE + 6), set(level_keyed_cells(levels)), remember(key_of)


def cut_keys(cut):
    """The keys a render's cut (`shape_cut`, `level_cut`) gives its cells, without rendering: those of `cut_cells`."""
    (x0, y0, w, h), cells, key_of = cut
    return {key_of(x, y) for (x, y) in cells if x0 <= x < x0 + w and y0 <= y < y0 + h}


def remember(f):
    """f(x, y), worked out once per cell."""
    memo = {}
    return lambda x, y: memo[(x, y)] if (x, y) in memo else memo.setdefault((x, y), f(x, y))


def per_style(out, cut):
    """`cut` of a render's arrays; of each edge style's, as a dict, when the render drew several (heightfield.EDGE a tuple)."""
    return {edge: cut(*arrays) for edge, arrays in out.items()} if isinstance(out, dict) else cut(*out)


def cut_cells(keys, solid, behind, x0, y0, w, h, cells, key_of, what):
    """A render cut into its keyed `cells`: [(key_of(x, y), (pixels, boxes) or None)]; fails if it drew outside them."""
    drawn = (keys != None).reshape(h, T, w, T).any(axis=(1, 3))   # noqa: E711 - per pixel
    found = []
    for cy in range(h):
        for cx in range(w):
            x, y = x0 + cx, y0 + cy
            if (x, y) not in cells:
                if drawn[cy, cx]:
                    raise AssertionError(f'{what} drew outside its keyed cells at {(x, y)}')
                continue
            entry = None
            if drawn[cy, cx]:
                at = (slice(cy * T, (cy + 1) * T), slice(cx * T, (cx + 1) * T))
                entry = (tuple(keys[at].flat), tuple(map(tuple, cell_boxes(solid[at], behind[at]))))
            found.append((key_of(x, y), entry))
    return found


def dirt_floor(keys, surface):
    """A hole's floor is dirt: its top-coloured pixels take the dirt ground's colours."""
    for (j, i) in zip(*np.nonzero(surface < 0)):
        k = keys[j, i]
        if k is not None and k[0] == 't':
            keys[j, i] = 'p' + k[1]


def merge_strict(found, pieces, empty, kind=''):
    """Add a map's `shape_found` / `levels_found` cells to (pieces, empty), in order; raises if a key ever draws two ways."""
    for key, entry in found:
        if entry is None:
            if key in pieces:
                raise AssertionError(f'{kind}key {key} draws both nothing and a piece')
            empty.add(key)
            continue
        if key in empty:
            raise AssertionError(f'{kind}key {key} draws both nothing and a piece')
        if key in pieces and pieces[key] != entry:
            raise AssertionError(f'{kind}key {key} draws two ways — the 5x5 key is not enough')
        pieces[key] = entry


# ─────────────────────────────────────────────────────────────────────────────
# Levels: plateaus on plateaus, and holes
# ─────────────────────────────────────────────────────────────────────────────
#
# A LEVEL MAP is {(x, y): level}, every other cell 0: positive for raised ground (up to MAX_RAISE),
# negative for holes, whose floor is dirt. R_k, the cells at level k or above, must each be drawable
# alone (`problems`), and each level must sit INSIDE the one below it — every cell of R_k has all
# eight neighbours in R_k-1 — so the levels make terraces, or, where a level runs on to the row the
# one below hangs its face from, a stacked cliff.

MAX_RAISE = 3
MAX_DEPTH = 2


def level_problems(levels):
    """Why a level map can't be drawn (empty if it can)."""
    out = []
    values = set(levels.values()) | {0}
    lo, hi = min(values), max(values)
    if hi > MAX_RAISE or -lo > MAX_DEPTH:
        out.append(f'levels {lo}..{hi} outside -{MAX_DEPTH}..{MAX_RAISE}')
    at = lambda c: levels.get(c, 0)
    for k, sign in [(k, 1) for k in range(1, hi + 1)] + [(k, -1) for k in range(1, -lo + 1)]:
        if sign > 0:
            R = {c for c in levels if at(c) >= k}
            below = {c for c in levels if at(c) >= k - 1} if k > 1 else None
        else:
            # A hole is the ground round it raised: R_k counts down from the surroundings.
            R = None
            depth_k = {c for c in levels if at(c) <= -k}
            below_holes = {c for c in levels if at(c) <= -(k - 1)} if k > 1 else None
            # The pit of depth k sits inside the hole of depth k-1, on all eight sides.
            if below_holes is not None:
                for (x, y) in depth_k:
                    if any((x + dx, y + dy) not in below_holes for dx in (-1, 0, 1) for dy in (-1, 0, 1)):
                        out.append(f'pit at {(x, y)} not inside the hole round it')
                        break
            if problems(depth_k):
                out.append(f'depth {k}: {problems(depth_k)[0]}')
            continue
        if problems(R):
            out.append(f'level {k}: {problems(R)[0]}')
        if below is not None:
            for (x, y) in R:
                if any((x + dx, y + dy) not in below for dx in (-1, 0, 1) for dy in (-1, 0, 1)):
                    out.append(f'level {k} at {(x, y)} not inside level {k - 1}')
                    break
    return out


def level_key(levels, x, y):
    """
    The level key of cell (x, y): its 5x5 window, row-major from (x-2, y-2), each cell a letter for its
    level counted from the window's lowest — upper case for grass, lower case for a hole's dirt floor.
    Only differences in level change a cell's pixels; whether a surface is grass or dirt changes its colours.
    """
    window = [levels.get((x + dx, y + dy), 0) for dy in range(-KEY_R, KEY_R + 1) for dx in range(-KEY_R, KEY_R + 1)]
    low = min(window)
    return ''.join(chr((ord('a') if v < 0 else ord('A')) + v - low) for v in window)


def level_keyed_cells(levels):
    """The cells a level map draws into: within one of any raised or sunk cell, and up to MAX_RAISE + 1 rows below."""
    near = set()
    for (x, y), v in levels.items():
        if v == 0:
            continue
        for dx in (-1, 0, 1):
            for dy in range(-1, MAX_RAISE + 2):
                near.add((x + dx, y + dy))
    return sorted(near)


def inner(R):
    """The cells of R with all eight neighbours in R — where the next level may stand."""
    return {(x, y) for (x, y) in R if all((x + dx, y + dy) in R for dx in (-1, 0, 1) for dy in (-1, 0, 1))}


def clean(R):
    """Pare a mask down until `problems` has nothing to say: drop arms, one-cell faces, diagonal touches."""
    R = set(R)
    for _ in range(200):
        has = lambda x, y: (x, y) in R
        bad = set()
        for (x, y) in R:
            if not any(all(has(x + dx + i, y + dy + j) for i in (0, 1) for j in (0, 1)) for dx in (-1, 0) for dy in (-1, 0)):
                bad.add((x, y))
            if not has(x, y + 1) and has(x, y + 2):
                bad.add((x, y + 2))
            bottom = lambda cx: has(cx, y) and not has(cx, y + 1)
            if bottom(x) and not bottom(x - 1) and not bottom(x + 1):
                bad.add((x, y))
            for dx in (-1, 1):
                if has(x + dx, y + 1) and not has(x + dx, y) and not has(x, y + 1):
                    bad.add((x, y))
        if not bad:
            return R
        R -= bad
    return R


def random_level_map(rng, tries=200):
    """One level map of the family: a plateau 1-3 high, levels nested (terraces, stacked cliffs) — or as a hole."""
    for _ in range(tries):
        if rng.random() < 0.4:
            # A big base, with room for two levels inside it.
            w, h = rng.randint(10, 18), rng.randint(8, 13)
            base = rect(0, 0, w - 1, h - 1)
            for corner in ('nw', 'ne', 'sw', 'se'):
                if rng.random() < 0.6:
                    stair_cut(base, corner, rng.randint(1, 3), 0, 0, w - 1, h - 1)
            base = clean(base)
            if problems(base):
                continue
        else:
            base = valid_shape(rng)
        levels = {c: 1 for c in base}
        current = base
        for k in range(2, rng.choice([1, 2, 3, 3]) + 1):
            room = inner(current)
            if rng.random() < 0.6 and room:
                # A rectangle of the room, corners maybe stair-cut; else the whole room.
                xs, ys = [x for x, _ in room], [y for _, y in room]
                w = rng.randint(min(3, max(xs) - min(xs) + 1), max(xs) - min(xs) + 1)
                h = rng.randint(min(3, max(ys) - min(ys) + 1), max(ys) - min(ys) + 1)
                x0 = rng.randint(min(xs), max(xs) - w + 1)
                y0 = rng.randint(min(ys), max(ys) - h + 1)
                part = rect(x0, y0, x0 + w - 1, y0 + h - 1)
                for corner in ('nw', 'ne', 'sw', 'se'):
                    if rng.random() < 0.4:
                        stair_cut(part, corner, rng.randint(1, max(1, min(w, h) - 1)), x0, y0, x0 + w - 1, y0 + h - 1)
                part &= room
            else:
                part = set(room)
            part = clean(part)
            if len(part) < 6 or problems(part):
                break
            for c in part:
                levels[c] = k
            current = part
        if rng.random() < 0.35:
            # As a hole, at most MAX_DEPTH deep.
            levels = {c: -min(v, MAX_DEPTH) for c, v in levels.items()}
        if not level_problems(levels):
            return levels
    raise RuntimeError('no valid level map')


# ─────────────────────────────────────────────────────────────────────────────
# Organic holes and plateaus: the way the map generator builds them
# ─────────────────────────────────────────────────────────────────────────────
#
# The map generator takes a smooth noise field, thresholds it per level, snaps each level to aligned
# blocks of 2, 3 or 4 cells, nests each level inside the one below on all eight sides (a pit inside its
# hole: its blocks need every neighbouring block in the hole) and removes blocks touching only
# diagonally. Those shapes have what `random_level_map` lacks: concave corners (ground poking into a
# hole, a hole's edge stepping sideways), staircases with steps a block long, L / U shapes, notches
# and peninsulas. `organic_level_map` builds them the same way, so the keys generalise to its maps.

ORGANIC_BLOCKS = (2, 3, 4, 4, 4, 4)


def value_noise(rng, bw, bh):
    """Smooth noise over a bw x bh block grid: two octaves of smoothstepped lattice noise, each at a random scale and offset."""
    field = [[0.0] * bw for _ in range(bh)]
    for scale, weight in ((rng.uniform(3.0, 6.0), 1.0), (rng.uniform(1.5, 3.0), rng.uniform(0.2, 0.6))):
        gw, gh = int(bw / scale) + 3, int(bh / scale) + 3
        lattice = [[rng.random() for _ in range(gw)] for _ in range(gh)]
        ox, oy = rng.random() * scale, rng.random() * scale
        for by in range(bh):
            for bx in range(bw):
                u, v = (bx + ox) / scale, (by + oy) / scale
                i, j = int(u), int(v)
                fu, fv = u - i, v - j
                fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
                top = lattice[j][i] * (1 - fu) + lattice[j][i + 1] * fu
                bottom = lattice[j + 1][i] * (1 - fu) + lattice[j + 1][i + 1] * fu
                field[by][bx] += weight * (top * (1 - fv) + bottom * fv)
    return field


def drop_diagonals(blocks, allowed, rng):
    """
    Remove blocks touching only diagonally: fill one of the two gap blocks (where `allowed(block)` lets),
    else — or now and then regardless — drop one of the touching blocks.
    """
    blocks = set(blocks)
    for _ in range(60):
        changed = False
        xs, ys = [b[0] for b in blocks], [b[1] for b in blocks]
        if not blocks:
            break
        for bx in range(min(xs) - 1, max(xs) + 1):
            for by in range(min(ys) - 1, max(ys) + 1):
                a, b, c, e = (bx, by) in blocks, (bx + 1, by) in blocks, (bx, by + 1) in blocks, (bx + 1, by + 1) in blocks
                if a and e and not b and not c:
                    gaps, solid = [(bx + 1, by), (bx, by + 1)], [(bx, by), (bx + 1, by + 1)]
                elif b and c and not a and not e:
                    gaps, solid = [(bx, by), (bx + 1, by + 1)], [(bx + 1, by), (bx, by + 1)]
                else:
                    continue
                rng.shuffle(gaps)
                fill = next((g for g in gaps if allowed(g)), None)
                if fill is not None and rng.random() < 0.75:
                    blocks.add(fill)
                else:
                    blocks.discard(rng.choice(solid))
                changed = True
        if not changed:
            return blocks
    return blocks


def organic_level_map(rng, sign=-1, tries=300):
    """
    One level map of the organic family: holes (sign -1, up to MAX_DEPTH deep) or plateaus (sign +1, up
    to MAX_RAISE high) from a noise field snapped to aligned blocks, each level nested in the one below
    and cleaned of diagonal-only touches. Rejected until `level_problems` is empty.
    """
    for _ in range(tries):
        S = rng.choice(ORGANIC_BLOCKS)
        bw, bh = rng.randint(6, 10), rng.randint(5, 9)
        field = value_noise(rng, bw, bh)
        values = sorted(v for row in field for v in row)
        top = 1 + (rng.random() < 0.5 and sign < 0 or rng.random() < 0.6 and sign > 0) * rng.randint(1, MAX_DEPTH if sign < 0 else MAX_RAISE - 1)
        levels = {}
        below = None
        # Each level a higher threshold of the same field (as the map generator's levels are), now and then a field of its own.
        for k in range(1, top + 1):
            if k > 1 and rng.random() < 0.3:
                field = value_noise(rng, bw, bh)
                values = sorted(v for row in field for v in row)
            q = rng.uniform(0.3, 0.65) if k == 1 else rng.uniform(0.35, 0.7)
            cut = values[int(q * (len(values) - 1))]
            blocks = {(bx, by) for by in range(bh) for bx in range(bw) if field[by][bx] > cut}
            # A few boundary blocks flipped, for steps and notches the noise alone is slow to make.
            for _ in range(rng.choice([0, 0, 1, 2, 3])):
                bx, by = rng.randrange(bw), rng.randrange(bh)
                near = [(bx + dx, by + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
                if any((n in blocks) != ((bx, by) in blocks) for n in near):
                    blocks ^= {(bx, by)}
            cells = lambda bs: {(bx * S + i, by * S + j) for bx, by in bs for i in range(S) for j in range(S)}
            if below is None:
                allowed = lambda g: True
            else:
                room = inner(below)
                allowed = lambda g, room=room: all((g[0] * S + i, g[1] * S + j) in room for i in range(S) for j in range(S))
                blocks = {b for b in blocks if allowed(b)}
            blocks = drop_diagonals(blocks, allowed, rng)
            blocks = {b for b in blocks if allowed(b)}
            if not blocks:
                break
            below = cells(blocks)
            for c in below:
                levels[c] = sign * k
        if len(levels) < 2 * S * S or level_problems(levels):
            continue
        return levels
    raise RuntimeError('no valid organic level map')


def levels_found(levels, render_levels):
    """Render a level map; its keyed cells as [(level_key, entry or None)], like `shape_found`."""
    (x0, y0, w, h), cells, key_of = level_cut(levels)

    def cut(keys, solid, behind, surface):
        dirt_floor(keys, surface)
        return cut_cells(keys, solid, behind, x0, y0, w, h, cells, key_of, 'a level map')
    return per_style(render_levels(levels, x0, y0, w, h), cut)


# ─────────────────────────────────────────────────────────────────────────────
# Cliffs: sheer walls that rise several levels at once
# ─────────────────────────────────────────────────────────────────────────────
#
# A level map may mark cells as standing on a CLIFF: `cliffs` {cell: bump}, every cell of the cliff's
# top and of anything built on it, `bump` whether its south face has the heap of rocks at its foot. A
# cliff is drawn as one wall from its base (the level all round it) to its top, its south face as many
# rows tall as the levels it rises (heightfield.cliff_heights). The face hangs up to MAX_CLIFF rows
# below the top, past a 5x5 window, so a cell with a cliff anywhere near it is keyed by `cliff_key`:
# a window CLIFF_UP rows taller upward. Every other cell keeps its `level_key` / `cell_key`.

MAX_CLIFF = 3
CLIFF_UP = MAX_CLIFF + 1    # a cliff key's window reaches this many rows up: a face's last row sees its top's last two


def cliff_groups(levels, cliffs):
    """
    The cliffs of a level map: `cliffs` {cell: bump} marks the cells standing on a cliff (its top and
    anything built on it). Per 4-connected group: (cells, base, top, bump) — the level of the ground
    round it, the level of its top (its lowest cell), and whether its south face has the bump.
    """
    out, seen = [], set()
    for c in sorted(cliffs):
        if c in seen:
            continue
        group, todo = set(), [c]
        while todo:
            x, y = todo.pop()
            if (x, y) in group or (x, y) not in cliffs:
                continue
            group.add((x, y))
            todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
        seen |= group
        ring = {(x + dx, y + dy) for x, y in group for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - group
        out.append((group, min(levels.get(r, 0) for r in ring), min(levels.get(g, 0) for g in group),
                    any(cliffs[g] for g in group)))
    return out


def cliff_window(x, y):
    return [(x + dx, y + dy) for dy in range(-CLIFF_UP, KEY_R + 1) for dx in range(-KEY_R, KEY_R + 1)]


def near_cliff(cliffs, x, y):
    """Whether cell (x, y) is keyed by `cliff_key`: a cliff cell in its window."""
    return any(c in cliffs for c in cliff_window(x, y))


def cliff_key(levels, cliffs, x, y):
    """
    The cliff key of cell (x, y): its window — 5 wide, from CLIFF_UP rows above to 2 below, row-major —
    as `level_key` letters, then ':', then per cell '.' (no cliff), 'c' (a cliff) or 'b' (one with the bump).
    """
    cells = cliff_window(x, y)
    window = [levels.get(c, 0) for c in cells]
    low = min(window)
    return (''.join(chr((ord('a') if v < 0 else ord('A')) + v - low) for v in window) + ':'
            + ''.join('.' if c not in cliffs else 'b' if cliffs[c] else 'c' for c in cells))


def cliff_mode(levels, cliffs):
    """'plain' if the legacy renderer draws the map (every cliff a plain one the old rules allow), else 'composite'."""
    return 'plain' if cliff_plain(levels, cliffs) and not plain_problems(levels, cliffs) else 'composite'


def cliff_problems(levels, cliffs):
    """Why a level map with cliffs can't be drawn (empty if it can)."""
    return [] if cliff_mode(levels, cliffs) == 'plain' else composite_problems(levels, cliffs)


def plain_problems(levels, cliffs):
    """Why a map of plain cliffs breaks the legacy rules (a cliff stands on one base, ground all round it, the whole outline a wall)."""
    out = []
    at = lambda c: levels.get(c, 0)
    flat = dict(levels)
    for g, base, top, bump in cliff_groups(levels, cliffs):
        n = top - base
        where = min(g)
        if not 1 <= n <= MAX_CLIFF:
            out.append(f'cliff at {where} rises {n} levels: 1..{MAX_CLIFF}')
        if base < 0:
            out.append(f'cliff at {where} stands in a hole')
        if bump and n < 2:
            out.append(f'cliff at {where} has a bump but is one row tall')
        if problems(g):
            out.append(f'cliff at {where}: {problems(g)[0]}')
        ring = {(x + dx, y + dy) for x, y in g for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - g
        if any(at(r) != base or r in cliffs for r in ring):
            out.append(f'cliff at {where}: the ground round it is not all one level')
        # The face hangs n rows below every south edge: on its base's ground, clear of the cliff itself.
        for (x, y) in g:
            if (x, y + 1) in g:
                continue
            for k in range(1, n + 1):
                for dx in (-1, 0, 1):
                    c = (x + dx, y + k)
                    if c in g:
                        if dx == 0:
                            out.append(f'cliff at {where}: face sandwiched at {c}')
                    elif at(c) != base or c in cliffs:
                        out.append(f'cliff at {where}: its face at {c} is not on its base')
            # and the ground it stands on runs on a row past its foot before the cliff resumes.
            if (x, y + n + 1) in g:
                out.append(f'cliff at {where}: face sandwiched at {(x, y + n)}')
        # Otherwise the levels follow the usual rules, the cliff counted as one level.
        for c in g:
            flat[c] = levels[c] - (n - 1)
    return out + level_problems(flat)


def random_cliff_map(rng, tries=400):
    """
    One level map with a cliff, of the family the map generator places: a cliff 1-MAX_CLIFF rows tall
    on the ground, with or without the bump — or standing on a slope plateau, or with a slope terrace
    on its top. Returns (levels, cliffs).
    """
    for _ in range(tries):
        kind = rng.choice(['plain', 'plain', 'on-slope', 'terrace'])
        n = rng.choice([1, 2, 2, 3]) if kind == 'plain' else rng.choice([1, 2])
        bump = n >= 2 and rng.random() < 0.5
        levels, base = {}, 0
        if kind == 'on-slope':
            w, h = rng.randint(10, 18), rng.randint(8 + n, 13 + n)
            hill = rect(0, 0, w - 1, h - 1)
            for corner in ('nw', 'ne', 'sw', 'se'):
                if rng.random() < 0.6:
                    stair_cut(hill, corner, rng.randint(1, 3), 0, 0, w - 1, h - 1)
            hill = clean(hill)
            if problems(hill):
                continue
            levels = {c: 1 for c in hill}
            base = 1
            hill_in = inner(hill)
            room = {(x, y) for (x, y) in hill_in if all((x + dx, y + k) in hill_in for dx in (-1, 0, 1) for k in range(n + 1))}
            if not room:
                continue
            xs, ys = [x for x, _ in room], [y for _, y in room]
            cw = rng.randint(min(4, max(xs) - min(xs) + 1), max(xs) - min(xs) + 1)
            ch = rng.randint(min(3, max(ys) - min(ys) + 1), max(ys) - min(ys) + 1)
            cx0, cy0 = rng.randint(min(xs), max(xs) - cw + 1), rng.randint(min(ys), max(ys) - ch + 1)
            cells = rect(cx0, cy0, cx0 + cw - 1, cy0 + ch - 1)
            for corner in ('nw', 'ne', 'sw', 'se'):
                if rng.random() < 0.4:
                    stair_cut(cells, corner, rng.randint(1, max(1, min(cw, ch) - 1)), cx0, cy0, cx0 + cw - 1, cy0 + ch - 1)
            cells = clean(cells & room)
        else:
            cells = valid_shape(rng)
        if len(cells) < 6 or problems(cells):
            continue
        for c in cells:
            levels[c] = base + n
        if kind == 'terrace':
            room = inner(cells)
            if len(room) < 6:
                continue
            part = clean(room if rng.random() < 0.5 else {c for c in room if c[1] <= min(y for _, y in room) + rng.randint(2, 4)})
            if len(part) < 6 or problems(part):
                continue
            for c in part:
                levels[c] = base + n + 1
        cliffs = {c: bump for c in cells}
        if cliff_plain(levels, cliffs) and not plain_problems(levels, cliffs):
            return levels, cliffs
    raise RuntimeError('no valid cliff map')


CLIFF_BLOCKS = (3, 4, 4, 4, 4)


def organic_cliff_map(rng, tries=400):
    """
    One level map the way the map generator builds hills with cliffs (lib/depth `nest`): smooth noise thresholded per level, snapped to
    aligned blocks, each level inside the one below - one block in from its edge (a terrace), or, in a cliff zone (a second noise field),
    running right out to the edge so their walls stack into a cliff - diagonal-only touches removed. Returns (levels, cliffs) with the cliffs
    marked as the generator marks them (`cliff_marks`), rejected until `cliff_problems` is empty.
    """
    for _ in range(tries):
        S = rng.choice(CLIFF_BLOCKS)
        bw, bh = rng.randint(6, 11), rng.randint(5, 9)
        field, zone = value_noise(rng, bw, bh), value_noise(rng, bw, bh)
        fv, zv = sorted(v for r in field for v in r), sorted(v for r in zone for v in r)
        zcut = zv[int(rng.uniform(0.25, 0.6) * (len(zv) - 1))]
        top = rng.choice([2, 3, 3])
        levels, below = {}, None
        for k in range(1, top + 1):
            if k > 1 and rng.random() < 0.5:
                zone = value_noise(rng, bw, bh)    # this level's own cliff zone
                zv = sorted(v for r in zone for v in r)
                zcut = zv[int(rng.uniform(0.15, 0.75) * (len(zv) - 1))]
            cut = fv[int((rng.uniform(0.25, 0.4) if k == 1 else rng.uniform(0.2, 0.5) + 0.1 * k) * (len(fv) - 1))]
            want = {(bx, by) for by in range(bh) for bx in range(bw) if field[by][bx] > cut}
            if below is None:
                blocks = want
                allowed = lambda g: True
            else:
                nb = lambda b: [(b[0] + dx, b[1] + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
                inner = {b for b in want if all(n in below for n in nb(b))}
                flush = {b for b in want if b in below and zone[b[1]][b[0]] > zcut and any(abs(b[0] - i[0]) <= 2 and abs(b[1] - i[1]) <= 2 for i in inner)}
                blocks = inner | flush
                allowed = lambda g, below=below: g in below
                blocks = drop_diagonals(blocks, allowed, rng)
                blocks = {b for b in blocks if allowed(b)}
            if k == 1:
                blocks = drop_diagonals(blocks, allowed, rng)
            if len(blocks) < 3:
                break
            below = blocks
            for bx, by in blocks:
                for i in range(S):
                    for j in range(S):
                        levels[(bx * S + i, by * S + j)] = k
        if len(levels) < 4 * S * S:
            continue
        cliffs = cliff_marks(levels)
        if cliffs and not cliff_problems(levels, cliffs):
            return levels, cliffs
    raise RuntimeError('no valid organic cliff map')


def cliff_found(levels, cliffs, render_levels):
    """Render a level map with cliffs; its keyed cells as [(is cliff key, key, entry or None)] (None: draws nothing), like `shape_found`."""
    (x0, y0, w, h), cells, key_of = level_cut(levels, cliffs)

    def cut(keys, solid, behind, surface):
        dirt_floor(keys, surface)
        return [(near, key, entry) for (near, key), entry in cut_cells(keys, solid, behind, x0, y0, w, h, cells, key_of, 'a cliff map')]
    return per_style(render_levels(levels, x0, y0, w, h, cliffs=cliffs), cut)


def merge_found(found, level_pieces, level_empty, cliff_pieces, cliff_empty, strict=True):
    """
    Add a map's `cliff_found` cells to the pieces. A key that would draw two ways - against the pieces so far, or in the map itself -
    raises (strict), or (not strict) is left out alone: the first drawing of a key stays, the map's other cells are kept.
    Returns True if every cell was kept.
    """
    mine, bad = {}, set()
    for near, key, entry in found:
        pieces, empty = (cliff_pieces, cliff_empty) if near else (level_pieces, level_empty)
        clash = (key in mine and mine[key] != entry) or (entry is None and key in pieces) or (entry is not None and (key in empty or (key in pieces and pieces[key] != entry)))
        if clash:
            if strict:
                raise AssertionError(f'key {key} draws two ways - the key window is not enough')
            bad.add(key)
        mine[key] = entry
    for near, key, entry in found:
        if key in bad:
            continue
        pieces, empty = (cliff_pieces, cliff_empty) if near else (level_pieces, level_empty)
        if entry is None:
            empty.add(key)
        else:
            pieces[key] = entry
    return not bad


# ── Cliffs that meet slopes, step, or differ in height (composite cliffs) ─────
#
# A cliff group (`cliff_groups`) whose outline is all one sheer wall on one base is PLAIN and is drawn as one
# bank (heightfield.cliff_heights). Any other group is COMPOSITE: its outline is a mix of cliff edges (a side
# neighbour 2-3 levels lower; a "kind" is (top level a, foot level b)) and slope edges (one level lower), and
# `heightfield.render_levels` draws the map as an ordinary slope render (every level a slope) with, in the
# cells round each cliff edge (`cliff_zones`), the wall of that kind drawn as a stand-alone cliff.

SIDES = ((1, 0), (-1, 0), (0, 1), (0, -1))


def cliff_marks(levels):
    """The cliffs of a raised level map, as the map generator marks them: for every cell with a side neighbour 2-3
    levels lower (a hole is no foot), all cells of its top - the 4-connected region at its level or above."""
    at = lambda c: levels.get(c, 0)
    uppers = [c for c, v in levels.items() if any(2 <= v - at((c[0] + dx, c[1] + dy)) <= 3 and at((c[0] + dx, c[1] + dy)) >= 0 for dx, dy in SIDES)]
    marks, seen = {}, set()
    for u in sorted(uppers):
        k = levels[u]
        if (k, u) in seen:
            continue
        todo, comp = [u], set()
        while todo:
            c = todo.pop()
            if c in comp or at(c) < k:
                continue
            comp.add(c)
            todo += [(c[0] + dx, c[1] + dy) for dx, dy in SIDES]
        seen |= {(k, c) for c in comp}
        for c in comp:
            marks[c] = True
    return marks


def group_edges(levels, g):
    """The boundary of a cliff group: [(u, (dx, dy), drop)] for each cell u of g with a side neighbour outside it."""
    return [(u, d, levels[u] - levels.get((u[0] + d[0], u[1] + d[1]), 0)) for u in sorted(g) for d in SIDES
            if (u[0] + d[0], u[1] + d[1]) not in g]


def cliff_plain(levels, cliffs):
    """Whether every cliff group is the legacy kind: all its edges drop the cliff's n, all ground round it at its base."""
    for g, base, top, bump in cliff_groups(levels, cliffs):
        ring = {(x + dx, y + dy) for x, y in g for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - g
        if any(levels.get(r, 0) != base or r in cliffs for r in ring) or any(d != top - base for _, _, d in group_edges(levels, g)):
            return False
    return True


def cliff_zones(levels, cliffs):
    """
    For a composite cliff map: (kinds, slope) - kinds = [(a, b, U, bump, core)] per cliff kind in each group (U: the 4-connected
    cells at level >= a holding its edges; core: the cells that are drawn as its wall: each edge cell, the n rows below a
    south edge, the row above a north one), slope = the cells of slope edges (the edge cell, the row above and the rows below it).
    """
    kinds, slope = [], set()
    for g, base, top, bump in cliff_groups(levels, cliffs):
        by = {}
        for u, d, drop in group_edges(levels, g):
            v = (u[0] + d[0], u[1] + d[1])
            if drop >= 2:
                by.setdefault((levels[u], levels.get(v, 0)), []).append((u, d))
            else:
                slope |= {u, v}
                if d == (0, 1):
                    slope |= {(u[0], u[1] + k) for k in range(1, MAX_CLIFF + 1)}
                elif d == (0, -1):
                    slope.add((u[0], u[1] - 1))
        for (a, b), edges in sorted(by.items()):
            seen, comps = set(), []
            for (u, d) in edges:
                if u in seen:
                    continue
                todo, comp = [u], set()
                while todo:
                    c = todo.pop()
                    if c in comp or c not in g or levels[c] < a:
                        continue
                    comp.add(c)
                    todo += [(c[0] + dx, c[1] + dy) for dx, dy in SIDES]
                seen |= comp
                core = set()
                for (u2, d2) in edges:
                    if u2 in comp:
                        core.add(u2)
                        if d2 == (0, 1):
                            core |= {(u2[0], u2[1] + k) for k in range(1, a - b + 1)}
                        elif d2 == (0, -1):
                            core.add((u2[0], u2[1] - 1))
                kinds.append((a, b, comp, any(cliffs[c] for c in comp), core))
    return kinds, slope


def composite_problems(levels, cliffs):
    """
    Why a composite cliff map (see `cliff_zones`) can't be drawn: every group's edges drop 1-3 levels (a cliff
    edge, 2-3, stands on ground, not a hole); a cliff's top is a drawable shape; the n rows of ground under a
    south cliff edge are at its foot level and clear of every cliff; the cells beside them are the cliff itself,
    the foot's ground, or the slope terrace a wall's end meets.
    """
    out = []
    at = lambda c: levels.get(c, 0)
    for g, base, top, bump in cliff_groups(levels, cliffs):
        where = min(g)
        if base < 0:
            out.append(f'cliff at {where} stands in a hole')
        if not 1 <= top - base <= MAX_CLIFF + 1:
            out.append(f'cliff at {where}: {top - base} levels')
        if problems(g):
            out.append(f'cliff at {where}: {problems(g)[0]}')
        for u, d, drop in group_edges(levels, g):
            v = (u[0] + d[0], u[1] + d[1])
            if not 1 <= drop <= MAX_CLIFF:
                out.append(f'cliff at {where}: an edge at {u} drops {drop}')
            if drop >= 2 and at(v) < 0:
                out.append(f'cliff at {where}: its foot at {v} is a hole')
            if drop >= 2 and d == (0, 1):
                a = levels[u]
                for k in range(1, drop + 1):
                    c = (u[0], u[1] + k)
                    if at(c) != a - drop or c in cliffs:
                        out.append(f'cliff at {where}: its face at {c} is not on its foot')
                    for dx in (-1, 1):
                        c = (u[0] + dx, u[1] + k)
                        if c not in g and not 0 <= at(c) <= a - 1:
                            out.append(f'cliff at {where}: its face at {c} is not on its foot')
                if (u[0], u[1] + drop + 1) in g:
                    out.append(f'cliff at {where}: face sandwiched at {(u[0], u[1] + drop)}')
            if drop >= 2 and d != (0, 1):
                # a side or north wall's foot ground is flat ground at its own level, two cells out.
                for k in (1, 2):
                    c = (u[0] + d[0] * k, u[1] + d[1] * k)
                    if c not in g and at(c) != at(v) and at(c) != levels[u] - 1:
                        out.append(f'cliff at {where}: the ground at {c} beside its wall is uneven')
    return out


# The composite test scenes: block art, one char per BLOCK x BLOCK cells, the digit the level (a level flush with the one below it
# makes a cliff: a lone `2` is a 2-level cliff on the ground). Each is its own level map; see generate-ledge-tiles.py `composite_scene`.
COMPOSITE_SCENES = {
    'stepped': ['..2222222222222222..', '..2222222222222222..', '..2222222222222222..', '..2222222222......', '..2222222222......', '..2222222222......'],
    'notched': ['2222222222222', '2222222222222', '2222222222222', '2222..22222222', '2222..2222222'],
    'meets-slope': ['1111111111', '1111111111', '1112222111', '1112222111', '1112222111'],
    'terrace-3': ['.3333333333.', '.3333333333.', '.3333333333.', '.3333333333.'],
    'cliff-on-terrace': ['1111111111', '1222222221', '1222222221', '1233332221', '1111111111'],
    'stacked-steps': ['.11111111111.', '.12222222221.', '.12222222221.', '.12233333221.', '.12233333221.'],
}


def block_map(art, block=4, ox=0, oy=0):
    return {(ox + bx * block + i, oy + by * block + j): int(ch) for by, row in enumerate(art) for bx, ch in enumerate(row) if ch.isdigit()
            for i in range(block) for j in range(block)}


def composite_scene_maps():
    """[(name, levels, cliffs)] of COMPOSITE_SCENES, cliffs marked as the generator marks them."""
    out = []
    for name, art in COMPOSITE_SCENES.items():
        lv = block_map(art)
        out.append((name, lv, cliff_marks(lv)))
    return out
