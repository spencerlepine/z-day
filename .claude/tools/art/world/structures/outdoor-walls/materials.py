"""
Wall materials: palette, texture and damage treatment per material.

Every texture is a function of a pixel's CELL coordinates (and, on the face, of its depth below the cap),
so it repeats every 16px and runs on unbroken from one piece into the next. Courses and joints are
measured from the cap down, never from the cell's top, so they line up on every piece the template has.

Palettes are 1990s grime: muted, no pure colour, tuned against the grass/dirt/gravel/sand ground and
kept clear of the boulder `stone` and mossy-rock ramps in .claude/tools/art/world/props/palettes/objects.yaml.
"""

from template import T


def _rgb(c):
    return tuple(int(v) for v in c)


MATERIALS = [
    dict(
        name='brick',
        label='Brick',
        summary='rust-brown running-bond brick under a grey concrete coping',
        outline=(36, 26, 24),
        face=dict(kind='courses', courses=[(2, [0, 8]), (2, [4, 12])],
                  ramp=[(70, 40, 35), (90, 52, 42), (108, 64, 50), (124, 78, 60)],
                  joint=(82, 74, 66), shadow=(52, 36, 32), grime=(64, 44, 38)),
        cap=dict(kind='slabs', joints=[5, 13], ramp=[(86, 82, 76), (108, 104, 96), (128, 123, 112)], joint=(76, 72, 66)),
        crack=(44, 30, 28), cavity=[(30, 22, 21), (46, 32, 29)], core=(96, 70, 58),
        stain=(66, 50, 46),
        overgrowth='moss',
    ),
    dict(
        name='concrete',
        label='Concrete',
        summary='poured concrete panels, form-tie holes and rain streaks; spalls to rusted rebar',
        outline=(34, 36, 38),
        face=dict(kind='panel', ramp=[(70, 72, 72), (88, 90, 88), (100, 101, 97), (112, 112, 106)],
                  joint=(62, 64, 64), shadow=(60, 62, 62), grime=(72, 72, 68), ties=[4, 12], tie_depth=3,
                  seams=[8], streaks=[2, 13]),
        cap=dict(kind='slabs', joints=[8], ramp=[(98, 99, 96), (118, 118, 112), (134, 133, 124)], joint=(84, 85, 82)),
        crack=(48, 50, 50), cavity=[(42, 43, 44), (58, 59, 58)], core=(124, 122, 114),
        stain=(76, 78, 76), rebar=[(78, 46, 32), (112, 68, 44)],
        overgrowth='moss',
    ),
    dict(
        name='stone',
        label='Stone',
        summary='cool slate-grey cut ashlar in uneven courses, flat capstones',
        outline=(30, 30, 36),
        face=dict(kind='courses', courses=[(3, [5, 12]), (2, [2, 9])],
                  ramp=[(64, 63, 72), (82, 81, 90), (100, 98, 106), (118, 115, 120)],
                  joint=(50, 49, 57), shadow=(46, 45, 53), grime=(58, 57, 63), bevel=True),
        cap=dict(kind='slabs', joints=[6, 14], ramp=[(98, 96, 104), (120, 117, 122), (138, 134, 136)], joint=(78, 76, 84)),
        crack=(40, 39, 46), cavity=[(28, 28, 33), (44, 43, 50)], core=(110, 106, 110),
        stain=(70, 72, 70),
        overgrowth='moss',
    ),
    dict(
        name='sandstone',
        label='Sandstone',
        summary='sun-bleached, eroded red-buff blocks with rounded corners; drifts of sand',
        outline=(46, 34, 28),
        face=dict(kind='courses', courses=[(3, [3, 11]), (2, [7, 15])],
                  ramp=[(98, 72, 54), (118, 90, 66), (136, 106, 78), (152, 122, 92)],
                  joint=(80, 60, 46), shadow=(72, 54, 42), grime=(92, 70, 52), bevel=True, rounded=True),
        cap=dict(kind='slabs', joints=[4, 12], ramp=[(128, 100, 74), (148, 118, 88), (164, 134, 102)], joint=(104, 80, 60)),
        crack=(66, 48, 38), cavity=[(52, 38, 31), (72, 54, 42)], core=(160, 128, 96),
        stain=(104, 82, 64),
        overgrowth='scrub',
    ),
    dict(
        name='hedge',
        label='Hedge',
        summary='overgrown privet hedge, dark blue-green, clumped leaves; dies back to brown and bare twigs',
        bullet_can_penetrate=True,
        lumpy=[0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0],
        outline=(22, 30, 26),
        face=dict(kind='leaves', ramp=[(30, 40, 34), (40, 54, 44), (52, 68, 54), (66, 84, 64), (86, 102, 76)]),
        cap=dict(kind='leaves', ramp=[(40, 54, 44), (54, 72, 56), (70, 90, 66), (92, 110, 80)]),
        crack=(26, 32, 26), cavity=[(20, 24, 20), (34, 38, 30)], core=(84, 66, 46),
        stain=(76, 70, 46), twig=[(62, 48, 36), (88, 68, 48)], dead=[(72, 58, 40), (94, 76, 52), (112, 92, 62)],
        overgrowth='shoots',
    ),
]

# Overgrowth layers: what grows on a material left alone for a few years.
OVERGROWTH = {
    'moss': dict(ramp=[(44, 54, 34), (60, 72, 40), (80, 90, 50), (104, 110, 64)], vine=(40, 50, 32)),
    'scrub': dict(ramp=[(92, 82, 50), (114, 102, 62), (138, 124, 78), (156, 142, 94)], vine=(84, 70, 44)),
    'shoots': dict(ramp=[(64, 80, 50), (84, 102, 60), (108, 122, 74), (134, 142, 92)], vine=(52, 62, 40)),
}


def ihash(*args):
    """A small deterministic integer hash (Python's own `hash` is salted per run for strings)."""
    h = 2166136261
    for a in args:
        for ch in str(a):
            h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
        h = ((h ^ 0x9E) * 16777619) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 0x5BD1E995) & 0xFFFFFFFF
    h ^= h >> 15
    return h


def unit_fraction(*args):
    return ihash(*args) / 0xFFFFFFFF


def periodic_noise(seed, x, y, cells=4):
    """Value noise that repeats every 16px in both axes: `cells` lattice cells per period, bilinear."""
    step = T / cells
    gx, gy = x / step, y / step
    x0, y0 = int(gx) % cells, int(gy) % cells
    x1, y1 = (x0 + 1) % cells, (y0 + 1) % cells
    fx, fy = gx - int(gx), gy - int(gy)
    v = lambda a, b: unit_fraction(seed, a, b)
    top = v(x0, y0) * (1 - fx) + v(x1, y0) * fx
    bot = v(x0, y1) * (1 - fx) + v(x1, y1) * fx
    return top * (1 - fy) + bot * fy


def course_at(face, d):
    """For face depth `d` (0 = the row under the cap): (course index, row within course, course height) or None on a joint row."""
    if d == 0:
        return None
    k = d - 1
    i = 0
    courses = face['courses']
    while True:
        h = courses[i % len(courses)][0]
        if k < h:
            return i, k, h
        if k == h:
            return None
        k -= h + 1
        i += 1


def unit_at(face, x, d):
    """The masonry unit under a face pixel, as (course, segment, left joint, right joint), or None on mortar."""
    if face['kind'] != 'courses':
        return None
    c = course_at(face, d)
    if c is None:
        return None
    ci, row, h = c
    joints = face['courses'][ci % len(face['courses'])][1]
    if x in joints:
        return None
    seg = sum(1 for j in joints if j < x) % len(joints)
    left = max([j for j in joints if j < x], default=joints[-1] - T)
    right = min([j for j in joints if j > x], default=joints[0] + T)
    return ci, seg, left, right, row, h


def face_colour(mat, x, d, rd, seed):
    """A face pixel: `d` rows below the cap, `rd` rows above the base outline."""
    face = mat['face']
    ramp = face['ramp']
    kind = face['kind']
    if kind == 'leaves':
        n = periodic_noise(('leaf', mat['name'], seed), x, d + 3, 4) * 0.6 + periodic_noise(('leaf2', mat['name'], seed), x, d + 3, 8) * 0.4
        t = n * (len(ramp) - 0.01) - (1.2 if rd == 0 else 0.5 if rd == 1 else 0) + (0.4 if d == 0 else 0)
        # Sparse bright leaf tips, 16-periodic.
        if ihash('tip', mat['name'], seed, x, d) % 23 == 0 and d < 5:
            t += 1.5
        return _rgb(ramp[max(0, min(len(ramp) - 1, int(t)))])
    if d == 0:
        return face['shadow']
    if kind == 'panel':
        if x in face['seams']:
            return face['joint']
        if d == face['tie_depth'] and x in face['ties']:
            return face['joint']
        n = periodic_noise(('mottle', mat['name'], seed), x, d, 4)
        tone = 2 if n > 0.55 else 1
        if any(x == s for s in face['streaks']) and d <= 3:
            tone -= 1
        if any((x - s) % T == 1 for s in face['seams']):
            tone = 3  # the lit lip of the seam
        if rd == 0:
            return face['grime']
        return ramp[max(0, tone)]
    # Masonry courses.
    u = unit_at(face, x, d)
    if u is None:
        return face['joint']
    ci, seg, left, right, row, h = u
    if face.get('rounded') and (x == left + 1 or x == right - 1) and (row == 0 or row == h - 1):
        return face['joint']
    r = ihash('unit', mat['name'], seed, ci % len(face['courses']), seg)
    tone = 1 + (r % 3 == 0) - (r % 7 == 0)
    if row == 0:
        tone += 1
    elif row == h - 1 and h > 2:
        tone -= 1
    if face.get('bevel') and x == left + 1 and row > 0:
        tone += 1
    if rd == 0:
        tone -= 1
    return ramp[max(0, min(len(ramp) - 1, tone))]


def cap_colour(mat, x, y, orient, corner, lit, shade, seed):
    cap = mat['cap']
    ramp = cap['ramp']
    if cap['kind'] == 'leaves':
        n = periodic_noise(('capleaf', mat['name'], seed), x, y, 4) * 0.5 + periodic_noise(('capleaf2', mat['name'], seed), x, y, 8) * 0.5
        t = 1 + (n - 0.5) * 2.4 + (0.8 if lit else 0) - (1.0 if shade else 0)
        return _rgb(ramp[max(0, min(len(ramp) - 1, int(round(t))))])
    along = x if orient == 0 else y
    if along in cap['joints'] and not corner:
        return cap['joint']
    tone = 1 + (1 if lit else 0) - (1 if shade else 0)
    return ramp[max(0, min(len(ramp) - 1, tone))]
