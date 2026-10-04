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
from template import CAP, EMPTY, FACE, FLOOR, OUTLINE, T, face_depth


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
    elif kind in ('panel', 'steel'):
        if x % face['seam_every'] == face['seam_every'] - 1:
            base = face['seam'] if tone == 0 else shade(face['seam'], 0.92)
        elif kind == 'steel' and x % face['seam_every'] == 0 and d % 4 == 1:
            base = face['rivet']

    # Mottle: subtle 16-periodic grime, keyed to the main tone only so the alt tones keep reading
    # as the template's own shading.
    m = face.get('mottle', 0)
    if m and base not in (face.get('joint'), face.get('seam')):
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
