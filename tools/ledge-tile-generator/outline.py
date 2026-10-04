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
  The map generator computes the same key and finds the piece in the sheet; `add_shape` asserts that
  one key never draws two ways, so the key can't silently be too small.
- `random_shape` — the family of plateaus the pieces are enumerated from.

Each cell's collider is one plain box (`cell_boxes`) from the top of the cell, so a rock tile never
depth-sorts (TilesetSystem sorts any tile with a box below y 0, which would draw a wall over a player
standing on the plateau) — except a pure north-edge cell, whose box starts a pixel down so a player
behind it is drawn behind it.
"""

import random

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


def enumerate_pieces(render, count, seed=1):
    """
    Render `count` random plateaus and collect, per cell key, the cell's pixels and boxes. Returns
    (pieces, empty): pieces = {key: (keys16x16 tuple, boxes)}, empty = set of keys that draw nothing.
    Raises if one key ever draws two different ways — the key would be too small.
    """
    rng = random.Random(seed)
    pieces, empty = {}, set()
    for _ in range(count):
        R = valid_shape(rng)
        add_shape(R, render, pieces, empty)
    return pieces, empty


def add_shape(R, render, pieces, empty):
    xs, ys = [x for x, _ in R], [y for _, y in R]
    x0, y0 = min(xs) - 3, min(ys) - 3
    w, h = max(xs) - x0 + 4, max(ys) - y0 + 5
    keys, solid, behind = render(R, x0, y0, w, h)
    cells = set(keyed_cells(R))
    for cy in range(h):
        for cx in range(w):
            x, y = x0 + cx, y0 + cy
            k16 = keys[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]
            drawn = any(v is not None for v in k16.flat)
            if (x, y) not in cells:
                if drawn:
                    raise AssertionError(f'a plateau drew outside its keyed cells at {(x, y)}')
                continue
            key = cell_key(R, x, y)
            if not drawn:
                if key in pieces:
                    raise AssertionError(f'key {key} draws both nothing and a piece')
                empty.add(key)
                continue
            if key in empty:
                raise AssertionError(f'key {key} draws both nothing and a piece')
            entry = (tuple(k16.flat), tuple(map(tuple, cell_boxes(solid[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T], behind[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]))))
            if key in pieces and pieces[key] != entry:
                raise AssertionError(f'key {key} draws two ways — the 5x5 key is not enough')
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


def add_levels(levels, render_levels, pieces, empty):
    """Render a level map and collect its cells by `level_key` (as `add_shape` does by `cell_key`)."""
    xs, ys = [x for x, _ in levels], [y for _, y in levels]
    x0, y0 = min(xs) - 3, min(ys) - 3
    w, h = max(xs) - x0 + 4, max(ys) - y0 + MAX_RAISE + 6
    keys, solid, behind, surface = render_levels(levels, x0, y0, w, h)
    # A hole's floor is dirt: its top-coloured pixels take the dirt ground's colours.
    for (j, i) in zip(*np.nonzero(surface < 0)):
        k = keys[j, i]
        if k is not None and k[0] == 't':
            keys[j, i] = 'p' + k[1]
    cells = set(level_keyed_cells(levels))
    for cy in range(h):
        for cx in range(w):
            x, y = x0 + cx, y0 + cy
            k16 = keys[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]
            drawn = any(v is not None for v in k16.flat)
            if (x, y) not in cells:
                if drawn:
                    raise AssertionError(f'a level map drew outside its keyed cells at {(x, y)}')
                continue
            key = level_key(levels, x, y)
            if not drawn:
                if key in pieces:
                    raise AssertionError(f'level key {key} draws both nothing and a piece')
                empty.add(key)
                continue
            if key in empty:
                raise AssertionError(f'level key {key} draws both nothing and a piece')
            entry = (tuple(k16.flat), tuple(map(tuple, cell_boxes(solid[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T], behind[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]))))
            if key in pieces and pieces[key] != entry:
                raise AssertionError(f'level key {key} draws two ways — the 5x5 key is not enough')
            pieces[key] = entry


def enumerate_levels(render_levels, count, seed=2):
    """Render `count` random level maps; (pieces, empty) by level key, like `enumerate_pieces`."""
    rng = random.Random(seed)
    pieces, empty = {}, set()
    for _ in range(count):
        add_levels(random_level_map(rng), render_levels, pieces, empty)
    return pieces, empty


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


def cliff_problems(levels, cliffs):
    """Why a level map with cliffs can't be drawn (empty if it can)."""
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
            room = {(x, y) for (x, y) in inner(hill) if all((x + dx, y + k) in inner(hill) for dx in (-1, 0, 1) for k in range(n + 1))}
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
        if not cliff_problems(levels, cliffs):
            return levels, cliffs
    raise RuntimeError('no valid cliff map')


def add_cliffs(levels, cliffs, render_levels, level_pieces, level_empty, cliff_pieces, cliff_empty):
    """
    Render a level map with cliffs and collect its cells: by `cliff_key` near a cliff, by `level_key`
    elsewhere — into the level pieces, so those must draw as every other level map draws them.
    """
    xs, ys = [x for x, _ in levels], [y for _, y in levels]
    x0, y0 = min(xs) - 3, min(ys) - 3
    w, h = max(xs) - x0 + 4, max(ys) - y0 + MAX_RAISE + 6
    keys, solid, behind, surface = render_levels(levels, x0, y0, w, h, cliffs=cliffs)
    for (j, i) in zip(*np.nonzero(surface < 0)):
        k = keys[j, i]
        if k is not None and k[0] == 't':
            keys[j, i] = 'p' + k[1]
    cells = set(level_keyed_cells(levels))
    for cy in range(h):
        for cx in range(w):
            x, y = x0 + cx, y0 + cy
            k16 = keys[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]
            drawn = any(v is not None for v in k16.flat)
            if (x, y) not in cells:
                if drawn:
                    raise AssertionError(f'a cliff map drew outside its keyed cells at {(x, y)}')
                continue
            if near_cliff(cliffs, x, y):
                key, pieces, empty = cliff_key(levels, cliffs, x, y), cliff_pieces, cliff_empty
            else:
                key, pieces, empty = level_key(levels, x, y), level_pieces, level_empty
            if not drawn:
                if key in pieces:
                    raise AssertionError(f'key {key} draws both nothing and a piece')
                empty.add(key)
                continue
            if key in empty:
                raise AssertionError(f'key {key} draws both nothing and a piece')
            entry = (tuple(k16.flat), tuple(map(tuple, cell_boxes(solid[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T], behind[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]))))
            if key in pieces and pieces[key] != entry:
                raise AssertionError(f'key {key} draws two ways — the key window is not enough')
            pieces[key] = entry


def enumerate_cliffs(render_levels, count, level_pieces, level_empty, seed=3):
    """Render `count` random cliff maps; (pieces, empty) by cliff key, adding their other cells to the level pieces."""
    rng = random.Random(seed)
    pieces, empty = {}, set()
    for _ in range(count):
        levels, cliffs = random_cliff_map(rng)
        add_cliffs(levels, cliffs, render_levels, level_pieces, level_empty, pieces, empty)
    return pieces, empty
