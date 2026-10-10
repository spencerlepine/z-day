"""
The plateau as a small 3D model: a heightfield of a rocky bank, rendered in the game's projection.

Why 3D: a chunky, rounded rock wall that turns any corner can't be kept consistent as flat profiles.
Modelled once as terrain and drawn with real normals, every corner, side and face is lit, shaded and
outlined by the same rules, so they join with no seams.

The model, in WORLD pixels (x east, y south, z up):

- FOOTPRINT: the rounded outline of the cell mask (`outline.round_corners`, every corner a quarter
  circle), with its south-facing edges moved FOOT px down, so the bank's foot lies near the bottom of
  the row below the top — the cliff face's row.
- BANK: z rises from 0 at the footprint's edge to HEIGHT, over a width set by which way it faces
  (SLOPE_*): a steep, tall cliff south, a wide band on the sides, and north a slope a little wider
  than the height, so a sliver shows behind the brow as the thin lip.
- BOULDERS: an elliptic dome per ANCHOR, crown flush with the top — one on every cell boundary of
  each south- and side-facing run, one in the middle of each rounded corner (none facing north). Every
  anchor follows from the cells around it, so a cell's pixels depend only on the mask nearby and the
  pieces key by their 5x5 neighbourhood (`outline.cell_key`).
- PROJECTION: a world point (x, y, z) draws at screen (x, y - z), height straight up the screen, the
  way the game's 3/4 art fakes it, back to front (painter's), so nearer rock hides farther.

Then, on screen: tones from each pixel's normal against the shared object light; a dark crevice where
two rocks meet; outlines where rock meets the ground or the top; the
north edge as nothing but the grass ending, frayed (NORTH_FRAY) — the slope behind faces away and
can't be seen; a ragged grass brow over the rock (BROW_HANG); a cast shadow at the foot.
"""

import contextlib
import math
import random

import numpy as np

import outline

T = 16
FOOT = 14          # south-facing footprint edges move this far down: the face's foot, row 14 of the row below
HEIGHT = 10        # screen px the top stands above the ground

LIGHT = np.array([-0.45, -0.65, 0.62])   # objgen's light, with +y SOUTH here
LIGHT = LIGHT / np.linalg.norm(LIGHT)


# The bank's width by which way it faces: a steep, tall cliff south, a wide rocky band on the sides,
# and on the north a slope just wider than the height, so a sliver shows behind the brow as a lip.
SLOPE_SOUTH, SLOPE_SIDE, SLOPE_NORTH = 4.0, 9.0, 14.0
RIM_ROWS = 4                         # the north lip's rows: outline, earth, earth, earth
FLOOR_PAINT = 8                      # px of a hole's floor, round its rims, painted solid
NORTH_FACING = -0.25  # a bank whose outward normal has ny below this faces north: drawn as the grass edge

# SUNKEN WATER's bank: a hole half a level deep whose floor is water. FOOT keeps the face's top on the
# cell boundary (FOOT = SLOPE_SOUTH + HEIGHT), so the face hangs in the water's first row and the rest
# of that row is open water.
SUNKEN = dict(HEIGHT=5, FOOT=9, SLOPE_SOUTH=4.0, SLOPE_SIDE=8.0, SLOPE_NORTH=8.0,
              ROCK_SOUTH=dict(along=7.0, across=3.5, inset=1.5), ROCK_SIDE=dict(along=8.0, across=5.5, inset=4.0))


@contextlib.contextmanager
def profile(overrides):
    """Draw with other bank dimensions (e.g. SUNKEN): the module's constants swapped for the block."""
    old = {k: globals()[k] for k in overrides}
    globals().update(overrides)
    try:
        yield
    finally:
        globals().update(old)


# ── Footprint ─────────────────────────────────────────────────────────────────

def corner_faces_north(a, b, c):
    """Whether the rounded corner at b (between edges a->b and b->c of a clockwise loop) faces north-ish."""
    (ux, uy), _ = outline.unit(a, b)
    (wx, wy), _ = outline.unit(b, c)
    # The corner's outward normal is the mean of its two edges' outward normals (dy, -dx).
    nx, ny = (uy + wy) / 2, (-ux - wx) / 2
    return ny < 0 and abs(nx) > 0 and ny / (nx * nx + ny * ny) ** 0.5 < -0.5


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
            ax, ay = outline.snap(cx + (dx / dn) * outline.ROUND), outline.snap(cy + (dy / dn) * outline.ROUND)
            rocks.append((ax, ay, nx, ny))
            # The run b -> c: a rock on each cell boundary between its two corners — but not the one
            # beside a corner that turns to face north: that corner has no rock, and a boulder by it,
            # lifted the wall's full height, pokes up past the frayed north edge as a horn.
            onx, ony = wy, -wx
            d = loop[(i + 2) % m]
            for k in range(1, length):
                if onx != 0 and ((k == 1 and corner_faces_north(a, b, c)) or (k == length - 1 and corner_faces_north(b, c, d))):
                    continue
                rocks.append((vx + wx * (k * T), vy + wy * (k * T), onx, ony))
        rocks = [(x, y + (FOOT if ny > 0 else 0), nx, ny) for x, y, nx, ny in rocks if ny > -0.5]
        out.append((loop, rocks))
    result = []
    for loop, rocks in out:
        pts = outline.dedupe(outline.round_corners(loop))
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
                    inside[w_] ^= ((ay > py[w_]) != (by > py[w_])) & (px[w_] - ax < (py[w_] - ay) * (bx - ax) / (by - ay))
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
            # Nearest wins; an exact tie (the diagonal of a concave corner, equally far from both
            # edges) goes to the steeper bank, then the lower normal — never to whichever edge the loop
            # happened to meet first, which would make a cell depend on where its loop starts.
            cur_d, cur_s, cur_nx, cur_ny = dist[w_], slope[w_], nxs[w_], nys[w_]
            tie = np.abs(d - cur_d) < 1e-6
            better = (w < cur_s - 1e-9) | ((np.abs(w - cur_s) < 1e-9) & ((ny < cur_ny - 1e-9) | ((np.abs(ny - cur_ny) < 1e-9) & (nx < cur_nx - 1e-9))))
            near = (d < cur_d - 1e-6) | (tie & better)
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


def heights(R, x0, y0, w, h, margin, shift=0):
    """
    One level's world heightfield z (0..HEIGHT), boulder ids, shading tones and north-lip rows over
    the cells (+ margin rows south). `shift` px moves the geometry south: a level drawn on top of
    others is lifted by their height on screen, and shifting it by the same keeps it on its cells.
    """
    W, H = w * T, h * T + margin
    X = np.arange(W)[None, :].repeat(H, 0) + x0 * T + 0.5
    Y = np.arange(H)[:, None].repeat(W, 1) + y0 * T + 0.5 - shift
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
            cx, cy = outline.snap(ax - rnx * inset), outline.snap(ay - rny * inset)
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
    north = ny < NORTH_FACING
    rim_row = np.where(north, np.clip(D / SLOPE_NORTH * (RIM_ROWS + 0.999), 0, RIM_ROWS), -1).astype(int)
    return z, ids, shade, rim_row


# ── Cliffs ────────────────────────────────────────────────────────────────────
# A VERTICAL CLIFF is a sheer wall N rows tall instead of a rocky slope one row tall. It rises N levels
# at once: its top is the cells' rounded outline lifted CLIFF_Z(N) px and moved as far south, so on
# screen the top lies on its own cells and the wall hangs straight down N rows below every south-
# facing edge (row 14 of the last), corners and all — the painter's projection of a vertical
# extrusion. Nothing of the wall shows on a side or the north (they face across or away), so on screen
# the top's own edge px are given over to them: a CLIFF_SIDE px rock band along a side, the same 4 px
# grass rim and fray as a slope's along the north. No boulders: the wall's flat slabs are drawn on
# screen (`cliff_texture`), so they tile every 16 px along the face and down it. A BUMP is a row of
# small boulders heaped along the foot of the south face, in its bottom row, lit and outlined like the
# slope's boulders: the wall ends BUMP px higher and the rocks run out from it to the foot.

CLIFF_SIDE = 8       # px: a cliff's side wall band, inside its top
BUMP = 4             # px the bump's rocks run out past the wall's foot
RUBBLE_STEP = 8      # px between their centres along the foot (world x multiples, so it tiles)
RUBBLE_KINDS = T // RUBBLE_STEP   # rocks a cell along the foot, each with its own look
RUBBLE = dict(along=(4.5, 7.5), across=4.0, height=(4.5, 9.5), jitter=2.0)   # their half-length, half-depth, crown: (min, max) per rock
CLIFF_NORTH = -0.05  # a cliff edge whose outward normal has ny below this is drawn as the north grass rim
CLIFF_TILT = 0.55    # the slabs' normals lean this far (radians) up from horizontal, for their light


def cliff_profile(rows, bump=False):
    """A cliff `rows` rows tall: the wall's height in px (its foot on row 14 of the last row), and its bump."""
    height = rows * T - 2 - (BUMP if bump else 0)
    # The top stands a px short of the drop, so on screen it runs on a px into the face row, where the
    # brow lies as a slope's does (a stair there covers it).
    return dict(rows=rows, height=height, top=height - 1, bump=bump)


def cliff_heights(R, x0, y0, w, h, margin, shift, profile):
    """
    `heights` for a cliff: z, ids (none), shade, rim rows — plus the fields the screen pass needs:
    per plan pixel the nearest edge's outward normal (nx, ny), the distance D inside the top's edge,
    and whether it is the bump.
    """
    Z = profile['height']
    W, H = w * T, h * T + margin
    X = np.arange(W)[None, :].repeat(H, 0) + x0 * T + 0.5
    Y = np.arange(H)[:, None].repeat(W, 1) + y0 * T + 0.5 - shift - Z
    loops = [outline.dedupe(outline.round_corners(loop)) for loop in outline.loops(R)]
    D, _, nx, ny = bank(loops, X, Y, T)
    z = np.where(D > 0, float(profile['top']), 0.0)
    ids = np.full(X.shape, -1)
    rock_z = np.zeros(X.shape)
    if profile['bump']:
        rubble(loops, X, Y, rock_z, ids)
    bump = rock_z > z
    z = np.maximum(z, rock_z)
    n = np.stack([nx * np.cos(CLIFF_TILT), ny * np.cos(CLIFF_TILT), np.full(X.shape, np.sin(CLIFF_TILT))], -1)
    # The rocks are lit by their real normals, as the slope's boulders are.
    gy, gx = np.gradient(rock_z)
    rn = np.stack([-gx, -gy, np.ones_like(z)], -1)
    n = np.where(bump[..., None], rn / np.linalg.norm(rn, axis=-1, keepdims=True), n)
    shade = (n @ LIGHT + SHADE_OFFSET) / SHADE_STEP
    # Anything leaning north at all is the grass rim (so a north edge's steps meander as grass, with no
    # side wall), and only an edge facing square across or south gets the side band.
    rim = (ny < CLIFF_NORTH) & (D > 0) & (D < RIM_ROWS)
    rim_row = np.where(rim, np.floor(D).astype(int), -1)
    return z, ids, shade, rim_row, dict(nx=nx, ny=ny, D=D, bump=bump, on=np.ones(X.shape, bool))


def rubble(loops, X, Y, rock_z, ids):
    """
    The bump's rocks into rock_z / ids: an elliptic dome every RUBBLE_STEP px of world x along each
    south-facing stretch of the top's outline (its rounded corners too, so the heap wraps them), sat
    on the wall's foot. Each rock's size comes from a hash of its spot within its cell, so a cell's rocks
    depend only on the outline near it.
    """
    x_lo, y_lo = X[0, 0], Y[0, 0]
    Hh, Ww = X.shape
    for pts in loops:
        n = len(pts)
        for i in range(n):
            (ax, ay), (bx, by) = pts[i], pts[(i + 1) % n]
            if ax - bx < 1e-9:
                continue                       # not running west: not south-facing
            L = math.hypot(bx - ax, by - ay)
            snx, sny = (by - ay) / L, (ax - bx) / L
            if sny < 0.15:
                continue
            # Along the foot, a rock every RUBBLE_STEP of x; round a corner, where the foot turns up the
            # side, every half step of y as well, so the heap wraps it.
            spots = [(k * RUBBLE_STEP, ay + (by - ay) * (k * RUBBLE_STEP - ax) / (bx - ax), k % RUBBLE_KINDS)
                     for k in range(math.ceil(bx / RUBBLE_STEP - 1e-9), math.ceil(ax / RUBBLE_STEP - 1e-9))]
            if abs(snx) > 0.4:
                half = RUBBLE_STEP / 2
                lo, hi = sorted((ay, by))
                spots += [(ax + (bx - ax) * (j * half - ay) / (by - ay), j * half, 100 + j % (2 * RUBBLE_KINDS))
                          for j in range(math.ceil(lo / half - 1e-9), math.ceil(hi / half - 1e-9))]
            # (a rock's look is a hash of its spot within the cell, so the heap repeats every cell and tiles)
            for rx, ry, k in spots:
                rng = random.Random(k * 7919 + 17)
                rx += RUBBLE['jitter'] * (2 * rng.random() - 1) * sny
                size = rng.random()            # one size for both, so a rock is a big boulder or a small stone
                along = RUBBLE['along'][0] + (RUBBLE['along'][1] - RUBBLE['along'][0]) * size
                crown = RUBBLE['height'][0] + (RUBBLE['height'][1] - RUBBLE['height'][0]) * (0.7 * size + 0.3 * rng.random())
                across = RUBBLE['across'] * (0.5 + 0.5 * sny)
                cx, cy = outline.snap(rx + snx * (BUMP - across)), outline.snap(ry + sny * (BUMP - across))
                r = int(along + 2)
                c0, c1 = max(0, int(cx - r - x_lo)), min(Ww, int(cx + r - x_lo) + 1)
                r0, r1 = max(0, int(cy - r - y_lo)), min(Hh, int(cy + r - y_lo) + 1)
                if c0 >= c1 or r0 >= r1:
                    continue
                Xs, Ys = X[r0:r1, c0:c1] - cx, Y[r0:r1, c0:c1] - cy
                a_ = Xs * -sny + Ys * snx
                c_ = Xs * snx + Ys * sny
                dome = crown * np.sqrt(np.clip(1 - (a_ / along) ** 2 - (c_ / across) ** 2, 0, 1))
                sub_z, sub_id = rock_z[r0:r1, c0:c1], ids[r0:r1, c0:c1]
                win = dome > sub_z
                sub_z[win] = dome[win]
                sub_id[win] = k
                rock_z[r0:r1, c0:c1], ids[r0:r1, c0:c1] = sub_z, sub_id


# Slabs on screen, 16-periodic both ways, so a wall row tiles along the face and down it: a fixed
# periodic Voronoi of SLAB_SEEDS, stretched across (slabs wider than tall), each slab one flat facet
# leaning its own way (SLAB_LEAN tones), lit along its upper edge and split from the next by a crevice.
SLAB_SEEDS = ((1, 2), (8, 4), (13, 0), (4, 10), (11, 12))
SLAB_LEAN = (0.3, -0.3, 0.1, -0.1, 0.25)
SLAB_STRETCH = 0.8   # x distances count this much: slabs run along the wall


def slab_map():
    """The slab id of each px of the 16x16 period (nearest seed on the torus), and its crevices."""
    ids = np.zeros((T, T), int)
    for v in range(T):
        for u in range(T):
            best = None
            for i, (sx, sy) in enumerate(SLAB_SEEDS):
                dx = min(abs(u - sx), T - abs(u - sx)) * SLAB_STRETCH
                dy = min(abs(v - sy), T - abs(v - sy))
                d = round((dx * dx + dy * dy) * 64)
                if best is None or d < best[0]:
                    best = (d, i)
            ids[v, u] = best[1]
    right, down = np.roll(ids, -1, 1), np.roll(ids, -1, 0)
    up, left = np.roll(ids, 1, 0), np.roll(ids, 1, 1)
    crevice = (ids != right) | (ids != down)
    lit = (ids != up) & ~crevice
    # Each slab two facets, split through its seed: the upper-left one toward the light.
    facet = np.zeros((T, T))
    for v in range(T):
        for u in range(T):
            sx, sy = SLAB_SEEDS[ids[v, u]]
            du = (u - sx + T // 2) % T - T // 2
            dv = (v - sy + T // 2) % T - T // 2
            facet[v, u] = 0.3 if du + 2 * dv < 0 else -0.25
    return ids, crevice, lit, facet


SLABS = slab_map()


def cliff_texture(wx, wy, shade, south, bump, D):
    """Per wall pixel (world screen coords): its key — a tone, or the crevice 'e0'."""
    ids, crevice, lit, facet = SLABS
    u, v = wx % T, wy % T
    sid = ids[v, u]
    s = shade + np.array(SLAB_LEAN)[sid] + facet[v, u] + np.where(lit[v, u], 0.6, 0.0)
    seam = crevice[v, u]
    # A side band: the same slabs, its inner px in the shadow of the brow.
    s = np.where(south, s, s + np.where(D > CLIFF_SIDE - 1.5, -0.5, 0.0))
    tone = np.clip(np.floor(s + 0.5).astype(int), 0, 4)
    keys = np.array([f'e{t}' for t in range(5)], object)[tone]
    keys[seam] = 'e0'
    return keys


NORTH_FRAY = [2, 2, 2, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2]   # px of grass bulging past a north edge, per px along it: one broad clump a cell
BROW_HANG = [0, 1, 2, 2, 1, 0, 0, 1, 1, 2, 3, 3, 2, 1, 0, 0]   # px of grass hanging over the rock, per px along the edge
# How the top's edge is drawn (swapped by `profile`): 'fray', grass — the clumps above — or one of
# EDGES, per px along the edge (16-periodic, so it tiles): `north` px past a north edge (-1: a bite into
# it), within NORTH_FRAY's reach so it draws in no other cell; `stones` a loose stone 2 px past it
# ({px: key}); `hang` px over the rock; `brow` 0 where the lip's highlight breaks to `notch`; `drip`
# px a vine or icicle runs down a south face below the lip (`drip_keys`: body, tip), `moss` px of moss
# on the rock under the lip; `foot` puddles at a face's foot: per row from its shadow down ({px: key}),
# in the shadow's cell. 'a' keys are the material's `accent` ramp.
EDGE = 'fray'
EDGES = {
    # Sand, gravel, dirt: a broken lip of sharp 1 px crumbs and bites, loose stones, hanging a px at most.
    'rough': dict(north=[1, 0, 1, 1, 0, -1, 0, 0, -1, 0, 0, 1, 0, 0, 2, 1], stones={1: 's3', 2: 's1', 12: 's2'},
                  hang=[0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0], brow=[1, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1, 0]),
    # Rock: square steps and flat runs, no hang, the lip split into facets.
    'angular': dict(north=[1, 1, 1, 1, 0, 0, 0, 0, -1, -1, -1, 0, 1, 1, 2, 2], stones={3: 's3', 4: 's1'},
                    hang=[0] * T, brow=[1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0], notch='O'),
    # Mud: a low, smooth lip sagging over the rock, puddles at the foot.
    'slumped': dict(north=[1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1],
                    hang=[1, 1, 2, 2, 2, 2, 2, 1, 1, 1, 1, 2, 2, 2, 1, 1],
                    foot=[{2: 'a0', 3: 'a0', 4: 'a1', 5: 'a0', 6: 'a0', 10: 'a0', 11: 'a1', 12: 'a0', 13: 'a0'},
                          {3: 'a0', 4: 'a0', 5: 'a1', 11: 'a0', 12: 'a0'}]),
    # Snow: a rounded cornice over the edge, icicles under it.
    'drift': dict(north=NORTH_FRAY, hang=[1, 2, 2, 2, 1, 1, 1, 1, 2, 2, 3, 3, 2, 2, 1, 1],
                  drip={2: 2, 5: 3, 6: 1, 11: 2, 12: 4, 14: 1}, drip_keys=('a1', 'a0')),
    # Ash: a charred, crumbling lip, cinders and an ember past it.
    'cinder': dict(north=[0, 1, 0, 1, 0, -1, 0, 0, 0, -1, 0, 1, 0, 1, 1, 0], stones={1: 's2', 3: 'a1', 12: 's1', 14: 's0'},
                   hang=[0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0], brow=[1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0]),
    # Grass with its south faces overgrown: the fray, and vines hanging down the rock.
    'overgrown': dict(drip={1: 8, 4: 4, 9: 11, 10: 5, 13: 7}, drip_keys=('a0', 'a1'),
                      moss=[2, 3, 2, 1, 0, 0, 1, 2, 3, 3, 2, 1, 0, 1, 2, 2]),
}
SHADE_OFFSET, SHADE_STEP = 0.85, 0.27     # N.L -> tone: -0.85 is tone 0, each 0.27 a tone lighter


def shifted(a, dy, dx, fill):
    """a shifted so out[y, x] = a[y + dy, x + dx], `fill` past the edge."""
    out = np.full(a.shape, fill, a.dtype)
    H, W = a.shape
    ys, yd = (slice(dy, H), slice(0, H - dy)) if dy >= 0 else (slice(0, H + dy), slice(-dy, H))
    xs, xd = (slice(dx, W), slice(0, W - dx)) if dx >= 0 else (slice(0, W + dx), slice(-dx, W))
    out[yd, xd] = a[ys, xs]
    return out


def render(R, x0, y0, w, h):
    """
    Draw plateau R over cells x0..x0+w-1, y0..y0+h-1: (keys, solid, behind) — a (h*16, w*16) array of
    colour keys (None = transparent), a bool array of the pixels that collide (the rock, the brow and
    the north edge), and the north edge's pixels — its grass, the tufts frayed past it and their
    outline — which someone standing north of it is behind.
    """
    z, ids, shade, rim_row = heights(R, x0, y0, w, h, margin=HEIGHT + 2)
    level = np.where(z > 0, 1, 0)
    return each(draw_heights(z, ids, shade, rim_row, level, x0, y0, w, h), lambda keys, solid, behind, _: (keys, solid, behind))


def each(out, f):
    """`f` of a render's arrays: of each style's, when EDGE is several (`draw_heights`)."""
    return {edge: f(*arrays) for edge, arrays in out.items()} if isinstance(out, dict) else f(*out)


MAX_LEVELS = 6    # the most levels one render may span, lowest hole to highest top


def level_heights(levels, x0, y0, w, h, margin, cliffs=None, walled=None):
    """
    The heightfield of a whole LEVEL map — `levels` {(x, y): level}, every other cell 0, negative for
    holes — as one level drawn on another: level k is the single-level bank of the cells at k or above,
    lifted k-1 levels and shifted as far south. Only differences matter (a hole is the ground round it
    raised a level), so levels are counted up from the lowest. Returns the same arrays as `heights` for
    the highest level at each pixel, plus `level`, which level that is (0 = the lowest ground), and the
    cliff wall fields (see `cliff_heights`; None without cliffs). A cliff (`outline.cliff_groups`) is drawn by
    one bank, with the level above its base: the levels it rises through draw nothing for its cells.
    `walled` (a bump flag, or None) makes a one-depth hole's surroundings one such cliff, down to its floor:
    a sunken water's cliff bank.
    """
    low = min(0, *levels.values())
    top_level = max(0, *levels.values()) - low
    if top_level > MAX_LEVELS:
        raise ValueError(f'{top_level} levels in one render: at most {MAX_LEVELS}')
    # Cells outside the map are at level 0, i.e. -low counted from the bottom: a hole's surroundings
    # are a plateau as wide as the render (and a few cells more, so its own edges never show).
    pad = 6
    def at(x, y):
        return levels.get((x, y), 0) - low
    W, H = w * T, h * T + margin
    z = np.zeros((H, W))
    ids = np.full((H, W), -1)
    shade = np.zeros((H, W))
    rim_row = np.full((H, W), -1)
    level = np.zeros((H, W), int)
    groups = [(g, b - low, t - low, bump) for g, b, t, bump in outline.cliff_groups(levels, cliffs)] if cliffs else []
    if walled is not None:
        ring = {(x, y) for x in range(x0 - pad, x0 + w + pad) for y in range(y0 - pad, y0 + h + pad) if at(x, y) >= 1}
        groups.append((ring, 0, top_level, walled))
    fields = None
    if groups:
        fields = dict(nx=np.zeros((H, W)), ny=np.zeros((H, W)), D=np.zeros((H, W)), bump=np.zeros((H, W), bool),
                      on=np.zeros((H, W), bool), topz=np.zeros((H, W)), own=np.zeros((H, W), bool),
                      base=np.zeros((H, W)), clevel=np.zeros((H, W), int), cshade=np.zeros((H, W)))
    # Where each level's bank stands (and so how far it is shifted south): on the level below's top —
    # HEIGHT a level, or a cliff's full height for the levels on top of a cliff.
    lift, on_cliff = {1: 0}, {}
    for k in range(1, top_level + 1):
        Rk = {(x, y) for x in range(x0 - pad, x0 + w + pad) for y in range(y0 - pad, y0 + h + pad) if at(x, y) >= k}
        parts = []
        lift.setdefault(k + 1, lift[k] + HEIGHT)
        for g, base, top, bump in groups:
            if base < k <= top:
                Rk -= g
                if Rk & {(x + dx, y + dy) for x, y in g for dx in (-1, 0, 1) for dy in (-1, 0, 1)}:
                    raise ValueError(f'level {k} stands beside a cliff it is inside')
            if k == base + 1:
                profile = cliff_profile(top - base, bump)
                parts.append((g, top, profile))
                if top + 1 in on_cliff and lift[top + 1] != lift[k] + profile['top']:
                    raise ValueError(f'two cliffs lift level {top + 1} differently: one placement a render')
                lift[top + 1] = lift[k] + profile['top']
                on_cliff.setdefault(top + 1, set()).update(g)
        # A level above a cliff stands on it: anything else at that level would be lifted with it.
        if k in on_cliff and not Rk <= on_cliff[k]:
            raise ValueError(f'level {k} is on a cliff and off it: one placement a render')
        if Rk:
            parts.insert(0, (Rk, k, None))
        for cells, lv, profile in parts:
            if profile is None:
                zk, ik, sk, rk = heights(cells, x0, y0, w, h, margin, shift=lift[k])
                fk, full = None, HEIGHT
            else:
                zk, ik, sk, rk, fk = cliff_heights(cells, x0, y0, w, h, margin, lift[k], profile)
                full = profile['top']
            lifted = np.where(zk > 0, lift[k] + zk, 0)
            win = lifted > z
            z = np.where(win, lifted, z)
            ids = np.where(win, np.where(ik >= 0, ik + k * 100000, -1), ids)
            shade = np.where(win, sk, shade)
            rim_row = np.where(win, rk, rim_row)
            level = np.where(win, lv, level)
            if fields is not None:
                # A part standing on a cliff keeps the cliff's wall fields under it: its column, drawn
                # down past its own base, is the cliff's wall there (`draw_heights`).
                fields['topz'][win] = lift[k] + full
                fields['base'][win] = lift[k]
                fields['own'][win] = fk is not None
                if fk is not None:
                    for name in ('nx', 'ny', 'D', 'bump', 'on'):
                        fields[name][win] = fk[name][win]
                    fields['clevel'][win] = lv
                    fields['cshade'][win] = sk[win]
    return z, ids, shade, rim_row, level, fields


def render_levels(levels, x0, y0, w, h, cliffs=None, walled=None, plain=False):
    """
    Like `render`, for a level map (see `level_heights`): plateaus stacked on plateaus, and holes.
    Returns (keys, solid, behind, surface): `surface` is, per pixel, the absolute level whose TOP a
    top-coloured pixel (grass, its brow, a tuft) belongs to — so a hole's floor can be another ground
    (dirt) with its own edges drawn in its own colours.
    """
    if cliffs and walled is None and not plain and outline.cliff_mode(levels, cliffs) == 'composite':
        return render_composite_cliffs(levels, x0, y0, w, h, cliffs)
    z, ids, shade, rim_row, level, fields = level_heights(levels, x0, y0, w, h, margin=(MAX_LEVELS + 1) * HEIGHT + 2,
                                                          cliffs=cliffs, walled=walled)
    low = min(0, *levels.values())
    # A hole's floor cells get the dirt ground's full tile (the map generator's `finishHoleFloors`),
    # so a piece paints no floor inside them: what it draws there sorts over the player.
    floor_cells = np.zeros((h * T, w * T), bool)
    for (x, y), lv in levels.items():
        if lv < 0 and x0 <= x < x0 + w and y0 <= y < y0 + h:
            floor_cells[(y - y0) * T:(y - y0 + 1) * T, (x - x0) * T:(x - x0 + 1) * T] = True
    return each(draw_heights(z, ids, shade, rim_row, level, x0, y0, w, h, dirt_below=-low, floor_cells=floor_cells, fields=fields),
                lambda keys, solid, behind, surface: (keys, solid, behind, surface + low))


def render_composite_cliffs(levels, x0, y0, w, h, cliffs):
    """
    A cliff map whose cliffs meet slopes, step or differ in height (`outline.cliff_zones`): the ordinary slope render of the
    map, with each cliff kind's wall (a stand-alone plain cliff of its top) cut in over the cells round its edges - its core
    cells, and the cells beside them where its render differs (the bump wrapping a corner) - except cells of a slope edge.
    """
    full = render_levels(levels, x0, y0, w, h)
    kinds, slope = outline.cliff_zones(levels, cliffs)
    walls = []     # per kind: a render over the top's own bounding box, and that box
    for a, b, U, bump, core in kinds:
        cx0, cy0 = max(x0, min(x for x, _ in U) - 3), max(y0, min(y for _, y in U) - 3)
        cx1, cy1 = min(x0 + w, max(x for x, _ in U) + 5), min(y0 + h, max(y for _, y in U) + 8)
        walls.append((render_levels({c: min(levels[c], a) - b for c in U}, cx0, cy0, cx1 - cx0, cy1 - cy0, cliffs={c: bump for c in U}, plain=True), (cx0, cy0, cx1, cy1)))
    cut = lambda full, renders: cut_in_walls(levels, x0, y0, w, h, kinds, slope, full, renders)
    if isinstance(full, dict):
        return {edge: cut(full[edge], [(r[edge],) + box for r, box in walls]) for edge in full}
    return cut(full, [(r,) + box for r, box in walls])


def cut_in_walls(levels, x0, y0, w, h, kinds, slope, full, renders):
    """`render_composite_cliffs` in one edge style: `full` the map's slope render, `renders` per kind (its render, cx0, cy0, cx1, cy1)."""
    keys, solid, behind, surface = [a.copy() for a in full]
    base = keys.copy()
    owner = {}
    for i, (a, b, U, bump, core) in enumerate(kinds):
        owner.update({c: i for c in core})
    sl = lambda cy, cx: (slice(cy * T, (cy + 1) * T), slice(cx * T, (cx + 1) * T))
    inside = lambda i, c: renders[i][1] <= c[0] < renders[i][3] and renders[i][2] <= c[1] < renders[i][4]
    cell = lambda i, c: sl(c[1] - renders[i][2], c[0] - renders[i][1])
    for i, (a, b, U, bump, core) in enumerate(kinds):
        for (x, y) in sorted(core):
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    c = (x + dx, y + dy)
                    if c in owner or c in slope or levels.get(c, 0) != b or not inside(i, c) or not (x0 <= c[0] < x0 + w and y0 <= c[1] < y0 + h):
                        continue
                    if dx and (levels.get((c[0], c[1] - 1), 0) != b or levels.get((c[0], c[1] + 1), 0) != b):
                        continue    # beside a wall's corner only: not where other ground's own edge runs
                    if (renders[i][0][0][cell(i, c)] != base[sl(c[1] - y0, c[0] - x0)]).any():
                        owner[c] = i
    for c, i in owner.items():
        if inside(i, c) and x0 <= c[0] < x0 + w and y0 <= c[1] < y0 + h:
            for dst, src in zip((keys, solid, behind, surface), renders[i][0]):
                dst[sl(c[1] - y0, c[0] - x0)] = src[cell(i, c)]
    return keys, solid, behind, surface


def draw_heights(z, ids, shade, rim_row, level, x0, y0, w, h, dirt_below=0, floor_cells=None, fields=None):
    """The screen pass shared by one level and many: painter's projection, tones, outlines, brow, fray."""
    Hs, Ws = h * T, w * T
    rows = z.shape[0]
    # Painter's, north to south: world row j, height k, draws at screen row j - k.
    # A pixel shows the last that draws it, i.e. the one from the southernmost world row: per height k, all rows at once.
    src = np.full((Hs, Ws), -1, int)
    zi = np.floor(z + 0.5).astype(int)
    pos = z > 0
    rows_j = np.arange(rows)[:, None]
    for k in range(0, int(zi.max()) + 1):
        j1 = min(rows, Hs + k)
        if k < j1:
            seg = src[0:j1 - k]
            np.maximum(seg, np.where((zi[k:j1] >= k) & pos[k:j1], rows_j[k:j1], -1), out=seg)
    drawk = np.where(src >= 0, src - np.arange(Hs)[:, None], 0)
    drawn = src >= 0
    sj = np.clip(src, 0, rows - 1)
    ci = np.arange(Ws)[None, :].repeat(Hs, 0)
    lvl = np.where(drawn, level[sj, ci], 0)
    sh_px, rim_px = shade[sj, ci], rim_row[sj, ci]
    if fields is not None:
        # Drawn below the base of what stands on a cliff: the cliff's own wall.
        support = drawn & fields['on'][sj, ci] & ~fields['own'][sj, ci] & (drawk < fields['base'][sj, ci] - 0.5)
        lvl = np.where(support, fields['clevel'][sj, ci], lvl)
        sh_px = np.where(support, fields['cshade'][sj, ci], sh_px)
        rim_px = np.where(support, -1, rim_px)
    # A flat top is a pixel at its own level's full height; anything else drawn is rock or bank.
    top = drawn & (z[sj, ci] >= (lvl * HEIGHT if fields is None else fields['topz'][sj, ci]) - 1e-6)
    if fields is not None:
        # A cliff: its wall is what is drawn below its source's top (a vertical extrusion); of its top,
        # the px along a side are the side wall's band and those along the north the grass rim.
        cl = drawn & fields['on'][sj, ci] & (fields['own'][sj, ci] | support)
        below = z[sj, ci] - drawk > 0.5
        side = (np.abs(fields['nx'][sj, ci]) > np.abs(fields['ny'][sj, ci])) & (fields['ny'][sj, ci] >= CLIFF_NORTH)
        band = side & (fields['D'][sj, ci] < CLIFF_SIDE)
        top = np.where(cl, top & ~below & ~band & (rim_px < 0), top)
    wall = drawn & ~top
    bid = np.where(wall, ids[sj, ci], -2)
    tone = np.clip(np.floor(sh_px + 0.5).astype(int), 0, 4)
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
    if fields is not None:
        # A cliff's wall: its slabs, by where the pixel is on screen.
        cw = wall & cl
        fnx, fny = fields['nx'][sj, ci], fields['ny'][sj, ci]
        wyy = np.arange(Hs)[:, None].repeat(Ws, 1) + y0 * T
        tex = cliff_texture(ci + x0 * T, wyy, sh_px, np.abs(fny) >= np.abs(fnx), fields['bump'][sj, ci],
                            fields['D'][sj, ci])
        rocks = fields['bump'][sj, ci]
        keys[cw & ~rocks] = tex[cw & ~rocks]
        # A nearer wall over a farther one (a face in front of one set back): the nearer one's outline.
        far = np.zeros((Hs, Ws), bool)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            far |= cw & ~rocks & shifted(cw & ~rocks, dy, dx, False) & (shifted(srcrow, dy, dx, -10 ** 6) > srcrow + 3)
        keys[far] = 'O'
        # The bump's rocks are outlined against the wall behind them, as a boulder is against the brow.
        rim_r = rocks & wall & (shifted(cw & ~rocks, -1, 0, False) | shifted(cw & ~rocks, 0, 1, False) | shifted(cw & ~rocks, 0, -1, False))
        keys[rim_r] = 'O'
    # A north-facing slope drops AWAY from the camera, so none of it can be seen: it is drawn as the
    # top's own grass, and the edge is only the grass ending (outlined, frayed below).
    north = wall & (rim_px >= 0)
    keys[north] = 't1'
    # Outlines: rock against lower ground (the ground, or a lower level's top), and under the brow.
    ground = ~drawn
    def lower(dy, dx):
        """Where the pixel at (dy, dx) is ground lower than this pixel's level: none, or a lower top."""
        return shifted(ground, dy, dx, True) | (shifted(top, dy, dx, False) & (shifted(lvl, dy, dx, 0) < lvl))
    below_any = lower(1, 0) | lower(-1, 0) | lower(0, 1) | lower(0, -1)
    edge = wall & (below_any | (shifted(top, -1, 0, False) & (shifted(lvl, -1, 0, 0) == lvl)))
    keys[edge] = 'O'
    # The brow: a grass highlight along the top's edge, over its own level's rock only (a lower top
    # under a higher face gets that face's shadow instead).
    own = wall & ~north
    brow = top & ((shifted(own, 1, 0, False) & (shifted(lvl, 1, 0, 0) == lvl)) | (shifted(own, 0, 1, False) & (shifted(lvl, 0, 1, 0) == lvl))
                  | (shifted(own, 0, -1, False) & (shifted(lvl, 0, -1, 0) == lvl)) | (shifted(own, -1, 0, False) & (shifted(lvl, -1, 0, 0) == lvl)))
    keys[brow] = 't2'
    base = keys

    def finish(edge):
        """The rest, in edge style `edge`: what the edge styles (EDGES) draw differently is all past this point."""
        keys = base.copy()
        style = EDGES.get(edge, {})
        # A ragged brow: along the edge, the grass hangs over the rock in rounded clumps (BROW_HANG px,
        # by the coordinate along the edge, 16-periodic so it tiles), its highlight on the clumps' tips.
        # Painted here, inline: the ground tiles under the top are never touched.

        def hang_into(cells, step, along):
            for yy, xx in cells:
                h_ = style.get('hang', BROW_HANG)[along(yy, xx) % T]
                if not style.get('brow', [1] * T)[along(yy, xx) % T]:
                    keys[yy, xx] = style.get('notch', 't0')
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
                # A vine or icicle down a south face, from under the lip, over the rock only, in its cell.
                n_ = style.get('drip', {}).get(along(yy, xx) % T, 0) if step == (1, 0) else 0
                for k in range(1, (style['moss'][along(yy, xx) % T] if 'moss' in style and step == (1, 0) else 0) + 1):
                    ty = yy + h_ + k
                    if ty // T != yy // T or not wall[ty, xx]:
                        break
                    if keys[ty, xx] != 'O':
                        keys[ty, xx] = 'a1' if k == 1 else 'a0'
                for k in range(1, n_ + 1):
                    ty = yy + h_ + k
                    if ty // T != yy // T or not wall[ty, xx]:
                        break
                    keys[ty, xx] = style['drip_keys'][k == n_ or k % 3 == 0]

        wx_ = lambda yy, xx: x0 * T + xx
        wy_ = lambda yy, xx: y0 * T + yy
        hang_into(zip(*np.nonzero(brow & shifted(wall, 1, 0, False))), (1, 0), wx_)
        hang_into(zip(*np.nonzero(brow & shifted(wall, 0, 1, False) & ~shifted(wall, 1, 0, False))), (0, 1), wy_)
        hang_into(zip(*np.nonzero(brow & shifted(wall, 0, -1, False) & ~shifted(wall, 1, 0, False))), (0, -1), wy_)
        # The north edge frays like the south brow: rounded clumps of the top's grass bulge past its edge
        # over the low ground behind (NORTH_FRAY px per column along the edge, 16-periodic so it tiles),
        # their tips lit, and the outline is traced round them, so it stays one unbroken line.
        tuft = np.zeros((Hs, Ws), bool)
        surface = lvl.copy()
        lower_north = lower(-1, 0)
        # A hole's floor cells are the dirt ground's full tile, but past them — between a rim's outline and
        # the edge of its own cell — the ground is grass: floor within FLOOR_PAINT px of anything of a
        # higher level, outside the floor cells, is painted solid in the floor's own colour (levels below
        # `dirt_below` are dirt floors), the same colour as the full tile, so it joins it unseen.
        if dirt_below:
            higher = drawn & ~(top & (lvl < dirt_below))
            near = higher.copy()
            for _ in range(FLOOR_PAINT):
                near = near | shifted(near, 1, 0, False) | shifted(near, -1, 0, False) | shifted(near, 0, 1, False) | shifted(near, 0, -1, False)
            empty = (keys == None)   # noqa: E711 - per pixel
            floor = empty & (ground | top) & (lvl < dirt_below) & near & ~floor_cells
            keys[floor] = 't1'
        stones = []
        for yy, xx in zip(*np.nonzero(north & (keys == 'O') & lower_north)):
            f = style.get('north', NORTH_FRAY)[(x0 * T + xx) % T]
            if (x0 * T + xx) % T in style.get('stones', {}):
                stones.append((yy - 2, xx, yy))
            if f < 0 and yy + 1 < Hs and north[yy + 1, xx]:
                keys[yy, xx], keys[yy + 1, xx] = None, 'O'
            if f <= 0:
                continue
            keys[yy, xx] = 't1'
            for k in range(1, f + 1):
                ty = yy - k
                if ty < 0 or not (ground[ty, xx] or (top[ty, xx] and lvl[ty, xx] < lvl[yy, xx])):
                    break
                keys[ty, xx] = 't2' if k == f else 't1'
                tuft[ty, xx] = True
                surface[ty, xx] = lvl[yy, xx]
        under = ground | top
        ring = under & ~tuft & ~brow & (shifted(tuft, 1, 0, False) | shifted(tuft, -1, 0, False) | shifted(tuft, 0, 1, False) | shifted(tuft, 0, -1, False))
        keys[ring] = 'O'
        for ty, xx, yy in stones:
            if ty >= 0 and keys[ty, xx] is None and keys[ty + 1, xx] is None and (ground[ty, xx] or (top[ty, xx] and lvl[ty, xx] < lvl[yy, xx])):
                keys[ty, xx] = style['stones'][(x0 * T + xx) % T]
        # Cast shadow under the foot: on the ground, or on the lower top a higher face stands on.
        shadow = (ground | (top & (shifted(lvl, -1, 0, 0) > lvl))) & shifted(wall, -1, 0, False) & ~tuft & ~ring
        keys[shadow] = 'sh'
        rows_ = np.arange(Hs)[:, None]
        for d, puddle in enumerate(style.get('foot', [])):
            at = shifted(shadow, -d, 0, False) & (rows_ // T == (rows_ - d) // T)
            if d:
                at &= (keys == None)   # noqa: E711 - per pixel
            for u, k in puddle.items():
                keys[at & ((x0 * T + np.arange(Ws)[None, :]) % T == u)] = k
        solid = wall | brow
        return keys, solid, north | tuft | ring, surface
    # EDGE may be several styles: the arrays per style, the shared pass drawn once.
    return {edge: finish(edge) for edge in EDGE} if isinstance(EDGE, tuple) else finish(EDGE)
