#!/usr/bin/env python3
"""Writes the farm-fence-*.object.yaml models next to this file.

A farmer's waist-high post-and-rail fence: split wooden stakes with two rough planks nailed across
their south (east-west) or east (north-south) faces. Every piece is 1x1 and shares the picket-fence-*
origin: foot [8, 14], ground y 0 = the east-west fence line, x 0 = the north-south line. Stakes stand
one per cell east-west (x = k m) and two per cell north-south (ground y = k * 0.8717 m, half the
1/sin 35 m cell), so a corner's stake is the run's stake and every piece joins any neighbour. Planks run
stake to stake and are the same in every bay, so runs tile exactly. Colliders are invisible extra
instances (one part below ground) because a box always sits on its own instance's foot; they also
carry each arm's ground shadow. margin 0: runs leave the image edge.

Edit the numbers here and re-run `python3 models/fences/farm-fence-gen.py`, then
`python3 -m objgen render models/fences/farm-fence-*.object.yaml`.
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
NS_PITCH = 0.8717          # stake spacing north-south: 8 px of screen
STAKE_H = 0.8              # waist high, a little above the picket fence's 0.76
PLANK_Z = (0.32, 0.62)     # plank centre heights, low and high
PLANK_TILT = (-1.2, 1.6)   # each plank's pitch: hand-nailed, not level (same in every bay)
STAKE_TILT = ((1.5, -1.0), (-1.0, 2.0))   # the two north-south stakes of a cell lean a little apart

MATERIALS = {
    "plank": "{ramp: farm-fence-plank, bands: [-0.3, 0.1, 0.7]}",
    "plank-top": "{ramp: farm-fence-plank, bands: [-0.6, -0.2, 0.3]}",
    "stake": "{ramp: farm-fence-stake, bands: [-0.3, 0.1, 0.7]}",
    "cut": "{ramp: cut_wood, priority: 2}",
}


def v(a):
    return "[" + ", ".join(f"{x:.4f}" for x in a) + "]"


def stake(x, y, lean=(0.0, 0.0), h=STAKE_H):
    """A split stake, its sawn top a paler cap (what marks each stake in a north-south run)."""
    return [
        f"    - {{group: stakes, mat: stake, rot: [{lean[0]:.1f}, 0, {lean[1]:.1f}], "
        f"box: {{c: {v([x, y, h / 2])}, half: {v([0.07, 0.07, h / 2])}, radius: 0.012}}, "
        f"regions: [{{where: \"z > {h - 0.04:.3f}\", mat: cut}}]}}",
    ]


def plank_ew(x0, x1):
    return [f"    - {{group: planks, mat: plank, rot: [{t:.1f}, 0, 0], "
            f"box: {{c: {v([(x0 + x1) / 2, -0.095, z])}, half: {v([(x1 - x0) / 2, 0.02, 0.055])}, radius: 0.008}}, "
            f"regions: [{{where: \"z > {z + 0.045:.3f}\", mat: plank-top}}]}}"
            for z, t in zip(PLANK_Z, PLANK_TILT)]


def plank_ns(y0, y1):
    return [f"    - {{group: planks, mat: plank, rot: [0, 0, {-t:.1f}], "
            f"box: {{c: {v([0.1, (y0 + y1) / 2, z])}, half: {v([0.03, (y1 - y0) / 2, 0.055])}, radius: 0.008}}}}"
            for z, t in zip(PLANK_Z, PLANK_TILT)]


def run_ew(lo, hi):
    """Stakes at x = k and planks between them, for the stretch lo..hi of ground x."""
    parts = []
    for k in range(-1, 2):
        if lo - 0.01 <= k <= hi + 0.01:
            parts += stake(k, 0.0)
    for k in range(-2, 2):
        a, b = max(k, lo), min(k + 1, hi)
        if b - a > 0.05:
            parts += plank_ew(a, b)
    return parts


def run_ns(lo, hi):
    parts = []
    for k in range(-2, 4):
        y = k * NS_PITCH
        if lo - 0.01 <= y <= hi + 0.01:
            parts += stake(0.0, y, STAKE_TILT[k % 2], STAKE_H - 0.04 * (k % 2))
    for k in range(-2, 3):
        a, b = max(k * NS_PITCH, lo), min((k + 1) * NS_PITCH, hi)
        if b - a > 0.05:
            parts += plank_ns(a, b)
    return parts


EW_FULL, NS_FULL = (-1.0, 1.0), (-1.75, 2.62)
# collider-only instances: (foot, box, shadow)
C_EW = ([8, 14], [16, 3], "{rx: 40, ry: 1.4, dy: 0.4}")
C_NS = ([8, 16], [5, 16], "{rx: 2.5, ry: 40, dx: 1}")
C_E = ([11, 14], [10, 3], "{rx: 7, ry: 1.4, dx: 2, dy: 0.4}")
C_W = ([5, 14], [10, 3], "{rx: 7, ry: 1.4, dx: -2, dy: 0.4}")
C_N = ([8, 11], [5, 11], "{rx: 2.5, ry: 9, dx: 1, dy: -4}")
C_S = ([8, 16], [5, 2], "{rx: 2.5, ry: 3, dx: 1, dy: -1}")
C_SOUTH_END = ([8, 14], [5, 14], "{rx: 2.5, ry: 9, dx: 1, dy: -6}")
C_NORTH_END = ([8, 16], [5, 5], "{rx: 2.5, ry: 4, dx: 1, dy: -2}")

PIECES = {
    "horizontal": ("running east-west; tiles side by side", run_ew(*EW_FULL), [C_EW]),
    "vertical": ("running north-south; tiles end to end", run_ns(*NS_FULL), [C_NS]),
    "corner-ne": ("a corner stake; the fence runs north and east from it", run_ew(0, 1) + run_ns(0, NS_FULL[1]), [C_E, C_N]),
    "corner-nw": ("a corner stake; the fence runs north and west from it", run_ew(-1, 0) + run_ns(0, NS_FULL[1]), [C_W, C_N]),
    "corner-se": ("a corner stake; the fence runs south and east from it", run_ew(0, 1) + run_ns(NS_FULL[0], 0), [C_E, C_S]),
    "corner-sw": ("a corner stake; the fence runs south and west from it", run_ew(-1, 0) + run_ns(NS_FULL[0], 0), [C_W, C_S]),
    "end-west": ("the west end stake of an east-west run (the fence continues east)", run_ew(0, 1), [C_E]),
    "end-east": ("the east end stake of an east-west run (the fence continues west)", run_ew(-1, 0), [C_W]),
    "end-north": ("the north end stake of a north-south run (the fence continues south)", run_ns(NS_FULL[0], 0), [C_NORTH_END]),
    "end-south": ("the south end stake of a north-south run (the fence continues north)", run_ns(0, NS_FULL[1]), [C_SOUTH_END]),
    # walk-through gaps (no collider): the bay's planks down in the grass, nothing standing
    "gap-horizontal": ("a walk-through gap in an east-west run, its planks fallen in the grass", [
        "    - {group: planks, mat: plank, rot: [0, 9, 0], box: {c: [0.02, -0.16, 0.022], half: [0.4, 0.055, 0.02], radius: 0.008}}",
        "    - {group: planks, mat: plank, rot: [4, -14, 0], box: {c: [-0.12, 0.08, 0.03], half: [0.26, 0.055, 0.02], radius: 0.008}, regions: [{where: \"x < -0.33\", mat: cut}]}",
    ], []),
    "gap-vertical": ("a walk-through gap in a north-south run, its planks fallen in the grass", [
        "    - {group: planks, mat: plank, rot: [0, 0, 0], box: {c: [0.16, 0.36, 0.022], half: [0.055, 0.42, 0.02], radius: 0.008}}",
        "    - {group: planks, mat: plank, rot: [0, 14, 0], box: {c: [-0.04, 0.9, 0.022], half: [0.28, 0.055, 0.02], radius: 0.008}, regions: [{where: \"x < -0.28\", mat: cut}]}",
    ], []),
}


def write(piece, desc, parts, colliders):
    name = f"farm-fence-{piece}"
    walk = not colliders
    lines = [
        "# GENERATED by farm-fence-gen.py in this folder: edit that, not this file.",
        f"name: {name}",
        f"description: \"A waist-high farm fence of wooden stakes and two weathered planks: {desc}.\"",
        "cells: [1, 1]",
        "render: {margin: 0, depth_jump: 0.2, inner_lines: selout, ao: {strength: 0.6, threshold: 0.3}}",
        "materials:",
    ] + [f"  {k}: {m}" for k, m in MATERIALS.items()] + [
        "instances:",
        "  - foot: [8, 14]",
        "    box: null",
        "    shadow: " + ("{rx: 6, ry: 2, dy: -0.5}" if walk else "{rx: 2, ry: 1, dy: 0.4}"),
        "    groups: {stakes: {k: 0.0}, planks: {k: 0.0, join: 0.0}}",
        "    parts:",
    ] + parts
    if colliders:
        lines.append("  # colliders only (each carries its arm's shadow)")
    for foot, box, shadow in colliders:
        lines += [f"  - foot: {foot}", f"    box: {box}", f"    shadow: {shadow}",
                  "    parts: [{name: collider, mat: stake, ellipsoid: {c: [0, 0, -1], r: [0.01, 0.01, 0.01]}}]"]
    with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as fh:
        fh.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    for piece, (desc, parts, colliders) in PIECES.items():
        write(piece, desc, parts, colliders)
