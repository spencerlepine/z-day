#!/usr/bin/env python3
"""Writes the radio-mast-*.object.yaml models next to this file.

objgen has no lattice generator, so the mast's three legs, its rings and its zigzag braces are
spelled out as cone segments from one function: the full (1x4) and medium (1x3) masts differ only
in height, the snapped one (1x2) is the same lattice cut short with its top section folded over
toward the camera and debris at its foot. Edit the numbers here and re-run
`python3 models/radio-masts/radio-mast-gen.py`, then `python3 -m objgen render ...`.
"""
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))

R_BASE = 0.30     # leg spread at the foot (m, from the axis)
R_TOP = 0.15      # leg spread at the lattice top
LEG = 0.042       # leg radius
BRACE = 0.030     # brace / ring radius: about the thinnest that still reads
PANEL = 0.42      # height of one braced panel
LEG_ANGLES = (90, 210, 330)   # back leg north, two front legs south-west / south-east


def fmt(p):
    return "[" + ", ".join(f"{v:.3f}" for v in p) + "]"


def legs_at(z, height):
    r = R_BASE + (R_TOP - R_BASE) * min(z / height, 1.0)
    return [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), z) for a in LEG_ANGLES]


def lattice(height, cut=None):
    """(kind, a, b) segments of a lattice `height` m tall, stopped at `cut` if given."""
    top = height if cut is None else cut
    segs = []
    n = max(1, round(top / PANEL))
    levels = [top * i / n for i in range(n + 1)]
    for leg in range(3):
        segs.append(("leg", legs_at(0.0, height)[leg], legs_at(top, height)[leg]))
    for i, (z0, z1) in enumerate(zip(levels, levels[1:])):
        lo, hi = legs_at(z0, height), legs_at(z1, height)
        for f in range(3):
            g = (f + 1) % 3
            # zigzag on the camera face only (legs 1-2), so the lattice stays see-through:
            # alternate the diagonal's direction panel by panel
            if f == 1:
                a, b = (lo[f], hi[g]) if i % 2 == 0 else (lo[g], hi[f])
                segs.append(("brace", a, b))
            segs.append(("brace", hi[f], hi[g]))
    return segs


def turn_about(p, hinge, deg):
    """Fold p about the east-west axis through `hinge`, its top toward the camera (south)."""
    t = math.radians(deg)
    y, z = p[1] - hinge[1], p[2] - hinge[2]
    return (p[0], hinge[1] + y * math.cos(t) - z * math.sin(t), hinge[2] + y * math.sin(t) + z * math.cos(t))


HEADER = [
    "render: {depth_jump: 0.15, inner_lines: selout, ao: {strength: 0.5, threshold: 0.3}}",
    "",
    "materials:",
    "  steel: {ramp: chain-link-steel, bands: [-0.3, 0.2, 0.7]}",
    "  red:   {ramp: mailbox-flag, bands: [-0.3, 0.2, 0.7], priority: 1.5}",
    "  white: {ramp: house-enamel, bands: [-0.3, 0.2, 0.7], priority: 1.5}",
    "  rust:  {ramp: lamp_post_rust, bands: [-0.3, 0.2, 0.7], priority: 1.5}",
    "  pad:   {ramp: jersey_barrier_concrete, bands: [-0.3, 0.2, 0.7]}",
    "  beacon: {ramp: fire-hydrant-red, priority: 3}",
    "  dish:  {ramp: house-enamel, bands: [-0.3, 0.2, 0.7], priority: 2}",
    "",
    "groups:",
    "  pad: {k: 0.0}",
    "  mast: {k: 0.0, join: 0.0}",
    "  kit: {k: 0.0, join: 0.0}",
    "",
    "parts:",
    "  - {name: pad, group: pad, mat: pad, box: {c: [0, 0.06, 0.05], half: [0.34, 0.22, 0.05], radius: 0.02}}",
]


def bands(height):
    """Faded aviation red / white bands down the upper lattice, rust on the lower legs."""
    b = height / 7
    def band(k):
        return f"((z > {height - b * (k + 1):.2f}) & (z <= {height - b * k:.2f} + 0.2))"
    red = " | ".join(band(k) for k in (0, 2))
    white = " | ".join(band(k) for k in (1, 3))
    return f"[{{where: \"{red}\", mat: red}}, {{where: \"{white}\", mat: white}}, {{where: \"z < 0.35\", mat: rust}}]"


def seg_lines(segs, height, prefix, xform=None):
    out = []
    reg = bands(height)
    for i, (kind, a, b) in enumerate(segs):
        if xform:
            a, b = xform(a), xform(b)
        r = LEG if kind == "leg" else BRACE
        out.append(f"  - {{name: {prefix}{i}, group: mast, mat: steel, cone: {{a: {fmt(a)}, b: {fmt(b)}, "
                   f"r1: {r}, r2: {r}}}, regions: {reg}}}")
    return out


def top_kit(height):
    """Whip antenna, a dead beacon, a sector panel and a small dish on the lattice top."""
    rt = R_TOP
    return [
        f"  - {{name: cap, group: kit, mat: steel, box: {{c: [0, 0, {height + 0.03:.3f}], half: [{rt + 0.03:.3f}, {rt + 0.03:.3f}, 0.03]}}}}",
        f"  - {{name: whip, group: kit, mat: steel, cone: {{a: [0, 0, {height:.3f}], b: [0, 0, {height + 0.55:.3f}], r1: 0.035, r2: 0.03}}}}",
        f"  - {{name: beacon, group: kit, mat: beacon, ellipsoid: {{c: [0, 0, {height + 0.6:.3f}], r: [0.055, 0.055, 0.06]}}}}",
        f"  - {{name: panel, group: kit, mat: dish, box: {{c: [-0.24, -0.06, {height - 0.25:.3f}], half: [0.05, 0.04, 0.17], radius: 0.015}}}}",
        f"  - {{name: dish, group: kit, mat: dish, ellipsoid: {{c: [0.22, -0.12, {height - 0.55:.3f}], r: [0.13, 0.05, 0.13]}}}}",
    ]


def write(name, desc, cells, foot, comment, lines):
    head = [f"# {line}" for line in comment] + [
        "# GENERATED by radio-mast-gen.py in this folder: edit that, not this file.",
        f"name: {name}",
        f"description: {desc}",
        f"cells: {cells}",
        f"foot: {foot}",
        "box: [8, 5]",
        "shadow: {rx: 6, ry: 2.4}",
        "seed: 1",
    ]
    with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as f:
        f.write("\n".join(head + HEADER + lines) + "\n")


def standing(name, desc, cells, foot, height, comment):
    write(name, desc, cells, foot, comment, seg_lines(lattice(height), height, "s") + top_kit(height))


standing(
    "radio-mast-full", "A full-height steel lattice radio mast on a concrete pad, faded red and white bands, a whip antenna, a dead beacon, a panel and a small dish.",
    [1, 4], [8, 61], 3.55,
    ["Small radio tower / lattice mast, full height (1x4, the telephone pole's cells): a three-legged",
     "galvanized lattice on a concrete pad, faded aviation red / white bands, whip + dead beacon on top.",
     "Pairs with the radio shack (buildings-radio). Only the pad's foot collides."])
standing(
    "radio-mast-medium", "A medium steel lattice radio mast on a concrete pad, faded red and white bands, a whip antenna, a dead beacon, a panel and a small dish.",
    [1, 3], [8, 45], 2.35,
    ["Small radio tower / lattice mast, medium height (1x3): radio-mast-full's lattice, shorter.",
     "Pairs with the radio shack (buildings-radio). Only the pad's foot collides."])

# Snapped halfway: the lattice stops at CUT, the next section kinks over to the east from the
# stub's top and its whip dangles from the bent tip; torn steel and a fallen dish at the foot.
H_SNAP, CUT, HANG, BEND, SHIFT = 3.55, 1.2, 0.42, 40, -0.07


def turn_east(p, hinge, deg):
    """Tip p about the north-south axis through `hinge`, its top toward the east."""
    t = math.radians(deg)
    dx, dz = p[0] - hinge[0], p[2] - hinge[2]
    return (hinge[0] + dx * math.cos(t) + dz * math.sin(t), p[1], hinge[2] - dx * math.sin(t) + dz * math.cos(t))


def shifted(p):
    return (p[0] + SHIFT, p[1], p[2])


r_cut = R_BASE + (R_TOP - R_BASE) * CUT / H_SNAP
hinge = (legs_at(CUT, H_SNAP)[2][0], 0.0, CUT)
upper = [(k, (a[0] * r_cut / R_BASE, a[1] * r_cut / R_BASE, a[2] + CUT), (b[0] * r_cut / R_BASE, b[1] * r_cut / R_BASE, b[2] + CUT))
         for k, a, b in lattice(H_SNAP - CUT, cut=HANG)]
tip = shifted(turn_east((0.0, 0.0, CUT + HANG), hinge, BEND))
snap = seg_lines([(k, shifted(a), shifted(b)) for k, a, b in lattice(H_SNAP, cut=CUT)], H_SNAP, "s") + seg_lines(
    upper, H_SNAP, "f", xform=lambda p: shifted(turn_east(p, hinge, BEND)))
snap += [
    f"  - {{name: whip-dangling, group: kit, mat: rust, cone: {{a: {fmt((tip[0] + 0.08, -0.12, tip[2] - 0.12))}, b: {fmt((tip[0] + 0.09, -0.2, 0.8))}, r1: 0.034, r2: 0.032}}}}",
    "  - {name: debris-1, group: kit, mat: red, box: {c: [0.26, -0.10, 0.14], half: [0.13, 0.035, 0.035]}, rot: [0, 0, 30]}",
    "  - {name: debris-2, group: kit, mat: rust, cone: {a: [-0.38, -0.08, 0.13], b: [-0.12, -0.16, 0.12], r1: 0.035, r2: 0.035}}",
    "  - {name: debris-3, group: kit, mat: white, box: {c: [0.30, 0.20, 0.13], half: [0.035, 0.11, 0.035]}, rot: [0, 0, -20]}",
    "  - {name: dish-fallen, group: kit, mat: dish, ellipsoid: {c: [-0.30, 0.14, 0.14], r: [0.12, 0.12, 0.05]}}",
]
write("radio-mast-snapped", "A steel lattice radio mast snapped halfway, its top section folded over and dangling, torn steel and a fallen dish at its foot.",
      [1, 2], [8, 29],
      ["Small radio tower / lattice mast, snapped halfway (1x2): radio-mast-full's lattice cut short, the",
       "section above folded down over the stub, debris and a fallen dish on the pad. Only the pad collides."],
      snap)
