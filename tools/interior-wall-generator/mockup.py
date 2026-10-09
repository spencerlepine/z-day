"""
Floorplan mockups: rooms assembled from the painted pieces, the way the map generator assembles them.

The assembly rules are `tools/seed-map-generator/lib/interiors.mjs` with the dice removed —
perimeter ring with doorway end caps, pier segments hanging from the north wall and rising from the
south, a side-room partition that stops short of a pier, 2-cell columns — plus a mass-wall demo for
the 2-high family. Several plan SHAPES, not just a small box, so a sheet can be judged on hallways
and suites too.
"""
from PIL import Image, ImageDraw

from template import T

# Piece names, resolved to sheet indices at draw time.
NW, N, NE = 'wall_west_north_end', 'wall_run_north', 'wall_east_north_end'
W, E = 'wall_west_run', 'wall_east_run'
W_ALT, E_ALT = 'wall_west_run_alt', 'wall_east_run_alt'
SW, S, SE = 'wall_west_south_end', 'wall_run_south', 'wall_east_south_end'
N_END_E, N_END_W = 'wall_run_north_end_east', 'wall_run_north_west_end_faced'
FLOOR_PLAIN, FLOOR_SCUFF = 'floor_plain_b', 'floor_plain_a'
PIER = dict(tee='pier_tee_from_band', run='pier_run', face_start='pier_face_start',
            face_end='pier_face_end', north_cap='pier_north_cap', south_tee='wall_run_south_tee')
COLUMN = dict(head='column_head', base='pier_face_end')


def room(width, height, doors=(), piers=(), side_room=None, columns=(), mass=None):
    """
    A room as (floor, structure) dicts of {(x, y): piece name}.

    doors: north-wall columns left open.  piers: (x, upper_end, gap) each.  side_room: (row, end_x).
    columns: (x, y) heads.  mass: (x, y, w) a w-wide mass wall with a 2-high face (cap row, face
    start row, face end row) — the sheet's tall-wall demo.
    """
    floor, struct = {}, {}
    last = (width - 1, height - 1)
    doors = set(doors)

    struct[(0, 0)] = NW
    struct[(last[0], 0)] = NE
    struct[(0, last[1])] = SW
    struct[(last[0], last[1])] = SE
    for y in range(1, last[1]):
        alt = y % 3 == 2
        struct[(0, y)] = W_ALT if alt else W
        struct[(last[0], y)] = E_ALT if alt else E
    for x in range(1, last[0]):
        struct[(x, last[1])] = S
        if x in doors:
            continue
        struct[(x, 0)] = N_END_E if x + 1 in doors else N_END_W if x - 1 in doors else N
    for y in range(1, last[1]):
        for x in range(1, last[0]):
            floor[(x, y)] = FLOOR_SCUFF if (x * 7 + y * 3) % 11 == 0 else FLOOR_PLAIN
    for x in doors:
        floor[(x, 0)] = FLOOR_PLAIN

    for x, upper_end, gap in piers:
        struct[(x, 0)] = PIER['tee']
        for y in range(1, upper_end - 1):
            struct[(x, y)] = PIER['run']
        struct[(x, upper_end - 1)] = PIER['face_start']
        struct[(x, upper_end)] = PIER['face_end']
        lower = upper_end + gap + 1
        struct[(x, lower)] = PIER['north_cap']
        for y in range(lower + 1, last[1]):
            struct[(x, y)] = PIER['run']
        struct[(x, last[1])] = PIER['south_tee']

    if side_room:
        row, end_x = side_room
        for x in range(1, end_x + 1):
            struct[(x, row)] = N_END_E if x == end_x else N

    for x, y in columns:
        struct[(x, y)] = COLUMN['head']
        struct[(x, y + 1)] = COLUMN['base']

    if mass:
        mx, my, mw = mass
        struct[(mx, my)] = 'mass_cap_north_west'
        struct[(mx + mw - 1, my)] = 'mass_cap_north_east'
        for x in range(mx + 1, mx + mw - 1):
            struct[(x, my)] = 'mass_cap_north'
        struct[(mx, my + 1)] = 'mass_face_start_west'
        struct[(mx + mw - 1, my + 1)] = 'mass_face_start_east'
        for x in range(mx + 1, mx + mw - 1):
            struct[(x, my + 1)] = 'mass_face_start'
        struct[(mx, my + 2)] = 'face_end_west'
        struct[(mx + mw - 1, my + 2)] = 'face_end_east'
        for x in range(mx + 1, mx + mw - 1):
            struct[(x, my + 2)] = 'face_end'

    return width, height, floor, struct


# The plans. Different shapes on purpose: a plain box, a partitioned suite, a two-pier hall with a
# corridor, a long thin hallway, and the mass/2-high demo.
PLANS = [
    ('small-room', room(8, 6, doors=[3])),
    ('suite', room(12, 8, doors=[5], piers=[(8, 3, 2)], side_room=(3, 5), columns=[(3, 5)])),
    ('hall-corridor', room(18, 9, doors=[4, 13], piers=[(7, 3, 2), (10, 4, 2)],
                           side_room=(3, 4), columns=[(14, 5)])),
    ('hallway', room(16, 4, doors=[2])),
    ('mass-2high', room(10, 8, doors=[4], mass=(3, 2, 5))),
]

VOID = (28, 28, 38, 255)


def draw_plan(plan, images, by_name, scale=3):
    width, height, floor, struct = plan
    im = Image.new('RGBA', (width * T, height * T), VOID)
    for layer in (floor, struct):
        for (x, y), name in sorted(layer.items(), key=lambda kv: (kv[0][1], kv[0][0])):
            im.alpha_composite(Image.fromarray(images[by_name[name]], 'RGBA'), (x * T, y * T))
    return im.resize((im.width * scale, im.height * scale), Image.NEAREST)


def label(im, text, pad=14):
    out = Image.new('RGBA', (im.width, im.height + pad), (40, 40, 40, 255))
    out.paste(im, (0, pad))
    ImageDraw.Draw(out).text((3, 2), text, fill=(230, 230, 230, 255))
    return out


def grid(rows, gap=6, bg=(40, 40, 40, 255)):
    widths = [max(r[c].width for r in rows if c < len(r)) for c in range(max(len(r) for r in rows))]
    heights = [max(i.height for i in r) for r in rows]
    out = Image.new('RGBA', (sum(widths) + gap * (len(widths) + 1), sum(heights) + gap * (len(rows) + 1)), bg)
    y = gap
    for r, h in zip(rows, heights):
        x = gap
        for c, i in enumerate(r):
            out.paste(i, (x, y))
            x += widths[c] + gap
        y += h + gap
    return out


def decor_plan(decor_names):
    """A long room whose north wall wears every 1-high decor variant, with a tall (cap + fill + end)
    wall inside it wearing the fill/end variants — the whole decor family on one sheet."""
    north = [n for n in decor_names if n.startswith('wall_run_north')]
    fills = [n for n in decor_names if n.startswith('face_fill')]
    ends = [n for n in decor_names if n.startswith('face_end')]
    # The row's middle pieces only: a `_west` / `_east` variant belongs on the block's edge.
    starts = [n for n in decor_names if n.startswith('mass_face_start_')
              and not n.startswith(('mass_face_start_west', 'mass_face_start_east'))]
    inner = max(len(fills), len(ends), len(starts))
    width = max(len(north) + 2, inner + 6, 10)
    plan = room(width, 9, doors=[width - 2])
    w, h, floor, struct = plan
    for i, name in enumerate(north):
        struct[(1 + i, 0)] = name
    # The tall wall, top to bottom: mass cap, mass face start (cap's south edge + top of the face),
    # face fill, face end — decor baked into the three face rows, plain padding where a row has fewer.
    mx, my, mw = 2, 2, inner + 2
    rows = [('mass_cap_north', [], 'mass_cap_north_west', 'mass_cap_north_east'),
            ('mass_face_start', starts, 'mass_face_start_west', 'mass_face_start_east'),
            ('face_fill', fills, 'face_fill_west', 'face_fill_east'),
            ('face_end', ends, 'face_end_west', 'face_end_east')]
    for dy, (plain, variants, west, east) in enumerate(rows):
        struct[(mx, my + dy)] = west
        struct[(mx + mw - 1, my + dy)] = east
        for i in range(mw - 2):
            struct[(mx + 1 + i, my + dy)] = variants[i] if i < len(variants) else plain
    return plan


def sheet_preview(images, pieces, decor=(), s=4):
    """Every named piece of the sheet at `s`x, labelled, solid pieces framed red."""
    cells = []
    listing = [p for p in pieces if not p['name'].startswith('unused_')] + list(decor)
    for p in listing:
        bg = Image.new('RGBA', (T, T), VOID)
        bg.alpha_composite(Image.fromarray(images[p['index']], 'RGBA'))
        big = bg.resize((T * s, T * s), Image.NEAREST)
        if p['solid']:
            ImageDraw.Draw(big).rectangle([0, 0, T * s - 1, T * s - 1], outline=(255, 60, 60, 255))
        cells.append(label(big, f"{p['index']} {p['name'][:14]}", 12))
    rows = [cells[i:i + 6] for i in range(0, len(cells), 6)]
    return grid(rows, 3)


def opening_plan(kind, tall, trim):
    """A small room whose north wall is cut by an opening of look `kind` (1-high or tall wall), the jambs
    wearing the `trim` decor — a doorway with no door leaf."""
    plan = room(7, 6, doors=[3])
    w, h, floor, struct = plan
    if tall:
        for x in range(1, w - 1):
            if x != 3:
                struct[(x, 1)] = 'face_end'
        struct[(2, 1)], struct[(4, 1)] = f'face_end_east_{trim}', f'face_end_west_{trim}'
        floor[(3, 0)], floor[(3, 1)] = f'floor_plain_b_opening_{kind}_tall_top', f'floor_plain_b_opening_{kind}_tall_foot'
    else:
        floor[(3, 0)] = f'floor_plain_b_opening_{kind}'
    struct[(2, 0)], struct[(4, 0)] = f'wall_run_north_end_east_{trim}', f'wall_run_north_west_end_faced_{trim}'
    spill = f'floor_plain_b_opening_{kind}_spill'
    if kind == 'light':
        floor[(3, 2 if tall else 1)] = spill
    return plan


def opening_strip(images, by_name, material_label, trim, scale=4):
    """Every opening look, 1-high wall beside tall wall, one row per look."""
    rows = []
    for kind, title in (('dark', 'A dark hallway'), ('light', 'B light spill'), ('corridor', 'C dim corridor')):
        rows.append([label(draw_plan(opening_plan(kind, tall, trim), images, by_name, scale),
                           f"{material_label} - {title} ({'tall' if tall else '1-high'} wall)") for tall in (False, True)])
    return grid(rows)


def south_opening_plan(look, tall):
    """A small room whose SOUTH wall is cut by an opening: the jambs turn south (the U), and under a 2-thick wall
    their stripes carry on down a second row. `look` None is the plain floor the map generator lays today."""
    h = 7 if tall else 6
    plan = room(7, h)
    w, _, floor, struct = plan
    wy = 5
    gap = (lambda part: f'floor_plain_b_opening_south_{look}' + (f'_{part}' if part else '')) if look else (lambda part: FLOOR_PLAIN)
    if tall:
        for x in range(w):
            struct.pop((x, 6), None)
            floor.pop((x, 6), None)
        struct[(0, 5)], struct[(w - 1, 5)] = SW, SE
        for x in range(1, w - 1):
            struct[(x, 5)] = S
            floor.pop((x, 5), None)
        struct[(2, 6)], struct[(4, 6)] = W, E
    struct.pop((3, wy))
    struct[(2, wy)], struct[(4, wy)] = 'wall_south_opening_jamb_west', 'wall_south_opening_jamb_east'
    floor[(3, wy)] = gap('tall_top' if tall else '')
    if tall:
        floor[(3, 6)] = gap('tall_foot')
    return plan


def south_opening_strip(images, by_name, material_label, scale=4):
    """Every south-opening look, 1-thick wall beside 2-thick wall, one row per look."""
    rows = []
    for look, title in ((None, 'plain gap (before)'), ('fade', 'fade to dark')):
        rows.append([label(draw_plan(south_opening_plan(look, tall), images, by_name, scale),
                           f"{material_label} - {title} ({'2-high' if tall else '1-high'})") for tall in (False, True)])
    return grid(rows)
