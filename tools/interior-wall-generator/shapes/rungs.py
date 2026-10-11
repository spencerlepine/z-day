"""
The shape ladder: rising bumpiness, each rung in three versions (A/B/C) for the human to steer between.

Every function takes a `Scene` and returns the shaped wall layer (RGBA uint8, same size). They read the template
class of each pixel (cap / face) and the floor under the plan, never a material name, so a shape works on any
palette. Shape is shown by cel shading (tone steps of the wall's own colour: lit north-west, shaded south-east)
and by adding or removing wall pixels, including pixels on the floor in front of the wall.
"""
import numpy as np

from materials import periodic_noise
from shapes.ops import E, N, S, W, Layer, depth, dome, hv, nb, tone
from template import CAP, FACE, T

LIT, DARK = 1.2, 0.8


def flat(sc):
    return sc.wall.copy()


# --- 1. rounded-top ---------------------------------------------------------------------------------------

def convex_corners(M):
    for ay in (-1, 1):
        for bx in (-1, 1):
            m = M & ~nb(M, 0, ay) & ~nb(M, bx, 0)
            for y, x in zip(*np.nonzero(m)):
                yield ay, bx, int(x), int(y)


def round_corners(L, M0, size, amount):
    """Cut every convex corner of the silhouette, then step the new edge's tone by which way it faces."""
    cut, edge = ([(0, 0)], [(1, 0), (0, 1)]) if size == 2 else ([(0, 0), (1, 0), (0, 1)], [(2, 0), (1, 1), (0, 2)])
    lit, dark = 1 + amount, 1 - amount
    for ay, bx, x, y in convex_corners(M0):
        P = lambda u, v: (x - bx * u, y - ay * v)
        if not all(L.inside(*P(u, v)) and M0[P(u, v)[1], P(u, v)[0]] for u, v in cut + edge):
            continue
        fa, fb = (lit if ay < 0 else dark), (lit if bx < 0 else dark)
        for u, v in cut:
            L.a[P(u, v)[1], P(u, v)[0]] = 0
        for u, v in edge:
            px, py = P(u, v)
            L.rgb[py, px] = tone(L.rgb[py, px], fa if v == 0 else fb if u == 0 else (fa + fb) / 2)


def fillets(L, M0):
    """Concave corners (where two wall faces meet) get a one-pixel fillet, a step shaded."""
    for d1 in (N, S):
        for d2 in (W, E):
            m = ~M0 & nb(M0, *d1) & nb(M0, *d2) & nb(M0, d1[0] + d2[0], d1[1] + d2[1])
            for y, x in zip(*np.nonzero(m)):
                avg = (L.rgb0[y + d1[1], x + d1[0]] + L.rgb0[y + d2[1], x + d2[0]]) / 2
                L.paint(int(x), int(y), tone(avg, 0.9))


def rounded(sc, ver):
    L = Layer(sc.wall)
    M0 = L.M.copy()
    if ver == 'A':    # radius 2, convex corners only, subtle
        round_corners(L, M0, 2, 0.12)
    elif ver == 'B':  # radius 3, a clearer round with a lit rim
        round_corners(L, M0, 3, 0.22)
    else:             # radius 2, inside corners filleted too, and a lit lip along the cap's north edge
        round_corners(L, M0, 2, 0.14)
        fillets(L, M0)
        lip = sc.capish & (depth(M0, N, 2) == 1)
        L.rgb[lip] = tone(L.rgb[lip], 1.1)
    return L.out()


# --- 2. bevel-chamfer -------------------------------------------------------------------------------------

def chamfer(L, M0, size, lit=LIT, dark=DARK):
    for ay, bx, x, y in convex_corners(M0):
        P = lambda u, v: (x - bx * u, y - ay * v)
        cut = [(u, v) for u in range(size) for v in range(size) if u + v < size]
        diag = [(u, size - u) for u in range(size + 1)]
        if not all(L.inside(*P(u, v)) and M0[P(u, v)[1], P(u, v)[0]] for u, v in cut + diag):
            continue
        fa, fb = (lit if ay < 0 else dark), (lit if bx < 0 else dark)
        for u, v in cut:
            L.a[P(u, v)[1], P(u, v)[0]] = 0
        for u, v in diag:
            px, py = P(u, v)
            L.rgb[py, px] = tone(L.rgb[py, px], (fa + fb) / 2)


def bevel(sc, ver):
    L = Layer(sc.wall)
    M0 = L.M.copy()
    cap = sc.capish
    d = {k: depth(M0, v, 3) for k, v in (('N', N), ('S', S), ('W', W), ('E', E))}
    cap_bottom = cap & ~nb(cap, 0, 1)
    cap_bottom2 = cap & ~nb(cap, 0, 2) & ~cap_bottom
    f = np.ones(M0.shape)
    if ver == 'A':    # cap only: a one pixel bevel, north-west lit, south-east and the cap's lip shaded
        lit = cap & ((d['N'] == 1) | (d['W'] == 1))
        dark = cap & ((d['S'] == 1) | (d['E'] == 1) | cap_bottom)
        f[lit], f[dark], f[lit & dark] = 1.3, 0.72, 1.0
    elif ver == 'B':  # one pixel bevel on cap and face, corners chamfered at 45 degrees
        lit = M0 & ((d['N'] == 1) | (d['W'] == 1))
        dark = M0 & ((d['S'] == 1) | (d['E'] == 1)) | cap_bottom
        f[lit], f[dark], f[lit & dark] = 1.24, 0.7, 1.0
        L.rgb[M0] = tone(L.rgb[M0], f[M0])
        chamfer(L, M0, 3)
        return L.out()
    else:             # the full frame: two pixels, strong, on cap and face alike
        lit1, lit2 = (d['N'] == 1) | (d['W'] == 1), (d['N'] == 2) | (d['W'] == 2)
        dark1, dark2 = (d['S'] == 1) | (d['E'] == 1) | cap_bottom, (d['S'] == 2) | (d['E'] == 2) | cap_bottom2
        f[lit2], f[dark2], f[lit2 & dark2] = 1.14, 0.78, 1.0
        f[lit1], f[dark1], f[lit1 & dark1] = 1.38, 0.5, 0.9
    L.rgb[M0] = tone(L.rgb[M0], f[M0])
    return L.out()


# --- 3. rough-damaged -------------------------------------------------------------------------------------

BROKEN = np.array([220.0, 214.0, 200.0])


def facet(c, lit):
    """Freshly broken stone: paler than the weathered surface, lit or shaded by the plane it faces."""
    c = np.asarray(c, float)
    return tone(c * 0.9 + BROKEN * 0.1, 1.28) if lit else tone(c, 0.58)


def pick_sites(mask, salt, density, X, Y, gap=4):
    chosen = []
    for y, x in zip(*np.nonzero(mask & (hv(salt, X, Y) < density))):
        if all(abs(x - cx) + abs(y - cy) > gap for cx, cy in chosen):
            chosen.append((int(x), int(y)))
    return chosen


def chip(L, M0, opens, x, y, s):
    """One break: the outer pixels fall away, the rest of the notch is two planes of exposed broken stone."""
    o = next((d for d in (N, W, E, S) if opens[d][y, x]), None)
    if o is None:
        return
    inward = (-o[0], -o[1])
    tangent = (1, 0) if o[0] == 0 else (0, 1)
    thickness = depth(M0[max(0, y - 9):y + 10, max(0, x - 9):x + 10], inward, 9)[min(y, 9), min(x, 9)]
    if thickness != 0 and thickness < s + 2:
        return
    for k in range(s):
        wl = s - k - int(hv('cl', x + k, y + k) > 0.55)
        wr = s - k - int(hv('cr', x - k, y + k) > 0.55)
        for j in range(-wl, wr + 1):
            px, py = x + inward[0] * k + tangent[0] * j, y + inward[1] * k + tangent[1] * j
            if not (L.inside(px, py) and M0[py, px]):
                continue
            if k == 0 and opens[o][py, px]:
                L.a[py, px] = 0
                continue
            c = L.rgb0[py, px]
            if j == 0:
                L.rgb[py, px] = tone(c, 1.05 - 0.04 * k)
            else:
                L.rgb[py, px] = facet(c, j < 0) * (1 - 0.04 * k)


def rough(sc, ver):
    L = Layer(sc.wall)
    M0 = L.M.copy()
    H, Wd = M0.shape
    Y, X = np.mgrid[0:H, 0:Wd]
    cls = sc.cls
    opens = {d: M0 & ~nb(M0, *d) for d in (N, S, W, E)}
    any_open = opens[N] | opens[W] | opens[E]
    cap = sc.capish
    if ver == 'A':    # the cap's outer edge chips, nothing else
        for x, y in pick_sites(cap & any_open, 'chipA', 0.3, X, Y, gap=9):
            chip(L, M0, opens, x, y, 2 + int(hv('szA', x, y) > 0.7))
    elif ver == 'B':  # chips round the whole silhouette, plus hairline cracks across the face
        for x, y in pick_sites(M0 & any_open & ~opens[S], 'chipB', 0.2, X, Y, gap=8):
            chip(L, M0, opens, x, y, 2 + int(hv('szB', x, y) > 0.7))
        for x, y in pick_sites((cls == FACE) & M0 & (depth(M0, N, 4) >= 3), 'crack', 0.07, X, Y, gap=6):
            sg = 1 if hv('cs', x, y) > 0.5 else -1
            for i in range(7):
                px, py = x + (i // 2) * sg, y + i
                if L.inside(px, py) and cls[py, px] == FACE and M0[py, px]:
                    L.rgb[py, px] = tone(L.rgb0[py, px], 0.6)
                    if L.inside(px - 1, py) and cls[py, px - 1] == FACE and M0[py, px - 1]:
                        L.rgb[py, px - 1] = tone(L.rgb0[py, px - 1], 1.2)
    else:             # big breaks, and the rubble that fell from them lying on the floor
        for x, y in pick_sites(M0 & any_open, 'chipC', 0.14, X, Y, gap=9):
            chip(L, M0, opens, x, y, 3 + int(hv('szC', x, y) > 0.5))
        foot = M0 & opens[S] & nb(sc.floor, 0, 1) & ~sc.capish
        for x, y in pick_sites(foot, 'rub', 0.08, X, Y, gap=6):
            base = L.rgb0[max(0, y - 2), x]
            dome(L, x + 0.5, y + 2.3, 1.6 + hv('rb', x, y), 1.3 + 0.5 * hv('rb2', x, y), tone(base, 1.05), boost=1.1)
    return L.out()


# --- 4. bumpy-varying -------------------------------------------------------------------------------------

def foot_colour(L, M0, x, y):
    rows = [(x, yy) for yy in (y - 2, y - 1) if L.inside(x, yy) and M0[yy, x]]
    return np.mean([L.rgb0[yy, xx] for xx, yy in rows], axis=0) if rows else L.rgb0[y, x]


def bulge_south(L, M0, sc, prof):
    """The wall's foot pushed out over the floor: a different depth in every column, shaded as a volume."""
    foot = M0 & ~nb(M0, 0, 1) & nb(sc.floor, 0, 1) & ~sc.capish
    for y0, x in zip(*np.nonzero(foot)):
        x, y0 = int(x), int(y0)
        L.own(x // T, y0 // T)
        d = prof(x)
        base = foot_colour(L, M0, x, y0)
        L.rgb[y0, x] = tone(base, 0.94)
        for k in range(1, d + 1):
            if M0[y0 + k, x]:
                break
            f = 0.66 if k == d else 0.94 - 0.05 * (k - 1)
            if prof(x - 1) < k:
                f *= 1.18
            elif prof(x + 1) < k:
                f *= 0.8
            L.paint(x, y0 + k, tone(base, f))
        L.shadow(x, y0 + d + 1, 84)
        L.shadow(x, y0 + d + 2, 42)


def bulge_sides(L, M0, sc, amount):
    for dx in (-1, 1):
        edge = M0 & ~nb(M0, dx, 0) & nb(sc.floor, dx, 0)
        ext = lambda y: int(amount * periodic_noise(('bumpside', dx), 0, int(y) % T, 4))
        for y, x in zip(*np.nonzero(edge)):
            x, y = int(x), int(y)
            e = ext(y)
            base = L.rgb0[y, x - dx] if M0[y, x - dx] else L.rgb0[y, x]
            for k in range(1, e + 1):
                if M0[y, x + dx * k]:
                    break
                f = 1.0 if k < e else (1.14 if dx < 0 else 0.86)
                if ext(y - 1) < e:
                    f *= 1.18
                elif ext(y + 1) < e:
                    f *= 0.8
                L.paint(x + dx * k, y, tone(base, f))
            if dx > 0 and e:
                L.shadow(x + e + 1, y, 60)


def bumpy(sc, ver):
    L = Layer(sc.wall)
    M0 = L.M.copy()
    if ver == 'A':    # a gentle swell along the foot, 0-2px
        bulge_south(L, M0, sc, lambda x: int(periodic_noise('bump', x, 0, 4) * 3))
    elif ver == 'B':  # the foot swells 0-3px and the side walls wobble 0-2px into the room
        bulge_south(L, M0, sc, lambda x: int(periodic_noise('bumpB', x, 0, 4) * 4))
        bulge_sides(L, M0, sc, 3)
    else:             # pillows: rounded lobes 8px wide, up to 4px deep, with gaps between
        def prof(x):
            j, u = x // 8, ((x % 8) - 3.5) / 4.2
            return int(round((2 + 2 * hv('pil', (j % 2) * 8, 0)) * max(0.0, 1 - u * u) ** 0.5))
        bulge_south(L, M0, sc, prof)
        bulge_sides(L, M0, sc, 3)
    return L.out()


# --- 5. rocky-low-poly ------------------------------------------------------------------------------------

def facet_map(n, key):
    """16-periodic Voronoi: facet id, tone, and the gap to the next facet, per px of the 16x16 period."""
    seeds = [((i + 0.15 + 0.7 * hv(key, i, j)) * T / n, (j + 0.15 + 0.7 * hv(key + 'y', i, j)) * T / n)
             for i in range(n) for j in range(n)]
    ids = np.zeros((T, T), int)
    gap = np.zeros((T, T))
    for y in range(T):
        for x in range(T):
            ds = sorted(((min(abs(x - sx), T - abs(x - sx))) ** 2 + (min(abs(y - sy), T - abs(y - sy))) ** 2, i)
                        for i, (sx, sy) in enumerate(seeds))
            ids[y, x] = ds[0][1]
            gap[y, x] = ds[1][0] ** 0.5 - ds[0][0] ** 0.5
    return ids, gap


def facets(L, M0, sc, n, key, strength=1.0):
    ids, gap = facet_map(n, key)
    H, Wd = M0.shape
    Y, X = np.mgrid[0:H, 0:Wd]
    ID, G = ids[Y % T, X % T], gap[Y % T, X % T]
    levels = np.array([0.84, 0.92, 1.0, 1.08, 1.16])
    f = 1 + (levels[(hv(key + 't', ID % T, ID // T) * 5).astype(int) % 5] - 1) * strength
    f = np.where(ID != np.roll(ID, 1, 0), f * 1.18, f)
    f = np.where(ID != np.roll(ID, -1, 0), f * 0.84, f)
    f = np.where(G < 0.9, f * 0.8, f)
    m = M0 & ((sc.cls == CAP) | (sc.cls == FACE))
    L.rgb[m] = tone(L.rgb[m], f[m])


def footings(L, M0, sc, n, rx, ry, ofs, side=None, loose=0):
    """Rounded stones sat on the wall's foot and spilling onto the floor, like the outdoor cliff's foot."""
    H, Wd = M0.shape
    foot = M0 & ~nb(M0, 0, 1) & nb(sc.floor, 0, 1) & ~sc.capish
    step = T / n
    for gx in range(0, Wd, T):
        for i in range(n):
            cx = gx + (i + 0.5) * step
            col = int(cx)
            r_x = rx * (0.85 + 0.3 * hv('frx', i, 0))
            r_y = ry * (0.85 + 0.3 * hv('fry', i, 1))
            for y0 in np.nonzero(foot[:, col])[0]:
                y0 = int(y0)
                base = np.mean([L.rgb0[yy, xx] for xx in range(col - 1, col + 2) for yy in (y0 - 3, y0 - 2, y0 - 1)
                                if M0[yy, xx]] or [L.rgb0[y0, col]], axis=0)
                dome(L, cx, y0 + ofs, r_x, r_y, base)
                if loose and hv('loose', i, 2) > 0.4:
                    dome(L, cx + step * 0.5, y0 + ofs + r_y * 0.6, loose, loose * 0.8, base * 0.95, boost=1.0)
    if side:
        sn, srx, sry = side
        sstep = T / sn
        for dx in (-1, 1):
            edge = M0 & ~nb(M0, dx, 0) & nb(sc.floor, dx, 0)
            for gy in range(0, H, T):
                for i in range(sn):
                    cy = gy + (i + 0.5) * sstep
                    for x in np.nonzero(edge[int(cy)])[0]:
                        x = int(x)
                        base = L.rgb0[int(cy), x - dx] if M0[int(cy), x - dx] else L.rgb0[int(cy), x]
                        dome(L, x + dx * (0.2 * srx), cy, srx, sry * (0.85 + 0.3 * hv('sry', i, 3)), base)


def jag_cap(L, M0, sc):
    """The cap's north edge broken into 4px steps, 1 down to 1 up."""
    top = sc.capish & ~nb(M0, 0, -1)
    for y, x in zip(*np.nonzero(top)):
        x, y = int(x), int(y)
        v = hv('jag', (x // 4) * 4, 0)
        delta = -1 if v < 0.3 else 0 if v < 0.7 else 1
        if delta < 0:
            for k in range(-delta):
                L.a[y + k, x] = 0
            L.rgb[y - delta, x] = tone(L.rgb0[y - delta, x], 1.3)
        elif delta > 0 and not M0[y - 1, x]:
            L.paint(x, y - 1, tone(L.rgb0[y, x], 1.25))


def rocky(sc, ver):
    L = Layer(sc.wall)
    M0 = L.M.copy()
    if ver == 'A':    # faceted walls, small stones at the foot
        facets(L, M0, sc, 4, 'fa')
        footings(L, M0, sc, 4, 2.4, 2.3, 0.5)
    elif ver == 'B':  # the cliff's look: a row of medium rounded stones along the foot and up the sides
        facets(L, M0, sc, 3, 'fb')
        footings(L, M0, sc, 3, 3.6, 3.6, 1.2, side=(2, 2.4, 3.2))
    else:             # heavy: big facets, a broken cap edge, large stones and loose ones in front
        facets(L, M0, sc, 2, 'fc', 1.25)
        jag_cap(L, M0, sc)
        footings(L, M0, sc, 2, 4.9, 4.9, 1.6, side=(2, 3.0, 4.0), loose=1.9)
    return L.out()


RUNGS = {
    'flat-90': {'A': lambda sc: flat(sc)},
    'rounded-top': {v: (lambda sc, v=v: rounded(sc, v)) for v in 'ABC'},
    'bevel-chamfer': {v: (lambda sc, v=v: bevel(sc, v)) for v in 'ABC'},
    'rough-damaged': {v: (lambda sc, v=v: rough(sc, v)) for v in 'ABC'},
    'bumpy-varying': {v: (lambda sc, v=v: bumpy(sc, v)) for v in 'ABC'},
    'rocky-low-poly': {v: (lambda sc, v=v: rocky(sc, v)) for v in 'ABC'},
}
