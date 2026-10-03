"""
The plateau OUTLINE and the pixel renderer every edge piece is cut from.

Why a renderer, not hand-drawn corners: a plateau that can run diagonally and turn at any corner needs
far more pieces than anyone can keep in step by hand. So the edge is drawn ONCE, over a whole plateau,
as a function of world pixels, and the pieces are the cells of that drawing:

1. `outline(R)` — the boundary of the cell mask R, as clockwise loops through cell corners, with
   its corners rounded by a quarter circle of half a cell (`ROUND`), the way the ground sheets
   round theirs: a convex corner inside its corner cell, a concave one as a fillet into the cell in
   the notch — all but a concave corner where a face meets a lip running down past it, which stays
   square (see `round_corners`). A one-cell stair-step is a convex and a concave arc sharing the step's edge, so a
   stepped edge meanders in S-curves rather than zig-zagging.
2. Every vertex touching a SOUTH-facing edge (normal pointing S, SE or SW) moves 3 px down, so the
   top's 3 px of grass overhang over the cliff is part of the top (`OVERHANG`).
3. `render(R, art)` — per pixel: inside the outline, the rim's cross-section by distance to the
   nearest N/E/W-facing edge; just inside a south-facing edge, the overhang rows; below one, the
   cliff face, swept straight down by its height (so a diagonal edge gets a diagonal face), with the
   rim's sliver running down the face wherever it ends against low ground. Straight edges come out
   pixel-identical to the hand-tuned profiles in generate-ledge-tiles.py, which the script asserts.
4. `cell_key(R, x, y)` — what a cell looks like is a function of the 5×5 mask around it (an edge
   piece reaches at most one cell into its neighbours, a face 16 px down from the row above), so
   the 25 mask bits are the piece's key. The map generator computes the same key and looks the
   piece up in the sheet; the enumeration asserts that one key never draws two ways.

Colliders are boxes from the top of the cell down to the lowest solid pixel of each column: a ledge
tile must never depth-sort (TilesetSystem sorts any tile with a box below y 0, which would draw the rim
over a player standing on the plateau), and all a column box gives up is a sliver of the low ground
beyond a diagonal rim, or of the top above a diagonal face.
"""

import random

import numpy as np

T = 16
OVERHANG = 3          # rows of the top's grass that hang over a face, part of the top
FACE_ROWS = 16        # a face's rows below the outline, overhang included (0-2 overhang ... 15 shadow)
FACE_BASE = 14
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


def round_corners(loop, keep_square=True):
    """
    Replace the corners of a cell-corner loop (in cells) with quarter circles, in PIXELS — all of
    them, or (keep_square) all but the concave face-meets-lip corners.
    """
    n = len(loop)
    out = []
    for i in range(n):
        a, b, c = loop[i - 1], loop[i], loop[(i + 1) % n]
        (ux, uy), _ = unit(a, b)
        (wx, wy), _ = unit(b, c)
        vx, vy = b[0] * T, b[1] * T
        # A concave corner where a cliff face's end meets a side lip running on down past it stays
        # square: the lip starts at the face's rock line, as the hand-drawn inner corner had it. A
        # fillet there curls the face into the lip, and the lip can only start at the curl's foot.
        concave = ux * wy - uy * wx < 0
        if keep_square and concave and (ux < 0 or wx < 0):          # an edge into or out of it runs west: a face
            out.append((float(vx), float(vy)))
            continue
        p = (vx - ux * ROUND, vy - uy * ROUND)          # where the arc leaves the incoming edge
        q = (vx + wx * ROUND, vy + wy * ROUND)          # and joins the outgoing one
        cx, cy = p[0] + wx * ROUND, p[1] + wy * ROUND   # its centre
        a0 = np.arctan2(p[1] - cy, p[0] - cx)
        a1 = np.arctan2(q[1] - cy, q[0] - cx)
        turn = (a1 - a0 + np.pi) % (2 * np.pi) - np.pi  # the quarter turn, either way
        for k in range(ARC_STEPS + 1):
            ang = a0 + turn * k / ARC_STEPS
            out.append((float(cx + ROUND * np.cos(ang)), float(cy + ROUND * np.sin(ang))))
    return out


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


def outline(R):
    """
    The drawn outline: rounded loops in pixels with every face segment moved OVERHANG px down. A face
    run's end slides down the vertical rim edge it meets; against a sloped rim segment a 3 px vertical
    connector is inserted instead, so no rim segment is ever re-tilted. Returns [(points, face_flags)]
    — face_flags[i] for the segment points[i] -> points[i+1].
    """
    out = []
    for loop in loops(R):
        pts = dedupe(round_corners(loop))
        n = len(pts)
        face = [is_face(pts[i], pts[(i + 1) % n]) for i in range(n)]
        vertical = [abs(pts[i][0] - pts[(i + 1) % n][0]) < 1e-9 for i in range(n)]
        px, flags = [], []
        for i, (x, y) in enumerate(pts):
            p, q = (x, y), (x, y + OVERHANG)
            before, after = face[i - 1], face[i]
            if before and after:
                px.append(q)
            elif before or after:
                if vertical[i] if before else vertical[i - 1]:
                    px.append(q)
                elif before:
                    px.append(q)
                    flags.append(False)
                    px.append(p)
                else:
                    px.append(p)
                    flags.append(False)
                    px.append(q)
            else:
                px.append(p)
            flags.append(after)
        out.append((px, flags))
    return out


# ─────────────────────────────────────────────────────────────────────────────
# Renderer
# ─────────────────────────────────────────────────────────────────────────────

def convex_at(pts, i):
    """Whether a clockwise loop turns convexly at vertex i."""
    a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0


def closest(ok, d, a_coord, rim_d, along):
    """
    Fold one edge's distances into the running nearest (in place). A tie — two edges equally near,
    whichever the loop met first — keeps no tuft, so the result never depends on loop order.
    """
    tie = ok & (np.abs(d - rim_d) < 1e-6)
    win = ok & (d < rim_d - 1e-6)
    rim_d[win] = d[win]
    along[win] = a_coord[win]
    along[tie] = np.minimum(along[tie], -1)


def render(R, art, x0, y0, w, h):
    """
    Draw plateau R over the cells x0..x0+w-1, y0..y0+h-1. Returns (keys, solid): a (h*16, w*16)
    array of colour keys (None = transparent) and a bool array of collider pixels.

    `art` supplies the hand-tuned profiles: rim(d, along) -> key, RIM (its width), face_row(r, u)
    -> key for the face's rows at column u (16-periodic), face_end(r, i, base, u) -> key for the
    sliver i px in from a face's end.
    """
    H, W = h * T, w * T
    X = np.arange(W)[None, :].repeat(H, 0) + x0 * T + 0.5
    Y = np.arange(H)[:, None].repeat(W, 1) + y0 * T + 0.5
    inside = np.zeros((H, W), bool)
    rim_d = np.full((H, W), np.inf)
    along = np.full((H, W), -1, int)          # -1 none; else the 0..15 coordinate along the edge
    face_ye = np.full((H, W), -np.inf)        # the nearest face edge's y in this column, above the pixel
    px, py = X + 2e-4, Y + 1e-4               # nudged off every line, so ties break the same everywhere

    def window(xa, xb, ya, yb):
        """Array slices covering world px x in [xa, xb), y in [ya, yb), clipped to the canvas."""
        c0 = max(0, int(np.floor(xa - x0 * T)))
        c1 = min(W, int(np.ceil(xb - x0 * T)) + 1)
        r0 = max(0, int(np.floor(ya - y0 * T)))
        r1 = min(H, int(np.ceil(yb - y0 * T)) + 1)
        return (slice(r0, r1), slice(c0, c1)) if r0 < r1 and c0 < c1 else None

    reach = art['RIM'] + 1
    for pts, face in outline(R):
        n = len(pts)
        for i in range(n):
            (ax, ay), (bx, by) = pts[i], pts[(i + 1) % n]
            # Inside: even-odd crossings of a ray to the east (only rows the segment spans).
            if abs(ay - by) > 1e-12:
                w_ = window(min(ax, bx) - W, x0 * T + W, min(ay, by), max(ay, by))
                if w_:
                    sy, sx = py[w_], px[w_]
                    cross = ((ay > sy) != (by > sy)) & (sx < ax + (sy - ay) * (bx - ax) / (by - ay))
                    inside[w_] ^= cross
            if face[i]:
                if abs(ax - bx) < 1e-9:
                    continue
                w_ = window(min(ax, bx), max(ax, bx), min(ay, by) - OVERHANG, max(ay, by) + FACE_ROWS)
                if not w_:
                    continue
                Xs, Ys = X[w_], Y[w_]
                lo, hi = min(ax, bx), max(ax, bx)
                col = (Xs > lo) & (Xs < hi)
                ye = ay + (Xs - ax) * (by - ay) / (bx - ax)
                above = col & (Ys - ye >= -OVERHANG) & (Ys - ye < FACE_ROWS - OVERHANG)
                cur = face_ye[w_]
                face_ye[w_] = np.where(above & (ye > cur), ye, cur)
                continue
            # A rim edge: perpendicular distance where the pixel projects onto it. Past an end that
            # turns CONVEXLY into a face, it runs on until the face takes over, or a strip of top
            # between it and a sloping face would show bare.
            open_lo = face[i - 1] and convex_at(pts, i)
            open_hi = face[(i + 1) % n] and convex_at(pts, (i + 1) % n)
            ext = T if (open_lo or open_hi) else 0
            w_ = window(min(ax, bx) - reach - ext, max(ax, bx) + reach + ext, min(ay, by) - reach - ext, max(ay, by) + reach + ext)
            if not w_:
                continue
            Xs, Ys = X[w_], Y[w_]
            dx, dy = bx - ax, by - ay
            L2 = dx * dx + dy * dy
            t = ((Xs - ax) * dx + (Ys - ay) * dy) / L2
            d = np.abs((Xs - ax) * dy - (Ys - ay) * dx) / np.sqrt(L2)
            ok = ((t >= 0) | open_lo) & ((t <= 1) | open_hi)
            # Tufts only on straight runs; an arc segment carries none, as the old corners didn't.
            if abs(dx) < 1e-9:
                a_coord = (np.floor(Ys) % T).astype(int)
            elif abs(dy) < 1e-9:
                a_coord = (np.floor(Xs) % T).astype(int)
            else:
                a_coord = np.full(Xs.shape, -1, int)
            sub_d, sub_a = rim_d[w_], along[w_]
            closest(ok, d, a_coord, sub_d, sub_a)
            rim_d[w_], along[w_] = sub_d, sub_a
        # Rounded joins where two rim edges meet.
        for i in range(n):
            if face[i] or face[i - 1]:
                continue
            vx, vy = pts[i]
            w_ = window(vx - reach, vx + reach, vy - reach, vy + reach)
            if not w_:
                continue
            d = np.hypot(X[w_] - vx, Y[w_] - vy)
            sub_d, sub_a = rim_d[w_], along[w_]
            closest(np.ones(d.shape, bool), d, np.full(d.shape, -1, int), sub_d, sub_a)
            rim_d[w_], along[w_] = sub_d, sub_a

    s = Y - face_ye                       # px below the face edge (negative: in the overhang)
    has_face = np.isfinite(face_ye)
    band = inside & has_face & (s < 0)
    sweep = ~inside & has_face & (s >= 0)
    r = np.where(has_face, np.floor(s + OVERHANG), -1).astype(int)

    keys = np.full((H, W), None, object)
    rim_px = inside & (rim_d < art['RIM'])
    U = (np.floor(X) % T).astype(int)
    occupied = inside | sweep
    tables = art_tables(art)
    rr = np.clip(r, 0, FACE_ROWS - 1)
    keys = np.where(band & ~rim_px, tables['row'][rr, U], keys)
    di = np.clip(np.floor(np.where(rim_px, rim_d, 0)), 0, art['RIM'] - 1).astype(int)
    keys = np.where(rim_px, tables['rim'][di, along + 1], keys)
    # How far each face pixel is from where the face ends against low ground (RIM = not near an end).
    end = np.full((H, W), art['RIM'], int)
    for k in range(art['RIM'], 0, -1):
        left = np.ones((H, W), bool)
        right = np.ones((H, W), bool)
        left[:, k:] = ~occupied[:, :-k]
        right[:, :-k] = ~occupied[:, k:]
        end = np.where(left | right, k - 1, end)
    keys = np.where(sweep, tables['end'][rr, end, U], keys)
    solid = rim_px | band | (sweep & (r <= FACE_BASE))
    return keys, solid


_TABLES = {}


def art_tables(art):
    """The art hooks as lookup tables: rim[int d][along + 1], row[r][u], end[r][i (RIM = none)][u]."""
    key = id(art)
    if key not in _TABLES:
        R = art['RIM']
        rim = np.empty((R, T + 1), object)
        for d in range(R):
            for a in range(-1, T):
                rim[d, a + 1] = art['rim'](d + 0.5, None if a < 0 else a)
        row = np.empty((FACE_ROWS, T), object)
        end = np.empty((FACE_ROWS, R + 1, T), object)
        for r in range(FACE_ROWS):
            for u in range(T):
                row[r, u] = art['face_row'](r, u)
                for i in range(R + 1):
                    end[r, i, u] = row[r, u] if i == R else art['face_end'](r, i, row[r, u], u)
        _TABLES[key] = {'rim': rim, 'row': row, 'end': end}
    return _TABLES[key]


def column_boxes(solid):
    """A cell's colliders: per column, a box from y 0 to its lowest solid pixel; equal neighbours merged."""
    boxes = []
    for u in range(T):
        rows = np.nonzero(solid[:, u])[0]
        hgt = int(rows.max()) + 1 if len(rows) else 0
        if hgt and boxes and boxes[-1][0] + boxes[-1][2] == u and boxes[-1][3] == hgt:
            boxes[-1][2] += 1
        elif hgt:
            boxes.append([u, 0, 1, hgt])
    return boxes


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


def enumerate_pieces(art, count, seed=1):
    """
    Render `count` random plateaus and collect, per cell key, the cell's pixels and boxes. Returns
    (pieces, empty): pieces = {key: (keys16x16 tuple, boxes)}, empty = set of keys that draw nothing.
    Raises if one key ever draws two different ways — the key would be too small.
    """
    rng = random.Random(seed)
    pieces, empty = {}, set()
    for _ in range(count):
        R = valid_shape(rng)
        add_shape(R, art, pieces, empty)
    return pieces, empty


def add_shape(R, art, pieces, empty):
    xs, ys = [x for x, _ in R], [y for _, y in R]
    x0, y0 = min(xs) - 3, min(ys) - 3
    w, h = max(xs) - x0 + 4, max(ys) - y0 + 5
    keys, solid = render(R, art, x0, y0, w, h)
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
            entry = (tuple(k16.flat), tuple(map(tuple, column_boxes(solid[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T]))))
            if key in pieces and pieces[key] != entry:
                raise AssertionError(f'key {key} draws two ways — the 5x5 key is not enough')
            pieces[key] = entry
