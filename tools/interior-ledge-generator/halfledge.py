"""
The indoor ledge renderer: a level map drawn as colour keys (skin.py), in the game's 3/4 projection.

Replaces the outdoor tool's 3D heightfield: indoor ledges are built things — square, cell aligned — so they are
drawn directly on screen, per level, from low to high:

- FOOTPRINT: level k's cells as a pixel mask, its corners styled (`STYLES`): carved where the corner is convex,
  filled where it is concave, jittered along its edges for `rough`. Where the lower side is a liquid or a void the
  ground beneath can't show through a carve, so there a style only adds — painted as coping stone.
- FACE: below every south boundary b of the footprint, rows b-8 .. b-8+8*drop: a face starts at the higher cell's
  mid-line and hangs one level (8 px) per level dropped. One level: the bottom half of its own cell (8 px top over
  8 px face). A cliff (2N levels) hangs N rows. Outline top and foot, the material's face texture between
  (`f<n>.<d>`), its slope shading a facet turned south-east darker, south-west lighter. Over a liquid the foot is a
  waterline and the face's last rows are wet; over a void the face dithers into black.
- EDGES: the top's outline wherever it meets anything lower, then a 1 px lip of the cap inside it — lit north,
  west and over a face, shaded east (`bevel`: a 2 px band). North and side edges show no face: they face away or
  are edge-on.
- SHADOW: 2 px cast under a face's foot on the floor below; a ripple under a waterline.

Tops and floors are transparent: the room's floor tile shows on every level. Void cells are opaque black.
"""

import numpy as np

from outline import H, T

PAD = 2   # cells drawn round the frame, so nothing at its edge is cut short
NOTCH = 12  # px: a gap in the top shorter than this is a jitter notch, not open floor below a face (a real one is a cell+)

# Corner styles: the offset px (i across, j down, from the corner's vertex) that a convex corner loses and a
# concave one gains. `rough` also jitters every edge by JITTER px, 16-periodic so a run tiles.
STYLES = ('square', 'chamfer', 'round', 'bevel', 'rough')
JITTER = [0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0]
CHIPS = [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16


def corner_cut(style):
    """The set of (i, j) offsets a corner of `style` cuts (convex) or fills (concave)."""
    out = set()
    for j in range(8):
        for i in range(8):
            if style == 'chamfer' and i + j < 5:
                out.add((i, j))
            elif style == 'round' and i < 6 and j < 6 and (6 - (i + 0.5)) ** 2 + (6 - (j + 0.5)) ** 2 > 36:
                out.add((i, j))
            elif style in ('bevel', 'rough') and i + j < 3:
                out.add((i, j))
    return out


CUTS = {s: corner_cut(s) for s in STYLES}


def shifted(a, dy, dx, fill):
    """a shifted so out[y, x] = a[y + dy, x + dx], `fill` past the edge."""
    out = np.full(a.shape, fill, a.dtype)
    Hh, W = a.shape
    ys, yd = (slice(dy, Hh), slice(0, Hh - dy)) if dy >= 0 else (slice(0, Hh + dy), slice(-dy, Hh))
    xs, xd = (slice(dx, W), slice(0, W - dx)) if dx >= 0 else (slice(0, W + dx), slice(-dx, W))
    out[yd, xd] = a[ys, xs]
    return out


def footprint(Ck, dry, style):
    """
    Level k's pixel mask from its cell mask `Ck` (bool, cells), `dry` (cells whose ground can show through: not a
    liquid, not a void), its corners and edges styled.
    """
    Hc, Wc = Ck.shape
    M = np.repeat(np.repeat(Ck, T, 0), T, 1)
    cut = CUTS[style]
    inC = lambda cy, cx: 0 <= cy < Hc and 0 <= cx < Wc and Ck[cy, cx]
    isdry = lambda cy, cx: not (0 <= cy < Hc and 0 <= cx < Wc) or dry[cy, cx]
    if cut:
        for vy in range(1, Hc):
            for vx in range(1, Wc):
                quad = [(vy - 1, vx - 1, -1, -1), (vy - 1, vx, 1, -1), (vy, vx - 1, -1, 1), (vy, vx, 1, 1)]
                ins = [inC(cy, cx) for cy, cx, _, _ in quad]
                n = sum(ins)
                if n not in (1, 3):
                    continue
                lows = [(cy, cx) for (cy, cx, _, _), i in zip(quad, ins) if not i]
                carve = n == 1 and all(isdry(*c) for c in lows)
                if n == 1 and not carve:
                    continue
                cy, cx, sx, sy = quad[ins.index(n == 1)]
                for i, j in cut:
                    px = vx * T + (i if sx > 0 else -1 - i)
                    py = vy * T + (j if sy > 0 else -1 - j)
                    M[py, px] = n == 3
    if style == 'rough':
        for cy in range(Hc):
            for cx in range(Wc):
                if not Ck[cy, cx]:
                    continue
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    ny, nx = cy + dy, cx + dx
                    if inC(ny, nx):
                        continue
                    inward = isdry(ny, nx)
                    for t in range(T):
                        jit = JITTER[(t * 5 + (3 if dx else 0)) % T]
                        for d in range(jit):
                            if dy:
                                py = (cy * T + (d if dy < 0 else T - 1 - d)) if inward else (cy * T + (-1 - d if dy < 0 else T + d))
                                px = cx * T + t
                            else:
                                px = (cx * T + (d if dx < 0 else T - 1 - d)) if inward else (cx * T + (-1 - d if dx < 0 else T + d))
                                py = cy * T + t
                            if 0 <= py < M.shape[0] and 0 <= px < M.shape[1]:
                                M[py, px] = not inward
    return M


def render(levels, liquid, cliffs, x0, y0, w, h, style='square'):
    """Draw a placement over cells x0..x0+w-1, y0..y0+h-1: a (h*16, w*16) array of colour keys (None = transparent)."""
    cliffs = cliffs or {}
    low = min(0, *levels.values())
    X0, Y0 = x0 - PAD, y0 - PAD
    Wc, Hc = w + 2 * PAD, h + 2 * PAD
    Lc = np.array([[levels.get((X0 + cx, Y0 + cy), 0) - low for cx in range(Wc)] for cy in range(Hc)])
    liq = np.array([[(X0 + cx, Y0 + cy) in liquid for cx in range(Wc)] for cy in range(Hc)])
    void = np.array([[cliffs.get((X0 + cx, Y0 + cy)) == 'v' for cx in range(Wc)] for cy in range(Hc)])
    dry = ~liq & ~void
    up = lambda a: np.repeat(np.repeat(a, T, 0), T, 1)
    Hp, Wp = Hc * T, Wc * T
    top_level = int(Lc.max())
    masks = {k: footprint(Lc >= k, dry, style) for k in range(1, top_level + 1)}
    lvl = np.zeros((Hp, Wp), int)
    for k in range(1, top_level + 1):
        lvl[masks[k]] = k
    cell_lvl, cell_liq, cell_void = up(Lc), up(liq), up(void)
    keys = np.full((Hp, Wp), None, object)
    keys[cell_void & (lvl <= cell_lvl)] = 'k'
    rows = np.arange(Hp)[:, None].repeat(Wp, 1)
    cols = np.arange(Wp)[None, :].repeat(Hp, 0)
    for k in range(1, top_level + 1):
        Mk = masks[k]
        keys[Mk] = None
        face = np.zeros((Hp, Wp), bool)
        fd = np.zeros((Hp, Wp), int)
        fn = np.zeros((Hp, Wp), int)
        fkind = np.zeros((Hp, Wp), int)      # 0 straight, 1 turned south-east, 2 south-west
        under = np.zeros((Hp, Wp), int)      # what the face stands on: 0 floor, 1 liquid, 2 void
        last = Mk[:-1] & ~Mk[1:]
        bys, bxs = np.nonzero(last)
        bset = {}
        for by, bx in zip(bys, bxs):
            bset.setdefault(bx, []).append(by + 1)
        foots = []
        for by, bx in zip(bys, bxs):
            b = by + 1
            drop = k - lvl[b, bx]
            if drop <= 0:
                continue
            # A notch the rough jitter bites out of a side edge is no south edge: the top resumes right below it.
            if Mk[b:b + NOTCH, bx].any():
                continue
            near = lambda xx: next((bb for bb in bset.get(xx, []) if abs(bb - b) <= 8), b)
            slope = near(bx + 1) - near(bx - 1)
            kind = 1 if slope < 0 else 2 if slope > 0 else 0
            sur = 1 if cell_liq[b, bx] else 2 if cell_void[b, bx] else 0
            n = H * drop
            for d in range(n):
                yy = b - H + d
                if 0 <= yy < Hp:
                    face[yy, bx] = True
                    fd[yy, bx], fn[yy, bx], fkind[yy, bx], under[yy, bx] = d, n, kind, sur
            foots.append((b - H + n, bx, sur))
        Rk = Mk | face
        topk = Mk & ~face
        # The face.
        for yy, xx in zip(*np.nonzero(face)):
            d, n, sur = fd[yy, xx], fn[yy, xx], under[yy, xx]
            if d == 0:
                k_ = 'O'
            elif d == n - 1:
                k_ = 'wl' if sur == 1 else 'kf' if sur == 2 else 'O'
            else:
                nb, r = n - 2, d - 1
                k_ = f"{'fgh'[fkind[yy, xx]]}{nb}.{r}" + ('w' if sur == 1 and r >= nb - 2 else '')
                if sur == 2 and d >= n - H and (d - (n - H)) / H > BAYER[(yy + Y0 * T) % 4, (xx + X0 * T) % 4]:
                    k_ = 'kf'
            keys[yy, xx] = k_
        # Edges: the outline round the top where anything lower meets it, the face's ends; the lip inside.
        out = ~Rk
        adj = shifted(out, -1, 0, True) | shifted(out, 1, 0, True) | shifted(out, 0, -1, True) | shifted(out, 0, 1, True)
        edge = topk & adj
        ends = face & (shifted(out, 0, -1, True) | shifted(out, 0, 1, True)) & (fd < fn - 1)
        keys[edge] = 'O'
        keys[ends & (keys != 'kf')] = 'O'
        rim = edge | (face & (fd == 0))
        inner = topk & ~edge
        fromN, fromS = inner & shifted(rim, -1, 0, False), inner & shifted(rim, 1, 0, False)
        fromW, fromE = inner & shifted(rim, 0, -1, False), inner & shifted(rim, 0, 1, False)
        lip = fromN | fromS | fromW | fromE
        lit = fromN | fromW | fromS
        if style == 'bevel':
            second = inner & ~lip & (shifted(lip, -1, 0, False) | shifted(lip, 1, 0, False) | shifted(lip, 0, -1, False) | shifted(lip, 0, 1, False))
            lit2 = second & (shifted(lip & lit, -1, 0, False) | shifted(lip & lit, 1, 0, False) | shifted(lip & lit, 0, -1, False))
            keys[lip & lit] = 'cL'
            keys[lip & ~lit] = 'cD'
            keys[second & lit2] = 'c1'
            keys[second & ~lit2] = 'c0'
        else:
            keys[lip & lit] = 'c1'
            keys[lip & ~lit] = 'c0'
        if style == 'rough':
            chip = np.array(CHIPS)[(cols + X0 * T + rows * 3) % T].astype(bool)
            keys[lip & chip] = None
        # Cast shadow under the foot, a ripple on a liquid.
        for fy, fx, sur in foots:
            for d in (0, 1):
                yy = fy + d
                if not (0 <= yy < Hp) or Rk[yy, fx] or lvl[yy, fx] >= k or keys[yy, fx] is not None:
                    continue
                if sur == 1 and d == 0:
                    keys[yy, fx] = 'wh'
                elif sur == 0 and not cell_liq[yy, fx] and not cell_void[yy, fx]:
                    keys[yy, fx] = 'sh'
        # And east of an east edge, onto the lower floor (the light is from the north-west).
        east = edge & shifted(out, 0, 1, False) & ~shifted(out, 1, 0, True)
        for d in (1, 2):
            at = shifted(east, 0, -d, False) & out & (lvl < k) & ~cell_liq & ~cell_void
            at &= (keys == None)  # noqa: E711 (elementwise)
            keys[at] = 'sh'
    # A cliff pit's floor lies deep below the room's: a translucent dark over it.
    pit = up(np.array([[cliffs.get((X0 + cx, Y0 + cy)) == 'c' and levels.get((X0 + cx, Y0 + cy), 0) < 0
                        for cx in range(Wc)] for cy in range(Hc)]))
    keys[pit & (lvl <= cell_lvl) & (keys == None)] = 'dk'   # noqa: E711 (elementwise)
    # A higher top reaching into a liquid cell is the pool's coping stone.
    cope = cell_liq & (lvl > cell_lvl)
    keys[cope & (keys == None)] = 'cp'   # noqa: E711 (elementwise)
    return keys[PAD * T:(PAD + h) * T, PAD * T:(PAD + w) * T]


def render_all(styles):
    """A `render` for outline.add_map that draws every style in `styles`."""
    def draw(levels, liquid, cliffs, x0, y0, w, h):
        return {s: render(levels, liquid, cliffs, x0, y0, w, h, s) for s in styles}
    return draw
