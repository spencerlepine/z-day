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
    # The veteran bunkers' lore, one look per variant: a prepper's neat clipboard checklist, a dying
    # occupant's tally marks and last scrawl, and a raided wall's pale outline and empty brackets.
    ('checklist', ('wall_run_north', 'face_fill')),
    ('tally_marks', ('wall_run_north', 'face_fill')),
    ('last_words', ('wall_run_north', 'face_fill')),
    ('bare_outline', ('wall_run_north', 'face_fill')),
    ('empty_brackets', ('wall_run_north', 'face_fill')),
    # The house wall set's dressing: framed family photos (straight, and knocked crooked with the
    # glass cracked for a ransacked house), a light switch, a low outlet, and the wood casing of an
    # interior door frame on a band's cut end, the jamb either side of a doorway.
    ('photo_frame', ('wall_run_north', 'face_fill')),
    ('photo_frame_crooked', ('wall_run_north', 'face_fill')),
    ('light_switch', ('wall_run_north', 'face_fill')),
    ('outlet', ('wall_run_north', 'face_end')),
    ('door_trim', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_fill_east', 'face_fill_west',
                   'face_end_east', 'face_end_west')),
    # Shelter dressing (storm cellars, bunkers, school basements): a civil-defense tornado-safety
    # poster with its supply checklist, and the yellow-and-black shelter sign.
    ('emergency_poster', ('wall_run_north', 'face_fill')),
    ('shelter_sign', ('wall_run_north', 'face_fill')),
    # Root cellar dressing: roots broken through the lagging and snaking down it, and a mat of fine
    # roots hanging from under the cap with a cobweb in its corner.
    ('root_tendrils', ('wall_run_north', 'face_fill')),
    ('root_tendrils_hanging', ('wall_run_north', 'face_fill')),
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
CLIPBOARD = (110, 84, 58)
TICK = (64, 118, 60)
CHARCOAL = (44, 40, 40)
SCRAWL = (70, 34, 30)
PHOTO_FRAME = [(92, 66, 44), (66, 46, 32)]  # gilt-brown wood, shadow edge
PHOTO = [(150, 128, 100), (122, 102, 80), (96, 80, 66)]  # faded sepia print: sky, figures, ground
PHOTO_GLINT = (182, 170, 150)
SWITCH_PLATE = [(206, 198, 178), (166, 158, 140)]  # almond plastic, its edge
SWITCH_SLOT = (92, 86, 76)
ALERT = (150, 64, 40)  # faded civil-defense red-orange
FUNNEL = [(70, 70, 76), (100, 100, 106)]
TAPE = (196, 190, 168)
SIGN_YELLOW = [(196, 168, 62), (160, 136, 52)]
SIGN_BLACK = (36, 34, 32)
CASING = [(132, 104, 76), (104, 80, 58), (78, 60, 44)]  # trim face, its bevel, the shadow line
ROOT = [(206, 188, 150), (170, 146, 108), (50, 38, 28)]  # pale root, its body, the shadow beside it
ROOT_HOLE = [(30, 24, 20), (52, 40, 32)]  # the broken earth a root came through, its crumbled rim
COBWEB = (196, 194, 186)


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


def checklist(img, cell, seed):
    """A prepper's clipboard: metal clip, ruled list, every line ticked off in green."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, CLIPBOARD)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, PAPER)
    rect(img, cell, x0 + 2, y0, x1 - 2, y0, VENT_METAL)
    for y in range(y0 + 2, y1 - 1, 2):
        put(img, cell, x0 + 1, y, TICK)
        rect(img, cell, x0 + 2, y, x1 - 1 - ihash('item', seed, y) % 2, y, INK)


def tally_marks(img, cell, seed):
    """Days counted in charcoal: a struck group of five, then a second group never finished."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    for x in (4, 6, 8, 10):
        for y in range(y0 + ihash('top', seed, x) % 2, y0 + 4):
            put(img, cell, x, y, CHARCOAL)
    for x in range(3, 12):
        put(img, cell, x, y0 + 3 - (x - 3) * 3 // 8, CHARCOAL)
    for x in (4, 6, 8):
        for y in range(y0 + 5, min(y0 + 9, by1) - ihash('short', seed, x) % 2):
            put(img, cell, x, y, CHARCOAL)


def last_words(img, cell, seed):
    """A dying hand's scrawl in dried blood: shaky lines that shorten, the last trailing off down the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0 + 1
    for x0, x1 in ((3, 12), (3, 10), (4, 7)):
        for x in range(x0, x1 + 1):
            if ihash('gap', seed, x, y) % 5 == 0:
                continue
            put(img, cell, x, y + ihash('jit', seed, x, y) % 2, SCRAWL)
        y += 3
    x, y = 8, y - 3
    while y < by1:
        y += 1
        x += ihash('drag', seed, y) % 2
        put(img, cell, x, y, SCRAWL)


def bare_outline(img, cell, seed):
    """Where something hung and was taken: a paler unfaded patch, a grime ring, the nail, a torn scrap."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 1)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if cell.c[y, x] == FACE:
                edge = x in (x0, x1) or y in (y0, y1)
                img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 0.8 if edge else 1.12), 255)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)
    corner = ihash('scrap', seed) % 2
    put(img, cell, x1 - 1 if corner else x0 + 1, y0 + 1, PAPER_EDGE)


def empty_brackets(img, cell, seed):
    """A stripped rack: two bare shelf brackets, the clean stripe where the shelf sat, empty screw holes."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 2
    for x in range(4, 12):
        put(img, cell, x, y0 - 1, shade(tuple(int(v) for v in img[y0 - 1, x][:3]), 1.1))
    for x, inward in ((3, 1), (12, -1)):
        rect(img, cell, x, y0, x, y0 + 3, VENT_SLAT)
        put(img, cell, x + inward, y0, VENT_SLAT)
        put(img, cell, x + 2 * inward, y0, VENT_SLAT)
        put(img, cell, x + inward, y0 + 1, FRAME)
        put(img, cell, x, y0 + 4, FRAME)
    for x in range(5, 11, 2):
        if ihash('hole', seed, x) % 3:
            put(img, cell, x, y0 + 4, FRAME)


def frame(img, cell, x0, y0, x1, y1, skew=0):
    """A framed photo: wood frame, a faded print of two figures on a horizon, hung on a nail. `skew`
    shifts each pair of rows one pixel, for a frame knocked crooked."""
    def at(x, y):
        return x + ((y - y0) // 2) * skew
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            edge = x in (x0, x1) or y in (y0, y1)
            if edge:
                colour = PHOTO_FRAME[1] if x == x1 or y == y1 else PHOTO_FRAME[0]
            else:
                colour = PHOTO[0] if y < (y0 + y1) // 2 else PHOTO[2]
                if x in (x0 + 1 + (x1 - x0) // 3, x1 - 1 - (x1 - x0) // 3) and y >= y0 + 2:
                    colour = PHOTO[1]  # the figures
            put(img, cell, at(x, y), y, colour)
    put(img, cell, at((x0 + x1) // 2, y0), y0 - 1, FRAME)


def photo_frame(img, cell, crooked):
    """Framed family photos: a big one and a small one beside it — or, crooked, the big one knocked
    askew with its glass cracked and the small one gone, only its nail and an unfaded patch left."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    if not crooked:
        frame(img, cell, 3, y0, 8, min(y0 + 5, by1 - 2))
        frame(img, cell, 10, y0 + 1, 13, min(y0 + 4, by1 - 2))
        put(img, cell, 5, y0 + 1, PHOTO_GLINT)
        return
    frame(img, cell, 3, y0, 8, min(y0 + 5, by1 - 2), skew=1)
    for d in range(4):
        put(img, cell, 4 + d + (d // 2), y0 + 1 + d, PHOTO_GLINT)  # the cracked glass
    for y in range(y0 + 1, min(y0 + 5, by1 - 1)):
        for x in range(10, 14):
            if cell.c[y, x] == FACE:
                img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 1.1), 255)
    put(img, cell, 11, y0, FRAME)


def light_switch(img, cell):
    """An almond toggle-switch plate at shoulder height, by where a door would be."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, y0 = 11, by0 + 3
    rect(img, cell, x0, y0, x0 + 2, y0 + 3, SWITCH_PLATE[0])
    for y in range(y0, y0 + 4):
        put(img, cell, x0 + 2, y, SWITCH_PLATE[1])
    rect(img, cell, x0, y0 + 3, x0 + 2, y0 + 3, SWITCH_PLATE[1])
    put(img, cell, x0 + 1, y0 + 1, SWITCH_SLOT)


def outlet(img, cell):
    """A wall outlet low on the wall, just above the baseboard: plate and its two sockets."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, y1 = 3, by1 - 3
    y0 = max(by0, y1 - 3)
    rect(img, cell, x0, y0, x0 + 2, y1, SWITCH_PLATE[0])
    for y in range(y0, y1 + 1):
        put(img, cell, x0 + 2, y, SWITCH_PLATE[1])
    put(img, cell, x0 + 1, y0 + 1, SWITCH_SLOT)
    put(img, cell, x0 + 1, y1 - 1, SWITCH_SLOT)


def door_trim(img, cell):
    """An interior door frame's wood casing down the face at the cut end of a band — the jamb beside a
    doorway — floor to cap: bevel at the edge, the casing, a shadow line on the wall inward of it."""
    east = 'east' in cell.name
    cols = [x for x in range(T) if face_span(cell, x)]
    cols = sorted(cols, reverse=east)[:3]
    for colour, x in zip((CASING[1], CASING[0]), cols):
        top, bottom = face_span(cell, x)
        for y in range(top, bottom + 1):
            put(img, cell, x, y, colour)
    top, bottom = face_span(cell, cols[2])
    for y in range(top, bottom + 1):
        if cell.c[y, cols[2]] == FACE:
            img[y, cols[2]] = (*shade(tuple(int(v) for v in img[y, cols[2]][:3]), 0.78), 255)


def emergency_poster(img, cell, seed):
    """A taped-up TORNADO SAFETY poster: red header band, a funnel cloud, the supply checklist beside it."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, PAPER)
    rect(img, cell, x0, y1, x1, y1, PAPER_EDGE)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, ALERT)
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1 + ihash('head', seed, x) % 2, PAPER)  # the header's lettering
    fx = x0 + 1
    for dy, (a, b) in enumerate(((0, 3), (1, 3), (1, 2), (2, 2))):
        for x in range(fx + a, fx + b + 1):
            put(img, cell, x, y0 + 4 + dy, FUNNEL[(x + dy) % 2])
    for y in range(y0 + 4, y1, 2):
        put(img, cell, x0 + 5, y, TICK)
        rect(img, cell, x0 + 6, y, x1 - 1 - ihash('item', seed, y) % 2, y, INK)
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)


def shelter_sign(img, cell):
    """The yellow-and-black shelter sign: a black disc on yellow, three yellow wedges pointing down."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, SIGN_YELLOW[0])
    rect(img, cell, x0, y1, x1, y1, SIGN_YELLOW[1])
    rect(img, cell, x1, y0, x1, y1, SIGN_YELLOW[1])
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 7.5:
                put(img, cell, x, y, SIGN_BLACK)
    mx, my = int(cx), int(cy)
    for x, y in ((mx - 1, my - 1), (mx, my - 1), (mx - 1, my), (mx + 1, my - 1), (mx + 2, my - 1), (mx + 2, my),
                 (mx, my + 1), (mx + 1, my + 1), (mx, my + 2), (mx + 1, my + 2)):
        put(img, cell, x, y, SIGN_YELLOW[0])
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)


def root_strand(img, cell, x, y0, y1, seed, key, thick=True):
    """One root wandering down from (x, y0) to y1, kept off the joining columns: pale-banded body, its
    shadow east of it, now and then a hair off its west side."""
    for y in range(y0, y1 + 1):
        if y > y0 and ihash(key, seed, y) % 3 == 0:
            x = max(3, min(11, x + (1 if ihash('dir', key, seed, y) % 2 else -1)))
        put(img, cell, x, y, ROOT[0] if (y - y0) % 3 == 0 else ROOT[1])
        if thick:
            put(img, cell, x + 1, y, ROOT[2])
        if ihash('hair', key, seed, y) % 5 == 0:
            put(img, cell, x - 1, y + 1, ROOT[1])
    put(img, cell, x, y1 + 1, ROOT[0])  # the pale growing tip


def root_tendrils(img, cell, seed):
    """Roots broken through the shoring: a crumbled hole high on the face, two roots out of it snaking
    down the lagging, and a lone thin one squeezed out between the boards further along."""
    bx0, bx1, by0, by1 = face_box(cell)
    hx, hy = 5 + ihash('hole', seed) % 2, by0 + 1
    rect(img, cell, hx - 1, hy, hx + 2, hy + 1, ROOT_HOLE[0])
    for dx, dy in ((-2, 0), (-1, -1), (3, 1), (2, 2), (0, 2), (3, 0)):
        put(img, cell, hx + dx, hy + dy, ROOT_HOLE[1])
    root_strand(img, cell, hx, hy + 1, min(by1 - 2, hy + 9), seed, 'a')
    root_strand(img, cell, hx + 2, hy + 2, min(by1 - 3, hy + 5), seed, 'b')
    root_strand(img, cell, 11, by0, min(by1 - 3, by0 + 4), seed, 'c', thick=False)


def root_tendrils_hanging(img, cell, seed):
    """Fine roots hanging from under the cap: a dark matted fringe along the face top, strands of
    uneven length dangling from it with pale tips, and a cobweb strung in its west corner."""
    bx0, bx1, by0, by1 = face_box(cell)
    for x in range(3, 13):
        put(img, cell, x, by0, ROOT[2])
        if ihash('mat', seed, x) % 2:
            put(img, cell, x, by0 + 1, ROOT[1 + ihash('knot', seed, x) % 2])
    for x in range(6, 13):
        if ihash('hang', seed, x) % 3 == 0:
            continue
        n = 2 + ihash('len', seed, x) % 6
        xx = x
        for d in range(n):
            y = by0 + 1 + d
            if y >= by1 - 1:
                break
            if d and ihash('sway', seed, x, d) % 4 == 0:
                xx = max(3, min(12, xx + (1 if ihash('way', seed, x, d) % 2 else -1)))
            put(img, cell, xx, y, ROOT[0] if d == n - 1 else ROOT[1])
    for x, y in ((3, 1), (4, 2), (5, 3), (6, 4), (3, 3), (4, 4), (5, 1), (6, 2), (7, 1), (3, 5), (4, 6)):
        if cell.c[by0 + y, x] == FACE:
            c = tuple(int(v) for v in img[by0 + y, x][:3])
            img[by0 + y, x] = (*((a + b) // 2 for a, b in zip(c, COBWEB)), 255)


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
    elif name == 'checklist':
        checklist(img, cell, seed)
    elif name == 'tally_marks':
        tally_marks(img, cell, seed)
    elif name == 'last_words':
        last_words(img, cell, seed)
    elif name == 'bare_outline':
        bare_outline(img, cell, seed)
    elif name == 'empty_brackets':
        empty_brackets(img, cell, seed)
    elif name in ('photo_frame', 'photo_frame_crooked'):
        photo_frame(img, cell, name.endswith('crooked'))
    elif name == 'light_switch':
        light_switch(img, cell)
    elif name == 'outlet':
        outlet(img, cell)
    elif name == 'door_trim':
        door_trim(img, cell)
    elif name == 'emergency_poster':
        emergency_poster(img, cell, seed)
    elif name == 'shelter_sign':
        shelter_sign(img, cell)
    elif name == 'root_tendrils':
        root_tendrils(img, cell, seed)
    elif name == 'root_tendrils_hanging':
        root_tendrils_hanging(img, cell, seed)
    else:
        raise SystemExit(f'decor {name}: no painter')
    return img
