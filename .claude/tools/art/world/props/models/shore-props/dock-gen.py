#!/usr/bin/env python3
"""Writes the dock-planks-*.object.yaml models next to this file.

A one-tile-wide plank dock, as 1x1 pieces the map generator lays in a run out from the shore (the
pier-planks-* whole piers' boards, stringers and creosote pilings). Every piece shares the
picket-fence-* origin, foot [8, 14], and the deck reaches the cell's edges (margin 0), so a run
tiles exactly:

* north-south: boards across the run at a 4 px screen pitch (0.4359 m of ground, 1/4 of the
  1/sin 35 m cell), four to a cell with the seams on the cell lines;
* east-west: boards along the run at a 4 px pitch (0.25 m), four to a cell.

Straights carry a piling each side mid-cell; a corner (named for its two arms, `corner-ne`: north and
east) turns the boards 90 degrees with a piling at the outer corner; an end cap stops the deck short of its tip with a
pair of pilings there. Every piece is `deck: true`: the game walks the water under it (see
`TilesetSystem` `deck`). No collider, no shadow.

Edit the numbers here and re-run `python3 models/shore-props/dock-gen.py`, then
`python3 -m objgen render models/shore-props/dock-planks-*.object.yaml`.
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
NS_PITCH = 0.4359          # board pitch north-south: 4 px of screen
NS_CELL = 4 * NS_PITCH     # one cell of ground y
NS_LO = -0.5361 - 0.08     # ground y whose deck top sits on the cell's bottom row (z 0.22, foot y 14)
EW_PITCH = 0.25
DECK_Z, DECK_T = 0.19, 0.03
NS_HALF_X = 0.40           # north-south deck half-width
EW_Y, EW_HALF_Y = 0.33, 0.52   # east-west deck centre and half-depth (ground y)
PILE_R = (0.07, 0.062)
# board tone by index, so neighbouring boards differ but every cell of a run is alike
TONES = ["plank", "plank_dark", "plank", "plank_pale"]

MATERIALS = {
    "plank": "{ramp: dead_wood, bands: [-0.5, -0.1, 0.4]}",
    "plank_dark": "{ramp: swamp_dead_trees_wood, bands: [-0.5, -0.1, 0.4]}",
    "plank_pale": "{ramp: farm-fence-plank, bands: [-0.5, -0.1, 0.4]}",
    "beam": "{ramp: swamp_dead_trees_wood, bands: [-0.1, 0.6, 0.95]}",
    "piling": "{ramp: campfire-char, bands: [-0.3, 0.2, 0.7]}",
}


def v(a):
    return "[" + ", ".join(f"{x:.4f}" for x in a) + "]"


def box(group, mat, c, half, rot=None):
    r = f"rot: {v(rot)}, " if rot else ""
    return f"  - {{group: {group}, mat: {mat}, {r}box: {{c: {v(c)}, half: {v(half)}, radius: 0.008}}}}"


def piling(x, y, h=0.42):
    return f"  - {{group: posts, mat: piling, cone: {{a: {v([x, y, 0])}, b: {v([x, y, h])}, r1: {PILE_R[0]}, r2: {PILE_R[1]}}}}}"


def ns(lo, hi, missing=(), askew=()):
    """A north-south deck over ground y lo..hi: stringers, boards (k-th from the cell's south line)."""
    parts = [box("frame", "beam", [sx, (lo + hi) / 2, 0.1], [0.06, (hi - lo) / 2, 0.06]) for sx in (-0.26, 0.26)]
    for k in range(-1, 5):
        a = NS_LO + k * NS_PITCH
        b = a + NS_PITCH
        a, b = max(a, lo), min(b, hi)
        if b - a < 0.2 or k in missing:
            continue
        rot = [0, 0, 9] if k in askew else None
        parts.append(box("deck", TONES[k % 4], [0, (a + b) / 2, DECK_Z], [NS_HALF_X, (b - a) / 2 - 0.05, DECK_T], rot))
    return parts


def ew(lo, hi, missing=(), askew=()):
    """An east-west deck over ground x lo..hi: stringers, boards (k-th from the cell's west line)."""
    # Stringers only where a board is out: whole, the deck hides them, and its board gaps show them as noise.
    parts = [box("frame", "beam", [(lo + hi) / 2, EW_Y + sy, 0.1], [(hi - lo) / 2, 0.06, 0.06]) for sy in (-0.3, 0.3)] if missing else []
    for k in range(-2, 2):
        a = k * EW_PITCH * 2
        for j in range(2):
            x0, x1 = max(a + j * EW_PITCH, lo), min(a + (j + 1) * EW_PITCH, hi)
            n = (k + 2) * 2 + j
            if x1 - x0 < 0.15 or n in missing:
                continue
            rot = [7, 0, 0] if n in askew else None
            parts.append(box("deck", TONES[n % 4], [(x0 + x1) / 2, EW_Y, DECK_Z], [(x1 - x0) / 2 - 0.01, EW_HALF_Y, DECK_T], rot))
    return parts


NS_FULL = (NS_LO - 0.3, NS_LO + NS_CELL + 0.3)
EW_FULL = (-0.8, 0.8)
NS_MID = NS_LO + NS_CELL / 2
NS_PX = NS_HALF_X + 0.03
EW_FRONT, EW_BACK = EW_Y - EW_HALF_Y - 0.04, EW_Y + EW_HALF_Y + 0.04   # just off the deck: under it, a piling shows through the board gaps
FRONT_H = 0.3              # a front piling stops just above the deck's front edge, not across its boards

def corner(north, east):
    """A 90-degree turn: east-west boards from the turn to the east (west) cell line, north-south boards
    from the east-west deck's back (front) edge to the north (south) cell line, a piling at the outer corner."""
    ew_part = ew(-NS_HALF_X, EW_FULL[1]) if east else ew(EW_FULL[0], NS_HALF_X)
    ns_part = ns(EW_Y + EW_HALF_Y, NS_FULL[1]) if north else ns(NS_FULL[0], EW_Y - EW_HALF_Y)
    px = -NS_PX if east else NS_PX
    pile = piling(px, EW_FRONT, FRONT_H) if north else piling(px, EW_BACK)
    return ns_part + ew_part + [pile]


PIECES = {
    "vertical": ("running north-south; tiles end to end", ns(*NS_FULL) + [piling(-NS_PX, NS_MID), piling(NS_PX, NS_MID)]),
    "horizontal": ("running east-west; tiles side by side", ew(*EW_FULL) + [piling(0, EW_BACK), piling(0, EW_FRONT, FRONT_H)]),
    "end-north": ("the north tip of a north-south run (the dock continues south)",
                  ns(NS_FULL[0], NS_LO + NS_CELL - 0.35) + [piling(-NS_PX, NS_LO + NS_CELL - 0.47), piling(NS_PX, NS_LO + NS_CELL - 0.47)]),
    "end-south": ("the south tip of a north-south run (the dock continues north)",
                  ns(NS_LO + 0.6, NS_FULL[1]) + [piling(-NS_PX, NS_LO + 0.72), piling(NS_PX, NS_LO + 0.72)]),
    "end-east": ("the east tip of an east-west run (the dock continues west)",
                 ew(EW_FULL[0], 0.35) + [piling(0.3, EW_BACK), piling(0.3, EW_FRONT, FRONT_H)]),
    "end-west": ("the west tip of an east-west run (the dock continues east)",
                 ew(-0.35, EW_FULL[1]) + [piling(-0.3, EW_BACK), piling(-0.3, EW_FRONT, FRONT_H)]),
    "broken-vertical": ("running north-south, one board rotted out to the stringers and one knocked askew; tiles end to end",
                        ns(*NS_FULL, missing=(1,), askew=(3,)) + [piling(-NS_PX, NS_MID, 0.3), piling(NS_PX, NS_MID)]),
    "corner-ne": ("a corner turning between the run's north and east arms", corner(north=True, east=True)),
    "corner-nw": ("a corner turning between the run's north and west arms", corner(north=True, east=False)),
    "corner-se": ("a corner turning between the run's south and east arms", corner(north=False, east=True)),
    "corner-sw": ("a corner turning between the run's south and west arms", corner(north=False, east=False)),
    "broken-horizontal": ("running east-west, a board rotted out to the stringers and one knocked askew; tiles side by side",
                          ew(*EW_FULL, missing=(5,), askew=(2,)) + [piling(0, EW_BACK, 0.3), piling(0, EW_FRONT, FRONT_H)]),
}


def write(piece, desc, parts):
    name = f"dock-planks-{piece}"
    lines = [
        "# GENERATED by dock-gen.py in this folder: edit that, not this file.",
        f"name: {name}",
        f"description: \"A one-tile-wide weathered plank dock on creosote pilings, walkable over the water: {desc}.\"",
        "cells: [1, 1]",
        "foot: [8, 14]",
        "box: null",
        "shadow: null",
        "deck: true",
        "seed: 1",
        "render: {margin: 0, depth_jump: 0.15, inner_lines: selout, ao: {strength: 0.6, threshold: 0.3}}",
        "materials:",
    ] + [f"  {k}: {m}" for k, m in MATERIALS.items()] + [
        "groups:",
        "  frame: {k: 0.0}",
        "  deck: {k: 0.0, join: 0.0}",
        "  posts: {k: 0.0, join: 0.0}",
        "parts:",
    ] + parts
    with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as fh:
        fh.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    for piece, (desc, parts) in PIECES.items():
        write(piece, desc, parts)
