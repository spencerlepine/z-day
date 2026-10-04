"""
Wall decor: baked variants of face-bearing pieces — fake windows, posters, vents, grime.

A decor tile is a COPY of a painted base piece with a decal drawn over its FACE pixels only, so its
silhouette, collider and every connecting edge are byte-identical to the base piece and it can stand
anywhere in a run the base piece can. Fake windows are decals, not openings: there is no outside
behind an interior wall.

Decor tiles are APPENDED after the template's 10x10 — rows 10+ of a generated sheet, gids
firstgid + 100 + k — so the base layout never moves (append-only, like every sheet).
"""
import numpy as np

from materials import ihash, shade
from template import FACE, T

# What each decor applies to. `wall_run_north` is the 1-high wall (face in its own cell, y6-15);
# `face_fill` is a tall wall's middle cell (full-height face); `face_end` is the bottom cell, where
# low decals (vents) and floor-level grime live.
DECOR = [
    ('window_boarded', ('wall_run_north', 'face_fill')),
    ('window_curtain', ('wall_run_north', 'face_fill')),
    ('window_dark', ('wall_run_north', 'face_fill')),
    ('poster', ('wall_run_north', 'face_fill')),
    ('vent', ('wall_run_north', 'face_end')),
    # Streaks start under a cap, so only pieces that carry one: a mid-wall cell would start a streak
    # out of nowhere at its top seam.
    ('stain', ('wall_run_north', 'mass_face_start')),
    # APPEND-ONLY below: each entry's tiles take the next gids, so a new decor never moves a shipped one.
    ('pipe', ('wall_run_north', 'face_fill', 'face_end')),
    ('calendar', ('wall_run_north', 'face_fill')),
    ('blood_symbol', ('wall_run_north', 'face_fill')),
    ('wall_map', ('wall_run_north', 'face_fill')),
    ('crack', ('wall_run_north', 'face_fill', 'face_end')),
    # Lore on a free-standing MASS wall's face-start row (the cap's south edge, then the face): every
    # piece of the row, so a pin can land on a mass of any width. Same kinds as the run's, later gids.
    ('calendar', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
    ('blood_symbol', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
    ('wall_map', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
    ('poster', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
]

PIPE = [(92, 86, 78), (120, 112, 100), (68, 62, 56)]  # body, highlight, shadow
VALVE = (128, 46, 38)
CAL_PAGE = (192, 184, 166)
CAL_HEAD = (128, 44, 40)
CAL_GRID = (132, 124, 110)
CAL_MARK = (150, 36, 32)
BLOOD = [(104, 22, 22), (78, 16, 18)]
MAP_PAPER = (170, 162, 128)
MAP_LAND = (128, 132, 98)
MAP_ROAD = (96, 82, 66)
MAP_PIN = (164, 40, 34)
CRACK = (0.62, 0.8)  # dark core, light edge (shade factors)

GLASS_DARK = (34, 36, 46)
GLASS_GLINT = (62, 66, 82)
FRAME = (52, 46, 42)
BOARD = [(118, 92, 64), (96, 74, 52)]
CURTAIN = [(142, 128, 110), (120, 108, 92)]
PAPER = (176, 166, 142)
PAPER_EDGE = (150, 140, 118)
INK = (84, 78, 66)
VENT_METAL = (108, 110, 112)
VENT_SLAT = (72, 74, 78)


def face_span(cell, x):
    """The face pixels of column `x`, as (top, bottom) inclusive, or None."""
    ys = [y for y in range(T) if cell.c[y, x] == FACE]
    return (ys[0], ys[-1]) if ys else None


def face_box(cell):
    """The widest rectangle of pure face the cell offers: (x0, x1, y0, y1) inclusive."""
    spans = {x: face_span(cell, x) for x in range(T)}
    xs = [x for x, s in spans.items() if s]
    x0, x1 = min(xs), max(xs)
    y0 = max(spans[x][0] for x in range(x0, x1 + 1) if spans[x])
    y1 = min(spans[x][1] for x in range(x0, x1 + 1) if spans[x])
    return x0, x1, y0, y1


def put(img, cell, x, y, colour):
    if 0 <= x < T and 0 <= y < T and cell.c[y, x] == FACE:
        img[y, x] = (*colour, 255)


def rect(img, cell, x0, y0, x1, y1, colour):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(img, cell, x, y, colour)


def window(img, cell, kind):
    """An 8x6 window decal, centred high on the face: frame, then boards, curtains or dark glass."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 5, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, FRAME)
    gx0, gy0, gx1, gy1 = x0 + 1, y0 + 1, x1 - 1, y1 - 1
    rect(img, cell, gx0, gy0, gx1, gy1, GLASS_DARK)
    if kind == 'dark':
        put(img, cell, gx0 + 1, gy0 + 1, GLASS_GLINT)
        put(img, cell, gx1 - 1, gy1 - 1, GLASS_GLINT)
    elif kind == 'curtain':
        for y in range(gy0, gy1 + 1):
            for x in (gx0, gx0 + 1, gx1 - 1, gx1):
                put(img, cell, x, y, CURTAIN[(x + y) % 2])
        for x in range(gx0, gx1 + 1):
            put(img, cell, x, gy0, CURTAIN[x % 2])
    elif kind == 'boarded':
        for x in range(gx0, gx1 + 1):
            put(img, cell, x, gy0 + (x - gx0) % 3, BOARD[0])
            put(img, cell, x, gy1 - (x - gx0) % 3, BOARD[1])
    # Mullion cross on anything not boarded over.
    if kind != 'boarded':
        mx = (gx0 + gx1) // 2
        my = (gy0 + gy1) // 2
        for y in range(gy0, gy1 + 1):
            put(img, cell, mx, y, FRAME)
        for x in range(gx0, gx1 + 1):
            put(img, cell, x, my, FRAME)


def poster(img, cell, seed):
    """A 7-wide aged poster, header band, text dashes, one lifted corner."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 10
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, PAPER)
    for x in range(x0, x1 + 1):
        put(img, cell, x, y0, PAPER_EDGE)
        put(img, cell, x, y1, PAPER_EDGE)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, INK)  # header band
    for y in range(y0 + 4, y1, 2):  # text lines, raggedly ended
        rect(img, cell, x0 + 1, y, x1 - 2 - ihash('line', seed, y) % 2, y, INK)
    put(img, cell, x1, y1, FRAME)  # the lifted corner's shadow
    put(img, cell, x1 - 1, y1, PAPER_EDGE)


def vent(img, cell):
    """A 6x4 slatted vent low on the wall, above the baseboard."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y1 = by1 - 2
    y0 = max(by0, y1 - 3)
    rect(img, cell, x0, y0, x1, y1, VENT_METAL)
    for y in range(y0 + 1, y1, 2):
        rect(img, cell, x0 + 1, y, x1 - 1, y, VENT_SLAT)


def stain(img, cell, seed):
    """Water/grime streaks running down from the top of the face, fading as they run. Columns 0-1 and
    14-15 are left alone so a stained piece still joins its neighbours seamlessly."""
    for x in range(2, T - 2):
        r = ihash('stain', seed, x) % 6
        if r > 1:
            continue
        length = 4 + ihash('len', seed, x) % 6
        depth = 0
        for y in range(T):
            if cell.c[y, x] != FACE:
                continue
            if depth >= length:
                break
            k = 0.72 + 0.2 * depth / length if r == 0 else 0.82 + 0.12 * depth / length
            img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), k), 255)
            depth += 1


def pipe(img, cell):
    """A vertical riser pipe the full height of the face, flanged, with a red valve wheel. Runs off
    the face's top and bottom so stacked tall-wall cells continue it unbroken."""
    bx0, bx1, by0, by1 = face_box(cell)
    x = 11
    for y in range(by0, by1 + 1):
        put(img, cell, x, y, PIPE[0])
        put(img, cell, x + 1, y, PIPE[1])
        put(img, cell, x + 2, y, PIPE[2])
    # A flange band every 8 rows of face depth, then the valve on the 1-high and fill cells only.
    for y in range(by0, by1 + 1):
        if (y - by0) % 8 == 3:
            for dx in range(-1, 4):
                put(img, cell, x + dx, y, PIPE[2] if dx in (-1, 3) else PIPE[1])
    if not cell.name.startswith('face_end'):
        # The valve: a 3x3 wheel rim, hollow, on a stem out of the pipe's west side.
        vx, vy = x - 3, by0 + 5
        put(img, cell, x - 1, vy, PIPE[2])
        for dx, dy in ((-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)):
            put(img, cell, vx + dx, vy + dy, VALVE)
        put(img, cell, vx, vy, PIPE[2])


def calendar(img, cell):
    """A wall calendar: red header, month grid, days crossed off — the 'Day 20' intro prop."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, CAL_PAGE)
    rect(img, cell, x0, y0, x1, y0 + 1, CAL_HEAD)
    for y in range(y0 + 3, y1 + 1, 2):
        for x in range(x0 + 1, x1, 2):
            put(img, cell, x, y, CAL_GRID)
    for x, y in ((x0 + 1, y0 + 3), (x0 + 3, y0 + 3), (x0 + 1, y0 + 5)):
        put(img, cell, x, y, CAL_MARK)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)  # the nail


def blood_symbol(img, cell, seed):
    """A daubed symbol in dried blood — a circle struck through, with drips (the scientist's mark)."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 8, by0 + 4
    ring = [(-2, -2), (-1, -3), (0, -3), (1, -3), (2, -2), (3, -1), (3, 0), (3, 1), (2, 2), (1, 3), (0, 3),
            (-1, 3), (-2, 2), (-3, 1), (-3, 0), (-3, -1)]
    for dx, dy in ring:
        put(img, cell, cx + dx, cy + dy, BLOOD[(dx + dy) % 2])
    for d in range(-3, 4):
        put(img, cell, cx + d, cy + d, BLOOD[0])
    for dx in (-2, 1, 3):
        n = 2 + ihash('drip', seed, dx) % 4
        for dy in range(n):
            put(img, cell, cx + dx, cy + 3 + dy if dx != 3 else cy + 1 + dy, BLOOD[1])


def wall_map(img, cell):
    """A pinned area map: land, a road, a river, red pins — readable plot exposition."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, FRAME)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, MAP_PAPER)
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            if ihash('land', x // 3, y // 2) % 3 == 0:
                put(img, cell, x, y, MAP_LAND)
    for x in range(x0 + 1, x1):
        put(img, cell, x, y0 + 1 + (x // 3) % (y1 - y0 - 1), MAP_ROAD)
    for x, y in ((x0 + 3, y0 + 2), (x1 - 3, y1 - 2), (x0 + 7, y0 + 3)):
        put(img, cell, x, y, MAP_PIN)


def crack(img, cell, seed):
    """A hairline plaster crack wandering down the face, kept off the joining columns."""
    bx0, bx1, by0, by1 = face_box(cell)
    x = 4 + ihash('crack', seed) % 8
    for y in range(by0, by1):
        if ihash('step', seed, y) % 3 == 0:
            x = max(3, min(12, x + (1 if ihash('dir', seed, y) % 2 else -1)))
        if cell.c[y, x] == FACE:
            img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), CRACK[0]), 255)
        if cell.c[y, x + 1] == FACE:
            img[y, x + 1] = (*shade(tuple(int(v) for v in img[y, x + 1][:3]), CRACK[1]), 255)


def apply(name, base, cell, seed):
    """Decor `name` baked over a copy of the painted base piece."""
    img = np.array(base, copy=True)
    if name.startswith('window_'):
        window(img, cell, name.split('_', 1)[1])
    elif name == 'poster':
        poster(img, cell, seed)
    elif name == 'vent':
        vent(img, cell)
    elif name == 'stain':
        stain(img, cell, seed)
    elif name == 'pipe':
        pipe(img, cell)
    elif name == 'calendar':
        calendar(img, cell)
    elif name == 'blood_symbol':
        blood_symbol(img, cell, seed)
    elif name == 'wall_map':
        wall_map(img, cell)
    elif name == 'crack':
        crack(img, cell, seed)
    else:
        raise SystemExit(f'decor {name}: no painter')
    return img
