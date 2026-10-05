"""
The painter: one template cell -> one material cell.

STRICT RULE: the output is opaque exactly where the template is opaque. Shapes, corner joins and
seams are the template's — a material only recolours classes and draws texture inside them. The
build fails if a painted piece's silhouette differs from the template's by one pixel.

Everything is a pure function of (material, class, tone, local x/y, face depth), so the same wall
column painted in two different pieces matches pixel for pixel where the pieces are meant to join.
"""
import numpy as np

from materials import ihash, periodic_noise, shade
from template import CAP, EMPTY, FACE, FACE_CONTINUATION_PREFIXES, FLOOR, OUTLINE, T, face_depth


def mix(a, b, t):
    return tuple(int(round(p * (1 - t) + q * t)) for p, q in zip(a, b))


RIB = (1.14, 1.0, 0.86, 0.68)  # corrugation across 4px: lit crest, body, shaded flank, groove


def corrugated(face, base, x, d, tone, rust, key):
    """Corrugated sheet metal: a vertical rib every 4px, a lap seam every 16px of depth (the upper
    sheet's edge, its shadow, a screw on every other crest above it), rust bleeding down from the
    screws, and from 0.5 up blotching the sheet — `rust` 0..1 sets how far it has gone. 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    if dd == 12:
        return shade(face['seam'], dim)
    if dd == 11 and x % 8 == 0:
        return face['screw']
    k = RIB[x % 4] * dim * (1.08 if dd == 13 else 1.0)
    a = 0.0
    if x % 8 == 0:
        n = 3 + ihash(key, 'streak', x // 8) % (2 + int(rust * 12))
        s = (dd - 13) % T
        if s < n:
            a = min(0.85, rust * 2) * (1 - s / (n + 1))
    blot = periodic_noise((key, 'rust'), x, dd, 4)
    if rust >= 0.5 and blot > 1 - rust * 0.6:
        a = max(a, (blot - (1 - rust * 0.6)) / (rust * 0.6) * 0.8)
    return shade(mix(base, face['rust'], min(1.0, a)), k)


def patchwork(face, base, x, d, tone):
    """Scrap patchwork, three sheets to a cell: galvanized corrugated, a plywood board nailed over the
    middle, a rusted-out corrugated sheet. A tall wall's second cell turns the order around, so a stack
    doesn't read as one tile. Tarps over the gaps are decor (`tarp_patch`, `wall_gap_tarp`)."""
    dim = 1.0 if tone == 0 else 0.92
    px = T - 1 - x if d >= 10 else x
    if px <= 5:
        return corrugated(face, base, px, d, tone, face['rust_amount'], 'patch-galv')
    if px >= 11:
        return corrugated(face, shade(face['rust_sheet'], 1 if tone == 0 else 0.92), px, d + 5, tone, 0.8, 'patch-rust')
    dd = d % T
    if px == 6:
        return shade(face['ply'], 0.62 * dim)  # the board's edge shadow on the sheet under it
    if px in (7, 9) and dd in (1, 8):
        return face['nail']
    if ihash('ply', px, dd // 2) % 4 == 0:
        return shade(face['grain'], dim)
    return shade(face['ply'], (1.06 if px == 7 else 1.0) * dim)


def quonset(face, base, x, d, tone):
    """A Quonset hut's half-cylinder shell: the corrugated ribs every 4px, flattening and darkening toward
    the wall top as the shell arcs away overhead, a lit band where the curve catches the light; an
    arched steel rib seam every 16px (a lap with a bolt every 4 rows), a bolted purlin line every 16px
    of depth, rust bleeding from the bolts. 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    t = max(0.0, min(1.0, d / 18))
    arc = (0.68 + 0.32 * t ** 0.7) * (1.07 if 5 <= d <= 8 else 1.0) * dim
    if x == 15:
        return shade(face['rib'], arc * (1.25 if dd % 4 == 1 else 1.0))
    if x == 0:
        return shade(face['rib'], arc * 1.18)
    if dd == 4:
        return shade(face['seam'], arc)
    if dd == 3 and x % 8 == 4:
        return shade(face['screw'], arc)
    k = (1 + (RIB[x % 4] - 1) * (0.5 + 0.5 * t)) * arc * (1.06 if dd == 5 else 1.0)
    a = 0.0
    if x % 8 == 4:
        n = 2 + ihash('qstreak', x // 8) % 7
        s = dd - 5
        if 0 <= s < n:
            a = min(0.85, face['rust_amount'] * 2) * (1 - s / (n + 1))
    return shade(mix(base, face['rust'], a), k)


def face_colour(mat, cell, x, y, shadows):
    face = mat['face']
    ramp = face['ramp']
    tone = cell.t[y, x]
    d = face_depth(cell.name, y)
    base = ramp[tone]

    kind = face['kind']
    if kind == 'blocks':
        # 4px running-bond courses, continuous across stacked cells (see template.face_depth).
        row = d // 4
        if d % 4 == 3:
            base = face['joint']
        elif (x + (row % 2) * 4) % 8 == 7:
            base = face['joint']
        dado = face.get('dado')
        if dado and d >= dado['at']:
            base = dado['stripe'] if d == dado['at'] else dado['joint'] if base == face['joint'] else dado['ramp'][tone]
    elif kind == 'tile':
        # A square 4px grid: wall tile, no bond offset.
        if d % 4 == 3 or x % 4 == 3:
            base = face['joint']
    elif kind == 'stripes':
        # Vertical wallpaper stripes: 2px of print every 4px.
        if x % 4 in (1, 2):
            base = face['stripe'] if tone == 0 else shade(face['stripe'], 0.9)
    elif kind == 'floral':
        # A half-drop sprig print: a bud with a leaf off it every 8px, alternate rows shifted 4px.
        for cx, cy in ((3, 3), (7, 7)):
            dx, dy = (x - cx) % 8, (d - cy) % 8
            if (dx, dy) == (0, 0):
                base = face['flower']
            elif (dx, dy) in ((1, 0), (0, 7)):
                base = shade(face['flower'], 0.88)
            elif (dx, dy) == (7, 1):
                base = face['leaf']
        if tone != 0 and base in (face['flower'], face['leaf']):
            base = shade(base, 0.9)
    elif kind == 'trellis':
        # A diamond lattice every 8px, a dot in each diamond's heart.
        if (x + d) % 8 == 0 or (x - d) % 8 == 0:
            base = face['lattice'] if tone == 0 else shade(face['lattice'], 0.9)
        elif x % 8 == 4 and d % 8 == 0:
            base = face['dot']
    elif kind == 'shored':
        # Shored earth: long rough-cut lagging planks in 4px courses, packed earth in the gaps and
        # where a plank has rotted out, held by a squared post every 16px. 16-periodic in depth.
        row = (d // 4) % 4
        dim = 1.0 if tone == 0 else 0.9
        px = x % T
        if px in (11, 12, 13):
            base = shade(face['post'], (1.18 if px == 11 else 0.78 if px == 13 else 1.0) * dim)
            if d % 8 == 5 and px == 12:
                base = shade(face['earth'], dim)  # a spike head
        elif d % 4 == 3 or px == 14 or (px + row * 5) % 11 == 3 and row % 2 or (row == 2 and 2 <= px <= 6):
            base = shade(face['earth'], dim)
            if ihash('pebble', px, d % T) % 6 == 0:
                base = shade(face['earth'], 1.3 * dim)
        elif d % 4 == 1 and ihash('grain', px // 3, row) % 3 == 0:
            base = shade(face['grain'], dim)
        elif d % 4 == 0:
            base = shade(base, 1.08)  # the plank's sunlit upper edge
    elif kind == 'logs':
        # Stacked round logs, 5/5/6px courses per 16px of depth (uneven, like real logs): a sunlit
        # crown, the body with grain dashes and the odd knot, a shadowed underside, then a light line
        # of chinking between courses.
        dd = d % T
        top, h = (0, 5) if dd < 5 else (5, 5) if dd < 10 else (10, 6)
        r = dd - top
        course = top // 5
        dim = 1.0 if tone == 0 else 0.9
        if r == h - 1:
            base = shade(face['joint'], dim)
        elif r == 0:
            base = shade(base, 1.14)
        elif r == h - 2:
            base = shade(base, 0.74)
        elif ihash('knot', course, x // 4) % 7 == 0 and x % 4 == 1 and r == 2:
            base = shade(face['grain'], 0.8 * dim)
        elif ihash('grain', course, r, x // 3) % 3 == 0:
            base = shade(face['grain'], dim)
    elif kind == 'studs':
        # An unfinished wall: 2x4 studs every 8px (lit west edge, shadow cast east onto the sheathing)
        # over plywood sheathing with streaky grain, a sheet seam every 16px behind a stud, and a
        # fire block nailed between the studs, alternate bays staggered. 16-periodic in depth.
        px = x % 8
        dd = d % T
        dim = 1.0 if tone == 0 else 0.9
        bay = x // 8 % 2
        if px in (3, 4):
            base = shade(face['stud'], (1.12 if px == 3 else 1.0) * dim)
            if ihash('knot', x // 8, dd // 3) % 9 == 0 and px == 4 and dd % 3 == 1:
                base = shade(face['grain'], 0.85 * dim)
        elif dd in ((5, 6) if bay == 0 else (6, 7)):
            base = shade(face['stud'], (1.06 if dd == (5 if bay == 0 else 6) else 0.84) * dim)
        elif px == 5:
            base = shade(base, 0.78)
        elif ihash('ply', dd, x // 5 + (dd % 3)) % 4 == 0:
            base = shade(face['grain'], dim)
        if dd == (7 if bay == 0 else 8) and px not in (3, 4):
            base = shade(base, 0.82)  # the block's shadow on the sheathing under it
    elif kind == 'planks':
        # Weathered vertical boards, 5/5/6px wide per 16px: a dark gap between boards, a lit west edge,
        # grain dashes, a nail pair near the top and a staggered butt joint per board; damp wicking up
        # from the foot in streaks, moss in the bottom rows. 16-periodic in depth.
        px = x % T
        dd = d % T
        dim = 1.0 if tone == 0 else 0.9
        left, w = (0, 5) if px < 5 else (5, 5) if px < 10 else (10, 6)
        r = px - left
        board = left // 5
        # The foot: the base outline, or (a 1-high run, its face running off the cell) the cell's bottom.
        foot = next((k for k in range(8) if y + k < T and cell.is_face_base(x, y + k)), None)
        if foot is None and not cell.name.startswith(FACE_CONTINUATION_PREFIXES) and T - 1 - y < 8 \
                and all(cell.c[yy, x] == FACE for yy in range(y, T)):
            foot = T - 1 - y
        if r == w - 1:
            base = shade(face['seam'], dim)
        elif dd == (3, 11, 7)[board] and board != 1:
            base = shade(face['seam'], 1.1 * dim)
        elif r == 0:
            base = shade(base, 1.1)
        elif dd == (3, 11, 7)[board] - 2 and r == w // 2 - 1 and board != 1:
            base = face['nail']
        elif ihash('grain', board, r, dd // 3) % 4 == 0:
            base = shade(face['grain'], dim)
        if foot is not None and r != w - 1:
            damp = 2 + ihash('damp', px) % 6 if ihash('wet', px) % 3 == 0 else 1
            if foot < damp:
                base = mix(base, face['damp'], 0.55 - 0.06 * foot)
            moss = face['moss']
            if foot == 0 or foot == 1 and ihash('moss', px) % 3 or foot == 2 and ihash('moss', px, 2) % 4 == 0:
                base = shade(moss[ihash('tuft', px, foot) % len(moss)], dim)
    elif kind == 'bars':
        # A cage: 1px bars every 3px with a crossbar every 8 rows, over the shadowed space beyond.
        # The 'beyond' is a fixed dim tone rather than any floor, so a cage reads right whatever room
        # it stands in.
        if x % 3 == 1 or d % 8 == 4:
            base = face['bar'] if x % 3 == 1 else face['rail']
        else:
            base = face['beyond']
        return base if not shadows or not cell.is_under_cap(x, y) else shade(base, 0.85)
    elif kind == 'glass':
        # Glass panes: mullion every 8px, a diagonal glint streak, no mottle.
        if x % 8 == 7:
            base = face['mullion']
        elif (x + d) % 11 in (0, 1):
            base = face['glint']
        bb = face.get('baseboard')
        if bb and (cell.is_face_base(x, y) or cell.is_face_base(x, min(T - 1, y + 1))):
            base = bb
        return base
    elif kind == 'greenhouse':
        # Greenhouse glazing: a white glazing bar every 8px (lit west edge, shaded east), a pane lap
        # every 8px of depth, a diagonal glint; a 3px painted kickboard at the foot (lit top rail),
        # the row of glass over it greened with algae. No mottle: glass stays clear.
        foot = next((k for k in range(3) if y + k < T and cell.is_face_base(x, y + k)), None)
        bar, kick = face['bar'], face['kick']
        if foot is not None:
            base = kick[2] if foot == 2 else kick[1] if x % 8 == 7 and foot == 1 else kick[0]
        elif x % 8 == 7:
            base = bar[0]
        elif x % 8 == 0:
            base = bar[1]
        elif d % 8 == 3:
            base = shade(bar[0], 0.9)
        elif y + 3 < T and cell.is_face_base(x, y + 3):
            base = face['algae'] if ihash('algae', x) % 3 else mix(base, face['algae'], 0.5)
        elif (x + d) % 11 in (0, 1):
            base = face['glint']
        if shadows and cell.is_under_cap(x, y):
            base = shade(base, 0.84)
        return base
    elif kind == 'diner':
        # Diner enamel, keyed to depth: a chrome cap trim and a pink pinstripe, mint panels with a seam
        # every 8px, a chrome strip band, two rows of 2px checker; below that (a tall wall) plain panel
        # down to a chrome kick plate at the foot.
        dim = 1.0 if tone == 0 else 0.92
        chrome = face['chrome']
        if d == 0 or d == 5:
            base = shade(chrome[0], dim)
        elif d == 1:
            base = shade(face['stripe'], dim)
        elif 6 <= d <= 9:
            base = shade(face['check'][(x // 2 + (d - 6) // 2) % 2], dim)
        elif d >= 10 and (cell.is_face_base(x, y) or cell.is_face_base(x, min(T - 1, y + 1))):
            base = shade(chrome[0] if cell.is_face_base(x, y) else chrome[1], dim)
        else:
            if x % face['seam_every'] == face['seam_every'] - 1:
                base = shade(face['seam'], dim)
            n = periodic_noise(('face', mat['name']), x, d % T, 4)
            base = shade(base, 1 + (n - 0.5) * 0.18 * face['mottle'] * 2)
        if shadows and cell.is_under_cap(x, y):
            base = shade(base, 0.86)
        return base
    elif kind == 'corrugated':
        base = corrugated(face, base, x, d, tone, face['rust_amount'], 'corr')
    elif kind == 'patchwork':
        base = patchwork(face, base, x, d, tone)
    elif kind == 'quonset':
        base = quonset(face, base, x, d, tone)
    elif kind in ('panel', 'steel'):
        if x % face['seam_every'] == face['seam_every'] - 1:
            base = face['seam'] if tone == 0 else shade(face['seam'], 0.92)
        elif kind == 'steel' and x % face['seam_every'] == 0 and d % 4 == 1:
            base = face['rivet']

    # Mottle: subtle 16-periodic grime, keyed to the main tone only so the alt tones keep reading
    # as the template's own shading.
    m = face.get('mottle', 0)
    if m and base not in (face.get('joint'), face.get('seam'), *(face['dado'][k] for k in ('joint', 'stripe') if 'dado' in face)):
        n = periodic_noise(('face', mat['name']), x, d % T, 4)
        base = shade(base, 1 + (n - 0.5) * 0.18 * m * 2)

    # Drop-ceiling edge trim: the angle strip along the top of a wall's face, its shadow line under it.
    trim = face.get('ceiling_trim')
    if trim and d in (0, 1):
        base = trim[d] if tone == 0 else shade(trim[d], 0.92)

    # Baseboard: 2px skirting where the wall stands on its base outline.
    bb = face.get('baseboard')
    if bb and (cell.is_face_base(x, y) or cell.is_face_base(x, min(T - 1, y + 1))):
        base = bb

    if shadows:
        if cell.is_under_cap(x, y):
            base = shade(base, 0.82)  # the cap's overhang shading the top of the face
        if cell.is_face_base(x, y) and not bb:
            base = shade(base, 0.88)  # contact shadow where the wall meets the floor
    return base


def log_ends(cell):
    """The cap pixels where a horizontal and a vertical cap stroke cross (both runs longer than a
    band is wide), plus their centre under the key None. Cached on the cell."""
    if not hasattr(cell, '_log_ends'):
        def run(x, y, dx, dy):
            n = 1
            for sgn in (1, -1):
                k = 1
                while 0 <= x + sgn * dx * k < T and 0 <= y + sgn * dy * k < T \
                        and cell.c[y + sgn * dy * k, x + sgn * dx * k] == CAP:
                    n += 1
                    k += 1
            return n
        runs = {(x, y): (run(x, y, 1, 0) > 6, run(x, y, 0, 1) > 6)
                for y in range(T) for x in range(T) if cell.c[y, x] == CAP}
        pts = [p for p, (h, v) in runs.items() if h and v]
        # A crossing only where both arms leave it — not a solid cap block (a mass, a pier head).
        if not ((True, False) in runs.values() and (False, True) in runs.values()):
            pts = []
        ends = {p: True for p in pts}
        if pts:
            ends[None] = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        cell._log_ends = ends
    return cell._log_ends


def cap_colour(mat, cell, x, y, shadows):
    cap = mat['cap']
    base = cap['ramp'][cell.t[y, x]]
    if cap['joints']:
        along = x if cell.cap_orient(x, y) == 0 else y
        if along in cap['joints']:
            base = cap['joint']
    if cap.get('grain') and base != cap.get('joint'):
        # Grain dashes along the cap's stroke: the top of the uppermost log seen from above. Where the
        # cap turns a corner, the crossing logs' sawn ends: end-grain rings round the crossing's middle.
        ends = log_ends(cell)
        if (x, y) in ends:
            cx, cy = ends[None]
            ring = int(max(abs(x - cx), abs(y - cy)) + 0.5)
            base = cap['end'] if ring % 2 == 0 else shade(cap['end'], 0.8)
        else:
            o = cell.cap_orient(x, y)
            along, across = (x, y) if o == 0 else (y, x)
            if across % 2 == 1 and ihash('capgrain', across, along // 3) % 3 == 0:
                base = cap['grain']
    n = periodic_noise(('cap', mat['name']), x, y, 4)
    base = shade(base, 1 + (n - 0.5) * 0.08)
    if shadows and cell.at(x, y + 1) == OUTLINE and cell.at(x, y + 2) == FACE:
        base = shade(base, 0.94)  # the cap's south lip, just before it drops to the face
    return base


def floor_colour(mat, cell, x, y):
    # No texture of our own: the template floor carries its own baked noise (the per-pixel scale),
    # dampened in paint() so it stays as subtle on a saturated floor as it is on the grey template.
    return mat['floor'][cell.t[y, x]]


def paint(cell, mat, shadows=True):
    """The cell re-skinned in `mat`, as an RGBA array."""
    out = np.zeros((T, T, 4), np.uint8)
    for y in range(T):
        for x in range(T):
            cls = cell.c[y, x]
            if cls == EMPTY:
                continue
            if cls == OUTLINE:
                col = mat['outline'][0]
            elif cls == CAP:
                col = cap_colour(mat, cell, x, y, shadows)
            elif cls == FACE:
                col = face_colour(mat, cell, x, y, shadows)
            else:
                col = floor_colour(mat, cell, x, y)
            # The template's own off-anchor shading (floor noise, outline highlights), re-applied —
            # at half strength on the floor, where the grey master's noise reads louder on colour.
            s = float(cell.s[y, x])
            if cls == FLOOR:
                s = 1 + (s - 1) * 0.5
            out[y, x] = (*shade(col, s), 255)
    return out


def check(cell, im, mname):
    """The painted piece is opaque exactly where the template is."""
    if ((cell.c == EMPTY) != (im[..., 3] == 0)).any():
        raise SystemExit(f'{mname} {cell.name}: painted silhouette differs from the template')
