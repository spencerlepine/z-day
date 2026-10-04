#!/usr/bin/env python3
"""Recolor the grayscale ground-tile template into one tileset PNG per terrain, and add a row of
textured variants of each terrain's full centre tile.

The template uses three grays. The flat base gray (SOURCE_COLOR) becomes the terrain
color, the mid gray (MID_SOURCE_COLOR) becomes a darker shade of it, and the darkest
gray (the drop shadow / outline) is left untouched. That gives rows 0-2 — the 15-tile
edge sheet — and every tile of it, centre included, stays a single flat color.

Row 3 is the centre tile four more times, each with a VARIANT drawn over it: darker patches,
pebbles, blades, needles. The map generator picks plain-or-variant per tile at build time
(`CONFIG.groundVariants` in tools/seed-map-generator/generate-maps.mjs), so a field of one material
stops reading as a repeated stamp. Edges and corners never get a variant.

The variant art is its own stand-alone sheet per terrain, `variants/<name>-variants.png`: a
transparent 64x16 strip of four 16x16 overlays, composited over the plain centre. It is drawn
procedurally from `VARIANTS` below ONLY when the file is missing (or with --redraw-variants),
so a hand-edited strip is never overwritten — tweak the PNG, rerun, and the sheet picks it up.

A variant may be ANIMATED (`{"frames": n, "ops": [...]}` rather than a plain op list — water's
#3 and #4 are). Its frames get a second stand-alone strip, `variants/<name>-frames.png`, one row
per animated variant and one 16x16 overlay per frame; frame 0 is also what goes in row 3, so a
map only ever stores that one gid. The composited frames ship as `16x16-<name>-frames.png`, and
the tool writes the sheet's `animations` block into tilesets.json (gid -> frame indices), which
is what TilesetSystem / TileCullingSystem play at runtime. The frames strip wins over the
variants strip for an animated variant's slot.

Usage:
    python3 generate-ground-tiles.py                     build every sheet (writes into OUTPUT_DIR)
    python3 generate-ground-tiles.py --redraw-variants   redraw every variants/*.png from VARIANTS first
    python3 generate-ground-tiles.py --redraw-variants sand grass   ...only those terrains
    python3 generate-ground-tiles.py --out mud           stage a new terrain in output/ (see below)

Indoor floors (the shared house set) add three things: a PATTERN (planks, checker, tile grid) laid
over every pixel of the terrain colour, RECTS terrains (rugs) built with straight edges instead of
the ragged template, and DECALS sheets — transparent single-cell overlays (stains, debris) whose
names land in tilesets.json as `decals`. See PATTERNS / RECTS / DECALS below.

A terrain in REPLACEMENTS that has no tilesets.json entry yet is NOT IMPORTED: a normal run skips
it, so no unreferenced PNG lands in src/assets (assetUsage.test.ts would fail). `--out` builds such
terrains (all of them, or only those named) into STAGING_DIR instead — sheet, variant strips and an
`<name>-animations.json` with sheet-local tile indices — and leaves variants/ and tilesets.json
untouched. Importing = register the sheet in tilesets.json, move the strips into variants/, rerun.
"""

import json
import random
import sys
from pathlib import Path

from PIL import Image

# --- configuration -------------------------------------------------------

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE / "template-grayscale-16x16.png"
VARIANTS_DIR = HERE / "variants"
OUTPUT_DIR = HERE.parent.parent / "src/assets/sprites/tiles/ground"
STAGING_DIR = HERE / "output"

# The flat gray in the template that becomes the terrain color.
SOURCE_COLOR = "#96a2b3"

# The mid gray in the template (the inner shading). Becomes a darker shade of the
# terrain color. The darkest gray (#1f1f29) is the drop shadow and is never touched.
MID_SOURCE_COLOR = "#596070"

# How much darker the mid tone is than the terrain color. 1.0 = same, 0.0 = black.
MID_DARKEN = 0.7

# How far a pixel may differ from SOURCE_COLOR and still be recolored.
# 0 = exact match only. Keep low so shadows/outlines are preserved.
TOLERANCE = 8

# terrain name -> replacement color. Output file is "16x16-<name>.png".
REPLACEMENTS = {
    "dirt": "#453b2e",
    "sand": "#a8946a",
    "water": "#4b616c",
    "gravel": "#7e7b79",
    "grass": "#445e4e",
    "forest-floor": "#4a4530",
    "metal-grate": "#575e63",
    "concrete-floor": "#6e6a64",
    "bog": "#3b3828",
    "swamp-water": "#3b4334",
    "dead-grass": "#554e38",
    "sidewalk": "#888b8a",
    "rock": "#66676a",
    "snow": "#c9d0d6",
    "ash": "#4a4644",
    # Indoor floors — the shared house set (`CONFIG.floorSets` in tools/seed-map-generator).
    "wood-plank": "#76593d",
    "carpet-beige": "#a2937a",
    "linoleum": "#b3ab92",
    "bath-tile": "#bfc6c8",
    "rug-red": "#74372f",
    "rug-blue": "#3d5069",
    "floor-stains": "#4a3c2c",
    # Earthen indoor floors — cellars, sheds, barns (`CONFIG.floorSets.cellar`).
    "packed-dirt": "#5a4a38",
    "floor-litter": "#4a3c2c",
}
# Grayscale (fully desaturated) equivalents using luminance (0.299r+0.587g+0.114b):
# REPLACEMENTS = {
#     "dirt": "#596070",
#     "water": "#557C99",
#     "gravel": "#96a2b3",
#     "grass": "#eaf0d8",
# }

OUTPUT_PREFIX = "16x16-"
TILE = 16
REGISTRY = OUTPUT_DIR / "tilesets.json"
# Seconds each animation frame is held. Slow on purpose: the water should drift, not flicker.
FRAME_DURATION = 0.4
# The template's centre tile — the one fully opaque tile, and the base every variant is drawn on.
CENTER = (1, 1)
VARIANT_COUNT = 4

# The variant art, per terrain: four lists of drawing ops, one per variant, painted in order
# onto a transparent 16x16 canvas. Every color is either a hex string or a shade of the terrain's
# own color — ("shade", k) multiplies it by k, ("mix", hex, t) moves it t of the way toward hex —
# so the art follows the terrain if its REPLACEMENTS color is retuned. Keep the shades close to
# 1.0: these are texture, not objects.
#
# Ops (all deterministic — each variant draws from its own seeded random stream):
#   blotch  — `count` irregular patches, `radius` (min, max) pixels, of one color
#   specks  — `count` stamps, each a random pick from `stamps` (lists of (dx, dy) offsets)
#   pebbles — `count` stones of `size` (w, h) choices: `fill`, a `light` top-left pixel and a
#             `shadow` row beneath
#   hashed  — the old forest-floor detail pass: a stamp wherever a pixel hash of the SHEET
#             position falls under `chance`; kept so forest-floor variant #1 is its original art
#   seam    — a straight 1-px line in `color` across the tile (`axis` "h" or "v"), at a random
#             row/column in `at`; optional `light` draws a highlight line just below/right of it
#   lattice — a regular grid of `stamp` in `color`, every `spacing` (sx, sy) px from `offset`
#             (ox, oy); optional `chance` keeps only that fraction (grate holes, bolt rows)
#   crack   — `count` jagged 1-px hairlines in `color`: a walk of `length` (min, max) steps that
#             wanders ±1 px off a random 8-way heading, forking `branches` (min, max) shorter
#             side-walks of `branch_length` off a random point of the trunk
#   ripples — (animated) `count` short horizontal dashes in `color`, swaying `drift` pixels per
#             frame along their row and back again (0, 1, 2, 1 for four frames) — a triangle wave,
#             so the loop has no jump where the last frame meets the first
#   twinkle — (animated) `count` glints that step through `levels` (shades) one frame apart,
#             each starting at its own point in the cycle, so they brighten and fade in turn
#
# Everything keeps a 1-pixel margin off the tile's edge, so a variant beside a plain tile never
# shows a feature cut off by the seam.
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

VARIANTS = {
    # The plain centre is the flat bar/plate colour; the grate's holes live in the variants. The
    # holes are a 4-px lattice (2x2 hole, 2-px bar), which divides 16, so neighbouring grate
    # variants line up into one continuous grid.
    "metal-grate": [
        # 1 — clean grate: dark 2x2 holes, a deeper far lip, a lit bar edge beneath each
        [
            {"op": "lattice", "color": ("shade", 0.42), "stamp": DASH_H, "spacing": (4, 4), "offset": (1, 1)},
            {"op": "lattice", "color": ("shade", 0.56), "stamp": DASH_H, "spacing": (4, 4), "offset": (1, 2)},
            {"op": "lattice", "color": ("shade", 1.16), "stamp": DASH_H, "spacing": (4, 4), "offset": (1, 3)},
        ],
        # 2 — rusted grate: rust bloom on the bars, a few holes rusted shut
        [
            {"op": "blotch", "color": ("mix", "#6e4a33", 0.7), "count": 2, "radius": (3, 4)},
            {"op": "lattice", "color": ("mix", "#5a3c2a", 0.5), "stamp": [(0, 0), (1, 0), (0, 1), (1, 1)],
             "spacing": (4, 4), "offset": (1, 1), "chance": 0.2},
            {"op": "lattice", "color": ("shade", 0.42), "stamp": DASH_H, "spacing": (4, 4), "offset": (1, 1)},
            {"op": "lattice", "color": ("shade", 0.56), "stamp": DASH_H, "spacing": (4, 4), "offset": (1, 2)},
        ],
        # 3 — grime: the grate with a patch of dark sludge pooled over it
        [
            {"op": "lattice", "color": ("shade", 0.42), "stamp": DASH_H, "spacing": (4, 4), "offset": (1, 1)},
            {"op": "lattice", "color": ("shade", 0.56), "stamp": DASH_H, "spacing": (4, 4), "offset": (1, 2)},
            {"op": "blotch", "color": ("mix", "#3a3d2c", 0.7), "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": ("mix", "#4a4d36", 0.6), "count": 1, "radius": (1, 2)},
        ],
        # 4 — welded plate: a solid panel, one weld seam, bolt rows top and bottom
        [
            {"op": "seam", "color": ("shade", 0.70), "light": ("shade", 1.10), "axis": "h", "at": (7, 8)},
            {"op": "lattice", "color": ("shade", 1.28), "stamp": DOT, "spacing": (4, 16), "offset": (2, 2)},
            {"op": "lattice", "color": ("shade", 0.58), "stamp": DOT, "spacing": (4, 16), "offset": (2, 3)},
            {"op": "lattice", "color": ("shade", 1.28), "stamp": DOT, "spacing": (4, 16), "offset": (2, 12)},
            {"op": "lattice", "color": ("shade", 0.58), "stamp": DOT, "spacing": (4, 16), "offset": (2, 13)},
            {"op": "specks", "color": ("mix", "#6e4a33", 0.4), "count": 2, "stamps": [DOT, DASH_H]},
        ],
    ],
    "concrete-floor": [
        # 1 — a long branching hairline crack
        [
            {"op": "specks", "color": ("shade", 0.92), "count": 4, "stamps": [DOT]},
            {"op": "crack", "color": ("shade", 0.72), "count": 1, "length": (12, 14),
             "branches": (2, 3), "branch_length": (2, 4)},
        ],
        # 2 — a shorter crack, forked once, in a faint grimy patch
        [
            {"op": "blotch", "color": ("shade", 0.94), "count": 1, "radius": (3, 4)},
            {"op": "crack", "color": ("shade", 0.74), "count": 1, "length": (8, 10),
             "branches": (1, 2), "branch_length": (3, 4)},
            {"op": "specks", "color": ("shade", 1.07), "count": 3, "stamps": [DOT]},
        ],
        # 3 — an oil / grime stain
        [
            {"op": "blotch", "color": ("mix", "#3e3a36", 0.30), "count": 1, "radius": (4, 5)},
            {"op": "blotch", "color": ("mix", "#3e3a36", 0.50), "count": 1, "radius": (2, 2)},
            {"op": "specks", "color": ("shade", 0.88), "count": 2, "stamps": [DOT]},
        ],
        # 4 — chipped spalls and loose debris
        [
            {"op": "specks", "color": ("shade", 0.80), "count": 3, "stamps": [CROSS, [(0, 0), (1, 0), (1, 1)], DASH_H]},
            {"op": "specks", "color": ("shade", 0.86), "count": 5, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 1.09), "count": 4, "stamps": [DOT]},
        ],
    ],
    "bog": [
        # 1 — wet sheen: dark standing puddles with a pale glint
        [
            {"op": "blotch", "color": ("mix", "#343f34", 0.6), "count": 2, "radius": (1, 3)},
            {"op": "specks", "color": ("mix", "#6a7468", 0.35), "count": 2, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 0.86), "count": 3, "stamps": [DOT]},
        ],
        # 2 — moss specks: greener flecks and tufts in the muck
        [
            {"op": "blotch", "color": ("mix", "#4a5232", 0.35), "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": ("mix", "#56603a", 0.55), "count": 5, "stamps": [DOT, DASH_H, CROSS]},
            {"op": "specks", "color": ("shade", 0.85), "count": 3, "stamps": [DOT]},
        ],
        # 3 — rotting reed bits: broken ochre stalks lying in the mud
        [
            {"op": "specks", "color": ("mix", "#6b5f3a", 0.45), "count": 4, "stamps": [DIAG, ANTI, DASH_H, DASH_V]},
            {"op": "specks", "color": ("shade", 0.80), "count": 3, "stamps": [DIAG, DOT]},
        ],
        # 4 — ANIMATED: a bubbling spot, bubbles swelling and popping in a dark wet patch
        {"frames": 4, "ops": [
            {"op": "blotch", "color": ("shade", 0.82), "count": 1, "radius": (2, 3)},
            {"op": "twinkle", "count": 3, "levels": [None, ("mix", "#6e7460", 0.45), ("mix", "#82866e", 0.6), ("mix", "#6e7460", 0.3)],
             "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 0.88), "count": 2, "stamps": [DOT]},
        ]},
    ],
    "swamp-water": [
        # 1 — subtle: faint static scum streaks
        [
            {"op": "specks", "color": ("mix", "#5a6440", 0.35), "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
            {"op": "specks", "color": ("shade", 0.90), "count": 3, "stamps": [DASH_H]},
        ],
        # 2 — algae / lily scum: a raft of greener scum with dark gaps
        [
            {"op": "blotch", "color": ("mix", "#566238", 0.45), "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": ("mix", "#6a7444", 0.45), "count": 3, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 0.86), "count": 2, "stamps": [DOT]},
        ],
        # 3 — ANIMATED: scum streaks drifting slowly over the murk
        {"frames": 4, "ops": [
            {"op": "ripples", "color": ("mix", "#5e6842", 0.4), "count": 3, "length": (2, 4), "drift": 1},
            {"op": "ripples", "color": ("shade", 0.88), "count": 2, "length": (2, 3), "drift": -1},
        ]},
        # 4 — ANIMATED: marsh-gas bubbles rising and popping in turn
        {"frames": 4, "ops": [
            {"op": "blotch", "color": ("shade", 0.92), "count": 1, "radius": (2, 4)},
            {"op": "twinkle", "count": 4, "levels": [None, ("mix", "#6e7460", 0.45), ("mix", "#82866e", 0.6), ("mix", "#6e7460", 0.3)],
             "stamps": [DOT]},
        ]},
    ],
    "dead-grass": [
        # 1 — dry blade tufts: pale straw tufts over darker stubble
        [
            {"op": "specks", "color": ("shade", 1.15), "count": 5, "stamps": [TUFT, BLADE, TALL_BLADE]},
            {"op": "specks", "color": ("shade", 0.86), "count": 4, "stamps": [BLADE, DOT]},
        ],
        # 2 — a bare dirt bald spot, ringed by a few dry blades
        [
            {"op": "blotch", "color": ("mix", "#453b2e", 0.6), "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": ("shade", 1.12), "count": 3, "stamps": [BLADE, TUFT]},
            {"op": "specks", "color": ("shade", 0.88), "count": 2, "stamps": [DOT]},
        ],
        # 3 — a few surviving green-grey blades among the straw
        [
            {"op": "specks", "color": ("mix", "#4f6658", 0.75), "count": 3, "stamps": [BLADE, TALL_BLADE, SPRIG]},
            {"op": "specks", "color": ("shade", 1.12), "count": 3, "stamps": [BLADE, DOT]},
            {"op": "specks", "color": ("shade", 0.88), "count": 2, "stamps": [DOT]},
        ],
        # 4 — a flattened, matted patch: blades laid over sideways
        [
            {"op": "blotch", "color": ("shade", 0.88), "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.12), "count": 5, "stamps": [DIAG, ANTI, [(0, 0), (1, 0), (2, 0)]]},
            {"op": "specks", "color": ("shade", 0.80), "count": 3, "stamps": [DASH_H]},
        ],
    ],
    "sidewalk": [
        # 1 — expansion joint: a dark seam across the slab with a pale lip, a few grit specks
        [
            {"op": "seam", "color": ("shade", 0.74), "light": ("shade", 1.07), "axis": "h", "at": (6, 9)},
            {"op": "specks", "color": ("shade", 0.90), "count": 4, "stamps": [DOT]},
        ],
        # 2 — a hairline crack wandering across the slab
        [
            {"op": "specks", "color": ("shade", 0.76), "count": 1,
             "stamps": [[(0, 0), (1, 0), (2, 1), (3, 2), (4, 2), (5, 3), (5, 4), (6, 5), (7, 5), (8, 6)]]},
            {"op": "specks", "color": ("shade", 0.82), "count": 1, "stamps": [DIAG, ANTI]},
            {"op": "specks", "color": ("shade", 1.06), "count": 3, "stamps": [DOT]},
        ],
        # 3 — a grimy oil/rain stain
        [
            {"op": "blotch", "color": ("mix", "#4e4a44", 0.18), "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": ("mix", "#4e4a44", 0.30), "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 0.90), "count": 2, "stamps": [DOT]},
        ],
        # 4 — vertical joint with weeds pushing through it and a chipped corner or two
        [
            {"op": "seam", "color": ("shade", 0.74), "light": ("shade", 1.07), "axis": "v", "at": (6, 9)},
            {"op": "specks", "color": ("mix", "#4f5a40", 0.6), "count": 2, "stamps": [TUFT, SPRIG]},
            {"op": "pebbles", "fill": ("shade", 0.84), "light": ("shade", 0.95), "shadow": ("shade", 0.72),
             "count": 2, "size": [(1, 1), (2, 1)]},
        ],
    ],
    "dirt": [
        # 1 — subtle: a sprinkle of darker and lighter grains
        [
            {"op": "specks", "color": ("shade", 0.86), "count": 7, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 1.12), "count": 4, "stamps": [DOT]},
        ],
        # 2 — dry dirt: a pale, cracked patch
        [
            {"op": "blotch", "color": ("shade", 1.10), "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": ("shade", 0.88), "count": 3, "stamps": [DIAG, ANTI, DASH_H]},
            {"op": "specks", "color": ("shade", 1.16), "count": 3, "stamps": [DOT]},
        ],
        # 3 — wet dirt: a darker damp patch
        [
            {"op": "blotch", "color": ("shade", 0.84), "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": ("shade", 0.78), "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 0.90), "count": 3, "stamps": [DOT]},
        ],
        # 4 — little pebbles
        [
            {"op": "pebbles", "fill": ("mix", "#6b6358", 0.55), "light": ("mix", "#857d70", 0.6),
             "shadow": ("shade", 0.72), "count": 3, "size": [(1, 1), (2, 1), (2, 2)]},
            {"op": "specks", "color": ("shade", 0.88), "count": 3, "stamps": [DOT]},
        ],
    ],
    "gravel": [
        # 1 — subtle: light and dark grit
        [
            {"op": "specks", "color": ("shade", 0.88), "count": 7, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 1.10), "count": 5, "stamps": [DOT]},
        ],
        # 2 — a cluster of darker stones
        [
            {"op": "pebbles", "fill": ("shade", 0.86), "light": ("shade", 0.97), "shadow": ("shade", 0.70),
             "count": 4, "size": [(2, 1), (2, 2), (1, 1)]},
            {"op": "specks", "color": ("shade", 0.90), "count": 3, "stamps": [DOT]},
        ],
        # 3 — lighter stones
        [
            {"op": "pebbles", "fill": ("shade", 1.10), "light": ("shade", 1.20), "shadow": ("shade", 0.80),
             "count": 4, "size": [(2, 1), (2, 2), (1, 1)]},
        ],
        # 4 — a patch of darker gravel, flecked
        [
            {"op": "blotch", "color": ("shade", 0.90), "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.08), "count": 5, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 0.80), "count": 3, "stamps": [DOT]},
        ],
    ],
    "sand": [
        # 1 — subtle grain
        [
            {"op": "specks", "color": ("shade", 0.92), "count": 7, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 1.06), "count": 5, "stamps": [DOT]},
        ],
        # 2 — wind ripples: short light dashes over darker ones
        [
            {"op": "specks", "color": ("shade", 0.91), "count": 4, "stamps": [[(0, 0), (1, 0), (2, 0)], DASH_H]},
            {"op": "specks", "color": ("shade", 1.06), "count": 4, "stamps": [[(0, 0), (1, 0), (2, 0)], DASH_H]},
        ],
        # 3 — a darker drift and a few bumps
        [
            {"op": "blotch", "color": ("shade", 0.94), "count": 1, "radius": (3, 5)},
            {"op": "pebbles", "fill": ("shade", 1.03), "light": ("shade", 1.08), "shadow": ("shade", 0.90),
             "count": 2, "size": [(2, 1), (3, 1)]},
        ],
        # 4 — little gray rock pebbles
        [
            {"op": "pebbles", "fill": ("mix", "#8a857c", 0.7), "light": ("mix", "#a19c92", 0.7),
             "shadow": ("shade", 0.80), "count": 3, "size": [(1, 1), (2, 1), (2, 2)]},
            {"op": "specks", "color": ("shade", 0.93), "count": 4, "stamps": [DOT]},
        ],
    ],
    "grass": [
        # 1 — subtle: scattered blades in two shades
        [
            {"op": "specks", "color": ("shade", 1.12), "count": 5, "stamps": [BLADE, DOT]},
            {"op": "specks", "color": ("shade", 0.88), "count": 5, "stamps": [BLADE, DOT]},
        ],
        # 2 — a darker, lusher clump with tall blades
        [
            {"op": "blotch", "color": ("shade", 0.92), "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.14), "count": 4, "stamps": [TALL_BLADE, TUFT]},
        ],
        # 3 — a little bare patch where the grass is gone
        [
            {"op": "blotch", "color": ("mix", "#4a4435", 0.45), "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": ("shade", 1.10), "count": 3, "stamps": [BLADE]},
        ],
        # 4 — dead grass: a few dry, yellowed blades
        [
            {"op": "specks", "color": ("mix", "#6b6a45", 0.45), "count": 5, "stamps": [BLADE, TUFT, TALL_BLADE]},
            {"op": "specks", "color": ("shade", 0.90), "count": 3, "stamps": [DOT]},
        ],
    ],
    "water": [
        # 1 — subtle: a few faint static ripple dashes
        [
            {"op": "specks", "color": ("shade", 1.07), "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
            {"op": "specks", "color": ("shade", 0.94), "count": 3, "stamps": [DASH_H]},
        ],
        # 2 — a slightly deeper patch, still
        [
            {"op": "blotch", "color": ("shade", 0.95), "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.06), "count": 2, "stamps": [DASH_H]},
        ],
        # 3 — ANIMATED: ripples drifting slowly sideways
        {"frames": 4, "ops": [
            {"op": "ripples", "color": ("shade", 1.08), "count": 3, "length": (2, 3), "drift": 1},
            {"op": "ripples", "color": ("shade", 0.93), "count": 2, "length": (2, 3), "drift": -1},
        ]},
        # 4 — ANIMATED: a few glints that brighten and fade in turn
        {"frames": 4, "ops": [
            {"op": "twinkle", "count": 4, "levels": [None, ("shade", 1.06), ("shade", 1.13), ("shade", 1.06)],
             "stamps": [DOT, DASH_H]},
        ]},
    ],
    "forest-floor": [
        # 1 — the original forest-floor art: darker needles, greener moss
        [
            {"op": "hashed", "color": "#423d2a", "chance": 0.030, "stamp": DIAG, "salt": 1},
            {"op": "hashed", "color": "#423d2a", "chance": 0.020, "stamp": DASH_H, "salt": 2},
            {"op": "hashed", "color": "#4c4d33", "chance": 0.015, "stamp": CROSS, "salt": 3},
        ],
        # 2 — a few fallen leaves, muted rust and ochre
        [
            {"op": "specks", "color": ("mix", "#6a4a2a", 0.35), "count": 3, "stamps": [DASH_H, DASH_V, DOT]},
            {"op": "specks", "color": ("mix", "#6b6235", 0.35), "count": 2, "stamps": [DASH_H, DOT]},
            {"op": "specks", "color": ("shade", 0.89), "count": 3, "stamps": [DIAG, ANTI]},
        ],
        # 3 — a small stone in dead needles
        [
            {"op": "pebbles", "fill": ("mix", "#5d5a4e", 0.6), "light": ("mix", "#6d6a5e", 0.6),
             "shadow": ("shade", 0.78), "count": 1, "size": [(2, 1), (2, 2)]},
            {"op": "specks", "color": ("shade", 0.88), "count": 5, "stamps": [DIAG, ANTI, DASH_H]},
        ],
        # 4 — a darker damp patch with a little weed
        [
            {"op": "blotch", "color": ("shade", 0.92), "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": ("mix", "#4f5434", 0.6), "count": 2, "stamps": [SPRIG, TUFT]},
        ],
    ],
    "rock": [
        # 1 — a branching hairline crack through the stone, a few grains
        [
            {"op": "crack", "color": ("shade", 0.76), "count": 1, "length": (10, 13),
             "branches": (1, 2), "branch_length": (2, 3)},
            {"op": "specks", "color": ("shade", 0.88), "count": 3, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 1.12), "count": 2, "stamps": [DOT]},
        ],
        # 2 — angular flecks: darker shards and pale grains in the granite
        [
            {"op": "specks", "color": ("shade", 0.82), "count": 4, "stamps": [ANTI, DIAG, [(0, 0), (1, 0), (1, 1)]]},
            {"op": "specks", "color": ("shade", 1.14), "count": 4, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 0.90), "count": 3, "stamps": [DOT]},
        ],
        # 3 — lighter chips: flaked spots, each with a dark broken lip beneath
        [
            {"op": "pebbles", "fill": ("shade", 1.16), "light": ("shade", 1.26), "shadow": ("shade", 0.76),
             "count": 3, "size": [(2, 1), (1, 1), (3, 1)]},
            {"op": "specks", "color": ("shade", 0.88), "count": 3, "stamps": [DOT]},
        ],
        # 4 — a weathered darker patch crossed by a short crack
        [
            {"op": "blotch", "color": ("shade", 0.92), "count": 1, "radius": (3, 5)},
            {"op": "crack", "color": ("shade", 0.74), "count": 1, "length": (5, 7)},
            {"op": "specks", "color": ("shade", 1.10), "count": 3, "stamps": [DOT]},
        ],
    ],
    "snow": [
        # 1 — subtle: faint blue-grey drift shadows and a couple of glints
        [
            {"op": "specks", "color": ("mix", "#a9b6c4", 0.45), "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
            {"op": "specks", "color": ("mix", "#eef3f7", 0.6), "count": 2, "stamps": [DOT]},
        ],
        # 2 — a soft drift: a brighter mound with a cool shadow line beneath
        [
            {"op": "blotch", "color": ("mix", "#dde3e8", 0.7), "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": ("mix", "#a9b6c4", 0.5), "count": 3, "stamps": [[(0, 0), (1, 0), (2, 0)], DASH_H]},
            {"op": "specks", "color": ("mix", "#f4f7fa", 0.7), "count": 2, "stamps": [DOT]},
        ],
        # 3 — ice glints: a glassy blue patch with sparkles
        [
            {"op": "blotch", "color": ("mix", "#b4c4d2", 0.45), "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": ("mix", "#f4f7fa", 0.75), "count": 4, "stamps": [DOT]},
            {"op": "specks", "color": ("mix", "#a9b6c4", 0.4), "count": 2, "stamps": [DOT]},
        ],
        # 4 — a twig poking out of the snow, a trodden dent beside it
        [
            {"op": "blotch", "color": ("mix", "#aab6c2", 0.4), "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("mix", "#4e4336", 0.7), "count": 1, "stamps": [SPRIG, DIAG]},
            {"op": "specks", "color": ("mix", "#eef3f7", 0.6), "count": 2, "stamps": [DOT]},
        ],
    ],
    "ash": [
        # 1 — subtle: dark cinder grains and pale ash flecks
        [
            {"op": "specks", "color": ("shade", 0.80), "count": 6, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 1.16), "count": 4, "stamps": [DOT]},
        ],
        # 2 — a soot blotch, charred black at its heart
        [
            {"op": "blotch", "color": ("shade", 0.84), "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": ("shade", 0.74), "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 1.12), "count": 2, "stamps": [DOT]},
        ],
        # 3 — cinders: little clinker lumps, one faint ember still glowing
        [
            {"op": "pebbles", "fill": ("shade", 0.76), "light": ("shade", 0.95), "shadow": ("shade", 0.62),
             "count": 3, "size": [(1, 1), (2, 1)]},
            {"op": "specks", "color": ("mix", "#a2502a", 0.5), "count": 1, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 1.14), "count": 3, "stamps": [DOT]},
        ],
        # 4 — pale drifted ash with charred twig bits
        [
            {"op": "blotch", "color": ("shade", 1.12), "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": ("shade", 0.70), "count": 3, "stamps": [DIAG, ANTI, DASH_H]},
            {"op": "specks", "color": ("shade", 0.84), "count": 2, "stamps": [DOT]},
        ],
    ],
    # Indoor floors carry a PATTERN (planks, checker, tile grid — see PATTERNS) on every tile, so
    # their variants are see-through wear: an `alpha` op tints the boards rather than painting over
    # them, and the pattern shows through.
    "wood-plank": [
        # 1 — a knot and a little grain
        [
            {"op": "specks", "color": ("shade", 0.62), "count": 1, "stamps": [[(0, 0), (1, 0)]]},
            {"op": "specks", "color": ("shade", 0.80), "count": 3, "stamps": [[(0, 0), (1, 0), (2, 0)], DASH_H]},
        ],
        # 2 — a worn, sun-paled patch where feet went
        [
            {"op": "blotch", "color": "#e8d8b8", "alpha": 0.16, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.14), "count": 2, "stamps": [DASH_H]},
        ],
        # 3 — scratches dragged across the boards
        [
            {"op": "specks", "color": ("shade", 1.22), "count": 3, "stamps": [DIAG, ANTI, [(0, 0), (1, 1), (2, 1)]]},
            {"op": "specks", "color": ("shade", 0.82), "count": 2, "stamps": [DOT]},
        ],
        # 4 — a dark water-soaked board end
        [
            {"op": "blotch", "color": "#1e140c", "alpha": 0.26, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": ("shade", 0.70), "count": 2, "stamps": [DOT]},
        ],
    ],
    "carpet-beige": [
        # 1 — flattened pile: a paler trodden path
        [
            {"op": "blotch", "color": "#f0e6d0", "alpha": 0.14, "count": 1, "radius": (4, 6)},
        ],
        # 2 — a small coffee ring
        [
            {"op": "blotch", "color": "#4a3020", "alpha": 0.22, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#4a3020", "alpha": 0.35, "count": 3, "stamps": [DOT, DASH_H]},
        ],
        # 3 — lint, crumbs and fluff
        [
            {"op": "specks", "color": ("shade", 1.18), "count": 4, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": ("shade", 0.74), "count": 3, "stamps": [DOT]},
        ],
        # 4 — a darker grubby patch
        [
            {"op": "blotch", "color": "#2a2218", "alpha": 0.18, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 0.82), "count": 3, "stamps": [DOT]},
        ],
    ],
    "linoleum": [
        # 1 — black heel scuffs
        [
            {"op": "specks", "color": "#2a2622", "alpha": 0.55, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], ANTI]},
        ],
        # 2 — a chipped spot showing the backing
        [
            {"op": "pebbles", "fill": "#5a5246", "light": "#6a6254", "shadow": ("shade", 0.82), "count": 1, "size": [(2, 1), (3, 2)]},
            {"op": "specks", "color": ("shade", 0.86), "count": 2, "stamps": [DOT]},
        ],
        # 3 — a split in the sheet
        [
            {"op": "crack", "color": ("shade", 0.66), "count": 1, "length": (7, 10), "branches": (0, 1), "branch_length": (2, 3)},
        ],
        # 4 — yellowed grease grime
        [
            {"op": "blotch", "color": "#6a5420", "alpha": 0.20, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#3a3020", "alpha": 0.40, "count": 3, "stamps": [DOT]},
        ],
    ],
    "bath-tile": [
        # 1 — a cracked tile
        [
            {"op": "crack", "color": ("shade", 0.62), "count": 1, "length": (5, 8), "branches": (1, 1), "branch_length": (2, 2)},
        ],
        # 2 — mildew in the grout
        [
            {"op": "specks", "color": "#3a4a34", "alpha": 0.50, "count": 6, "stamps": [DOT, DASH_H, DASH_V]},
            {"op": "blotch", "color": "#4a5a3a", "alpha": 0.14, "count": 1, "radius": (2, 4)},
        ],
        # 3 — a missing tile, the grey bed showing
        [
            {"op": "pebbles", "fill": "#6a6862", "light": "#7a7872", "shadow": "#4a4844", "count": 1, "size": [(3, 2)]},
            {"op": "specks", "color": ("shade", 0.74), "count": 2, "stamps": [DOT]},
        ],
        # 4 — soap scum and grime
        [
            {"op": "blotch", "color": "#5a5440", "alpha": 0.18, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.08), "count": 3, "stamps": [DOT]},
        ],
    ],
    "rug-red": [
        # 1 — a dark spill soaked in
        [
            {"op": "blotch", "color": "#180c08", "alpha": 0.28, "count": 1, "radius": (2, 4)},
        ],
        # 2 — worn thin, the weave showing
        [
            {"op": "blotch", "color": "#d8c0a0", "alpha": 0.16, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#d8c0a0", "alpha": 0.30, "count": 4, "stamps": [DASH_H]},
        ],
        # 3 — a cigarette burn
        [
            {"op": "specks", "color": "#1a1410", "count": 1, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)]]},
            {"op": "specks", "color": "#3a2a20", "alpha": 0.6, "count": 2, "stamps": [DOT]},
        ],
        # 4 — lint and crumbs
        [
            {"op": "specks", "color": ("shade", 1.35), "count": 4, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 0.70), "count": 2, "stamps": [DOT]},
        ],
    ],
    "rug-blue": [
        [
            {"op": "blotch", "color": "#0c0c10", "alpha": 0.28, "count": 1, "radius": (2, 4)},
        ],
        [
            {"op": "blotch", "color": "#c8c4b0", "alpha": 0.16, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#c8c4b0", "alpha": 0.30, "count": 4, "stamps": [DASH_H]},
        ],
        [
            {"op": "specks", "color": "#141210", "count": 1, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)]]},
            {"op": "specks", "color": "#2a2a26", "alpha": 0.6, "count": 2, "stamps": [DOT]},
        ],
        [
            {"op": "specks", "color": ("shade", 1.45), "count": 4, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 0.70), "count": 2, "stamps": [DOT]},
        ],
    ],
    "packed-dirt": [
        # 1 — small stones trodden into the earth
        [
            {"op": "pebbles", "fill": ("shade", 1.22), "light": ("shade", 1.38), "shadow": ("shade", 0.72),
             "count": 3, "size": [(1, 1), (2, 1)]},
            {"op": "specks", "color": ("shade", 0.82), "count": 2, "stamps": [DOT]},
        ],
        # 2 — a foot-polished patch, smoother and paler
        [
            {"op": "blotch", "color": "#d8c4a0", "alpha": 0.14, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.12), "count": 2, "stamps": [DASH_H]},
        ],
        # 3 — a dry shrinkage crack
        [
            {"op": "crack", "color": ("shade", 0.66), "count": 1, "length": (7, 10), "branches": (1, 2), "branch_length": (2, 3)},
        ],
        # 4 — damp earth where water seeped in
        [
            {"op": "blotch", "color": "#1a140e", "alpha": 0.28, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#1a140e", "alpha": 0.40, "count": 3, "stamps": [DOT]},
        ],
    ],
}

# Indoor floors are not flat: a PATTERN is laid over every pixel of the terrain colour on the whole
# sheet (edges, centre and the centre under each variant), sampled at the pixel's position inside
# its tile, so the boards / squares / weave line up from tile to tile with no seam. Pattern ops,
# painted onto one full 16x16 tile (no margin — a pattern is meant to cross the tile edge):
#   boards  — horizontal planks `height` px tall: a dark `seam` row under each, a butt `joint` at
#             `joints` [x per board, None for an unbroken board], a `light` pixel beside it, and a per-board
#             `tones` shade so neighbouring planks differ
#   checker — `size`-px squares alternating the terrain colour and `color`
#   grid    — `size`-px tiles: grout `color` on each tile's last row and column, `light` on its first
#   weave   — a hashed speckle: `color` wherever a hash of the tile pixel falls under `chance`
#   motif   — `stamp` in `color` every `spacing` px from `offset` (a rug's field pattern)
PATTERNS = {
    "wood-plank": [
        {"op": "boards", "height": 4, "seam": ("shade", 0.66), "joint": ("shade", 0.78), "light": ("shade", 1.06),
         "joints": [5, None, 12, None], "tones": [1.0, 0.93, 1.05, 0.96]},
        {"op": "weave", "color": ("shade", 0.88), "chance": 0.07, "salt": 11},
    ],
    "carpet-beige": [
        {"op": "weave", "color": ("shade", 0.93), "chance": 0.20, "salt": 21},
        {"op": "weave", "color": ("shade", 1.05), "chance": 0.10, "salt": 22},
    ],
    "linoleum": [
        {"op": "checker", "size": 8, "color": ("mix", "#7e8e78", 0.55)},
        {"op": "weave", "color": ("shade", 0.95), "chance": 0.05, "salt": 31},
    ],
    "bath-tile": [
        {"op": "grid", "size": 4, "color": ("shade", 0.84), "light": ("shade", 1.03)},
    ],
    "rug-red": [
        {"op": "weave", "color": ("shade", 0.88), "chance": 0.15, "salt": 41},
        {"op": "motif", "color": ("mix", "#b8a27a", 0.55), "stamp": [(0, -1), (-1, 0), (1, 0), (0, 1)], "spacing": (8, 8), "offset": (4, 4)},
        {"op": "motif", "color": ("shade", 0.70), "stamp": DOT, "spacing": (8, 8), "offset": (4, 4)},
        {"op": "motif", "color": ("mix", "#b8a27a", 0.30), "stamp": DOT, "spacing": (8, 8), "offset": (0, 0)},
    ],
    "rug-blue": [
        {"op": "weave", "color": ("shade", 0.88), "chance": 0.15, "salt": 51},
        {"op": "motif", "color": ("mix", "#a89c80", 0.50), "stamp": [(-1, 0), (0, 0), (1, 0)], "spacing": (8, 4), "offset": (4, 1)},
        {"op": "motif", "color": ("mix", "#a89c80", 0.25), "stamp": [(-1, 0), (0, 0), (1, 0)], "spacing": (8, 4), "offset": (0, 3)},
    ],
    "packed-dirt": [
        {"op": "weave", "color": ("shade", 0.86), "chance": 0.12, "salt": 61},
        {"op": "weave", "color": ("shade", 1.10), "chance": 0.06, "salt": 62},
    ],
}

# Terrains drawn with STRAIGHT edges rather than the template's ragged outdoor ones: a rug laid
# on a floor. Same 15-tile layout slot for slot (so the map generator's `Tile` names work), built
# procedurally: each tile knows which of its sides / corners face the background, and a pixel's
# distance in from those decides what it is — `inset` px of nothing, an `outline`, a `border` band
# of `border_color`, then the patterned field.
RECTS = {
    "rug-red": {"inset": 1, "outline": ("shade", 0.45), "border": 2, "border_color": "#a8926c"},
    "rug-blue": {"inset": 1, "outline": ("shade", 0.45), "border": 2, "border_color": "#9a8e72"},
}

# Decal sheets: transparent, not terrain. Every cell is one stand-alone overlay, a (name, ops) pair,
# for the `ground-decor` layer over any floor (a ransacked room's stains and debris). Their colours
# are fixed hexes, most part-transparent (`alpha`), so a stain darkens whatever it lies on. The
# names, in cell order, are written to the sheet's tilesets.json entry as `decals` — what the map
# generator picks them by. Append-only: a map stores the gid.
DECALS = {
    "floor-stains": {"columns": 5, "cells": [
        # 0 — a big dried water stain: a pale centre inside a darker tide ring
        ("water_stain_large", [
            {"op": "blotch", "color": "#3a2c1c", "alpha": 0.22, "count": 1, "radius": (5, 6)},
            {"op": "blotch", "color": "#5a4a34", "alpha": 0.10, "count": 1, "radius": (3, 4)},
        ]),
        # 1 — a small water stain
        ("water_stain", [
            {"op": "blotch", "color": "#3a2c1c", "alpha": 0.22, "count": 1, "radius": (2, 3)},
        ]),
        # 2 — a grime smear dragged across the floor
        ("grime", [
            {"op": "blotch", "color": "#1e1a14", "alpha": 0.24, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#1e1a14", "alpha": 0.40, "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 3 — muddy boot prints
        ("boot_prints", [
            {"op": "specks", "color": "#3a2e20", "alpha": 0.55, "count": 2,
             "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]]},
        ]),
        # 4 — torn paper scraps
        ("paper", [
            {"op": "specks", "color": "#d8d2c0", "count": 3, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)], [(0, 0), (1, 0), (2, 0), (1, 1)], DASH_H]},
            {"op": "specks", "color": "#9a9482", "count": 2, "stamps": [DOT]},
        ]),
        # 5 — broken glass: pale shards and glints
        ("glass", [
            {"op": "specks", "color": "#b8c8cc", "alpha": 0.75, "count": 4, "stamps": [DIAG, ANTI, DOT]},
            {"op": "specks", "color": "#eef4f4", "count": 2, "stamps": [DOT]},
        ]),
        # 6 — a dried blood smear
        ("blood", [
            {"op": "blotch", "color": "#4a0c0a", "alpha": 0.55, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#3a0806", "alpha": 0.70, "count": 3, "stamps": [DOT, DASH_V]},
        ]),
        # 7 — spilled cereal / crumbs
        ("crumbs", [
            {"op": "specks", "color": "#b89a5a", "count": 5, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#7a6038", "count": 3, "stamps": [DOT]},
        ]),
        # 8 — a soot / ash scorch
        ("soot", [
            {"op": "blotch", "color": "#141210", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#141210", "alpha": 0.55, "count": 3, "stamps": [DOT]},
        ]),
        # 9 — fallen plaster chunks from the ceiling
        ("plaster", [
            {"op": "pebbles", "fill": "#c8c0b0", "light": "#dcd6c8", "shadow": "#4a4438", "count": 3, "size": [(1, 1), (2, 1), (2, 2)]},
            {"op": "specks", "color": "#bcb4a2", "alpha": 0.6, "count": 4, "stamps": [DOT]},
        ]),
    ]},
    # Earthen-floor litter (cellars, sheds, barns): what gets tracked in and dropped down there.
    "floor-litter": {"columns": 5, "cells": [
        # 0 — loose straw
        ("straw", [
            {"op": "specks", "color": "#a8904e", "count": 5, "stamps": [DIAG, ANTI, [(0, 0), (1, 0), (2, 0)], [(0, 0), (1, 1), (2, 1)]]},
            {"op": "specks", "color": "#7a6636", "count": 3, "stamps": [DASH_H, DIAG]},
        ]),
        # 1 — a mud puddle, a wet glint on it
        ("mud_puddle", [
            {"op": "blotch", "color": "#1e1810", "alpha": 0.45, "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": "#2a2218", "alpha": 0.35, "count": 1, "radius": (2, 2)},
            {"op": "specks", "color": "#7a7a72", "alpha": 0.55, "count": 2, "stamps": [DASH_H, DOT]},
        ]),
        # 2 — wood scraps and splinters
        ("splinters", [
            {"op": "pebbles", "fill": "#7a5a3a", "light": "#9a7a52", "shadow": "#2a2018", "count": 1, "size": [(4, 1), (3, 1)]},
            {"op": "specks", "color": "#8a6a46", "count": 4, "stamps": [DIAG, ANTI, DASH_H]},
        ]),
        # 3 — dropped batteries
        ("batteries", [
            {"op": "pebbles", "fill": "#3a3a36", "light": "#c8a040", "shadow": "#1a1814", "count": 2, "size": [(2, 1), (1, 2)]},
            {"op": "pebbles", "fill": "#7a3a2a", "light": "#b8b4a8", "shadow": "#1a1814", "count": 1, "size": [(2, 1)]},
        ]),
        # 4 — candy and ration wrappers
        ("wrappers", [
            {"op": "specks", "color": "#a8a090", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)], [(0, 0), (1, 0), (2, 0), (1, 1)]]},
            {"op": "specks", "color": "#8a3a30", "count": 1, "stamps": [[(0, 0), (1, 0), (1, 1)]]},
            {"op": "specks", "color": "#c8b878", "count": 2, "stamps": [DOT, DASH_H]},
        ]),
        # 5 — spilled gravel and grit
        ("grit", [
            {"op": "pebbles", "fill": "#6e6a62", "light": "#8e8a80", "shadow": "#2a2620", "count": 4, "size": [(1, 1), (2, 1)]},
            {"op": "specks", "color": "#4e4a44", "count": 4, "stamps": [DOT]},
        ]),
    ]},
}

# -------------------------------------------------------------------------


def hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def darken(color: tuple[int, int, int], factor: float) -> tuple[int, int, int]:
    return tuple(max(0, min(255, round(c * factor))) for c in color)


def matches(pixel: tuple[int, int, int], target: tuple[int, int, int]) -> bool:
    return max(abs(pixel[i] - target[i]) for i in range(3)) <= TOLERANCE


def recolor(template: Image.Image, target: tuple[int, int, int]) -> Image.Image:
    base_src = hex_to_rgb(SOURCE_COLOR)
    mid_src = hex_to_rgb(MID_SOURCE_COLOR)
    mid_target = darken(target, MID_DARKEN)

    out = template.copy()
    pixels = out.load()
    width, height = out.size
    replaced = mid_replaced = 0
    for y in range(height):
        for x in range(width):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            if matches((r, g, b), base_src):
                pixels[x, y] = (*target, a)
                replaced += 1
            elif matches((r, g, b), mid_src):
                pixels[x, y] = (*mid_target, a)
                mid_replaced += 1
    return out, replaced, mid_replaced, mid_target


def pixel_hash(x: int, y: int, salt: int) -> float:
    h = (x * 0x27D4EB2D) ^ (y * 0x165667B1) ^ (salt * 0x9E3779B1)
    h &= 0xFFFFFFFF
    h = ((h ^ (h >> 15)) * 0x85EBCA6B) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 0xC2B2AE35) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFFFF) / 4294967296


def resolve_color(spec, base: tuple[int, int, int]) -> tuple[int, int, int]:
    if isinstance(spec, str):
        return hex_to_rgb(spec)
    if spec[0] == "shade":
        return darken(base, spec[1])
    if spec[0] == "mix":
        target = hex_to_rgb(spec[1])
        return tuple(round(b + (t - b) * spec[2]) for b, t in zip(base, target))
    raise ValueError(f"unknown color spec {spec!r}")


class Canvas:
    """One 16x16 variant overlay: transparent, with a set of claimed pixels so features don't pile up."""

    def __init__(self, base: tuple[int, int, int]):
        self.base = base
        self.image = Image.new("RGBA", (TILE, TILE), (0, 0, 0, 0))
        self.px = self.image.load()
        self.claimed: set[tuple[int, int]] = set()

    @staticmethod
    def inside(x: int, y: int) -> bool:
        return 1 <= x < TILE - 1 and 1 <= y < TILE - 1

    def free(self, cells) -> bool:
        return all(self.inside(x, y) and (x, y) not in self.claimed for x, y in cells)

    def paint(self, cells, color, claim: bool = True, alpha: float = 1.0) -> None:
        for x, y in cells:
            self.px[x, y] = (*color, round(255 * alpha))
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


def op_blotch(canvas: Canvas, rnd: random.Random, op) -> None:
    color = resolve_color(op["color"], canvas.base)
    for _ in range(op["count"]):
        r = rnd.randint(*op["radius"])
        cx = rnd.randint(1 + r, TILE - 2 - r) if TILE - 2 - r >= 1 + r else TILE // 2
        cy = rnd.randint(1 + r, TILE - 2 - r) if TILE - 2 - r >= 1 + r else TILE // 2
        cells = []
        for y in range(cy - r, cy + r + 1):
            for x in range(cx - r, cx + r + 1):
                d = ((x - cx) / (r + 0.5)) ** 2 + ((y - cy) / (r * 0.8 + 0.5)) ** 2
                # Ragged rim: the outer band keeps only some of its pixels.
                if d <= 0.55 or (d <= 1.0 and rnd.random() < 0.55):
                    if Canvas.inside(x, y):
                        cells.append((x, y))
        # Blotches go down first and are ground, not objects — they don't block later features.
        canvas.paint(cells, color, claim=False, alpha=op.get("alpha", 1.0))


def op_specks(canvas: Canvas, rnd: random.Random, op) -> None:
    color = resolve_color(op["color"], canvas.base)
    for _ in range(op["count"]):
        cells = place(canvas, rnd, rnd.choice(op["stamps"]))
        if cells:
            canvas.paint(cells, color, alpha=op.get("alpha", 1.0))


def op_pebbles(canvas: Canvas, rnd: random.Random, op) -> None:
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


def op_hashed(canvas: Canvas, _rnd: random.Random, op, origin=(CENTER[0] * TILE, CENTER[1] * TILE)) -> None:
    # Hashed from the pixel's position on the SHEET (the centre tile sits at 16,16), which is how
    # forest-floor's details were placed before variants existed — so its variant #1 is that art.
    color = hex_to_rgb(op["color"])
    for y in range(TILE):
        for x in range(TILE):
            if (x, y) in canvas.claimed or pixel_hash(origin[0] + x, origin[1] + y, op["salt"]) >= op["chance"]:
                continue
            cells = [(x + dx, y + dy) for dx, dy in op["stamp"]]
            if not all(0 <= cx < TILE and 0 <= cy < TILE and (cx, cy) not in canvas.claimed for cx, cy in cells):
                continue
            canvas.paint(cells, color)


def op_seam(canvas: Canvas, rnd: random.Random, op) -> None:
    # A straight 1-px line right across the inner area (x or y 1..14), at a random row/column in
    # `at` (min, max); with `light`, a highlight line beside it gives the joint a bevelled lip.
    color = resolve_color(op["color"], canvas.base)
    pos = rnd.randint(*op["at"])
    span = range(1, TILE - 1)
    line = [(i, pos) for i in span] if op["axis"] == "h" else [(pos, i) for i in span]
    canvas.paint(line, color)
    if "light" in op:
        lip = [(x, y + 1) for x, y in line] if op["axis"] == "h" else [(x + 1, y) for x, y in line]
        canvas.paint([c for c in lip if Canvas.inside(*c)], resolve_color(op["light"], canvas.base))


HEADINGS = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]


def crack_walk(rnd: random.Random, x: int, y: int, h: int, steps: int, avoid=frozenset()) -> list[tuple[int, int]]:
    # Each step goes along heading index `h` or one notch (45°) either side of it — never
    # cumulative, so the line wanders but keeps its direction. Stops at the 1-px margin, or
    # before touching a cell in `avoid` (so a fork never clumps back into its trunk).
    cells = []
    for _ in range(steps):
        dx, dy = HEADINGS[(h + rnd.choice((-1, 0, 0, 1))) % 8]
        x, y = x + dx, y + dy
        if not Canvas.inside(x, y) or any((x + i, y + j) in avoid for i in (-1, 0, 1) for j in (-1, 0, 1)):
            break
        cells.append((x, y))
    return cells


def op_crack(canvas: Canvas, rnd: random.Random, op) -> None:
    color = resolve_color(op["color"], canvas.base)
    for _ in range(op["count"]):
        h = rnd.randrange(8)
        length = rnd.randint(*op["length"])
        hx, hy = HEADINGS[h]
        # Start so the trunk is roughly centred on the tile.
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
        canvas.paint(cells, color, alpha=op.get("alpha", 1.0))


def op_lattice(canvas: Canvas, rnd: random.Random, op) -> None:
    # A regular grid of `stamp`, one every `spacing` (sx, sy) pixels from `offset` (ox, oy) — grate
    # holes, bolt rows. Spacing that divides 16 keeps the pattern continuous across a tile seam.
    # With `chance`, only that fraction of grid points get the stamp. A stamp that would cross the
    # 1-px margin or a claimed pixel is skipped.
    color = resolve_color(op["color"], canvas.base)
    (sx, sy), (ox, oy) = op["spacing"], op["offset"]
    for y in range(oy, TILE - 1, sy):
        for x in range(ox, TILE - 1, sx):
            if rnd.random() >= op.get("chance", 1.0):
                continue
            cells = [(x + dx, y + dy) for dx, dy in op["stamp"]]
            if canvas.free(cells):
                canvas.paint(cells, color)


def sway(frame: int, frames: int) -> int:
    """A triangle wave over `frames`: 0, 1, 2, 1 for four — out and back, so it loops seamlessly."""
    half = frames // 2
    f = frame % frames
    return f if f <= half else frames - f


def op_ripples(canvas: Canvas, rnd: random.Random, op, frame: int = 0) -> None:
    color = resolve_color(op["color"], canvas.base)
    span = TILE - 2  # the inner area, x 1..14
    for _ in range(op["count"]):
        length = rnd.randint(*op["length"])
        cells = place(canvas, rnd, [(dx, 0) for dx in range(length)])
        if not cells:
            continue
        x0, y = cells[0]
        # Claim the dash's whole row segment at its start, then draw it shifted for this frame.
        canvas.claimed.update(cells)
        shift = op["drift"] * sway(frame, op.get("frames", 4))
        moved = [(1 + (x0 - 1 + dx + shift) % span, y) for dx in range(length)]
        canvas.paint(moved, color, claim=False)


def op_twinkle(canvas: Canvas, rnd: random.Random, op, frame: int = 0) -> None:
    levels = op["levels"]
    for n in range(op["count"]):
        cells = place(canvas, rnd, rnd.choice(op["stamps"]))
        if not cells:
            continue
        canvas.claimed.update(cells)
        level = levels[(frame + n) % len(levels)]
        if level is not None:
            canvas.paint(cells, resolve_color(level, canvas.base), claim=False)


# Ops that take the frame index. The rest ignore it, so they hold still in an animated variant.
ANIMATED_OPS = {"ripples": op_ripples, "twinkle": op_twinkle}
OPS = {"blotch": op_blotch, "specks": op_specks, "pebbles": op_pebbles, "hashed": op_hashed, "seam": op_seam, "crack": op_crack, "lattice": op_lattice, **ANIMATED_OPS}


def variant_ops(variant) -> tuple[list, int]:
    """A variant's ops and frame count — a plain list is a still variant, one frame."""
    if isinstance(variant, dict):
        return variant["ops"], variant["frames"]
    return variant, 1


def draw_variant(name: str, k: int, base: tuple[int, int, int], frame: int) -> Image.Image:
    # Seeded per terrain and variant, and re-seeded per frame, so every frame places its features
    # in the same spots and only the animated ops differ between frames.
    rnd = random.Random(f"{name}:{k}")
    canvas = Canvas(base)
    ops, _ = variant_ops(VARIANTS[name][k])
    for op in ops:
        if op["op"] in ANIMATED_OPS:
            ANIMATED_OPS[op["op"]](canvas, rnd, op, frame)
        else:
            OPS[op["op"]](canvas, rnd, op)
    return canvas.image


def animated_variants(name: str) -> list[int]:
    return [k for k, v in enumerate(VARIANTS.get(name, [])) if variant_ops(v)[1] > 1]


def draw_variant_strip(name: str, base: tuple[int, int, int]) -> Image.Image:
    strip = Image.new("RGBA", (TILE * VARIANT_COUNT, TILE), (0, 0, 0, 0))
    for k in range(VARIANT_COUNT):
        strip.alpha_composite(draw_variant(name, k, base, 0), (k * TILE, 0))
    return strip


def draw_frames_strip(name: str, base: tuple[int, int, int]) -> Image.Image:
    rows = animated_variants(name)
    most = max(variant_ops(VARIANTS[name][k])[1] for k in rows)
    strip = Image.new("RGBA", (TILE * most, TILE * len(rows)), (0, 0, 0, 0))
    for r, k in enumerate(rows):
        for f in range(variant_ops(VARIANTS[name][k])[1]):
            strip.alpha_composite(draw_variant(name, k, base, f), (f * TILE, r * TILE))
    return strip


def pattern_tile(name: str, base: tuple[int, int, int]) -> list[list[tuple[int, int, int]]]:
    """The terrain's PATTERNS drawn onto one full 16x16 tile, starting from the flat terrain colour."""
    tile = [[base] * TILE for _ in range(TILE)]  # tile[y][x]
    for op in PATTERNS[name]:
        kind = op["op"]
        for y in range(TILE):
            for x in range(TILE):
                here = tile[y][x]
                if kind == "boards":
                    board, row = divmod(y, op["height"])
                    tone = op["tones"][board % len(op["tones"])]
                    joint = op["joints"][board % len(op["joints"])]
                    if row == op["height"] - 1:
                        here = resolve_color(op["seam"], base)
                    elif x == joint:
                        here = resolve_color(op["joint"], base)
                    elif joint is not None and x == (joint + 1) % TILE:
                        here = resolve_color(op["light"], darken(base, tone))
                    else:
                        here = darken(base, tone)
                elif kind == "checker":
                    if ((x // op["size"]) + (y // op["size"])) % 2:
                        here = resolve_color(op["color"], base)
                elif kind == "grid":
                    s = op["size"]
                    if x % s == s - 1 or y % s == s - 1:
                        here = resolve_color(op["color"], base)
                    elif x % s == 0 or y % s == 0:
                        here = resolve_color(op["light"], base)
                elif kind == "weave":
                    if pixel_hash(x, y, op["salt"]) < op["chance"]:
                        here = resolve_color(op["color"], here)
                elif kind == "motif":
                    (sx, sy), (ox, oy) = op["spacing"], op["offset"]
                    if any((x - dx - ox) % sx == 0 and (y - dy - oy) % sy == 0 for dx, dy in op["stamp"]):
                        here = resolve_color(op["color"], base)
                tile[y][x] = here
    return tile


def apply_pattern(sheet: Image.Image, name: str, base: tuple[int, int, int]) -> int:
    """Lays the terrain's pattern over every opaque pixel of its flat colour; returns how many."""
    tile = pattern_tile(name, base)
    px = sheet.load()
    laid = 0
    for y in range(sheet.height):
        for x in range(sheet.width):
            r, g, b, a = px[x, y]
            if a == 255 and (r, g, b) == base:
                px[x, y] = (*tile[y % TILE][x % TILE], 255)
                laid += 1
    return laid


# Which sides (and, for the inner corners and diagonals, which corners) of each tile in the 15-tile
# layout face the background — the same slots the template's ragged pieces fill.
RECT_LAYOUT = {
    (0, 0): ("NW", ""), (1, 0): ("N", ""), (2, 0): ("NE", ""),
    (0, 1): ("W", ""), (1, 1): ("", ""), (2, 1): ("E", ""),
    (0, 2): ("SW", ""), (1, 2): ("S", ""), (2, 2): ("SE", ""),
    (3, 0): ("", "SE"), (4, 0): ("", "SW"), (3, 1): ("", "NE"), (4, 1): ("", "NW"),
    (3, 2): ("", "NE SW"), (4, 2): ("", "NW SE"),
}


def rect_sheet(name: str, base: tuple[int, int, int]):
    """A straight-edged 15-tile sheet for a RECTS terrain, laid out like the template's."""
    cfg = RECTS[name]
    outline = resolve_color(cfg["outline"], base)
    border = hex_to_rgb(cfg["border_color"])
    sheet = Image.new("RGBA", (5 * TILE, 3 * TILE), (0, 0, 0, 0))
    px = sheet.load()
    for (col, row), (sides, corners) in RECT_LAYOUT.items():
        for y in range(TILE):
            for x in range(TILE):
                gaps = {"N": y, "S": TILE - 1 - y, "W": x, "E": TILE - 1 - x}
                d = min([gaps[s] for s in sides] or [TILE])
                for corner in corners.split():
                    d = min(d, max(gaps[corner[0]], gaps[corner[1]]))
                if d < cfg["inset"]:
                    continue
                d -= cfg["inset"]
                color = outline if d < 1 else border if d < 1 + cfg["border"] else base
                px[col * TILE + x, row * TILE + y] = (*color, 255)
    return sheet, 0, 0, outline


def decal_sheet(name: str) -> Image.Image:
    """A DECALS sheet: each cell one transparent overlay, `columns` to a row."""
    cfg = DECALS[name]
    base = hex_to_rgb(REPLACEMENTS[name])
    cols = cfg["columns"]
    rows = -(-len(cfg["cells"]) // cols)
    sheet = Image.new("RGBA", (cols * TILE, rows * TILE), (0, 0, 0, 0))
    for k, (_, ops) in enumerate(cfg["cells"]):
        rnd = random.Random(f"{name}:{k}")
        canvas = Canvas(base)
        for op in ops:
            OPS[op["op"]](canvas, rnd, op)
        sheet.alpha_composite(canvas.image, ((k % cols) * TILE, (k // cols) * TILE))
    return sheet


def variant_strip_path(name: str, staged: bool = False) -> Path:
    return (STAGING_DIR if staged else VARIANTS_DIR) / f"{name}-variants.png"


def frames_strip_path(name: str, staged: bool = False) -> Path:
    return (STAGING_DIR if staged else VARIANTS_DIR) / f"{name}-frames.png"


def write_animations(name: str, animations) -> None:
    """Sets (or removes) the `animations` block on this sheet's tilesets.json entry."""
    registry = json.loads(REGISTRY.read_text())
    for entry in registry["tilesets"]:
        if entry["name"] != name:
            continue
        if animations:
            entry["animations"] = animations
        else:
            entry.pop("animations", None)
    REGISTRY.write_text(json.dumps(registry, indent=2) + "\n")


def write_entry_key(name: str, key: str, value) -> None:
    """Sets one key on this sheet's tilesets.json entry."""
    registry = json.loads(REGISTRY.read_text())
    for entry in registry["tilesets"]:
        if entry["name"] == name:
            entry[key] = value
    REGISTRY.write_text(json.dumps(registry, indent=2) + "\n")


def main(argv: list[str]) -> None:
    redraw = "--redraw-variants" in argv
    staged = "--out" in argv
    only = {a for a in argv if not a.startswith("--")}
    template = Image.open(TEMPLATE).convert("RGBA")
    out_dir = STAGING_DIR if staged else OUTPUT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    VARIANTS_DIR.mkdir(parents=True, exist_ok=True)
    imported = {e["name"] for e in json.loads(REGISTRY.read_text())["tilesets"]}

    for name, color in REPLACEMENTS.items():
        if staged != (name not in imported) or (staged and only and name not in only):
            if not staged:
                print(f"{name}: not imported (no tilesets.json entry) — skipped; build with --out")
            continue
        if name in DECALS:
            path = out_dir / f"{OUTPUT_PREFIX}{name}.png"
            decal_sheet(name).save(path)
            if not staged:
                write_entry_key(name, "decals", [n for n, _ in DECALS[name]["cells"]])
            print(f"{path.name}: {len(DECALS[name]['cells'])} decals")
            continue
        base = hex_to_rgb(color)
        sheet, replaced, mid_replaced, mid_target = rect_sheet(name, base) if name in RECTS else recolor(template, base)
        extra = ""
        if name in PATTERNS:
            extra += f" + pattern ({apply_pattern(sheet, name, base)} px)"

        if name in VARIANTS:
            wants_redraw = staged or (redraw and (not only or name in only))
            strip_path = variant_strip_path(name, staged)
            if not strip_path.exists() or wants_redraw:
                draw_variant_strip(name, base).save(strip_path)
                extra += f" (drew {strip_path.relative_to(HERE)})"
            strip = Image.open(strip_path).convert("RGBA")

            animated = animated_variants(name)
            frames = None
            if animated:
                frames_path = frames_strip_path(name, staged)
                if not frames_path.exists() or wants_redraw:
                    draw_frames_strip(name, base).save(frames_path)
                    extra += f" (drew {frames_path.relative_to(HERE)})"
                frames = Image.open(frames_path).convert("RGBA")

            center = sheet.crop((CENTER[0] * TILE, CENTER[1] * TILE, (CENTER[0] + 1) * TILE, (CENTER[1] + 1) * TILE))

            def over_center(overlay: Image.Image) -> Image.Image:
                tile = center.copy()
                tile.alpha_composite(overlay)
                return tile

            # Row 3: the plain centre tile under each overlay in turn — an animated variant's
            # frame 0, so the gid a map stores is the animation's first frame.
            grown = Image.new("RGBA", (sheet.width, sheet.height + TILE), (0, 0, 0, 0))
            grown.paste(sheet, (0, 0))
            for k in range(VARIANT_COUNT):
                if k in animated:
                    r = animated.index(k)
                    overlay = frames.crop((0, r * TILE, TILE, (r + 1) * TILE))
                else:
                    overlay = strip.crop((k * TILE, 0, (k + 1) * TILE, TILE))
                grown.paste(over_center(overlay), (k * TILE, sheet.height))
            sheet = grown
            extra = f" + {VARIANT_COUNT} centre variants" + extra

            # The shipped frames sheet: every animated variant's frames over the plain centre, one
            # row each, and the gid -> frame-index map TilesetSystem plays them from.
            animations = None
            if animated:
                registry = {e["name"]: e for e in json.loads(REGISTRY.read_text())["tilesets"]}
                # Staged sheets have no gid yet, so their animations use sheet-local tile ids.
                firstgid = 0 if staged else registry[name]["firstgid"]
                cols = frames.width // TILE
                out = Image.new("RGBA", frames.size, (0, 0, 0, 0))
                tiles = {}
                for r, k in enumerate(animated):
                    count = variant_ops(VARIANTS[name][k])[1]
                    for f in range(count):
                        out.paste(over_center(frames.crop((f * TILE, r * TILE, (f + 1) * TILE, (r + 1) * TILE))),
                                  (f * TILE, r * TILE))
                    gid = firstgid + 3 * 5 + k  # row 3 starts at local tile 15
                    tiles[str(gid)] = [r * cols + f for f in range(count)]
                frames_out = out_dir / f"{OUTPUT_PREFIX}{name}-frames.png"
                out.save(frames_out)
                animations = {
                    "image": f"/sprites/tiles/ground/{frames_out.name}",
                    "frameDuration": FRAME_DURATION,
                    "tiles": tiles,
                }
                extra += f", {len(animated)} animated ({frames_out.name})"
            if staged:
                if animations:
                    (out_dir / f"{name}-animations.json").write_text(json.dumps(animations, indent=2) + "\n")
            else:
                write_animations(name, animations)

        path = out_dir / f"{OUTPUT_PREFIX}{name}.png"
        sheet.save(path)
        mid_hex = "#%02x%02x%02x" % mid_target
        print(f"{path.name}: {color} ({replaced} px) + mid {mid_hex} ({mid_replaced} px){extra}")


if __name__ == "__main__":
    main(sys.argv[1:])
