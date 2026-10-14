#!/usr/bin/env python3
"""Writes the tall radio tower *.object.yaml models next to this file (sheet `radio-towers`).

objgen has no lattice generator, so every leg section, ring and brace is a cone segment spelled out
here, like `models/radio-masts/radio-mast-gen.py` (same leg / brace radii, steel, bands and pad, so the
small 1x4 mast and these read as one family). Each leg is split per panel and every segment takes its
material from its height on the standing tower, so a leaning, snapped or fallen tower keeps its bands.

Re-run `python3 models/radio-towers/radio-towers-gen.py`, then `python3 -m objgen render ...`.
"""
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))

LEG = 0.042       # leg radius (radio-mast-gen)
BRACE = 0.030     # brace / ring radius: about the thinnest that still reads
WIRE = 0.030      # guy wire radius (a north-south run needs >= 0.028)


def fmt(p):
    return "[" + ", ".join(f"{v:.3f}" for v in p) + "]"


# --- lattice ------------------------------------------------------------------------------------

class Tower:
    """A tapering lattice: `angles` (deg) of its legs round the axis, radius r0 at the foot to r1 at
    `height` (m), panels of about `panel` m. `faces`: which faces (leg i -> i+1) get bracing, and
    `xbrace` crosses both diagonals instead of a zigzag."""

    def __init__(self, angles, r0, r1, height, panel, faces, xbrace=False, cut=None):
        self.angles, self.r0, self.r1, self.height = angles, r0, r1, height
        self.faces, self.xbrace = faces, xbrace
        self.top = height if cut is None else cut
        n = max(1, round(self.top / panel))
        self.levels = [self.top * i / n for i in range(n + 1)]

    def legs_at(self, z):
        r = self.r0 + (self.r1 - self.r0) * min(z / self.height, 1.0)
        return [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), z) for a in self.angles]

    def segments(self):
        """(kind, a, b, z_mid) on the standing tower."""
        segs = []
        nl = len(self.angles)
        for i, (z0, z1) in enumerate(zip(self.levels, self.levels[1:])):
            lo, hi = self.legs_at(z0), self.legs_at(z1)
            for f in range(nl):
                segs.append(("leg", lo[f], hi[f], (z0 + z1) / 2))
            for f in range(nl):
                g = (f + 1) % nl
                if f in self.faces:
                    if self.xbrace:
                        segs.append(("brace", lo[f], hi[g], (z0 + z1) / 2))
                        segs.append(("brace", lo[g], hi[f], (z0 + z1) / 2))
                    else:
                        a, b = (lo[f], hi[g]) if i % 2 == 0 else (lo[g], hi[f])
                        segs.append(("brace", a, b, (z0 + z1) / 2))
                segs.append(("brace", hi[f], hi[g], z1))
        return segs


def band_mat(z, height, scheme):
    """Material of a segment at height z: faded aviation red / white sections down the upper
    lattice (`scheme` lit / dead), plain galvanized below, rusty feet; `rust` scheme for a derelict."""
    if z < 0.35:
        return "rust"
    if scheme == "rust":
        return "rust" if (int(z * 7) % 3 == 0) else "steel"
    b = height / 7
    k = int((height - z) / b)
    if k <= 3:
        return "red" if k % 2 == 0 else "white"
    return "steel"


def seg_parts(segs, height, prefix, scheme="lit", xform=None, group="mast"):
    out = []
    for i, (kind, a, b, z) in enumerate(segs):
        if xform:
            a, b = xform(a), xform(b)
        r = LEG if kind == "leg" else BRACE
        out.append(f"  - {{name: {prefix}{i}, group: {group}, mat: {band_mat(z, height, scheme)}, "
                   f"cone: {{a: {fmt(a)}, b: {fmt(b)}, r1: {r}, r2: {r}}}}}")
    return out


def cone(name, mat, a, b, r1, r2=None, group="kit"):
    return f"  - {{name: {name}, group: {group}, mat: {mat}, cone: {{a: {fmt(a)}, b: {fmt(b)}, r1: {r1}, r2: {r2 if r2 is not None else r1}}}}}"


def ell(name, mat, c, r, group="kit", extra=""):
    return f"  - {{name: {name}, group: {group}, mat: {mat}, ellipsoid: {{c: {fmt(c)}, r: {fmt(r)}}}{extra}}}"


def box(name, mat, c, half, group="kit", radius=0.01, extra=""):
    return f"  - {{name: {name}, group: {group}, mat: {mat}, box: {{c: {fmt(c)}, half: {fmt(half)}, radius: {radius}}}{extra}}}"


# --- transforms ---------------------------------------------------------------------------------

def tip_east(deg, hinge=(0.0, 0.0, 0.0), shift=(0.0, 0.0, 0.0)):
    """Tip about the north-south axis through `hinge`, the top toward the east, then move by `shift`."""
    t = math.radians(deg)

    def f(p):
        dx, dz = p[0] - hinge[0], p[2] - hinge[2]
        return (hinge[0] + dx * math.cos(t) + dz * math.sin(t) + shift[0], p[1] + shift[1],
                hinge[2] - dx * math.sin(t) + dz * math.cos(t) + shift[2])
    return f


def chain(*fs):
    def f(p):
        for g in fs:
            p = g(p)
        return p
    return f


def yaw_about(deg, c):
    t = math.radians(deg)

    def f(p):
        dx, dy = p[0] - c[0], p[1] - c[1]
        return (c[0] + dx * math.cos(t) - dy * math.sin(t), c[1] + dx * math.sin(t) + dy * math.cos(t), p[2])
    return f


# --- common blocks ------------------------------------------------------------------------------

MATERIALS = """materials:
  steel: {ramp: chain-link-steel, bands: [-0.3, 0.2, 0.7]}
  red:   {ramp: mailbox-flag, bands: [-0.3, 0.2, 0.7], priority: 1.5}
  white: {ramp: house-enamel, bands: [-0.3, 0.2, 0.7], priority: 1.5}
  rust:  {ramp: lamp_post_rust, bands: [-0.3, 0.2, 0.7], priority: 1.5}
  pad:   {ramp: jersey_barrier_concrete, bands: [-0.3, 0.2, 0.7]}
  beacon: {ramp: radio-beacon-lit, bands: [-0.2, 0.25, 0.6], priority: 3}
  beacon-dead: {ramp: fire-hydrant-red, priority: 3}
  dish:  {ramp: house-enamel, bands: [-0.3, 0.2, 0.7], priority: 2}
  cable: {ramp: radio-panel, bands: [-0.3, 0.2, 0.7], priority: 1.2}
  cabinet: {ramp: chain-link-steel, bands: [-0.2, 0.3, 0.75]}
  led-green: {ramp: comms-led-green, priority: 3}
  dark: {ramp: radio-panel, priority: 2}
  debris: {ramp: stone, priority: 1.2}
"""

RENDER = "render: {depth_jump: 0.15, inner_lines: selout, ao: {strength: 0.5, threshold: 0.3}}"


def write(name, desc, comment, cells, body, collider=None, extra_top=()):
    head = [f"# {line}" for line in comment] + [
        "# GENERATED by radio-towers-gen.py in this folder: edit that, not this file.",
        f"name: {name}",
        f"description: \"{desc}\"",
        f"cells: {cells}",
    ]
    if collider:
        head.append(f"collider: {collider}")
    head += list(extra_top)
    head += [RENDER, "", MATERIALS.rstrip()]
    with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as f:
        f.write("\n".join(head + body) + "\n")


def single(foot, box_px, shadow, seed, parts):
    return [f"foot: {foot}", f"box: {box_px}", f"shadow: {shadow}", f"seed: {seed}", "",
            "groups:", "  pad: {k: 0.0}", "  mast: {k: 0.0, join: 0.0}", "  kit: {k: 0.0, join: 0.0}",
            "", "parts:"] + parts


def instance(foot, box_px, shadow, seed, parts):
    out = [f"  - foot: {foot}", f"    box: {box_px}", f"    shadow: {shadow}", f"    seed: {seed}",
           "    groups: {pad: {k: 0.0}, mast: {k: 0.0, join: 0.0}, kit: {k: 0.0, join: 0.0}}", "    parts:"]
    return out + ["  " + p for p in parts]


def beacon(z, lit, name="beacon", x=0.0, y=0.0, r=0.065):
    return ell(name, "beacon" if lit else "beacon-dead", (x, y, z), (r, r, r * 1.1))


# --- 1x6 three-legged lattice: the 1x4 mast's big brother ---------------------------------------

def tall(name, lit, desc, comment, scheme):
    H = 5.4
    t = Tower((90, 210, 330), 0.34, 0.14, H, 0.45, faces=(1,))
    parts = [box("pad", "pad", (0, 0.06, 0.05), (0.38, 0.24, 0.05), group="pad", radius=0.02)]
    parts += seg_parts(t.segments(), H, "s", scheme)
    parts += [
        box("cap", "steel", (0, 0, H + 0.03), (0.17, 0.17, 0.03)),
        cone("whip", "steel", (0, 0, H), (0, 0, H + 0.8), 0.035, 0.03),
        beacon(H + 0.86, lit),
        # a mid-height side beacon on the south-east leg
        beacon(H * 0.55, lit, "beacon-mid", 0.24, -0.16, 0.05),
        box("panel-w", "dish", (-0.2, -0.09, H - 0.35), (0.05, 0.04, 0.2)),
        box("panel-e", "dish", (0.2, -0.09, H - 0.35), (0.05, 0.04, 0.2)),
        ell("dish", "dish", (0.0, -0.2, H - 1.05), (0.15, 0.05, 0.15)),
        cone("coax", "cable", (0.03, -0.12, 0.1), (0.02, -0.12, H - 1.1), 0.026),
    ]
    write(name, desc, comment, [1, 6], single([8, 93], [8, 5], "{rx: 6, ry: 2.4}", 3, parts))


tall("lattice-tower-tall", True,
     "A tall three-legged steel lattice radio tower on a concrete pad, faded red and white bands, panel antennas, a dish, a whip and a lit red aviation beacon.",
     ["Tall radio tower, 1x6: radio-mast-full's lattice (same legs, braces, bands, pad) grown to 5.4 m, with",
      "a lit red aviation beacon on the whip and one mid-height (static art). Placed like a telephone pole;",
      "only the pad's foot collides."], "lit")
tall("lattice-tower-tall-dark", False,
     "A tall three-legged steel lattice radio tower gone dark: dead beacons, rust bleeding through the faded bands.",
     ["Tall radio tower, 1x6, derelict: lattice-tower-tall with dead beacons and rust sections.",
      "Only the pad's foot collides."], "rust")


# --- leaning: the 1x6 lattice tipped 11 deg east off a cracked pad ------------------------------

def leaning():
    H = 5.0
    t = Tower((90, 210, 330), 0.34, 0.14, H, 0.45, faces=(1,))
    lean = tip_east(11, hinge=(-0.34 * math.cos(math.radians(30)), 0.0, 0.0))
    parts = [box("pad", "pad", (0.02, 0.06, 0.05), (0.38, 0.24, 0.05), group="pad", radius=0.02,
                 extra=", rot: [0, 0, 4]"),
             box("pad-chunk", "pad", (0.36, -0.12, 0.08), (0.1, 0.08, 0.06), group="pad", extra=", rot: [10, 15, 20]")]
    parts += seg_parts(t.segments(), H, "s", "rust", xform=lean)
    top = lean((0, 0, H))
    parts += [
        cone("whip-bent", "rust", top, (top[0] + 0.32, top[1] - 0.05, top[2] + 0.42), 0.034, 0.03),
        beacon(top[2] + 0.45, False, x=top[0] + 0.34, y=top[1] - 0.05),
        box("panel-hang", "dish", lean((0.18, -0.12, H - 0.9)), (0.05, 0.04, 0.18), extra=", rot: [0, 0, 35]"),
        cone("coax-slack", "cable", (0.05, -0.15, 0.1), lean((0.08, -0.1, H - 1.2)), 0.026),
        cone("leg-snapped", "rust", (0.29, -0.17, 0.0), (0.33, -0.2, 0.32), 0.04),
    ]
    write("lattice-tower-leaning",
          "A tall steel lattice radio tower leaning hard to the east off its cracked pad, faded bands rusting, beacon dead.",
          ["Leaning radio tower, 2x6: lattice-tower-tall's lattice tipped 11 deg east about its west foot, one",
           "leg torn off its anchor, the pad cracked. Only the pad's foot collides."],
          [2, 6], single([9, 93], [10, 5], "{rx: 8, ry: 2.6, dx: 3}", 5, parts))


leaning()


# --- snapped: a 2.2 m stub, the next section folded over and hanging down the east side ----------

def snapped():
    H, CUT, HANG = 5.4, 2.0, 1.15
    t = Tower((90, 210, 330), 0.34, 0.14, H, 0.45, faces=(1,), cut=CUT)
    up = Tower((90, 210, 330), 0.34, 0.14, H, 0.45, faces=(1,))
    # the section above: CUT..CUT+HANG of the standing tower, folded 140 deg about the east leg top
    hinge = t.legs_at(CUT)[2]
    seg_up = [(k, a, b, z) for k, a, b, z in up.segments() if CUT - 0.01 <= min(a[2], b[2]) and max(a[2], b[2]) <= CUT + HANG + 0.01]
    fold = tip_east(140, hinge=hinge)
    parts = [box("pad", "pad", (0, 0.06, 0.05), (0.38, 0.24, 0.05), group="pad", radius=0.02)]
    parts += seg_parts(t.segments(), H, "s", "lit")
    parts += seg_parts(seg_up, H, "f", "lit", xform=fold)
    parts += [
        box("debris-1", "red", (0.42, -0.14, 0.12), (0.14, 0.035, 0.035), extra=", rot: [0, 0, 30]"),
        cone("debris-2", "rust", (-0.4, -0.1, 0.12), (-0.14, -0.2, 0.12), 0.035),
        box("debris-3", "white", (-0.32, 0.22, 0.13), (0.035, 0.12, 0.035), extra=", rot: [0, 0, -20]"),
        ell("dish-fallen", "dish", (-0.38, 0.14, 0.13), (0.13, 0.13, 0.05)),
        beacon(0.1, False, "beacon-fallen", 0.62, -0.2),
        cone("coax-hang", "cable", fold((0.0, -0.12, CUT + 0.6)), (0.55, -0.18, 0.05), 0.026),
    ]
    write("lattice-tower-snapped",
          "A steel lattice radio tower snapped above its first sections, the broken top folded over and hanging down its side, debris and a dead beacon at its foot.",
          ["Snapped radio tower, 2x3: the 1x6 lattice cut at 2.0 m, the next 1.15 m section folded 140 deg",
           "over the east leg and hanging, bands kept. Only the pad's foot collides."],
          [2, 3], single([10, 45], [10, 5], "{rx: 8, ry: 2.6, dx: 2}", 6, parts))


snapped()


# --- collapsed: the 1x6 lattice lying east-west across the ground, broken off a stump ------------

def collapsed():
    H = 5.4
    stub = Tower((90, 210, 330), 0.34, 0.14, H, 0.45, faces=(1,), cut=0.5)
    whole = Tower((90, 210, 330), 0.34, 0.14, H, 0.45, faces=(1,))
    fallen = [(k, a, b, z) for k, a, b, z in whole.segments() if min(a[2], b[2]) >= 0.69]
    # lie the tower down toward the east (tip 90 deg about its foot), rest it on its legs, put a kink
    # in it two-thirds along (the far end yawed north and slumped), then slide it so it starts by the stump
    lie = tip_east(90, hinge=(0.0, 0.0, 0.0), shift=(-3.25, 0.0, 0.34))
    kink = yaw_about(-14, (-3.25 + 3.6, 0.0))

    def place(p):
        q = lie(p)
        if q[0] > 0.65:
            q = kink(q)
            q = (q[0], q[1], max(0.06, q[2] - 0.12 * (q[0] - 0.65)))
        return q

    lying = seg_parts(fallen, H, "f", "lit", xform=place)
    end = place((0, 0, H))
    lying += [
        cone("whip-down", "steel", end, (end[0] + 0.3, end[1] - 0.15, 0.05), 0.034, 0.03),
        beacon(0.08, False, "beacon-smashed", end[0] + 0.34, end[1] - 0.2),
        box("panel-flat", "dish", place((-0.2, -0.09, H - 0.35)), (0.2, 0.05, 0.04), extra=", rot: [0, 0, -10]"),
        ell("dish-crushed", "dish", (place((0, -0.2, H - 1.05))[0], -0.3, 0.1), (0.15, 0.12, 0.05)),
        cone("coax-trail", "cable", (-2.6, -0.3, 0.04), (-0.4, -0.38, 0.04), 0.026),
    ]
    stump = [box("pad", "pad", (0, 0.06, 0.05), (0.38, 0.24, 0.05), group="pad", radius=0.02)]
    stump += seg_parts(stub.segments(), H, "s", "lit")
    stump += [cone("torn-1", "rust", (0.29, -0.17, 0.5), (0.42, -0.2, 0.62), 0.04),
              cone("torn-2", "rust", (0.0, 0.32, 0.5), (0.12, 0.34, 0.66), 0.04),
              box("chunk", "debris", (0.5, 0.1, 0.06), (0.09, 0.07, 0.06), extra=", rot: [0, 0, 25]")]
    body = ["collider: instances", "", "instances:"]
    body += instance([12, 22], [12, 6], "{rx: 7, ry: 2.4}", 7, stump)
    body += instance([62, 24], [92, 8], "{rx: 46, ry: 3}", 8, lying)
    write("lattice-tower-collapsed",
          "A tall steel lattice radio tower toppled flat across the ground, kinked where it hit, its stump and torn legs still bolted to the pad.",
          ["Collapsed radio tower, 7x2 east-west: the 1x6 lattice lying on its legs, kinked two-thirds along,",
           "next to its stump on the pad (two instances, both collide: the fallen lattice blocks its length)."],
          [7, 2], body)


collapsed()


# --- 2x8 four-legged self-supporting tower -------------------------------------------------------

def giant(name, lit, desc, comment, scheme):
    H = 7.4
    hw0, hw1 = 0.66, 0.17           # half widths of the square at the foot and the top
    t = Tower((45, 135, 225, 315), hw0 * math.sqrt(2), hw1 * math.sqrt(2), H, 0.62, faces=(2,), xbrace=True)
    parts = []
    for i, (x, y) in enumerate([(-hw0, -hw0), (hw0, -hw0), (-hw0, hw0), (hw0, hw0)]):
        parts.append(box(f"pier-{i}", "pad", (x, y + 0.02, 0.06), (0.1, 0.09, 0.06), group="pad", radius=0.02))
    parts += seg_parts(t.segments(), H, "s", scheme)

    def hw(z):
        return hw0 + (hw1 - hw0) * z / H
    for k, z in enumerate((2.9, 5.4)):
        w = hw(z) + 0.1
        parts.append(box(f"platform-{k}", "steel", (0, 0, z), (w, w, 0.025)))
        parts.append(cone(f"rail-{k}", "steel", (-w, -w, z + 0.22), (w, -w, z + 0.22), 0.026))
    parts += [
        box("cap", "steel", (0, 0, H + 0.03), (hw1 + 0.04, hw1 + 0.04, 0.03)),
        cone("pole", "white" if scheme == "lit" else "rust", (0, 0, H), (0, 0, H + 1.05), 0.05, 0.04),
        beacon(H + 1.12, lit),
        beacon(H * 0.5, lit, "beacon-w", -hw(H * 0.5) - 0.02, -hw(H * 0.5), 0.05),
        beacon(H * 0.5, lit, "beacon-e", hw(H * 0.5) + 0.02, -hw(H * 0.5), 0.05),
    ]
    # side-mount FM bays on the pole (little dipole rings)
    for k in range(3):
        z = H + 0.25 + 0.27 * k
        parts.append(cone(f"bay-{k}", "steel", (-0.13, -0.02, z), (0.13, -0.02, z + 0.04), 0.028))
    parts += [
        box("panel-1", "dish", (-hw(6.6) + 0.02, -hw(6.6) - 0.05, 6.6), (0.05, 0.04, 0.22)),
        box("panel-2", "dish", (hw(6.6) - 0.02, -hw(6.6) - 0.05, 6.6), (0.05, 0.04, 0.22)),
        ell("dish-1", "dish", (0.22, -hw(4.4) - 0.08, 4.4), (0.2, 0.06, 0.2)),
        cone("coax", "cable", (-0.62, -0.7, 0.1), (-0.15, -hw(6.5), 6.5), 0.026),
    ]
    write(name, desc, comment, [2, 8], single([16, 119], [26, 10], "{rx: 14, ry: 4, dy: 3}", 9, parts),
          extra_top=["collider_pad: [0, 6]"])


giant("lattice-tower-giant", True,
      "A big four-legged self-supporting steel lattice broadcast tower on concrete piers, X-braced, faded red and white bands, two platforms, panel antennas, a dish, an FM pole and lit red aviation beacons.",
      ["Giant radio tower, 2x8: a square self-supporting lattice (X-braced camera face, rings round), 7.4 m,",
       "on four piers, an FM antenna pole and lit beacons (static). The broadcast station's landmark or a",
       "hilltop relay. Its box spans the four piers."], "lit")
giant("lattice-tower-giant-dark", False,
      "A big four-legged steel lattice broadcast tower gone dark: dead beacons, rust through the paint.",
      ["Giant radio tower, 2x8, derelict: lattice-tower-giant with dead beacons and rust sections."], "rust")


# --- 3x9 guyed mast: a slender lattice held up by three guy levels to three anchors ----------------

ANCHORS = [(-1.05, -0.58), (1.05, -0.58), (0.0, 1.2)]   # 210, 330, 90 deg, m from the mast foot


def guyed(name, lit, desc, comment, scheme, snapped_guy=None):
    H = 8.6
    t = Tower((90, 210, 330), 0.17, 0.17, H, 0.43, faces=(1,))
    mast = [box("base", "pad", (0, 0.02, 0.06), (0.24, 0.2, 0.06), group="pad", radius=0.02),
            ell("insulator", "dark", (0, 0, 0.16), (0.1, 0.1, 0.06))]
    mast += seg_parts(t.segments(), H, "s", scheme)
    mast += [
        box("cap", "steel", (0, 0, H + 0.03), (0.2, 0.2, 0.03)),
        cone("whip", "steel", (0, 0, H), (0, 0, H + 0.55), 0.035, 0.03),
        beacon(H + 0.6, lit),
        beacon(H * 0.5, lit, "beacon-mid", 0.17, -0.1, 0.05),
    ]
    for k in range(3):
        z = H - 0.4 - 0.3 * k
        mast.append(cone(f"bay-{k}", "steel", (-0.3, -0.12, z), (0.3, -0.12, z + 0.05), 0.028))
    # guy wires: three levels to each anchor (in this instance's metres)
    levels = (2.7, 5.5, 8.2)
    for j, (ax, ay) in enumerate(ANCHORS):
        for k, z in enumerate(levels):
            att = (0.17 * ax / math.hypot(ax, ay), 0.17 * ay / math.hypot(ax, ay), z)
            if snapped_guy == (j, k):
                # snapped at the top: the cable sags from the anchor to a loop on the ground
                mid = (ax * 0.5, ay * 0.5 - 0.15, 0.05)
                mast.append(cone(f"guy-{j}{k}-a", "rust", (ax, ay, 0.12), mid, WIRE))
                mast.append(cone(f"guy-{j}{k}-b", "rust", mid, (ax * 0.15, ay * 0.15 - 0.3, 0.05), WIRE))
                mast.append(cone(f"guy-{j}{k}-stub", "rust", att, (att[0] * 3, att[1] * 3 - 0.1, z - 0.5), WIRE))
                continue
            mast.append(cone(f"guy-{j}{k}", "steel", (ax, ay, 0.14), att, WIRE))
    body = ["collider: instances", "", "instances:"]
    body += instance([24, 136], [6, 4], "{rx: 5, ry: 2}", 11, mast)
    for j, (ax, ay) in enumerate(ANCHORS):
        anc = [box("block", "pad", (0, 0, 0.07), (0.16, 0.11, 0.07), group="pad", radius=0.02),
               cone("eye", "rust", (0, 0, 0.12), (0, 0, 0.18), 0.04)]
        body += instance([round(24 + ax * 16), round(136 - ay * 16 * math.sin(math.radians(35)))], [5, 3],
                         "{rx: 3, ry: 1.4}", 12 + j, anc)
    # the anchor instances are drawn too; but their wires are in the mast's instance (one outline)
    write(name, desc, comment, [3, 9], body)


guyed("guyed-mast", True,
      "A slender guyed steel lattice mast, faded red and white bands, three levels of guy wires to three concrete anchors, FM bays and lit red aviation beacons.",
      ["Guyed radio mast, 3x9: a constant-section triangular lattice 8.6 m tall on a base insulator, guyed at",
       "three levels to three concrete anchors at 120 deg (south-west, south-east, north), lit beacons.",
       "The mast foot and each anchor collide; the wires are walked under."], "lit")
guyed("guyed-mast-dark", False,
      "A slender guyed steel lattice mast gone dark: dead beacons, rust, one guy wire snapped and lying slack on the ground.",
      ["Guyed radio mast, 3x9, derelict: guyed-mast with dead beacons, rust sections and the north-east",
       "anchor's top guy snapped and slack."], "rust", snapped_guy=(1, 2))


# --- 2x7 microwave relay tower: square lattice with drum-shrouded microwave dishes ----------------

def drum(name, c, axis, r=0.27, depth=0.2, broken=False):
    """A shrouded microwave dish: a short rounded drum along `axis` with a pale radome over its face."""
    ax = {"e": (1, 0, 0), "w": (-1, 0, 0), "s": (0, -1, 0)}[axis]
    mid = (c[0] + ax[0] * depth / 2, c[1] + ax[1] * depth / 2, c[2])
    half = (depth / 2 if ax[0] else r, depth / 2 if ax[1] else r, r)
    face = (c[0] + ax[0] * (depth + 0.01), c[1] + ax[1] * (depth + 0.01), c[2])
    rr = (0.025 if ax[0] else r * 0.85, 0.025 if ax[1] else r * 0.85, r * 0.85)
    out = [box(f"{name}-drum", "steel", mid, half, radius=round(r * 0.55, 3))]
    if broken:
        out.append(ell(f"{name}-hole", "dark", face, (rr[0] if ax[0] else rr[0] * 0.7, rr[1] if ax[1] else rr[1] * 0.7, rr[2] * 0.7)))
    else:
        out.append(ell(f"{name}-radome", "white", face, rr))
    return out


def microwave(name, damaged, desc, comment):
    H = 5.7
    hw0, hw1 = 0.5, 0.3
    t = Tower((45, 135, 225, 315), hw0 * math.sqrt(2), hw1 * math.sqrt(2), H, 0.57, faces=(2,), xbrace=True)
    scheme = "rust" if damaged else "lit"
    parts = [box("pad", "pad", (0, 0.04, 0.05), (hw0 + 0.14, hw0 + 0.1, 0.05), group="pad", radius=0.02)]
    parts += seg_parts(t.segments(), H, "s", scheme)

    def hw(z):
        return hw0 + (hw1 - hw0) * z / H
    parts += [
        box("platform", "steel", (0, 0, 4.25), (hw(4.25) + 0.1, hw(4.25) + 0.1, 0.025)),
        cone("rail", "steel", (-hw(4.25) - 0.1, -hw(4.25) - 0.1, 4.47), (hw(4.25) + 0.1, -hw(4.25) - 0.1, 4.47), 0.026),
        cone("rod", "steel", (0, 0.0, H - 0.05), (0, 0.0, H + 0.45), 0.03),
        beacon(H + 0.5, not damaged),
    ]
    parts += drum("dish-e", (hw(4.9), -0.05, 4.9), "e", r=0.3, depth=0.22)
    parts += drum("dish-s", (0.0, -hw(5.25) - 0.02, 5.25), "s", r=0.31)
    if damaged:
        # the west dish torn off its mount, hanging by its waveguide; the south one's radome punched in
        parts = [p for p in parts if "dish-s-radome" not in p]
        parts += drum("dish-s", (0.0, -hw(5.25) - 0.02, 5.25), "s", r=0.31, broken=True)[1:]
        parts += [box("dish-w-drum", "steel", (-hw(2.2) - 0.12, -0.38, 2.0), (0.08, 0.22, 0.22), radius=0.12, extra=", rot: [30, 0, 25]"),
                  ell("dish-w-radome", "white", (-hw(2.2) - 0.2, -0.42, 1.94), (0.025, 0.19, 0.19), extra=", rot: [30, 0, 25]"),
                  cone("wg-w", "cable", (-hw(4.1), -0.05, 4.1), (-hw(2.2) - 0.28, -0.38, 2.15), 0.026)]
    else:
        parts += drum("dish-w", (-hw(4.1), -0.05, 4.1), "w", r=0.3, depth=0.22)
        parts.append(cone("wg-w", "cable", (-hw(4.1) - 0.02, -0.12, 3.95), (-hw(1.0), -hw(1.0) - 0.03, 0.12), 0.026))
    parts += [
        cone("wg-e", "cable", (hw(4.9), -0.12, 4.75), (hw(1.0) - 0.05, -hw(1.0) - 0.03, 0.12), 0.026),
        cone("wg-s", "cable", (0.05, -hw(5.25) - 0.04, 5.0), (0.1, -hw(0.5) - 0.04, 0.12), 0.026),
    ]
    write(name, desc, comment, [2, 7], single([16, 105], [18, 8], "{rx: 10, ry: 3.4, dy: 2}", 15, parts),
          extra_top=["collider_pad: [0, 5]"])


microwave("microwave-relay-tower", False,
          "A square steel lattice microwave relay tower with three drum-shrouded microwave dishes, waveguides running down its legs, a work platform and a lit red beacon.",
          ["Microwave relay tower, 2x7: a square X-braced lattice 5.7 m tall, three shrouded dishes (east,",
           "west, one facing south), black waveguides down the legs, a platform, a lit beacon (static)."])
microwave("microwave-relay-tower-damaged", True,
          "A square steel lattice microwave relay tower gone dark and rusting, the west dish torn off and hanging by its waveguide, the south radome punched in.",
          ["Microwave relay tower, 2x7, damaged: dead beacon, rust, the west dish hanging, the south radome holed."])


# --- small pieces --------------------------------------------------------------------------------

def guy_anchor():
    parts = [box("block", "pad", (0, 0.04, 0.09), (0.3, 0.16, 0.09), group="pad", radius=0.02),
             box("plate", "rust", (0, -0.02, 0.2), (0.08, 0.025, 0.06)),
             cone("buckle-1", "steel", (-0.04, 0.0, 0.22), (-0.16, 0.12, 0.42), 0.035),
             cone("buckle-2", "steel", (0.04, 0.0, 0.22), (0.16, 0.12, 0.42), 0.035),
             cone("slack-1", "rust", (-0.16, 0.12, 0.42), (-0.36, -0.12, 0.04), WIRE),
             cone("slack-2", "rust", (0.16, 0.12, 0.42), (0.34, 0.16, 0.04), WIRE),
             cone("slack-3", "rust", (-0.36, -0.12, 0.04), (0.1, -0.24, 0.03), WIRE)]
    write("guy-anchor",
          "A concrete guy-wire anchor block with an eye plate and two turnbuckles, its guy cables cut and lying slack.",
          ["Guy anchor, 1x1: a concrete deadman with an eye plate and turnbuckles, the guys cut and slack on",
           "the ground (taut wires would leave the cell). For a guyed tower's lost guys or a fallen one."],
          [1, 1], single([8, 13], [10, 4], "{rx: 6, ry: 2}", 16, parts))


guy_anchor()


def cabinet(smashed):
    name = "tower-equipment-cabinet" + ("-smashed" if smashed else "")
    parts = [box("plinth", "pad", (0, 0.04, 0.04), (0.33, 0.24, 0.04), group="pad", radius=0.02),
             box("cabinet", "cabinet", (0, 0.06, 0.34), (0.28, 0.18, 0.27), group="mast", radius=0.02),
             box("roof", "cabinet", (0, 0.05, 0.63), (0.31, 0.21, 0.025), radius=0.01),
             box("louvre-1", "dark", (0.14, -0.125, 0.44), (0.08, 0.01, 0.012)),
             box("louvre-2", "dark", (0.14, -0.125, 0.38), (0.08, 0.01, 0.012)),
             box("louvre-3", "dark", (0.14, -0.125, 0.32), (0.08, 0.01, 0.012)),
             box("sign", "red", (-0.13, -0.125, 0.48), (0.06, 0.01, 0.05)),
             cone("conduit", "cable", (0.2, 0.25, 0.06), (0.2, 0.25, 0.5), 0.032),
             cone("conduit-top", "cable", (0.2, 0.25, 0.5), (0.2, 0.15, 0.5), 0.032)]
    if smashed:
        parts = [p for p in parts if "louvre" not in p]
        parts += [box("door-open", "cabinet", (-0.29, -0.12, 0.32), (0.02, 0.13, 0.24), extra=", rot: [0, 0, -50]"),
                  box("guts", "dark", (0, -0.125, 0.34), (0.24, 0.01, 0.24)),
                  cone("wire-1", "red", (-0.1, -0.13, 0.4), (-0.18, -0.2, 0.04), 0.026),
                  cone("wire-2", "led-green", (0.06, -0.13, 0.3), (0.16, -0.2, 0.04), 0.026),
                  box("card", "dark", (0.28, -0.16, 0.03), (0.06, 0.04, 0.02), extra=", rot: [0, 0, 25]")]
    else:
        parts += [box("door-seam", "dark", (-0.02, -0.125, 0.34), (0.005, 0.01, 0.24)),
                  ell("led", "led-green", (-0.17, -0.13, 0.56), (0.025, 0.02, 0.025))]
    write(name,
          "A grey steel outdoor equipment cabinet on a concrete plinth at a tower's foot, louvred, a warning plate and conduit." if not smashed
          else "A grey steel outdoor equipment cabinet pried open, its door hanging, cut wires and a circuit card on the ground.",
          ["Tower equipment cabinet, 1x1: the transmitter / relay electronics box at a tower's foot (a prop, not",
           "a container)." + (" Smashed open." if smashed else "")],
          [1, 1], single([8, 13], [10, 5], "{rx: 6, ry: 2}", 17, parts))


cabinet(False)
cabinet(True)


def ice_bridge():
    # a galvanized grating span on two posts carrying the coax from a tower to its hut, east-west
    span = [box("deck", "steel", (1.0, 0.0, 0.78), (1.25, 0.12, 0.025)),
            cone("rail-s", "steel", (-0.25, -0.12, 0.84), (2.25, -0.12, 0.84), 0.026),
            cone("coax-1", "cable", (-0.25, -0.04, 0.83), (2.25, -0.04, 0.83), 0.03),
            cone("coax-2", "cable", (-0.25, 0.05, 0.83), (2.25, 0.05, 0.83), 0.03),
            cone("drop", "cable", (2.25, -0.04, 0.83), (2.3, -0.06, 0.1), 0.03)]
    post = lambda: [cone("post", "steel", (0, 0, 0), (0, 0, 0.78), 0.045),
                    box("foot", "pad", (0, 0, 0.04), (0.1, 0.08, 0.04), group="pad")]
    body = ["collider: instances", "", "instances:"]
    body += instance([8, 13], [4, 3], "{rx: 3, ry: 1.4}", 18, post() + span)
    body += instance([40, 13], [4, 3], "{rx: 3, ry: 1.4}", 19, post())
    write("ice-bridge-horizontal",
          "A galvanized cable ice bridge: a grating span on two posts carrying black coax lines east-west from a tower to its hut.",
          ["Ice bridge, 3x1 east-west: the coax run between a tower and its transmitter hut, a grating on two",
           "posts; only the posts collide."], [3, 1], body)


ice_bridge()
