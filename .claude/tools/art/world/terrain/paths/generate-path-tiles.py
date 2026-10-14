#!/usr/bin/env python3
"""Draw one tileset PNG per road / path style: the 15-tile edge set, a row of centre variants, and
(for the styles not yet imported) extra rows of diagonal, alternate-edge and style-specific pieces.

Forked from .claude/tools/art/world/terrain/ground. That tool recolours ONE grayscale template, so every
terrain gets the same wavy edge; a road needs its own edge (a paved road's is straight and has a
curb, a dirt road's is soft and earthy), so here every piece is drawn procedurally instead:

  * Each piece is a shape — a signed distance to its edge, built from half-planes (the sides grass
    lies on), notches (the inner corners) and 45° chamfers (the diagonal pieces). Every edge crosses
    a tile border on the half-tile line (pixel 8), exactly where the ground template's do, so any
    piece meets any other with no step, and the slot meanings are the ground sheets' own.
  * A style's EDGE adds a jitter to that distance — value noise, seeded per piece, so each edge
    piece has its own run of bumps — that fades to zero over the last few pixels before a tile
    border (`pin`), which keeps the border crossing exact. `jitter` 0 gives a ruler-straight edge.
  * RIM colours paint the first ring(s) of material in from the edge, picked by which way the
    edge faces (grass to the north, south, or a side), FRINGE scatters loose crumbs just outside
    it, and GRAIN is a 16x16 tile-periodic speckle over the body, so it tiles with itself.

Sheet layout (5 columns, 16x16 tiles):

  rows 0-2  the 15-tile edge set, the same slots as the ground sheets (see TILE in the retired v1 map generator
            lib/tiles.mjs): 3x3 edges/corners, inner corners, the two slashes
  row 3     the centre four more times, each with a variant overlay (cols 0-3)
  -- EXTENDED styles only (never dirt-road: its gid layout is fixed at 20) --
  row 4     chamfered (45°) outer corners NW, NE, SW, SE + the chamfered back slash
  row 5     chamfered inner corners NW, NE, SW, SE + the chamfered forward slash
  row 6     alternate N, E, S, W edges (a different jitter seed) to break up long straight runs
  row 7+    the style's EXTRAS, five per row: lane markings, track pieces

The variant art is stand-alone, one transparent 64x16 strip of four overlays per style in
`variants/<name>-variants.png`, drawn from `VARIANTS` only when it is missing (or with
--redraw-variants), so a hand-edited strip is never overwritten. Everything else is drawn from the
definitions below on every run — edit those, never the sheets.

Usage:
    python3 generate-path-tiles.py                      build every IMPORTED style into its tilesets.json file
    python3 generate-path-tiles.py --out                stage every style in output/ (or only those named)
    python3 generate-path-tiles.py --redraw-variants    redraw every variants/*.png from VARIANTS first
    python3 generate-path-tiles.py --preview            also write output/preview.png
    python3 generate-path-tiles.py --preview-only dirt-path   quick look: just that style's sheet (default: the
                                                        first), 4x, into output/preview-only/; writes nothing else

A style with no tilesets.json entry is NOT IMPORTED: a normal run skips it, so no unreferenced PNG
lands in content/art-v2 (assetUsage.test.ts would fail). `--out` builds into STAGING_DIR instead and
never touches content/art-v2 or tilesets.json. Importing = give the style a tilesets.json entry
(an EXTENDED sheet needs more than 20 gids — see the README), rerun.
"""

import json
import math
import random
import sys
import subprocess
import zlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# --- configuration -------------------------------------------------------

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
VARIANTS_DIR = HERE / "variants"
sys.path.insert(0, str(ROOT / ".claude" / "tools" / "art"))
from served_paths import TILESETS, ground_sheet  # noqa: E402
STAGING_DIR = HERE / "output"
# Imported styles ship to the file their tilesets.json entry names (world/outdoor/biome/path-roads/).
REGISTRY = TILESETS
# The dirt-road sheet as .claude/tools/art/world/terrain/ground drew it, kept for the preview's before/after.
BEFORE = HERE / "reference/16x16-dirt-road-before.png"
OUTPUT_PREFIX = "16x16-"
TILE = 16
COLS = 5
VARIANT_COUNT = 4
# Where every edge crosses a tile border: the half-tile line, as in the ground template.
PIN = 8
SQRT2 = math.sqrt(2)
# Gids reserved per EXTENDED sheet. Path sheets sit at 2001+ in the ground block, one per 100 gids
# (dirt-path 2001, gravel-path 2101, paved-road 2201, rail-road 2301); dirt-road keeps its 20 at 1141.
GID_BLOCK = 100

# The pieces, in sheet order. A shape is any of:
#   bg      sides grass lies on: N, E, S, W (two of them = an outer corner, rounded by `round`)
#   notch   corners notched out (inner corners), rounded by `notch`
#   chamfer outer 45° corners: grass N+W etc., cut along the diagonal through the border pins
#   inner   inner 45° notches, cut likewise
# `None` is an empty slot.
BASE_PIECES = [
    ["CORNER_NW", "EDGE_N", "CORNER_NE", "INNER_SE", "INNER_SW"],
    ["EDGE_W", "CENTER", "EDGE_E", "INNER_NE", "INNER_NW"],
    ["CORNER_SW", "EDGE_S", "CORNER_SE", "BACK_SLASH", "FORWARD_SLASH"],
]
EXTENDED_PIECES = [
    ["CHAMFER_NW", "CHAMFER_NE", "CHAMFER_SW", "CHAMFER_SE", "CHAMFER_BACK_SLASH"],
    ["CHAMFER_INNER_NW", "CHAMFER_INNER_NE", "CHAMFER_INNER_SW", "CHAMFER_INNER_SE", "CHAMFER_FORWARD_SLASH"],
    ["EDGE_N_ALT", "EDGE_E_ALT", "EDGE_S_ALT", "EDGE_W_ALT", None],
]
SHAPES = {
    "CENTER": {},
    "EDGE_N": {"bg": "N"}, "EDGE_E": {"bg": "E"}, "EDGE_S": {"bg": "S"}, "EDGE_W": {"bg": "W"},
    "CORNER_NW": {"bg": "NW"}, "CORNER_NE": {"bg": "NE"}, "CORNER_SW": {"bg": "SW"}, "CORNER_SE": {"bg": "SE"},
    "INNER_NW": {"notch": ["NW"]}, "INNER_NE": {"notch": ["NE"]}, "INNER_SW": {"notch": ["SW"]}, "INNER_SE": {"notch": ["SE"]},
    "BACK_SLASH": {"notch": ["NE", "SW"]}, "FORWARD_SLASH": {"notch": ["NW", "SE"]},
    "CHAMFER_NW": {"chamfer": "NW"}, "CHAMFER_NE": {"chamfer": "NE"}, "CHAMFER_SW": {"chamfer": "SW"}, "CHAMFER_SE": {"chamfer": "SE"},
    "CHAMFER_INNER_NW": {"inner": ["NW"]}, "CHAMFER_INNER_NE": {"inner": ["NE"]},
    "CHAMFER_INNER_SW": {"inner": ["SW"]}, "CHAMFER_INNER_SE": {"inner": ["SE"]},
    "CHAMFER_BACK_SLASH": {"inner": ["NE", "SW"]}, "CHAMFER_FORWARD_SLASH": {"inner": ["NW", "SE"]},
    "EDGE_N_ALT": {"bg": "N"}, "EDGE_E_ALT": {"bg": "E"}, "EDGE_S_ALT": {"bg": "S"}, "EDGE_W_ALT": {"bg": "W"},
}

# Variant overlay stamps, as in .claude/tools/art/world/terrain/ground.
DOT = [(0, 0)]
DASH_H = [(0, 0), (1, 0)]
DASH_V = [(0, 0), (0, 1)]
DIAG = [(0, 0), (1, 1)]
ANTI = [(0, 0), (1, -1)]
BLADE = [(0, 0), (0, -1)]
TALL_BLADE = [(0, 0), (0, -1), (0, -2)]
TUFT = [(0, 0), (-1, -1), (1, -1)]
SPRIG = [(0, 0), (0, -1), (1, -2)]
CROSS = [(0, 0), (1, 0), (0, 1)]
CLUMP = [(0, 0), (1, 0), (0, 1), (1, 1)]

# Track geometry, in tile pixels. A track piece is a list of centre-line segments; a pixel is a TIE
# within `half` of the line on a tie's span of it, a RAIL `gauge`..`gauge + 2` off it either side.
# `foreshorten` squashes distances across an E/W track by that much — the 3/4 view's tilt.
RAIL = {"gauge": 3, "half": 6.5, "tie": 2, "foreshorten": 1.25}
TRACK_NS = [("line", (8, -16), (8, 32), 4)]
TRACK_EW = [("line", (-16, 8), (32, 8), 4)]
# 45°: corner to corner, so the next tile along the diagonal carries on from it. A tile's worth of
# diagonal is 16√2 long; five ties fit it, so they keep their spacing across tiles.
TRACK_BACK = [("line", (-16, -16), (32, 32), 16 * SQRT2 / 5)]   # ╲
TRACK_FWD = [("line", (-16, 32), (32, -16), 16 * SQRT2 / 5)]    # ╱
# A 90° turn: an arc round the tile corner between the two sides it joins, radius 8, so it meets
# the straight track on the half-tile line. Three ties at their half-spacing phase, like a straight.
def track_curve(cx, cy):
    return [("arc", (cx, cy), 8, 3)]


# A WIDE 90° turn sweeps through a 2x2 block instead of one tile: radius 24, round the outer corner
# of the block, meeting the straight track on the half-tile line two tiles out. Named for the two
# sides it joins; laid out in the coordinates of the CORNER cell (where a sharp turn would sit), and
# cut into four pieces: C the corner cell, then the cells toward the first and the second side, and
# D the cell diagonal to C — which is the bed's inner corner, so it is drawn on that notch piece.
WIDE_TURNS = {
    "NE": {"centre": (32, -16), "cells": {"C": (0, 0), "N": (0, -16), "E": (16, 0), "D": (16, -16)}},
    "NW": {"centre": (-16, -16), "cells": {"C": (0, 0), "N": (0, -16), "W": (-16, 0), "D": (-16, -16)}},
    "SE": {"centre": (32, 32), "cells": {"C": (0, 0), "S": (0, 16), "E": (16, 0), "D": (16, 16)}},
    "SW": {"centre": (-16, 32), "cells": {"C": (0, 0), "S": (0, 16), "W": (-16, 0), "D": (-16, 16)}},
}


def wide_turn_extras():
    out = {}
    for turn, spec in WIDE_TURNS.items():
        path = [("arc", spec["centre"], 24, 9)]
        for cell, crop in spec["cells"].items():
            on = f"INNER_{turn}" if cell == "D" else "CENTER"
            out[f"TRACK_WIDE_{turn}_{cell}"] = {"on": on, "ops": [{"op": "track", "layers": [(path, True)], "crop": crop}]}
    return out


# The pieces of the paved road's edge set that get a painted edge line (`<PIECE>_LINED`): every
# edge, corner and notch, rounded and chamfered, so the line follows the curb round turns and junctions.
LINED = ["EDGE_N", "EDGE_E", "EDGE_S", "EDGE_W", "CORNER_NW", "CORNER_NE", "CORNER_SW", "CORNER_SE",
         "INNER_NW", "INNER_NE", "INNER_SW", "INNER_SE", "BACK_SLASH", "FORWARD_SLASH",
         "CHAMFER_NW", "CHAMFER_NE", "CHAMFER_SW", "CHAMFER_SE", "CHAMFER_INNER_NW", "CHAMFER_INNER_NE",
         "CHAMFER_INNER_SW", "CHAMFER_INNER_SE", "CHAMFER_BACK_SLASH", "CHAMFER_FORWARD_SLASH"]
EDGE_LINE = {"op": "edgeline", "inset": (3, 5), "color": "#8d8c87", "wear": 0.18, "worn": ("shade", 1.12)}


# Every colour is a hex string or a shade of the style's own colour — ("shade", k) multiplies it
# by k, ("mix", hex, t) moves it t of the way toward hex — as in .claude/tools/art/world/terrain/ground.
#
# Per style:
#   color    the flat body colour
#   imported whether it ships (has a tilesets.json entry); only dirt-road does
#   extended whether the sheet grows rows 4+ (diagonals, alternate edges, extras)
#   edge     round (outer-corner radius), notch (inner-corner radius; 8 = a quarter circle on the
#            tile corner, like the ground template), jitter (px of edge wander, 0 = straight),
#            scale (px between noise lattice points — small = busy, large = lazy), pin (px before a
#            border over which the jitter fades out)
#   rim      colours for the first rings of material in from the edge, by the side the grass is on:
#            n (grass to the north — the far lip, in shadow), s, side; None leaves the ring alone
#   wear     a fraction of the first rim ring repainted `color` — broken curb, crumbled lip
#   fringe   loose bits just OUTSIDE the edge, on the grass: `chance` per edge-adjacent pixel
#   drop     a raised style's shadow: the grass pixel just south of the edge, `color` at `alpha`
#   grain    a tile-periodic speckle over the body (never the rim): `chance` per pixel per entry
#   extras   name -> {"on": base piece, "ops": overlay ops}; painted only where the base is opaque
STYLES = {
    "dirt-road": {
        "color": "#5a5246",
        "imported": True,
        "extended": False,
        "edge": {"round": 3, "notch": 7, "jitter": 2.2, "scale": 4.0, "pin": 2},
        "rim": {"n": [("shade", 0.70), ("shade", 0.86)], "s": [("shade", 0.80)], "side": [("shade", 0.78)]},
        "wear": {"chance": 0.10, "color": ("shade", 0.90)},
        "fringe": {"chance": 0.10, "colors": [("shade", 0.84), ("shade", 0.95)]},
        "grain": [],
    },
    "dirt-path": {
        "color": "#6b6150",
        "imported": True,
        "extended": True,
        "edge": {"round": 4, "notch": 8, "jitter": 1.6, "scale": 3.0, "pin": 3},
        "rim": {"n": [("shade", 0.80), ("shade", 0.92)], "s": [("shade", 0.88)], "side": [("shade", 0.86)]},
        "wear": {"chance": 0.12, "color": ("shade", 0.95)},
        "fringe": {"chance": 0.14, "colors": [("shade", 0.92), ("shade", 1.02)]},
        "grain": [],
    },
    "gravel-path": {
        "color": "#6f6c66",
        "imported": True,
        "extended": True,
        "edge": {"round": 3, "notch": 7, "jitter": 1.9, "scale": 2.0, "pin": 3},
        "rim": {"n": [("shade", 0.72)], "s": [("shade", 0.82)], "side": [("shade", 0.80)]},
        "wear": {"chance": 0.22, "color": ("shade", 1.14)},
        "fringe": {"chance": 0.22, "colors": [("shade", 0.86), ("shade", 1.10)]},
        "grain": [
            {"color": ("shade", 1.12), "chance": 0.014, "stamp": DOT},
            {"color": ("shade", 0.84), "chance": 0.012, "stamp": DOT},
        ],
    },
    "paved-road": {
        "color": "#47484a",
        "imported": True,
        "extended": True,
        "edge": {"round": 1, "notch": 1, "jitter": 0.9, "scale": 2.5, "pin": 2},
        # A curb: a pale concrete lip, a dark gutter inside it.
        "rim": {"n": ["#77756f", ("shade", 0.80)], "s": ["#6c6a65", ("shade", 0.82)], "side": ["#716f69", ("shade", 0.82)]},
        "wear": {"chance": 0.08, "color": "#5d5b56"},
        "fringe": None,
        "grain": [
            {"color": ("shade", 1.10), "chance": 0.020, "stamp": DOT},
            {"color": ("shade", 0.90), "chance": 0.020, "stamp": DOT},
        ],
        "extras": {
            # Faded yellow centre dash, along the middle of a 3-wide road's centre column/row.
            "LANE_DASH_NS": {"on": "CENTER", "ops": [{"op": "stripe", "axis": "v", "at": 7, "width": 2, "span": (4, 11), "color": "#8b7e4f", "wear": 0.14, "worn": ("shade", 1.15)}]},
            "LANE_DASH_EW": {"on": "CENTER", "ops": [{"op": "stripe", "axis": "h", "at": 7, "width": 2, "span": (4, 11), "color": "#8b7e4f", "wear": 0.14, "worn": ("shade", 1.15)}]},
            # Faded white edge line, three px in from the curb, on every edge piece (`LINED`).
            **{f"{piece}_LINED": {"on": piece, "ops": [{**EDGE_LINE, "piece": piece}]} for piece in LINED},
        },
    },
    "rail-road": {
        "color": "#5d5954",
        "imported": True,
        "extended": True,
        "edge": {"round": 2, "notch": 4, "jitter": 1.1, "scale": 2.0, "pin": 3},
        # A raised bed, seen from the south: a lit lip along the top (north) edge, a 2px darker
        # embankment face along the bottom, and a soft shadow on the grass below it (`drop`).
        "rim": {"n": [("shade", 1.10)], "s": [("shade", 0.62), ("shade", 0.74)], "side": [("shade", 0.80)]},
        "drop": {"color": "#10100c", "alpha": 80},
        "wear": {"chance": 0.20, "color": ("shade", 1.12)},
        "fringe": {"chance": 0.18, "colors": [("shade", 0.86), ("shade", 1.08)]},
        "grain": [
            {"color": ("shade", 1.14), "chance": 0.05, "stamp": DOT},
            {"color": ("shade", 0.82), "chance": 0.05, "stamp": DOT},
        ],
        "extras": {
            "TRACK_NS": {"on": "CENTER", "ops": [{"op": "track", "path": TRACK_NS}]},
            "TRACK_EW": {"on": "CENTER", "ops": [{"op": "track", "path": TRACK_EW}]},
            # 90° turns, named for the two sides they join.
            "TRACK_NE": {"on": "CENTER", "ops": [{"op": "track", "path": track_curve(16, 0)}]},
            "TRACK_NW": {"on": "CENTER", "ops": [{"op": "track", "path": track_curve(0, 0)}]},
            "TRACK_SE": {"on": "CENTER", "ops": [{"op": "track", "path": track_curve(16, 16)}]},
            "TRACK_SW": {"on": "CENTER", "ops": [{"op": "track", "path": track_curve(0, 16)}]},
            "TRACK_CROSS": {"on": "CENTER", "ops": [{"op": "track", "layers": [(TRACK_NS, True), (TRACK_EW, False)]}]},
            # Switches, for a T: the through line, and a turnout curving off it (no ties of its own)
            # to the side named — off the S end for a N/S line, off the W end for an E/W one.
            "TRACK_SWITCH_E": {"on": "CENTER", "ops": [{"op": "track", "layers": [(TRACK_NS, True), (track_curve(16, 16), False)]}]},
            "TRACK_SWITCH_W": {"on": "CENTER", "ops": [{"op": "track", "layers": [(TRACK_NS, True), (track_curve(0, 16), False)]}]},
            "TRACK_SWITCH_N": {"on": "CENTER", "ops": [{"op": "track", "layers": [(TRACK_EW, True), (track_curve(0, 0), False)]}]},
            "TRACK_SWITCH_S": {"on": "CENTER", "ops": [{"op": "track", "layers": [(TRACK_EW, True), (track_curve(0, 16), False)]}]},
            # 45°: the tile the line runs corner to corner through, and the rail ends it pushes into
            # the bed's two inner-chamfer tiles either side (`crop` = where that tile sits).
            "TRACK_BACK": {"on": "CENTER", "ops": [{"op": "track", "path": TRACK_BACK}]},
            "TRACK_BACK_NE": {"on": "CHAMFER_INNER_NE", "ops": [{"op": "track", "path": TRACK_BACK, "crop": (16, 0)}]},
            "TRACK_BACK_SW": {"on": "CHAMFER_INNER_SW", "ops": [{"op": "track", "path": TRACK_BACK, "crop": (0, 16)}]},
            "TRACK_FWD": {"on": "CENTER", "ops": [{"op": "track", "path": TRACK_FWD}]},
            "TRACK_FWD_NW": {"on": "CHAMFER_INNER_NW", "ops": [{"op": "track", "path": TRACK_FWD, "crop": (-16, 0)}]},
            "TRACK_FWD_SE": {"on": "CHAMFER_INNER_SE", "ops": [{"op": "track", "path": TRACK_FWD, "crop": (16, 0)}]},
            **wide_turn_extras(),
        },
        "track": {"tie": "#4b4038", "tie_dark": "#382f29", "tie_shadow": "#2c2520", "rail": "#a3a19a",
                  "rail_dark": "#6c6b66", "shadow": ("shade", 0.64)},
    },
}

# The variant art, per style: four op lists, one per variant (the ground tool's op vocabulary plus
# `rut`). Keep a 1px margin round each overlay: a feature touching the border is cut off where a
# plain tile sits beside it. Ruts are DIRECTIONAL — the map generator lays #1 only along a N/S road
# and #2 only along an E/W one (CONFIG.groundVariants.headings).
VARIANTS = {
    "dirt-road": [
        # 1 — wheel ruts running N/S: two soft, broken 2px grooves
        [
            {"op": "rut", "axis": "v", "at": [3, 11], "color": ("shade", 0.78), "soft": ("shade", 0.88),
             "segment": (5, 9), "gap": (1, 2)},
            {"op": "specks", "color": ("shade", 0.88), "count": 2, "stamps": [DOT]},
        ],
        # 2 — the same ruts running E/W
        [
            {"op": "rut", "axis": "h", "at": [3, 11], "color": ("shade", 0.78), "soft": ("shade", 0.88),
             "segment": (5, 9), "gap": (1, 2)},
            {"op": "specks", "color": ("shade", 0.88), "count": 2, "stamps": [DOT]},
        ],
        # 3 — a packed, paler patch of earth with a darker scuff
        [
            {"op": "blotch", "color": ("shade", 1.07), "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": ("shade", 0.92), "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 0.88), "count": 2, "stamps": [DOT, DASH_H]},
        ],
        # 4 — a few pebbles pressed into the road
        [
            {"op": "pebbles", "fill": ("mix", "#7e7b79", 0.40), "light": ("mix", "#8e8a85", 0.5),
             "shadow": ("shade", 0.78), "count": 3, "size": [(1, 1), (2, 1), (2, 2)]},
            {"op": "specks", "color": ("shade", 0.88), "count": 3, "stamps": [DOT]},
        ],
    ],
    "dirt-path": [
        # 1 — subtle: darker and paler grains
        [
            {"op": "specks", "color": ("shade", 0.90), "count": 5, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 1.08), "count": 3, "stamps": [DOT]},
        ],
        # 2 — trodden scuffs: a darker, compacted dent or two
        [
            {"op": "blotch", "color": ("shade", 0.92), "count": 2, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 1.06), "count": 2, "stamps": [DOT]},
        ],
        # 3 — a grass tuft pushing up through the path
        [
            {"op": "specks", "color": ("mix", "#4f6046", 0.7), "count": 2, "stamps": [TUFT, BLADE, SPRIG]},
            {"op": "specks", "color": ("shade", 0.90), "count": 2, "stamps": [DOT]},
        ],
        # 4 — small stones
        [
            {"op": "pebbles", "fill": ("mix", "#7a766e", 0.5), "light": ("mix", "#8e8a82", 0.55),
             "shadow": ("shade", 0.80), "count": 2, "size": [(1, 1), (2, 1)]},
            {"op": "specks", "color": ("shade", 0.90), "count": 3, "stamps": [DOT]},
        ],
    ],
    "gravel-path": [
        # 1 — a cluster of darker stones
        [
            {"op": "pebbles", "fill": ("shade", 0.84), "light": ("shade", 0.97), "shadow": ("shade", 0.68),
             "count": 4, "size": [(2, 1), (2, 2), (1, 1)]},
        ],
        # 2 — paler stones
        [
            {"op": "pebbles", "fill": ("shade", 1.12), "light": ("shade", 1.24), "shadow": ("shade", 0.76),
             "count": 4, "size": [(2, 1), (2, 2), (1, 1)]},
        ],
        # 3 — a weed in the gravel
        [
            {"op": "specks", "color": ("mix", "#4f6046", 0.7), "count": 2, "stamps": [TUFT, SPRIG]},
            {"op": "specks", "color": ("shade", 1.10), "count": 3, "stamps": [DOT]},
        ],
        # 4 — a fist-sized rock and grit round it
        [
            {"op": "pebbles", "fill": ("shade", 1.05), "light": ("shade", 1.20), "shadow": ("shade", 0.66),
             "count": 1, "size": [(3, 2)]},
            {"op": "specks", "color": ("shade", 0.84), "count": 4, "stamps": [DOT]},
        ],
    ],
    "paved-road": [
        # 1 — a long branching crack
        [
            {"op": "crack", "color": ("shade", 0.70), "count": 1, "length": (11, 13),
             "branches": (1, 2), "branch_length": (2, 4)},
            {"op": "specks", "color": ("shade", 1.10), "count": 2, "stamps": [DOT]},
        ],
        # 2 — a pothole: a dark broken pit, chunks of asphalt round its lip
        [
            {"op": "blotch", "color": ("mix", "#2b2a29", 0.45), "count": 1, "radius": (2, 3)},
            {"op": "blotch", "color": ("mix", "#2b2a29", 0.70), "count": 1, "radius": (1, 1)},
            {"op": "pebbles", "fill": ("shade", 1.08), "light": ("shade", 1.18), "shadow": ("shade", 0.72),
             "count": 2, "size": [(1, 1), (2, 1)]},
        ],
        # 3 — a patched repair: a blacker slab of newer asphalt, cracked at one side
        [
            {"op": "slab", "color": ("shade", 0.86), "size": (8, 6)},
            {"op": "crack", "color": ("shade", 0.70), "count": 1, "length": (4, 6)},
        ],
        # 4 — an oil stain and grit
        [
            {"op": "blotch", "color": ("mix", "#2f2e30", 0.30), "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": ("mix", "#3a3640", 0.45), "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 1.10), "count": 3, "stamps": [DOT]},
        ],
    ],
    "rail-road": [
        # 1 — darker ballast stones
        [
            {"op": "pebbles", "fill": ("shade", 0.82), "light": ("shade", 0.96), "shadow": ("shade", 0.66),
             "count": 4, "size": [(2, 1), (1, 1), (2, 2)]},
        ],
        # 2 — paler ballast stones
        [
            {"op": "pebbles", "fill": ("shade", 1.14), "light": ("shade", 1.26), "shadow": ("shade", 0.76),
             "count": 4, "size": [(2, 1), (1, 1), (2, 2)]},
        ],
        # 3 — a weed through the ballast
        [
            {"op": "specks", "color": ("mix", "#4f6046", 0.7), "count": 2, "stamps": [TUFT, SPRIG, TALL_BLADE]},
        ],
        # 4 — a rust stain washed off the rails
        [
            {"op": "blotch", "color": ("mix", "#6b4a35", 0.32), "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": ("mix", "#6b4a35", 0.45), "count": 2, "stamps": [DOT]},
        ],
    ],
}

# -------------------------------------------------------------------------


def hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def darken(color, factor):
    return tuple(max(0, min(255, round(c * factor))) for c in color)


def resolve_color(spec, base):
    if isinstance(spec, str):
        return hex_to_rgb(spec)
    if spec[0] == "shade":
        return darken(base, spec[1])
    if spec[0] == "mix":
        target = hex_to_rgb(spec[1])
        return tuple(round(b + (t - b) * spec[2]) for b, t in zip(base, target))
    raise ValueError(f"unknown color spec {spec!r}")


def salt_of(*parts) -> int:
    return zlib.crc32(":".join(map(str, parts)).encode())


def pixel_hash(x: int, y: int, salt: int) -> float:
    h = (x * 0x27D4EB2D) ^ (y * 0x165667B1) ^ (salt * 0x9E3779B1)
    h &= 0xFFFFFFFF
    h = ((h ^ (h >> 15)) * 0x85EBCA6B) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 0xC2B2AE35) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFFFF) / 4294967296


# --- piece shapes ----------------------------------------------------------


def round_both(a: float, b: float, r: float) -> float:
    """Signed distance into the intersection of `a > 0` and `b > 0`, its corner rounded to radius r."""
    if r > 0 and a < r and b < r:
        return r - math.hypot(r - a, r - b)
    return min(a, b)


def shape_distance(shape, edge, px: float, py: float) -> float:
    """Signed distance (px, positive = material) of a pixel centre from a piece's edge, before
    jitter. Valid off the tile too — the half-planes run on — which is what the rim reads."""
    side = {"N": py - PIN, "S": PIN - py, "W": px - PIN, "E": PIN - px}
    terms = []
    bg = shape.get("bg", "")
    if len(bg) == 2:
        terms.append(round_both(side[bg[0]], side[bg[1]], edge["round"]))
    elif bg:
        terms.append(side[bg])
    # A notch is grass round a tile corner: the rounded intersection of the two half-planes past
    # the pins. notch 8 makes it a quarter circle centred on the corner, like the ground template.
    into = {"NW": (PIN - px, PIN - py), "NE": (px - PIN, PIN - py), "SW": (PIN - px, py - PIN), "SE": (px - PIN, py - PIN)}
    for corner in shape.get("notch", []):
        terms.append(-round_both(*into[corner], edge["notch"]))
    # Chamfers: the diagonal through the two border pins. An outer one keeps the far triangle
    # (pixels x + y >= 23 for NW), an inner one cuts the near one (x + y < 8). A 45° pixel line can't
    # land on both pins of both pieces, so the outer runs 1px proud of the inner's line: a 1px jog
    # where the two meet along a diagonal, in exchange for every border crossing exactly on the pin.
    far = {"NW": px + py, "NE": (TILE - px) + py, "SW": px + (TILE - py), "SE": (TILE - px) + (TILE - py)}
    if "chamfer" in shape:
        terms.append((far[shape["chamfer"]] - (TILE + PIN - 1)) / SQRT2)
    for corner in shape.get("inner", []):
        terms.append((far[corner] - PIN) / SQRT2)
    return min(terms) if terms else 99.0


def value_noise(salt: int, scale: float):
    def lattice(ix, iy):
        return pixel_hash(ix, iy, salt) * 2 - 1

    def f(x, y):
        gx, gy = x / scale, y / scale
        ix, iy = math.floor(gx), math.floor(gy)
        fx, fy = gx - ix, gy - iy
        sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        top = lattice(ix, iy) + (lattice(ix + 1, iy) - lattice(ix, iy)) * sx
        bottom = lattice(ix, iy + 1) + (lattice(ix + 1, iy + 1) - lattice(ix, iy + 1)) * sx
        return top + (bottom - top) * sy

    return f


def jitter_at(edge, noise, x: int, y: int) -> float:
    # Fades to 0 over `pin` px before every border and is 0 on the border pixels themselves, so
    # where an edge crosses a border is fixed by the shape alone and neighbours agree on it.
    if not (0 <= x < TILE and 0 <= y < TILE) or not edge["jitter"]:
        return 0.0
    d = min(x, TILE - 1 - x, y, TILE - 1 - y)
    window = max(0.0, min(1.0, d / edge["pin"]))
    return edge["jitter"] * window * noise(x + 0.5, y + 0.5)


def piece_mask(style_name: str, piece: str):
    """{(x, y): material?} over the tile and a 16px ring round it (x, y in -16..31)."""
    style = STYLES[style_name]
    edge = style["edge"]
    shape = SHAPES[piece]
    noise = value_noise(salt_of(style_name, piece), edge["scale"])
    return {
        (x, y): shape_distance(shape, edge, x + 0.5, y + 0.5) + jitter_at(edge, noise, x, y) > 0
        for y in range(-TILE, 2 * TILE)
        for x in range(-TILE, 2 * TILE)
    }


def grain_field(style_name: str):
    """A 16x16 tile-periodic {(x, y): rgb} speckle, wrapped so it tiles with itself."""
    style = STYLES[style_name]
    base = hex_to_rgb(style["color"])
    field = {}
    for n, entry in enumerate(style.get("grain") or []):
        color = resolve_color(entry["color"], base)
        for y in range(TILE):
            for x in range(TILE):
                if pixel_hash(x, y, salt_of(style_name, "grain", n)) < entry["chance"]:
                    for dx, dy in entry["stamp"]:
                        field[((x + dx) % TILE, (y + dy) % TILE)] = color
    return field


def render_piece(style_name: str, piece: str) -> Image.Image:
    style = STYLES[style_name]
    base = hex_to_rgb(style["color"])
    mat = piece_mask(style_name, piece)
    rings = max(len(v) for v in style["rim"].values())
    grain = grain_field(style_name)
    salt = salt_of(style_name, piece, "detail")
    img = Image.new("RGBA", (TILE, TILE), (0, 0, 0, 0))
    px = img.load()
    for y in range(TILE):
        for x in range(TILE):
            if not mat[(x, y)]:
                continue
            color = grain.get((x, y), base)
            # Depth: the nearest grass by chessboard distance, and which way it lies.
            for k in range(1, rings + 1):
                near = [(dx, dy) for dy in range(-k, k + 1) for dx in range(-k, k + 1)
                        if max(abs(dx), abs(dy)) == k and not mat.get((x + dx, y + dy), True)]
                if not near:
                    continue
                facing = "n" if any(dy < 0 for _, dy in near) else "s" if any(dy > 0 for _, dy in near) else "side"
                ring = style["rim"][facing]
                if k <= len(ring) and ring[k - 1] is not None:
                    color = resolve_color(ring[k - 1], base)
                    wear = style.get("wear")
                    on_border = x in (0, TILE - 1) or y in (0, TILE - 1)
                    if k == 1 and wear and not on_border and pixel_hash(x, y, salt) < wear["chance"]:
                        color = resolve_color(wear["color"], base)
                break
            px[x, y] = (*color, 255)
    drop = style.get("drop")
    if drop:
        shadow = (*hex_to_rgb(drop["color"]), drop["alpha"])
        for y in range(TILE):
            for x in range(TILE):
                if not mat[(x, y)] and mat[(x, y - 1)]:
                    px[x, y] = shadow
    # Fringe: crumbs on the grass just outside the edge, off the border pixels so a neighbour never
    # cuts one in half.
    fringe = style.get("fringe")
    if fringe:
        colors = [resolve_color(c, base) for c in fringe["colors"]]
        for y in range(1, TILE - 1):
            for x in range(1, TILE - 1):
                if mat[(x, y)] or not any(mat[(x + dx, y + dy)] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    continue
                if pixel_hash(x, y, salt + 1) < fringe["chance"]:
                    px[x, y] = (*colors[int(pixel_hash(x, y, salt + 2) * len(colors))], 255)
    return img


# --- overlay ops (variants and extras) --------------------------------------


class Canvas:
    """One 16x16 overlay: transparent, with a set of claimed pixels so features don't pile up."""

    def __init__(self, base, style_name=None):
        self.base = base
        self.style = style_name
        self.image = Image.new("RGBA", (TILE, TILE), (0, 0, 0, 0))
        self.px = self.image.load()
        self.claimed: set[tuple[int, int]] = set()

    @staticmethod
    def inside(x: int, y: int) -> bool:
        return 1 <= x < TILE - 1 and 1 <= y < TILE - 1

    def free(self, cells) -> bool:
        return all(self.inside(x, y) and (x, y) not in self.claimed for x, y in cells)

    def paint(self, cells, color, claim: bool = True) -> None:
        for x, y in cells:
            if 0 <= x < TILE and 0 <= y < TILE:
                self.px[x, y] = (*color, 255)
                if claim:
                    self.claimed.add((x, y))


def place(canvas: Canvas, rnd: random.Random, shape, attempts: int = 40):
    """A random top-left at which every cell of `shape` (with a 1px ring) is free, or None."""
    for _ in range(attempts):
        ox = rnd.randint(1, TILE - 2)
        oy = rnd.randint(1, TILE - 2)
        cells = [(ox + dx, oy + dy) for dx, dy in shape]
        ring = {(x + rx, y + ry) for x, y in cells for rx in (-1, 0, 1) for ry in (-1, 0, 1)}
        if canvas.free(cells) and not (ring & canvas.claimed):
            return cells
    return None


def op_blotch(canvas, rnd, op):
    color = resolve_color(op["color"], canvas.base)
    for _ in range(op["count"]):
        r = rnd.randint(*op["radius"])
        cx = rnd.randint(1 + r, TILE - 2 - r) if TILE - 2 - r >= 1 + r else TILE // 2
        cy = rnd.randint(1 + r, TILE - 2 - r) if TILE - 2 - r >= 1 + r else TILE // 2
        cells = []
        for y in range(cy - r, cy + r + 1):
            for x in range(cx - r, cx + r + 1):
                d = ((x - cx) / (r + 0.5)) ** 2 + ((y - cy) / (r * 0.8 + 0.5)) ** 2
                if d <= 0.55 or (d <= 1.0 and rnd.random() < 0.55):
                    if Canvas.inside(x, y):
                        cells.append((x, y))
        canvas.paint(cells, color, claim=False)


def op_specks(canvas, rnd, op):
    color = resolve_color(op["color"], canvas.base)
    for _ in range(op["count"]):
        cells = place(canvas, rnd, rnd.choice(op["stamps"]))
        if cells:
            canvas.paint(cells, color)


def op_pebbles(canvas, rnd, op):
    fill = resolve_color(op["fill"], canvas.base)
    light = resolve_color(op["light"], canvas.base)
    shadow = resolve_color(op["shadow"], canvas.base)
    for _ in range(op["count"]):
        w, h = rnd.choice(op["size"])
        body = [(dx, dy) for dy in range(h) for dx in range(w)]
        under = [(dx, h) for dx in range(w)]
        cells = place(canvas, rnd, body + under)
        if not cells:
            continue
        stone, shade = cells[: len(body)], cells[len(body):]
        canvas.paint(stone, fill)
        canvas.paint(stone[:1], light)
        canvas.paint(shade, shadow)


HEADINGS = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]


def crack_walk(rnd, x, y, h, steps, avoid=frozenset()):
    cells = []
    for _ in range(steps):
        dx, dy = HEADINGS[(h + rnd.choice((-1, 0, 0, 1))) % 8]
        x, y = x + dx, y + dy
        if not Canvas.inside(x, y) or any((x + i, y + j) in avoid for i in (-1, 0, 1) for j in (-1, 0, 1)):
            break
        cells.append((x, y))
    return cells


def op_crack(canvas, rnd, op):
    color = resolve_color(op["color"], canvas.base)
    for _ in range(op["count"]):
        h = rnd.randrange(8)
        length = rnd.randint(*op["length"])
        hx, hy = HEADINGS[h]
        x = max(1, min(TILE - 2, TILE // 2 - hx * length // 2 + rnd.randint(-2, 2)))
        y = max(1, min(TILE - 2, TILE // 2 - hy * length // 2 + rnd.randint(-2, 2)))
        trunk = [(x, y)] + crack_walk(rnd, x, y, h, length)
        cells = list(trunk)
        for _ in range(rnd.randint(*op.get("branches", (0, 0)))):
            if len(trunk) < 5:
                break
            bx, by = rnd.choice(trunk[2:-2])
            avoid = {(cx, cy) for cx, cy in cells if max(abs(cx - bx), abs(cy - by)) > 2}
            cells += crack_walk(rnd, bx, by, (h + rnd.choice((-2, -1, 1, 2))) % 8, rnd.randint(*op["branch_length"]), avoid)
        canvas.paint(cells, color)


def op_rut(canvas, rnd, op):
    # Wheel ruts: per groove in `at`, a 2px band (`color`, then `soft` beside it) broken into
    # segments of `segment` px with `gap` px between, each segment free to sit 1px off the line
    # and tapered to the soft colour alone at its ends — worn grooves, never a ruler line.
    color = resolve_color(op["color"], canvas.base)
    soft = resolve_color(op["soft"], canvas.base)
    for at in op["at"]:
        pos = 1 + rnd.randint(0, 2)
        while pos < TILE - 1:
            length = rnd.randint(*op["segment"])
            shift = rnd.choice((0, 0, 0, -1, 1))
            run = [p for p in range(pos, min(pos + length, TILE - 1))]
            for n, along in enumerate(run):
                end = n == 0 or n == len(run) - 1
                across = at + shift
                cells = [(across + 1, along)] if end else [(across, along), (across + 1, along)]
                colors = [soft] if end else [color, soft]
                for (a, b), c in zip(cells, colors):
                    x, y = (a, b) if op["axis"] == "v" else (b, a)
                    if Canvas.inside(x, y):
                        canvas.paint([(x, y)], c)
            pos += length + rnd.randint(*op["gap"])


def op_slab(canvas, rnd, op):
    # A patched rectangle, its corners knocked off so it reads as laid asphalt, not a drawn box.
    color = resolve_color(op["color"], canvas.base)
    w, h = op["size"]
    x0 = rnd.randint(1, TILE - 1 - w)
    y0 = rnd.randint(1, TILE - 1 - h)
    corners = {(x0, y0), (x0 + w - 1, y0), (x0, y0 + h - 1), (x0 + w - 1, y0 + h - 1)}
    cells = [(x, y) for y in range(y0, y0 + h) for x in range(x0, x0 + w) if (x, y) not in corners]
    canvas.paint(cells, color, claim=False)


def op_stripe(canvas, rnd, op):
    # A painted line `width` px wide at row/column `at`, over `span` (inclusive) along the other
    # axis. It may run border to border (an edge line has to join its neighbour), so it is not
    # held to the margin; `wear` drops a hashed fraction of its pixels to `worn`, by position, so
    # neighbouring tiles wear the same way at their shared border.
    color = resolve_color(op["color"], canvas.base)
    worn = resolve_color(op["worn"], canvas.base) if op.get("worn") else None
    salt = salt_of(canvas.style, "stripe", op["axis"], op["at"])
    lo, hi = op["span"]
    for along in range(lo, hi + 1):
        for w in range(op["width"]):
            x, y = (op["at"] + w, along) if op["axis"] == "v" else (along, op["at"] + w)
            if pixel_hash(x, y, salt) < op.get("wear", 0):
                if worn:
                    canvas.paint([(x, y)], worn)
            else:
                canvas.paint([(x, y)], color)


def op_edgeline(canvas, rnd, op):
    # A painted line following the edge of `piece` at `inset` (from, to) px in from it — measured on
    # the shape itself, before the edge's jitter, so the paint runs true where the curb is chipped.
    # Worn by position, like `stripe`, so neighbours agree at their shared border.
    edge = STYLES[canvas.style]["edge"]
    color = resolve_color(op["color"], canvas.base)
    worn = resolve_color(op["worn"], canvas.base)
    salt = salt_of(canvas.style, "edgeline")
    lo, hi = op["inset"]
    for y in range(TILE):
        for x in range(TILE):
            if lo <= shape_distance(SHAPES[op["piece"]], edge, x + 0.5, y + 0.5) < hi:
                canvas.paint([(x, y)], worn if pixel_hash(x, y, salt) < op["wear"] else color)


def track_hit(path, px, py):
    """(offset off the centre line, distance along it, tie spacing, unit normal) for the nearest
    segment, or None. The offset is FORESHORTENED: measured with screen y stretched by
    RAIL["foreshorten"], so in the 3/4 view an E/W track is squashed top to bottom while a N/S one
    keeps its width, and a curve eases between the two."""
    k = RAIL["foreshorten"]
    best = None
    for seg in path:
        if seg[0] == "line":
            _, (x0, y0), (x1, y1), spacing = seg
            length = math.hypot(x1 - x0, y1 - y0)
            tx, ty = (x1 - x0) / length, (y1 - y0) / length
            along = (px - x0) * tx + (py - y0) * ty
            off = -(px - x0) * ty + (py - y0) * tx
            normal = (-ty, tx)
            if not 0 <= along <= length:
                continue
        else:
            _, (cx, cy), radius, ties = seg
            r = math.hypot(px - cx, py - cy)
            theta = math.atan2(py - cy, px - cx)
            # The quarter of the circle inside the tile: the one facing the tile centre.
            mid = math.atan2(TILE / 2 - cy, TILE / 2 - cx)
            delta = (theta - mid + math.pi) % (2 * math.pi) - math.pi
            if abs(delta) > math.pi / 4 + 1e-9:
                continue
            along = radius * (delta + math.pi / 4)
            off = r - radius
            normal = (math.cos(theta), math.sin(theta))
            spacing = radius * (math.pi / 2) / ties
        off *= math.hypot(normal[0], k * normal[1])
        if best is None or abs(off) < abs(best[0]):
            best = (off, along, spacing, normal)
    return best


def track_class(op, x, y):
    """What the track puts at tile pixel (x, y): "lit" / "face" (a rail's top, its south- or
    east-facing side), "tie", or None. Works a pixel off the tile too, for the shadow pass."""
    ox, oy = op.get("crop", (0, 0))
    # Several lines at once (a crossing, a switch): a rail on any of them beats a tie on any.
    found = None
    for path, ties in op.get("layers") or [(op["path"], True)]:
        hit = track_hit(path, ox + x + 0.5, oy + y + 0.5)
        if hit is None:
            continue
        off, along, spacing, (nx, ny) = hit
        g = RAIL["gauge"]
        if g <= abs(off) <= g + 2:
            # Split the 2px rail across its centre line; the half toward the viewer (screen down,
            # or right on a N/S rail) is the side face, the other the lit top.
            d = off - math.copysign(g + 1, off)
            side = d * ny if abs(ny) > 0.3 else d * nx
            return "face" if side >= 0 else "lit"
        phase = (along / spacing) % 1.0 * spacing - spacing / 2
        if ties and abs(off) <= RAIL["half"] and -RAIL["tie"] / 2 <= phase < RAIL["tie"] / 2:
            found = "tie"
    return found


def op_track(canvas, rnd, op):
    # The track stands proud of the ballast and is seen from the south, as everything in the 3/4
    # view is: rails show a lit top and a south (or east) face, a tie shows its south face, and
    # both throw a 1px shadow onto what lies just south of them. Nothing shows a north face.
    # `crop` is where this tile sits in the path's coordinates, for a piece that carries only the
    # rail ends of a line running through its neighbour.
    track = STYLES[canvas.style]["track"]
    colors = {k: resolve_color(v, canvas.base) for k, v in track.items()}
    cls = {(x, y): track_class(op, x, y) for y in range(-1, TILE + 1) for x in range(TILE)}
    for y in range(TILE):
        for x in range(TILE):
            here, above, below = cls[(x, y)], cls[(x, y - 1)], cls[(x, y + 1)]
            if here in ("lit", "face"):
                canvas.paint([(x, y)], colors["rail" if here == "lit" else "rail_dark"])
            elif here == "tie":
                if above in ("lit", "face"):
                    canvas.paint([(x, y)], colors["tie_shadow"])
                else:
                    canvas.paint([(x, y)], colors["tie_dark" if below is None else "tie"])
            elif above is not None:
                canvas.paint([(x, y)], colors["shadow"])


OPS = {"blotch": op_blotch, "specks": op_specks, "pebbles": op_pebbles, "crack": op_crack, "rut": op_rut,
       "slab": op_slab, "stripe": op_stripe, "edgeline": op_edgeline, "track": op_track}


def draw_overlay(style_name: str, key: str, ops) -> Image.Image:
    rnd = random.Random(f"{style_name}:{key}")
    canvas = Canvas(hex_to_rgb(STYLES[style_name]["color"]), style_name)
    for op in ops:
        OPS[op["op"]](canvas, rnd, op)
    return canvas.image


def draw_variant_strip(style_name: str) -> Image.Image:
    strip = Image.new("RGBA", (TILE * VARIANT_COUNT, TILE), (0, 0, 0, 0))
    for k, ops in enumerate(VARIANTS[style_name]):
        strip.alpha_composite(draw_overlay(style_name, k, ops), (k * TILE, 0))
    return strip


def variant_strip_path(style_name: str) -> Path:
    return VARIANTS_DIR / f"{style_name}-variants.png"


# --- sheets ------------------------------------------------------------------


def sheet_layout(style_name: str) -> list[list]:
    """The sheet's rows of piece names (None = empty slot), variants included as VARIANT_<k>."""
    style = STYLES[style_name]
    rows = [list(r) for r in BASE_PIECES]
    rows.append([f"VARIANT_{k + 1}" for k in range(VARIANT_COUNT)] + [None])
    if style["extended"]:
        rows += [list(r) for r in EXTENDED_PIECES]
        extras = list(style.get("extras", {}))
        for i in range(0, len(extras), COLS):
            rows.append((extras[i:i + COLS] + [None] * COLS)[:COLS])
    return rows


def build_sheet(style_name: str, strip: Image.Image) -> tuple[Image.Image, dict]:
    """The sheet and {piece name: tile image} for every piece on it."""
    style = STYLES[style_name]
    rows = sheet_layout(style_name)
    tiles = {}
    for name in [p for r in rows for p in r if p and p in SHAPES]:
        tiles[name] = render_piece(style_name, name)
    for k in range(VARIANT_COUNT):
        tile = tiles["CENTER"].copy()
        tile.alpha_composite(strip.crop((k * TILE, 0, (k + 1) * TILE, TILE)))
        tiles[f"VARIANT_{k + 1}"] = tile
    for name, extra in style.get("extras", {}).items():
        tile = tiles[extra["on"]].copy()
        overlay = draw_overlay(style_name, name, extra["ops"])
        # Only where the base is opaque, so a rail end never paints onto the grass.
        alpha = tile.getchannel("A")
        overlay.putalpha(Image.composite(overlay.getchannel("A"), alpha, alpha))
        tile.alpha_composite(overlay)
        tiles[name] = tile
    sheet = Image.new("RGBA", (COLS * TILE, len(rows) * TILE), (0, 0, 0, 0))
    for r, row in enumerate(rows):
        for c, name in enumerate(row):
            if name:
                sheet.paste(tiles[name], (c * TILE, r * TILE))
    return sheet, tiles


def tiles_from_sheet(sheet: Image.Image, rows) -> dict:
    return {name: sheet.crop((c * TILE, r * TILE, (c + 1) * TILE, (r + 1) * TILE))
            for r, row in enumerate(rows) for c, name in enumerate(row) if name}


def check_seams(style_name: str) -> list[str]:
    """Every border of every piece must be all material, all grass, or split exactly on the pin —
    then any two pieces the autotiler can put side by side meet with no step. Returns problems."""
    allowed = [[True] * TILE, [False] * TILE, [i < PIN for i in range(TILE)], [i >= PIN for i in range(TILE)]]
    problems = []
    for name in [p for r in sheet_layout(style_name) for p in r if p and p in SHAPES]:
        mask = piece_mask(style_name, name)
        borders = {
            "N": [mask[(i, 0)] for i in range(TILE)], "S": [mask[(i, TILE - 1)] for i in range(TILE)],
            "W": [mask[(0, i)] for i in range(TILE)], "E": [mask[(TILE - 1, i)] for i in range(TILE)],
        }
        problems += [f"{style_name}: {name} {side} border" for side, run in borders.items() if run not in allowed]
    return problems


# --- preview -------------------------------------------------------------------

# A sample layout, in cells: a 45° road from the top edge to the left edge, a N/S road crossing an
# E/W one, a branch off it east (a T) that turns south at the right into the E/W road (two L turns). It is laid out PREVIEW_PAD cells past the
# frame on every side, so each run carries on out of view rather than ending at it.
PREVIEW_W, PREVIEW_H = 18, 12
PREVIEW_PAD = 3


def preview_cells(narrow: bool = False):
    # Roads are 3 cells wide (5 on the diagonal, which is as wide across); a footpath is 2 (4).
    lo = 1 if narrow else 0
    diag = (3, 6) if narrow else (2, 6)
    cells = set()
    for y in range(-PREVIEW_PAD, PREVIEW_H + PREVIEW_PAD):
        for x in range(-PREVIEW_PAD, PREVIEW_W + PREVIEW_PAD):
            if diag[0] <= x + y <= diag[1]:
                cells.add((x, y))
            if 9 + lo <= x <= 11 or (8 + lo <= y <= 10 and x <= 16) or (14 + lo <= x <= 16 and 3 <= y <= 10) \
                    or (3 + lo <= y <= 5 and 9 <= x <= 16):
                cells.add((x, y))
    return cells


CARDINAL = {
    (1, 1, 1, 1): "CENTER", (0, 1, 1, 1): "EDGE_N", (1, 0, 1, 1): "EDGE_E", (1, 1, 0, 1): "EDGE_S", (1, 1, 1, 0): "EDGE_W",
    (0, 0, 1, 1): "CORNER_NE", (0, 1, 1, 0): "CORNER_NW", (1, 0, 0, 1): "CORNER_SE", (1, 1, 0, 0): "CORNER_SW",
}


def autotile(cells, extended: bool):
    """{cell: piece} the way the retired v1 map generator's pickOverlayTile picks, plus — on an extended
    sheet — the 45° chamfers where a corner is one step of a diagonal staircase."""
    same = lambda x, y: not in_layout(x, y) or (x, y) in cells
    out = {}
    for (x, y) in cells:
        key = (same(x, y - 1), same(x + 1, y), same(x, y + 1), same(x - 1, y))
        piece = CARDINAL.get(tuple(int(k) for k in key))
        if piece is None:
            piece = "EDGE_W" if not key[3] else "EDGE_N" if not key[0] else "EDGE_E" if not key[1] else "EDGE_S"
        elif piece == "CENTER":
            open_ = [k for k, dx, dy in (("NW", -1, -1), ("NE", 1, -1), ("SW", -1, 1), ("SE", 1, 1)) if not same(x + dx, y + dy)]
            if len(open_) == 1:
                piece = f"INNER_{open_[0]}"
            elif set(open_) == {"NE", "SW"}:
                piece = "BACK_SLASH"
            elif set(open_) == {"NW", "SE"}:
                piece = "FORWARD_SLASH"
            elif open_:
                piece = f"INNER_{open_[0]}"
        if extended:
            piece = chamfer(piece, x, y, same)
        out[(x, y)] = piece
    return out


def chamfer(piece, x, y, same):
    # An outer corner whose diagonal neighbours carry the staircase on, or an inner corner whose
    # neighbour on either side is such a corner, is cut at 45° instead of rounded. Both keep the
    # same border pins, so a chamfered piece sits beside a rounded one with no step.
    step = {"NW": ((1, -1), (-1, 1)), "NE": ((-1, -1), (1, 1)), "SW": ((-1, -1), (1, 1)), "SE": ((1, -1), (-1, 1))}
    if piece.startswith("CORNER_"):
        c = piece[-2:]
        if any(same(x + dx, y + dy) for dx, dy in step[c]):
            return f"CHAMFER_{c}"
    away = {"NW": ((0, -2), (-2, 0)), "NE": ((0, -2), (2, 0)), "SW": ((0, 2), (-2, 0)), "SE": ((0, 2), (2, 0))}
    if piece.startswith("INNER_"):
        c = piece[-2:]
        if any(not same(x + dx, y + dy) for dx, dy in away[c]):
            return f"CHAMFER_INNER_{c}"
    if piece in ("BACK_SLASH", "FORWARD_SLASH"):
        corners = ("NE", "SW") if piece == "BACK_SLASH" else ("NW", "SE")
        if all(any(not same(x + dx, y + dy) for dx, dy in away[c]) for c in corners):
            return f"CHAMFER_{piece}"
    return piece


def in_layout(x, y):
    return -PREVIEW_PAD <= x < PREVIEW_W + PREVIEW_PAD and -PREVIEW_PAD <= y < PREVIEW_H + PREVIEW_PAD


def run_length(cells, x, y, dx, dy):
    n = 1
    for sign in (1, -1):
        cx, cy = x + sign * dx, y + sign * dy
        while (cx, cy) in cells or not in_layout(cx, cy):
            n += 1
            cx, cy = cx + sign * dx, cy + sign * dy
            if n > 40:
                break
    return n


def heading(cells, x, y):
    """'ns', 'ew' or None (a junction): the axis the road runs along through this cell — the one
    whose same-material run is clearly longer. What the map generator does for directional ruts."""
    ns, ew = run_length(cells, x, y, 0, 1), run_length(cells, x, y, 1, 0)
    if ns >= 2 * ew:
        return "ns"
    if ew >= 2 * ns:
        return "ew"
    return None


WEIGHTS = [0.20, 0.30, 0.166, 0.20, 0.134]


def pick_variant(x, y, salt):
    """0 = plain, 1-4 = a variant, by CONFIG.groundVariants.weights."""
    roll = pixel_hash(x, y, salt) * sum(WEIGHTS)
    pick = 0
    while pick < len(WEIGHTS) - 1 and roll >= WEIGHTS[pick]:
        roll -= WEIGHTS[pick]
        pick += 1
    return pick


def dress(style_name, pieces, cells, directional):
    """Swap centres for variants and, per style, track / lane-marking / alternate-edge pieces — the
    same rules, in the same order, as the retired v1 map generator's `dressPathSheets` (lib/path-dressing.mjs)."""
    style = STYLES[style_name]
    extras = style.get("extras", {})
    out = dict(pieces)
    if "TRACK_NS" in extras:
        out.update(lay_track(pieces))
    for (x, y), piece in pieces.items():
        if out[(x, y)] != piece:
            continue
        h = heading(cells, x, y)
        if piece == "CENTER":
            if "LANE_DASH_NS" in extras and h and centre_line(pieces, x, y, h):
                out[(x, y)] = "LANE_DASH_NS" if h == "ns" else "LANE_DASH_EW"
                continue
            k = pick_variant(x, y, salt_of(style_name, "variants"))
            if directional and k in (1, 2):
                # As the map generator does (CONFIG.groundVariants.headings): a rut roll lays the
                # rut along the road, or nothing at a junction.
                k = {"ns": 1, "ew": 2}.get(h, 0)
            if k:
                out[(x, y)] = f"VARIANT_{k}"
        elif f"{piece}_LINED" in extras:
            out[(x, y)] = f"{piece}_LINED"
        elif f"{piece}_ALT" in SHAPES and style["extended"] and pixel_hash(x, y, 77) < 0.5:
            out[(x, y)] = piece + "_ALT"
    return out


def centre_line(pieces, x, y, h):
    # The middle of a 3-wide road: edges either side across the heading.
    a, b = ((x - 1, y), (x + 1, y)) if h == "ns" else ((x, y - 1), (x, y + 1))
    return pieces.get(a, "CENTER") != "CENTER" and pieces.get(b, "CENTER") != "CENTER"


STEP = {"N": (0, -1), "S": (0, 1), "W": (-1, 0), "E": (1, 0)}
LINKS = {"NS": "TRACK_NS", "EW": "TRACK_EW", "NSEW": "TRACK_CROSS", "N": "TRACK_NS", "S": "TRACK_NS",
         "E": "TRACK_EW", "W": "TRACK_EW", "NE": "TRACK_NE", "NW": "TRACK_NW", "SE": "TRACK_SE", "SW": "TRACK_SW",
         "NSE": "TRACK_SWITCH_E", "NSW": "TRACK_SWITCH_W", "NEW": "TRACK_SWITCH_N", "SEW": "TRACK_SWITCH_S"}


def lay_track(pieces):
    """{cell: track piece} along a rail bed: the track runs through its CENTER cells, each linked to
    the centre cells beside it (`LINKS`). A turn whose two arms run straight on, round the bed's
    inner corner, sweeps the 2x2 wide turn instead; a centre with only diagonal centres beside it
    is 45° track, and the inner chamfers beside that take its rail ends."""
    centre = lambda c: pieces.get(c) == "CENTER"
    out = {}
    for (x, y), piece in pieces.items():
        if piece != "CENTER":
            continue
        links = "".join(d for d in "NSEW" if centre((x + STEP[d][0], y + STEP[d][1])))
        if links:
            out[(x, y)] = LINKS[links]
        elif centre((x + 1, y - 1)) or centre((x - 1, y + 1)):
            out[(x, y)] = "TRACK_FWD"
        elif centre((x - 1, y - 1)) or centre((x + 1, y + 1)):
            out[(x, y)] = "TRACK_BACK"
    for (x, y), track in list(out.items()):
        turn = track[len("TRACK_"):]
        if turn not in WIDE_TURNS:
            continue
        a, b = turn
        cell = {k: (x + dx // TILE, y + dy // TILE) for k, (dx, dy) in WIDE_TURNS[turn]["cells"].items()}
        straight = {"N": "TRACK_NS", "S": "TRACK_NS", "E": "TRACK_EW", "W": "TRACK_EW"}
        if out.get(cell[a]) == straight[a] and out.get(cell[b]) == straight[b] and pieces.get(cell["D"]) == f"INNER_{turn}":
            for k, c in cell.items():
                out[c] = f"TRACK_WIDE_{turn}_{k}"
    # 45° rail ends: an inner chamfer beside 45° track, on the side its notch faces away from.
    fills = {"NW": ("FWD", [(1, 0), (0, 1)]), "SE": ("FWD", [(-1, 0), (0, -1)]),
             "NE": ("BACK", [(-1, 0), (0, 1)]), "SW": ("BACK", [(1, 0), (0, -1)])}
    for (x, y), piece in pieces.items():
        if piece.startswith("CHAMFER_INNER_"):
            c = piece[-2:]
            diag, beside = fills[c]
            if any(out.get((x + dx, y + dy)) == f"TRACK_{diag}" for dx, dy in beside):
                out[(x, y)] = f"TRACK_{diag}_{c}"
    return out


def ground_tiles():
    """The real grass centre and its four variants, from the shipped sheet."""
    sheet = Image.open(ground_sheet("grass")).convert("RGBA")
    return [sheet.crop((TILE, TILE, 2 * TILE, 2 * TILE))] + [sheet.crop((k * TILE, 3 * TILE, (k + 1) * TILE, 4 * TILE)) for k in range(4)]


def render_layout(tiles, pieces) -> Image.Image:
    grass = ground_tiles()
    img = Image.new("RGBA", (PREVIEW_W * TILE, PREVIEW_H * TILE))
    for y in range(PREVIEW_H):
        for x in range(PREVIEW_W):
            img.paste(grass[pick_variant(x, y, 8800)], (x * TILE, y * TILE))
    for (x, y), piece in pieces.items():
        if 0 <= x < PREVIEW_W and 0 <= y < PREVIEW_H:
            img.alpha_composite(tiles[piece], (x * TILE, y * TILE))
    return img


SCALE = 4
PAD = 24
INK = (226, 222, 210, 255)
PAPER = (30, 30, 34, 255)


def font(size):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def checker(w, h):
    img = Image.new("RGBA", (w, h), (52, 52, 58, 255))
    d = ImageDraw.Draw(img)
    for y in range(0, h, 8):
        for x in range(0, w, 8):
            if (x // 8 + y // 8) % 2:
                d.rectangle((x, y, x + 7, y + 7), fill=(64, 64, 70, 255))
    return img


def big(img):
    return img.resize((img.width * SCALE, img.height * SCALE), Image.NEAREST)


def panel(title, items) -> Image.Image:
    """A labelled row: (caption, image at 1x) items side by side, each scaled up."""
    head, cap = font(28), font(18)
    scaled = [(c, big(i)) for c, i in items]
    w = PAD + sum(i.width + PAD for _, i in scaled)
    h = PAD + 40 + 28 + max(i.height for _, i in scaled) + PAD
    out = Image.new("RGBA", (w, h), PAPER)
    d = ImageDraw.Draw(out)
    d.text((PAD, PAD), title, font=head, fill=INK)
    x = PAD
    for caption, image in scaled:
        d.text((x, PAD + 40), caption, font=cap, fill=(170, 166, 156, 255))
        bg = checker(image.width, image.height)
        bg.alpha_composite(image)
        out.paste(bg, (x, PAD + 68))
        x += image.width + PAD
    return out


def write_preview(built) -> Path:
    panels = []
    for name, (sheet, tiles) in built.items():
        style = STYLES[name]
        narrow = name == "dirt-path"
        cells = preview_cells(narrow)
        pieces = dress(name, autotile(cells, style["extended"]), cells, directional=name == "dirt-road")
        items = [("sheet", sheet), ("sample layout over grass", render_layout(tiles, pieces))]
        title = f"{name}  -  {'IMPORTED (ships as ' + name + '.png)' if style['imported'] else 'staged in output/, not imported'}"
        if name == "dirt-road" and BEFORE.exists():
            old = Image.open(BEFORE).convert("RGBA")
            old_tiles = tiles_from_sheet(old, sheet_layout(name))
            old_pieces = dress(name, autotile(cells, False), cells, directional=False)
            items = [("before: sheet", old), ("before: layout (variants at random)", render_layout(old_tiles, old_pieces)),
                     ("after: sheet", sheet), ("after: layout (ruts follow the heading)", render_layout(tiles, pieces))]
            title = f"dirt-road  -  before / after (ships as dirt-road.png, same 5x4 gid layout)"
        panels.append(panel(title, items))
    w = max(p.width for p in panels)
    out = Image.new("RGBA", (w, sum(p.height for p in panels)), PAPER)
    y = 0
    for p in panels:
        out.paste(p, (0, y))
        y += p.height
    path = STAGING_DIR / "preview.png"
    out.save(path)
    return path


# --- main --------------------------------------------------------------------------


def write_registry(name: str, rows) -> None:
    """Sets an extended sheet's `rows` and `pieces` (its piece names in gid order, null for an empty
    slot) on its tilesets.json entry. The map generator reads `pieces` to find a piece's gid, so the
    sheet layout lives here alone. Fails if the sheet would outgrow its `GID_BLOCK`."""
    registry = json.loads(REGISTRY.read_text())
    pieces = [p for row in rows for p in row]
    if len(pieces) > GID_BLOCK:
        sys.exit(f"{name}: {len(pieces)} tiles outgrow its {GID_BLOCK}-gid block")
    for entry in registry["tilesets"]:
        if entry["name"] == name:
            entry["rows"] = len(rows)
            entry["pieces"] = pieces
    REGISTRY.write_text(json.dumps(registry, indent=2) + "\n")


def preview_only(names: list[str], redraw: bool) -> None:
    """--preview-only: each named sheet at 4x into output/preview-only/; variants/ and content/art-v2 untouched."""
    out = STAGING_DIR / "preview-only"
    out.mkdir(parents=True, exist_ok=True)
    for name in names:
        strip_path = variant_strip_path(name)
        strip = (Image.open(strip_path).convert("RGBA") if strip_path.exists() and not redraw
                 else draw_variant_strip(name))
        sheet, _ = build_sheet(name, strip)
        path = out / f"{OUTPUT_PREFIX}{name}.png"
        sheet.resize((sheet.width * 4, sheet.height * 4), Image.NEAREST).save(path)
        print(f"preview: {path}")


def main(argv: list[str]) -> None:
    redraw = "--redraw-variants" in argv
    staged = "--out" in argv
    preview = "--preview" in argv
    only = {a for a in argv if not a.startswith("--")}
    unknown = only - set(STYLES)
    if unknown:
        sys.exit(f"unknown style(s): {', '.join(sorted(unknown))}")
    if "--preview-only" in argv:
        preview_only(sorted(only) or [next(iter(STYLES))], redraw)
        return
    VARIANTS_DIR.mkdir(parents=True, exist_ok=True)
    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    registered = {e["name"] for e in json.loads(REGISTRY.read_text())["tilesets"]}

    built = {}
    for name, style in STYLES.items():
        if style["imported"] and name not in registered:
            sys.exit(f"{name}: marked imported but has no tilesets.json entry")
        if not style["imported"] and name in registered:
            sys.exit(f"{name}: has a tilesets.json entry but is not marked imported")
        strip_path = variant_strip_path(name)
        extra = ""
        if not strip_path.exists() or (redraw and (not only or name in only)):
            draw_variant_strip(name).save(strip_path)
            extra = f" (drew {strip_path.relative_to(HERE)})"
        strip = Image.open(strip_path).convert("RGBA")
        sheet, tiles = build_sheet(name, strip)
        built[name] = (sheet, tiles)
        if only and name not in only:
            continue
        for problem in check_seams(name):
            print(f"  SEAM {problem}")
        if staged:
            path = STAGING_DIR / f"{OUTPUT_PREFIX}{name}.png"
        elif style["imported"]:
            path = ground_sheet(name)
        else:
            print(f"{name}: not imported (no tilesets.json entry) — skipped; build with --out")
            continue
        sheet.save(path)
        if not staged and style["extended"]:
            write_registry(name, sheet_layout(name))
        print(f"{path.relative_to(ROOT)}: {sheet.width // TILE}x{sheet.height // TILE} tiles{extra}")

    if preview:
        print(f"{write_preview(built).relative_to(ROOT)}")


if __name__ == "__main__":
    main(sys.argv[1:])
