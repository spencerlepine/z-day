"""
The plateau as a small 3D model: a heightfield of a rocky bank, rendered in the game's projection.

Why 3D: a chunky, rounded rock wall that turns any corner can't be kept consistent as flat profiles.
Modelled once as terrain and drawn with real normals, every corner, side and face is lit, shaded and
outlined by the same rules, so they join with no seams.

The model, in WORLD pixels (x east, y south, z up):

- FOOTPRINT: the rounded outline of the cell mask (`outline.round_corners`, every corner a quarter
  circle), with its south-facing edges moved FOOT px down so the bank's foot lies at the bottom of
  the row below the top, as the face always has.
- BANK: z rises from 0 at the footprint's edge to `HEIGHT` at `SLOPE` px in. BOULDERS — domes on a
  16-px-periodic lattice — push the bank outward, so it bulges into rounded rocks and its foot and
  brow are scalloped. Periodic in 16 both ways, so a cell's pixels depend only on the mask around it
  and pieces still key by their 5x5 neighbourhood.
- PROJECTION: a world point (x, y, z) draws at screen (x, y - z), height straight up the screen, the
  way the game's 3/4 art fakes it. Drawn back to front (painter's), so nearer rock hides farther.

So the visible bank is SLOPE + HEIGHT px tall on a south face, SLOPE - HEIGHT px of north slope
behind a north brow (a thin lip), and SLOPE px wide on the sides.
"""

import math
import random

import numpy as np

import outline

T = 16
FOOT = 14          # south-facing footprint edges move this far down: the face's foot, row 14 of the row below
HEIGHT = 10        # screen px the top stands above the ground

LIGHT = np.array([-0.45, -0.65, 0.62])   # objgen's light, with +y SOUTH here
LIGHT = LIGHT / np.linalg.norm(LIGHT)


# ── Boulders: one 16x16 periodic tile of dome heights and ids ─────────────────
# (x, y, radius) in a tile. Few and big, so a wall reads as chunks of rock, not a texture.
BOULDERS = [(4.0, 4.5, 7.0), (12.5, 7.0, 6.5), (7.5, 13.0, 6.0)]
BUMP = 5.0         # how far (px) a boulder's crown pushes the bank outward

# The bank's width by which way it faces: a steep, tall cliff south, a wide rocky band on the sides,
# and on the north a slope just wider than the height, so a sliver shows behind the brow as a lip.
SLOPE_SOUTH, SLOPE_SIDE, SLOPE_NORTH = 4.0, 9.0, 14.0


def boulder_tile():
    h = np.zeros((T, T))
    ids = np.full((T, T), -1)
    for v in range(T):
        for u in range(T):
            best = 0.0
            for k, (bx, by, r) in enumerate(BOULDERS):
                for ox in (-T, 0, T):
                    for oy in (-T, 0, T):
                        d = math.hypot(u + 0.5 - bx - ox, v + 0.5 - by - oy)
                        if d < r:
                            dome = math.sqrt(1 - (d / r) ** 2)
                            if dome > best:
                                best, ids[v, u] = dome, k
            h[v, u] = best
    return h, ids


B_H, B_ID = boulder_tile()
B_GY, B_GX = np.gradient(np.tile(B_H, (3, 3)))
B_GY, B_GX = B_GY[T:2 * T, T:2 * T], B_GX[T:2 * T, T:2 * T]
LIGHT_X, LIGHT_Y = -0.45, -0.65     # the light's direction across the ground (from the north-west)
RELIEF = 2.6                         # tones of relief across a boulder
RIM_ROWS = 4                         # the north lip's rows: outline, earth, earth, earth


# ── Footprint ─────────────────────────────────────────────────────────────────

def footprint(R):
    """Rounded loops of R in world px, south-facing segments moved FOOT down (vertical connectors)."""
    return [pts for pts, _ in footprint_and_rocks(R)]


def footprint_and_rocks(R):
    """
    Rounded loops of R in world px, south-facing segments moved FOOT down (vertical connectors), each
    with its boulder ANCHORS: (x, y, nx, ny) points on the foot with the outward normal there — one
    every cell along each straight run (on the cell boundaries), one at the middle of each rounded corner.
    North-facing anchors are dropped: a north brow stays the smooth lip.
    """
    out = []
    for loop in outline.loops(R):
        rocks = []
        m = len(loop)
        for i in range(m):
            a, b, c = loop[i - 1], loop[i], loop[(i + 1) % m]
            (ux, uy), _ = outline.unit(a, b)
            (wx, wy), length = outline.unit(b, c)
            # Corner b: its arc's middle point and normal.
            vx, vy = b[0] * T, b[1] * T
            px_, py_ = vx - ux * outline.ROUND, vy - uy * outline.ROUND
            cx, cy = px_ + wx * outline.ROUND, py_ + wy * outline.ROUND
            mx, my = (vx - ux * outline.ROUND + vx + wx * outline.ROUND) / 2, (vy - uy * outline.ROUND + vy + wy * outline.ROUND) / 2
            dx, dy = mx - cx, my - cy
            dn = math.hypot(dx, dy)
            convex = ux * wy - uy * wx > 0
            nx, ny = (dx / dn, dy / dn) if convex else (-dx / dn, -dy / dn)
            ax, ay = cx + (dx / dn) * outline.ROUND, cy + (dy / dn) * outline.ROUND
            rocks.append((ax, ay, nx, ny))
            # The run b -> c: a rock on each cell boundary between its two corners.
            onx, ony = wy, -wx
            for k in range(1, length):
                rocks.append((vx + wx * (k * T), vy + wy * (k * T), onx, ony))
        rocks = [(x, y + (FOOT if ny > 0 else 0), nx, ny) for x, y, nx, ny in rocks if ny > -0.5]
        out.append((None, rocks))
        out[-1] = (loop, rocks)
    result = []
    for loop, rocks in out:
        pts = outline.dedupe(outline.round_corners(loop, keep_square=False))
        n = len(pts)
        face = [outline.is_face(pts[i], pts[(i + 1) % n]) for i in range(n)]
        vertical = [abs(pts[i][0] - pts[(i + 1) % n][0]) < 1e-9 for i in range(n)]
        px = []
        for i, (x, y) in enumerate(pts):
            p, q = (x, y), (x, y + FOOT)
            before, after = face[i - 1], face[i]
            if before and after:
                px.append(q)
            elif before or after:
                if vertical[i] if before else vertical[i - 1]:
                    px.append(q)
                elif before:
                    px += [q, p]
                else:
                    px += [p, q]
            else:
                px.append(p)
        result.append((px, rocks))
    return result


def _old_footprint(R):
    out = []
    for loop in outline.loops(R):
        pts = outline.dedupe(outline.round_corners(loop, keep_square=False))
        n = len(pts)
        face = [outline.is_face(pts[i], pts[(i + 1) % n]) for i in range(n)]
        vertical = [abs(pts[i][0] - pts[(i + 1) % n][0]) < 1e-9 for i in range(n)]
        px = []
        for i, (x, y) in enumerate(pts):
            p, q = (x, y), (x, y + FOOT)
            before, after = face[i - 1], face[i]
            if before and after:
                px.append(q)
            elif before or after:
                if vertical[i] if before else vertical[i - 1]:
                    px.append(q)
                elif before:
                    px += [q, p]
                else:
                    px += [p, q]
            else:
                px.append(p)
        out.append(px)
    return out


def bank(loops, X, Y, reach):
    """
    Per pixel: signed distance to the footprint's edge (+ inside, clamped to ±reach), the bank's width
    there, and the outward normal (nx, ny) of the nearest edge — all from the nearest edge.
    """
    inside = np.zeros(X.shape, bool)
    dist = np.full(X.shape, float(reach))
    slope = np.full(X.shape, SLOPE_SIDE)
    nxs = np.zeros(X.shape)
    nys = np.zeros(X.shape)
    px, py = X + 2e-4, Y + 1e-4
    x_lo, y_lo = X[0, 0], Y[0, 0]
    Hh, Ww = X.shape

    def win(xa, xb, ya, yb):
        c0, c1 = max(0, int(xa - x_lo)), min(Ww, int(xb - x_lo) + 2)
        r0, r1 = max(0, int(ya - y_lo)), min(Hh, int(yb - y_lo) + 2)
        return (slice(r0, r1), slice(c0, c1)) if r0 < r1 and c0 < c1 else None

    for pts in loops:
        n = len(pts)
        for i in range(n):
            (ax, ay), (bx, by) = pts[i], pts[(i + 1) % n]
            if abs(ay - by) > 1e-12:
                w_ = win(-1e9, max(ax, bx), min(ay, by), max(ay, by))
                if w_:
                    inside[w_] ^= ((ay > py[w_]) != (by > py[w_])) & (px[w_] < ax + (py[w_] - ay) * (bx - ax) / (by - ay))
            dx, dy = bx - ax, by - ay
            L = math.hypot(dx, dy)
            if L == 0:
                continue
            w_ = win(min(ax, bx) - reach, max(ax, bx) + reach, min(ay, by) - reach, max(ay, by) + reach)
            if not w_:
                continue
            Xs, Ys = X[w_], Y[w_]
            t = np.clip(((Xs - ax) * dx + (Ys - ay) * dy) / (L * L), 0, 1)
            d = np.hypot(Xs - ax - t * dx, Ys - ay - t * dy)
            nx, ny = dy / L, -dx / L                     # outward normal (y south)
            w = SLOPE_SIDE * nx * nx + (SLOPE_SOUTH if ny > 0 else SLOPE_NORTH) * ny * ny
            near = d < dist[w_]
            for arr, val in ((dist, d), (slope, w), (nxs, nx), (nys, ny)):
                sub = arr[w_]
                sub[near] = val[near] if isinstance(val, np.ndarray) else val
                arr[w_] = sub
    return np.where(inside, dist, -dist), slope, nxs, nys


# ── Render ────────────────────────────────────────────────────────────────────

# A boulder per anchor: an elliptic dome whose crown is flush with the top. `along` is its half-length
# along the edge, `across` its half-depth into the bank, `inset` how far in from the foot it sits —
# by facing, south (a tall, shallow cliff) to side (a wide band).
ROCK_SOUTH = dict(along=8.5, across=4.5, inset=2.0)
ROCK_SIDE = dict(along=8.5, across=6.5, inset=5.0)


def heights(R, x0, y0, w, h, margin):
    """World heightfield z, boulder ids, shading tones and north-lip rows over the cells (+ margin rows south)."""
    W, H = w * T, h * T + margin
    X = np.arange(W)[None, :].repeat(H, 0) + x0 * T + 0.5
    Y = np.arange(H)[:, None].repeat(W, 1) + y0 * T + 0.5
    fr = footprint_and_rocks(R)
    D, slope, nx, ny = bank([pts for pts, _ in fr], X, Y, SLOPE_NORTH + 4)
    z = HEIGHT * np.clip(D / slope, 0, 1)
    ids = np.full(X.shape, -1)
    rock_z = np.zeros(X.shape)
    k = 0
    x_lo, y_lo = X[0, 0], Y[0, 0]
    for _, rocks in fr:
        for (ax, ay, rnx, rny) in rocks:
            f = max(0.0, rny)                            # 1 facing south .. 0 facing east/west
            along = ROCK_SOUTH['along'] * f + ROCK_SIDE['along'] * (1 - f)
            across = ROCK_SOUTH['across'] * f + ROCK_SIDE['across'] * (1 - f)
            inset = ROCK_SOUTH['inset'] * f + ROCK_SIDE['inset'] * (1 - f)
            cx, cy = ax - rnx * inset, ay - rny * inset
            r = int(along + 2)
            c0, c1 = max(0, int(cx - r - x_lo)), min(W, int(cx + r - x_lo) + 1)
            r0, r1 = max(0, int(cy - r - y_lo)), min(H, int(cy + r - y_lo) + 1)
            if c0 >= c1 or r0 >= r1:
                k += 1
                continue
            Xs, Ys = X[r0:r1, c0:c1] - cx, Y[r0:r1, c0:c1] - cy
            a_ = Xs * -rny + Ys * rnx                    # along the edge
            c_ = -(Xs * rnx + Ys * rny)                  # into the bank
            q = 1 - (a_ / along) ** 2 - (c_ / across) ** 2
            dome = HEIGHT * np.sqrt(np.clip(q, 0, 1))
            sub_z, sub_id = rock_z[r0:r1, c0:c1], ids[r0:r1, c0:c1]
            win = dome > sub_z
            sub_z[win] = dome[win]
            sub_id[win] = k
            rock_z[r0:r1, c0:c1], ids[r0:r1, c0:c1] = sub_z, sub_id
            k += 1
    z = np.minimum(np.maximum(z, rock_z), HEIGHT)
    ids = np.where(rock_z >= z - 1e-9, ids, -1)
    gy, gx = np.gradient(z)
    n = np.stack([-gx, -gy, np.ones_like(z)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    lit = n @ LIGHT
    shade = (lit + SHADE_OFFSET) / SHADE_STEP
    north = ny < -0.6
    rim_row = np.where(north, np.clip(D / SLOPE_NORTH * (RIM_ROWS + 0.999), 0, RIM_ROWS), -1).astype(int)
    return z, ids, shade, rim_row


BROW_HANG = [0, 1, 2, 2, 1, 0, 0, 1, 1, 2, 3, 3, 2, 1, 0, 0]   # px of grass hanging over the rock, per px along the edge
SHADE_OFFSET, SHADE_STEP = 0.85, 0.27     # N.L -> tone: -0.85 is tone 0, each 0.27 a tone lighter


def shifted(a, dy, dx, fill):
    """a shifted so out[y, x] = a[y + dy, x + dx], `fill` past the edge."""
    out = np.full(a.shape, fill, a.dtype)
    H, W = a.shape
    ys, yd = (slice(dy, H), slice(0, H - dy)) if dy >= 0 else (slice(0, H + dy), slice(-dy, H))
    xs, xd = (slice(dx, W), slice(0, W - dx)) if dx >= 0 else (slice(0, W + dx), slice(-dx, W))
    out[yd, xd] = a[ys, xs]
    return out


def render(R, art, x0, y0, w, h):
    """
    (keys, solid) for cells x0..x0+w-1, y0..y0+h-1, like outline.render: colour keys (None =
    transparent) and collider pixels on SCREEN.
    """
    z, ids, shade, rim_row = heights(R, x0, y0, w, h, margin=HEIGHT + 2)
    Hs, Ws = h * T, w * T
    rows = z.shape[0]
    # Painter's, north to south: world row j, height k, draws at screen row j - k.
    src = np.full((Hs, Ws), -1, int)
    zi = np.floor(z + 0.5).astype(int)
    for j in range(rows):
        for k in range(0, int(zi[j].max()) + 1):
            yy = j - k
            if 0 <= yy < Hs:
                m = (zi[j] >= k) & (z[j] > 0)
                src[yy, m] = j
    drawn = src >= 0
    sj = np.clip(src, 0, rows - 1)
    ci = np.arange(Ws)[None, :].repeat(Hs, 0)
    top = drawn & (z[sj, ci] >= HEIGHT - 1e-6)
    wall = drawn & ~top
    bid = np.where(wall, ids[sj, ci], -2)
    tone = np.clip(np.floor(shade[sj, ci] + 0.5).astype(int), 0, 4)
    keys = np.full((Hs, Ws), None, object)
    for t_ in range(5):
        keys[wall & (tone == t_)] = f'e{t_}'
    # Crevices: where a nearer rock overlaps a farther one (a different boulder, drawn from a world
    # row well south of its neighbour's), a dark seam.
    srcrow = np.where(wall, src, -10 ** 6)
    seam = np.zeros((Hs, Ws), bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        nb_bid, nb_row, nb_wall = shifted(bid, dy, dx, -2), shifted(srcrow, dy, dx, -10 ** 6), shifted(wall, dy, dx, False)
        # Two rocks side by side, or a nearer one over a farther: a crevice on the farther (or the
        # left/upper) one, so it is one pixel wide.
        seam |= wall & nb_wall & (nb_bid != bid) & ((nb_row > srcrow + 1) | ((nb_row >= srcrow - 1) & ((dx == 1) | (dy == 1))))
    keys[seam] = 'e0'
    # The north lip: the rim's profile, row by row from its foot.
    rr = rim_row[sj, ci]
    for k, key in enumerate(['O', 'e3', 'e3', 'e2']):
        keys[wall & (rr == k)] = key
    # Outlines: rock against low ground, and under the brow.
    ground = ~drawn
    edge = wall & (shifted(ground, 1, 0, True) | shifted(ground, -1, 0, True) | shifted(ground, 0, 1, True) | shifted(ground, 0, -1, True) | shifted(top, -1, 0, False))
    keys[edge] = 'O'
    # The brow: a grass highlight along the top's edge, over the rock.
    brow = top & (shifted(wall, 1, 0, False) | shifted(wall, 0, 1, False) | shifted(wall, 0, -1, False) | shifted(wall, -1, 0, False))
    keys[brow] = 't2'
    # A ragged brow: along the edge, the grass hangs over the rock in rounded clumps (BROW_HANG px,
    # by the coordinate along the edge, 16-periodic so it tiles), and here and there the rock rises a
    # pixel into the grass. Painted inline: the ground tiles under the top are never touched.
    def hang_into(cells, step, along):
        for yy, xx in cells:
            h_ = BROW_HANG[along(yy, xx) % T]
            if h_ < 0:
                by, bx = yy - step[0], xx - step[1]
                keys[yy, xx] = 'O'
                if 0 <= by < Hs and 0 <= bx < Ws and top[by, bx]:
                    keys[by, bx] = 't2'
                continue
            if h_ > 0:
                keys[yy, xx] = 't1'      # the highlight moves down onto the clump's tip
            for k in range(1, h_ + 1):
                ty, tx = yy + step[0] * k, xx + step[1] * k
                if not (0 <= ty < Hs and 0 <= tx < Ws) or not wall[ty, tx]:
                    break
                keys[ty, tx] = 't1' if k < h_ else 't2'
                oy, ox = ty + step[0], tx + step[1]
                if 0 <= oy < Hs and 0 <= ox < Ws and wall[oy, ox] and k == h_:
                    keys[oy, ox] = 'O'

    wx_ = lambda yy, xx: x0 * T + xx
    wy_ = lambda yy, xx: y0 * T + yy
    hang_into(zip(*np.nonzero(brow & shifted(wall, 1, 0, False))), (1, 0), wx_)
    hang_into(zip(*np.nonzero(brow & shifted(wall, 0, 1, False) & ~shifted(wall, 1, 0, False))), (0, 1), wy_)
    hang_into(zip(*np.nonzero(brow & shifted(wall, 0, -1, False) & ~shifted(wall, 1, 0, False))), (0, -1), wy_)
    # Cast shadow on the ground under the foot.
    shadow = ground & shifted(wall, -1, 0, False)
    keys[shadow] = 'sh'
    solid = wall | brow
    return keys, solid
