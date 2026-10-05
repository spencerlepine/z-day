#!/usr/bin/env python3
"""Writes the iron-fence-*.object.yaml models next to this file.

A waist-high wrought-iron churchyard railing: black-painted square bars with spear tips between a
low and a top rail, a square post with a ball finial at every cell's centre. Every piece is 1x1 and
shares the picket-fence-* origin and grid (foot [8, 14], ground y 0 = the east-west fence line,
x 0 = the north-south line; `FencePiece` names), so it fences a yard with the same run as the picket
fence. Bars stand at BAR_PITCH east-west and NS_PITCH north-south and are the same in every bay, so
runs tile exactly. Colliders are invisible extra instances (one part below ground) because a box
always sits on its own instance's foot; they also carry each arm's ground shadow. margin 0: runs
leave the image edge. The gate and the broken bays have no collider (walk-through, `ground-decor`).

Edit the numbers here and re-run `python3 models/fences/iron-fence-gen.py`, then
`python3 -m objgen render models/fences/iron-fence-*.object.yaml`.
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
CELL_NS = 1.7434           # a cell's ground depth north-south (16 px of screen)
NS_PITCH = 0.4359          # bar spacing north-south: 4 px of screen
BAR_PITCH = 0.3333         # bar spacing east-west
BAR_H = 0.74               # bar top, under its spear tip
RAIL_Z = (0.08, 0.62)      # low and top rail centre heights
POST_H = 0.8               # post top, under its ball finial

MATERIALS = {
    "iron": "{ramp: iron-fence-paint, bands: [-0.4, 0.05, 0.6]}",
    "iron-lit": "{ramp: iron-fence-paint, bands: [-0.8, -0.4, 0.2]}",
    "rust": "{ramp: lamp_post_rust, priority: 2}",
}


def v(a):
    return "[" + ", ".join(f"{x:.4f}" for x in a) + "]"


def bar(x, y, h=BAR_H, lean=(0.0, 0.0)):
    return [
        f"    - {{group: bars, mat: iron, rot: [{lean[0]:.1f}, 0, {lean[1]:.1f}], "
        f"box: {{c: {v([x, y, h / 2])}, half: {v([0.03, 0.03, h / 2])}}}, regions: [{{where: \"z < 0.06\", mat: rust}}]}}",
        f"    - {{group: bars, mat: iron-lit, rot: [{lean[0]:.1f}, 0, {lean[1]:.1f}], squash: [1, 1, 1.8], "
        f"box: {{c: {v([x, y, h + 0.04])}, half: {v([0.045, 0.045, 0.03])}}}}}",
    ]


def post(x, y):
    return [
        f"    - {{group: post, mat: iron, box: {{c: {v([x, y, POST_H / 2])}, half: {v([0.07, 0.07, POST_H / 2])}}}, "
        f"regions: [{{where: \"z < 0.08\", mat: rust}}]}}",
        f"    - {{group: post, mat: iron-lit, ellipsoid: {{c: {v([x, y, POST_H + 0.05])}, r: [0.075, 0.075, 0.07]}}}}",
    ]


def rail_ew(x0, x1):
    return [f"    - {{group: rails, mat: iron, box: {{c: {v([(x0 + x1) / 2, 0.0, z])}, half: {v([(x1 - x0) / 2, 0.025, 0.03])}}}}}"
            for z in RAIL_Z]


def rail_ns(y0, y1):
    return [f"    - {{group: rails, mat: iron, box: {{c: {v([0.0, (y0 + y1) / 2, z])}, half: {v([0.025, (y1 - y0) / 2, 0.03])}}}}}"
            for z in RAIL_Z]


def run_ew(lo, hi):
    """The post at x 0 (if lo..hi reaches it), bars and rails for the stretch lo..hi of ground x."""
    parts = []
    if lo - 0.01 <= 0 <= hi + 0.01:
        parts += post(0.0, 0.0)
    for k in range(-4, 5):
        x = k * BAR_PITCH
        if k % 3 and lo - 0.01 <= x <= hi + 0.01:
            parts += bar(x, 0.0)
    parts += rail_ew(lo, hi)
    return parts


def run_ns(lo, hi):
    parts = []
    for k in range(-2, 3):
        y = k * CELL_NS
        if lo - 0.01 <= y <= hi + 0.01:
            parts += post(0.0, y)
    for k in range(-5, 8):
        y = k * NS_PITCH
        if k % 4 and lo - 0.01 <= y <= hi + 0.01:
            parts += bar(0.0, y)
    parts += rail_ns(lo, hi)
    return parts


def gate_leaf(hx, hy, yaw, width=0.62):
    """A gate leaf hung on a post at (hx, hy), swung `yaw` degrees off the east-west line."""
    import math
    ux, uy = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    parts = []
    for z in (0.14, 0.62):
        c = [hx + ux * width / 2, hy + uy * width / 2, z]
        parts.append(f"    - {{group: rails, mat: iron, rot: [0, {yaw:.1f}, 0], box: {{c: {v(c)}, half: {v([width / 2, 0.025, 0.03])}}}}}")
    for k in range(1, 4):
        d = width * k / 3.4
        parts += bar(hx + ux * d, hy + uy * d)
    return parts


EW_FULL, NS_FULL = (-1.0, 1.0), (-1.75, 2.62)
# collider-only instances: (foot, box, shadow) — the farm-fence / picket-fence boxes
C_EW = ([8, 14], [16, 3], "{rx: 40, ry: 1.4, dy: 0.4}")
C_NS = ([8, 16], [5, 16], "{rx: 2.5, ry: 40, dx: 1}")
C_E = ([11, 14], [10, 3], "{rx: 7, ry: 1.4, dx: 2, dy: 0.4}")
C_W = ([5, 14], [10, 3], "{rx: 7, ry: 1.4, dx: -2, dy: 0.4}")
C_N = ([8, 11], [5, 11], "{rx: 2.5, ry: 9, dx: 1, dy: -4}")
C_S = ([8, 16], [5, 2], "{rx: 2.5, ry: 3, dx: 1, dy: -1}")

PIECES = {
    "horizontal": ("running east-west; tiles side by side", run_ew(*EW_FULL), [C_EW]),
    "vertical": ("running north-south; tiles end to end", run_ns(*NS_FULL), [C_NS]),
    "corner-east-north": ("a corner post; the railing runs east and north from it (a yard's south-west corner)",
                          run_ew(0, 1) + run_ns(0, NS_FULL[1]), [C_E, C_N]),
    "corner-west-north": ("a corner post; the railing runs west and north from it (a yard's south-east corner)",
                          run_ew(-1, 0) + run_ns(0, NS_FULL[1]), [C_W, C_N]),
    "corner-east-south": ("a corner post; the railing runs east and south from it (a yard's north-west corner)",
                          run_ew(0, 1) + run_ns(NS_FULL[0], 0), [C_E, C_S]),
    "corner-west-south": ("a corner post; the railing runs west and south from it (a yard's north-east corner)",
                          run_ew(-1, 0) + run_ns(NS_FULL[0], 0), [C_W, C_S]),
    # walk-through (no collider): a bay torn out, its railing panel down in the grass, bent bar stumps
    "broken-horizontal": ("a walk-through gap in an east-west run, its panel torn down into the grass", [
        "    - {group: rails, mat: iron, rot: [0, 8, 0], box: {c: [0.0, -0.18, 0.03], half: [0.42, 0.025, 0.025]}}",
        "    - {group: rails, mat: iron, rot: [0, -5, 0], box: {c: [0.02, -0.5, 0.03], half: [0.38, 0.025, 0.025]}}",
    ] + [f"    - {{group: bars, mat: iron, rot: [0, {6 - 3 * i}, 0], box: {{c: [{-0.3 + 0.2 * i:.2f}, -0.34, 0.03], half: [0.025, 0.2, 0.025]}}, "
         f"regions: [{{where: \"y < -0.48\", mat: rust}}]}}" for i in range(4)]
      + bar(-0.4, 0.0, 0.22, (12, -18)) + bar(0.42, 0.0, 0.3, (-8, 14)), []),
    "broken-vertical": ("a walk-through gap in a north-south run, its panel torn down into the grass", [
        "    - {group: rails, mat: iron, rot: [0, 84, 0], box: {c: [0.14, 0.62, 0.03], half: [0.6, 0.025, 0.025]}}",
        "    - {group: rails, mat: iron, rot: [0, 87, 0], box: {c: [0.34, 0.66, 0.03], half: [0.55, 0.025, 0.025]}}",
    ] + [f"    - {{group: bars, mat: iron, rot: [0, {5 - 4 * i}, 0], box: {{c: [0.24, {0.3 + 0.7 * i:.2f}, 0.03], half: [0.13, 0.025, 0.025]}}, "
         f"regions: [{{where: \"x > 0.3\", mat: rust}}]}}" for i in range(2)]
      + bar(0.0, -0.1, 0.25, (-14, 10)) + bar(0.0, 1.45, 0.3, (10, -8)), []),
    # the gate: a gap between two tall gate posts, its leaf swung wide open, back against the west run
    "gate-horizontal": ("the churchyard gate in an east-west run, its leaf swung half open (walk-through)",
                        post(-0.44, 0.0) + post(0.44, 0.0) + gate_leaf(-0.44, 0.0, -55.0), []),
}


def write(piece, desc, parts, colliders):
    name = f"iron-fence-{piece}"
    walk = not colliders
    lines = [
        "# GENERATED by iron-fence-gen.py in this folder: edit that, not this file.",
        f"name: {name}",
        f"description: \"A waist-high wrought-iron churchyard railing of spear-topped bars: {desc}.\"",
        "cells: [1, 1]",
        "render: {margin: 0, depth_jump: 0.2, inner_lines: selout, ao: {strength: 0.6, threshold: 0.3}}",
        "materials:",
    ] + [f"  {k}: {m}" for k, m in MATERIALS.items()] + [
        "instances:",
        "  - foot: [8, 14]",
        "    box: null",
        "    shadow: " + ("{rx: 6, ry: 2, dy: -0.5}" if walk else "{rx: 2, ry: 1, dy: 0.4}"),
        "    groups: {post: {k: 0.0}, bars: {k: 0.0, join: 0.0}, rails: {k: 0.0, join: 0.0}}",
        "    parts:",
    ] + parts
    if colliders:
        lines.append("  # colliders only (each carries its arm's shadow)")
    for foot, box, shadow in colliders:
        lines += [f"  - foot: {foot}", f"    box: {box}", f"    shadow: {shadow}",
                  "    parts: [{name: collider, mat: iron, ellipsoid: {c: [0, 0, -1], r: [0.01, 0.01, 0.01]}}]"]
    with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as fh:
        fh.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    for piece, (desc, parts, colliders) in PIECES.items():
        write(piece, desc, parts, colliders)
