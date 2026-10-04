#!/usr/bin/env python3
"""Writes the stone-wall-{tight,chunky}-*.object.yaml models next to this file.

A dry-stacked fieldstone wall, waist high, in two variations: `tight` (small, closely fitted stones,
three courses, an even top) and `chunky` (big faceted boulders, two courses, a lumpy top, dark gaps).

Every piece shares the sandbag-wall-* grid (see models/military/sandbag-wall-horizontal.object.yaml),
so it joins any neighbour: origin = the [8, 14] px foot, east-west runs on y 0.0-0.4 m, north-south
runs on x -0.2..0.2 m. A variation's stone layout is generated once per run axis and repeats with the
cell's period (1 m east-west, 1/sin 35 = 1.7434 m of ground y north-south); every piece takes its
stones out of that one repeating layout (trimmed at an end cap or a corner), and a stone's colour,
facets and moss key off its slot in the period. No surface noise (it is not periodic), so runs
tile exactly. margin 0: runs leave the image edge.

Edit the numbers here and re-run `python3 models/stone-walls/stone-wall-gen.py`, then
`python3 -m objgen render models/stone-walls/stone-wall-*.object.yaml`.
"""
import math
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SIN = math.sin(math.radians(35))
PERIOD = {"x": 1.0, "y": 1.0 / SIN}          # one cell of run, in metres of ground
PX = 16.0

# Bands sit the south-facing stone faces right on a threshold, so each stone's slight tilt decides
# its tone and the face reads as separate stones, not one dark band.
BANDS = "bands: [-0.3, 0.12, 0.82]"
MATERIALS = {
    "grey": f"{{ramp: stone-wall-grey, {BANDS}}}",
    "buff": f"{{ramp: stone-wall-buff, {BANDS}}}",
    "slate": f"{{ramp: stone-wall-slate, {BANDS}}}",
    "lichen": f"{{ramp: stone-wall-lichen, {BANDS}}}",
    "core": "{ramp: stone-wall-slate, bands: [0.5, 0.9, 0.99]}",      # the rubble fill seen through joints
}

VARIANTS = {
    "tight": {
        "desc": "small, closely fitted grey and buff fieldstones in three even courses",
        # per course: (height, stone length range along the run, half width across, z jitter)
        "courses": [(0.24, (0.22, 0.34), 0.19, 0.006), (0.22, (0.20, 0.30), 0.175, 0.01),
                    (0.20, (0.20, 0.30), 0.16, 0.014)],
        "len_scale_y": 1.35, "h_var": (0.85, 1.12),            # north-south stones read foreshortened: make them longer
        "gap": 0.06, "bed": 0.045, "recess": 0.05, "radius": 0.03, "rot": (6, 4, 6), "across_jit": 0.012,
        "facets": 0, "mats": (("grey", 0.66), ("buff", 0.2), ("slate", 0.14)), "moss": 0.12, "split_top": True,
        "render": "{margin: 0, depth_jump: 0.1, inner_lines: selout, ao: {strength: 0.9, threshold: 0.3}}",
        "seed": 6, "step": 0.07,
    },
    "chunky": {
        "desc": "big, faceted grey and buff field boulders in two rough courses with a lumpy top",
        "courses": [(0.36, (0.30, 0.70), 0.2, 0.02), (0.28, (0.22, 0.50), 0.16, 0.06)],
        "h_var": (0.75, 1.3),
        "len_scale_y": 1.3,
        "gap": 0.07, "bed": 0.05, "recess": 0.07, "radius": 0.012, "rot": (12, 14, 12), "across_jit": 0.025,
        "facets": 1, "mats": (("grey", 0.55), ("buff", 0.3), ("slate", 0.15)), "moss": 0.25,
        "render": "{margin: 0, depth_jump: 0.1, inner_lines: selout, ao: {strength: 1.0, threshold: 0.3}}",
        "seed": 7, "step": 0.1,
    },
}


def pick_mat(rng, names, w, prev):
    """A weighted stone colour, rerolled once if it matches its neighbour (no long buff bands)."""
    m = names[int(rng.choice(len(names), p=w / w.sum()))]
    return names[int(rng.choice(len(names), p=w / w.sum()))] if m == prev else m


def layout(v, axis):
    """One period of stones along `axis`: dicts with run interval [s0, s1], course, z, size, look."""
    rng = np.random.default_rng(v["seed"] * 31 + (0 if axis == "x" else 1))
    P = PERIOD[axis]
    k = 1.0 if axis == "x" else v["len_scale_y"]
    names = [m for m, _ in v["mats"]]
    w = np.array([p for _, p in v["mats"]])
    stones = []
    z = 0.0
    for ci, (h, (lo, hi), half_w, zj) in enumerate(v["courses"]):
        top = ci == len(v["courses"]) - 1
        # seen from above, a north-south run's top is all you see: lay it two stones across
        sides = (-1, 1) if top and axis == "y" and v.get("split_top") else (0,)
        for side in sides:
            n = max(1, round(P / ((lo + hi) / 2 * k)))
            lens = rng.uniform(lo, hi, n)
            lens *= P / lens.sum()
            s = rng.uniform(0, P / n) if ci % 2 or side > 0 else rng.uniform(0, 0.3 * P / n)   # staggered joints
            hw = half_w if not side else half_w / 2 - v["gap"] / 4
            for i, L in enumerate(lens):
                stones.append({
                    "s0": s, "s1": s + L, "course": ci, "side": side,
                    "z0": z, "h": h * (rng.uniform(*v["h_var"]) if ci else rng.uniform(0.92, 1.06)) + rng.uniform(-zj, zj),
                    "half_w": hw * rng.uniform(0.92, 1.05), "across": side * half_w / 2 + rng.uniform(-1, 1) * v["across_jit"],
                    "rot": [float(rng.uniform(-r, r)) for r in v["rot"]],
                    "mat": pick_mat(rng, names, w, stones[-1]["mat"] if i else None),
                    "moss": bool(rng.random() < v["moss"] * (1.6 if top else 0.5)),
                    # a copy of the block turned 25-45 deg about z, a little smaller and lower: its corners
                    # bevel the block's edges into extra planes (a low-poly boulder) without poking out
                    "facets": [(rng.uniform(-0.15, 0.15, 3), rng.uniform(0.78, 0.9, 3),
                                [float(rng.uniform(-8, 8)), float(rng.choice([-1, 1]) * rng.uniform(25, 45)),
                                 float(rng.uniform(-8, 8))]) for _ in range(v["facets"])],
                })
                s += L
        z += h
    return stones


def run_stones(v, axis, lo, hi, trim_lo=None, trim_hi=None, free=False):
    """Stones of the repeating layout overlapping [lo, hi] along `axis`, cut at trim_lo / trim_hi.
    `free`: the cut is an open end (not a joint with another arm), stepped back a little per course
    so the end shows the stones' tops instead of one flat slab."""
    P = PERIOD[axis]
    base = layout(v, axis)
    gap = v["gap"]
    out = []
    for kk in range(-3, 4):
        for st in base:
            s0, s1 = st["s0"] + kk * P, st["s1"] + kk * P
            if s1 < lo or s0 > hi:
                continue
            s0 += gap / 2
            s1 -= gap / 2
            back = v["step"] * st["course"] if free else 0.0
            if trim_lo is not None:
                if s1 < trim_lo + back + 0.07:
                    continue
                s0 = max(s0, trim_lo + back)
            if trim_hi is not None:
                if s0 > trim_hi - back - 0.07:
                    continue
                s1 = min(s1, trim_hi - back)
            out.append(dict(st, a=s0, b=s1, back=back))
    # a stone cut too short to keep was dropped: stretch its neighbour out to the cut instead
    for row_key in {(st["course"], st["side"]) for st in out}:
        row = [st for st in out if (st["course"], st["side"]) == row_key]
        if trim_lo is not None:
            first = min(row, key=lambda st: st["a"])
            first["a"] = trim_lo + first["back"]
        if trim_hi is not None:
            last = max(row, key=lambda st: st["b"])
            last["b"] = trim_hi - last["back"]
    return out


def stone_parts(v, st, axis, centre_across, dx, dy, rough_end=None):
    """Parts for one stone, in an instance frame offset by (dx, dy) from the shared origin."""
    L = st["b"] - st["a"]
    s = (st["a"] + st["b"]) / 2
    t = centre_across + st["across"]
    hz = st["h"] / 2 - v["bed"] / 2
    zc = st["z0"] + v["bed"] / 2 + hz
    if axis == "x":
        c, half = [s - dx, t - dy, zc], [L / 2, st["half_w"], hz]
    else:
        c, half = [t - dx, s - dy, zc], [st["half_w"], L / 2, hz]
    rot = st["rot"] if axis == "x" else [st["rot"][2], st["rot"][1], st["rot"][0]]
    regions = []
    if st["moss"]:
        # a fleck on one end of the stone's top, never the whole stone
        top = zc + hz * 0.5
        side, at = ("x", c[0] + half[0] * 0.15) if axis == "x" else ("y", c[1] + half[1] * 0.2)
        regions = [f"{{where: \"(z > {top:.3f}) & ({side} > {at:.3f})\", mat: lichen}}"]
    reg = f", regions: [{', '.join(regions)}]" if regions else ""
    fmt = lambda a: "[" + ", ".join(f"{x:.4f}" for x in a) + "]"
    rots = lambda r: "[" + ", ".join(f"{x:.1f}" for x in r) + "]"
    parts = [f"    - {{group: stones, mat: {st['mat']}, rot: {rots(rot)}, box: {{c: {fmt(c)}, half: {fmt(half)}, "
             f"radius: {v['radius']}}}{reg}}}"]
    # chunky: smaller boxes turned off the main block cut extra planes into the boulder (low poly)
    for off, sc, frot in st["facets"]:
        fc = [c[0] + off[0] * half[0], c[1] + off[1] * half[1], c[2] - abs(off[2]) * half[2]]
        fh = [half[0] * sc[0], half[1] * sc[1], half[2] * sc[2]]
        if axis == "y":
            # a long block turned about z would stick out of the run's sides: keep it square
            fh[0] = fh[1] = st["half_w"] * 0.7
            fc[0] = c[0]
        parts.append(f"    - {{group: stones, mat: {st['mat']}, rot: {rots(frot)}, box: {{c: {fmt(fc)}, "
                     f"half: {fmt(fh)}, radius: {v['radius']}}}{reg}}}")
    return parts


def core_part(v, axis, lo, hi, dx, dy):
    """The dark fill behind the stones along [lo, hi], so a joint shows shadow, not the grass behind."""
    top = sum(c[0] for c in v["courses"]) - 0.12
    w = min(c[2] for c in v["courses"]) - v["recess"]
    m = (lo + hi) / 2
    if axis == "x":
        c, half = [m - dx, 0.2 - dy, top / 2], [(hi - lo) / 2, w, top / 2]
    else:
        c, half = [-dx, m - dy, top / 2], [w, (hi - lo) / 2, top / 2]
    fmt = lambda a: "[" + ", ".join(f"{x:.4f}" for x in a) + "]"
    return f"    - {{group: stones, mat: core, box: {{c: {fmt(c)}, half: {fmt(half)}, radius: 0.0}}}}"


def instance(v, foot, box, shadow, runs):
    """runs: list of (axis, lo, hi, trim_lo, trim_hi)."""
    dx = (foot[0] - 8) / PX
    dy = -(foot[1] - 14) / (PX * SIN)
    lines = [f"  - foot: {foot}", f"    box: {box}", f"    shadow: {shadow}", "    groups: {stones: {k: 0.0}}",
             "    parts:"]
    for axis, lo, hi, tlo, thi, *free in runs:
        across = 0.2 if axis == "x" else 0.0
        inset = 0.04 + (v["step"] * (len(v["courses"]) - 1) if free else 0.0)
        lines.append(core_part(v, axis, lo if tlo is None else tlo + inset, hi if thi is None else thi - inset, dx, dy))
        for st in run_stones(v, axis, lo, hi, tlo, thi, bool(free)):
            lines += stone_parts(v, st, axis, across, dx, dy)
    return lines


EW = (-0.85, 0.85)        # east-west stones that can show in (or shade) a cell
NS = (-0.6, 1.95)         # north-south, in ground y

SH_EW = "{rx: 40, ry: 2.2, dy: -1.6}"
SH_NS = "{rx: 5, ry: 40}"
SH_ARM_E = "{rx: 8, ry: 2.2, dx: 2, dy: -1.6}"
SH_ARM_W = "{rx: 8, ry: 2.2, dx: -2, dy: -1.6}"
SH_ARM_S = "{rx: 5, ry: 7, dy: -2}"

PIECES = {
    "horizontal": ("running east-west; tiles side by side",
                   [([8, 14], [16, 4], SH_EW, [("x", *EW, None, None)])]),
    "vertical": ("running north-south; tiles end to end",
                 [([8, 16], [7, 16], SH_NS, [("y", *NS, None, None)])]),
    "corner-ne": ("corner joining a run to the north and one to the east",
                  [([8, 14], [7, 14], SH_NS, [("y", *NS, 0.0, None, True)]),
                   ([13, 15], [6, 5], SH_ARM_E, [("x", *EW, 0.2, None)])]),
    "corner-nw": ("corner joining a run to the north and one to the west",
                  [([8, 14], [7, 14], SH_NS, [("y", *NS, 0.0, None, True)]),
                   ([3, 15], [6, 5], SH_ARM_W, [("x", *EW, None, -0.2)])]),
    "corner-se": ("corner joining a run to the south and one to the east",
                  [([13, 14], [6, 4], SH_ARM_E, [("x", *EW, 0.2, None)]),
                   ([8, 16], [7, 6], SH_ARM_S, [("y", *NS, None, 0.4)])]),
    "corner-sw": ("corner joining a run to the south and one to the west",
                  [([3, 14], [6, 4], SH_ARM_W, [("x", *EW, None, -0.2)]),
                   ([8, 16], [7, 6], SH_ARM_S, [("y", *NS, None, 0.4)])]),
    "end-west": ("west end cap of an east-west run (the wall continues east)",
                 [([10, 14], [12, 4], "{rx: 8, ry: 2.2, dx: 1, dy: -1.6}", [("x", *EW, -0.35, None, True)])]),
    "end-east": ("east end cap of an east-west run (the wall continues west)",
                 [([6, 14], [12, 4], "{rx: 8, ry: 2.2, dx: -1, dy: -1.6}", [("x", *EW, None, 0.35, True)])]),
    "end-north": ("north end cap of a north-south run (the wall continues south)",
                  [([8, 16], [7, 7], SH_ARM_S, [("y", *NS, None, 0.42, True)])]),
    "end-south": ("south end cap of a north-south run (the wall continues north)",
                  [([8, 14], [7, 14], SH_NS, [("y", *NS, 0.0, None, True)])]),
}


def rubble(v, axis):
    """A walk-through gap: a few tumbled stones lying at ground height in line with the run."""
    rng = np.random.default_rng(v["seed"] * 97 + (0 if axis == "x" else 1))
    big = v["facets"] > 0
    n = 5 if big else 7
    lines = ["  - foot: [8, 14]", "    box: null",
             "    shadow: " + ("{rx: 7, ry: 2, dy: -1.2}" if axis == "x" else "{rx: 3.5, ry: 6, dy: -4}"),
             "    groups: {stones: {k: 0.0}}", "    parts:"]
    names = [m for m, _ in v["mats"]]
    w = np.array([p for _, p in v["mats"]])
    for i in range(n):
        f = (i + 0.5) / n
        if axis == "x":
            c = [-0.36 + 0.72 * f + rng.uniform(-0.04, 0.04), 0.2 + rng.uniform(-0.15, 0.15)]
        else:
            c = [rng.uniform(-0.12, 0.12), -0.05 + 1.25 * f + rng.uniform(-0.06, 0.06)]
        size = rng.uniform(0.09, 0.13) if not big else rng.uniform(0.13, 0.18)
        half = [size * rng.uniform(0.9, 1.3), size * rng.uniform(0.8, 1.1), size * rng.uniform(0.45, 0.65)]
        rot = [float(rng.uniform(-15, 15)), float(rng.uniform(-60, 60)), float(rng.uniform(-15, 15))]
        mat = names[int(rng.choice(len(names), p=w / w.sum()))]
        lines.append(f"    - {{group: stones, mat: {mat}, rot: [{rot[0]:.1f}, {rot[1]:.1f}, {rot[2]:.1f}], "
                     f"box: {{c: [{c[0]:.4f}, {c[1]:.4f}, {half[2] * 0.85:.4f}], "
                     f"half: [{half[0]:.4f}, {half[1]:.4f}, {half[2]:.4f}], radius: {v['radius']}}}}}")
    return lines


def write(variant, piece, desc, inst_lines, header):
    v = VARIANTS[variant]
    name = f"stone-wall-{variant}-{piece}"
    lines = [f"# {l}" for l in header] + [
        "# GENERATED by stone-wall-gen.py in this folder: edit that, not this file.",
        f"name: {name}",
        f"description: \"A waist-high dry-stacked fieldstone wall ({v['desc']}): {desc}.\"",
        "cells: [1, 1]",
        f"render: {v['render']}",
        "materials:",
    ] + [f"  {k}: {m}" for k, m in MATERIALS.items()] + ["instances:"] + inst_lines
    with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as fh:
        fh.write("\n".join(lines) + "\n")


HEADER = [
    "Shares the sandbag-wall-* grid: origin = the [8, 14] px foot, east-west runs on y 0.0-0.4 m,",
    "north-south runs on x -0.2..0.2 m; stones repeat every cell, so every piece joins any neighbour.",
]


def main():
    for variant, v in VARIANTS.items():
        for piece, (desc, insts) in PIECES.items():
            lines = []
            for foot, box, shadow, runs in insts:
                lines += instance(v, foot, box, shadow, runs)
            write(variant, piece, desc, lines, HEADER)
        write(variant, "gap-horizontal", "a walk-through gap in an east-west run, a few tumbled stones in the grass",
              rubble(v, "x"), HEADER + ["Walkable: no collider."])
        write(variant, "gap-vertical", "a walk-through gap in a north-south run, a few tumbled stones in the grass",
              rubble(v, "y"), HEADER + ["Walkable: no collider."])


if __name__ == "__main__":
    main()
