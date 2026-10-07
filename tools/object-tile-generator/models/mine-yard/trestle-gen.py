#!/usr/bin/env python3
"""Writes the mine-trestle-*.object.yaml models next to this file.

The mine yard's timber rail trestle, carrying the narrow-gauge ore line over low ground, as pieces
the map lays in a run: weathered grey timber bents (battered outer posts, cap beam, sill, X braces)
under two stringers, tarred brown ties and pale steel rails (the rail-road path sheet's colours and
gauge, so the line reads as the same track where it comes down to the ground).

* east-west 3x2: bents every 1.5 m (x -0.75 / 0.75), deck running off both side edges (margin 0),
  girts and sway braces on the south face; ties at a 4 px pitch.
* north-south 2x3: bents every 24 px of screen (2.615 m of ground, foot rows 44 and 20), deck running
  off the top and bottom edges; ties at a 4 px screen pitch (0.4359 m).
* end 2x2: the east end of an east-west run, the deck landing on a log crib and the track dropping
  down a ballast ramp to the ground at the east edge.
* broken east-west 3x2: the west bent knocked flat into a heap of timbers, the deck snapped, its
  west half sagging, the east half cantilevered off the east bent with ties gone and a rail hanging.

Every bent is its own instance with a foot box (`collider: instances`) so only its feet collide;
the deck, girts and braces are one collider-less instance sorted last (largest foot x on the shared
foot row), shifted back so it lines up.

Edit the numbers here and re-run `python3 models/mine-yard/trestle-gen.py`, then
`python3 -m objgen render models/mine-yard/mine-trestle-*.object.yaml`.
"""
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PX = 16.0
SIN = math.sin(math.radians(35))
NS_PX = PX * SIN                  # px of screen per m of ground y

STR_Z, STR_H = 0.99, 0.06         # stringers
TIE_Z, TIE_H = 1.085, 0.035       # ties
RAIL_Z, RAIL_H = 1.15, 0.03       # rails
CAP_Z, CAP_H = 0.87, 0.06         # bent cap beam
POST_R = 0.06
BRACE_R = 0.045

# east-west geometry (ground y of the deck centre line, half widths)
EW_YC = 0.7
EW_STR = 0.3                      # stringer offset from the centre line
EW_TIE = 0.5                      # tie half-length
EW_RAIL = 0.3                     # rail offset
EW_PITCH = 0.25                   # 4 px
# north-south
NS_STR = 0.27
NS_TIE = 0.44
NS_RAIL = 0.25
NS_PITCH = 4 / NS_PX              # 4 px of screen

MATS = """materials:
  timber: {ramp: dead_wood, bands: [-0.3, 0.1, 0.6]}
  brace:  {ramp: dead_wood, bands: [-0.2, 0.25, 0.7]}
  beam:   {ramp: conifer_bark, bands: [-0.3, 0.1, 0.6]}
  tie:    {ramp: mines-yard-tie, bands: [-0.1, 0.5]}
  rail:   {ramp: mines-yard-rail, bands: [-0.1, 0.5], priority: 3}
  split:  {ramp: cut_wood, bands: [-5, 0.5], priority: 1.5}
  rock:   {ramp: stone, bands: [-0.25, 0.2, 0.7]}
  ballast: {ramp: stone_dark, bands: [-0.25, 0.2, 0.7]}
"""


def f(v):
    return f"{v:.4f}".rstrip("0").rstrip(".") if abs(v) > 1e-9 else "0"


def vec(v):
    return "[" + ", ".join(f(x) for x in v) + "]"


def box(group, mat, c, half, radius=0.01, rot=None, extra=""):
    r = f", rot: {vec(rot)}" if rot else ""
    return f"      - {{group: {group}, mat: {mat}{r}, box: {{c: {vec(c)}, half: {vec(half)}, radius: {f(radius)}}}{extra}}}"


def cone(group, mat, a, b, r1, r2=None):
    r2 = r1 if r2 is None else r2
    return f"      - {{group: {group}, mat: {mat}, cone: {{a: {vec(a)}, b: {vec(b)}, r1: {f(r1)}, r2: {f(r2)}}}}}"


def shift_x(part, d):
    """Shift a part line's box/cone x coordinates by d."""
    import re

    def rep(m):
        xs = m.group(1)
        return "[" + f(float(xs) + d) + ","
    return re.sub(r"(?<=c: )\[(-?[0-9.]+),|(?<=a: )\[(-?[0-9.]+),|(?<=b: )\[(-?[0-9.]+),",
                  lambda m: "[" + f(float(m.group(1) or m.group(2) or m.group(3)) + d) + ",", part)


def pitch_about(c, hinge, deg):
    """Rotate point c (x, y, z) in the x-z plane about hinge (x, z) by `deg` (+ tips +x up)."""
    t = math.radians(deg)
    dx, dz = c[0] - hinge[0], c[2] - hinge[1]
    return [hinge[0] + dx * math.cos(t) - dz * math.sin(t), c[1], hinge[1] + dx * math.sin(t) + dz * math.cos(t)]


# --- bents --------------------------------------------------------------------------------------

def bent_ew(group="bent"):
    """A bent standing across an east-west run (its plane is y-z), at local x 0, feet from y 0.05."""
    y0, y1 = EW_YC - 0.65, EW_YC + 0.65
    p = [
        box(group, "timber", [0, EW_YC, 0.05], [0.08, 0.72, 0.05]),
        box(group, "beam", [0, EW_YC, CAP_Z], [0.08, 0.66, CAP_H]),
        cone(group, "timber", [0, y0, 0.05], [0, EW_YC - 0.5, CAP_Z - CAP_H], 0.08, 0.07),
        cone(group, "timber", [0, y1, 0.05], [0, EW_YC + 0.5, CAP_Z - CAP_H], 0.08, 0.07),
        cone(group, "timber", [0, EW_YC - 0.18, 0.05], [0, EW_YC - 0.18, CAP_Z - CAP_H], POST_R),
        cone(group, "timber", [0, EW_YC + 0.18, 0.05], [0, EW_YC + 0.18, CAP_Z - CAP_H], POST_R),
        cone(group, "brace", [0.07, y0 + 0.08, 0.14], [0.07, y1 - 0.12, CAP_Z - 0.1], BRACE_R),
        cone(group, "brace", [0.07, y1 - 0.08, 0.14], [0.07, y0 + 0.12, CAP_Z - 0.1], BRACE_R),
    ]
    return p


def bent_ns(group="bent"):
    """A bent standing across a north-south run (its plane is x-z), at local y 0, splayed wider than
    the deck so its battered legs show either side of it."""
    yc = 0.08
    top = CAP_Z - CAP_H
    p = [
        box(group, "timber", [0, yc, 0.05], [0.94, 0.08, 0.05]),
        box(group, "beam", [0, yc, CAP_Z], [0.74, 0.08, CAP_H]),
        cone(group, "timber", [-0.86, yc, 0.05], [-0.62, yc, top], 0.08, 0.07),
        cone(group, "timber", [0.86, yc, 0.05], [0.62, yc, top], 0.08, 0.07),
        cone(group, "timber", [-0.22, yc, 0.05], [-0.22, yc, top], POST_R),
        cone(group, "timber", [0.22, yc, 0.05], [0.22, yc, top], POST_R),
        cone(group, "brace", [-0.76, yc - 0.07, 0.14], [0.66, yc - 0.07, top - 0.06], BRACE_R),
        cone(group, "brace", [0.76, yc - 0.07, 0.14], [-0.66, yc - 0.07, top - 0.06], BRACE_R),
    ]
    return p


# --- decks --------------------------------------------------------------------------------------

def deck_ew(x0, x1, dx, skip=lambda x: False, hinge=None, deg=0.0, group="deck", rails=True):
    """East-west deck from x0 to x1 (local coords already shifted by dx). Ties on the 4 px grid."""
    out = []

    def T(c):
        return pitch_about(c, hinge, deg) if hinge else c

    rot = [deg, 0, 0] if hinge else None
    xm, hx = (x0 + x1) / 2, (x1 - x0) / 2
    for s in (-1, 1):
        out.append(box(group, "beam", [v if i else v + dx for i, v in enumerate(T([xm, EW_YC + s * EW_STR, STR_Z]))],
                       [hx, 0.07, STR_H], rot=rot))
    n0 = math.ceil((x0 - 0.125) / EW_PITCH)
    n1 = math.floor((x1 - 0.125) / EW_PITCH)
    for n in range(n0, n1 + 1):
        x = 0.125 + n * EW_PITCH
        if x - 0.06 < x0 - 1e-6 or x + 0.06 > x1 + 1e-6 or skip(x):
            continue
        c = T([x, EW_YC, TIE_Z])
        out.append(box(group, "tie", [c[0] + dx, c[1], c[2]], [0.06, EW_TIE, TIE_H], radius=0.005, rot=rot))
    if rails:
        for s in (-1, 1):
            c = T([xm, EW_YC + s * EW_RAIL, RAIL_Z])
            out.append(box("rail", "rail", [c[0] + dx, c[1], c[2]], [hx, 0.035, RAIL_H], radius=0.005, rot=rot))
    return out


def deck_ns(y0, y1, dy=0.0, group="deck"):
    out = []
    ym, hy = (y0 + y1) / 2, (y1 - y0) / 2
    for s in (-1, 1):
        out.append(box(group, "beam", [s * NS_STR, ym + dy, STR_Z], [0.07, hy, STR_H]))
    n0 = math.ceil(y0 / NS_PITCH)
    n1 = math.floor(y1 / NS_PITCH)
    for n in range(n0, n1 + 1):
        y = n * NS_PITCH
        out.append(box(group, "tie", [0, y + dy, TIE_Z], [NS_TIE, 0.1, TIE_H], radius=0.005))
    for s in (-1, 1):
        out.append(box("rail", "rail", [s * NS_RAIL, ym + dy, RAIL_Z], [0.035, hy, RAIL_H], radius=0.005))
    return out


def ew_south_face(x0, x1, dx, bents, group="face"):
    """A girt along the south face of an east-west run and knee braces off each bent to the stringer."""
    ys = EW_YC - 0.62
    out = [box(group, "brace", [(x0 + x1) / 2 + dx, ys, 0.42], [(x1 - x0) / 2, 0.04, 0.04], radius=0.005)]
    for b in bents:
        for s in (-1, 1):
            out.append(cone(group, "brace", [b + s * 0.06 + dx, ys - 0.02, 0.5], [b + s * 0.42 + dx, ys + 0.1, STR_Z - STR_H], BRACE_R))
    return out


GROUPS_BENT = "    groups:\n      bent: {k: 0.0}\n"
GROUPS_DECK = "    groups:\n      face: {k: 0.0}\n      deck: {k: 0.0, join: 0.0}\n      rail: {k: 0.0, join: 0.0}\n"


def header(name, comment, desc, cells, margin=0):
    c = "\n".join("# " + l for l in comment.strip().splitlines())
    return (f"{c}\n# GENERATED by trestle-gen.py in this folder: edit that, not this file.\n"
            f"name: {name}\ndescription: {desc}\ncells: {vec(cells)}\ncollider: instances\n"
            f"render: {{margin: {margin}, depth_jump: 0.1, inner_lines: selout, ao: {{strength: 0.6, threshold: 0.3}}}}\n"
            f"{MATS}instances:\n")


def inst(foot, box_, shadow, groups, parts, seed=1):
    b = "null" if box_ is None else vec(box_)
    s = "null" if shadow is None else "{" + ", ".join(f"{k}: {f(v)}" for k, v in shadow.items()) + "}"
    return (f"  - foot: {vec(foot)}\n    box: {b}\n    shadow: {s}\n    seed: {seed}\n{groups}    parts:\n"
            + "\n".join(parts) + "\n")


def write(fname, text):
    with open(os.path.join(HERE, fname), "w") as fh:
        fh.write(text)


BENT_BOX_EW = [6, 13]
BENT_BOX_NS = [30, 4]


def trestle_ew():
    out = header("mine-trestle-horizontal", """
Timber rail trestle east-west (3x2): two weathered grey timber bents carrying the ore line high over
low ground, stringers, tarred ties and pale steel rails running off both side edges so pieces tile
end to end; a girt and sway braces across the south face. Only the bents' feet collide.""",
                 "A weathered timber rail trestle carrying the narrow-gauge ore line east-west over low ground.", [3, 2])
    for bx in (-0.75, 0.75):
        out += inst([24 + bx * PX, 30], BENT_BOX_EW, {"rx": 4, "ry": 2.5, "dy": -6}, GROUPS_BENT, bent_ew())
    dx = -(41 - 24) / PX
    parts = ew_south_face(-1.6, 1.6, dx, [-0.75, 0.75]) + deck_ew(-1.62, 1.62, dx)
    out += inst([41, 30], None, {"rx": 23, "ry": 3, "dx": -17, "dy": -6}, GROUPS_DECK, parts)
    write("mine-trestle-horizontal.object.yaml", out)


def trestle_ns():
    out = header("mine-trestle-vertical", """
Timber rail trestle north-south (2x3): two weathered grey timber bents seen face on, X-braced,
carrying the ore line over low ground; stringers, tarred ties and pale steel rails running off the
top and bottom edges so pieces tile in a column. Only the bents' feet collide.""",
                 "A weathered timber rail trestle carrying the narrow-gauge ore line north-south over low ground.", [2, 3])
    for fy in (20, 44):
        out += inst([16, fy], BENT_BOX_NS, {"rx": 14, "ry": 2, "dy": -1}, GROUPS_BENT, bent_ns())
    # deck instance on foot row 46: ground y measured from there
    parts = []
    parts += deck_ns(-2.2, 4.0)
    out += inst([16, 46], None, None, GROUPS_DECK, parts)
    write("mine-trestle-vertical.object.yaml", out)


def trestle_end():
    out = header("mine-trestle-end-east", """
Trestle end / abutment (2x2): the east end of an east-west trestle run, its deck coming in off the
west edge onto a log crib of squared timbers packed with rock, the track then dropping down a
steep ballast ramp to the ground at the east edge, where the rail-road path carries on. The crib
and the ramp's foot collide.""",
                 "The end of a timber rail trestle, its deck landing on a rock-filled log crib and the track dropping down a ballast ramp.", [2, 2], margin=0)
    # crib: courses of squared timbers, alternating long (east-west) and short (north-south) faces
    crib = []
    x0, x1 = -0.72, -0.12
    xc, hx = (x0 + x1) / 2, (x1 - x0) / 2
    y0, y1 = EW_YC - 0.6, EW_YC + 0.6
    z = 0.0
    k = 0
    while z + 0.16 <= STR_Z - STR_H + 0.02:
        zc = z + 0.08
        if k % 2 == 0:
            for yy in (y0 + 0.08, y1 - 0.08):
                crib.append(box("crib", "timber", [xc, yy, zc], [hx + 0.06, 0.08, 0.075], radius=0.015))
        else:
            for xx in (x0 + 0.08, x1 - 0.08):
                crib.append(box("crib", "beam", [xx, EW_YC, zc], [0.08, 0.66, 0.075], radius=0.015,
                                extra=", regions: [{where: \"y < %s\", mat: split}]" % f(y0 - 0.0)))
        z += 0.155
        k += 1
    crib.append(box("crib", "rock", [xc, EW_YC, 0.5], [hx - 0.06, 0.42, 0.42], radius=0.04, extra=", noise: {amp: 0.03, freq: 10}"))
    cx = 9
    # ballast ramp from the crib down east to the ground, in the crib's instance so they share depth
    ang = -45.0
    hinge = (x1, STR_Z + STR_H)
    L = (STR_Z + STR_H) / math.sin(math.radians(-ang))
    c = pitch_about([x1 + L / 2, EW_YC, STR_Z + STR_H - 0.3], hinge, ang)
    crib.append(box("crib", "ballast", [c[0], EW_YC + 0.04, c[2]], [L / 2, 0.5, 0.3], radius=0.05, rot=[ang, 0, 0],
                    extra=", noise: {amp: 0.02, freq: 10}"))
    crib = [shift_x(p, (16 - cx) / PX) for p in crib]
    out += inst([cx, 30], [14, 13], {"rx": 9, "ry": 3, "dx": 3, "dy": -6}, "    groups:\n      crib: {k: 0.0}\n", crib)
    # deck + track instance (drawn last): foot x shifted to 30
    dx = -(30 - 16) / PX
    parts = []
    # the deck from the west edge onto the crib
    parts += deck_ew(-1.1, x1, dx)
    # ties and rails down the ramp
    n = int(L / 0.25)
    for i in range(n):
        t = 0.14 + i * 0.25
        if t > L - 0.06:
            break
        cc = pitch_about([x1 + t, EW_YC, STR_Z + STR_H + 0.035], hinge, ang)
        parts.append(box("deck", "tie", [cc[0] + dx, EW_YC, cc[2]], [0.065, EW_TIE + 0.04, 0.045], radius=0.005, rot=[ang, 0, 0]))
    for s in (-1, 1):
        cc = pitch_about([x1 + L / 2, EW_YC + s * EW_RAIL, STR_Z + STR_H + 0.095], hinge, ang)
        parts.append(box("rail", "rail", [cc[0] + dx, cc[1], cc[2]], [L / 2 + 0.05, 0.035, RAIL_H], radius=0.005, rot=[ang, 0, 0]))
    # rail ends running on along the ground to the east edge
    for s in (-1, 1):
        parts.append(box("rail", "rail", [0.9 + dx, EW_YC + s * EW_RAIL, 0.07], [0.14, 0.035, RAIL_H], radius=0.005))
    parts.append(box("deck", "tie", [0.88 + dx, EW_YC, 0.02], [0.06, EW_TIE, 0.02], radius=0.005))
    out += inst([30, 30], [8, 13], None, GROUPS_DECK, parts)
    write("mine-trestle-end-east.object.yaml", out)


def trestle_broken():
    out = header("mine-trestle-broken-horizontal", """
Broken trestle span east-west (3x2): the east bent still standing, the west one knocked flat into a
heap of snapped timbers on the ground; the deck broken mid-span, its west half sagging down from
the west edge, the east half cantilevered off the east bent with ties gone and a rail hanging. Its
ends meet a whole trestle's deck at the side edges. The standing bent's feet and the fallen
timbers collide.""",
                 "A broken timber rail trestle span, one bent knocked flat, the deck snapped and sagging, a rail hanging.", [3, 2])
    out += inst([24 + 0.75 * PX, 30], BENT_BOX_EW, {"rx": 4, "ry": 2.5, "dy": -6}, GROUPS_BENT, bent_ew())
    # fallen bent: timbers lying on the ground under the gap
    fallen = [
        # the knocked-down bent lying flat, its posts splayed on the ground, the cap snapped off
        box("bent", "timber", [0.05, 0.62, 0.07], [0.62, 0.075, 0.07], rot=[0, 12, 0], extra=", regions: [{where: \"x > 0.55\", mat: split}]"),
        box("bent", "timber", [-0.1, 0.3, 0.07], [0.58, 0.075, 0.07], rot=[0, -8, 0], extra=", regions: [{where: \"x < -0.6\", mat: split}]"),
        box("bent", "beam", [0.15, 1.0, 0.07], [0.5, 0.075, 0.07], rot=[0, 25, 0]),
        box("bent", "brace", [-0.2, 0.62, 0.17], [0.5, 0.045, 0.045], rot=[6, -38, 0]),
        box("bent", "tie", [0.55, 0.1, 0.04], [0.06, 0.38, 0.035], rot=[0, 24, 0]),
    ]
    # the fallen heap's own foot row, at local origin 22 px: put it at bent x -0.75
    out += inst([12, 30], [22, 12], {"rx": 12, "ry": 3, "dy": -5}, "    groups:\n      bent: {k: 0.0}\n", fallen, seed=3)
    dx = -(41 - 24) / PX
    parts = ew_south_face(0.2, 1.6, dx, [0.75])
    # west half: sags from the west edge down to a broken end
    parts += deck_ew(-1.62, -0.5, dx, hinge=(-1.62, TIE_Z), deg=-15.0,
                     skip=lambda x: x in (-0.875,))
    # east half: cantilevered off the east bent, a few ties gone toward the broken end
    parts += deck_ew(0.15, 1.62, dx, hinge=(1.62, TIE_Z), deg=5.0, skip=lambda x: x in (0.375, 0.625), rails=False)
    # rails: the north one runs on past the broken stringers, the south one snapped and hanging down
    c = pitch_about([0.6, EW_YC + EW_RAIL, RAIL_Z], (1.62, TIE_Z), 5.0)
    parts.append(box("rail", "rail", [c[0] + dx, c[1], c[2]], [1.0, 0.035, RAIL_H], radius=0.005, rot=[5, 0, 0]))
    c = pitch_about([0.9, EW_YC - EW_RAIL, RAIL_Z], (1.62, TIE_Z), 5.0)
    parts.append(box("rail", "rail", [c[0] + dx, c[1], c[2]], [0.72, 0.035, RAIL_H], radius=0.005, rot=[5, 0, 0]))
    hz = pitch_about([0.18, EW_YC - EW_RAIL, RAIL_Z], (1.62, TIE_Z), 5.0)
    parts.append(cone("rail", "rail", [hz[0] + dx, hz[1], hz[2]], [-0.05 + dx, EW_YC - EW_RAIL - 0.15, 0.45], 0.035))
    out += inst([41, 30], None, {"rx": 16, "ry": 3, "dx": -8, "dy": -6}, GROUPS_DECK, parts)
    write("mine-trestle-broken-horizontal.object.yaml", out)


if __name__ == "__main__":
    trestle_ew()
    trestle_ns()
    trestle_end()
    trestle_broken()
