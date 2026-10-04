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
    # Trailer dressing: a small aluminium-framed window with closed venetian blinds (and the same
    # blinds yanked half out, dark glass behind), and a water stain where the ceiling sags under the cap.
    ('window_blinds', ('wall_run_north', 'face_fill')),
    ('window_blinds_broken', ('wall_run_north', 'face_fill')),
    ('ceiling_sag', ('wall_run_north', 'mass_face_start')),
    # Log cabin dressing (cabins, ranger stations, farmhouses): a small four-pane window between plank
    # shutters with a sill, mounted antlers on a wood plaque, and a fieldstone fireplace — chimney
    # breast, plank mantel, firebox with dying embers, hearthstone.
    ('window_shuttered', ('wall_run_north', 'face_fill')),
    ('antlers', ('wall_run_north', 'face_fill')),
    ('fireplace', ('wall_run_north', 'face_fill')),
    # Garage / workshop dressing (garages, auto shops, sheds, barns): a pegboard with its tools hung
    # inside their painted outlines (and stripped bare, only the outlines left), a closed roll-up door
    # three cells wide (west, middle, east pieces on a north run), and the open door's steel tracks on
    # the band ends either side of an entrance (`doorTrim`: the door rolled up out of sight).
    ('pegboard', ('wall_run_north',)),
    ('pegboard_empty', ('wall_run_north',)),
    ('rollup_door_west', ('wall_run_north',)),
    ('rollup_door', ('wall_run_north',)),
    ('rollup_door_east', ('wall_run_north',)),
    ('rollup_track', ('wall_run_north_end_east', 'wall_run_north_west_end_faced')),
    # Storefront dressing (video rental, pharmacy, liquor store; gas station kiosk, diner, gun shop): a
    # full-width plate-glass pane in an aluminium storefront frame — a run of them reads as one long
    # shop window — and the same pane boarded over with plywood; then per-shop packs on the 1-high run
    # (movie one-sheets, a NEW RELEASES banner, the green pharmacy cross, a health poster, a beer neon,
    # a lotto placard), and an EMPLOYEES ONLY plate beside the stock-room door's casing.
    ('window_storefront', ('wall_run_north', 'face_fill')),
    ('window_storefront_boarded', ('wall_run_north', 'face_fill')),
    ('movie_posters', ('wall_run_north',)),
    ('new_releases', ('wall_run_north',)),
    ('pharmacy_cross', ('wall_run_north',)),
    ('health_poster', ('wall_run_north',)),
    ('beer_neon', ('wall_run_north',)),
    ('lotto_sign', ('wall_run_north',)),
    ('employees_only', ('wall_run_north_end_east', 'wall_run_north_west_end_faced')),
    # Motel dressing (motel rooms and office; reusable for cheap apartments): a cheap bolted-on
    # seascape print in a thin gilt frame (and knocked crooked, its print torn), the picture window
    # behind heavy lined drapes drawn shut under a valance, and the office's numbered key board — every
    # hook with its key and diamond fob (the key mechanic's prop), and the same board stripped.
    ('art_cheap', ('wall_run_north', 'face_fill')),
    ('art_cheap_crooked', ('wall_run_north', 'face_fill')),
    ('window_curtain_heavy', ('wall_run_north', 'face_fill')),
    ('key_rack', ('wall_run_north',)),
    ('key_rack_empty', ('wall_run_north',)),
    # Gas station kiosk dressing: the tobacco price board behind the register (red CIGARETTES header,
    # three no-name packs on their price tags), and a blue ICE COLD drinks sign with a frosted edge.
    ('cigarette_ad', ('wall_run_north',)),
    ('ice_cold_sign', ('wall_run_north',)),
    # Farmhouse dressing (the house wall set, farm flavour): a framed cross-stitch sampler (and knocked
    # crooked, its glass cracked), a wall gun rack with its double-barrel shotgun (and looted bare), and
    # the root-cellar door — a padlocked Z-braced plank door in its casing, decor only.
    ('cross_stitch', ('wall_run_north',)),
    ('cross_stitch_crooked', ('wall_run_north',)),
    ('shotgun_rack', ('wall_run_north',)),
    ('shotgun_rack_empty', ('wall_run_north',)),
    ('cellar_door', ('wall_run_north',)),
    # Notice-board dressing (ranger stations; reusable for police stations, military offices, schools):
    # a cork board in a wood frame with pinned notices — a red-headed trail closure notice, a fire
    # danger card with its dial, a MISSING flyer with a photo — and the same board torn down: unfaded
    # patches and empty pin holes where notices hung, the flyer hanging by its last pin, scraps left.
    ('corkboard', ('wall_run_north', 'face_fill')),
    ('corkboard_torn', ('wall_run_north', 'face_fill')),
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
BLIND = [(198, 190, 168), (146, 138, 120), (112, 108, 98)]  # slat, the shadow between slats, headrail and wand
SAG = [(0.86, 0.8, 0.66), (0.64, 0.56, 0.42)]  # water stain body, its tide line (per-channel)
COBWEB = (196, 194, 186)
SHUTTER = [(78, 98, 70), (58, 74, 52), (40, 50, 36)]  # faded green plank, its batten, the shadow edge
SILL = (138, 110, 78)
ANTLER = [(214, 202, 174), (170, 156, 128), (120, 108, 88)]  # bone tip, tine body, shadow
PLAQUE = [(96, 66, 42), (68, 46, 30)]
FIELDSTONE = [(140, 134, 124), (122, 116, 108), (156, 148, 136), (112, 108, 104)]
STONE_MORTAR = (80, 74, 68)
MANTEL = [(118, 86, 56), (84, 60, 40)]  # plank face, its shadowed underside
FIREBOX = (22, 18, 18)
EMBER = [(176, 78, 38), (118, 44, 28), (210, 140, 64)]  # coal, cooled coal, glow
PEGBOARD = [(152, 120, 84), (112, 86, 58), (82, 62, 42)]  # hardboard, its frame, a peg hole
TOOL_MARK = (46, 40, 36)  # the painted outline a tool hangs inside
TOOL_STEEL = [(150, 154, 158), (102, 106, 112)]
TOOL_GRIP = [(156, 58, 44), (186, 152, 62)]  # red hammer grip, yellow screwdriver handle
ROLLUP = [(170, 168, 158), (198, 196, 186), (126, 124, 116)]  # steel slat, its lit lip, the rib groove
TRACK = [(66, 68, 72), (104, 106, 110)]  # the steel track, its lit edge
SEAL = (42, 40, 38)
RUST = (124, 84, 56)
ROPE = [(176, 156, 116), (134, 116, 84)]
ALU = [(160, 162, 160), (124, 126, 128), (84, 86, 92)]  # storefront aluminium: lit face, rail, shadowed jamb
PLATE_GLASS = [(40, 50, 58), (52, 64, 72), (30, 36, 42)]  # dark plate glass, its upper sheen, the grimy foot
PLATE_GLINT = [(98, 114, 122), (72, 86, 94)]
PLYWOOD = [(156, 124, 84), (134, 104, 70), (104, 80, 54)]  # sheet, grain, the seam between sheets
NAIL = (62, 58, 54)
SNAP_FRAME = (28, 26, 30)
ONE_SHEET = [((116, 30, 34), (206, 176, 82)), ((40, 54, 104), (214, 128, 54))]  # (art, title) per poster
BANNER = [(164, 40, 36), (124, 30, 28)]
STAR = (222, 190, 70)
VHS = [(34, 32, 36), (150, 46, 40), (62, 98, 150), (196, 170, 70)]  # clamshell, three cover colours
RX_BOX = [(38, 44, 42), (24, 28, 28)]
RX_CROSS = [(70, 150, 90), (136, 204, 146), (48, 108, 64)]  # tube, its lit core, the shadow edge
HEALTH = [(64, 98, 150), (176, 54, 50)]  # header blue, the red pill half
NEON = [(232, 92, 84), (102, 170, 230), (236, 204, 104)]  # red, blue, yellow tubes
LOTTO = [(206, 176, 64), (170, 142, 50), (168, 44, 38)]  # yellow placard, its edge, red header
BALL = (220, 216, 206)
STAFF_PLATE = [(208, 204, 192), (176, 44, 40), (150, 146, 136)]  # plate, red lettering, its shadow edge
GILT = [(176, 148, 82), (128, 104, 58)]  # thin gilt frame, its shadow edge
SEASCAPE = [(150, 168, 170), (176, 180, 164), (72, 104, 112), (96, 128, 132), (186, 168, 124), (210, 150, 84)]  # sky, haze, sea, swell, sand, sun
PRINT_BACK = (204, 196, 176)  # the torn print's pale backing board
DRAPE = [(124, 60, 52), (100, 46, 42), (142, 76, 64), (78, 36, 34)]  # lined drape, its fold, the lit fold, valance shadow
KEY_BOARD = [(112, 82, 54), (84, 60, 40)]  # stained pine board, its edge
BRASS = [(190, 160, 78), (140, 114, 54)]  # hook, its shadow
KEY = (182, 186, 190)
FOB = [(170, 52, 44), (60, 110, 160), (70, 140, 80), (210, 140, 50)]  # red, blue, green, orange plastic fobs
SMOKES_BOARD = [(214, 208, 192), (170, 164, 150), (172, 40, 36)]  # white price board, its edge, red header
PACKS = [((178, 42, 38), (226, 222, 210)), ((54, 84, 150), (226, 222, 210)), ((60, 132, 84), (206, 220, 200))]  # (lid, body)
PRICE_TAG = (230, 196, 70)
ICE = [(56, 98, 168), (40, 70, 128), (222, 236, 246), (156, 200, 232)]  # sign blue, its edge, white lettering, frost
LINEN = [(218, 206, 178), (202, 190, 162)]  # cream linen, its weave
STITCH = [(168, 44, 42), (70, 120, 64)]  # red thread, green thread
STITCH_FRAME = [(120, 88, 58), (86, 62, 40)]  # plain wood frame, its shadow edge
GUN_RACK = [(112, 80, 52), (80, 56, 36)]  # peg block, its shadow
GUN_STEEL = [(84, 88, 96), (46, 48, 54), (128, 132, 140)]  # barrel, the lower barrel, receiver highlight
WALNUT = [(110, 64, 36), (82, 46, 26), (60, 34, 20)]  # stock, its grain, the butt plate
PLANK = [(112, 84, 56), (150, 116, 78), (66, 50, 34), (104, 78, 52)]  # door board, batten and brace, seam/shadow, grain
IRON = [(52, 50, 50), (92, 90, 88)]  # strap iron, its lit edge
CORK = [(170, 126, 80), (148, 106, 64), (190, 148, 100), (126, 90, 54)]  # cork, its speckle, an unfaded patch, a pin hole
CORK_FRAME = [(98, 70, 46), (70, 50, 32)]  # wood frame, its shadow edge
NOTICE = [(222, 216, 200), (190, 182, 164)]  # white notice paper, its torn / shadowed edge
CLOSURE_RED = (172, 46, 38)
DANGER = [(214, 150, 58), (70, 136, 64), (220, 196, 64), (180, 50, 38), (40, 36, 34)]  # card, green, yellow, red, the needle
MUG = [(118, 112, 104), (82, 76, 70)]  # the flyer's grey photo, the face in it
PINS = [(200, 52, 44), (60, 100, 176), (214, 186, 60)]  # red, blue, yellow push-pins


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


def window_blinds(img, cell, seed, broken):
    """A small trailer window in an aluminium frame, venetian blinds drawn shut: headrail, slats with a
    shadow line between each, the tilt wand hanging past the sill. Broken: slats torn out of the middle
    onto dark glass, one dangling askew across the hole, another kinked, the wand gone."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 3)
    rect(img, cell, x0, y0, x1, y1, VENT_METAL)
    gx0, gy0, gx1, gy1 = x0 + 1, y0 + 1, x1 - 1, y1 - 1
    rect(img, cell, gx0, gy0, gx1, gy0, BLIND[2])
    for y in range(gy0 + 1, gy1 + 1):
        rect(img, cell, gx0, y, gx1, y, BLIND[(y - gy0 + 1) % 2])
    if not broken:
        put(img, cell, gx1, y1 + 1, BLIND[2])
        put(img, cell, gx1, y1 + 2, BLIND[2])
        return
    hx = gx0 + ihash('tear', seed) % 2
    rect(img, cell, hx, gy0 + 1, hx + 3, gy1, GLASS_DARK)
    put(img, cell, hx + 3, gy0 + 1, GLASS_GLINT)
    for d in range(4):
        put(img, cell, hx + d, gy0 + 1 + d * (gy1 - gy0 - 1) // 3, BLIND[0])
    kx = gx1
    put(img, cell, kx, gy0 + 1, BLIND[1])
    put(img, cell, kx, gy0 + 2, BLIND[0])
    put(img, cell, gx0, y1 + 1, BLIND[0])  # a slat dropped below the sill
    put(img, cell, gx0 + 1, y1 + 1, BLIND[1])


def ceiling_sag(img, cell, seed):
    """Water stain where the ceiling sags: a bowl of brown blooming down from under the cap, deepest
    mid-cell, edged with a darker tide line, the bowed ceiling's shadow along the face top, and a drip
    or two run down from the bottom. Columns 0-1 and 14-15 stay plain so the piece joins seamlessly."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx = 7.5 + (ihash('sag', seed) % 3 - 1) * 0.5

    def tint(x, y, k):
        if 0 <= y < T and cell.c[y, x] == FACE:
            img[y, x] = (*(max(0, min(255, int(c * f))) for c, f in zip(img[y, x][:3], k)), 255)

    bottom = {}
    for x in range(2, T - 2):
        depth = int(round(5.5 - (x - cx) ** 2 / 5 + (ihash('edge', seed, x) % 3 - 1) * 0.6))
        if depth <= 0:
            continue
        bottom[x] = by0 + depth
        for y in range(by0, by0 + depth):
            tint(x, y, SAG[0] if y > by0 + depth // 2 else tuple(f * 0.92 for f in SAG[0]))
        if ihash('tide', seed, x) % 3:
            tint(x, by0 + depth, SAG[1])
        if abs(x - cx) < 2.5:
            tint(x, by0, (0.8, 0.8, 0.8))
    for x in (int(cx) - 1 - ihash('d1', seed) % 2, int(cx) + 2):
        if x in bottom:
            for d in range(1, 2 + ihash('drip', seed, x) % 3):
                tint(x, bottom[x] + d, SAG[0])


def window_shuttered(img, cell):
    """A small four-pane cabin window opened between two plank shutters — battened, a Z brace — over
    a plank sill with its shadow under it."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y0 = by0 + 1
    y1 = min(y0 + 5, by1 - 2)
    rect(img, cell, x0, y0, x1, y1, FRAME)
    gx0, gy0, gx1, gy1 = x0 + 1, y0 + 1, x1 - 1, y1 - 1
    rect(img, cell, gx0, gy0, gx1, gy1, GLASS_DARK)
    put(img, cell, gx0, gy0, GLASS_GLINT)
    mx, my = (gx0 + gx1) // 2, (gy0 + gy1) // 2
    rect(img, cell, mx, gy0, mx, gy1, FRAME)
    rect(img, cell, gx0, my, gx1, my, FRAME)
    for sx0, outer in ((2, 2), (11, 13)):
        rect(img, cell, sx0, y0, sx0 + 2, y1, SHUTTER[0])
        rect(img, cell, outer, y0, outer, y1, SHUTTER[2])
        for y in (y0 + 1, y1 - 1):
            rect(img, cell, sx0, y, sx0 + 2, y, SHUTTER[1])
        put(img, cell, sx0 + 1, (y0 + y1) // 2, SHUTTER[1])
    rect(img, cell, x0 - 1, y1 + 1, x1 + 1, y1 + 1, SILL)
    for x in range(x0 - 1, x1 + 2):
        if y1 + 2 < T and cell.c[y1 + 2, x] == FACE:
            img[y1 + 2, x] = (*shade(tuple(int(v) for v in img[y1 + 2, x][:3]), 0.72), 255)


def antlers(img, cell):
    """A mounted rack of antlers on a shield-shaped wood plaque: two beams sweeping up and out, a tine
    off each, pale bone tips, shadowed undersides."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0
    rect(img, cell, 6, y + 4, 9, y + 7, PLAQUE[0])
    rect(img, cell, 9, y + 4, 9, y + 7, PLAQUE[1])
    rect(img, cell, 6, y + 7, 9, y + 7, PLAQUE[1])
    rect(img, cell, 7, y + 8, 8, y + 8, PLAQUE[1])
    left = [((6, 3), 1), ((5, 2), 1), ((4, 2), 2), ((3, 1), 1), ((2, 0), 0), ((5, 1), 1), ((5, 0), 0),
            ((4, 3), 2), ((7, 4), 1), ((7, 3), 1)]
    for (x, dy), tone in left:
        put(img, cell, x, y + dy, ANTLER[tone])
        put(img, cell, T - 1 - x, y + dy, ANTLER[tone])


def fireplace(img, cell, seed):
    """A fieldstone fireplace built into the wall: chimney breast rising to the cap, a plank mantel
    across it, the firebox's arched opening with a bed of dying embers, a hearthstone at its foot."""
    bx0, bx1, by0, by1 = face_box(cell)
    ym = by0 + 2
    fy0 = max(ym + 2, by1 - 5)

    def stone(x, y, yb):
        row = (y - yb) // 3
        off = ihash('bond', seed, row) % 4
        if (y - yb) % 3 == 2 or (x + off) % 4 == 0:
            return STONE_MORTAR
        return FIELDSTONE[ihash('stone', seed, row, (x + off) // 4) % len(FIELDSTONE)]

    for y in range(by0, by1 + 1):
        for x in range(2, 14):
            if y < ym and not 4 <= x <= 11:
                continue
            edge = x in (2, 13) or (y < ym and x in (4, 11))
            put(img, cell, x, y, shade(STONE_MORTAR, 0.8) if edge else stone(x, y, by0))
    rect(img, cell, 1, ym, 14, ym, MANTEL[0])
    rect(img, cell, 2, ym + 1, 13, ym + 1, MANTEL[1])
    rect(img, cell, 5, fy0, 10, by1 - 1, FIREBOX)
    put(img, cell, 5, fy0, shade(STONE_MORTAR, 0.8))
    put(img, cell, 10, fy0, shade(STONE_MORTAR, 0.8))
    for x in range(6, 10):
        put(img, cell, x, by1 - 1, EMBER[ihash('coal', seed, x) % 2])
    put(img, cell, 7 + ihash('glow', seed) % 2, by1 - 2, EMBER[2])
    for x in range(2, 14):
        put(img, cell, x, by1, STONE_MORTAR if x % 5 == 0 else FIELDSTONE[2])


def pegboard(img, cell, empty):
    """A pegboard of hardboard punched every 2px, its tools — hammer, open-end wrench, screwdriver —
    hung on pegs inside the outlines painted round them. Empty: the tools gone, only the outlines and
    one bent peg left."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, PEGBOARD[0])
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                put(img, cell, x, y, PEGBOARD[1])
            elif (x - x0) % 2 == 0 and (y - y0) % 2 == 0:
                put(img, cell, x, y, PEGBOARD[2])
    t = {}
    for x in range(x0 + 2, x0 + 5):
        t[(x, y0 + 2)] = TOOL_STEEL[0] if x < x0 + 4 else TOOL_STEEL[1]  # hammer head
    for y in range(y0 + 3, y1 - 1):
        t[(x0 + 3, y)] = TOOL_GRIP[0] if y >= y0 + 4 else TOOL_STEEL[1]
    wx = x0 + 6
    t[(wx - 1, y0 + 2)] = t[(wx + 1, y0 + 2)] = TOOL_STEEL[0]  # wrench jaw
    t[(wx - 1, y0 + 3)] = t[(wx, y0 + 3)] = t[(wx + 1, y0 + 3)] = TOOL_STEEL[1]
    for y in range(y0 + 4, y1 - 1):
        t[(wx, y)] = TOOL_STEEL[0]
    sx = x0 + 9
    for y in range(y0 + 2, y0 + 4):
        t[(sx, y)] = TOOL_GRIP[1]
        t[(sx + 1, y)] = shade(TOOL_GRIP[1], 0.8)
    for y in range(y0 + 4, y1 - 1):
        t[(sx, y)] = TOOL_STEEL[0]
    for (x, y) in t:
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            n = (x + dx, y + dy)
            if n not in t and x0 < n[0] < x1 and y0 < n[1] < y1:
                put(img, cell, *n, TOOL_MARK)
    if empty:
        put(img, cell, wx, y0 + 1, TOOL_STEEL[1])  # a bent peg where the wrench hung
        put(img, cell, wx + 1, y0 + 2, TOOL_STEEL[1])
        return
    for (x, y), colour in t.items():
        put(img, cell, x, y, colour)


def rollup_door(img, cell, part, seed):
    """One third of a closed sectional roll-up door, seen from inside: steel slats in three ribbed
    sections, the header bar under the cap, the rubber seal along the floor, the lift handle on the
    middle piece, a steel track down each outer end, the odd rust speck."""
    bx0, bx1, by0, by1 = face_box(cell)
    lo = 5 if part == 'west' else 0
    hi = 10 if part == 'east' else T - 1
    for y in range(by0, by1 + 1):
        r = (y - by0 - 1) % 3
        for x in range(lo, hi + 1):
            if y == by0:
                c = TRACK[0]
            elif y == by1:
                c = SEAL
            else:
                c = ROLLUP[1] if r == 0 else ROLLUP[2] if r == 2 else ROLLUP[0]
                if ihash('rust', seed, x, y) % 41 == 0:
                    c = RUST
            put(img, cell, x, y, c)
    if part == 'west':
        rect(img, cell, 3, by0, 3, by1, TRACK[0])
        rect(img, cell, 4, by0, 4, by1, TRACK[1])
    elif part == 'east':
        rect(img, cell, 11, by0, 11, by1, TRACK[1])
        rect(img, cell, 12, by0, 12, by1, TRACK[0])
    else:
        rect(img, cell, 6, by1 - 2, 9, by1 - 2, TRACK[0])  # the lift handle
        put(img, cell, 6, by1 - 3, TRACK[0])
        put(img, cell, 9, by1 - 3, TRACK[0])


def rollup_track(img, cell):
    """The open roll-up door's steel track on the jamb beside the opening, bolted on by two brackets,
    curving back into the ceiling under the cap; on the west jamb the pull rope hangs down it."""
    east = 'end_east' in cell.name
    fx = (lambda x: x) if east else (lambda x: T - 1 - x)
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        put(img, cell, fx(12), y, shade(tuple(int(v) for v in img[y, fx(12)][:3]), 0.72))
        put(img, cell, fx(13), y, TRACK[1])
        put(img, cell, fx(14), y, TRACK[0])
    for x in range(8, 15):
        put(img, cell, fx(x), by0, TRACK[0])
        put(img, cell, fx(x), by0 + 1, TRACK[1] if x > 8 else TRACK[0])
    for y in (by0 + 3, by1 - 2):
        put(img, cell, fx(11), y, TRACK[0])
        put(img, cell, fx(12), y, TRACK[1])
    if east:
        for y in range(by0 + 2, by1 - 2):
            put(img, cell, 10, y, ROPE[(y - by0) % 2])
        put(img, cell, 10, by1 - 2, ROPE[1])
        put(img, cell, 9, by1 - 2, ROPE[0])


def window_storefront(img, cell, seed, boarded):
    """A full-width plate-glass storefront pane: aluminium head rail and sill, a lit jamb west and a
    shadowed one east (two side by side meet as one mullion), dark glass with diagonal glints and
    grime at its foot. Boarded: plywood sheets nailed over it, a sliver of dark glass above them."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    y1 = by1 - 2 if cell.name.startswith('wall_run_north') else by1 - 1
    rect(img, cell, 0, y0, T - 1, y0, ALU[1])
    rect(img, cell, 0, y1, T - 1, y1, ALU[0])
    rect(img, cell, 0, y0, 0, y1, ALU[0])
    rect(img, cell, T - 1, y0, T - 1, y1, ALU[2])
    for y in range(y0 + 1, y1):
        for x in range(1, T - 1):
            c = PLATE_GLASS[1] if y == y0 + 1 else PLATE_GLASS[2] if y == y1 - 1 else PLATE_GLASS[0]
            g = x + y - y0
            if g in (6, 7):
                c = PLATE_GLINT[0]
            elif g == 13:
                c = PLATE_GLINT[1]
            put(img, cell, x, y, c)
    if not boarded:
        return
    for y in range(y0 + 2, y1):
        for x in range(1, T - 1):
            c = PLYWOOD[2] if x == 8 else PLYWOOD[1] if ihash('ply', seed, x // 4, y) % 5 == 0 else PLYWOOD[0]
            put(img, cell, x, y, c)
    for x in (2, 6, 10, 14):
        put(img, cell, x, y0 + 2, NAIL)
        put(img, cell, x, y1 - 1, NAIL)


def one_sheet(img, cell, x0, y0, x1, y1, art, title, seed):
    """A movie one-sheet in a black snap frame: title band, a lone figure on the art, credits line."""
    rect(img, cell, x0, y0, x1, y1, SNAP_FRAME)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, art)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 1, title)
    put(img, cell, x0 + 1 + ihash('gap', seed, x0) % (x1 - x0 - 1), y0 + 1, art)
    fx = (x0 + x1) // 2
    for y in range(y0 + 3, y1 - 1):
        put(img, cell, fx, y, SNAP_FRAME)
    put(img, cell, fx + 1, y1 - 2, SNAP_FRAME)
    for x in range(x0 + 1, x1, 2):
        put(img, cell, x, y1 - 1, PAPER_EDGE)


def movie_posters(img, cell, seed):
    """Two framed movie one-sheets side by side — a red horror bill and a blue action one."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0, y1 = by0 + 1, by1 - 2
    for (x0, x1), (art, title) in zip(((2, 7), (9, 14)), ONE_SHEET):
        one_sheet(img, cell, x0, y0, x1, y1, art, title, seed)


def new_releases(img, cell):
    """The NEW RELEASES banner — red, white lettering, a gold starburst — over three tapes face-out."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    rect(img, cell, 1, y0, 14, y0 + 2, BANNER[0])
    rect(img, cell, 1, y0 + 3, 14, y0 + 3, BANNER[1])
    for x in range(6, 14):
        if x % 3 != 2:
            put(img, cell, x, y0 + 1, PAPER)
    for x, y in ((3, y0), (2, y0 + 1), (3, y0 + 1), (4, y0 + 1), (3, y0 + 2)):
        put(img, cell, x, y, STAR)
    for i, x0 in enumerate((3, 7, 11)):
        rect(img, cell, x0, y0 + 5, x0 + 2, by1 - 2, VHS[0])
        rect(img, cell, x0 + 1, y0 + 6, x0 + 1, by1 - 3, VHS[1 + i])


def pharmacy_cross(img, cell):
    """The green pharmacy cross, lit, on its dark sign box."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 4, 11, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, RX_BOX[0])
    rect(img, cell, x0, y1, x1, y1, RX_BOX[1])
    rect(img, cell, x1, y0, x1, y1, RX_BOX[1])
    my = (y0 + y1) // 2
    rect(img, cell, 7, y0 + 1, 8, y1 - 1, RX_CROSS[0])
    rect(img, cell, x0 + 1, my - 1, x1 - 1, my, RX_CROSS[0])
    rect(img, cell, 7, my - 1, 7, my, RX_CROSS[1])
    put(img, cell, 8, y1 - 1, RX_CROSS[2])
    put(img, cell, x1 - 1, my, RX_CROSS[2])


def health_poster(img, cell, seed):
    """A pharmacy health poster: blue header, a red-and-white capsule, the small print beside it."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, PAPER)
    rect(img, cell, x0, y1, x1, y1, PAPER_EDGE)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, HEALTH[0])
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1 + ihash('head', seed, x) % 2, PAPER)
    rect(img, cell, x0 + 1, y0 + 4, x0 + 2, y0 + 5, HEALTH[1])
    rect(img, cell, x0 + 3, y0 + 4, x0 + 4, y0 + 5, SWITCH_PLATE[0])
    for y in range(y0 + 4, y1, 2):
        rect(img, cell, x0 + 6, y, x1 - 1 - ihash('line', seed, y) % 2, y, INK)
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)


def neon(img, cell, tubes):
    """Neon tubes {(x, y): colour}: a soft glow on the wall round them, then the tubes."""
    for (x, y), colour in tubes.items():
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            n = (x + dx, y + dy)
            if n in tubes or not (0 <= n[0] < T and 0 <= n[1] < T) or cell.c[n[1], n[0]] != FACE:
                continue
            c = tuple(int(v) for v in img[n[1], n[0]][:3])
            img[n[1], n[0]] = (*((a * 4 + b) // 5 for a, b in zip(c, colour)), 255)
    for (x, y), colour in tubes.items():
        put(img, cell, x, y, colour)


def beer_neon(img, cell):
    """A beer neon in the window: a red oval ring round a blue script swash, a yellow underline."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0, y1 = by0 + 1, by0 + 6
    tubes = {}
    for x in range(4, 12):
        tubes[(x, y0)] = NEON[0]
        tubes[(x, y1)] = NEON[0]
    for y in range(y0 + 1, y1):
        tubes[(2 if y in (y0 + 2, y1 - 2) else 3, y)] = NEON[0]
        tubes[(13 if y in (y0 + 2, y1 - 2) else 12, y)] = NEON[0]
    for x in range(5, 11):
        tubes[(x, y0 + 2 + (x % 3 == 0) + (x % 3 == 1))] = NEON[1]
    for x in range(6, 10):
        tubes[(x, y1 + 2)] = NEON[2]
    neon(img, cell, tubes)


def lotto_sign(img, cell):
    """A LOTTO placard: yellow, red header, three numbered balls."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, LOTTO[0])
    rect(img, cell, x0, y1, x1, y1, LOTTO[1])
    rect(img, cell, x1, y0, x1, y1, LOTTO[1])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, LOTTO[2])
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1, LOTTO[0])
    for i, bx in enumerate((x0 + 1, x0 + 4, x0 + 7)):
        rect(img, cell, bx, y0 + 4, bx + 1, y0 + 5, BALL)
        put(img, cell, bx + 1, y0 + 5, (NEON[0], NEON[1], LOTTO[2])[i])


def employees_only(img, cell):
    """The stock-room doorway: the door casing on the jamb, an EMPLOYEES ONLY plate on the wall beside it."""
    door_trim(img, cell)
    east = 'east' in cell.name
    x0 = 6 if east else 5
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 2
    rect(img, cell, x0, y0, x0 + 4, y0 + 2, STAFF_PLATE[0])
    rect(img, cell, x0, y0 + 2, x0 + 4, y0 + 2, STAFF_PLATE[2])
    rect(img, cell, x0 + 1, y0 + 1, x0 + 3, y0 + 1, STAFF_PLATE[1])


def art_cheap(img, cell, seed, crooked):
    """A cheap motel print bolted to the wall: a faded seascape — sky, a low sun, the sea and a strip of
    sand — in a thin gilt frame. Crooked: knocked askew on its one bolt, the print torn from a corner
    down to the pale backing, a crack across the glass."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 12 if crooked else 13
    y0 = by0 + 1
    y1 = min(y0 + 5, by1 - 2)
    sea = y0 + (y1 - y0) // 2 + 1
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                c = GILT[1] if x == x1 or y == y1 else GILT[0]
            elif y < sea - 1:
                c = SEASCAPE[0] if y < sea - 2 else SEASCAPE[1]
            elif y < y1 - 1:
                c = SEASCAPE[3] if (x + y + ihash('swell', seed, y) % 3) % 4 == 0 else SEASCAPE[2]
            else:
                c = SEASCAPE[4]
            px[(x, y)] = c
    px[(x1 - 3, sea - 2)] = SEASCAPE[5]
    px[(x1 - 4, sea - 2)] = SEASCAPE[5]
    if crooked:
        for d in range(3):
            for x in range(x0 + 1, x0 + 1 + 3 - d):
                px[(x, y1 - 1 - d)] = PRINT_BACK  # the torn corner, the backing behind it
        for d in range(4):
            px[(x0 + 4 + d, y0 + 1 + d // 2)] = PHOTO_GLINT
    for (x, y), c in px.items():
        put(img, cell, x + (((y - y0) // 3) if crooked else 0), y, c)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)


def window_curtain_heavy(img, cell, seed):
    """The motel's picture window behind heavy lined drapes drawn shut: a valance across the top, the
    drapes hanging in deep folds past the sill, a crack of dark glass where they don't quite meet."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 2, FRAME)
    gap = 7 + ihash('gap', seed) % 2
    for y in range(y0 + 1, y1 + 1):
        for x in range(x0, x1 + 1):
            if x == gap and y < y1 - 1:
                c = GLASS_GLINT if y == y0 + 2 else GLASS_DARK
            elif x in (x0, x1):
                c = DRAPE[1]
            else:
                c = (DRAPE[0], DRAPE[2], DRAPE[0], DRAPE[1])[(x - x0) % 4]
            put(img, cell, x, y, c)
    rect(img, cell, x0, y0, x1, y0, DRAPE[2])
    for x in range(x0, x1 + 1, 2):
        put(img, cell, x, y0 + 1, DRAPE[3])
    for x in range(x0, x1 + 1):
        if y1 + 1 < T and cell.c[y1 + 1, x] == FACE and x % 4 != 0:
            img[y1 + 1, x] = (*shade(tuple(int(v) for v in img[y1 + 1, x][:3]), 0.8), 255)


def key_rack(img, cell, seed, empty):
    """The motel office's key board: a stained pine board, two rows of brass hooks, a key and a
    coloured plastic fob on every hook. Empty: the hooks bare, one torn off, its
    screw hole left."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    rect(img, cell, x0, y0, x1, y1, KEY_BOARD[0])
    rect(img, cell, x0, y1, x1, y1, KEY_BOARD[1])
    rect(img, cell, x1, y0, x1, y1, KEY_BOARD[1])
    gone = ihash('gone', seed) % 10
    for r, hy in enumerate((y0 + 1, y0 + 4)):
        for i, x in enumerate(range(x0 + 1, x1 - 1, 2)):
            if empty and r * 5 + i == gone:
                put(img, cell, x, hy, KEY_BOARD[1])
                continue
            put(img, cell, x, hy, BRASS[0])
            put(img, cell, x + 1, hy, BRASS[1])
            if empty:
                continue
            put(img, cell, x, hy + 1, KEY)
            put(img, cell, x, hy + 2, FOB[ihash('fob', seed, r, i) % len(FOB)])


def cigarette_ad(img, cell):
    """The kiosk's tobacco price board: a red CIGARETTES header over three packs (red, blue, menthol
    green; flip-top lid, white body, a brand chevron) each on a yellow price tag."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 2, 13, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, SMOKES_BOARD[0])
    rect(img, cell, x0, y1, x1, y1, SMOKES_BOARD[1])
    rect(img, cell, x1, y0, x1, y1, SMOKES_BOARD[1])
    rect(img, cell, x0, y0, x1 - 1, y0 + 1, SMOKES_BOARD[2])
    for x in range(x0 + 1, x1 - 1):
        if x % 3 != 0:
            put(img, cell, x, y0, SMOKES_BOARD[0])
    for i, (lid, body) in enumerate(PACKS):
        px = x0 + 1 + i * 4
        rect(img, cell, px, y0 + 3, px + 2, y0 + 3, lid)
        rect(img, cell, px, y0 + 4, px + 2, y0 + 5, body)
        put(img, cell, px + 1, y0 + 4, lid)
        rect(img, cell, px, y0 + 6, px + 2, y0 + 6, PRICE_TAG)
        put(img, cell, px + 1, y0 + 6, INK)


def ice_cold_sign(img, cell):
    """A blue ICE COLD drinks sign: white lettering in two lines, frost dripping off its lower edge."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by1 - 3
    rect(img, cell, x0, y0, x1, y1, ICE[0])
    rect(img, cell, x0, y1, x1, y1, ICE[1])
    rect(img, cell, x1, y0, x1, y1, ICE[1])
    for row in (y0 + 1, y0 + 3):
        for x in range(x0 + 1, x1 - 1):
            if x % 3 != 0:
                put(img, cell, x, row, ICE[2])
    for x in range(x0, x1 + 1):
        put(img, cell, x, y0, ICE[3])
        if x % 3 == 1:
            put(img, cell, x, y1 + 1, ICE[3])
        if x % 6 == 4:
            put(img, cell, x, y1 + 2, ICE[3])


def cross_stitch(img, cell, seed, crooked):
    """A framed cross-stitch sampler: cream linen in a plain wood frame, a red stitched heart between
    two rows of green stitched 'lettering'. Crooked: knocked askew on its nail, a crack across the glass
    and a loose thread hanging from the bottom."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 12
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    heart = ((1, 0), (3, 0), (0, 1), (1, 1), (2, 1), (3, 1), (4, 1), (1, 2), (2, 2), (3, 2), (2, 3))
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                px[(x, y)] = STITCH_FRAME[1] if x == x1 or y == y1 else STITCH_FRAME[0]
            else:
                px[(x, y)] = LINEN[(x + y) % 2]
    for x in range(x0 + 1, x1):
        if ihash('word', seed, x) % 4:
            px[(x, y0 + 1)] = STITCH[1]
        if x % 2:
            px[(x, y1 - 1)] = STITCH[1]
    for dx, dy in heart:
        px[(x0 + 2 + dx, y0 + 2 + dy)] = STITCH[0]
    if crooked:
        for d in range(4):
            px[(x0 + 2 + d, y0 + 1 + d)] = PHOTO_GLINT
        px[(x0 + 5, y1 + 1)] = STITCH[0]
        px[(x0 + 5, y1 + 2)] = STITCH[0]
    for (x, y), c in px.items():
        put(img, cell, x + (((y - y0) // 3) if crooked else 0), y, c)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)


def shotgun_rack(img, cell, empty):
    """A wall gun rack: two wood peg blocks with a cradle lip each, a double-barrel shotgun laid across
    them — dark steel barrels west, a lit receiver, trigger guard, walnut fore-end and dropped stock.
    Empty: the pegs bare, a paler unfaded stripe where the gun hung."""
    bx0, bx1, by0, by1 = face_box(cell)
    gy = by0 + 3
    for px0 in (3, 11):
        rect(img, cell, px0, gy - 2, px0 + 1, gy + 3, GUN_RACK[0])
        rect(img, cell, px0 + 1, gy - 2, px0 + 1, gy + 3, GUN_RACK[1])
        rect(img, cell, px0 - 1, gy + 2, px0 + 2, gy + 2, GUN_RACK[0])
        put(img, cell, px0 - 1, gy + 1, GUN_RACK[0])
        put(img, cell, px0 + 2, gy + 1, GUN_RACK[1])
    if empty:
        for y in (gy, gy + 1):
            for x in range(1, 15):
                if cell.c[y, x] == FACE and not 3 <= x <= 4 and not 11 <= x <= 12:
                    img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 1.1), 255)
        return
    rect(img, cell, 1, gy, 8, gy, GUN_STEEL[0])
    rect(img, cell, 1, gy + 1, 8, gy + 1, GUN_STEEL[1])
    rect(img, cell, 4, gy + 1, 7, gy + 1, WALNUT[1])
    rect(img, cell, 9, gy, 10, gy + 1, GUN_STEEL[2])
    put(img, cell, 10, gy + 1, GUN_STEEL[0])
    put(img, cell, 9, gy + 2, GUN_STEEL[1])
    put(img, cell, 10, gy + 2, GUN_STEEL[1])
    rect(img, cell, 11, gy, 13, gy, WALNUT[0])
    rect(img, cell, 11, gy + 1, 14, gy + 1, WALNUT[0])
    rect(img, cell, 12, gy + 2, 14, gy + 2, WALNUT[1])
    rect(img, cell, 14, gy, 14, gy + 2, WALNUT[2])
    put(img, cell, 1, gy, GUN_STEEL[2])


def cellar_door(img, cell, seed):
    """The root-cellar door: vertical plank boards in a wood casing, floor to just under the cap, two
    battens and a Z brace across them, a strap-iron hasp and padlock on the latch side."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    rect(img, cell, x0, by0, x1, by0, CASING[0])
    rect(img, cell, x0, by0, x0, by1, CASING[0])
    rect(img, cell, x1, by0, x1, by1, CASING[1])
    for x in (x0 - 1, x1 + 1):
        for y in range(by0, by1 + 1):
            if cell.c[y, x] == FACE:
                img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 0.78), 255)
    for y in range(by0 + 1, by1 + 1):
        for x in range(x0 + 1, x1):
            c = PLANK[2] if (x - x0) % 3 == 0 else PLANK[0]
            if c == PLANK[0] and ihash('grain', seed, x, y // 4) % 9 == 0:
                c = PLANK[3]
            put(img, cell, x, y, c)
    ya, yb = by0 + 2, by1 - 2
    for y in (ya, yb):
        rect(img, cell, x0 + 1, y, x1 - 1, y, PLANK[1])
        rect(img, cell, x0 + 1, y + 1, x1 - 1, y + 1, PLANK[2])
    rows = yb - ya - 1
    for i in range(rows):
        y = yb - 1 - i
        xa = x0 + 1 + i * (x1 - x0 - 2) // rows
        xb = x0 + 1 + (i + 1) * (x1 - x0 - 2) // rows
        rect(img, cell, xa, y, xb, y, PLANK[1])
        if i:
            put(img, cell, xa, y + 1, PLANK[2])
    hy = by0 + 5
    rect(img, cell, x1 - 4, hy, x1 - 1, hy, IRON[0])
    put(img, cell, x1 - 4, hy - 1, IRON[1])
    rect(img, cell, x1 - 2, hy + 1, x1 - 1, hy + 2, BRASS[0])
    put(img, cell, x1 - 1, hy + 2, BRASS[1])
    put(img, cell, x1 - 2, hy + 1, IRON[0])


def corkboard(img, cell, seed, torn):
    """A cork notice board in a wood frame, three notices pinned on it: a trail closure notice (red
    header, ruled text), a fire danger card (green-yellow-red dial, the needle at red) and a MISSING
    flyer (dark heading, grey photo, a text line). Torn: the closure notice and card torn down — paler
    unfaded patches, a pin left with scraps under it, empty pin holes — the flyer hanging askew by its
    last pin, its free corner dropped past the frame."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 1, 14
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                c = CORK_FRAME[1] if x == x1 or y == y1 else CORK_FRAME[0]
            else:
                c = CORK[1] if ihash('cork', seed, x, y) % 4 == 0 else CORK[0]
            put(img, cell, x, y, c)
    a = y0 + 1
    closure = {}
    for x in range(2, 6):
        closure[(x, a)] = CLOSURE_RED
        closure[(x, a + 1)] = NOTICE[0]
        closure[(x, a + 2)] = INK if x < 5 - ihash('rule', seed) % 2 else NOTICE[0]
        closure[(x, a + 3)] = NOTICE[1]
    closure[(3, a)] = PINS[1]
    card = {}
    for x in range(7, 10):
        card[(x, a)] = DANGER[0]
        card[(x, a + 3)] = shade(DANGER[0], 0.8)
    card[(8, a)] = PINS[0]
    card[(7, a + 1)], card[(8, a + 1)], card[(9, a + 1)] = DANGER[1], DANGER[2], DANGER[3]
    card[(7, a + 2)], card[(8, a + 2)], card[(9, a + 2)] = DANGER[0], DANGER[4], DANGER[0]
    flyer = {}
    for y in range(a, min(a + 5, y1)):
        for x in range(10, 14):
            flyer[(x, y)] = NOTICE[0]
    for x in range(10, 14):
        flyer[(x, a)] = INK if x != 13 else NOTICE[0]
        flyer[(x, min(a + 4, y1 - 1))] = NOTICE[1]
    for y in (a + 1, a + 2):
        flyer[(11, y)] = flyer[(12, y)] = MUG[0]
    flyer[(11, a + 1)] = MUG[1]
    if a + 3 < y1:
        flyer[(10, a + 3)] = flyer[(11, a + 3)] = flyer[(12, a + 3)] = INK
    flyer[(10, a)] = PINS[2]
    if not torn:
        for px in (closure, card, flyer):
            for (x, y), c in px.items():
                put(img, cell, x, y, c)
        return
    for px in (closure, card, flyer):
        for (x, y) in px:
            if y < y1:
                put(img, cell, x, y, CORK[2])
    put(img, cell, 3, a, PINS[1])
    put(img, cell, 2, a, NOTICE[0])
    put(img, cell, 4, a, NOTICE[1])
    put(img, cell, 2, a + 1, NOTICE[1])
    put(img, cell, 8, a, CORK[3])
    put(img, cell, 7, a + 2, CORK[3])
    for x in (12, 13):
        put(img, cell, x, a, CORK[3])
    for (x, y), c in flyer.items():
        if (x, y) == (13, a + 4):
            continue  # the torn-off corner
        put(img, cell, x, y + (x - 10 + 1) // 2, c)


def apply(name, base, cell, seed):
    """Decor `name` baked over a copy of the painted base piece."""
    img = np.array(base, copy=True)
    if name in ('window_blinds', 'window_blinds_broken'):
        window_blinds(img, cell, seed, name.endswith('broken'))
    elif name == 'window_curtain_heavy':
        window_curtain_heavy(img, cell, seed)
    elif name == 'window_shuttered':
        window_shuttered(img, cell)
    elif name in ('window_storefront', 'window_storefront_boarded'):
        window_storefront(img, cell, seed, name.endswith('boarded'))
    elif name.startswith('window_'):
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
    elif name == 'ceiling_sag':
        ceiling_sag(img, cell, seed)
    elif name == 'antlers':
        antlers(img, cell)
    elif name == 'fireplace':
        fireplace(img, cell, seed)
    elif name in ('pegboard', 'pegboard_empty'):
        pegboard(img, cell, name.endswith('empty'))
    elif name.startswith('rollup_door'):
        rollup_door(img, cell, name[len('rollup_door_'):] or 'middle', seed)
    elif name == 'rollup_track':
        rollup_track(img, cell)
    elif name == 'movie_posters':
        movie_posters(img, cell, seed)
    elif name == 'new_releases':
        new_releases(img, cell)
    elif name == 'pharmacy_cross':
        pharmacy_cross(img, cell)
    elif name == 'health_poster':
        health_poster(img, cell, seed)
    elif name == 'beer_neon':
        beer_neon(img, cell)
    elif name == 'lotto_sign':
        lotto_sign(img, cell)
    elif name == 'employees_only':
        employees_only(img, cell)
    elif name in ('art_cheap', 'art_cheap_crooked'):
        art_cheap(img, cell, seed, name.endswith('crooked'))
    elif name in ('key_rack', 'key_rack_empty'):
        key_rack(img, cell, seed, name.endswith('empty'))
    elif name == 'cigarette_ad':
        cigarette_ad(img, cell)
    elif name == 'ice_cold_sign':
        ice_cold_sign(img, cell)
    elif name in ('cross_stitch', 'cross_stitch_crooked'):
        cross_stitch(img, cell, seed, name.endswith('crooked'))
    elif name in ('shotgun_rack', 'shotgun_rack_empty'):
        shotgun_rack(img, cell, name.endswith('empty'))
    elif name == 'cellar_door':
        cellar_door(img, cell, seed)
    elif name in ('corkboard', 'corkboard_torn'):
        corkboard(img, cell, seed, name.endswith('torn'))
    else:
        raise SystemExit(f'decor {name}: no painter')
    return img
