#!/usr/bin/env python3
"""Writes the mine-rail-*.object.yaml track pieces next to this file.

Flat walk-over track (`box: null`) that joins `mine-floor-decals`' straight `rail_iron_ns` /
`rail_iron_ew` (.claude/tools/art/world/terrain/ground `draw_rail`): two 2 px rails 8 px apart, centred on pixel
columns 4 and 12 of a cell (rows 4 and 12 east-west), 3 px tarred sleepers 14 px long every 8 px, the
decal's own iron and sleeper tones (`mines-workings-rail` / `-sleeper`), no outline.

The track is authored in screen space: every track instance has `stretch: [1, 1/sin 35, 1]`, so one
model metre of y is 16 px of screen, the same as x, and a pixel (px, py) of the object image is model
((px - foot x) / 16, (foot y - py) / 16). A circle authored here is a circle on screen, like the
decals (which are drawn flat). A rail lifted z off the floor shows z * cos 35 higher, so its y is
lowered by that much to keep its centre on the decal's row.

Edit the numbers here and re-run `python3 models/mine-workings/rail-gen.py`, then
`python3 -m objgen render models/mine-workings/mine-rail-*.object.yaml`.
"""
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
STRETCH_Y = 1 / math.sin(math.radians(35))
COS = math.cos(math.radians(35))
RAIL_R = 0.06          # rail radius (m): 2 px wide on screen
SLEEPER_Z = 0.012      # sleeper half-thickness
GAUGE = 4              # px from the track centre line to each rail
TIE = 7                # sleeper half-length, px
TIE_W = 1.5            # sleeper half-width, px

MATERIALS = """materials:
  rail:    {ramp: mines-workings-rail, bands: [-0.2, 0.75], priority: 2}
  rust:    {ramp: lamp_post_rust, bands: [-0.3, 0.2, 0.7], priority: 2}
  sleeper: {ramp: mines-workings-sleeper, bands: [-0.4, 0.95]}
  lit:     {ramp: mines-workings-sleeper, bands: [-5, -5]}
  tie:     {ramp: mines-workings-sleeper, bands: [-5, 5]}
  rot:     {ramp: mines-workings-sleeper, bands: [5, 5]}
  split:   {ramp: cut_wood, bands: [-5, 0.5], priority: 1.5}
  spike:   {ramp: mines-workings-rail, bands: [5, 5], priority: 3}
  iron:    {ramp: cabin-iron, bands: [-0.3, 0.2, 0.7], priority: 3}
  lever:   {ramp: lamp_post_rust, bands: [-0.3, 0.2, 0.7], priority: 3}
  weight:  {ramp: mine-dynamite, bands: [-0.3, 0.2, 0.7], priority: 3}
"""


def f(a):
    return "[" + ", ".join(f"{x:.4f}" for x in a) + "]"


class Track:
    """Parts of one track instance, in pixel coordinates of an object image whose foot is `foot`."""

    def __init__(self, foot):
        self.fx, self.fy = foot
        self.parts = []

    def p(self, px, py, z=0.0):
        """Model point for image pixel (px, py) seen at height z."""
        return [(px - self.fx) / 16, (self.fy - py) / 16 - z * COS, z]

    def rail(self, pts, mat="rail", lift=None):
        """A rail along a polyline of pixel points; `lift` an optional list of extra heights (m)."""
        for i in range(len(pts) - 1):
            za = RAIL_R + (lift[i] if lift else 0)
            zb = RAIL_R + (lift[i + 1] if lift else 0)
            a, b = self.p(*pts[i], za), self.p(*pts[i + 1], zb)
            self.parts.append(f"  - {{group: rails, mat: {mat}, cone: {{a: {f(a)}, b: {f(b)}, r1: {RAIL_R}, r2: {RAIL_R}}}}}")

    def sleeper(self, cx, cy, ang, half=TIE, mat="sleeper", lit=True, spikes=True, z=0.0, tilt=0.0):
        """A sleeper centred on pixel (cx, cy), its length along screen angle `ang` (degrees, ccw from east)."""
        c = self.p(cx, cy, SLEEPER_Z + z)
        rot = f"rot: {f([tilt, ang, 0])}, " if (ang or tilt) else ""
        region = ""
        if lit:
            # the sleeper's north edge row lit, as the decal's
            region = f", regions: [{{where: \"y > {c[1] + TIE_W / 16 - 0.9 / 16:.4f}\", mat: lit}}]" if not (ang or tilt) else ""
        self.parts.append(f"  - {{group: ties, mat: {mat}, {rot}box: {{c: {f(c)}, half: {f([half / 16, TIE_W / 16, SLEEPER_Z])}, radius: 0.004}}{region}}}")
        if spikes:
            a = math.radians(ang)
            for d in (-GAUGE - 1.5, -GAUGE + 1.5, GAUGE - 1.5, GAUGE + 1.5):
                sx, sy = cx + d * math.cos(a), cy - d * math.sin(a)
                q = self.p(sx, sy, 2 * SLEEPER_Z + z)
                self.parts.append(f"  - {{group: rails, mat: spike, box: {{c: {f(q)}, half: [0.025, 0.025, 0.01]}}}}")

    # --- standard pieces
    def straight_ns(self, cx, y0, y1, phase=0):
        """A north-south track centred on column cx from row y0 to y1; sleepers on rows 1-3 / 9-11 of each cell."""
        for y in range(int(y0), int(y1)):
            if (y - phase) % 8 == 2:
                self.sleeper(cx, y + 0.5, 0)
        for d in (-GAUGE, GAUGE):
            self.rail([(cx + d, y0 - 1), (cx + d, y1 + 1)])

    def straight_ew(self, cy, x0, x1, phase=0):
        for x in range(int(x0), int(x1)):
            if (x - phase) % 8 == 2:
                self.sleeper(x + 0.5, cy, 90)
        for d in (-GAUGE, GAUGE):
            self.rail([(x0 - 1, cy + d), (x1 + 1, cy + d)])

    def arc(self, ox, oy, r, a0, a1, n=16):
        return [(ox + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), oy - r * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
                for i in range(n + 1)]

    def curve(self, ox, oy, a0, a1, r=24, ties=4, edge=5.5, skip_rail=(), keep_ties=None):
        """A track curving round centre (ox, oy) from screen angle a0 to a1 (degrees, ccw from east, y up),
        centre-line radius r; `ties` sleepers, the end ones `edge` px of arc in from the ends."""
        length = math.radians(abs(a1 - a0)) * r
        for k in range(ties):
            if keep_ties is not None and k not in keep_ties:
                continue
            s = edge + (length - 2 * edge) * k / (ties - 1)
            a = a0 + (a1 - a0) * s / length
            cx, cy = ox + r * math.cos(math.radians(a)), oy - r * math.sin(math.radians(a))
            self.sleeper(cx, cy, a, mat="tie", lit=False, spikes=False)
        # run the rails 1 px past each end, along the tangent, so they meet the cell edge squarely
        for i, d in enumerate((-GAUGE, GAUGE)):
            if i in skip_rail:
                continue
            pts = self.arc(ox, oy, r + d, a0, a1)
            pts = [extend(pts[1], pts[0])] + pts + [extend(pts[-2], pts[-1])]
            self.rail(pts)


def extend(a, b, by=1.2):
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(dx, dy)
    return (b[0] + dx / n * by, b[1] + dy / n * by)


def instance(track, extra_groups="", stretch=True, comment=None):
    out = []
    if comment:
        out.append(f"  # {comment}")
    out.append(f"  - foot: [{track.fx}, {track.fy}]")
    out.append("    box: null")
    if stretch:
        out.append(f"    stretch: [1, {STRETCH_Y:.5f}, 1]")
    out.append("    groups:")
    out.append("      ties: {k: 0.0}")
    out.append("      rails: {k: 0.0, join: 0.0}")
    out.append(extra_groups.rstrip("\n")) if extra_groups else None
    out.append("    parts:")
    out += ["  " + p for p in track.parts]
    return "\n".join(x for x in out if x is not None)


def write(name, header, desc, cells, instances, render=None, materials=MATERIALS):
    render = render or "{margin: 0, outline: false, depth_jump: 0.2, inner_lines: none, ao: {strength: 0.0, threshold: 0.35}}"
    text = "\n".join([
        "# GENERATED by rail-gen.py in this folder: edit that, not this file.",
        *("# " + line for line in header.strip().splitlines()),
        f"name: {name}",
        f"description: \"{desc}\"",
        f"cells: {cells}",
        f"render: {render}",
        "",
        materials.rstrip("\n"),
        "",
        "instances:",
        *instances,
        "",
    ])
    with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as fh:
        fh.write(text)


def main():
    # --- curves: a northbound track turning east / west, centre-line radius 24 px
    t = Track((16, 32))
    t.curve(32, 32, 180, 90)
    write("mine-rail-curve-ne",
          "A 90-degree mine track curve (2x2), walked over: a northbound track turning east, joining the\n"
          "south edge of its west column to the east edge of its north row (rail_iron_ns below, rail_iron_ew east).",
          "A narrow-gauge mine track curving from north-south to east, rusted rails on tarred sleepers.",
          "[2, 2]", [instance(t)])
    t = Track((16, 32))
    t.curve(0, 32, 0, 90)
    write("mine-rail-curve-nw",
          "A 90-degree mine track curve (2x2), walked over: a northbound track turning west, joining the\n"
          "south edge of its east column to the west edge of its north row (rail_iron_ns below, rail_iron_ew west).",
          "A narrow-gauge mine track curving from north-south to west, rusted rails on tarred sleepers.",
          "[2, 2]", [instance(t)])

    # --- switch: the straight through the west column plus the ne curve branching east, a ground throw lever
    t = Track((16, 32))
    for y in (2.5, 10.5):
        t.sleeper(8, y, 0)
    # long switch timbers under the split, reaching under both roads
    t.sleeper(12, 18.5, 0, half=11)
    t.sleeper(10.5, 26.5, 0, half=9.5)
    t.curve(32, 32, 180, 90, keep_ties=(2, 3))
    for d in (-GAUGE, GAUGE):
        t.rail([(8 + d, -1), (8 + d, 33)])
    # tie bar across the switch points, the throw rod over to the lever
    t.parts.append(f"  - {{group: rails, mat: iron, box: {{c: {f(t.p(14, 29.5, 0.03))}, half: [{9.5 / 16:.4f}, 0.035, 0.022]}}}}")
    lever = Track((16, 32))
    b = lever.p(26, 28.5, 0)
    lg = "\n".join([
        "      stand: {k: 0.0, join: 0.0}",
        "      arm: {k: 0.0, join: 0.0}",
    ])
    lever.parts += [
        f"  - {{group: stand, mat: sleeper, box: {{c: {f([b[0], b[1], 0.025])}, half: [0.26, 0.12, 0.025], radius: 0.005}}}}",
        f"  - {{group: stand, mat: iron, box: {{c: {f([b[0], b[1], 0.12])}, half: [0.09, 0.07, 0.08], radius: 0.015}}}}",
        f"  - {{group: arm, mat: lever, cone: {{a: {f([b[0] + 0.02, b[1], 0.18])}, b: {f([b[0] - 0.16, b[1] + 0.02, 0.62])}, r1: 0.04, r2: 0.032}}}}",
        f"  - {{group: arm, mat: weight, ellipsoid: {{c: {f([b[0] - 0.17, b[1] + 0.02, 0.64])}, r: [0.075, 0.07, 0.065]}}}}",
    ]
    write("mine-rail-switch",
          "A mine track switch / turnout (2x2), walked over: the straight north-south through the west column\n"
          "(rail_iron_ns above and below) with the ne curve branching off east to the east edge of the north row,\n"
          "its rails crossing at the frog, long timbers under the split, a tie bar across the points and a\n"
          "ground-throw lever with a red counterweight inside the curve.",
          "A narrow-gauge mine track switch, the straight road and a branch curving east, a ground-throw lever beside the points.",
          "[2, 2]", [instance(t), instance(lever, lg, comment="the ground-throw lever inside the curve, walk-over too")])

    # --- crossing: the two roads square across each other on a planked pad
    t = Track((8, 16))
    pc = t.p(8, 8, SLEEPER_Z)
    t.parts.append(f"  - {{group: ties, mat: sleeper, box: {{c: {f(pc)}, half: [{6.5 / 16:.4f}, {6.5 / 16:.4f}, {SLEEPER_Z}], radius: 0.004}}, "
                   f"regions: [{{where: \"np.sin((x - {pc[0]:.4f}) * 50.27) > 0.75\", mat: rot}}]}}")
    for d in (-GAUGE, GAUGE):
        t.rail([(8 + d, -1), (8 + d, 17)])
        t.rail([(-1, 8 + d), (17, 8 + d)])
    for dx in (-GAUGE, GAUGE):
        for dy in (-GAUGE, GAUGE):
            for ex, ey in ((-1.5, -1.5), (1.5, 1.5)):
                q = t.p(8 + dx + ex, 8 + dy + ey, 2 * SLEEPER_Z)
                t.parts.append(f"  - {{group: rails, mat: spike, box: {{c: {f(q)}, half: [0.025, 0.025, 0.01]}}}}")
    write("mine-rail-crossing",
          "A mine track crossing (1x1), walked over: a north-south and an east-west road square across each\n"
          "other on a planked timber pad, joining rail_iron_ns above / below and rail_iron_ew either side.",
          "Two narrow-gauge mine tracks crossing square on a planked timber pad.",
          "[1, 1]", [instance(t)])

    # --- broken: a north-south road whose west rail snapped, its end bent up off the sleepers
    t = Track((8, 16))
    t.sleeper(8, 10.5, 0)
    # the north sleeper split in two, the halves knocked askew
    t.sleeper(4.2, 3.4, 18, half=3.4, mat="tie", lit=False, spikes=False)
    t.sleeper(11.6, 2.0, -10, half=3.4, mat="lit", lit=False, spikes=False)
    t.parts.append(f"  - {{group: ties, mat: split, box: {{c: {f(t.p(8.4, 2.6, SLEEPER_Z))}, half: [0.03, 0.08, 0.013]}}}}")
    t.rail([(12, -1), (12, 17)])
    t.rail([(4, 17), (4, 10.4)])
    t.rail([(4, -1), (4, 1.2)], mat="rust")
    # the snapped piece, lifted off its spikes and bent up and out to the west
    t.rail([(4.2, 9.4), (3.7, 7.6), (2.8, 6.0), (2.0, 4.9)], lift=[0.0, 0.04, 0.12, 0.22])
    # a pulled spike lying loose
    t.parts.append(f"  - {{group: rails, mat: spike, rot: [0, 30, 0], box: {{c: {f(t.p(7.5, 6.5, 0.015))}, half: [0.06, 0.02, 0.015]}}}}")
    write("mine-rail-broken",
          "A broken stretch of mine track (1x1), walked over: a north-south road (joining rail_iron_ns above and\n"
          "below) whose west rail has snapped, the loose end wrenched off its spikes and bent up off the\n"
          "sleepers, the north sleeper split in two and knocked askew, a pulled spike in the ballast.",
          "A broken stretch of mine track, one rail snapped and its end bent up off the split sleepers.",
          "[1, 1]", [instance(t)])

    # --- turntable: a planked deck on an iron ring in a shallow pit, the road across it, stubs to every edge
    deck = """  # the pit, the iron ring rim, the planked deck with the road across it and a push bar (world space:
  # a true circle, foreshortened to an ellipse by the camera)
  - foot: [24, 24]
    box: null
    seed: 1
    groups:
      pit: {k: 0.0}
      rim: {k: 0.0, join: 0.0}
      deck: {k: 0.0, join: 0.0}
      road: {k: 0.0, join: 0.0}
      bar: {k: 0.0, join: 0.0}
    parts:
      - {group: pit, mat: pit, ellipsoid: {c: [0, 0, 0.0], r: [1.4, 1.4, 0.012]}}
RING
      - group: deck
        mat: plank
        ellipsoid: {c: [0, 0, 0.0], r: [1.27, 1.27, 0.045]}
        regions:
          - {where: "np.sin(x * 25.13 + 1.2) > 0.82", mat: seam}
          - {where: "(abs(x) > 0.6) & (np.sin(x * 25.13 + 1.2) < -0.6) & (np.sin(y * 3.1 + x * 7) > 0.6)", mat: plank2}
      - {group: road, mat: rail, cone: {a: [-0.25, -1.3, 0.09], b: [-0.25, 1.3, 0.09], r1: 0.0625, r2: 0.0625}}
      - {group: road, mat: rail, cone: {a: [0.25, -1.3, 0.09], b: [0.25, 1.3, 0.09], r1: 0.0625, r2: 0.0625}}
      - {group: road, mat: ring, ellipsoid: {c: [0, 0, 0.045], r: [0.13, 0.13, 0.03]}}
      # the push bar, socketed at the deck's south-east edge
      - {group: bar, mat: lever, cone: {a: [0.62, -1.02, 0.08], b: [1.25, -1.28, 0.32], r1: 0.035, r2: 0.03}}
      - {group: bar, mat: ring, box: {c: [0.6, -1.0, 0.06], half: [0.07, 0.05, 0.03]}}"""
    ring = []
    n = 40
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        pa = [1.36 * math.cos(a0), 1.36 * math.sin(a0), 0.025]
        pb = [1.36 * math.cos(a1), 1.36 * math.sin(a1), 0.025]
        ring.append(f"      - {{group: rim, mat: ring, cone: {{a: {f(pa)}, b: {f(pb)}, r1: 0.07, r2: 0.07}}}}")
    deck = deck.replace("RING", "\n".join(ring))
    t = Track((24, 48))
    # north and south approach stubs, east and west ones lined up for the deck turned
    for y in (2.5,):
        t.sleeper(24, y, 0)
    t.sleeper(24, 44.5, 0)
    for d in (-GAUGE, GAUGE):
        t.rail([(24 + d, -1), (24 + d, 12.5)])
        t.rail([(24 + d, 35.5), (24 + d, 49)])
        t.rail([(-1, 24 + d), (3.2, 24 + d)])
        t.rail([(44.8, 24 + d), (49, 24 + d)])
    write("mine-rail-turntable",
          "A mine-cart turntable (3x3), walked over: a planked timber deck on an iron ring in a shallow pit,\n"
          "seen in 3/4 (a world circle, so a foreshortened ellipse), the road across it north-south with a\n"
          "centre pivot and a push bar; rail stubs run to all four edges on the middle column / row, so\n"
          "rail_iron_ns joins it north and south and rail_iron_ew east and west.",
          "A mine-cart turntable, a planked deck on an iron ring in a shallow pit, the track across it and stubs to every side.",
          "[3, 3]", [deck, instance(t, comment="the approach stubs, screen space like the decals")],
          materials=MATERIALS + """  pit:     {ramp: grave-pit, bands: [9, 9]}
  ring:    {ramp: cabin-iron, bands: [-0.3, 0.2, 0.7], priority: 2}
  plank:   {ramp: dead_wood, bands: [-0.5, -0.1, 0.4]}
  plank2:  {ramp: swamp_dead_trees_wood, bands: [-0.5, -0.1, 0.4]}
  seam:    {ramp: mines-workings-sleeper, bands: [5, 5], priority: 1.5}
""")


if __name__ == "__main__":
    main()
