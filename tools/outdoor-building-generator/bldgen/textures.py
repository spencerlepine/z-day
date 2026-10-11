"""Surface patterns: per-pixel tone offsets (-1, 0, +1, occasionally -2) on top of a face's lit tone.

Every pattern is a pure function of whole-pixel face coordinates and a seed, and its period divides
16, so a wall reads the same on every building and two buildings' courses line up. Wall patterns take
(u, w) = (px along the face, px up from the ground); top patterns take (x, y) on the roof.
"""
import numpy as np


def hash01(a, b, seed=0):
    """Deterministic pseudo-random [0, 1) per integer pair."""
    a = np.asarray(a, np.int64)
    b = np.asarray(b, np.int64)
    with np.errstate(over="ignore"):
        h = (a * 73856093) ^ (b * 19349663) ^ (np.int64(seed) * 83492791 + 0x9E3779B9)
        h = (h ^ (h >> 13)) * 1274126177
        h = h ^ (h >> 16)
    return (h & 0xFFFFFF) / float(0x1000000)


def clapboard(u, w, seed):
    """Lapped horizontal boards, 4 px courses: the lap's shadow line under each board."""
    out = np.where(w % 4 == 0, -1, 0)
    # paint worn through here and there, one board at a time
    board = w // 4
    worn = (hash01(u // 3, board, seed) < 0.05) & (hash01(u, w, seed + 1) < 0.35) & (w % 4 == 2)
    return out - worn.astype(int)


def planks(u, w, seed):
    """Vertical boards 4 px wide with dark seams; boards vary a tone, the odd knot."""
    board = u // 4
    out = np.where(u % 4 == 0, -1, 0)
    tone = hash01(board, 7, seed)
    out = out + (np.where(tone < 0.12, -1, 0) + np.where(tone > 0.8, 1, 0)) * (u % 4 != 0)
    knot = (hash01(u, w, seed + 3) < 0.025) & (u % 4 != 0)
    return out - knot.astype(int)


def brick(u, w, seed):
    """Running bond, 8 x 4 px (3 px brick + 1 px mortar course), mortar a tone darker."""
    course = w // 4
    shift = (course % 2) * 4
    mortar = (w % 4 == 0) | ((u + shift) % 8 == 0)
    b = hash01((u + shift) // 8, course, seed)
    out = np.where(b < 0.2, -1, np.where(b > 0.85, 1, 0))
    return np.where(mortar, -1, out)


def cinder(u, w, seed):
    """Concrete block, 8 x 4 px stack bond, joints a tone darker, the odd stained block."""
    course = w // 4
    shift = (course % 2) * 4
    joint = (w % 4 == 0) | ((u + shift) % 8 == 0)
    stain = hash01((u + shift) // 8, course, seed) < 0.15
    return np.where(joint, -1, np.where(stain, -1, 0))


def corrugated(u, w, seed):
    """Ribbed sheet metal, 4 px rib: lit crest, plain, dark trough, plain."""
    rib = np.array([1, 0, -1, 0])[u % 4]
    seam = (w % 16 == 0) & (hash01(u // 16, w // 16, seed) < 0.6)
    return np.where(seam, -1, rib)


def door_planks(u, w, seed):
    """Narrow vertical boards, 3 px."""
    return np.where(u % 3 == 0, -1, 0)


def door_panel(u, w, seed):
    """A plain steel door: flat."""
    return np.zeros_like(u)


def rollup(u, w, seed):
    """A roll-up door: horizontal slats, 3 px, a dark joint under each."""
    return np.where(w % 3 == 0, -1, 0)


def boards(u, w, seed):
    """Nailed-up boards: grain flecks and a dark end-joint now and then."""
    g = hash01(u, w, seed + 5)
    joint = hash01(u // 1, w // 3, seed + 6) < 0.04
    return np.where(joint | (g < 0.08), -1, np.where(g > 0.94, 1, 0))


def glass(u, w, seed):
    """Grimy window glass: a diagonal sheen, a tone up."""
    return np.where((u + w) % 9 < 2, 1, 0)


def slats(u, w, seed):
    """Shutter slats, 2 px."""
    return np.where(w % 2 == 0, -1, 0)


def lettering(u, w, seed):
    """Faded sign lettering: short light strokes on two rows."""
    row = (w % 4 == 1)
    stroke = hash01(u // 2, w // 4, seed + 9) < 0.6
    return np.where(row & stroke & (u % 2 == 0), 2, 0)


def stripes(u, w, seed):
    """Awning stripes, 3 px."""
    return np.where((u // 3) % 2 == 0, 0, -1)


def logs(u, w, seed):
    """Stacked round logs, 5 px each: lit crown, body, shade, a dark chink line between logs."""
    log = w // 5
    k = w % 5
    out = np.array([-2, -1, 0, 1, 1])[k]
    check = (hash01(u // 3, log, seed + 4) < 0.08) & (k > 1)      # a split, a knot
    return out - check.astype(int)


def shingles(a, d, seed):
    """Asphalt / wood shingles in (along, down) the slope: 4 px courses, tabs 5 px staggered, odd
    tabs a tone off, the course's lower edge dark."""
    course = d // 4
    edge = d % 4 == 3
    tab = (a + (course % 2) * 3) // 5
    joint = (a + (course % 2) * 3) % 5 == 0
    t = hash01(tab, course, seed + 8)
    out = np.where(t < 0.08, -1, np.where(t > 0.95, 1, 0))
    return np.where(edge | (joint & (d % 4 != 0)), -1, out)


def tin(a, d, seed):
    """Corrugated tin roofing: ribs running down the slope, 3 px, and a lapped sheet end now and then."""
    rib = np.array([1, 0, -1])[a % 3]
    lap = (d % 24 == 0) & (hash01(a // 12, d // 24, seed) < 0.7)
    return np.where(lap, -1, rib)


def sod(a, d, seed):
    """A sod / turf roof: lumpy grass in two scales."""
    g = hash01(a, d, seed + 12)
    lump = hash01(a // 3, d // 2, seed + 13)
    return np.where(g < 0.15, -1, np.where(g > 0.85, 1, 0)) + np.where(lump < 0.2, -1, 0)


def roof_logs(a, d, seed):
    """Split logs laid ridge to eave: 5 px wide across the slope, rounded (dark edge, lit crown),
    each log a touch different, a crack or knot here and there."""
    log = a // 5
    out = np.array([-2, -1, 0, 1, 0])[a % 5]
    t = hash01(log, 3, seed + 15)
    out = out + np.where(t < 0.2, -1, 0)
    crack = (hash01(log, d // 4, seed + 16) < 0.06) & (a % 5 == 2)
    return out - crack.astype(int)


def tar(x, y, seed):
    """Rolled tar paper: an overlap seam every 8 px down the roof, and grit."""
    seam = y % 8 == 0
    grit = hash01(x, y, seed)
    out = np.where(grit < 0.08, -1, np.where(grit > 0.96, 1, 0))
    return np.where(seam, -1, out)


def gravel(x, y, seed):
    """Gravel ballast: dense two-way speckle."""
    g = hash01(x, y, seed)
    return np.where(g < 0.10, -1, np.where(g > 0.93, 1, 0))


def staves(u, w, seed):
    """A wooden tank: vertical staves 3 px, iron hoops round it every 5 px."""
    return np.where(w % 5 == 0, -2, np.where(u % 3 == 0, -1, 0))


def cells(x, y, seed):
    """Solar panel cells: a 3 px grid of dark lines, the odd cell catching the sky."""
    line = (x % 3 == 0) | (y % 3 == 0)
    sheen = hash01(x // 3, y // 3, seed + 21) < 0.15
    return np.where(line, -1, np.where(sheen, 1, 0))


def shattered(x, y, seed):
    """Smashed panel: cell lines, light cracks and dark holes."""
    g = hash01(x, y, seed + 22)
    return np.where(g < 0.18, -2, np.where(g > 0.8, 2, np.where((x % 3 == 0) | (y % 3 == 0), -1, 0)))


def seams(x, y, seed):
    """Flat sheet-metal panels on a canopy's top: a lapped seam every 16 px down, a joint every 32
    across, and rain-dirt flecks."""
    g = hash01(x, y, seed + 23)
    return np.where((y % 16 == 0) | (x % 32 == 0) | (g < 0.06), -1, 0)


def formwork(u, w, seed):
    """Poured concrete: form-panel joints (16 x 8 px), a tie hole in each panel, rain stains."""
    joint = (u % 16 == 0) | (w % 8 == 0)
    tie = (u % 16 == 8) & (w % 8 == 4)
    stain = hash01(u // 4, w // 8, seed + 24) < 0.12
    return np.where(joint | tie, -1, np.where(stain, -1, 0))


def mesh(x, y, seed):
    """A fan grille's wire mesh: a 2 px grid of light dots."""
    return np.where((x % 2 == 0) & (y % 2 == 0), 1, 0)


def fieldstone(u, w, seed):
    """Fieldstone (a cabin chimney, a low wall): 4 px courses of 4-7 px stones, rounded (lit top row,
    shaded bottom), each stone a tone up or down, mortar joints a tone darker."""
    course = (w // 4) % 4
    k = w % 4
    breaks = np.array([[0, 5, 11], [2, 6, 13], [0, 6, 10], [3, 8, 13]])[course]   # stone starts, mod 16
    uu = np.asarray(u % 16)[..., None]
    joint = (k == 0) | (uu == breaks).any(-1)
    stone = (uu >= breaks).sum(-1)
    t = hash01(stone, w // 4, seed + 9)
    out = np.where(t < 0.3, -1, np.where(t > 0.75, 1, 0)) + np.where(k == 3, 1, 0) - np.where(k == 1, 1, 0)
    return np.where(joint, -1, np.clip(out, -1, 1))


def _indent_out(line, below, unit_t, jitter):
    """Shared tail of the indent patterns: shadow on the joint, a lit lip on the row under a course line
    (light is high, so a recess's lower edge catches it), and optionally a per-unit tone drift."""
    j = 0 if not jitter else np.where(unit_t < 0.25, -1, np.where(unit_t > 0.75, 1, 0)) * int(jitter)
    return np.where(line, -1, np.where(below, 1, j))


def indent_brick(u, w, seed, jitter=0):
    """Running bond like `brick`, but real 1 px indent lines: the mortar course is the shadow, the row
    under it a highlight. `jitter` n: each brick drifts up to n tones on its own."""
    course = w // 4
    shift = (course % 2) * 4
    uu = u + shift
    hline = w % 4 == 0
    line = hline | (uu % 8 == 0)
    below = (w % 4 == 1) & ~line
    return _indent_out(line, below, hash01(uu // 8, course, seed), jitter)


def indent_course(u, w, seed, jitter=0):
    """Cut stone in courses of 4 / 8 / 4 px (period 16), the stones 8 or 16 px long and staggered. The
    base course (the bottom 8 px) is rusticated: 8 x 8 bossed blocks, deep joints and a lit top lip."""
    base = w < 8
    k = w % 16
    cstart = np.where(k < 4, 0, np.where(k < 12, 4, 12))
    course = w // 16 * 3 + (k >= 4).astype(int) + (k >= 12).astype(int)
    tall = (k >= 4) & (k < 12)
    length = np.where(tall, 16, 8)
    shift = (course % 2) * (length // 2)
    uu = u + shift
    hline = (w - (w // 16) * 16) == cstart
    vline = uu % length == 0
    # rusticated base: 8 x 8 blocks, joints 1 px, top-edge lip, chipped face
    bline = (w % 8 == 0) | (u % 8 == 0) | (w % 8 == 7)
    bbelow = (w % 8 == 1) & (u % 8 != 0)
    unit = np.where(base, hash01(u // 8, 99, seed), hash01(uu // length, course, seed))
    line = np.where(base, bline, hline | vline)
    below = np.where(base, bbelow, (w % 16 == cstart + 1) & ~vline)
    out = _indent_out(line, below, unit, jitter)
    chip = base & ~line & (hash01(u, w, seed + 5) < 0.12)
    return np.where(chip, -1, out)


INDENTS = {f.__name__: f for f in (indent_brick, indent_course)}


# ramp selectors of a `varied` material: 0 the material's ramp, then these
VARIED_OFF, VARIED_QUOIN, VARIED_MORTAR = 1, 2, 3


def brick_varied(u, w, seed, spread=3.2, off=0.07, x0=None, x1=None):
    """Individually varied brick (round 2): the `brick` bond with a tone per brick drawn from a triangular
    spread (half-tone steps of a 9-tone ramp, up to +-3), now and then an off-hue brick, light mortar.
    With the wall's x extent (x0, x1) the corner columns become quoins: light stone blocks 8 px high,
    alternately 8 and 4 px wide, a joint row under each and a lit top row. Returns (tone offsets, ramp selector)."""
    course = w // 4
    uu = u + (course % 2) * 4
    mortar = (w % 4 == 0) | (uu % 8 == 0)
    bi = uu // 8
    a = hash01(bi, course, seed) + hash01(bi, course, seed + 31) - 1
    pat = np.clip(np.round(a * spread), -3, 3).astype(int)
    sel = np.where(hash01(bi, course, seed + 57) < off, VARIED_OFF, 0)
    pat = np.where(mortar, 0, pat)
    sel = np.where(mortar, VARIED_MORTAR, sel)
    if x0 is not None:
        blk = w // 8
        wide = np.where(blk % 2 == 0, 8, 4)
        du, de = u - x0, (x1 - 1) - u
        side = du > de
        d = np.minimum(du, de)
        q = (d < wide) & (x1 - x0 > 2 * wide)
        t = hash01(blk, side.astype(int) + 2 * (u // 16), seed + 71)
        qp = np.where(t < 0.2, -1, np.where(t > 0.85, 1, 0)) + np.where(w % 8 == 0, -2, np.where(w % 8 == 7, 1, 0))
        pat = np.where(q, qp, pat)
        sel = np.where(q, VARIED_QUOIN, sel)
    return pat, sel


PATTERNS = {f.__name__: f for f in (clapboard, planks, brick, cinder, corrugated, door_planks,
                                     door_panel, rollup, boards, glass, slats,
                                     lettering, stripes, logs, shingles, tin, sod, roof_logs, tar, gravel, mesh,
                                     staves, cells, shattered, seams, formwork, fieldstone)}


def _value_noise(a, b, seed, scale):
    """Smooth-ish [0, 1) noise: hash on a coarse grid, bilinear between cells."""
    fa, fb = a / scale, b / scale
    ia, ib = np.floor(fa).astype(int), np.floor(fb).astype(int)
    ta, tb = fa - ia, fb - ib
    h = lambda x, y: hash01(x, y, seed)
    top = h(ia, ib) * (1 - ta) + h(ia + 1, ib) * ta
    bot = h(ia, ib + 1) * (1 - ta) + h(ia + 1, ib + 1) * ta
    return top * (1 - tb) + bot * tb


def blotch(u, w, seed, cov, bounds, q):
    """Patches (moss, soot): coarse noise over `density`, ragged by a fine hash, thinning upwards
    from the decal's bottom when `rise` is set (moss climbs from the ground)."""
    (lo, hi) = bounds
    v = _value_noise(u, w, seed, cov.get("scale", 4)) + (hash01(u, w, seed + 1) - 0.5) * 0.25
    if cov.get("rise"):
        frac = (w - np.floor(lo[2])) / max(hi[2] - lo[2], 1)
        v = v - frac * cov["rise"]
    if cov.get("north"):
        # thinning towards the south in world (sprite) space, whatever the facing: the shaded north side
        fy = (q[:, 1] - lo[1]) / max(hi[1] - lo[1], 1)
        v = v - (1 - fy) * cov["north"]
    return v > 1 - cov.get("density", 0.5)


def streak(u, w, seed, cov, bounds, q):
    """Rain streaks / rust drips: some columns run down from the decal's top for a random length."""
    (lo, hi) = bounds
    on = hash01(u // cov.get("width", 1), 3, seed) < cov.get("density", 0.4)
    start = (hash01(u, 7, seed) * cov.get("jitter", 3)).astype(int)        # not all from one line
    length = 1 + hash01(u, 5, seed) ** 2 * cov.get("length", 8)           # mostly short, a few long
    down = np.floor(hi[2]) - 1 - w - start
    return on & (down >= 0) & (down < length)


def edge(u, w, seed, cov, bounds, q):
    """Shards round a frame: pixels within 1-2 px of the decal's border (broken glass left in)."""
    (lo, hi) = bounds
    x, z = q[:, 0], q[:, 2]
    d = np.minimum.reduce([x - lo[0], hi[0] - x, z - lo[2], hi[2] - z])
    lim = 1 + (hash01(u, w, seed) < 0.45) + (hash01(u // 2, w // 2, seed + 2) < 0.2)
    return d < lim


def pool(u, w, seed, cov, bounds, q):
    """A blob filling the decal's box on a roof: an ellipse whose edge is pushed in and out by noise
    (`rough`, 0 = a clean ellipse), for puddles, stains and moss clumps."""
    (lo, hi) = bounds
    x, y = q[:, 0], q[:, 1]
    cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
    rx, ry = max((hi[0] - lo[0]) / 2, 1), max((hi[1] - lo[1]) / 2, 1)
    r = np.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)
    v = _value_noise(np.floor(x), np.floor(y), seed, cov.get("scale", 3)) - 0.5
    v = v + (hash01(np.floor(x), np.floor(y), seed + 1) - 0.5) * cov.get("grain", 0.3)
    return r + v * cov.get("rough", 0.6) < cov.get("fill", 0.85)


COVERAGE = {f.__name__: f for f in (blotch, streak, edge, pool)}
