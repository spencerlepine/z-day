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
    # Trailer floors — cheap mobile-home finishes (`CONFIG.floorSets.trailer`).
    "linoleum-faux-wood": "#9a7752",
    "carpet-thin": "#7c7262",
    "floor-rust": "#5a3a22",
    # Rustic floors — cabins, sheds, ranger station, barn loft, farmhouse (`CONFIG.floorSets.cabin`).
    "rustic-plank": "#5e4630",
    "rug-braided": "#7a4636",
    "cabin-floor-decals": "#4a3c2c",
    # Garage / shop floor decals — oil, tire marks, drains, painted lines (`CONFIG.floorSets.garage`).
    "floor-garage": "#6e6a64",
    # Commercial vinyl tile — storefronts, kiosk, gun shop, diner, pharmacy (`CONFIG.floorSets.storefront`).
    "vinyl-checker": "#c4bca6",
    "vinyl-plain": "#aeaa9c",
    "storefront-floor-decals": "#4a3c2c",
    # Ugly patterned motel carpet — the classic hides-the-stains print (`CONFIG.floorSets.motel`).
    "carpet-motel-burgundy": "#5a2430",
    "carpet-motel-brown": "#4e3424",
    # Government-green sheet linoleum — ranger station office, institutional rooms (`CONFIG.floorSets['ranger-station']`).
    "linoleum-green": "#7e8c6c",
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
#   hole    — a ragged hole of `radius` (min, max): `void` inside, a torn `rim`, `flake` rust round it
#             (floor-rust decals — see op_hole)
#   grate   — a square floor drain of `size` px: `rim` collar (`rim_light` upper-left), `slot` rows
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
    "linoleum-green": [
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
    "linoleum-faux-wood": [
        # 1 — a peeled corner, the white backing showing
        [
            {"op": "pebbles", "fill": "#c8bca0", "light": "#ddd4be", "shadow": ("shade", 0.66), "count": 1, "size": [(3, 2), (4, 2)]},
            {"op": "specks", "color": ("shade", 0.84), "count": 2, "stamps": [DOT]},
        ],
        # 2 — black heel scuffs on the print
        [
            {"op": "specks", "color": "#2a2622", "alpha": 0.5, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], DIAG]},
        ],
        # 3 — a split in the sheet
        [
            {"op": "crack", "color": ("shade", 0.6), "count": 1, "length": (7, 10), "branches": (0, 1), "branch_length": (2, 3)},
            {"op": "specks", "color": ("shade", 1.16), "count": 2, "stamps": [DASH_H]},
        ],
        # 4 — a dark water stain soaked into the print
        [
            {"op": "blotch", "color": "#2a1a0c", "alpha": 0.26, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#2a1a0c", "alpha": 0.4, "count": 3, "stamps": [DOT]},
        ],
    ],
    "carpet-thin": [
        # 1 — worn threadbare, the backing weave showing
        [
            {"op": "blotch", "color": "#c8bca4", "alpha": 0.14, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#4a4236", "alpha": 0.35, "count": 4, "stamps": [DASH_H]},
        ],
        # 2 — a brown spill ring
        [
            {"op": "blotch", "color": "#3a2814", "alpha": 0.28, "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": "#3a2814", "alpha": 0.14, "count": 1, "radius": (1, 2)},
        ],
        # 3 — a cigarette burn and crumbs
        [
            {"op": "specks", "color": "#1a1410", "count": 1, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)]]},
            {"op": "specks", "color": ("shade", 1.24), "count": 3, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 0.7), "count": 2, "stamps": [DOT]},
        ],
        # 4 — a dark matted, greasy patch
        [
            {"op": "blotch", "color": "#1e1a12", "alpha": 0.26, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#4a3a1a", "alpha": 0.18, "count": 1, "radius": (2, 3)},
        ],
    ],
    "rustic-plank": [
        # 1 — knotty: dark knots with darker grain drawn out beside them
        [
            {"op": "specks", "color": ("shade", 0.50), "count": 2, "stamps": [[(0, 0), (1, 0)], [(0, 0), (1, 0), (0, 1), (1, 1)]]},
            {"op": "specks", "color": ("shade", 0.74), "count": 4, "stamps": [[(0, 0), (1, 0), (2, 0)], DASH_H]},
        ],
        # 2 — weathered: a grey sun-bleached patch, a split running along the grain
        [
            {"op": "blotch", "color": "#b8b0a0", "alpha": 0.15, "count": 1, "radius": (4, 6)},
            {"op": "specks", "color": ("shade", 0.66), "count": 1, "stamps": [[(0, 0), (1, 0), (2, 0), (3, 0)]]},
            {"op": "specks", "color": ("shade", 1.18), "count": 2, "stamps": [DASH_H]},
        ],
        # 3 — square nail heads and boot-heel gouges
        [
            {"op": "specks", "color": "#2a2622", "count": 2, "stamps": [DOT]},
            {"op": "specks", "color": ("shade", 1.24), "count": 3, "stamps": [DIAG, ANTI, [(0, 0), (1, 0), (2, 1)]]},
            {"op": "specks", "color": ("shade", 0.78), "count": 2, "stamps": [DOT]},
        ],
        # 4 — stained: a dark soaked-in spill, the boards blackened round it
        [
            {"op": "blotch", "color": "#1a1008", "alpha": 0.34, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#1a1008", "alpha": 0.22, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 0.62), "count": 2, "stamps": [DOT]},
        ],
    ],
    "rug-braided": [
        # 1 — a dark spill soaked into the braid
        [
            {"op": "blotch", "color": "#180c08", "alpha": 0.30, "count": 1, "radius": (2, 4)},
        ],
        # 2 — worn flat and faded where feet went
        [
            {"op": "blotch", "color": "#d8c8a8", "alpha": 0.18, "count": 1, "radius": (3, 5)},
        ],
        # 3 — a frayed loose strand
        [
            {"op": "specks", "color": "#a89a7a", "count": 1, "stamps": [[(0, 0), (1, 1), (2, 1), (3, 2), (4, 2)]]},
            {"op": "specks", "color": "#5a3428", "count": 1, "stamps": [[(0, 0), (1, 0), (2, 1)]]},
        ],
        # 4 — ash and lint trodden in from the hearth
        [
            {"op": "specks", "color": "#8a8680", "alpha": 0.7, "count": 4, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#1e1a16", "alpha": 0.6, "count": 2, "stamps": [DOT]},
        ],
    ],
    "vinyl-checker": [
        # 1 — black heel and cart-wheel scuffs
        [
            {"op": "specks", "color": "#22201e", "alpha": 0.5, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], ANTI]},
        ],
        # 2 — a chipped tile corner, the black adhesive showing
        [
            {"op": "pebbles", "fill": "#2e2a26", "light": "#4a4640", "shadow": ("shade", 0.8), "count": 1, "size": [(2, 2), (3, 2)]},
            {"op": "specks", "color": ("shade", 0.84), "count": 2, "stamps": [DOT]},
        ],
        # 3 — a cracked tile
        [
            {"op": "crack", "color": ("shade", 0.6), "count": 1, "length": (6, 9), "branches": (0, 1), "branch_length": (2, 3)},
        ],
        # 4 — stained: a dark tracked-in grime patch
        [
            {"op": "blotch", "color": "#3a3020", "alpha": 0.24, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#2a2418", "alpha": 0.45, "count": 3, "stamps": [DOT]},
        ],
    ],
    "vinyl-plain": [
        # 1 — black heel scuffs
        [
            {"op": "specks", "color": "#22201e", "alpha": 0.5, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], DIAG]},
        ],
        # 2 — a lifted, chipped edge
        [
            {"op": "pebbles", "fill": "#2e2a26", "light": "#4a4640", "shadow": ("shade", 0.8), "count": 1, "size": [(3, 1), (3, 2)]},
            {"op": "specks", "color": ("shade", 1.1), "count": 2, "stamps": [DASH_H]},
        ],
        # 3 — a split in the tile
        [
            {"op": "crack", "color": ("shade", 0.62), "count": 1, "length": (7, 10), "branches": (0, 1), "branch_length": (2, 3)},
        ],
        # 4 — stained: yellowed wax build-up and grime
        [
            {"op": "blotch", "color": "#6a5420", "alpha": 0.22, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#3a3020", "alpha": 0.4, "count": 3, "stamps": [DOT]},
        ],
    ],
    "carpet-motel-burgundy": [
        # 1 — trodden flat between the bed and the door, the print faded
        [
            {"op": "blotch", "color": "#d8c4b0", "alpha": 0.13, "count": 1, "radius": (4, 6)},
        ],
        # 2 — cigarette burns, melted black pits with a scorched ring
        [
            {"op": "specks", "color": "#120c0a", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)], DASH_H]},
            {"op": "specks", "color": "#2a1810", "alpha": 0.6, "count": 3, "stamps": [DOT]},
        ],
        # 3 — a spilled-soda ring and ice-bucket water mark
        [
            {"op": "blotch", "color": "#3a1c10", "alpha": 0.24, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#3a1c10", "alpha": 0.4, "count": 3, "stamps": [DOT, DASH_H]},
        ],
        # 4 — stained: a dark soaked-in patch the print half hides
        [
            {"op": "blotch", "color": "#140a08", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#2a1a0c", "alpha": 0.2, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#140a08", "alpha": 0.5, "count": 2, "stamps": [DOT]},
        ],
    ],
    "carpet-motel-brown": [
        # 1 — trodden flat and sun-faded
        [
            {"op": "blotch", "color": "#e0c8a0", "alpha": 0.13, "count": 1, "radius": (4, 6)},
        ],
        # 2 — cigarette burns
        [
            {"op": "specks", "color": "#100a06", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)], DASH_H]},
            {"op": "specks", "color": "#2a1a0e", "alpha": 0.6, "count": 3, "stamps": [DOT]},
        ],
        # 3 — a coffee spill ring
        [
            {"op": "blotch", "color": "#2a1608", "alpha": 0.26, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#2a1608", "alpha": 0.4, "count": 3, "stamps": [DOT, DASH_H]},
        ],
        # 4 — stained: a dark greasy matted patch
        [
            {"op": "blotch", "color": "#120a04", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#4a3a1a", "alpha": 0.18, "count": 1, "radius": (2, 3)},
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
#   grid    — `size`-px tiles: grout `color` on each tile's last row and column, `light` on its first (None: none)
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
    "linoleum-green": [
        {"op": "checker", "size": 8, "color": ("mix", "#5c6a50", 0.45)},
        {"op": "weave", "color": ("shade", 0.94), "chance": 0.05, "salt": 33},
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
    # Printed wood: flat low-contrast boards with no real joint lip, and grain that repeats like a print.
    "linoleum-faux-wood": [
        {"op": "boards", "height": 4, "seam": ("shade", 0.82), "joint": ("shade", 0.86), "light": ("shade", 1.0),
         "joints": [3, 11, 7, 14], "tones": [1.0, 0.96, 1.03, 0.98]},
        {"op": "motif", "color": ("shade", 0.9), "stamp": [(0, 0), (1, 0), (2, 0)], "spacing": (8, 4), "offset": (1, 1)},
        {"op": "motif", "color": ("shade", 1.06), "stamp": [(0, 0), (1, 0)], "spacing": (8, 4), "offset": (5, 2)},
    ],
    # Cheap flat loop pile: a fine regular rib under sparse speckle.
    "carpet-thin": [
        {"op": "motif", "color": ("shade", 0.94), "stamp": DOT, "spacing": (2, 2), "offset": (0, 0)},
        {"op": "weave", "color": ("shade", 0.88), "chance": 0.10, "salt": 71},
        {"op": "weave", "color": ("shade", 1.06), "chance": 0.05, "salt": 72},
    ],
    # Rougher than wood-plank: deep seams, boards of very different tones, coarse grain.
    "rustic-plank": [
        {"op": "boards", "height": 4, "seam": ("shade", 0.52), "joint": ("shade", 0.66), "light": ("shade", 1.10),
         "joints": [3, 11, None, 7], "tones": [1.0, 0.86, 1.10, 0.92]},
        {"op": "weave", "color": ("shade", 0.80), "chance": 0.10, "salt": 91},
        {"op": "weave", "color": ("shade", 1.12), "chance": 0.05, "salt": 92},
    ],
    # The braided rug's field: its long rings read as stripes (period 4 divides 16 — no tile seam).
    "rug-braided": [
        {"op": "motif", "color": "#5e6a52", "stamp": DOT, "spacing": (1, 4), "offset": (0, 0)},
        {"op": "motif", "color": "#9c8448", "stamp": DOT, "spacing": (1, 4), "offset": (0, 2)},
        {"op": "weave", "color": ("shade", 0.80), "chance": 0.12, "salt": 93},
    ],
    # 90s commercial checker: 8px cream / grey-blue tiles, a faint grout line, speckled chips.
    "vinyl-checker": [
        {"op": "checker", "size": 8, "color": ("mix", "#5e7288", 0.62)},
        {"op": "weave", "color": ("shade", 0.9), "chance": 0.08, "salt": 101},
        {"op": "weave", "color": ("shade", 1.08), "chance": 0.05, "salt": 102},
        {"op": "grid", "size": 8, "color": ("shade", 0.8), "light": None},
    ],
    # Plain speckled VCT: 8px tiles, a faint grout line, dark and light chips through the colour.
    "vinyl-plain": [
        {"op": "weave", "color": ("shade", 0.86), "chance": 0.12, "salt": 111},
        {"op": "weave", "color": ("shade", 1.1), "chance": 0.08, "salt": 112},
        {"op": "weave", "color": ("mix", "#6a7a6e", 0.5), "chance": 0.04, "salt": 113},
        {"op": "grid", "size": 8, "color": ("shade", 0.86), "light": ("shade", 1.02)},
    ],
    # 90s motel carpet: burgundy pile, teal diamond outlines round a gold pip, navy crosses between
    # (period 8 divides 16 — no tile seam).
    "carpet-motel-burgundy": [
        {"op": "weave", "color": ("shade", 0.86), "chance": 0.16, "salt": 121},
        {"op": "motif", "color": ("mix", "#2e7a74", 0.7), "spacing": (8, 8), "offset": (4, 4),
         "stamp": [(0, -2), (1, -1), (2, 0), (1, 1), (0, 2), (-1, 1), (-2, 0), (-1, -1)]},
        {"op": "motif", "color": ("mix", "#c8a040", 0.75), "stamp": DOT, "spacing": (8, 8), "offset": (4, 4)},
        {"op": "motif", "color": ("mix", "#283a5a", 0.65), "stamp": [(0, -1), (-1, 0), (0, 0), (1, 0), (0, 1)],
         "spacing": (8, 8), "offset": (0, 0)},
        {"op": "weave", "color": ("shade", 1.12), "chance": 0.05, "salt": 122},
    ],
    # The other colourway: brown pile, an orange diagonal lattice, a mustard diamond in every cell.
    "carpet-motel-brown": [
        {"op": "weave", "color": ("shade", 0.86), "chance": 0.16, "salt": 131},
        {"op": "motif", "color": ("mix", "#c0682a", 0.45), "spacing": (8, 8), "offset": (0, 0),
         "stamp": [(k, k) for k in range(8)] + [(k, -k) for k in range(1, 8)]},
        {"op": "motif", "color": ("mix", "#c8a038", 0.7), "stamp": [(0, -1), (-1, 0), (0, 0), (1, 0), (0, 1)],
         "spacing": (8, 8), "offset": (4, 0)},
        {"op": "motif", "color": ("mix", "#c8a038", 0.7), "stamp": [(0, -1), (-1, 0), (0, 0), (1, 0), (0, 1)],
         "spacing": (8, 8), "offset": (0, 4)},
        {"op": "motif", "color": ("shade", 0.7), "stamp": DOT, "spacing": (8, 8), "offset": (4, 0)},
        {"op": "motif", "color": ("shade", 0.7), "stamp": DOT, "spacing": (8, 8), "offset": (0, 4)},
        {"op": "weave", "color": ("shade", 1.1), "chance": 0.05, "salt": 132},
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
    # A braided rag rug: `bands` (one colour per px ring, in from the outline) instead of one border,
    # each ring twisted by a `braid` shade every other pixel, and outer corners `round`ed to an oval-ish rim.
    "rug-braided": {"inset": 1, "outline": ("shade", 0.42), "round": 7, "braid": 0.78,
                    "bands": ["#9c8448", "#9c8448", "#5e6a52", "#5e6a52", "#a89a7a", "#8a4a36", "#8a4a36"]},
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
    # Trailer floor damage: rusted-through holes (visual only — no fall), rust, and the stains the
    # trailer set shares names with on floor-stains.
    "floor-rust": {"columns": 5, "cells": [
        # 0 — a big rusted-through hole, a joist across the dark below
        ("rust_hole_large", [
            {"op": "hole", "radius": (4, 5), "void": "#0e0c0a", "below": "#2a2218", "rim": "#6a3418",
             "rim_light": "#a0562a", "flake": "#7a3a18", "joist": "#3e3022"},
        ]),
        # 1 — a small rust hole
        ("rust_hole", [
            {"op": "hole", "radius": (2, 3), "void": "#0e0c0a", "below": "#2a2218", "rim": "#6a3418",
             "rim_light": "#a0562a", "flake": "#7a3a18"},
        ]),
        # 2 — a rust bloom eaten up through the floor, pitted
        ("rust_patch", [
            {"op": "blotch", "color": "#6a3418", "alpha": 0.45, "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": "#9a5226", "alpha": 0.35, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#2a1408", "alpha": 0.7, "count": 4, "stamps": [DOT]},
        ]),
        # 3 — loose rust flakes
        ("rust_flakes", [
            {"op": "specks", "color": "#8a4a22", "count": 4, "stamps": [DOT, DASH_H, DIAG]},
            {"op": "specks", "color": "#5a2a12", "count": 3, "stamps": [DOT]},
        ]),
        # 4 — a sagging soft spot where the subfloor rotted
        ("soft_spot", [
            {"op": "blotch", "color": "#1a120a", "alpha": 0.3, "count": 1, "radius": (4, 5)},
            {"op": "crack", "color": "#1a120a", "alpha": 0.55, "count": 1, "length": (5, 8), "branches": (1, 1), "branch_length": (2, 2)},
        ]),
        # 5 — a small water stain
        ("water_stain", [
            {"op": "blotch", "color": "#3a2c1c", "alpha": 0.22, "count": 1, "radius": (2, 3)},
        ]),
        # 6 — a big tide-ringed water stain from the leaking roof
        ("water_stain_large", [
            {"op": "blotch", "color": "#3a2c1c", "alpha": 0.22, "count": 1, "radius": (5, 6)},
            {"op": "blotch", "color": "#5a4a34", "alpha": 0.10, "count": 1, "radius": (3, 4)},
        ]),
        # 7 — a grime smear
        ("grime", [
            {"op": "blotch", "color": "#1e1a14", "alpha": 0.24, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#1e1a14", "alpha": 0.40, "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 8 — crumbs
        ("crumbs", [
            {"op": "specks", "color": "#b89a5a", "count": 5, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#7a6038", "count": 3, "stamps": [DOT]},
        ]),
        # 9 — fallen ceiling-panel bits and pink insulation
        ("plaster", [
            {"op": "pebbles", "fill": "#c8c0b0", "light": "#dcd6c8", "shadow": "#4a4438", "count": 2, "size": [(2, 1), (2, 2)]},
            {"op": "specks", "color": "#c8909a", "alpha": 0.8, "count": 3, "stamps": [DOT, DASH_H]},
        ]),
    ]},
    # Rustic-floor decals (cabins, sheds, ranger station). A cell may be a SPAN — (name,
    # {"span": (w, h), "draw": art}) — one w x h-tile picture from SPAN_ART cut into cells named
    # `<name>_<col>_<row>`, which the map generator lays whole (`stamps` in CONFIG.floorSets).
    "cabin-floor-decals": {"columns": 3, "cells": [
        # 0-5 — a bear-skin rug, head west, legs splayed (3x2)
        ("bear_skin", {"span": (3, 2), "draw": "bear_skin"}),
        # 6 — ash and soot spilled from the hearth
        ("hearth_ash", [
            {"op": "blotch", "color": "#141210", "alpha": 0.30, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#8a8680", "alpha": 0.8, "count": 4, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#1a1614", "alpha": 0.7, "count": 3, "stamps": [DOT, DIAG]},
        ]),
        # 7 — wood chips and bark by the woodpile
        ("wood_chips", [
            {"op": "pebbles", "fill": "#9a7a52", "light": "#b89a6a", "shadow": "#2a2018", "count": 3, "size": [(2, 1), (1, 1), (3, 1)]},
            {"op": "specks", "color": "#4a3624", "count": 3, "stamps": [DIAG, DASH_H, DOT]},
        ]),
        # 8 — muddy boot prints tracked in
        ("mud_prints", [
            {"op": "specks", "color": "#2e2416", "alpha": 0.6, "count": 2,
             "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]]},
            {"op": "specks", "color": "#2e2416", "alpha": 0.35, "count": 2, "stamps": [DOT]},
        ]),
        # 9 — pine needles blown in under the door
        ("pine_needles", [
            {"op": "specks", "color": "#5a5a32", "count": 5, "stamps": [DIAG, ANTI, DASH_H, DASH_V]},
            {"op": "specks", "color": "#6a4a2a", "count": 2, "stamps": [DIAG, DOT]},
        ]),
        # 10 — candle wax drips
        ("candle_wax", [
            {"op": "pebbles", "fill": "#d8ccb0", "light": "#ece4d0", "shadow": "#5a5040", "count": 2, "size": [(1, 1), (2, 1), (2, 2)]},
            {"op": "specks", "color": "#c8bca0", "alpha": 0.8, "count": 2, "stamps": [DOT]},
        ]),
        # 11 — spent shell casings (somebody held out here)
        ("shell_casings", [
            {"op": "specks", "color": "#b8903a", "count": 3, "stamps": [DASH_H, DASH_V, DIAG]},
            {"op": "specks", "color": "#6a4a1a", "count": 2, "stamps": [DOT]},
        ]),
    ]},
    # Garage / shop / vehicle-bay floor decals (detached garage, auto repair shop, motor pool, truck
    # bay). The painted lines are 1x3 SPANs — top end, a middle that repeats, bottom end — that the
    # map generator runs down a zone (`lines` in CONFIG.floorSets); the oil slick is a 2x2 stamp.
    "floor-garage": {"columns": 5, "cells": [
        # 0 — a few fresh oil drips
        ("oil_drip", [
            {"op": "specks", "color": "#0e0c0a", "alpha": 0.6, "count": 3, "stamps": [DOT, DASH_H, CROSS]},
            {"op": "specks", "color": "#3a3e48", "alpha": 0.5, "count": 1, "stamps": [DOT]},
        ]),
        # 1 — an oil stain soaked into the slab, a faint sheen on it
        ("oil_stain", [
            {"op": "blotch", "color": "#121010", "alpha": 0.4, "count": 1, "radius": (2, 3)},
            {"op": "blotch", "color": "#0a0808", "alpha": 0.3, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#4a4e5e", "alpha": 0.45, "count": 1, "stamps": [DASH_H]},
        ]),
        # 2 — a big old oil puddle with a tide ring
        ("oil_stain_large", [
            {"op": "blotch", "color": "#121010", "alpha": 0.3, "count": 1, "radius": (5, 6)},
            {"op": "blotch", "color": "#0a0808", "alpha": 0.35, "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": "#4a4e5e", "alpha": 0.4, "count": 2, "stamps": [DASH_H, DOT]},
        ]),
        # 3 — black tire marks, two parallel rubber smears
        ("tire_marks", [
            {"op": "specks", "color": "#141210", "alpha": 0.35, "count": 2,
             "stamps": [[(0, y) for y in range(7)] + [(1, y) for y in range(1, 6)]]},
        ]),
        # 4 — a square floor drain, slotted grate in a steel collar
        ("drain_grate", [
            {"op": "grate", "size": 8, "rim": "#4a4a48", "rim_light": "#8a8a84", "slot": "#0e0c0a"},
        ]),
        # 5 — kitty litter / sawdust thrown down on a spill
        ("kitty_litter", [
            {"op": "blotch", "color": "#121010", "alpha": 0.3, "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": "#b8ac88", "count": 7, "stamps": [DOT, DOT, DASH_H]},
            {"op": "specks", "color": "#8a8064", "count": 4, "stamps": [DOT]},
        ]),
        # 6 — scattered bolts, nuts and washers
        ("bolts", [
            {"op": "pebbles", "fill": "#6a6a68", "light": "#a8a8a2", "shadow": "#1a1814", "count": 3, "size": [(1, 1), (2, 1), (1, 2)]},
            {"op": "specks", "color": "#8a8a84", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)]]},
        ]),
        # 7 — wood shavings swept off the workbench
        ("sawdust", [
            {"op": "blotch", "color": "#a08a5e", "alpha": 0.25, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#c4a872", "count": 5, "stamps": [DOT, DIAG, DASH_H]},
            {"op": "specks", "color": "#8a6e44", "count": 2, "stamps": [DOT]},
        ]),
        # 8 — a grime smear
        ("grime", [
            {"op": "blotch", "color": "#1e1a14", "alpha": 0.24, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#1e1a14", "alpha": 0.40, "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 9 — dried paint drips from a knocked-over can
        ("paint_drips", [
            {"op": "blotch", "color": "#3a5a7a", "alpha": 0.55, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#3a5a7a", "alpha": 0.7, "count": 3, "stamps": [DOT, DASH_V]},
            {"op": "specks", "color": "#c8c4b4", "alpha": 0.6, "count": 2, "stamps": [DOT]},
        ]),
        # 10-12 — a yellow painted floor line, north end / repeating middle / south end
        ("paint_line", {"span": (1, 3), "draw": "paint_line"}),
        # 13-15 — the same line, scuffed and chipped
        ("paint_line_worn", {"span": (1, 3), "draw": "paint_line_worn"}),
        # 16-19 — a wide oil slick dripped from an engine (2x2)
        ("oil_slick", {"span": (2, 2), "draw": "oil_slick"}),
    ]},
    # Storefront floor decals (retail floors, stock rooms; reused by kiosk, gun shop, diner): the
    # entry doormats (3x1 spans laid inside the front door by `doormat` in CONFIG.floorSets), shop
    # debris, and copies of the stains / grit the stock room shares names with on other sheets.
    "storefront-floor-decals": {"columns": 5, "cells": [
        # 0-2 — a charcoal ribbed entry mat (3x1)
        ("doormat", {"span": (3, 1), "draw": "doormat"}),
        # 3-5 — the same mat, a corner curled up, walked flat and dirty
        ("doormat_worn", {"span": (3, 1), "draw": "doormat_worn"}),
        # 6-8 — a maroon carpet mat with a black rubber rim
        ("doormat_red", {"span": (3, 1), "draw": "doormat_red"}),
        # 9 — black heel and cart-wheel scuffs on the tile
        ("scuff_marks", [
            {"op": "specks", "color": "#1e1c1a", "alpha": 0.45, "count": 4,
             "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], [(0, 0), (1, 0), (2, 1), (3, 1)], ANTI]},
        ]),
        # 10 — dropped till receipts, curled, faint print lines
        ("receipts", [
            {"op": "specks", "color": "#e4e0d4", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 3)], [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1)]]},
            {"op": "specks", "color": "#9a968c", "count": 2, "stamps": [DOT, DASH_H]},
        ]),
        # 11 — trodden-on sale flyers, one yellow, one pink
        ("flyers", [
            {"op": "specks", "color": "#d8c060", "count": 1, "stamps": [[(x, y) for y in range(3) for x in range(4)]]},
            {"op": "specks", "color": "#d098a0", "count": 1, "stamps": [[(x, y) for y in range(3) for x in range(3)]]},
            {"op": "specks", "color": "#5a5448", "alpha": 0.6, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 12 — spilled pills round a tipped orange bottle
        ("pills", [
            {"op": "pebbles", "fill": "#c8782a", "light": "#e8a050", "shadow": "#2a1a10", "count": 1, "size": [(3, 2)]},
            {"op": "specks", "color": "#ece8dc", "count": 6, "stamps": [DOT, DOT, DASH_H]},
            {"op": "specks", "color": "#8ab0c8", "count": 2, "stamps": [DOT]},
        ]),
        # 13 — a stomped VHS cassette, its tape ribbon unspooled across the floor
        ("vhs_ribbon", [
            {"op": "pebbles", "fill": "#1e1e20", "light": "#4a4a4e", "shadow": "#0a0a0a", "count": 1, "size": [(4, 2)]},
            {"op": "specks", "color": "#3a2a1e", "count": 4,
             "stamps": [[(0, 0), (1, 1), (2, 1), (3, 2), (4, 2)], [(0, 0), (1, -1), (2, -1), (3, 0)], DIAG, ANTI]},
        ]),
        # 14 — a smashed bottle: brown and green shards, a glint
        ("bottle_glass", [
            {"op": "specks", "color": "#6a4a1e", "alpha": 0.85, "count": 3, "stamps": [DIAG, ANTI, DASH_H]},
            {"op": "specks", "color": "#3e6a3a", "alpha": 0.85, "count": 2, "stamps": [DIAG, DOT]},
            {"op": "specks", "color": "#eef0e4", "count": 2, "stamps": [DOT]},
        ]),
        # 15 — a dried, sticky booze puddle
        ("liquor_spill", [
            {"op": "blotch", "color": "#6a4a14", "alpha": 0.30, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#4a3008", "alpha": 0.22, "count": 1, "radius": (1, 2)},
        ]),
        # 16 — a flattened cardboard box scrap, tape across it
        ("cardboard", [
            {"op": "pebbles", "fill": "#9a7a4e", "light": "#b8966a", "shadow": "#2a2016", "count": 1, "size": [(6, 4), (5, 4)]},
            {"op": "specks", "color": "#c8bc96", "alpha": 0.8, "count": 1, "stamps": [[(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 17 — a grime smear
        ("grime", [
            {"op": "blotch", "color": "#1e1a14", "alpha": 0.24, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#1e1a14", "alpha": 0.40, "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 18 — a small water stain from the roof
        ("water_stain", [
            {"op": "blotch", "color": "#3a2c1c", "alpha": 0.22, "count": 1, "radius": (2, 3)},
        ]),
        # 19 — muddy boot prints
        ("boot_prints", [
            {"op": "specks", "color": "#3a2e20", "alpha": 0.55, "count": 2,
             "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]]},
        ]),
        # 20 — spilled grit
        ("grit", [
            {"op": "pebbles", "fill": "#6e6a62", "light": "#8e8a80", "shadow": "#2a2620", "count": 4, "size": [(1, 1), (2, 1)]},
            {"op": "specks", "color": "#4e4a44", "count": 4, "stamps": [DOT]},
        ]),
        # 21 — candy and snack wrappers
        ("wrappers", [
            {"op": "specks", "color": "#a8a090", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)], [(0, 0), (1, 0), (2, 0), (1, 1)]]},
            {"op": "specks", "color": "#8a3a30", "count": 1, "stamps": [[(0, 0), (1, 0), (1, 1)]]},
            {"op": "specks", "color": "#c8b878", "count": 2, "stamps": [DOT, DASH_H]},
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


def op_hole(canvas: Canvas, rnd: random.Random, op) -> None:
    # A ragged hole through the floor: `void` dark inside (a few `below` specks, an optional `joist`
    # row across it), a `rim` of torn edge — `rim_light` on its near (upper-left) side — and `flake`
    # rust bleeding out round it, part-transparent.
    r = rnd.randint(*op["radius"])
    cx = rnd.randint(1 + r, TILE - 2 - r) if TILE - 2 - r >= 1 + r else TILE // 2
    cy = rnd.randint(1 + r, TILE - 2 - r) if TILE - 2 - r >= 1 + r else TILE // 2
    joist_y = cy + rnd.choice((-1, 0, 1))
    for y in range(cy - r - 2, cy + r + 3):
        for x in range(cx - r - 2, cx + r + 3):
            if not Canvas.inside(x, y):
                continue
            d = (((x - cx) / (r + 0.5)) ** 2 + ((y - cy) / (r * 0.8 + 0.5)) ** 2) ** 0.5 * rnd.uniform(0.86, 1.14)
            if d <= 0.62:
                if "joist" in op and y == joist_y:
                    color = op["joist"]
                else:
                    color = op["below"] if rnd.random() < 0.12 else op["void"]
                canvas.paint([(x, y)], hex_to_rgb(color))
            elif d <= 1.0:
                near = (x - cx) + (y - cy) < 0
                canvas.paint([(x, y)], hex_to_rgb(op["rim_light"] if near else op["rim"]))
            elif d <= 1.45 and rnd.random() < 0.35:
                canvas.paint([(x, y)], hex_to_rgb(op["flake"]), alpha=0.55)


def op_grate(canvas: Canvas, rnd: random.Random, op) -> None:
    # A square floor drain `size` px wide near the tile's middle: a `rim` collar (`rim_light` on its
    # upper-left edges) round rows of dark `slot`s with rim-coloured bars between.
    s = op["size"]
    x0 = (TILE - s) // 2 + rnd.choice((-1, 0, 1))
    y0 = (TILE - s) // 2 + rnd.choice((-1, 0, 1))
    rim, light, slot = (hex_to_rgb(op[k]) for k in ("rim", "rim_light", "slot"))
    for y in range(y0, y0 + s):
        for x in range(x0, x0 + s):
            edge = x in (x0, x0 + s - 1) or y in (y0, y0 + s - 1)
            if edge:
                color = light if x == x0 or y == y0 else rim
            else:
                color = slot if (y - y0) % 2 == 1 else rim
            canvas.paint([(x, y)], color)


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
OPS = {"blotch": op_blotch, "specks": op_specks, "pebbles": op_pebbles, "hashed": op_hashed, "seam": op_seam, "crack": op_crack, "lattice": op_lattice, "hole": op_hole, "grate": op_grate, **ANIMATED_OPS}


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
                    elif op["light"] and (x % s == 0 or y % s == 0):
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
    # `bands` (one colour per px ring) replaces the single `border` band of `border_color`.
    bands = [hex_to_rgb(c) for c in cfg["bands"]] if "bands" in cfg else [hex_to_rgb(cfg["border_color"])] * cfg["border"]
    r = cfg.get("round", 0)
    sheet = Image.new("RGBA", (5 * TILE, 3 * TILE), (0, 0, 0, 0))
    px = sheet.load()
    for (col, row), (sides, corners) in RECT_LAYOUT.items():
        for y in range(TILE):
            for x in range(TILE):
                gaps = {"N": y, "S": TILE - 1 - y, "W": x, "E": TILE - 1 - x}
                d = min([gaps[s] for s in sides] or [TILE])
                if len(sides) == 2 and gaps[sides[0]] < r and gaps[sides[1]] < r:
                    d = r - ((r - gaps[sides[0]]) ** 2 + (r - gaps[sides[1]]) ** 2) ** 0.5
                for corner in corners.split():
                    d = min(d, max(gaps[corner[0]], gaps[corner[1]]))
                if d < cfg["inset"]:
                    continue
                d -= cfg["inset"]
                color = outline if d < 1 else bands[int(d) - 1] if d < 1 + len(bands) else base
                if "braid" in cfg and 1 <= d < 1 + len(bands) and (x + y) % 2:
                    color = darken(color, cfg["braid"])
                px[col * TILE + x, row * TILE + y] = (*color, 255)
    return sheet, 0, 0, outline


def draw_bear_skin(w: int, h: int) -> Image.Image:
    """A flat bear-skin rug seen from above, head west: body, splayed legs with pale claws, ears,
    a lighter muzzle, a stub tail. Dark-rimmed fur, a hashed lighter/darker coat, 1px clear margin."""
    fur, dark, light = hex_to_rgb("#4e3626"), hex_to_rgb("#24180e"), hex_to_rgb("#6e5038")
    muzzle, nose, claw = hex_to_rgb("#7e6248"), hex_to_rgb("#120c08"), hex_to_rgb("#d8ccb0")
    cy = h / 2 - 0.5

    def ellipse(x, y, cx, cy_, rx, ry):
        return ((x - cx) / rx) ** 2 + ((y - cy_) / ry) ** 2 <= 1.0

    def limb(x, y, x0, y0, x1, y1, width):
        # Distance from (x, y) to the segment (x0, y0)-(x1, y1).
        dx, dy = x1 - x0, y1 - y0
        t = max(0.0, min(1.0, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)))
        return ((x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2) ** 0.5 <= width

    legs = [(17, cy - 4, 14, 3), (17, cy + 4, 14, h - 4), (36, cy - 4, 40, 3), (36, cy + 4, 40, h - 4)]
    shape = set()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if (ellipse(x, y, 27, cy, 13, 8.5) or ellipse(x, y, 9, cy, 6.5, 5.5)
                    or ellipse(x, y, 11, cy - 5.5, 2.2, 2.2) or ellipse(x, y, 11, cy + 5.5, 2.2, 2.2)
                    or ellipse(x, y, 41, cy, 3, 2) or ellipse(x, y, 3.5, cy, 2.5, 2.2)
                    or any(limb(x, y, *leg, 2.4) for leg in legs)):
                shape.add((x, y))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for x, y in shape:
        edge = any((x + i, y + j) not in shape for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        n = pixel_hash(x, y, 101)
        color = dark if edge else light if n < 0.16 else darken(fur, 0.86) if n < 0.32 else fur
        if not edge and ellipse(x, y, 4.5, cy, 3, 2):
            color = muzzle
        px[x, y] = (*color, 255)
    # Spine shading down the back, eyes, nose, and claws at the tip of each paw.
    for x in range(16, 38):
        if (x, round(cy)) in shape and pixel_hash(x, 0, 102) < 0.6:
            px[x, round(cy)] = (*darken(fur, 0.78), 255)
    for x, y in ((8, round(cy) - 2), (8, round(cy) + 2), (2, round(cy)), (2, round(cy) + 1)):
        px[x, y] = (*nose, 255)
    for _, py, tx, ty in legs:
        step = -1 if ty < py else 1
        for dx in (-2, 0, 2):
            if 1 <= tx + dx < w - 1 and 1 <= ty + step < h - 1:
                px[tx + dx, ty + step] = (*claw, 255)
    return img


def draw_paint_line(w: int, h: int, worn: bool = False) -> Image.Image:
    """A 2px painted floor line running north-south down the middle column: square ends 3px inside
    the first and last cell, the middle cell edge to edge so it repeats. `worn` scuffs it — gaps,
    faded patches, tyre grime ground in."""
    paint, lit, grime = hex_to_rgb("#c8a43a"), hex_to_rgb("#dcbc54"), hex_to_rgb("#3a3428")
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    x0 = w // 2 - 1
    for y in range(3, h - 3):
        for x in (x0, x0 + 1):
            n = pixel_hash(x, y % TILE, 111 if worn else 110)
            if worn and n < 0.22:
                continue
            color = lit if x == x0 and n > 0.7 else paint
            alpha = 0.85
            if worn:
                color, alpha = (grime, 0.5) if n < 0.34 else (color, 0.55 if n < 0.6 else 0.75)
            px[x, y] = (*color, round(255 * alpha))
    return img


def draw_oil_slick(w: int, h: int) -> Image.Image:
    """A wide oil slick seen from above: a ragged dark pool of overlapping lobes, a blacker wet
    core, a few blue-violet sheen glints and drips flung off its edge. 1px clear margin."""
    oil, core, sheen = hex_to_rgb("#121010"), hex_to_rgb("#060505"), hex_to_rgb("#4a4e66")
    lobes = [(w * 0.48, h * 0.5, w * 0.34, h * 0.28), (w * 0.34, h * 0.4, w * 0.18, h * 0.2),
             (w * 0.64, h * 0.62, w * 0.2, h * 0.18), (w * 0.56, h * 0.32, w * 0.14, h * 0.12)]

    def depth(x, y):
        return min(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 for cx, cy, rx, ry in lobes)

    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            d = depth(x, y)
            n = pixel_hash(x, y, 121)
            if d <= 0.35:
                px[x, y] = (*core, round(255 * 0.6))
            elif d <= 0.8 or (d <= 1.0 and n < 0.6):
                px[x, y] = (*oil, round(255 * (0.42 if d <= 0.8 else 0.28)))
            elif d <= 1.6 and n < 0.04:
                px[x, y] = (*oil, round(255 * 0.5))
    for k in range(5):
        x = round(w * 0.3 + pixel_hash(k, 0, 122) * w * 0.4)
        y = round(h * 0.35 + pixel_hash(k, 1, 122) * h * 0.3)
        for dx in (0, 1) if k % 2 else (0,):
            if depth(x + dx, y) <= 0.8:
                px[x + dx, y] = (*sheen, round(255 * 0.55))
    return img


def draw_doormat(w: int, h: int, field: str = "#34373a", border: str = "#24262a", rib: float = 0.82,
                 worn: bool = False) -> Image.Image:
    """A store-entry mat seen from above, long side east-west: a dark rubber rim round a ribbed
    carpet field (a rib every other row), grit tracked in. `worn` curls one corner up, fades a
    walked-flat patch in the middle and grinds more dirt in. 2px clear margin top and bottom."""
    field_c, border_c, rim_c = hex_to_rgb(field), hex_to_rgb(border), hex_to_rgb("#141516")
    dirt, curl = hex_to_rgb("#5a4c38"), hex_to_rgb("#4a4c50")
    x0, x1, y0, y1 = 1, w - 2, 2, h - 3
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            d = min(x - x0, x1 - x, y - y0, y1 - y)
            if worn and x > x1 - 3 and y < y0 + 3 and (x1 - x) + (y - y0) < 3:
                color = curl if (x1 - x) + (y - y0) == 2 else None
                if color is None:
                    continue
            elif d == 0:
                color = rim_c
            elif d == 1:
                color = border_c
            else:
                color = darken(field_c, rib) if (y - y0) % 2 else field_c
                n = pixel_hash(x, y, 131 if worn else 130)
                if worn and abs(x - w / 2) < w * 0.22 and n < 0.55:
                    color = darken(color, 1.18)
                if n < (0.12 if worn else 0.05):
                    color = dirt
            px[x, y] = (*color, 255)
    return img


# Multi-tile decal pictures by `draw` name (a DECALS cell's {"span": (w, h), "draw": ...}).
SPAN_ART = {
    "bear_skin": draw_bear_skin,
    "paint_line": draw_paint_line,
    "paint_line_worn": lambda w, h: draw_paint_line(w, h, worn=True),
    "oil_slick": draw_oil_slick,
    "doormat": draw_doormat,
    "doormat_worn": lambda w, h: draw_doormat(w, h, worn=True),
    "doormat_red": lambda w, h: draw_doormat(w, h, field="#6a2c28", border="#2a2626", rib=0.86),
}


def decal_cells(name: str) -> list[tuple[str, Image.Image]]:
    """A DECALS sheet's cells in order, (name, 16x16 overlay) — a span's cut into `<name>_<col>_<row>`."""
    base = hex_to_rgb(REPLACEMENTS[name])
    cells = []
    for cell_name, spec in DECALS[name]["cells"]:
        if isinstance(spec, dict):
            sw, sh = spec["span"]
            art = SPAN_ART[spec["draw"]](sw * TILE, sh * TILE)
            for r in range(sh):
                for c in range(sw):
                    cells.append((f"{cell_name}_{c}_{r}", art.crop((c * TILE, r * TILE, (c + 1) * TILE, (r + 1) * TILE))))
            continue
        rnd = random.Random(f"{name}:{len(cells)}")
        canvas = Canvas(base)
        for op in spec:
            OPS[op["op"]](canvas, rnd, op)
        cells.append((cell_name, canvas.image))
    return cells


def decal_sheet(name: str) -> Image.Image:
    """A DECALS sheet: each cell one transparent overlay, `columns` to a row."""
    cells = decal_cells(name)
    cols = DECALS[name]["columns"]
    rows = -(-len(cells) // cols)
    sheet = Image.new("RGBA", (cols * TILE, rows * TILE), (0, 0, 0, 0))
    for k, (_, image) in enumerate(cells):
        sheet.alpha_composite(image, ((k % cols) * TILE, (k // cols) * TILE))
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
            names = [n for n, _ in decal_cells(name)]
            if not staged:
                write_entry_key(name, "decals", names)
            print(f"{path.name}: {len(names)} decals")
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
