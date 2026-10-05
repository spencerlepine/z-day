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
import math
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
    # Ploughed field crop rows, east-west furrows (the `crop-rows` PATTERN): growing, and gone to dead stalks.
    "crop-rows": "#4c3c2a",
    "crop-rows-dead": "#564a3a",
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
    # A weathered plywood sheet laid over a dirt floor — the scrap shanty (`CONFIG.floorSets.shanty`).
    "rug-plywood": "#8e7c5a",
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
    "floor-garage-pit": "#6e6a64",
    # Commercial vinyl tile — storefronts, kiosk, gun shop, diner, pharmacy (`CONFIG.floorSets.storefront`).
    "vinyl-checker": "#c4bca6",
    "vinyl-plain": "#aeaa9c",
    "storefront-floor-decals": "#4a3c2c",
    # Ugly patterned motel carpet — the classic hides-the-stains print (`CONFIG.floorSets.motel`).
    "carpet-motel-burgundy": "#5a2430",
    "carpet-motel-brown": "#4e3424",
    # Government-green sheet linoleum — ranger station office, institutional rooms (`CONFIG.floorSets['ranger-station']`).
    "linoleum-green": "#7e8c6c",
    # Diner floors (`CONFIG.floorSets.diner`): the classic black-and-white checker, greasy quarry tile
    # (shared: diner kitchen, military mess hall), the walk-in freezer's frosted diamond plate.
    "diner-checker": "#d4d0c2",
    "kitchen-tile-greasy": "#8a4c38",
    "freezer-floor": "#8a9298",
    "diner-floor-decals": "#4a3c2c",
    # Greenhouse floors (`CONFIG.floorSets.greenhouse`): a loose pea-gravel walkway (shared: potting
    # sheds, garden centres, nurseries) and the planting-house debris — glass, weeds, soil, pot shards.
    "gravel-floor": "#7a7468",
    "greenhouse-floor-decals": "#4a3c2c",
    # Warped, gappy dock planks, dark water between the boards (`CONFIG.floorSets.boathouse`; shared: stilt
    # shack, fishing shack, piers) and the wet-dock decals — rot holes, fish, bait, the slip's `dock_edge` lip.
    "dock-plank": "#6a5e4a",
    "dock-floor-decals": "#4a3c2c",
    # Irregular grey flagstones (`CONFIG.floorSets.church`; shared: mausoleum / crypt, castle-ish cellars)
    # and the church's floor decals — the aisle's red carpet runner, wax, hymnal pages, stained-glass shards.
    "stone-flag": "#86817a",
    "church-floor-decals": "#4a3c2c",
    # THE shared military floors (`CONFIG.floorSets.barracks`; shared: mess hall, radio shack, command
    # building, armory, motor pool office, bunker level 1): cool grey sealed slab, olive-drab VCT linoleum,
    # and the military decals — the painted center line (N-S and E-W), boots, brass, dog tags, paperwork.
    "concrete-military": "#6a6e72",
    "linoleum-olive": "#5e6340",
    "military-floor-decals": "#4a3c2c",
    # The mausoleum / crypt's own decals (`CONFIG.floorSets.mausoleum`, over the church's `stone-flag`):
    # cobwebs, dust, dried flowers and a wreath; bones, a skull, lid chips and coffin splinters once robbed.
    "crypt-floor-decals": "#4a3c2c",
    # The field hospital's decals (quonset triage skin; shared: military infirmary, clinic): chalked
    # triage marks and cot bays, bloody gauze, wrappers, a syringe, an IV bag, an aid-kit lid, blood.
    "triage-floor-decals": "#4a3c2c",
    # The warehouse's decals (`CONFIG.floorSets.warehouse`, over `concrete-floor`): painted E-W aisle lines and
    # hazard stripes, pallet ghosts where stock stood, forklift tracks, shrink wrap, broken pallet boards.
    "warehouse-floor-decals": "#4a3c2c",
    # The utility decals (`CONFIG.floorSets['pump-house']`, over concrete; shared: power plant, sewer maintenance
    # room, bunker generator room): sealed hatches, pipe stubs, a sump, leaks and puddles, scorch marks, tools.
    "utility-floor-decals": "#4a3c2c",
    # THE shared medical floors (`CONFIG.floorSets.infirmary`; shared: clinic / small hospital, lab levels): dirty
    # off-white tile with a grey 8px checker, the same tile checkered olive-drab (the military infirmary), and the
    # medical decals — painted wayfinding stripes, a blood drag trail, quarantine tape, chemical spills, a floor drain.
    "medical-tile": "#bcbab0",
    "medical-tile-olive": "#bcbab0",
    "medical-floor-decals": "#4a3c2c",
    # The armory's decals (`CONFIG.floorSets.armory`, over the military concrete): the painted AUTHORIZED
    # PERSONNEL threshold stripe inside the door, the cage doorway's hazard-striped steel threshold, a
    # NO SMOKING stencil, a floor arrow, spilled live rounds, stripper clips, grenade pins, an oily rag.
    "armory-floor-decals": "#4a3c2c",
    # THE shared bunker floor (`CONFIG.floorSets['lab-entrance']`; shared: every bunker / lab level): riveted
    # olive-grey steel deck plate, and the lab entrance's decals — the blast door's hazard-striped steel sill,
    # the sealed freight-lift deck, the checkpoint's queue line, evacuee litter (ID badges, tags, papers).
    "bunker-plate": "#585c52",
    "bunker-floor-decals": "#4a3c2c",
    # The clinic's decals (`CONFIG.floorSets.clinic`, over `medical-tile`; shared: pharmacy, lab levels): the worn
    # N-S wayfinding stripe, a N-S blood drag, the operating room's 2x2 blood pool, pharmacy stock, instruments.
    "clinic-floor-decals": "#4a3c2c",
    # The barn (`CONFIG.floorSets.barn`, over packed dirt): deep straw bedding thrown down in the stalls (a RECTS
    # rug, ragged-edged), and the barn decals — loose hay, spilled grain and feed, hoof prints, a horseshoe, baling
    # twine, light through the board gaps, mouldy hay, the 2x2 `hay_pile` / `spoiled_hay_pile` laid by `stamps`.
    "rug-straw": "#a08848",
    "barn-floor-decals": "#4a3c2c",
    # The factory floor's decals (`CONFIG.floorSets.factory`, over concrete): painted N-S walkway lines, the
    # bolted-down footprint of a machine, a hatched KEEP CLEAR box, cutting fluid, swarf, chain, scrap, weld spatter.
    "factory-floor-decals": "#4a3c2c",
    # Concrete ruin floors (`CONFIG.floorSets.ruin`; shared: any shelled / burnt-out concrete building): a
    # dust-dulled cracked slab — shattered cracks, a spall with the rebar bared, blast scorch, drifted ash — and
    # the ruin decals: rubble, brick, plaster, rebar, glass, scorch, ash, soot, brass, blood, the 2x2 `floor_hole`.
    "concrete-shelled": "#74706a",
    "ruin-floor-decals": "#4a3c2c",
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
#   pixels  — `draw(x, y)` returns each inner pixel's hex / (hex, alpha) / None (decals; see pixel_ops)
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
SHARD = [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (0, 2)]
SHARD_FLIP = [(0, 0), (1, 0), (1, 1), (2, 1), (2, 2)]
SLIVER = [(0, 0), (1, 1), (2, 2), (3, 3)]
WIDE_TUFT = [(0, 0), (-1, -1), (1, -1), (-2, -2), (0, -2), (2, -2)]
ROSETTE = [(0, 0), (-1, 0), (1, 0), (0, -1), (0, 1), (-2, 1), (2, -1)]
LEAF = [(0, 0), (1, 0), (0, 1), (1, 1), (2, 1)]
LEAF_FLIP = [(1, 0), (2, 0), (0, 1), (1, 1), (2, 2)]
# Crypt decals: knobbed long bones (east-west, north-south, diagonal) and curved ribs.
BONE_H = [(0, 0), (5, 0)] + [(x, 1) for x in range(6)] + [(0, 2), (5, 2)]
BONE_V = [(y, x) for x, y in BONE_H]
BONE_DIAG = [(0, 0), (1, 0), (0, 1), (2, 2), (3, 3), (4, 4), (5, 4), (4, 5)]
RIB = [(0, 2), (1, 1), (2, 0), (3, 0), (4, 1)]
RIB_FLIP = [(x, 2 - y) for x, y in RIB]


def web_stamp(angles, length, rings, wrap=False):
    """A spider web's pixels round (0, 0): straight strands out at `angles` (degrees), `length` px,
    and a sagging thread between each pair of neighbouring strands at each `rings` radius."""
    pts = set()
    for a in angles:
        r = math.radians(a)
        for i in range(length * 2 + 1):
            pts.add((round(i / 2 * math.cos(r)), round(i / 2 * math.sin(r))))
    pairs = list(zip(angles, angles[1:] + ([angles[0] + 360] if wrap else [])))
    for ring in rings:
        for a0, a1 in pairs:
            for i in range(17):
                s = i / 16
                r = math.radians(a0 + (a1 - a0) * s)
                rr = ring * (1 - 0.16 * math.sin(math.pi * s))
                pts.add((round(rr * math.cos(r)), round(rr * math.sin(r))))
    return sorted(pts)


def glyph(rows, chars):
    """The (x, y) of every character in `chars` across a small pixel-art picture, a string per row."""
    return [(x, y) for y, row in enumerate(rows) for x, c in enumerate(row) if c in chars]


WEB_CORNER = web_stamp([0, 30, 60, 90], 12, [4.5, 9])
WEB_CORNER_NE = [(12 - x, y) for x, y in WEB_CORNER]
WEB_CENTRE = web_stamp([15, 75, 135, 195, 255, 315], 6, [3, 5.5], wrap=True)
WEB_TORN = [(x, y) for x, y in web_stamp([0, 30, 55, 90], 11, [5, 9]) if (x * 5 + y * 3) % 6]
SKULL = ("..XXX..", ".XLLXX.", "XLXXXXX", "XooXooX", "XXXnXXX", ".XXXXX.", "..X.X..")
WREATH = [(x, y) for y in range(-5, 6) for x in range(-5, 6) if 3.0 <= math.hypot(x, y) <= 4.6]
WREATH_BLOOMS = [(x, y) for x, y in WREATH if (x * 3 + y * 7) % 9 == 0]
WREATH_LEAVES = [p for p in WREATH if p not in WREATH_BLOOMS]


def cable_parts(body, lit_test):
    """A 14x14 cable glyph (drawn at offset (1, 1)) split into (body, lit, shadow): `lit_test(x, y)`
    picks the highlight pixels, the shadow is the pixel under each with none below it."""
    body = {(x, y) for x, y in body if 0 <= x < 14 and 0 <= y < 14}
    lit = {p for p in body if lit_test(*p)}
    shade = {(x, y + 1) for x, y in body if (x, y + 1) not in body and y + 1 < 14}
    return sorted(body - lit), sorted(lit), sorted(shade)


def cable_ops(parts, body, lit, shadow="#0e0e0c"):
    """Lattice ops drawing one cable_parts glyph."""
    flat, hi, shade = parts
    at = {"spacing": (16, 16), "offset": (1, 1)}
    return [
        {"op": "lattice", "color": shadow, "alpha": 0.35, "stamp": shade, **at},
        {"op": "lattice", "color": body, "stamp": flat, **at},
        {"op": "lattice", "color": lit, "stamp": hi, **at},
    ]


def cable_ring(cx, cy, r0, r1):
    return [(x, y) for y in range(14) for x in range(14) if r0 <= math.hypot(x - cx, y - cy) <= r1]


def cable_row(y0, x_range, sway=0.0, width=2):
    return [(x, y0 + round(sway * math.sin(x / 2.2)) + k) for x in x_range for k in range(width)]


CABLE_COIL = cable_parts(cable_ring(6.5, 6.5, 4.1, 5.3) + cable_ring(6.5, 6.5, 1.7, 2.8)
                         + [(11, 10), (12, 10), (12, 11), (13, 11), (13, 12), (12, 13), (13, 13)],
                         lambda x, y: x + y < 10 and math.hypot(x - 6.5, y - 6.5) > 3.6 or x + y < 12 and math.hypot(x - 6.5, y - 6.5) < 3)
CABLE_BEND_BLACK = cable_parts(
    [p for p in cable_ring(7, 7, 4.0, 5.4) if p[0] >= 7] + [(x, y) for x in range(2, 7) for y in (2, 3, 11, 12)],
    lambda x, y: y in (2, 11) or x >= 7 and y < 7 and math.hypot(x - 7, y - 7) > 4.7)
CABLE_BEND_GREY = cable_parts(
    [p for p in cable_ring(7, 7, 1.6, 2.6) if p[0] >= 7] + [(x, y) for x in range(1, 7) for y in (5, 9)], lambda x, y: False)
CABLE_TAPE = [(x, y) for x in range(5, 9) for y in range(3, 12) if not (x == 8 and y in (4, 9))]
CABLE_TAPED_BLACK = cable_parts([p for p in cable_row(5, range(14), 0.6) if p not in CABLE_TAPE], lambda x, y: (x, y - 1) not in cable_row(5, range(14), 0.6))
CABLE_TAPED_GREY = cable_parts([p for p in cable_row(10, range(14), 0.6, width=1) if p not in CABLE_TAPE], lambda x, y: False)
CABLE_JUNCTION_PLATE = [(x, y) for x in range(4, 12) for y in range(3, 10)]
CABLE_JUNCTION_BLACK = cable_parts(cable_row(5, range(0, 4)), lambda x, y: y == 5)
CABLE_JUNCTION_GREY = cable_parts(cable_row(8, range(0, 4), width=1), lambda x, y: False)
CABLE_CUT_BLACK = cable_parts(cable_row(6, list(range(0, 4)) + list(range(10, 14)), 0.5),
                              lambda x, y: (x, y - 1) not in cable_row(6, range(14), 0.5))
CABLE_CUT_GREY = cable_parts(cable_row(10, range(14), 0.5, width=1), lambda x, y: False)

# Triage chalk: priority letters, an X, an arrow, scrawled on the slab at (x0, y0) of the cell.
CHALK_T1 = ("XXXXX..X.", "..X...XX.", "..X....X.", "..X....X.", "..X....X.", "..X....X.", "..X...XXX")
CHALK_T2 = ("XXXXX.XXX.", "..X......X", "..X......X", "..X....XX.", "..X...X...", "..X...X...", "..X...XXXX")
CHALK_T3 = ("XXXXX.XXX.", "..X......X", "..X......X", "..X....XX.", "..X......X", "..X......X", "..X...XXX.")
CHALK_T1_SMALL = ("XXX..X.", ".X..XX.", ".X...X.", ".X...X.", ".X..XXX")


def chalk_at(rows, x0, y0):
    return [(x0 + x, y0 + y) for x, y in glyph(rows, "X")]


def chalk_ops(points, alpha=0.82):
    """A chalk stroke: most pixels firm, every few rubbed faint, so it reads hand-drawn."""
    faint = [(x, y) for x, y in points if (x * 7 + y * 13) % 5 == 0]
    return [
        {"op": "lattice", "color": "#e2e0d6", "alpha": alpha, "spacing": (16, 16), "offset": (0, 0), "stamp": [p for p in points if p not in faint]},
        {"op": "lattice", "color": "#d4d2c8", "alpha": alpha * 0.5, "spacing": (16, 16), "offset": (0, 0), "stamp": faint},
    ]


CHALK_UNDERLINE = [(x, 12) for x in range(3, 13) if x != 9] + [(2, 13), (13, 11)]
CHALK_X = sorted({(3 + i, 3 + i) for i in range(10)} | {(12 - i, 3 + i) for i in range(10)} | {(4 + i, 3 + i) for i in range(0, 9, 3)})
CHALK_ARROW = [(x, 8) for x in range(2, 13)] + [(9, 5), (10, 6), (11, 7), (10, 9), (9, 10), (8, 4), (8, 11)] + [(3, 9), (2, 7)]
GAUZE = [(x, y) for x in range(4, 11) for y in range(5, 11) if (x, y) not in ((4, 5), (10, 10), (10, 5))] + [(11, 7), (12, 8), (13, 8), (13, 9)]
GAUZE_BLOOD = [p for p in GAUZE if (p[0] - 7) ** 2 + (p[1] - 7.5) ** 2 <= 4.5 or p in ((9, 9), (10, 9), (5, 6))]
GAUZE_WEAVE = [p for p in GAUZE if p not in GAUZE_BLOOD and (p[0] + p[1]) % 3 == 0]
GAUZE_CLOTH = [p for p in GAUZE if p not in GAUZE_BLOOD and p not in GAUZE_WEAVE]
SYRINGE_BARREL = [(x, y) for x in range(5, 10) for y in (6, 8)] + [(5, 7), (9, 7)]
SYRINGE_FLUID = [(x, 7) for x in range(6, 9)]
SYRINGE_STEEL = [(1 + x, 7) for x in range(1, 3)] + [(3, 5), (3, 6), (3, 8), (3, 9), (4, 7)] + [(10, 7), (11, 7), (12, 7), (13, 7)]
IV_BAG = [(x, y) for x in range(3, 9) for y in range(2, 9) if (x, y) not in ((3, 2), (8, 2), (3, 8), (8, 8))]
IV_LABEL = [(x, y) for x in range(4, 8) for y in range(4, 6)]
IV_TUBE = [(6, 9), (6, 10), (7, 11), (8, 12), (9, 12), (10, 11), (11, 10), (12, 10), (13, 11), (13, 12), (12, 13)]
KIT_LID = [(x, y) for x in range(3, 13) for y in range(4, 11)]
KIT_CROSS = [(x, 7) for x in range(6, 11)] + [(8, y) for y in range(5, 10)] + [(x, y) for x in (7, 9) for y in (6, 8)]
KIT_RIM = [(x, y) for x, y in KIT_LID if (x in (3, 12) or y in (4, 10)) and (x, y) not in KIT_CROSS]
KIT_FACE = [p for p in KIT_LID if p not in KIT_CROSS and p not in KIT_RIM]
KIT_SHADOW = [(x, 11) for x in range(4, 14)] + [(13, y) for y in range(5, 11)]
GLOVE = ("..X.X.X..", ".XX.X.X.X", ".XXXXXXX.", "XXXXXXXX.", ".XXXXXX..", "..XXXXX..", "..XXXXX..", "...XXX...")
SHEARS_BLADE = [(3 + i, 3 + i) for i in range(5)] + [(4 + i, 3 + i) for i in range(4)] + [(12 - i, 3 + i) for i in range(5)]
SHEARS_HANDLE = [(x, y) for x, y in [(8, 9), (7, 10), (6, 11), (5, 11), (5, 12), (4, 12), (6, 12), (9, 10), (10, 11), (10, 12), (11, 12), (11, 11)]]

# Medical decals: a dropped clipboard and chart, scattered swabs and needle caps, a round floor drain, bloody
# boot prints, a torn red biohazard bag, a spilled lab reagent.
CLIPBOARD_CLIP = [(x, y) for x in range(6, 10) for y in (2, 3)]
CLIPBOARD_LINES = [(x, y) for y in (6, 8, 10) for x in range(6, 10 - (y == 10) * 2)]
CLIPBOARD_PAPER = [(x, y) for x in range(5, 11) for y in range(5, 12) if (x, y) not in CLIPBOARD_LINES]
CLIPBOARD = [(x, y) for x in range(4, 12) for y in range(3, 13) if (x, y) not in CLIPBOARD_PAPER + CLIPBOARD_LINES + CLIPBOARD_CLIP]
CLIPBOARD_SHADOW = [(x, 13) for x in range(5, 13)] + [(12, y) for y in range(4, 13)]
SWAB_STICKS = [(3, 4), (4, 4), (5, 4), (8, 9), (9, 10), (10, 11), (11, 5), (11, 6), (11, 7), (4, 11), (5, 11), (6, 11)]
SWAB_TIPS = [(2, 4), (6, 4), (7, 8), (11, 12), (11, 4), (11, 8), (3, 11), (7, 11)]
NEEDLE_CAPS = [(8, 3), (9, 3), (6, 7), (6, 8), (13, 9), (13, 10), (9, 13), (10, 13)]
DRAIN = [(x, y) for y in range(16) for x in range(16) if math.hypot(x - 7.5, y - 7.5) <= 4.6]
DRAIN_RIM = [(x, y) for x, y in DRAIN if math.hypot(x - 7.5, y - 7.5) > 3.4]
DRAIN_RIM_LIT = [(x, y) for x, y in DRAIN_RIM if x + y < 15]
DRAIN_RIM = [p for p in DRAIN_RIM if p not in DRAIN_RIM_LIT]
DRAIN_SLOTS = [(x, y) for x, y in DRAIN if (x, y) not in DRAIN_RIM and y % 2 == 1]
DRAIN_BARS = [p for p in DRAIN if p not in DRAIN_RIM and p not in DRAIN_SLOTS]
DRAIN_STAIN = [(x, y) for y in range(16) for x in range(16) if 4.6 < math.hypot(x - 7.5, y - 8.5) <= 6.4 and (x * 7 + y * 3) % 5 and (x, y) not in DRAIN]
BOOT_PRINT = [(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]
BIO_BAG = [(x, y) for y in range(3, 13) for x in range(3, 13) if math.hypot(x - 7.5, (y - 8) * 1.15) <= 5.2]
BIO_TEAR = [(x, y) for x, y in BIO_BAG if x > 8 and y < 7 and (x + y) % 3]
BIO_FOLD = [(x, y) for x, y in BIO_BAG if (x, y) not in BIO_TEAR and (x - y) % 5 == 0]
BIO_SYMBOL = [(7, 6), (8, 6), (6, 8), (6, 9), (9, 8), (9, 9), (7, 8), (8, 8)]
BIO_FOLD = [p for p in BIO_FOLD if p not in BIO_SYMBOL]
BIO_BODY = [p for p in BIO_BAG if p not in BIO_TEAR + BIO_FOLD + BIO_SYMBOL]
BIO_SHADOW = [(x + 1, y + 1) for x, y in BIO_BAG if (x + 1, y + 1) not in BIO_BAG]

# Warehouse decals: a pallet's footprint (three bottom deck boards printed in the dust, a dust ring), forklift
# tyre lines, a crumpled stretch-wrap sheet, two snapped deck boards.
PALLET_RECT = [(x, y) for x in range(2, 14) for y in range(3, 13)]
PALLET_BOARDS = [(x, y) for x, y in PALLET_RECT if y in (3, 4, 7, 8, 11, 12)]
PALLET_FIELD = [p for p in PALLET_RECT if p not in PALLET_BOARDS]
PALLET_RING = [(x, y) for x in range(1, 15) for y in range(2, 14)
               if (x in (1, 14) or y in (2, 13)) and (x * 7 + y * 3) % 5]
FORKLIFT_TRACKS = [(x, 4 + round(1.4 * math.sin(x / 4.0)) + dy) for x in range(1, 15) for dy in (0, 6)]
FORKLIFT_SCUFF = [(x, y + 1) for x, y in FORKLIFT_TRACKS if x % 2 == 0]
WRAP_FILM = [(x, y) for x in range(2, 14) for y in range(4, 13)
             if ((x - 7.5) ** 2 / 30 + (y - 8) ** 2 / 12) * (0.8 + 0.1 * ((x * 7 + y * 13) % 5)) <= 1] + [(12, 4), (13, 3)]
WRAP_GLINT = [p for p in WRAP_FILM if (p[0] + 2 * p[1]) % 7 == 0]
WRAP_FILM = [p for p in WRAP_FILM if p not in WRAP_GLINT]
WRAP_SHADOW = [(x + 1, y + 1) for x, y in WRAP_FILM + WRAP_GLINT
               if (x + 1, y + 1) not in WRAP_FILM + WRAP_GLINT and x + 1 < 15 and y + 1 < 15]
BOARD_A = [(x, 4) for x in range(2, 11)] + [(x, 5) for x in range(2, 12)] + [(x, 6) for x in range(2, 10)]
BOARD_B = [(x, 9) for x in range(6, 14)] + [(x, 10) for x in range(4, 14)] + [(x, 11) for x in range(5, 14)]
BOARD_NAILS = [(3, 5), (12, 10), (11, 3)]
BOARD_LIT = [p for p in BOARD_A + BOARD_B if p[1] in (4, 9) and p not in BOARD_NAILS]
BOARD_BODY = [p for p in BOARD_A + BOARD_B if p not in BOARD_LIT and p not in BOARD_NAILS]
BOARD_SHADOW = [(x, y + 1) for x, y in BOARD_A + BOARD_B if (x, y + 1) not in BOARD_A + BOARD_B and y + 1 < 15]


def pixel_ops(fn):
    """One `pixels` op painting a cell pixel by pixel: `fn(x, y)` gives a hex color, a (hex, alpha) pair or
    None over the cell's inner 14x14 — for the utility decals' machined steel, drawn rather than scattered."""
    return [{"op": "pixels", "draw": fn}]


# Utility decals (pump house, substation; shared: power plant, sewer maintenance room, bunker generator room).
HAZARD_YELLOW, HAZARD_BLACK = "#c8a43a", "#1c1a18"
STEEL, STEEL_LIT, STEEL_SHADE, STEEL_RAISED = "#5c6062", "#8a8e8c", "#34373a", "#767a7a"
RUST, RUST_LIT = "#6a3a1e", "#8a4e28"
WATER, WATER_DEEP, WATER_GLINT = "#34444c", "#24323a", "#a8c0c8"


def tread(x, y):
    """Diamond tread plate: a raised lit nub on a 4px diagonal grid, its shadow beside it."""
    if (x + y) % 4 == 0 and (x - y) % 4 == 0 or (x + y) % 4 == 2 and (x - y) % 4 == 2:
        return STEEL_RAISED
    if (x + y) % 4 == 1 and (x - y) % 4 == 3 or (x + y) % 4 == 3 and (x - y) % 4 == 1:
        return "#4c5052"
    return STEEL


def hazard(x, y, step=2):
    return HAZARD_YELLOW if (x + y) // step % 2 else HAZARD_BLACK


def utility_hatch_round(x, y):
    # A round manhole cover, tread plate, two pry slots, rimmed in a painted hazard ring.
    d = math.hypot(x - 7.5, y - 7.5)
    if d > 6.6:
        return ("#0e0e0c", 0.35) if d <= 7.4 and x + y > 15 else None
    if d > 5.6:
        if pixel_hash(x, y, 501) < 0.12:
            return "#57534c"
        return HAZARD_YELLOW if int((math.atan2(y - 7.5, x - 7.5) + math.pi) / (math.pi / 6)) % 2 else HAZARD_BLACK
    if d > 4.6:
        return STEEL_LIT if x + y < 15 else STEEL_SHADE
    if y == 7 and x in (4, 5, 10, 11):
        return "#121212"
    if pixel_hash(x, y, 502) < 0.03:
        return RUST
    return tread(x, y)


def utility_hatch_square(x, y):
    # A square steel hatch on two hinges, tread plate, a handle recess, a hazard-striped border.
    if x == 14 and 3 <= y <= 14 or y == 14 and 3 <= x <= 14:
        return ("#0e0e0c", 0.35)
    if not (1 <= x <= 13 and 1 <= y <= 13):
        return None
    if x in (1, 13) or y in (1, 13):
        return "#57534c" if pixel_hash(x, y, 503) < 0.1 else hazard(x, y)
    if x in (2, 12) or y in (2, 12):
        return STEEL_LIT if x == 2 or y == 2 else STEEL_SHADE
    if y == 3 and x in (4, 5, 9, 10):
        return "#2a2a2a"
    if y == 10 and 5 <= x <= 9:
        return "#121212"
    if y == 11 and 5 <= x <= 9:
        return STEEL_RAISED
    return RUST if pixel_hash(x, y, 504) < 0.03 else tread(x, y)


def utility_pipe_stub(x, y, open_=False):
    # A pipe up through the slab: a bolted flange collar, rust bled into the concrete round it; capped
    # with a blind flange, or `open_` — cut off, the dark bore weeping water across the floor.
    cx, cy = 7.0, 7.0
    d = math.hypot(x - cx, y - cy)
    n = pixel_hash(x, y, 505 + open_)
    if open_ and d > 4.8 and x + y > 13 and math.hypot(x - 9, y - 9.5) <= 5.4:
        return (WATER_GLINT, 0.6) if n < 0.05 else (WATER, 0.5)
    if d > 4.8:
        return (RUST, 0.38) if d <= 6.4 and n < 0.4 else ("#0e0e0c", 0.35) if d <= 5.8 and x + y > 15 else None
    bolt = any(round(cx + 4 * math.cos(a)) == x and round(cy + 4 * math.sin(a)) == y for a in (0.79, 2.36, 3.93, 5.5))
    if d > 3.2:
        if bolt:
            return "#2e3032"
        return ("#7c807e" if x + y < 14 else "#4a4e50") if n > 0.1 else RUST
    if open_:
        if d > 2.2:
            return STEEL_LIT if x + y < 14 else "#4a4e50"
        return WATER_GLINT if (x, y) == (6, 6) else "#0a0a0a"
    if d > 2.4:
        return "#3e5a6a" if x + y < 14 else "#2a3e4a"
    return "#4e6e7e" if (x, y) != (7, 7) else "#2a2c2e"


CONDUIT_PATH = [(round(2 + 7.5 * t + 1.5 * math.sin(t * 5)), round(13 - 8.5 * t)) for t in (i / 24 for i in range(25))]


def utility_cable_floor(x, y):
    # A cable bundle rising out of a floor conduit collar, the leads curling off south-west.
    d = math.hypot(x - 10.5, y - 4.5)
    if d <= 3.4:
        if d > 2.4:
            return "#7c807e" if x + y < 15 else "#4a4e50"
        return "#0a0a0a" if d > 1.4 else "#1c1c1e"
    near = min(math.hypot(x - px, y - py) for px, py in CONDUIT_PATH)
    grey = min(math.hypot(x - px - 1.6, y - py - 0.6) for px, py in CONDUIT_PATH if px < 9)
    if near <= 1.1:
        return "#3c3c42" if pixel_hash(x, y, 507) < 0.3 else "#1c1c1e"
    if grey <= 0.75 and x > 2:
        return "#70726f"
    if near <= 1.8 and y > 2:
        return ("#0e0e0c", 0.35)
    return None


def utility_sump(x, y):
    # A round sump pit, a steel grate over standing water, wet slab round it.
    d = math.hypot(x - 7.5, y - 7.5)
    n = pixel_hash(x, y, 508)
    if d > 5.8:
        return (WATER_DEEP, 0.3) if d <= 7.2 and n < 0.55 else None
    if d > 4.8:
        return STEEL_LIT if x + y < 15 else STEEL_SHADE
    if y % 2 == 0:
        return "#4c4e4c" if n > 0.12 else RUST
    return WATER_GLINT if n < 0.08 else WATER_DEEP if n < 0.5 else "#1a262c"


def utility_drip_puddle(x, y):
    # A puddle under a dripping pipe: a wet centre and the rings a fresh drip sends out.
    d = math.hypot(x - 7.5, y - 8)
    if d <= 2.2:
        return (WATER_GLINT, 0.7) if (x, y) == (7, 7) else (WATER, 0.6)
    if 3.4 <= d <= 4.1 or 5.6 <= d <= 6.2 and pixel_hash(x, y, 509) < 0.6:
        return (WATER_GLINT, 0.32) if x + y < 15 else (WATER, 0.4)
    if d <= 5.4:
        return (WATER, 0.26)
    return None


def utility_scorch(x, y):
    # An electrical burn: a black core, scorch spokes flung outward, a melted copper bead.
    d = math.hypot(x - 7.5, y - 7.5)
    n = pixel_hash(x, y, 510)
    if (x, y) in ((8, 7), (7, 9)):
        return "#c07a3a"
    if d <= 2.2:
        return ("#0a0808", 0.88)
    if d <= 4.2 * (0.8 + 0.4 * n):
        return ("#14110e", 0.62)
    a = (math.atan2(y - 7.5, x - 7.5) + math.pi) / (2 * math.pi) * 9
    if d <= 6.6 and abs(a - round(a)) < 0.1 + 0.08 * n:
        return ("#14110e", 0.42)
    if d <= 6.6 and n < 0.06:
        return ("#8a8680", 0.6)
    return None


HOSE = cable_parts(cable_ring(6.5, 6.5, 3.9, 5.4) + cable_ring(6.5, 6.5, 1.4, 2.6)
                   + [(11, 9), (12, 9), (11, 10), (12, 10), (12, 11), (13, 11)],
                   lambda x, y: x + y < 10 and math.hypot(x - 6.5, y - 6.5) > 3.6 or x + y < 12 and math.hypot(x - 6.5, y - 6.5) < 3)


def utility_wrench(x, y):
    # A dropped open-end spanner lying corner to corner.
    handle = 0 <= x - 4 <= 6 and (x + y) in (14, 15)
    jaw = 1.8 <= math.hypot(x - 11.5, y - 3.5) <= 3.0 and not (x - 11.5 > 0 and y - 3.5 < 0 and abs((x - 11.5) + (y - 3.5)) < 1.6)
    ring = 1.0 <= math.hypot(x - 3.4, y - 11.6) <= 2.2
    if handle or jaw or ring:
        return "#d4d8dc" if x + y < 14 and not ring or (x, y) == (2, 11) else "#a0a4a8"
    if 5 <= x <= 11 and x + y == 16:
        return ("#0e0e0c", 0.35)
    return None


# Armory decals (`CONFIG.floorSets.armory`; shared: police armory, bunker armory, gun shop back room).
BRASS, BRASS_LIT, BRASS_SHADE, COPPER = "#b8903a", "#dcb860", "#86662a", "#b0683a"
STENCIL_RED, STENCIL_YELLOW = "#a8261e", "#d4a822"
# A 3x5 stencil font (N 4 wide) for the AUTHORIZED PERSONNEL stripe.
STENCIL_FONT = {
    "A": (".X.", "X.X", "XXX", "X.X", "X.X"), "U": ("X.X", "X.X", "X.X", "X.X", "XXX"),
    "T": ("XXX", ".X.", ".X.", ".X.", ".X."), "H": ("X.X", "X.X", "XXX", "X.X", "X.X"),
    "O": ("XXX", "X.X", "X.X", "X.X", "XXX"), "R": ("XX.", "X.X", "XX.", "X.X", "X.X"),
    "I": ("XXX", ".X.", ".X.", ".X.", "XXX"), "Z": ("XXX", "..X", ".X.", "X..", "XXX"),
    "E": ("XXX", "X..", "XX.", "X..", "XXX"), "D": ("XX.", "X.X", "X.X", "X.X", "XX."),
    "P": ("XX.", "X.X", "XX.", "X..", "X.."), "S": (".XX", "X..", ".X.", "..X", "XX."),
    "N": ("X..X", "XX.X", "X.XX", "X..X", "X..X"), "L": ("X..", "X..", "X..", "X..", "XXX"),
    "K": ("X.X", "X.X", "XX.", "X.X", "X.X"), "C": (".XX", "X..", "X..", "X..", ".XX"),
}


def stencil_text(text, x0, y0):
    """The pixels of `text` in STENCIL_FONT from (x0, y0), one blank column between letters."""
    pts = []
    for ch in text:
        rows = STENCIL_FONT[ch]
        pts += [(x0 + x, y0 + y) for x, y in glyph(rows, "X")]
        x0 += len(rows[0]) + 1
    return pts


def stencil_width(text):
    return sum(len(STENCIL_FONT[ch][0]) + 1 for ch in text) - 1


def round_at(x0, y0, vertical=False):
    """One live cartridge 5px long, 2px thick (brass case, copper tip east / north), its shadow below."""
    px = {}
    for k in range(5):
        for t in range(2):
            x, y = (x0 + t, y0 + k) if vertical else (x0 + k, y0 + t)
            tip = k == 0 if vertical else k == 4
            px[(x, y)] = COPPER if tip else BRASS_LIT if t == 0 else BRASS_SHADE if k == (4 if vertical else 0) else BRASS
    for (x, y) in list(px):
        if (x, y + 1) not in px:
            px.setdefault((x, y + 1), ("#0e0e0c", 0.35))
    return px


LOOSE_ROUNDS = {}
for _x, _y, _v in ((2, 3, False), (9, 2, True), (5, 8, False), (11, 8, True), (2, 12, False)):
    LOOSE_ROUNDS.update(round_at(_x, _y, _v))


def armory_loose_rounds(x, y):
    # Live rifle rounds spilled from a split carton (not spent brass: copper tips on).
    return LOOSE_ROUNDS.get((x, y))


def armory_stripper_clip(x, y):
    # A stripper clip of five rounds dropped on its side, the steel clip across their bases.
    if 3 <= x <= 11 and x % 2 == 1 and 3 <= y <= 9:
        return COPPER if y <= 4 else BRASS_LIT if x == 3 or y == 5 else BRASS
    if 2 <= x <= 12 and 10 <= y <= 11:
        return STEEL_LIT if y == 10 else STEEL_SHADE
    if 3 <= x <= 13 and y == 12 or x == 12 and 4 <= y <= 9 and x % 2 == 0:
        return ("#0e0e0c", 0.35)
    return None


def armory_grenade_pins(x, y):
    # Two pulled grenade pins (ring + split pin) and a thrown spoon — someone used them in here.
    for cx, cy, px0, px1, py in ((4.0, 4.0, 6, 10, 4), (10.5, 9.0, 4, 8, 9)):
        if 1.2 <= math.hypot(x - cx, y - cy) <= 2.3:
            return "#c4c8cc" if y < cy else "#8a8e92"
        if px0 <= x <= px1 and y == py and abs(x - cx) > 2:
            return "#a0a4a8"
    if 3 <= x <= 11 and y == 12 + (1 if x >= 9 else 0):
        return "#7a8050" if x < 6 else "#5e6340"
    if 3 <= x <= 11 and y == 13 + (1 if x >= 9 else 0) and y <= 14:
        return ("#0e0e0c", 0.3)
    return None


def armory_oil_rag(x, y):
    # A rifle-cleaning rag balled up in a pool of gun oil, a glint on the oil.
    n = pixel_hash(x, y, 530)
    rag = math.hypot((x - 9.5) / 1.2, y - 8.5) <= 3.4 + 0.8 * n
    if rag:
        return "#5a5040" if n < 0.22 else "#d0c8b6" if x + y < 17 else "#a8a090"
    d = math.hypot(x - 6, y - 7)
    if (x, y) == (4, 5):
        return ("#a8b0b0", 0.6)
    if d <= 5.4 * (0.82 + 0.3 * n):
        return ("#141008", 0.55 if d < 3.5 else 0.38)
    return None


def armory_anchor_bolts(x, y):
    # Where a weapon rack was unbolted and dragged off: four sheared anchor bolts, rust bled round them,
    # its paler footprint and two drag scrapes.
    n = pixel_hash(x, y, 531)
    for bx, by in ((3, 4), (11, 4), (3, 10), (11, 10)):
        if bx <= x <= bx + 1 and by <= y <= by + 1:
            return STEEL_LIT if (x, y) == (bx, by) else STEEL_SHADE
        if bx - 1 <= x <= bx + 2 and by - 1 <= y <= by + 2 and n < 0.6:
            return (RUST, 0.5)
    if y in (12, 13) and 4 <= x <= 13 and n > 0.3 and (x + y) % 3:
        return ("#141210", 0.3)
    if 2 <= x <= 13 and 3 <= y <= 12:
        return ("#b8b2a2", 0.13)
    return None


def armory_ammo_carton(x, y):
    # A flattened, torn olive ammo carton, its stencil lines, a corner ripped off.
    if 2 <= x <= 12 and 3 <= y <= 11 and not (x + (11 - y) >= 18):
        if y == 3 or x == 2:
            return "#7e8050"
        if y == 11 or x == 12:
            return "#4a4c30"
        if y in (5, 6) and 4 <= x <= 10 and (x - 4) % 4 != 3:
            return "#1c1a18"
        if y == 8 and 4 <= x <= 8:
            return "#d4a822"
        return "#62643e"
    if 3 <= x <= 13 and y == 12 and x + 0 < 13:
        return ("#0e0e0c", 0.32)
    if (x, y) in ((12, 12), (13, 11)):
        return "#7e8050"
    return None


def armory_no_smoking(x, y):
    # A NO SMOKING roundel stenciled on the slab: red ring and bar over a white cigarette, paint scuffed.
    d = math.hypot(x - 7.5, y - 7.5)
    n = pixel_hash(x, y, 532)
    if n < 0.07:
        return None
    if 5.2 <= d <= 6.6 or d < 5.2 and abs((x - 7.5) - (y - 7.5)) <= 0.8:
        return (STENCIL_RED, 0.82)
    if 3 <= x <= 12 and 7 <= y <= 8:
        return ("#c07a3a", 0.85) if x <= 4 else ("#d04a20", 0.85) if x == 12 else ("#e0dcd0", 0.85)
    return None


def armory_floor_arrow(x, y):
    # A yellow stencil arrow painted on the slab, pointing north to the way out.
    n = pixel_hash(x, y, 533)
    head = 2 <= y <= 7 and abs(x - 7.5) <= (y - 2) + 0.5
    shaft = 8 <= y <= 13 and 6 <= x <= 9
    if (head or shaft) and n > 0.08:
        return (STENCIL_YELLOW, 0.8 if n > 0.3 else 0.55)
    return None


# Clinic decals (medical clinic / small hospital; shared: pharmacy, lab levels): the pharmacy's spilled
# stock, the operating room's instruments and scrub water, the waiting room's magazines and coffee.
SHADOW = ("#0e0e0c", 0.35)
STEEL_BRIGHT = "#c4c8cc"
AMBER, AMBER_LIT, AMBER_SHADE = "#b8701c", "#e0a040", "#7e4a12"
PILL_WHITE, PILL_PINK = "#f0eee6", "#e09aa8"


def box(x0, y0, x1, y1):
    return [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]


def shadowed(px):
    """Drops a 1px shadow south-east of every painted pixel that has none over it."""
    for x, y in list(px):
        if (x + 1, y + 1) not in px and 1 <= x + 1 <= 14 and 1 <= y + 1 <= 14:
            px[(x + 1, y + 1)] = SHADOW
    return px


def clinic_pill_bottles_px():
    px = {}
    # A bottle on its side, its white cap still on; a second upright-tipped, cap off beside it.
    for x, y in box(2, 3, 7, 5):
        px[(x, y)] = AMBER_LIT if y == 3 else AMBER_SHADE if y == 5 else AMBER
    for x, y in box(4, 3, 5, 5):
        px[(x, y)] = "#e8e4d8" if y < 5 else "#b8b4a8"
    for x, y in box(8, 3, 9, 5):
        px[(x, y)] = PILL_WHITE if x == 8 else "#c8c6be"
    for x, y in box(10, 7, 12, 11):
        px[(x, y)] = AMBER_LIT if x == 10 else AMBER_SHADE if x == 12 else AMBER
    for x, y in box(10, 9, 12, 10):
        px[(x, y)] = "#e8e4d8" if x < 12 else "#b8b4a8"
    for x, y in box(6, 11, 7, 12):
        px[(x, y)] = PILL_WHITE if y == 11 else "#c8c6be"
    for (x, y), c in (((11, 3), PILL_WHITE), ((12, 5), PILL_PINK), ((10, 1), PILL_WHITE), ((13, 4), PILL_WHITE),
                      ((11, 13), PILL_PINK), ((13, 12), PILL_WHITE), ((9, 13), PILL_WHITE), ((3, 9), PILL_PINK), ((4, 12), PILL_WHITE)):
        px[(x, y)] = c
    return shadowed(px)


def clinic_blister_packs_px():
    px = {}
    # Two foil blister cards stamped flat, half the bubbles popped and emptied.
    for x0, y0, x1, y1, salt in ((2, 2, 8, 6, 540), (8, 8, 12, 13, 541)):
        for x, y in box(x0, y0, x1, y1):
            n = pixel_hash(x, y, salt)
            bubble = (x - x0) % 2 == 1 and (y - y0) % 2 == 1
            if bubble:
                px[(x, y)] = "#3a3c3e" if n < 0.45 else "#f4f2ec" if n < 0.8 else PILL_PINK
            else:
                px[(x, y)] = "#d4d8dc" if (x + y) % 3 else "#a4a8ac"
    px[(9, 5)] = "#d4d8dc"
    px[(10, 4)] = "#a4a8ac"
    return shadowed(px)


def clinic_prescription_slips_px():
    px = {}
    # Three torn prescription pad slips, pale green, scrawled lines, one Rx header.
    for x0, y0, w, h, paper in ((2, 2, 6, 4, "#d8e4d0"), (8, 6, 5, 4, "#e6ece0"), (3, 9, 6, 4, "#d0dcc8")):
        for x, y in box(x0, y0, x0 + w - 1, y0 + h - 1):
            px[(x, y)] = paper
        for x in range(x0 + 1, x0 + w - 1):
            if pixel_hash(x, y0, 542) > 0.3:
                px[(x, y0 + 2)] = "#5a6a7a"
    px[(3, 3)], px[(4, 3)] = "#8a2a24", "#8a2a24"
    for x in range(9, 12):
        px[(x, 7)] = "#5a6a7a"
    return shadowed(px)


def clinic_vial_glass(x, y):
    # Shattered glass vials in a clear puddle: pale shards, a rubber stopper, a crimped red cap.
    shards = {(3, 4), (4, 4), (4, 5), (9, 3), (10, 3), (10, 4), (6, 9), (7, 10), (8, 10), (12, 8), (12, 9), (3, 11), (4, 12), (11, 12)}
    if (x, y) in shards:
        return ("#e4f0f4", 0.85) if (x + y) % 2 else ("#a8c4cc", 0.8)
    if (x, y) in ((7, 6), (8, 6), (7, 7), (8, 7)):
        return "#5a5c60" if y == 6 else "#3a3c40"
    if (x, y) in ((12, 4), (13, 4), (12, 5)):
        return "#a8261e"
    if math.hypot(x - 7.5, (y - 8) * 1.3) <= 5.2 + 0.8 * pixel_hash(x, y, 543):
        return ("#b8ccd0", 0.22)
    return None


def clinic_instrument_spill_px():
    px = {}
    # A scalpel, a pair of forceps and a ring-handled clamp knocked off a tray.
    for k in range(5):
        px[(2 + k, 3)] = "#3a4a5a"
    for k in range(3):
        px[(7 + k, 3)] = STEEL_BRIGHT if k < 2 else STEEL_LIT
    px[(9, 2)] = STEEL_BRIGHT
    for k in range(6):
        px[(10 + k // 2, 6 + k)] = STEEL_BRIGHT
        px[(13 - k // 3, 6 + k)] = STEEL_LIT
    for cx, cy in ((3, 9), (6, 9)):
        for x, y in box(cx - 1, cy - 1, cx + 1, cy + 1):
            if (x, y) != (cx, cy):
                px[(x, y)] = STEEL_LIT
    for k in range(5):
        px[(4 + k // 2, 11 + k // 2 if k < 4 else 13)] = STEEL_BRIGHT
    px[(5, 11)] = STEEL_BRIGHT
    px.update({p: ("#6a0e0c", 0.7) for p in ((8, 4), (9, 4), (11, 11))})
    return shadowed(px)


def clinic_suture_packets_px():
    px = {}
    # Torn suture packets, white paper with a purple stripe, a curved needle trailing thread.
    for x0, y0 in ((2, 3), (8, 8)):
        for x, y in box(x0, y0, x0 + 4, y0 + 3):
            px[(x, y)] = "#6a4a9a" if y == y0 + 1 else "#ece8e0" if (x + y) % 4 else "#c8c4bc"
        px[(x0 + 4, y0)] = None
    px = {p: c for p, c in px.items() if c}
    for x, y in ((9, 3), (10, 2), (11, 2), (12, 3)):
        px[(x, y)] = STEEL_BRIGHT
    for x, y in ((12, 4), (12, 5), (11, 6), (10, 6), (9, 7), (4, 9), (3, 10), (4, 11), (5, 12), (6, 12)):
        px[(x, y)] = "#3a2a5a"
    return shadowed(px)


def clinic_scrub_puddle(x, y):
    # Scrub-sink water slopped across the floor, pink with rinsed blood, soap bubbles at its rim.
    d = math.hypot((x - 7.5) / 1.2, y - 7.5)
    r = 5.0 + 1.2 * pixel_hash(x // 2, y // 2, 544)
    if d > r:
        return None
    if r - d < 1.2 and pixel_hash(x, y, 545) < 0.4:
        return ("#f4f6f6", 0.8)
    if (x, y) in ((6, 5), (9, 9)):
        return ("#e8f0f4", 0.6)
    return ("#b07a80", 0.32) if d < r * 0.55 else ("#a8b8bc", 0.3)


def clinic_surgical_mask_px():
    px = {}
    # A dropped pale-blue surgical mask, pleats, white ear loops, a smear on it.
    for x, y in box(4, 5, 11, 10):
        px[(x, y)] = "#7aa4c4" if (y - 5) % 2 else "#9cc0dc"
    for x, y in ((3, 5), (2, 6), (2, 7), (3, 8), (12, 7), (13, 8), (13, 9), (12, 10), (3, 11), (4, 12)):
        px[(x, y)] = "#e4e2dc"
    px[(9, 8)], px[(10, 8)] = ("#6a0e0c", 0.6), ("#6a0e0c", 0.45)
    return shadowed(px)


def clinic_magazines_px():
    px = {}
    # Two waiting-room magazines splayed open, glossy covers.
    for x, y in box(2, 2, 7, 8):
        px[(x, y)] = "#b03a34" if x < 4 or y < 4 else "#e6e0d0" if (x + y) % 3 else "#c8c0b0"
    for x, y in box(3, 5, 6, 6):
        px[(x, y)] = "#2a2c34"
    for x, y in box(8, 7, 13, 12):
        px[(x, y)] = "#3a5a8a" if y < 9 else "#e8e2d4" if x != 10 else "#a8a090"
    for x in range(11, 13):
        px[(x, 10)] = "#6a6a66"
    return shadowed(px)


def clinic_coffee_spill(x, y):
    # A paper coffee cup on its side, the dregs run out in a brown stain.
    cup = 3 <= x <= 7 and 4 <= y <= 7
    if cup:
        return "#8a5a34" if x == 5 else "#e8e4dc" if y < 7 else "#bcb8b0"
    if x == 8 and 4 <= y <= 7:
        return "#3a2a1c"
    if 3 <= x <= 8 and y == 8:
        return SHADOW
    if math.hypot((x - 10.5) / 1.3, y - 8.5) <= 3.6 + 0.9 * pixel_hash(x, y, 546):
        return ("#4a2e18", 0.5)
    return None


def clinic_wheelchair_tracks(x, y):
    # Two thin rubber tracks rolling north-south through the grime, a caster scuff between them.
    for x0 in (4, 11):
        if x == x0 + round(0.8 * math.sin(y / 3.0)) and pixel_hash(x, y, 547) > 0.15:
            return ("#141210", 0.38)
    if x in (7, 8) and y % 4 == 1:
        return ("#141210", 0.2)
    return None


def drawn_px(build):
    """A `pixels` draw from a {(x, y): color} picture, built on first use (`pixel_hash` is defined below)."""
    picture = []
    def draw(x, y):
        if not picture:
            picture.append(build())
        return picture[0].get((x, y))
    return draw

# Factory floor decals (`CONFIG.floorSets.factory`; shared: machine shops, assembly halls).
SWARF_CURLS = [(4.5, 4.5, 2.4, 0.0, 4.6), (10.5, 6.0, 2.0, 1.2, 5.8), (6.0, 10.5, 2.8, 2.6, 6.4), (11.0, 11.0, 1.6, 0.4, 4.2)]


def factory_swarf(x, y):
    # Curls of bright steel turnings swept off a lathe, one heat-blued, one bronze, tiny chips round them.
    n = pixel_hash(x, y, 560)
    for k, (cx, cy, r, a0, sweep) in enumerate(SWARF_CURLS):
        d = math.hypot(x - cx, y - cy)
        a = (math.atan2(y - cy, x - cx) - a0) % (2 * math.pi)
        if abs(d - r * (1 - 0.12 * a)) <= 0.55 and a <= sweep:
            return "#6a7aa0" if k == 1 else "#b08a50" if k == 3 else "#d0d4d2" if x + y < cx + cy else "#8a8e8c"
    if n < 0.05:
        return ("#a8acaa", 0.8)
    return None


CHAIN_PATH = [(2 + 1.9 * k, 3 + 1.6 * k + 1.2 * math.sin(k * 0.9)) for k in range(6)]


def factory_chain(x, y):
    # A length of dropped steel chain: flat oval links alternating with edge-on ones, a shadow under it.
    for k, (cx, cy) in enumerate(CHAIN_PATH):
        dx, dy = x - cx, y - cy
        if k % 2 == 0:
            d = (dx / 1.8) ** 2 + (dy / 1.3) ** 2
            if 0.45 <= d <= 1.25:
                return STEEL_LIT if dy < 0 else "#4a4e50"
        elif abs(dx - dy) <= 0.5 and abs(dx + dy) <= 1.6:
            return "#7a7e7e"
    for cx, cy in CHAIN_PATH:
        if math.hypot(x - cx - 1, y - cy - 1.4) <= 1.6:
            return ("#0e0e0c", 0.3)
    return None


def factory_offcuts(x, y):
    # Sheared steel offcuts kicked under a bench: a flat bar, a triangle cut from plate, a small square plate.
    shapes = (
        (2 <= x <= 9 and 3 <= y <= 4),
        (7 <= x <= 12 and 7 <= y <= 12 and x - 7 >= y - 7),
        (2 <= x <= 5 and 9 <= y <= 12),
    )
    for k, inside in enumerate(shapes):
        if inside:
            lit = (x + y) % 7 == 0 or y in (3, 7, 9) and x != 12
            return STEEL_LIT if lit else ("#6a6e6e", "#5c6062", "#4e5254")[k]
    if 3 <= x <= 10 and y == 5 or 3 <= x <= 6 and y == 13 or x == 13 and 8 <= y <= 12:
        return ("#0e0e0c", 0.35)
    if pixel_hash(x, y, 561) < 0.03:
        return "#9a9e9c"
    return None


def factory_weld_spatter(x, y):
    # Weld spatter round a cleared bench spot: a heat-darkened patch, slag beads, bright spatter flecks.
    n = pixel_hash(x, y, 562)
    d = math.hypot(x - 7.5, y - 7.5)
    if d < 6.2 and n < 0.07:
        return "#d8c89a" if n < 0.03 else "#2a2622"
    if d < 6.0 and 0.07 <= n < 0.1:
        return "#6a6460"
    if d < 3.6 + n:
        return ("#1e1c22", 0.32)
    return None


def factory_bolt_plate(x, y):
    # A steel base plate left bolted to the slab where a tool stand was carried off: four nuts, rust bled round it.
    if 4 <= x <= 11 and 4 <= y <= 11:
        if (x, y) in ((5, 5), (10, 5), (5, 10), (10, 10)):
            return STEEL_LIT
        if (x, y) in ((6, 6), (11, 6), (6, 11), (11, 11)):
            return STEEL_SHADE
        return "#4a4e50" if x == 11 or y == 11 else "#6a6e6e" if x == 4 or y == 4 else STEEL
    if 3 <= x <= 12 and 3 <= y <= 12 and pixel_hash(x, y, 563) < 0.55:
        return (RUST, 0.45)
    if x == 12 and 5 <= y <= 12 or y == 12 and 5 <= x <= 12:
        return ("#0e0e0c", 0.3)
    return None




# Barn decals (`CONFIG.floorSets.barn`).
STALK_H = [(0, 0), (1, 0), (2, 1), (3, 1)]
STALK_D = [(0, 0), (1, 1), (2, 1), (3, 2)]
STALK_A = [(0, 0), (1, -1), (2, -1), (3, -2)]
STALK_V = [(0, 0), (0, 1), (1, 2), (1, 3)]
STALKS = [STALK_H, STALK_D, STALK_A, STALK_V, [(0, 0), (1, 0), (2, 0)], DIAG, ANTI]
HOOF = glyph((".XXX.", "X...X", "X.X.X", ".X.X."), "X")
FEATHER = [(0, 0), (1, 0), (2, 1), (1, 1), (3, 1), (2, 2), (3, 2)]
HORSESHOE = ("..XX...XX..", ".XoX...XoX.", ".XX.....XX.", "XoX.....XoX", "XX.......XX", "XoX.....XoX",
             ".XX.....XX.", ".XXX...XXX.", "..XXXoXXX..", "...XXXXX...")
HORSESHOE_IRON = {(x + 2, y + 3) for x, y in glyph(HORSESHOE, "X")}
HORSESHOE_HOLES = {(x + 2, y + 3) for x, y in glyph(HORSESHOE, "o")}
TWINE = {(round(7.5 + 4.6 * math.cos(t) + 1.2 * math.sin(3 * t)), round(7 + 3.2 * math.sin(t) * (1 + 0.25 * math.cos(t))))
         for t in (k * 0.05 for k in range(126))}
TWINE |= {(round(9 + k * 0.5), 10 + round(k * 0.35)) for k in range(8)}
TAIL = [(2 + k, 11 - round(k * 0.6)) for k in range(12)]
STRAP = {(x, y + d) for x, y in TAIL for d in (0, 1)}
BUCKLE = {(x, y) for x in range(6, 10) for y in range(6, 11)} - {(x, y) for x in range(7, 9) for y in range(7, 10)}


def barn_horseshoe(x, y):
    # A thrown horseshoe, rusted: lit on its upper-left edges, nail holes, a soft shadow off the south-east.
    if (x, y) in HORSESHOE_HOLES:
        return "#2a1a10"
    if (x, y) in HORSESHOE_IRON:
        lit = (x - 1, y) not in HORSESHOE_IRON or (x, y - 1) not in HORSESHOE_IRON
        return "#9a6a40" if lit else "#6a4228" if pixel_hash(x, y, 801) > 0.25 else "#7a3a1e"
    if (x - 1, y - 1) in HORSESHOE_IRON:
        return ("#140e08", 0.35)
    return None


def barn_twine(x, y):
    # A tangle of orange polypropylene baling twine cut off a bale, a loose tail.
    if (x, y) in TWINE:
        return "#d07a30" if (x + y) % 3 else "#e89a48"
    if (x - 1, y - 1) in TWINE:
        return ("#140e08", 0.25)
    return None


def barn_tack_strap(x, y):
    # A dropped leather headstall strap: punched holes along it, a steel buckle, worn pale at the bend.
    if (x, y) in BUCKLE:
        return "#a8a8a0" if x == 6 or y == 6 else "#6a6a66"
    if (x, y) in STRAP:
        if (x, y) in {(x0, y0) for x0, y0 in TAIL[8:12:2]}:
            return "#2a1a10"
        return "#7a4a2a" if (x, y) in {(a, b) for a, b in TAIL} else "#5a3420"
    if (x - 1, y - 1) in STRAP | BUCKLE:
        return ("#140e08", 0.3)
    return None


def barn_light_shaft(x, y):
    # Daylight through the gaps between the wall boards, laid across the floor as pale slanted bars.
    band = (x - y // 2) % 7
    if band in (0, 1, 2) and pixel_hash(x, y, 802) > 0.06:
        return ("#f0dca0", 0.2 if band == 1 else 0.12)
    return None

# Ruin decals (concrete ruin interiors; shared: any shelled / burnt-out building).
RUIN_CONCRETE, RUIN_CONCRETE_LIT, RUIN_CONCRETE_SHADE = "#8a857c", "#aaa498", "#4e4a43"
RUIN_VOID, RUIN_SOOT = "#0a0908", "#16130f"
RUIN_RUST, RUIN_RUST_LIT, RUIN_RUST_DARK = "#6a3a1e", "#9a5a2e", "#3a2010"


def ruin_line(points):
    """The pixels of a polyline through `points`, one per step."""
    out = []
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        out += [(round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)) for i in range(n + 1)]
    return list(dict.fromkeys(out))


def ruin_rebar(x, y, bars):
    """A ribbed rusted bar pixel of `bars` (lit on its upper edge, a rib every third pixel), else None."""
    if (x, y) not in bars:
        return None
    if (x + y) % 3 == 0:
        return RUIN_RUST_DARK
    return RUIN_RUST_LIT if (x, y - 1) not in bars else RUIN_RUST


RUIN_REBAR_BITS = set(ruin_line([(2, 4), (7, 5), (12, 8)]) + ruin_line([(3, 12), (8, 10), (13, 12)]))


def ruin_rebar_bits(x, y):
    # Two snapped lengths of bent rebar, concrete crumbs still stuck to them.
    bar = ruin_rebar(x, y, RUIN_REBAR_BITS)
    if bar:
        return RUIN_CONCRETE if pixel_hash(x, y, 700) < 0.12 else bar
    if (x, y - 1) in RUIN_REBAR_BITS:
        return ("#0e0c0a", 0.45)
    return (RUIN_CONCRETE, 0.8) if pixel_hash(x, y, 701) < 0.03 else None


def ruin_spall(x, y):
    # A spalled gouge out of the slab, two lengths of the rebar mat bared across it.
    d = math.hypot(x - 7.5, (y - 7.5) * 1.3) * (0.85 + 0.3 * pixel_hash(x, y, 702))
    if d <= 4.4 and y in (6, 9) and 3 <= x <= 12:
        return RUIN_RUST_DARK if x % 3 == 0 else RUIN_RUST_LIT if y == 6 else RUIN_RUST
    if d <= 4.4:
        return ("#24201c", 0.6)
    if d <= 5.4:
        return ("#b0aa9e", 0.45) if x + y > 15 else ("#1e1c18", 0.4)
    return None


def ruin_blast_scorch(x, y):
    # A blast scorch: a charred core, soot spokes flung outward, pale ash flecks.
    d = math.hypot(x - 7.5, y - 7.5)
    n = pixel_hash(x, y, 703)
    a = (math.atan2(y - 7.5, x - 7.5) + math.pi) / (2 * math.pi) * 11
    if d <= 2.6:
        return (RUIN_VOID, 0.85)
    if d <= 4.6 * (0.8 + 0.4 * n):
        return (RUIN_SOOT, 0.6)
    if d <= 6.8 and abs(a - round(a)) < 0.12 + 0.1 * n:
        return (RUIN_SOOT, 0.42)
    if d <= 6.8 and n < 0.05:
        return ("#9a958c", 0.55)
    return None


RUIN_CASINGS = {}
for _cx, _cy, _v in ((3, 3, False), (10, 2, True), (6, 7, False), (12, 8, True), (2, 10, True), (7, 12, False)):
    for _i, _c in enumerate(("#7a5a22", "#c09a3e", "#e0c46a")):
        RUIN_CASINGS[(_cx, _cy + _i) if _v else (_cx + _i, _cy)] = _c


def ruin_shell_casings(x, y):
    # Spent brass kicked across the floor, each lying on its own shadow.
    if (x, y) in RUIN_CASINGS:
        return RUIN_CASINGS[(x, y)]
    if (x - 1, y - 1) in RUIN_CASINGS:
        return ("#0e0c0a", 0.4)
    return None


def ruin_ceiling_chunk_inside(x, y):
    ang = 0.35
    u = (x - 7.0) * math.cos(ang) + (y - 6.5) * math.sin(ang)
    v = -(x - 7.0) * math.sin(ang) + (y - 6.5) * math.cos(ang)
    return abs(u) <= 4.8 and abs(v) <= 3.4 and not (abs(u) > 3.6 and abs(v) > 2.2 and pixel_hash(x, y, 704) < 0.7)


def ruin_ceiling_chunk(x, y):
    # A fallen slab of ceiling: lit broken edges, a crack across it, a rebar stub out its end, its shadow.
    ins = ruin_ceiling_chunk_inside
    if ins(x, y):
        if (x, y) in ((6, 4), (7, 5), (7, 6), (8, 7), (8, 8)):
            return RUIN_CONCRETE_SHADE
        if not ins(x - 1, y) or not ins(x, y - 1):
            return RUIN_CONCRETE_LIT
        if not ins(x + 1, y) or not ins(x, y + 1):
            return RUIN_CONCRETE_SHADE
        return "#7e796f" if pixel_hash(x, y, 705) < 0.18 else RUIN_CONCRETE
    if y == 10 and 12 <= x <= 14 or (x, y) == (14, 11):
        return RUIN_RUST_LIT if x < 14 else RUIN_RUST
    if ins(x - 1, y - 1) or ins(x - 1, y - 2):
        return ("#0e0c0a", 0.45)
    return (RUIN_CONCRETE, 0.85) if pixel_hash(x, y, 706) < 0.04 else None


def ruin_shell_pit(x, y):
    # A shell's impact pit: a dark crater, its sloped wall lit on the far side, a chipped raised lip, scorch round it.
    d = math.hypot(x - 7.5, (y - 7.5) * 1.1)
    n = pixel_hash(x, y, 707)
    if d <= 2.4:
        return "#2e2a24" if n < 0.15 else "#1a1714"
    if d <= 3.6:
        return "#2e2a24" if x + y < 15 else "#6a655c"
    if d <= 4.8:
        if n < 0.25:
            return None
        return "#a09a8e" if x + y < 15 else "#4a463e"
    if d <= 6.8 and n < 0.4 - 0.05 * d:
        return (RUIN_SOOT, 0.38)
    if d <= 6.8 and n > 0.95:
        return RUIN_CONCRETE
    return None


def ruin_rebar_hole(x, y):
    # A small hole punched through the slab, black below, two bars of the rebar mat across it.
    n = pixel_hash(x, y, 708)
    d = math.hypot(x - 7.5, (y - 7.5) * 1.2) * (0.88 + 0.24 * n)
    if d <= 4.6 and (y == 6 or x == 9):
        return RUIN_RUST_DARK if (x + y) % 3 == 0 else RUIN_RUST_LIT if y == 6 else RUIN_RUST
    if d <= 3.6:
        return "#3a3630" if y <= 4 else RUIN_VOID
    if d <= 4.6:
        return "#9a958a" if y > 7 else "#4a463e"
    if d <= 6.4 and n < 0.18:
        return (RUIN_CONCRETE, 0.7)
    return None


# Lab surface-entrance decals (`CONFIG.floorSets['lab-entrance']`; shared: bunker levels): evacuee litter —
# a lanyard ID badge, a luggage tag, evacuation papers, a dropped keycard — and a queue's stand-here stencil.
SHADOW = ("#0e0e0c", 0.35)


def lab_id_badge(x, y):
    # A laminated photo ID badge on a red lanyard: blue header band, grey photo, name lines, a steel clip.
    if 6 <= x <= 12 and 5 <= y <= 13:
        if y in (5, 6):
            return "#3a5a8a" if y == 6 or x in (6, 12) else "#5a7aaa"
        if 7 <= x <= 8 and 8 <= y <= 11:
            return "#6a6a66" if y < 10 else "#4a4a48"
        if 10 <= x <= 11 and y in (8, 10) or x == 10 and y == 12:
            return "#3a3a38"
        return "#c8ccc8" if x == 12 or y == 13 else "#e4e6e2"
    if 8 <= x <= 10 and y == 4:
        return STEEL_LIT
    if 7 <= x <= 13 and y == 14 or x == 13 and 6 <= y <= 13:
        return SHADOW
    loop = math.hypot(x - 5.5, (y - 4.5) * 1.3)
    if 3.2 <= loop <= 4.2 and not (x >= 7 and y >= 4):
        return "#9a2a24" if (x + y) % 3 else "#6e1c18"
    return None


TAG_STRING = {(7, 5), (8, 4), (9, 3), (10, 3), (11, 3), (12, 4), (13, 5), (13, 6), (12, 7)}


def lab_luggage_tag(x, y):
    # A manila luggage tag torn off a bag: clipped corners, a reinforced eyelet, an address scrawl, its string.
    if 4 <= x <= 10 and 5 <= y <= 13 and not (y == 5 and x in (4, 10)):
        if (x - 7) ** 2 + (y - 7) ** 2 <= 1.5:
            return "#3a3020" if (x, y) == (7, 7) else "#a88e5a"
        if y in (10, 12) and 5 <= x <= 9 - (y == 12):
            return "#2e3a5a"
        return "#c4a86a" if x == 10 or y == 13 else "#dcc28a"
    if 5 <= x <= 11 and y == 14 or x == 11 and 6 <= y <= 13:
        return SHADOW
    if (x, y) in TAG_STRING:
        return "#e8e0c8"
    return None


def lab_evac_papers(x, y):
    # Two dropped evacuation orders, one over the other: red EVACUATION header bar, typed lines, a boot print.
    top = 6 <= x <= 13 and 2 <= y <= 11
    under = 2 <= x <= 9 and 5 <= y <= 14
    if top:
        if y == 3 and 7 <= x <= 12:
            return "#a8261e"
        if y in (5, 7, 9) and 7 <= x <= 12 - (y == 9) * 2:
            return "#4a4a46"
        if 9 <= x <= 12 and 6 <= y <= 10 and (x + y) % 2 and pixel_hash(x, y, 560) < 0.6:
            return "#7a7468"
        return "#d8d6ce" if x == 13 or y == 11 else "#ecebe4"
    if under:
        if y == 6 and 3 <= x <= 5:
            return "#a8261e"
        if y in (8, 10, 12) and 3 <= x <= 8:
            return "#5a5a56"
        return "#c8c6bc" if y == 14 else "#dcdad2"
    if x == 14 and 3 <= y <= 12 or 10 <= x <= 13 and y == 12:
        return SHADOW
    return None


def lab_keycard(x, y):
    # A dropped white security keycard: dark magnetic stripe, a gold chip, a red clearance band, its shadow.
    if 4 <= x <= 12 and 5 <= y <= 10:
        if y == 6:
            return "#1c1c1e"
        if 5 <= x <= 6 and 8 <= y <= 9:
            return "#c8a43a" if (x, y) != (6, 9) else "#8a7028"
        if x == 12 or y == 10:
            return "#b8bcbc"
        if 9 <= x <= 11 and y == 8:
            return "#b0261e"
        return "#e8eae8"
    if 5 <= x <= 13 and y == 11 or x == 13 and 6 <= y <= 10:
        return SHADOW
    return None


def lab_stand_here(x, y):
    # A pair of yellow stenciled shoe prints where the queue stood for the security check, paint scuffed.
    n = pixel_hash(x, y, 561)
    for cx in (5, 10):
        sole = math.hypot((x - cx) / 1.6, (y - 5.5) / 2.6) <= 1.0
        heel = math.hypot((x - cx) / 1.4, (y - 11) / 1.6) <= 1.0
        if (sole or heel) and n > 0.1:
            return (STENCIL_YELLOW, 0.82 if n > 0.35 else 0.55)
    return None

# Outdoor crop rows (`crop-rows` growing, `crop-rows-dead`): the `crop-rows` PATTERN ploughs two east-west
# ridges per tile (lit crest on rows 2 / 10, furrows on 6-8 / 14-0) that run on across tile edges; each
# variant plants one crop along both ridge crests, rooted on rows 4 and 12 so it stands in 3/4 view.
CROP_ROOTS = (4, 12)
# Plant glyphs, bottom row on the root: G leaf, L lit leaf, D dark leaf / stem, S straw, B brown, R rot.
SEEDLING = ("L.L", "GLG", ".D.")
SEEDLING_SMALL = (".L.", "GDG")
LEAFY_HEAD = (".LL.", "LGGG", "GGDG", ".DD.")
STALK = (".L", "LG", ".D", "GD", ".D")
WILTED = ("SS..", ".BS.", "..B.", "..D.")
WILTED_FLAT = ("SSB..", "..BBS")
ROTTED_HEAD = (".SB.", "BRRB", "RDDR")
STUBBLE = ("S.S.S", "B.D.B")
CROP_GREEN = {"L": "#6a8440", "G": "#4e6a32", "D": "#3a5028"}
CROP_DEAD = {"S": "#9a8a5a", "B": "#6a5434", "R": "#4a3a26", "D": "#3a2e20"}


def crop_px(glyphs, colors, xs, skip=(), weeds=()):
    """A `pixels` draw planting `glyphs` (cycled) centred on each x of `xs` along both ridge crests, a
    shadow pixel south-east of each; `skip` (x, root) gaps in the row, `weeds` extra (x, y, glyph) plants."""
    def build():
        px = {}
        n = 0
        for root in CROP_ROOTS:
            for x0 in xs:
                rows = glyphs[n % len(glyphs)]
                n += 1
                if (x0, root) in skip:
                    continue
                left = x0 - len(rows[0]) // 2
                for dy, row in enumerate(reversed(rows)):
                    for dx, c in enumerate(row):
                        if c in colors:
                            px[(left + dx, root - dy)] = colors[c]
        for x0, y0, rows in weeds:
            for dy, row in enumerate(reversed(rows)):
                for dx, c in enumerate(row):
                    if c in colors:
                        px[(x0 + dx, y0 - dy)] = colors[c]
        return shadowed({p: c for p, c in px.items() if 1 <= p[0] <= 14 and 1 <= p[1] <= 14})
    return drawn_px(build)

VARIANTS = {
    "crop-rows": [
        # 1 — seedlings: a pair of leaves every 4 px down both ridges
        [{"op": "pixels", "draw": crop_px([SEEDLING, SEEDLING_SMALL], CROP_GREEN, (2, 6, 10, 13))}],
        # 2 — leafy heads (cabbage, lettuce) every 5 px
        [{"op": "pixels", "draw": crop_px([LEAFY_HEAD], CROP_GREEN, (3, 8, 13))}],
        # 3 — tall stalks (beans, young corn), one gone from the row
        [{"op": "pixels", "draw": crop_px([STALK], CROP_GREEN, (2, 6, 10, 14), skip=((10, 12),))}],
        # 4 — gappy seedlings, weeds coming up in the furrow
        [{"op": "pixels", "draw": crop_px([SEEDLING, SEEDLING_SMALL], CROP_GREEN, (2, 7, 12), skip=((7, 4),),
                                         weeds=((6, 7, ("L.L", ".D.")), (11, 14, ("L",))))}],
    ],
    "crop-rows-dead": [
        # 1 — withered stalks bent over down both ridges
        [{"op": "pixels", "draw": crop_px([WILTED, WILTED_FLAT], CROP_DEAD, (2, 6, 10, 14))}],
        # 2 — rotted heads slumped on the ridge
        [{"op": "pixels", "draw": crop_px([ROTTED_HEAD], CROP_DEAD, (3, 8, 13))}],
        # 3 — cut stubble, a stalk missing
        [{"op": "pixels", "draw": crop_px([STUBBLE, WILTED], CROP_DEAD, (3, 8, 13), skip=((8, 12),))}],
        # 4 — bare ridges, one flattened stalk, rainwater standing in a furrow
        [
            {"op": "blotch", "color": "#2e3330", "alpha": 0.55, "count": 1, "radius": (1, 2)},
            {"op": "pixels", "draw": crop_px([WILTED_FLAT], CROP_DEAD, (9,))},
        ],
    ],
    "bunker-plate": [
        # 1 — the paint walked off to bright steel down a traffic lane
        [
            {"op": "blotch", "color": ("shade", 1.18), "alpha": 0.4, "count": 2, "radius": (2, 4)},
            {"op": "specks", "color": ("shade", 1.3), "alpha": 0.6, "count": 3, "stamps": [DASH_H, DOT]},
        ],
        # 2 — rust bloomed out from a seam
        [
            {"op": "blotch", "color": RUST, "alpha": 0.32, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": RUST_LIT, "alpha": 0.6, "count": 3, "stamps": [DOT, DASH_V]},
        ],
        # 3 — a patched plate: a weld bead run across it, grinder swirls
        [
            {"op": "seam", "axis": "h", "at": (4, 11), "color": "#5e4c34", "light": "#7a6646"},
            {"op": "specks", "color": ("shade", 1.25), "alpha": 0.5, "count": 4, "stamps": [DIAG, ANTI]},
        ],
        # 4 — a dark oil / grime stain spread over the plates
        [
            {"op": "blotch", "color": "#1a1c18", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#121410", "alpha": 0.22, "count": 1, "radius": (1, 2)},
        ],
    ],
    # Shelled concrete: the slab under an aggregate speckle (PATTERNS); variants are part-transparent damage.
    "concrete-shelled": [
        # 1 — shattered: cracks starring out across the slab, chips knocked loose
        [
            {"op": "crack", "color": ("shade", 0.58), "count": 2, "length": (9, 13), "branches": (2, 3), "branch_length": (2, 4)},
            {"op": "specks", "color": ("shade", 0.8), "count": 3, "stamps": [DOT, CROSS]},
        ],
        # 2 — a spalled gouge, the rebar mat bared
        pixel_ops(ruin_spall),
        # 3 — blast scorch soaked into the slab
        [
            {"op": "blotch", "color": "#1a1714", "alpha": 0.42, "count": 1, "radius": (4, 5)},
            {"op": "blotch", "color": "#100e0c", "alpha": 0.35, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#100e0c", "alpha": 0.5, "count": 3, "stamps": [DASH_H, DIAG, ANTI]},
        ],
        # 4 — drifted ash and grit, a cinder or two
        [
            {"op": "blotch", "color": "#9a958c", "alpha": 0.35, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 0.66), "count": 3, "stamps": [DOT, DASH_H]},
            {"op": "pebbles", "fill": ("shade", 0.82), "light": ("shade", 1.12), "shadow": ("shade", 0.5), "count": 2, "size": [(1, 1), (2, 1)]},
        ],
    ],
    # Dock planks: board rows 0-2 / 4-6 / 8-10 / 12-14, the water-dark gaps on rows 3, 7, 11, 15 (PATTERNS).
    "dock-plank": [
        # 1 — a missing board, the dark water under the dock showing, ragged board ends left at the edges
        [
            {"op": "lattice", "color": "#16201b", "spacing": (16, 16), "offset": (1, 4),
             "stamp": [(x, y) for y, (a, b) in enumerate([(1, 12), (0, 13), (2, 11)]) for x in range(a, b + 1)
                       if (x, y) not in ((4, 1), (9, 0), (10, 2))]},
            {"op": "lattice", "color": "#3a4c40", "spacing": (16, 16), "offset": (1, 4), "stamp": [(4, 1), (9, 0), (10, 2)]},
        ],
        # 2 — a rotten soft board: dark punky wood, a split, moss in it
        [
            {"op": "blotch", "color": "#1e1a10", "alpha": 0.36, "count": 1, "radius": (3, 4)},
            {"op": "crack", "color": "#141008", "alpha": 0.8, "count": 1, "length": (5, 8), "branches": (0, 1), "branch_length": (2, 3)},
            {"op": "specks", "color": "#4a5a30", "alpha": 0.8, "count": 3, "stamps": [DOT, DASH_H]},
        ],
        # 3 — a wet patch splashed up from the slip, a glint on it
        [
            {"op": "blotch", "color": "#141c18", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#141c18", "alpha": 0.18, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#8a9a90", "alpha": 0.6, "count": 2, "stamps": [DOT, DASH_H]},
        ],
        # 4 — a warped board cupped up off its joist, the nails popped proud
        [
            {"op": "lattice", "color": ("shade", 1.22), "spacing": (16, 16), "offset": (3, 8), "stamp": [(x, 0) for x in range(10)]},
            {"op": "lattice", "color": ("shade", 0.62), "spacing": (16, 16), "offset": (3, 10), "stamp": [(x, 0) for x in range(10)]},
            {"op": "lattice", "color": "#b0aca0", "spacing": (16, 16), "offset": (2, 9), "stamp": [(0, 0)]},
            {"op": "lattice", "color": "#b0aca0", "spacing": (16, 16), "offset": (13, 9), "stamp": [(0, 0)]},
            {"op": "specks", "color": "#5a3a1e", "alpha": 0.6, "count": 2, "stamps": [DOT]},
        ],
    ],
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
    "concrete-military": [
        # 1 — the sealer worn dull and pale where the traffic runs
        [
            {"op": "blotch", "color": ("shade", 1.12), "alpha": 0.45, "count": 2, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 0.9), "count": 3, "stamps": [DOT]},
        ],
        # 2 — a saw-cut expansion joint, a hairline crack running off it
        [
            {"op": "seam", "axis": "v", "at": (6, 9), "color": ("shade", 0.6), "light": ("shade", 1.1)},
            {"op": "crack", "color": ("shade", 0.72), "count": 1, "length": (5, 8), "branches": (0, 1), "branch_length": (2, 3)},
        ],
        # 3 — an old dark stain soaked under the sealer
        [
            {"op": "blotch", "color": "#26282a", "alpha": 0.26, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#1a1c1e", "alpha": 0.2, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 0.86), "count": 2, "stamps": [DOT]},
        ],
        # 4 — black boot-heel scuffs
        [
            {"op": "specks", "color": "#1c1c1a", "alpha": 0.5, "count": 4,
             "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], ANTI, [(0, 0), (1, 0), (2, 1), (3, 1)]]},
        ],
    ],
    "linoleum-olive": [
        # 1 — black heel scuffs
        [
            {"op": "specks", "color": "#1e1e18", "alpha": 0.55, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], ANTI]},
        ],
        # 2 — a chipped tile corner showing the black mastic
        [
            {"op": "pebbles", "fill": "#2a2a22", "light": "#3a3a2e", "shadow": ("shade", 0.78), "count": 1, "size": [(2, 1), (3, 2)]},
            {"op": "specks", "color": ("shade", 0.84), "count": 2, "stamps": [DOT]},
        ],
        # 3 — a split tile
        [
            {"op": "crack", "color": ("shade", 0.62), "count": 1, "length": (6, 9), "branches": (0, 1), "branch_length": (2, 3)},
        ],
        # 4 — floor-wax grime gone yellow-brown
        [
            {"op": "blotch", "color": "#5a4a20", "alpha": 0.22, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#2e2a1a", "alpha": 0.4, "count": 3, "stamps": [DOT]},
        ],
    ],
    "medical-tile": [
        # 1 — black gurney-wheel and heel scuffs
        [
            {"op": "specks", "color": "#1e1e1c", "alpha": 0.45, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], ANTI]},
            {"op": "specks", "color": "#5a5a54", "alpha": 0.5, "count": 2, "stamps": [DIAG, DASH_H]},
        ],
        # 2 — a cracked tile, grime worked into the crack
        [
            {"op": "crack", "color": "#5e5c54", "count": 1, "length": (7, 10), "branches": (1, 1), "branch_length": (2, 3)},
            {"op": "specks", "color": "#2a2622", "alpha": 0.35, "count": 2, "stamps": [DOT]},
        ],
        # 3 — floor wax and mop water gone yellow
        [
            {"op": "blotch", "color": "#8a7a3a", "alpha": 0.24, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#6a5a28", "alpha": 0.35, "count": 3, "stamps": [DOT]},
        ],
        # 4 — an old brown stain mopped round, never out
        [
            {"op": "blotch", "color": "#4a2a1a", "alpha": 0.26, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#3a1a10", "alpha": 0.2, "count": 1, "radius": (1, 2)},
            {"op": "pebbles", "fill": "#4a4a44", "light": "#6a6a62", "shadow": "#1e1e1a", "count": 1, "size": [(2, 1)]},
        ],
    ],
    "medical-tile-olive": [
        # 1 — black heel scuffs and boot mud
        [
            {"op": "specks", "color": "#1e1e18", "alpha": 0.5, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], ANTI]},
            {"op": "specks", "color": "#3a2e1e", "alpha": 0.4, "count": 2, "stamps": [DOT, DASH_H]},
        ],
        # 2 — a chipped tile corner showing the black mastic
        [
            {"op": "pebbles", "fill": "#2a2a22", "light": "#3a3a2e", "shadow": "#1a1a14", "count": 1, "size": [(2, 1), (3, 2)]},
            {"op": "crack", "color": "#5a5a4a", "count": 1, "length": (4, 6), "branches": (0, 1), "branch_length": (2, 2)},
        ],
        # 3 — grime-yellowed traffic patch
        [
            {"op": "blotch", "color": "#7a6a2a", "alpha": 0.26, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#3a3420", "alpha": 0.4, "count": 3, "stamps": [DOT]},
        ],
        # 4 — a dried rust-brown stain, iodine or worse
        [
            {"op": "blotch", "color": "#5a2a14", "alpha": 0.28, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#3a1408", "alpha": 0.5, "count": 3, "stamps": [DOT, DASH_V]},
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
    "rug-plywood": [
        # 1 — rain-soaked and rotting, the veneer gone dark and soft
        [
            {"op": "blotch", "color": "#2a2014", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#1a140c", "alpha": 0.22, "count": 1, "radius": (1, 2)},
        ],
        # 2 — warped and split along the grain
        [
            {"op": "crack", "color": "#2a2218", "alpha": 0.8, "count": 1, "length": (6, 9), "branches": (0, 1), "branch_length": (2, 3)},
            {"op": "specks", "color": ("shade", 1.18), "count": 2, "stamps": [DASH_H]},
        ],
        # 3 — scorched by embers from the burn barrel
        [
            {"op": "blotch", "color": "#141008", "alpha": 0.38, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#0e0a06", "alpha": 0.8, "count": 2, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#7a7670", "alpha": 0.6, "count": 2, "stamps": [DOT]},
        ],
        # 4 — the top veneer peeled away, the paler ply and a chip of dirt showing
        [
            {"op": "blotch", "color": "#c8b48a", "alpha": 0.22, "count": 1, "radius": (2, 4)},
            {"op": "pebbles", "fill": "#5a4a38", "light": "#6a5844", "shadow": "#2a2018", "count": 1, "size": [(2, 1), (3, 1)]},
            {"op": "specks", "color": ("shade", 1.22), "count": 2, "stamps": [DASH_H, DOT]},
        ],
    ],
    "rug-straw": [
        # 1 — trampled flat and matted where an animal lay
        [
            {"op": "blotch", "color": "#5a4826", "alpha": 0.24, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.2), "count": 3, "stamps": [STALK_H, STALK_D]},
        ],
        # 2 — soaked dark and sodden
        [
            {"op": "blotch", "color": "#2a1e0e", "alpha": 0.34, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#1a1208", "alpha": 0.22, "count": 1, "radius": (1, 2)},
        ],
        # 3 — spoiled: grey-green mould blooming through the bedding
        [
            {"op": "blotch", "color": "#5e6a4a", "alpha": 0.42, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#c8ccb4", "alpha": 0.7, "count": 4, "stamps": [DOT, DASH_H]},
        ],
        # 4 — kicked through to the packed dirt beneath
        [
            {"op": "blotch", "color": "#5a4a38", "alpha": 0.8, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": ("shade", 1.18), "count": 3, "stamps": [STALK_A, STALK_V, DIAG]},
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
    "diner-checker": [
        # 1 — black heel scuffs and stool-leg drag marks
        [
            {"op": "specks", "color": "#1a1a1c", "alpha": 0.5, "count": 3, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], ANTI]},
            {"op": "specks", "color": "#9a968a", "alpha": 0.6, "count": 2, "stamps": [DIAG, DASH_H]},
        ],
        # 2 — worn: a yellowed, wax-dulled traffic patch and a chipped corner
        [
            {"op": "blotch", "color": "#8a7a4a", "alpha": 0.2, "count": 1, "radius": (3, 5)},
            {"op": "pebbles", "fill": "#3a342c", "light": "#5a5448", "shadow": "#1a1816", "count": 1, "size": [(2, 1), (2, 2)]},
        ],
        # 3 — a cracked tile, grime worked into the crack
        [
            {"op": "crack", "color": "#6a665e", "count": 1, "length": (7, 10), "branches": (1, 1), "branch_length": (2, 3)},
            {"op": "specks", "color": "#2a2622", "alpha": 0.4, "count": 2, "stamps": [DOT]},
        ],
        # 4 — stained: a dried coffee / grease ring
        [
            {"op": "blotch", "color": "#4a3014", "alpha": 0.3, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#2a1a08", "alpha": 0.22, "count": 1, "radius": (1, 2)},
        ],
    ],
    "kitchen-tile-greasy": [
        # 1 — a grease sheen, a dull amber film with wet glints
        [
            {"op": "blotch", "color": "#b89048", "alpha": 0.22, "count": 1, "radius": (4, 6)},
            {"op": "specks", "color": "#e8d098", "alpha": 0.55, "count": 3, "stamps": [DASH_H, DOT]},
        ],
        # 2 — a cracked tile, black grime packed into the split
        [
            {"op": "crack", "color": ("shade", 0.45), "count": 1, "length": (7, 10), "branches": (0, 1), "branch_length": (2, 3)},
            {"op": "specks", "color": ("shade", 0.7), "count": 2, "stamps": [DOT]},
        ],
        # 3 — a floor drain, slotted grate in a steel collar, the tile darkened round it (keep its weight low)
        [
            {"op": "blotch", "color": "#1a120c", "alpha": 0.2, "count": 1, "radius": (5, 6)},
            {"op": "grate", "size": 8, "rim": "#4a4a48", "rim_light": "#8a8a84", "slot": "#0e0c0a"},
        ],
        # 4 — stained: a black char-and-fat patch by the fryer, food bits stuck in it
        [
            {"op": "blotch", "color": "#140c06", "alpha": 0.36, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#c8a050", "alpha": 0.7, "count": 2, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#2a1a0e", "count": 2, "stamps": [DOT]},
        ],
    ],
    "freezer-floor": [
        # 1 — frost rime feathered across the plate
        [
            {"op": "blotch", "color": "#e8f0f4", "alpha": 0.3, "count": 2, "radius": (2, 4)},
            {"op": "specks", "color": "#f4f8fa", "alpha": 0.7, "count": 4, "stamps": [DOT, DIAG, ANTI]},
        ],
        # 2 — an ice patch: a glassy pale-blue sheet with glints
        [
            {"op": "blotch", "color": "#b8d4e4", "alpha": 0.45, "count": 1, "radius": (4, 5)},
            {"op": "specks", "color": "#ffffff", "alpha": 0.85, "count": 3, "stamps": [DOT, DASH_H]},
        ],
        # 3 — cracked ice over a frosted patch
        [
            {"op": "blotch", "color": "#dce8ee", "alpha": 0.28, "count": 1, "radius": (4, 6)},
            {"op": "crack", "color": "#f4f8fa", "alpha": 0.8, "count": 1, "length": (6, 9), "branches": (1, 2), "branch_length": (2, 3)},
        ],
        # 4 — stained: a dark thawed-and-refrozen puddle of something
        [
            {"op": "blotch", "color": "#3a1a16", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#e8f0f4", "alpha": 0.6, "count": 3, "stamps": [DOT]},
        ],
    ],
    "gravel-floor": [
        # 1 — bigger stones kicked up out of the bed
        [
            {"op": "pebbles", "fill": ("shade", 1.18), "light": ("shade", 1.34), "shadow": ("shade", 0.64),
             "count": 4, "size": [(2, 1), (2, 2), (1, 1)]},
        ],
        # 2 — walked thin: the earth showing through
        [
            {"op": "blotch", "color": "#4a3c2c", "alpha": 0.42, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": ("shade", 1.12), "count": 3, "stamps": [DOT]},
        ],
        # 3 — damp under the drip line
        [
            {"op": "blotch", "color": "#1e1c18", "alpha": 0.26, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#9aa4a4", "alpha": 0.5, "count": 2, "stamps": [DOT]},
        ],
        # 4 — a weed sprig coming up through the stones
        [
            {"op": "specks", "color": "#5a7a3a", "count": 2, "stamps": [TUFT, SPRIG]},
            {"op": "specks", "color": "#3e5a2a", "count": 1, "stamps": [BLADE]},
        ],
    ],
    "stone-flag": [
        # 1 — worn: a slab polished pale and smooth by generations of feet
        [
            {"op": "blotch", "color": "#e8e2d4", "alpha": 0.16, "count": 1, "radius": (4, 6)},
            {"op": "specks", "color": ("shade", 1.14), "count": 2, "stamps": [DASH_H, DOT]},
        ],
        # 2 — cracked: a hairline split across the slab, a chip knocked out of it
        [
            {"op": "crack", "color": ("shade", 0.5), "count": 1, "length": (8, 11), "branches": (1, 1), "branch_length": (2, 4)},
            {"op": "pebbles", "fill": ("shade", 0.66), "light": ("shade", 0.8), "shadow": ("shade", 0.5), "count": 1, "size": [(2, 1), (2, 2)]},
        ],
        # 3 — mossy: damp green creeping out of the joints
        [
            {"op": "blotch", "color": "#3e5a2a", "alpha": 0.22, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#4e6a32", "alpha": 0.85, "count": 4, "stamps": [DOT, DASH_H, DASH_V, CROSS]},
            {"op": "specks", "color": "#6a8440", "alpha": 0.8, "count": 2, "stamps": [DOT]},
        ],
        # 4 — stained: a dark seep soaked into the stone
        [
            {"op": "blotch", "color": "#1a1610", "alpha": 0.3, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#1a1610", "alpha": 0.2, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": ("shade", 0.66), "count": 2, "stamps": [DOT]},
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
#   flags   — irregular flagstones: each pixel belongs to its nearest `seeds` point (wrapping round the
#             tile, so slabs run on across its edges), slab k shaded `tones[k]`; a `mortar` joint on each
#             slab's south / east edge and a `light` pixel just inside its north / west one
CROP_ROW = [(x, 0) for x in range(TILE)]
CROP_FURROWS = [
    *({"op": "motif", "color": ("shade", k), "stamp": CROP_ROW, "spacing": (TILE, 8), "offset": (0, y)}
      for y, k in ((2, 1.14), (5, 0.86), (6, 0.66), (7, 0.58), (0, 0.68), (1, 0.86))),
    {"op": "weave", "color": ("shade", 1.1), "chance": 0.06, "salt": 2681},
    {"op": "weave", "color": ("shade", 0.8), "chance": 0.06, "salt": 2682},
]
PATTERNS = {
    # Ploughed crop rows: two east-west ridges per tile (lit crest, soil, a shoulder) with a dark furrow
    # between, clods speckled over them, so a field of it reads as rows whichever variant sits on top.
    "crop-rows": CROP_FURROWS,
    "crop-rows-dead": CROP_FURROWS,
    # Riveted bunker deck plate: one heavy olive-grey steel plate per tile, dark seams with a lit lip, a row of
    # domed rivets (lit, a shadow under) each side of every seam, a faint mill-scale speckle.
    "bunker-plate": [
        {"op": "weave", "color": ("shade", 0.9), "chance": 0.08, "salt": 221},
        {"op": "weave", "color": ("shade", 1.08), "chance": 0.05, "salt": 222},
        {"op": "grid", "size": 16, "color": ("shade", 0.55), "light": ("shade", 1.14)},
        {"op": "motif", "color": ("shade", 1.5), "spacing": (16, 16), "offset": (0, 0),
         "stamp": [(3, 2), (7, 2), (11, 2), (3, 12), (7, 12), (11, 12), (2, 7), (12, 7)]},
        {"op": "motif", "color": ("shade", 0.66), "spacing": (16, 16), "offset": (0, 0),
         "stamp": [(3, 3), (7, 3), (11, 3), (3, 13), (7, 13), (11, 13), (2, 8), (12, 8)]},
    ],
    # Shelled concrete: a coarse aggregate speckle under drifted dust.
    "concrete-shelled": [
        {"op": "weave", "color": ("shade", 0.9), "chance": 0.12, "salt": 701},
        {"op": "weave", "color": ("shade", 1.08), "chance": 0.07, "salt": 702},
        {"op": "weave", "color": ("mix", "#a09a8c", 0.3), "chance": 0.05, "salt": 703},
    ],
    # Silvered dock boards with open gaps: each seam row is the dark water under the dock, a glint in it.
    "dock-plank": [
        {"op": "boards", "height": 4, "seam": "#18221c", "joint": ("shade", 0.6), "light": ("shade", 1.12),
         "joints": [4, None, 13, 9], "tones": [1.0, 0.88, 1.08, 0.93]},
        {"op": "weave", "color": ("shade", 0.82), "chance": 0.09, "salt": 171},
        {"op": "weave", "color": ("mix", "#a8a498", 0.25), "chance": 0.06, "salt": 172},
        {"op": "motif", "color": "#34463c", "stamp": DOT, "spacing": (8, 4), "offset": (3, 3)},
    ],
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
    # Sealed military slab: smooth and low-contrast, a fine aggregate speckle under a faint sheen.
    "concrete-military": [
        {"op": "weave", "color": ("shade", 0.93), "chance": 0.10, "salt": 191},
        {"op": "weave", "color": ("shade", 1.06), "chance": 0.06, "salt": 192},
        {"op": "weave", "color": ("mix", "#a8acb0", 0.2), "chance": 0.03, "salt": 193},
    ],
    # Olive-drab institutional VCT: 8px tiles laid in two near tones, dark seams with a lit edge, chips.
    "linoleum-olive": [
        {"op": "checker", "size": 8, "color": ("shade", 0.92)},
        {"op": "weave", "color": ("shade", 0.88), "chance": 0.08, "salt": 201},
        {"op": "weave", "color": ("mix", "#8a8a5a", 0.35), "chance": 0.04, "salt": 202},
        {"op": "grid", "size": 8, "color": ("shade", 0.76), "light": ("shade", 1.05)},
    ],
    # Institutional medical tile: dirty off-white 8px tiles checkered with grey, grimy dark grout, a
    # yellowed grime speckle.
    "medical-tile": [
        {"op": "checker", "size": 8, "color": ("mix", "#7e807a", 0.5)},
        {"op": "weave", "color": ("shade", 0.92), "chance": 0.07, "salt": 211},
        {"op": "weave", "color": ("mix", "#8a7a48", 0.3), "chance": 0.05, "salt": 212},
        {"op": "grid", "size": 8, "color": ("mix", "#3e3a30", 0.6), "light": ("shade", 1.04)},
    ],
    # The same dirty white tile checkered olive-drab — the military infirmary's trim.
    "medical-tile-olive": [
        {"op": "checker", "size": 8, "color": ("mix", "#5e6340", 0.78)},
        {"op": "weave", "color": ("shade", 0.9), "chance": 0.08, "salt": 213},
        {"op": "weave", "color": ("mix", "#7a6a38", 0.3), "chance": 0.06, "salt": 214},
        {"op": "grid", "size": 8, "color": ("mix", "#2e2e22", 0.6), "light": ("shade", 1.04)},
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
    # A plywood sheet's field: long broken grain streaks and a nail head every 8px down each joist line.
    "rug-plywood": [
        {"op": "weave", "color": ("shade", 0.88), "chance": 0.06, "salt": 141},
        {"op": "motif", "color": ("shade", 0.86), "stamp": [(k, 0) for k in range(6)], "spacing": (16, 4), "offset": (1, 0)},
        {"op": "motif", "color": ("shade", 0.86), "stamp": [(k, 0) for k in range(4)], "spacing": (16, 4), "offset": (10, 2)},
        {"op": "motif", "color": ("shade", 1.08), "stamp": [(k, 0) for k in range(3)], "spacing": (8, 4), "offset": (4, 1)},
        {"op": "motif", "color": "#3a3228", "stamp": DOT, "spacing": (16, 8), "offset": (7, 3)},
    ],
    # Deep straw bedding: dense crossing stalks, pale and dark, over a hashed tangle (periods divide 16).
    "rug-straw": [
        {"op": "weave", "color": ("shade", 0.76), "chance": 0.22, "salt": 191},
        {"op": "weave", "color": ("mix", "#d8c078", 0.5), "chance": 0.18, "salt": 192},
        {"op": "motif", "color": ("shade", 1.2), "stamp": STALK_H, "spacing": (16, 8), "offset": (1, 0)},
        {"op": "motif", "color": ("shade", 0.7), "stamp": STALK_D, "spacing": (16, 8), "offset": (9, 2)},
        {"op": "motif", "color": ("shade", 1.14), "stamp": STALK_A, "spacing": (16, 8), "offset": (5, 6)},
        {"op": "motif", "color": ("shade", 0.8), "stamp": STALK_V, "spacing": (16, 8), "offset": (12, 4)},
        {"op": "motif", "color": ("shade", 1.18), "stamp": STALK_V, "spacing": (16, 16), "offset": (3, 9)},
        {"op": "motif", "color": ("shade", 0.74), "stamp": STALK_A, "spacing": (16, 16), "offset": (10, 13)},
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
    # Classic diner checker: 8px off-white / black tiles, a mid-grey grout line, faint wear speckle.
    "diner-checker": [
        {"op": "checker", "size": 8, "color": "#222226"},
        {"op": "weave", "color": ("shade", 0.92), "chance": 0.06, "salt": 141},
        {"op": "grid", "size": 8, "color": "#8a8880", "light": None},
    ],
    # Red-brown quarry tile: 8px tiles in dark grout with a lit edge, clay speckle, grease worked in.
    "kitchen-tile-greasy": [
        {"op": "weave", "color": ("shade", 0.88), "chance": 0.12, "salt": 151},
        {"op": "weave", "color": ("mix", "#6a5420", 0.4), "chance": 0.06, "salt": 152},
        {"op": "grid", "size": 8, "color": ("mix", "#2a2018", 0.7), "light": ("shade", 1.08)},
    ],
    # Aluminium diamond tread plate: raised lugs, alternate ones turned the other way (period 8).
    "freezer-floor": [
        {"op": "weave", "color": ("shade", 0.94), "chance": 0.08, "salt": 161},
        {"op": "motif", "color": ("shade", 0.7), "spacing": (8, 8), "offset": (1, 1),
         "stamp": [(1, 2), (2, 1), (5, 6), (6, 5), (4, 1), (5, 2), (0, 5), (1, 6)]},
        {"op": "motif", "color": ("shade", 1.2), "spacing": (8, 8), "offset": (1, 1),
         "stamp": [(0, 2), (1, 1), (2, 0), (4, 6), (5, 5), (6, 4), (4, 0), (5, 1), (6, 2), (0, 4), (1, 5), (2, 6)]},
    ],
    # Loose pea gravel: a dense hashed mix of dark, pale and tan stones over every pixel.
    "gravel-floor": [
        {"op": "weave", "color": ("shade", 0.80), "chance": 0.22, "salt": 171},
        {"op": "weave", "color": ("shade", 1.16), "chance": 0.16, "salt": 172},
        {"op": "weave", "color": ("mix", "#9a8a68", 0.45), "chance": 0.10, "salt": 173},
        {"op": "weave", "color": ("shade", 0.64), "chance": 0.05, "salt": 174},
    ],
    # Irregular flagstones: five slabs per tile (`flags`), each its own tone, sunk mortar joints, a
    # lit upper-left lip; a fine hashed grain over the stone.
    "stone-flag": [
        {"op": "flags", "seeds": [(2, 3), (10, 2), (6, 10), (13, 11), (1, 14)],
         "tones": [1.0, 0.9, 1.06, 0.94, 1.02], "mortar": ("shade", 0.56), "light": ("shade", 1.1)},
        {"op": "weave", "color": ("shade", 0.9), "chance": 0.1, "salt": 181},
        {"op": "weave", "color": ("shade", 1.08), "chance": 0.05, "salt": 182},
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
    # A scrap plywood sheet thrown over dirt: square-cut, the pale cut edge, then a ring of grime washed onto it.
    "rug-plywood": {"inset": 1, "outline": ("shade", 0.40), "bands": ["#a6946c", "#7a6848"]},
    # Straw bedding forked over dirt: no cut edge — `fray` drops that share of its outer two px rings, ragged.
    "rug-straw": {"inset": 0, "outline": ("shade", 0.7), "round": 3, "bands": ["#8e7840"], "fray": 0.85},
}

# Decal sheets: transparent, not terrain. Every cell is one stand-alone overlay, a (name, ops) pair,
# for the `ground-decor` layer over any floor (a ransacked room's stains and debris). Their colours
# are fixed hexes, most part-transparent (`alpha`), so a stain darkens whatever it lies on. The
# names, in cell order, are written to the sheet's tilesets.json entry as `decals` — what the map
# generator picks them by. Append-only: a map stores the gid.
DECALS = {
    # Lab surface-entrance decals (shared: bunker levels). The blast door's sill and the queue line are 3x1
    # east-west SPANs (west end, repeating middle, east end) — the sill laid under the blast door by `sills`,
    # the queue line by `lines`; the 3x2 sealed freight-lift deck by `stamps`.
    "bunker-floor-decals": {"columns": 5, "cells": [
        # 0-2 — the blast door's riveted steel sill: door track groove, heavy hazard bands, bolted end plates
        ("blast_threshold_ew", {"span": (3, 1), "draw": "blast_threshold_ew"}),
        # 3-5 — the same, chipped, gouged by drag scratches and scorched where the door was forced
        ("blast_threshold_ew_worn", {"span": (3, 1), "draw": "blast_threshold_ew_worn"}),
        # 6-11 — 3x2: the freight elevator's sealed deck, hazard band, welded shaft gap, tread plate
        ("freight_lift", {"span": (3, 2), "draw": "freight_lift"}),
        # 12-14 — the checkpoint's dashed yellow queue line
        ("queue_line_ew", {"span": (3, 1), "draw": "queue_line_ew"}),
        # 15 — a lanyard photo ID badge
        ("id_badge", pixel_ops(lab_id_badge)),
        # 16 — a manila luggage tag torn off a bag
        ("luggage_tag", pixel_ops(lab_luggage_tag)),
        # 17 — two dropped evacuation orders
        ("evac_papers", pixel_ops(lab_evac_papers)),
        # 18 — a dropped security keycard
        ("keycard", pixel_ops(lab_keycard)),
        # 19 — yellow stenciled stand-here shoe prints
        ("stand_here", pixel_ops(lab_stand_here)),
    ]},
    # Wet-dock decals (boathouse; shared: stilt shack, fishing shack, piers). Holes are visual only. The
    # 2x1 `dock_edge` span is the worn plank end and timber fascia the map generator lays along every
    # floor cell north of indoor water (`liquidEdge` in CONFIG.floorSets), alternating its two cells.
    "dock-floor-decals": {"columns": 5, "cells": [
        # 0 — a rotted-through hole, the dark water below
        ("rot_hole", [
            {"op": "hole", "radius": (2, 3), "void": "#121c18", "below": "#2e4036", "rim": "#2e2416",
             "rim_light": "#5a4a34", "flake": "#241c10"},
        ]),
        # 1 — a big rotted hole, a stringer across the water below
        ("rot_hole_large", [
            {"op": "hole", "radius": (4, 5), "void": "#121c18", "below": "#2e4036", "rim": "#2e2416",
             "rim_light": "#5a4a34", "flake": "#241c10", "joist": "#3a2e20"},
        ]),
        # 2 — a missing board, water showing, splintered ends
        ("missing_plank", [
            {"op": "lattice", "color": "#16201b", "spacing": (16, 16), "offset": (1, 8),
             "stamp": [(x, y) for y, (a, b) in enumerate([(2, 13), (0, 12), (1, 13)]) for x in range(a, b + 1)
                       if (x, y) not in ((6, 1), (11, 0), (3, 2))]},
            {"op": "lattice", "color": "#3a4c40", "spacing": (16, 16), "offset": (1, 8), "stamp": [(6, 1), (11, 0), (3, 2)]},
            {"op": "lattice", "color": "#8a7a60", "spacing": (16, 16), "offset": (1, 7), "stamp": [(1, 0), (13, 4)]},
        ]),
        # 3 — a damp-rot stain, moss coming up through it
        ("damp_rot", [
            {"op": "blotch", "color": "#1e2214", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#2a3018", "alpha": 0.2, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#4e6034", "alpha": 0.85, "count": 3, "stamps": [DOT, DASH_H]},
        ]),
        # 4 — wet boot prints walked up out of the slip
        ("wet_prints", [
            {"op": "specks", "color": "#141c18", "alpha": 0.45, "count": 2,
             "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]]},
            {"op": "specks", "color": "#141c18", "alpha": 0.3, "count": 2, "stamps": [DOT]},
        ]),
        # 5 — fish scales flicked off the cleaning board
        ("fish_scales", [
            {"op": "specks", "color": "#c8d0cc", "alpha": 0.85, "count": 6, "stamps": [DOT]},
            {"op": "specks", "color": "#8a9a9a", "count": 3, "stamps": [DOT]},
        ]),
        # 6 — fish guts, a slick of blood and a few scales
        ("fish_guts", [
            {"op": "blotch", "color": "#5a1a18", "alpha": 0.5, "count": 1, "radius": (1, 2)},
            {"op": "pebbles", "fill": "#a85a50", "light": "#d08878", "shadow": "#2a0c0a", "count": 2, "size": [(2, 1), (3, 1)]},
            {"op": "specks", "color": "#c8d0cc", "alpha": 0.85, "count": 2, "stamps": [DOT]},
        ]),
        # 7 — a coil of frayed rope, its loose end trailing
        ("rope_scrap", [
            {"op": "lattice", "color": "#9a8458", "spacing": (16, 16), "offset": (8, 8),
             "stamp": [(x, y) for y in range(-4, 5) for x in range(-4, 5) if 2.8 <= (x * x + y * y) ** 0.5 < 3.8]},
            {"op": "lattice", "color": "#6e5c3a", "spacing": (16, 16), "offset": (8, 8),
             "stamp": [(x, y) for y in range(-3, 4) for x in range(-3, 4) if 1.4 <= (x * x + y * y) ** 0.5 < 2.4]},
            {"op": "specks", "color": "#9a8458", "count": 1, "stamps": [[(0, 0), (1, 1), (2, 1), (3, 2)]]},
        ]),
        # 8 — spilled bait: a dark smear, worms, the tipped tin
        ("bait_spill", [
            {"op": "blotch", "color": "#2a1e10", "alpha": 0.35, "count": 1, "radius": (2, 3)},
            {"op": "pebbles", "fill": "#7a7e80", "light": "#b4b8b8", "shadow": "#1e1e1c", "count": 1, "size": [(3, 2)]},
            {"op": "specks", "color": "#b8686a", "count": 3, "stamps": [[(0, 0), (1, 0), (2, 1)], [(0, 0), (1, 1), (2, 1)]]},
        ]),
        # 9 — a puddle of slip water on the boards
        ("water_puddle", [
            {"op": "blotch", "color": "#141e1a", "alpha": 0.38, "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": "#141e1a", "alpha": 0.2, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#9aaaa4", "alpha": 0.6, "count": 2, "stamps": [DOT, DASH_H]},
        ]),
        # 10 — green algae slime
        ("algae_slime", [
            {"op": "blotch", "color": "#3a4a22", "alpha": 0.35, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#5a6e32", "alpha": 0.7, "count": 4, "stamps": [DOT, DASH_H]},
        ]),
        # 11 — a grime smear
        ("grime", [
            {"op": "blotch", "color": "#1e1a14", "alpha": 0.24, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#1e1a14", "alpha": 0.40, "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 12-13 — the dock's south edge over the slip: worn plank ends, the timber fascia, its shadow (2x1)
        ("dock_edge", {"span": (2, 1), "draw": "dock_edge"}),
    ]},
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
        # 6 — crushed tin cans (someone lived on these)
        ("tin_cans", [
            {"op": "pebbles", "fill": "#8a8e90", "light": "#c4c8c8", "shadow": "#2a2a28", "count": 2, "size": [(3, 2), (2, 2)]},
            {"op": "specks", "color": "#9a4a2a", "count": 1, "stamps": [DASH_H]},
        ]),
        # 7 — burnt paper scraps, curled black edges
        ("burnt_paper", [
            {"op": "specks", "color": "#c8c0a8", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)], [(0, 0), (1, 0), (2, 0), (1, 1)]]},
            {"op": "specks", "color": "#1a1612", "count": 3, "stamps": [DOT, DASH_H, DIAG]},
            {"op": "specks", "color": "#6a6660", "alpha": 0.7, "count": 2, "stamps": [DOT]},
        ]),
        # 8 — cigarette butts ground out in the dirt
        ("cigarette_butts", [
            {"op": "specks", "color": "#d8d0bc", "count": 3, "stamps": [DASH_H, DASH_V]},
            {"op": "specks", "color": "#b8783a", "count": 2, "stamps": [DOT]},
            {"op": "specks", "color": "#2a2420", "alpha": 0.6, "count": 2, "stamps": [DOT]},
        ]),
        # 9 — a torn scrap of wool blanket
        ("blanket_scrap", [
            {"op": "pebbles", "fill": "#5a5e48", "light": "#7a7e62", "shadow": "#22241a", "count": 1, "size": [(4, 3), (3, 3)]},
            {"op": "specks", "color": "#6a6e56", "count": 3, "stamps": [DIAG, ANTI, [(0, 0), (1, 1), (2, 1)]]},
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
    # Auto repair shop service pit (floor-garage is full): a covered 1x3 north-south pit laid whole by
    # `stamps` — visual only, no fall or collision (no MULTI-LEVEL yet). Then the motor pool's trench drain.
    "floor-garage-pit": {"columns": 3, "cells": [
        # 0-2 — steel grate panels over the pit, a hazard-striped lip round it
        ("service_pit", {"span": (1, 3), "draw": "service_pit"}),
        # 3-5 — the top panel slid off onto the middle one: the dark pit and the ladder's top rungs
        ("service_pit_open", {"span": (1, 3), "draw": "service_pit_open"}),
        # 6-8 — an east-west trench drain, west cap / repeating middle / east cap, laid by `lines`
        ("trench_drain_ew", {"span": (3, 1), "draw": "trench_drain_ew"}),
        # 9-11 — the same drain silted up, leaves and sludge in the slots, a bar bent loose
        ("trench_drain_ew_clogged", {"span": (3, 1), "draw": "trench_drain_ew_clogged"}),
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
        # 22-24 — gun shop: a black perforated rubber anti-fatigue mat along the counter (3x1: west end,
        # a middle that repeats, east end), laid in front of the counter by `fronting` in CONFIG.floorSets
        ("counter_mat", {"span": (3, 1), "draw": "counter_mat"}),
        # 25-27 — the same mat, scuffed grey, cracked, a chunk torn out of it
        ("counter_mat_worn", {"span": (3, 1), "draw": "counter_mat_worn"}),
        # 28 — spent brass casings (a copy of the cabin's)
        ("shell_casings", [
            {"op": "specks", "color": "#b8903a", "count": 3, "stamps": [DASH_H, DASH_V, DIAG]},
            {"op": "specks", "color": "#6a4a1a", "count": 2, "stamps": [DOT]},
        ]),
        # 29 — loose live rounds spilled off the counter, brass cases with copper and lead tips
        ("loose_ammo", [
            {"op": "specks", "color": "#c8a040", "count": 4, "stamps": [[(0, 0), (1, 0), (2, 0)], [(0, 0), (0, 1), (0, 2)], [(0, 0), (1, 1), (2, 2)]]},
            {"op": "specks", "color": "#b0683a", "count": 2, "stamps": [DOT]},
            {"op": "specks", "color": "#6a6c70", "count": 2, "stamps": [DOT]},
        ]),
        # 30 — red plastic shotgun shells, brass heads
        ("shotgun_shells", [
            {"op": "specks", "color": "#a8282a", "count": 3, "stamps": [[(0, 0), (1, 0), (2, 0)], [(0, 0), (0, 1), (0, 2)]]},
            {"op": "specks", "color": "#c8a040", "count": 3, "stamps": [DOT]},
        ]),
        # 31 — a torn ammo box, its cardboard flap ripped open and a few rounds spilled out
        ("ammo_box", [
            {"op": "pebbles", "fill": "#3a5a3a", "light": "#5a7a52", "shadow": "#141c12", "count": 1, "size": [(6, 4), (5, 4)]},
            {"op": "specks", "color": "#9a8a62", "count": 1, "stamps": [[(0, 0), (1, 0), (2, 0), (0, 1), (1, 1)]]},
            {"op": "specks", "color": "#c8a040", "count": 3, "stamps": [DASH_H, DASH_V, DOT]},
        ]),
    ]},
    # Diner floor decals (dining room, kitchen line, walk-in freezer; reused by the mess hall): spills,
    # smashed crockery, rotting food, frost and ice, the freezer's blood, and the shared grime / prints.
    "diner-floor-decals": {"columns": 5, "cells": [
        # 0 — a slick of spilled fryer grease, an amber sheen on it
        ("grease_spill", [
            {"op": "blotch", "color": "#8a6420", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#3a2808", "alpha": 0.2, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#e8d098", "alpha": 0.6, "count": 2, "stamps": [DASH_H, DOT]},
        ]),
        # 1 — spilled coffee dried to a brown tide ring
        ("coffee_spill", [
            {"op": "blotch", "color": "#3a2010", "alpha": 0.34, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#2a1608", "alpha": 0.5, "count": 3, "stamps": [DOT, DASH_H]},
        ]),
        # 2 — a smashed plate: white crockery shards, a blue rim stripe on some
        ("broken_plates", [
            {"op": "pebbles", "fill": "#e4e2da", "light": "#f8f8f4", "shadow": "#3a3834", "count": 3, "size": [(2, 1), (3, 2), (2, 2)]},
            {"op": "specks", "color": "#5a7aa0", "count": 2, "stamps": [DASH_H, DOT]},
            {"op": "specks", "color": "#d8d6ce", "count": 3, "stamps": [DOT]},
        ]),
        # 3 — a ketchup smear from a stomped squeeze bottle
        ("ketchup", [
            {"op": "blotch", "color": "#a01c14", "alpha": 0.6, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#b8241a", "alpha": 0.8, "count": 3, "stamps": [DASH_H, DOT, DIAG]},
            {"op": "pebbles", "fill": "#c03a2a", "light": "#e86048", "shadow": "#2a0c08", "count": 1, "size": [(3, 1)]},
        ]),
        # 4 — rotting food scraps, a green-grey mould bloom
        ("food_scraps", [
            {"op": "blotch", "color": "#3a4a28", "alpha": 0.28, "count": 1, "radius": (2, 3)},
            {"op": "pebbles", "fill": "#8a6a3a", "light": "#a8885a", "shadow": "#1e1610", "count": 2, "size": [(2, 1), (1, 1)]},
            {"op": "specks", "color": "#6a7a48", "count": 3, "stamps": [DOT, DASH_H]},
        ]),
        # 5 — frost rime crept out under the freezer door
        ("frost_patch", [
            {"op": "blotch", "color": "#e8f0f4", "alpha": 0.36, "count": 2, "radius": (2, 4)},
            {"op": "specks", "color": "#f8fbfc", "alpha": 0.8, "count": 5, "stamps": [DOT, DIAG, ANTI]},
        ]),
        # 6 — a meltwater puddle frozen to glassy ice
        ("ice_puddle", [
            {"op": "blotch", "color": "#a8c8dc", "alpha": 0.45, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#d8ecf4", "alpha": 0.3, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#ffffff", "alpha": 0.9, "count": 2, "stamps": [DOT, DASH_H]},
        ]),
        # 7 — a dried blood pool
        ("blood", [
            {"op": "blotch", "color": "#4a0c0a", "alpha": 0.55, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#3a0806", "alpha": 0.7, "count": 3, "stamps": [DOT, DASH_V]},
        ]),
        # 8 — a blood drag smear, something hauled across the floor
        ("blood_drag", [
            {"op": "specks", "color": "#4a0c0a", "alpha": 0.6, "count": 1,
             "stamps": [[(x, 0) for x in range(2, 8)] + [(x, 1) for x in range(10)] + [(x, 2) for x in range(1, 6)]]},
            {"op": "specks", "color": "#4a0c0a", "alpha": 0.35, "count": 2, "stamps": [[(0, 0), (1, 0), (2, 0), (3, 0)], DASH_H]},
            {"op": "specks", "color": "#3a0806", "alpha": 0.7, "count": 2, "stamps": [DOT]},
        ]),
        # 9 — crumpled paper napkins
        ("napkins", [
            {"op": "specks", "color": "#e8e6dc", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (2, 1)], [(0, 0), (1, 0), (1, 1)]]},
            {"op": "specks", "color": "#a8a498", "count": 2, "stamps": [DOT]},
        ]),
        # 10 — dropped cutlery, a fork and a knife
        ("cutlery", [
            {"op": "specks", "color": "#a8acae", "count": 2,
             "stamps": [[(0, 0), (1, 0), (2, 0), (3, 0), (4, 0), (5, 0)], [(0, 0), (1, 1), (2, 2), (3, 3), (4, 4)]]},
            {"op": "specks", "color": "#e0e4e6", "count": 2, "stamps": [DOT]},
        ]),
        # 11 — broken glass: a tumbler's pale shards and glints
        ("glass", [
            {"op": "specks", "color": "#b8c8cc", "alpha": 0.75, "count": 4, "stamps": [DIAG, ANTI, DOT]},
            {"op": "specks", "color": "#eef4f4", "count": 2, "stamps": [DOT]},
        ]),
        # 12 — a grime smear
        ("grime", [
            {"op": "blotch", "color": "#1e1a14", "alpha": 0.24, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#1e1a14", "alpha": 0.40, "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 13 — muddy boot prints
        ("boot_prints", [
            {"op": "specks", "color": "#3a2e20", "alpha": 0.55, "count": 2,
             "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]]},
        ]),
        # 14 — a small water stain from the roof
        ("water_stain", [
            {"op": "blotch", "color": "#3a2c1c", "alpha": 0.22, "count": 1, "radius": (2, 3)},
        ]),
        # 15 — spilled sugar and salt, a torn sugar packet
        ("sugar_spill", [
            {"op": "specks", "color": "#f0eee6", "alpha": 0.85, "count": 7, "stamps": [DOT, DOT, DASH_H]},
            {"op": "specks", "color": "#e0b8c0", "count": 1, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)]]},
        ]),
    ]},
    # Greenhouse floor debris: pane glass from the roof (shattered), weeds gone wild (overgrown), and
    # the planting-house litter — spilled soil, dead leaves, clay-pot shards, rain pooled under the gaps.
    # Barn decals (over packed dirt and the straw bedding). The 2x2 `hay_pile` / `spoiled_hay_pile` are laid by `stamps`.
    "barn-floor-decals": {"columns": 5, "cells": [
        # 0 — a forkful of loose hay
        ("loose_hay", [
            {"op": "blotch", "color": "#a08848", "alpha": 0.4, "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": "#c8ac62", "count": 5, "stamps": STALKS},
            {"op": "specks", "color": "#7a6432", "count": 3, "stamps": STALKS},
        ]),
        # 1 — a small tuft of hay
        ("hay_tuft", [
            {"op": "blotch", "color": "#a08848", "alpha": 0.3, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#c8ac62", "count": 3, "stamps": [STALK_H, STALK_A, DIAG]},
            {"op": "specks", "color": "#8a7238", "count": 2, "stamps": [DASH_H, ANTI]},
        ]),
        # 2 — stray straw stalks
        ("straw_scatter", [
            {"op": "specks", "color": "#b89c56", "count": 4, "stamps": STALKS},
            {"op": "specks", "color": "#7a6432", "count": 2, "stamps": [DASH_H, DIAG]},
        ]),
        # 3 — spilled grain from a split sack
        ("spilled_grain", [
            {"op": "blotch", "color": "#c8a85a", "alpha": 0.28, "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": "#d8b868", "count": 9, "stamps": [DOT]},
            {"op": "specks", "color": "#a8883e", "count": 5, "stamps": [DOT, DASH_H]},
        ]),
        # 4 — spilled feed pellets
        ("spilled_feed", [
            {"op": "pebbles", "fill": "#6a6038", "light": "#8a804a", "shadow": "#2a2414", "count": 6, "size": [(1, 1), (2, 1)]},
            {"op": "specks", "color": "#5a5030", "alpha": 0.6, "count": 3, "stamps": [DOT]},
        ]),
        # 5 — hoof prints pressed into the dirt
        ("hoof_prints", [
            {"op": "specks", "color": "#20180e", "alpha": 0.45, "count": 3, "stamps": [HOOF]},
        ]),
        # 6 — a thrown horseshoe
        ("horseshoe", pixel_ops(barn_horseshoe)),
        # 7 — cut baling twine
        ("baling_twine", pixel_ops(barn_twine)),
        # 8 — a dropped leather tack strap and buckle
        ("tack_strap", pixel_ops(barn_tack_strap)),
        # 9 — chicken feathers
        ("feathers", [
            {"op": "specks", "color": "#e8e4d8", "count": 2, "stamps": [FEATHER, [(0, 0), (1, 1), (2, 1)]]},
            {"op": "specks", "color": "#a87a4a", "count": 2, "stamps": [FEATHER, DIAG]},
            {"op": "specks", "color": "#5a4a3a", "count": 1, "stamps": [DOT]},
        ]),
        # 10 — light through the board gaps
        ("light_shaft", pixel_ops(barn_light_shaft)),
        # 11 — mouldy spoiled hay
        ("moldy_hay", [
            {"op": "blotch", "color": "#4a4a32", "alpha": 0.45, "count": 1, "radius": (3, 4)},
            {"op": "blotch", "color": "#5e6a4a", "alpha": 0.4, "count": 2, "radius": (1, 2)},
            {"op": "specks", "color": "#6a5a34", "count": 3, "stamps": STALKS},
            {"op": "specks", "color": "#c8ccb4", "alpha": 0.7, "count": 3, "stamps": [DOT]},
        ]),
        # 12-15 — a heap of loose hay, 2x2
        ("hay_pile", {"span": (2, 2), "draw": "hay_pile"}),
        # 16-19 — the same heap gone black and mouldy, slumped in a wet ring
        ("spoiled_hay_pile", {"span": (2, 2), "draw": "spoiled_hay_pile"}),
    ]},
    "greenhouse-floor-decals": {"columns": 5, "cells": [
        # 0 — a heavy scatter of pane glass: big shards, slivers and glints
        ("glass_shards_large", [
            {"op": "specks", "color": "#6a7a7e", "alpha": 0.55, "count": 2, "stamps": [SHARD, SHARD_FLIP]},
            {"op": "specks", "color": "#b8c8cc", "alpha": 0.75, "count": 4, "stamps": [SHARD, SHARD_FLIP, SLIVER, DIAG, ANTI]},
            {"op": "specks", "color": "#eef4f4", "count": 4, "stamps": [DOT]},
        ]),
        # 1 — a few shards
        ("glass_shards", [
            {"op": "specks", "color": "#b8c8cc", "alpha": 0.75, "count": 3, "stamps": [SHARD, SLIVER, ANTI]},
            {"op": "specks", "color": "#eef4f4", "count": 2, "stamps": [DOT]},
        ]),
        # 2 — glass grit ground into the floor, glinting
        ("glass_glints", [
            {"op": "specks", "color": "#b8c8cc", "alpha": 0.6, "count": 6, "stamps": [DOT, DIAG]},
            {"op": "specks", "color": "#f4f8f8", "count": 3, "stamps": [DOT]},
        ]),
        # 3 — a weed tuft
        ("weeds_tuft", [
            {"op": "specks", "color": "#5a7a3a", "count": 2, "stamps": [TUFT, TALL_BLADE, SPRIG]},
            {"op": "specks", "color": "#7a9a4a", "count": 2, "stamps": [BLADE, DOT]},
        ]),
        # 4 — a thick clump of weeds over a dark root mat
        ("weeds_patch", [
            {"op": "blotch", "color": "#26341a", "alpha": 0.35, "count": 1, "radius": (3, 5)},
            {"op": "specks", "color": "#3e5a2a", "count": 3, "stamps": [WIDE_TUFT, TUFT, TALL_BLADE]},
            {"op": "specks", "color": "#5a7a3a", "count": 3, "stamps": [TUFT, SPRIG, BLADE]},
            {"op": "specks", "color": "#8aaa52", "count": 2, "stamps": [DOT]},
        ]),
        # 5 — dandelions gone to flower in the cracks
        ("dandelions", [
            {"op": "specks", "color": "#4a6a30", "count": 2, "stamps": [ROSETTE, TUFT]},
            {"op": "specks", "color": "#d8b830", "count": 2, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#e8e4d8", "count": 1, "stamps": [DOT]},
        ]),
        # 6 — spilled potting soil, perlite flecks through it
        ("potting_soil", [
            {"op": "blotch", "color": "#1e160e", "alpha": 0.55, "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": "#2a2016", "count": 4, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#d8d4c8", "count": 3, "stamps": [DOT]},
        ]),
        # 7 — dead leaves blown in and curled
        ("dead_leaves", [
            {"op": "specks", "color": "#8a6a2a", "count": 3, "stamps": [LEAF, LEAF_FLIP]},
            {"op": "specks", "color": "#6a4a22", "count": 2, "stamps": [LEAF, DASH_H]},
            {"op": "specks", "color": "#a8843a", "count": 1, "stamps": [LEAF_FLIP]},
        ]),
        # 8 — a smashed clay pot: terracotta shards and its soil
        ("pot_shards", [
            {"op": "blotch", "color": "#2a1e14", "alpha": 0.35, "count": 1, "radius": (2, 3)},
            {"op": "pebbles", "fill": "#a8583a", "light": "#c87a52", "shadow": "#3a1e12", "count": 3, "size": [(2, 1), (3, 2), (2, 2)]},
        ]),
        # 9 — moss creeping over the damp floor
        ("moss", [
            {"op": "blotch", "color": "#3e5a2a", "alpha": 0.4, "count": 2, "radius": (2, 4)},
            {"op": "specks", "color": "#6a8a3a", "alpha": 0.7, "count": 4, "stamps": [DOT]},
        ]),
        # 10 — rain pooled under a broken pane
        ("rain_puddle", [
            {"op": "blotch", "color": "#1a1e20", "alpha": 0.35, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#5a6a70", "alpha": 0.25, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#c8d4d8", "alpha": 0.7, "count": 2, "stamps": [DASH_H, DOT]},
        ]),
        # 11-14 — 2x2: a whole pane fallen flat out of the roof, starred and holed where it hit
        ("fallen_pane", {"span": (2, 2), "draw": "fallen_pane"}),
        # 15-18 — 2x2: a ragged mat of weeds grown up through the floor
        ("weed_overgrowth", {"span": (2, 2), "draw": "weed_overgrowth"}),
    ]},
    # Church floor decals (nave, side chapel, vestry; mausoleum reuse): the aisle's red carpet runner as
    # 1x3 SPANs (top end, a middle that repeats, bottom end) laid by `runner` in CONFIG.floorSets — plain,
    # worn threadbare, torn up — then wax, hymnal pages, dust, stained-glass shards, pew splinters,
    # blood, and the desecrated skin's 2x2 blood circle.
    "church-floor-decals": {"columns": 5, "cells": [
        # 0-2 / 3-5 / 6-8 — the red runner, worn, torn
        ("runner", {"span": (1, 3), "draw": "runner"}),
        ("runner_worn", {"span": (1, 3), "draw": "runner_worn"}),
        ("runner_torn", {"span": (1, 3), "draw": "runner_torn"}),
        # 9 — candle wax dripped and spattered
        ("candle_wax", [
            {"op": "pebbles", "fill": "#d8ccb0", "light": "#ece4d0", "shadow": "#5a5040", "count": 3, "size": [(1, 1), (2, 1), (2, 2)]},
            {"op": "specks", "color": "#c8bca0", "alpha": 0.8, "count": 3, "stamps": [DOT]},
        ]),
        # 10 — loose hymnal pages, a line of print on each
        ("hymnal_pages", [
            {"op": "pebbles", "fill": "#d8d0b8", "light": "#ece6d4", "shadow": "#3a342a", "count": 2, "size": [(3, 4), (4, 3)]},
            {"op": "specks", "color": "#6a6050", "count": 3, "stamps": [DASH_H]},
        ]),
        # 11 — grey dust drifted thick
        ("dust", [
            {"op": "blotch", "color": "#b4aea2", "alpha": 0.2, "count": 2, "radius": (3, 5)},
            {"op": "specks", "color": "#c4beb2", "alpha": 0.5, "count": 4, "stamps": [DOT, DASH_H]},
        ]),
        # 12 — stained-glass shards fallen from the windows: ruby, cobalt, amber, green
        ("stained_glass", [
            {"op": "specks", "color": "#a8242a", "alpha": 0.85, "count": 2, "stamps": [DIAG, [(0, 0), (1, 0), (0, 1)]]},
            {"op": "specks", "color": "#2a4a9a", "alpha": 0.85, "count": 2, "stamps": [ANTI, DASH_H]},
            {"op": "specks", "color": "#d8a030", "alpha": 0.85, "count": 1, "stamps": [CROSS]},
            {"op": "specks", "color": "#3a8a4a", "alpha": 0.85, "count": 1, "stamps": [DASH_V]},
            {"op": "specks", "color": "#f4f0e0", "count": 2, "stamps": [DOT]},
        ]),
        # 13 — splinters hacked off a pew
        ("splinters", [
            {"op": "specks", "color": "#8a6a44", "count": 3, "stamps": [[(0, 0), (1, 0), (2, 0)], DIAG, ANTI]},
            {"op": "specks", "color": "#5a4028", "count": 2, "stamps": [DASH_H, DOT]},
        ]),
        # 14 — a dried blood pool
        ("blood", [
            {"op": "blotch", "color": "#4a0c0a", "alpha": 0.55, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#3a0806", "alpha": 0.7, "count": 3, "stamps": [DOT, DASH_V]},
        ]),
        # 15 — a blood drag smear, something hauled down the nave
        ("blood_drag", [
            {"op": "specks", "color": "#4a0c0a", "alpha": 0.6, "count": 1,
             "stamps": [[(0, y) for y in range(2, 8)] + [(1, y) for y in range(10)] + [(2, y) for y in range(1, 6)]]},
            {"op": "specks", "color": "#3a0806", "alpha": 0.7, "count": 2, "stamps": [DOT]},
        ]),
        # 16-19 — 2x2: a crude ring daubed in blood on the flags (desecrated)
        ("blood_circle", {"span": (2, 2), "draw": "blood_circle"}),
    ]},
    # Crypt floor decals (mausoleum, over `stone-flag`; the church sheet adds dust, wax and blood):
    # cobwebs, dust drifts, rat droppings, dried flowers and a wilted wreath left on a tomb; the robbed
    # skin's loose bones, skull, ribs, chips off a prised lid and coffin splinters, the 2x2 `bone_pile`.
    "crypt-floor-decals": {"columns": 5, "cells": [
        # 0 — a corner web, strands fanned out of the north-west corner
        ("cobweb_nw", [
            {"op": "lattice", "color": "#eceae4", "alpha": 0.72, "spacing": (16, 16), "offset": (1, 1), "stamp": WEB_CORNER},
        ]),
        # 1 — the same out of the north-east corner
        ("cobweb_ne", [
            {"op": "lattice", "color": "#eceae4", "alpha": 0.72, "spacing": (16, 16), "offset": (1, 1), "stamp": WEB_CORNER_NE},
        ]),
        # 2 — a whole round web strung low across the flags
        ("cobweb", [
            {"op": "lattice", "color": "#eceae4", "alpha": 0.7, "spacing": (16, 16), "offset": (7, 7), "stamp": WEB_CENTRE},
            {"op": "lattice", "color": "#e4e0d8", "alpha": 0.7, "spacing": (16, 16), "offset": (7, 7), "stamp": [(0, 0)]},
        ]),
        # 3 — a torn web hanging in broken strands, dust caught in it
        ("cobweb_torn", [
            {"op": "lattice", "color": "#e4e2dc", "alpha": 0.68, "spacing": (16, 16), "offset": (2, 2), "stamp": WEB_TORN},
            {"op": "specks", "color": "#b4aea2", "alpha": 0.4, "count": 3, "stamps": [DOT, DASH_H]},
        ]),
        # 4 — loose long bones out of a broken coffin
        ("bones", [
            {"op": "specks", "color": "#d4ccb4", "count": 2, "stamps": [BONE_H, BONE_V, BONE_DIAG]},
            {"op": "specks", "color": "#b8b098", "count": 2, "stamps": [DASH_H, DIAG, DOT]},
        ]),
        # 5 — a skull face up, its jaw gone
        ("skull", [
            {"op": "lattice", "color": "#d4ccb4", "spacing": (16, 16), "offset": (4, 4), "stamp": glyph(SKULL, "X")},
            {"op": "lattice", "color": "#ece6d2", "spacing": (16, 16), "offset": (4, 4), "stamp": glyph(SKULL, "L")},
            {"op": "lattice", "color": "#2a2620", "spacing": (16, 16), "offset": (4, 4), "stamp": glyph(SKULL, "on")},
            {"op": "lattice", "color": "#1e1c18", "alpha": 0.45, "spacing": (16, 16), "offset": (4, 11), "stamp": [(1, 0), (3, 0), (5, 0)]},
            {"op": "specks", "color": "#c4bca4", "count": 2, "stamps": [DOT, DASH_V]},
        ]),
        # 6 — a spill of ribs and a length of spine
        ("ribs", [
            {"op": "specks", "color": "#d4ccb4", "count": 4, "stamps": [RIB, RIB_FLIP]},
            {"op": "specks", "color": "#b8b098", "count": 2, "stamps": [[(0, 0), (0, 2), (0, 4)], DASH_V]},
        ]),
        # 7 — bone fragments and loose teeth
        ("bone_fragments", [
            {"op": "specks", "color": "#d4ccb4", "count": 5, "stamps": [DOT, DASH_H, DASH_V, DIAG]},
            {"op": "specks", "color": "#ece6d2", "count": 3, "stamps": [DOT]},
        ]),
        # 8 — granite chips knocked off a prised lid
        ("stone_chips", [
            {"op": "pebbles", "fill": "#bab4a8", "light": "#d8d2c6", "shadow": "#3a3834", "count": 5, "size": [(1, 1), (2, 1), (2, 2)]},
            {"op": "specks", "color": "#b4aea2", "alpha": 0.5, "count": 3, "stamps": [DOT]},
        ]),
        # 9 — a heap of rubble where a lid came down, grit round it
        ("rubble", [
            {"op": "blotch", "color": "#c4beb2", "alpha": 0.32, "count": 1, "radius": (3, 5)},
            {"op": "pebbles", "fill": "#a8a296", "light": "#cac4b8", "shadow": "#2e2c28", "count": 3, "size": [(3, 2), (2, 2), (3, 3)]},
            {"op": "pebbles", "fill": "#bab4a8", "light": "#d8d2c6", "shadow": "#3a3834", "count": 3, "size": [(1, 1), (2, 1)]},
        ]),
        # 10 — dust drifted deep, undisturbed for years
        ("dust_drift", [
            {"op": "blotch", "color": "#c8c2b6", "alpha": 0.34, "count": 3, "radius": (4, 6)},
            {"op": "specks", "color": "#c4beb2", "alpha": 0.5, "count": 5, "stamps": [DOT, DASH_H]},
        ]),
        # 11 — footprints scuffed through the dust
        ("dust_footprints", [
            {"op": "blotch", "color": "#c8c2b6", "alpha": 0.32, "count": 2, "radius": (5, 6)},
            {"op": "specks", "color": "#4a4640", "alpha": 0.4, "count": 3,
             "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]]},
        ]),
        # 12 — rat droppings
        ("rat_droppings", [
            {"op": "specks", "color": "#1e1a16", "alpha": 0.85, "count": 9, "stamps": [DOT, DOT, DASH_H, DASH_V]},
        ]),
        # 13 — a bunch of dried flowers, the petals gone brown
        ("dried_flowers", [
            {"op": "specks", "color": "#5a5432", "count": 3, "stamps": [SLIVER, TALL_BLADE, SPRIG]},
            {"op": "specks", "color": "#7a3a34", "count": 2, "stamps": [CROSS, DOT]},
            {"op": "specks", "color": "#a87a4a", "count": 2, "stamps": [DOT, DASH_H]},
        ]),
        # 14 — a wilted funeral wreath, faded ribbon trailing
        ("wilted_wreath", [
            {"op": "lattice", "color": "#4a4a2a", "spacing": (16, 16), "offset": (8, 7), "stamp": WREATH_LEAVES},
            {"op": "lattice", "color": "#7a3a34", "spacing": (16, 16), "offset": (8, 7), "stamp": WREATH_BLOOMS},
            {"op": "lattice", "color": "#6a5a7a", "spacing": (16, 16), "offset": (8, 7), "stamp": [(-1, 5), (-2, 6), (1, 5), (2, 6)]},
        ]),
        # 15 — coffin splinters, dark varnished wood and bent nails
        ("coffin_splinters", [
            {"op": "specks", "color": "#4a2e1c", "count": 3, "stamps": [[(0, 0), (1, 0), (2, 0)], SLIVER, ANTI]},
            {"op": "specks", "color": "#6e5038", "count": 1, "stamps": [DIAG, DASH_H]},
            {"op": "specks", "color": "#6a6a66", "count": 2, "stamps": [[(0, 0), (1, 0), (1, 1)], DASH_V]},
        ]),
        # 16-19 — 2x2: a pile of bones heaped out of a robbed coffin, a skull on top
        ("bone_pile", {"span": (2, 2), "draw": "bone_pile"}),
    ]},
    # Military floor decals (barracks; shared: mess hall, radio shack, command building, armory,
    # bunker level 1). The painted center line comes both ways — 1x3 north-south and 3x1 east-west
    # SPANs (end, repeating middle, end) laid by `lines` (`axis: 'ew'`, `center` in CONFIG.floorSets).
    "military-floor-decals": {"columns": 5, "cells": [
        # 0-2 — a yellow painted center line, north end / middle / south end
        ("center_line", {"span": (1, 3), "draw": "center_line"}),
        # 3-5 — the same, scuffed by boots
        ("center_line_worn", {"span": (1, 3), "draw": "center_line_worn"}),
        # 6-8 — the line east-west, west end / middle / east end
        ("center_line_ew", {"span": (3, 1), "draw": "center_line_ew"}),
        # 9-11 — east-west, scuffed
        ("center_line_ew_worn", {"span": (3, 1), "draw": "center_line_ew_worn"}),
        # 12 — muddy boot prints, a lug sole
        ("boot_prints", [
            {"op": "specks", "color": "#2e2a20", "alpha": 0.55, "count": 2,
             "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (0, 4), (1, 4)]]},
            {"op": "specks", "color": "#2e2a20", "alpha": 0.3, "count": 2, "stamps": [DOT]},
        ]),
        # 13 — black heel scuffs
        ("scuff_marks", [
            {"op": "specks", "color": "#1c1c1a", "alpha": 0.45, "count": 4,
             "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)], [(0, 0), (1, 0), (2, 1), (3, 1)], ANTI]},
        ]),
        # 14 — dried mud knocked off a boot
        ("mud", [
            {"op": "blotch", "color": "#3a2e1e", "alpha": 0.45, "count": 1, "radius": (2, 3)},
            {"op": "pebbles", "fill": "#4a3c28", "light": "#5e4e36", "shadow": "#1e1810", "count": 2, "size": [(1, 1), (2, 1)]},
        ]),
        # 15 — a grime smear
        ("grime", [
            {"op": "blotch", "color": "#1e1c16", "alpha": 0.24, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#1e1c16", "alpha": 0.4, "count": 4, "stamps": [DASH_H, [(0, 0), (1, 0), (2, 0)]]},
        ]),
        # 16 — spent brass casings
        ("shell_casings", [
            {"op": "specks", "color": "#b8903a", "count": 4, "stamps": [DASH_H, DASH_V, DIAG]},
            {"op": "specks", "color": "#6a4a1a", "count": 2, "stamps": [DOT]},
        ]),
        # 17 — dog tags on a bead chain
        ("dog_tags", [
            {"op": "pebbles", "fill": "#a8aca8", "light": "#dcdeda", "shadow": "#2a2a28", "count": 2, "size": [(2, 3), (3, 2)]},
            {"op": "specks", "color": "#8a8c88", "count": 3, "stamps": [DIAG, ANTI, DOT]},
        ]),
        # 18 — cigarette butts stubbed out on the slab
        ("cigarette_butts", [
            {"op": "specks", "color": "#d8d0bc", "count": 3, "stamps": [DASH_H, DASH_V]},
            {"op": "specks", "color": "#b8783a", "count": 2, "stamps": [DOT]},
            {"op": "specks", "color": "#1e1c1a", "alpha": 0.5, "count": 2, "stamps": [DOT]},
        ]),
        # 19 — scattered duty rosters and forms, a line of type on each
        ("paperwork", [
            {"op": "pebbles", "fill": "#d4d0c0", "light": "#e8e6da", "shadow": "#3a382e", "count": 2, "size": [(3, 4), (4, 3)]},
            {"op": "specks", "color": "#5a5a50", "count": 3, "stamps": [DASH_H]},
        ]),
        # 20 — torn MRE pouches, olive and tan
        ("mre_wrapper", [
            {"op": "pebbles", "fill": "#6a6440", "light": "#86805a", "shadow": "#22201a", "count": 1, "size": [(3, 2), (4, 2)]},
            {"op": "specks", "color": "#a89a6e", "count": 2, "stamps": [[(0, 0), (1, 0), (1, 1)], DASH_H]},
        ]),
        # 21 — a spilled deck of playing cards
        ("playing_cards", [
            {"op": "specks", "color": "#e4e0d4", "count": 4, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2)], [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1)]]},
            {"op": "specks", "color": "#9a2a24", "count": 2, "stamps": [DOT]},
            {"op": "specks", "color": "#1e1c1a", "count": 1, "stamps": [DOT]},
        ]),
        # 22 — a dried blood pool
        ("blood", [
            {"op": "blotch", "color": "#4a0c0a", "alpha": 0.55, "count": 1, "radius": (2, 4)},
            {"op": "specks", "color": "#3a0806", "alpha": 0.7, "count": 3, "stamps": [DOT, DASH_V]},
        ]),
        # 23 — a blood drag smear down the hall
        ("blood_drag", [
            {"op": "specks", "color": "#4a0c0a", "alpha": 0.6, "count": 1,
             "stamps": [[(x, 2) for x in range(2, 8)] + [(x, 3) for x in range(10)] + [(x, 4) for x in range(1, 6)]]},
            {"op": "specks", "color": "#3a0806", "alpha": 0.7, "count": 2, "stamps": [DOT]},
        ]),
        # 24 — broken window glass
        ("glass", [
            {"op": "specks", "color": "#b8c8cc", "alpha": 0.75, "count": 4, "stamps": [DIAG, ANTI, DOT]},
            {"op": "specks", "color": "#eef4f4", "count": 2, "stamps": [DOT]},
        ]),
        # 25 — grey dust drifted in a corner
        ("dust", [
            {"op": "blotch", "color": "#a8aaa6", "alpha": 0.2, "count": 2, "radius": (3, 5)},
            {"op": "specks", "color": "#b8bab4", "alpha": 0.5, "count": 4, "stamps": [DOT, DASH_H]},
        ]),
        # 26-28 — cable run (radio shack): bundled cables snaking north-south, plugged at each end
        ("cable_run", {"span": (1, 3), "draw": "cable_run"}),
        # 29-31 — the cable run east-west, west end / middle / east end
        ("cable_run_ew", {"span": (3, 1), "draw": "cable_run_ew"}),
        # 32-34 — east-west, silver-taped down to the floor
        ("cable_run_ew_taped", {"span": (3, 1), "draw": "cable_run_ew_taped"}),
        # 35 — a coiled black lead, its tail trailing off
        ("cable_coil", cable_ops(CABLE_COIL, "#1c1c1e", "#3c3c42")),
        # 36 — slack black and grey leads doubled back on themselves, plugs on the black one's ends
        ("cable_bend", cable_ops(CABLE_BEND_GREY, "#4c4e50", "#70726f") + cable_ops(CABLE_BEND_BLACK, "#1c1c1e", "#3c3c42") + [
            {"op": "lattice", "color": "#8a8c88", "spacing": (16, 16), "offset": (1, 1), "stamp": [(0, 3), (1, 3), (0, 12), (1, 12)]},
            {"op": "lattice", "color": "#b0b2ae", "spacing": (16, 16), "offset": (1, 1), "stamp": [(0, 2), (1, 2), (0, 11), (1, 11)]},
        ]),
        # 37 — a short run taped down with a strip of silver tape
        ("cable_taped", cable_ops(CABLE_TAPED_BLACK, "#1c1c1e", "#3c3c42") + cable_ops(CABLE_TAPED_GREY, "#4c4e50", "#70726f") + [
            {"op": "lattice", "color": "#9a9c96", "spacing": (16, 16), "offset": (1, 1), "stamp": [(x, y) for x, y in CABLE_TAPE if y not in (3, 11)]},
            {"op": "lattice", "color": "#c2c4be", "spacing": (16, 16), "offset": (1, 1), "stamp": [(x, y) for x, y in CABLE_TAPE if y == 3]},
            {"op": "lattice", "color": "#5c5e5a", "spacing": (16, 16), "offset": (1, 1), "stamp": [(x, y) for x, y in CABLE_TAPE if y == 11]},
        ]),
        # 38 — a steel floor junction box, its leads running off west
        ("cable_junction", cable_ops(CABLE_JUNCTION_BLACK, "#1c1c1e", "#3c3c42") + cable_ops(CABLE_JUNCTION_GREY, "#4c4e50", "#70726f") + [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.35, "spacing": (16, 16), "offset": (1, 1), "stamp": [(x, 10) for x in range(5, 13)]},
            {"op": "lattice", "color": "#6e706c", "spacing": (16, 16), "offset": (1, 1),
             "stamp": [(x, y) for x, y in CABLE_JUNCTION_PLATE if 4 < x < 11 and 3 < y < 9 and (x, y) not in ((5, 4), (10, 4), (5, 8), (10, 8), (7, 6), (8, 6))]},
            {"op": "lattice", "color": "#9a9c96", "spacing": (16, 16), "offset": (1, 1), "stamp": [(x, y) for x, y in CABLE_JUNCTION_PLATE if (x == 4 or y == 3) and x < 11 and y < 9]},
            {"op": "lattice", "color": "#3a3c3a", "spacing": (16, 16), "offset": (1, 1), "stamp": [(x, y) for x, y in CABLE_JUNCTION_PLATE if x == 11 or y == 9]},
            {"op": "lattice", "color": "#2a2a28", "spacing": (16, 16), "offset": (1, 1), "stamp": [(5, 4), (10, 4), (5, 8), (10, 8), (7, 6), (8, 6)]},
        ]),
        # 39 — a severed lead, copper frayed out of both ends
        ("cable_cut", cable_ops(CABLE_CUT_BLACK, "#1c1c1e", "#3c3c42") + cable_ops(CABLE_CUT_GREY, "#4c4e50", "#70726f") + [
            {"op": "lattice", "color": "#c07a3a", "spacing": (16, 16), "offset": (1, 1), "stamp": [(4, 6), (5, 5), (4, 7), (9, 6), (9, 7), (8, 8)]},
            {"op": "lattice", "color": "#e0a060", "spacing": (16, 16), "offset": (1, 1), "stamp": [(6, 4), (5, 7), (8, 6), (7, 9)]},
        ]),
    ]},
    # Triage floor decals (quonset field hospital; shared: military infirmary, clinic): chalked
    # priority marks, an X, an arrow, the 2x1 / 1x2 chalked cot bay laid by `stamps`; bloody gauze,
    # wrappers, a syringe, an empty IV bag, a red-cross kit lid, iodine, blood, pills, gloves, shears.
    "triage-floor-decals": {"columns": 5, "cells": [
        # 0-2 — chalked triage priority, T1 / T2 / T3, underlined
        ("chalk_t1", chalk_ops(chalk_at(CHALK_T1, 3, 3) + CHALK_UNDERLINE)),
        ("chalk_t2", chalk_ops(chalk_at(CHALK_T2, 3, 3) + CHALK_UNDERLINE)),
        ("chalk_t3", chalk_ops(chalk_at(CHALK_T3, 3, 3) + CHALK_UNDERLINE)),
        # 3 — a big chalk X, someone past saving
        ("chalk_x", chalk_ops(CHALK_X)),
        # 4 — a chalk arrow pointing east, the way to the next bay
        ("chalk_arrow", chalk_ops(CHALK_ARROW)),
        # 5 — a wad of blood-soaked gauze
        ("bloody_gauze", [
            {"op": "lattice", "color": "#7a1410", "spacing": (16, 16), "offset": (0, 0), "stamp": GAUZE_BLOOD},
            {"op": "lattice", "color": "#e6e2d6", "spacing": (16, 16), "offset": (0, 0), "stamp": GAUZE_CLOTH},
            {"op": "lattice", "color": "#c8c2b4", "spacing": (16, 16), "offset": (0, 0), "stamp": GAUZE_WEAVE},
            {"op": "specks", "color": "#4a0c0a", "alpha": 0.7, "count": 2, "stamps": [DOT]},
        ]),
        # 6 — torn bandage wrappers, white paper with a red stripe
        ("bandage_wrappers", [
            {"op": "pebbles", "fill": "#e4e0d6", "light": "#f4f2ec", "shadow": "#3a3830", "count": 3, "size": [(3, 2), (4, 2), (2, 3)]},
            {"op": "specks", "color": "#b02a24", "count": 3, "stamps": [DASH_H, DOT]},
        ]),
        # 7 — a used syringe, a drop of blood still in the barrel
        ("syringe", [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.35, "spacing": (16, 16), "offset": (0, 0), "stamp": [(x, 9) for x in range(5, 11)]},
            {"op": "lattice", "color": "#c8d4d8", "alpha": 0.85, "spacing": (16, 16), "offset": (0, 0), "stamp": SYRINGE_BARREL},
            {"op": "lattice", "color": "#8a1a14", "spacing": (16, 16), "offset": (0, 0), "stamp": SYRINGE_FLUID},
            {"op": "lattice", "color": "#9a9c9e", "spacing": (16, 16), "offset": (0, 0), "stamp": SYRINGE_STEEL},
            {"op": "specks", "color": "#d8782a", "count": 1, "stamps": [DASH_H]},
        ]),
        # 8 — an empty IV bag, its tubing trailing off
        ("iv_bag", [
            {"op": "lattice", "color": "#c4ccd0", "alpha": 0.7, "spacing": (16, 16), "offset": (0, 0), "stamp": [p for p in IV_BAG if p not in IV_LABEL]},
            {"op": "lattice", "color": "#eceae4", "spacing": (16, 16), "offset": (0, 0), "stamp": IV_LABEL},
            {"op": "lattice", "color": "#b8c4c8", "alpha": 0.85, "spacing": (16, 16), "offset": (0, 0), "stamp": IV_TUBE},
        ]),
        # 9 — the lid off an aid kit, a red cross on white
        ("aid_kit_lid", [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.4, "spacing": (16, 16), "offset": (0, 0), "stamp": KIT_SHADOW},
            {"op": "lattice", "color": "#e8e6de", "spacing": (16, 16), "offset": (0, 0), "stamp": KIT_FACE},
            {"op": "lattice", "color": "#a8a69e", "spacing": (16, 16), "offset": (0, 0), "stamp": KIT_RIM},
            {"op": "lattice", "color": "#b8221c", "spacing": (16, 16), "offset": (0, 0), "stamp": KIT_CROSS},
        ]),
        # 10 — a spilled iodine stain, orange-brown
        ("iodine_stain", [
            {"op": "blotch", "color": "#8a3e10", "alpha": 0.5, "count": 1, "radius": (3, 4)},
            {"op": "specks", "color": "#6a2c0a", "alpha": 0.65, "count": 3, "stamps": [DOT, DASH_H]},
        ]),
        # 11 — a dark pool of blood where someone lay
        ("blood_pool", [
            {"op": "blotch", "color": "#5a0c0a", "alpha": 0.65, "count": 1, "radius": (4, 5)},
            {"op": "specks", "color": "#3a0806", "alpha": 0.75, "count": 3, "stamps": [DOT, DASH_V, DASH_H]},
        ]),
        # 12 — blood spatter
        ("blood_spatter", [
            {"op": "specks", "color": "#5a0c0a", "alpha": 0.8, "count": 8, "stamps": [DOT, DOT, DASH_H, DIAG]},
            {"op": "specks", "color": "#7a1a14", "alpha": 0.7, "count": 3, "stamps": [DOT]},
        ]),
        # 13 — spilled pills and a tipped orange bottle
        ("pills", [
            {"op": "pebbles", "fill": "#c8701e", "light": "#e8a050", "shadow": "#2a1a0a", "count": 1, "size": [(2, 3), (3, 2)]},
            {"op": "specks", "color": "#eceae2", "count": 5, "stamps": [DOT]},
            {"op": "specks", "color": "#d8c860", "count": 2, "stamps": [DOT]},
        ]),
        # 14 — a discarded blue nitrile glove
        ("glove", [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.3, "spacing": (16, 16), "offset": (0, 0), "stamp": [(4 + x, 12) for x in range(3, 6)]},
            {"op": "lattice", "color": "#6a90bc", "spacing": (16, 16), "offset": (0, 0), "stamp": [(4 + x, 4 + y) for x, y in glyph(GLOVE, "X")]},
            {"op": "specks", "color": "#7a1410", "alpha": 0.6, "count": 1, "stamps": [DOT]},
        ]),
        # 15 — trauma shears dropped open
        ("shears", [
            {"op": "lattice", "color": "#b4b8bc", "spacing": (16, 16), "offset": (0, 0), "stamp": SHEARS_BLADE},
            {"op": "lattice", "color": "#2a2a2c", "spacing": (16, 16), "offset": (0, 0), "stamp": SHEARS_HANDLE},
        ]),
        # 16-17 — 2x1: a cot bay outlined in chalk, T1 chalked in its corner
        ("chalk_zone", {"span": (2, 1), "draw": "chalk_zone"}),
        # 18-19 — 1x2: the same bay north-south
        ("chalk_zone_ns", {"span": (1, 2), "draw": "chalk_zone"}),
    ]},
    # Medical floor decals (military infirmary; shared: clinic / small hospital, lab levels): the painted blue
    # wayfinding stripe 1x3 / 3x1 laid by `lines`, a 2x1 blood drag trail by `stamps`, red-and-white quarantine
    # floor tape 3x1 by `lines` (`first`: across the room's north row), a spilled reagent, bloody boot prints,
    # a dropped clipboard, swabs and needle caps, a torn biohazard bag, a round floor drain. Gauze, syringes,
    # pills, gloves and blood pools stay on `triage-floor-decals`.
    "medical-floor-decals": {"columns": 5, "cells": [
        # 0-2 — a blue painted wayfinding stripe, north end / middle / south end
        ("direction_stripe", {"span": (1, 3), "draw": "direction_stripe"}),
        # 3-5 — the stripe east-west, west end / middle / east end
        ("direction_stripe_ew", {"span": (3, 1), "draw": "direction_stripe_ew"}),
        # 6-8 — east-west, scuffed by gurney wheels and boots
        ("direction_stripe_ew_worn", {"span": (3, 1), "draw": "direction_stripe_ew_worn"}),
        # 9-11 — red-and-white quarantine tape stuck across the floor, peeling, west end / middle / east end
        ("quarantine_tape_ew", {"span": (3, 1), "draw": "quarantine_tape_ew"}),
        # 12-13 — 2x1: a long smeared blood trail where someone was dragged, handprint smudges at the west end
        ("blood_trail", {"span": (2, 1), "draw": "blood_trail"}),
        # 14 — a spilled lab reagent, a sickly green-yellow sheen and an etched rim (lab breadcrumb)
        ("chemical_spill", [
            {"op": "blotch", "color": "#3a3e14", "alpha": 0.4, "count": 1, "radius": (4, 5)},
            {"op": "blotch", "color": "#8a9a2a", "alpha": 0.45, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#c8dc5a", "alpha": 0.8, "count": 3, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#1e2008", "alpha": 0.5, "count": 3, "stamps": [DOT]},
        ]),
        # 15 — bloody boot prints
        ("bloody_footprints", [
            {"op": "specks", "color": "#5a0c0a", "alpha": 0.7, "count": 3, "stamps": [BOOT_PRINT]},
            {"op": "specks", "color": "#4a0c0a", "alpha": 0.4, "count": 3, "stamps": [BOOT_PRINT, DOT]},
        ]),
        # 16 — a dropped clipboard, a patient chart still clipped to it
        ("clipboard", [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.35, "spacing": (16, 16), "offset": (0, 0), "stamp": CLIPBOARD_SHADOW},
            {"op": "lattice", "color": "#7a5a34", "spacing": (16, 16), "offset": (0, 0), "stamp": CLIPBOARD},
            {"op": "lattice", "color": "#e6e2d4", "spacing": (16, 16), "offset": (0, 0), "stamp": CLIPBOARD_PAPER},
            {"op": "lattice", "color": "#6a6a66", "spacing": (16, 16), "offset": (0, 0), "stamp": CLIPBOARD_LINES},
            {"op": "lattice", "color": "#b4b8bc", "spacing": (16, 16), "offset": (0, 0), "stamp": CLIPBOARD_CLIP},
        ]),
        # 17 — scattered cotton swabs and orange needle caps
        ("swabs_caps", [
            {"op": "lattice", "color": "#d8d4c8", "spacing": (16, 16), "offset": (0, 0), "stamp": SWAB_STICKS},
            {"op": "lattice", "color": "#f4f2ec", "spacing": (16, 16), "offset": (0, 0), "stamp": SWAB_TIPS},
            {"op": "lattice", "color": "#d8782a", "spacing": (16, 16), "offset": (0, 0), "stamp": NEEDLE_CAPS},
            {"op": "specks", "color": "#7a1410", "alpha": 0.6, "count": 1, "stamps": [DOT]},
        ]),
        # 18 — a torn red biohazard bag, its trefoil half rubbed off
        ("biohazard_bag", [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.35, "spacing": (16, 16), "offset": (0, 0), "stamp": BIO_SHADOW},
            {"op": "lattice", "color": "#a82a20", "spacing": (16, 16), "offset": (0, 0), "stamp": BIO_BODY},
            {"op": "lattice", "color": "#7a1a14", "spacing": (16, 16), "offset": (0, 0), "stamp": BIO_FOLD},
            {"op": "lattice", "color": "#1e1a18", "spacing": (16, 16), "offset": (0, 0), "stamp": BIO_SYMBOL},
            {"op": "lattice", "color": "#2a1410", "alpha": 0.7, "spacing": (16, 16), "offset": (0, 0), "stamp": BIO_TEAR},
        ]),
        # 19 — a round floor drain, a dark stain ring round it
        ("floor_drain", [
            {"op": "lattice", "color": "#2a2418", "alpha": 0.3, "spacing": (16, 16), "offset": (0, 0), "stamp": DRAIN_STAIN},
            {"op": "lattice", "color": "#5a5c5a", "spacing": (16, 16), "offset": (0, 0), "stamp": DRAIN_RIM},
            {"op": "lattice", "color": "#9a9c98", "spacing": (16, 16), "offset": (0, 0), "stamp": DRAIN_RIM_LIT},
            {"op": "lattice", "color": "#0e0c0a", "spacing": (16, 16), "offset": (0, 0), "stamp": DRAIN_SLOTS},
            {"op": "lattice", "color": "#4a4c4a", "spacing": (16, 16), "offset": (0, 0), "stamp": DRAIN_BARS},
        ]),
    ]},
    # Utility floor decals (pump house / substation; shared: power plant, sewer maintenance room, bunker
    # generator room). The hatches are sealed, visual only (no MULTI-LEVEL ladder down); the 2x2 by `stamps`.
    "utility-floor-decals": {"columns": 5, "cells": [
        # 0 — a round manhole cover, tread plate, in a painted hazard ring
        ("hatch_round", pixel_ops(utility_hatch_round)),
        # 1 — a square hinged steel hatch, hazard-striped border
        ("hatch_square", pixel_ops(utility_hatch_square)),
        # 2 — a pipe up through the slab, capped with a blind flange, rust bled round its collar
        ("pipe_stub", pixel_ops(utility_pipe_stub)),
        # 3 — the same pipe cut off, its open bore weeping water
        ("pipe_stub_open", pixel_ops(lambda x, y: utility_pipe_stub(x, y, open_=True))),
        # 4 — cables rising out of a floor conduit collar
        ("cable_floor", pixel_ops(utility_cable_floor)),
        # 5 — a sump pit: a steel grate over standing water
        ("sump_grate", pixel_ops(utility_sump)),
        # 6 — a puddle of leaked water, a glint on it
        ("water_puddle", [
            {"op": "blotch", "color": WATER, "alpha": 0.45, "count": 1, "radius": (4, 5)},
            {"op": "blotch", "color": WATER_DEEP, "alpha": 0.35, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": WATER_GLINT, "alpha": 0.6, "count": 2, "stamps": [DASH_H, DOT]},
        ]),
        # 7 — a drip puddle, rings spreading from a fresh drop
        ("drip_puddle", pixel_ops(utility_drip_puddle)),
        # 8 — rust streaks run off a leaking fitting
        ("rust_stain", [
            {"op": "blotch", "color": RUST, "alpha": 0.3, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": RUST, "alpha": 0.5, "count": 3,
             "stamps": [[(0, y) for y in range(5)], [(0, y) for y in range(4)] + [(1, 4), (1, 5)], [(0, y) for y in range(6)]]},
            {"op": "specks", "color": RUST_LIT, "alpha": 0.6, "count": 3, "stamps": [DOT, DASH_V]},
        ]),
        # 9 — a green coolant spill
        ("coolant_spill", [
            {"op": "blotch", "color": "#2e7a5e", "alpha": 0.45, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#3a9a74", "alpha": 0.35, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#8ad0b0", "alpha": 0.6, "count": 2, "stamps": [DOT, DASH_H]},
        ]),
        # 10 — a green-brown sludge leak, bubbles on it
        ("sludge_leak", [
            {"op": "blotch", "color": "#3e3a1e", "alpha": 0.55, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#4e5224", "alpha": 0.45, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#2a2612", "alpha": 0.7, "count": 3, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#6a6e34", "alpha": 0.8, "count": 3, "stamps": [DOT]},
        ]),
        # 11 — an electrical burn: black core, scorch spokes, a melted copper bead
        ("scorch_mark", pixel_ops(utility_scorch)),
        # 12 — a coiled green rubber hose, its brass nozzle
        ("coiled_hose", cable_ops(HOSE, "#34442e", "#566a4a") + [
            {"op": "lattice", "color": "#b8903a", "spacing": (16, 16), "offset": (1, 1), "stamp": [(13, 12), (14, 12), (13, 13)]},
        ]),
        # 13 — loose bolts, nuts and washers
        ("bolts_washers", [
            {"op": "specks", "color": "#9a9a94", "count": 2, "stamps": [[(0, 0), (1, 0), (2, 0), (0, 1), (2, 1), (0, 2), (1, 2), (2, 2)]]},
            {"op": "pebbles", "fill": "#6a6a68", "light": "#a8a8a2", "shadow": "#1a1814", "count": 3, "size": [(1, 1), (2, 1), (1, 2)]},
            {"op": "specks", "color": "#5a5a58", "count": 2, "stamps": [[(0, 0), (1, 0), (0, 1), (1, 1)]]},
        ]),
        # 14 — a dropped open-end spanner
        ("wrench", pixel_ops(utility_wrench)),
        # 15 — concrete grit and dust
        ("grit", [
            {"op": "blotch", "color": "#8a8478", "alpha": 0.2, "count": 2, "radius": (3, 5)},
            {"op": "specks", "color": "#a49e92", "alpha": 0.7, "count": 8, "stamps": [DOT, DOT, DASH_H]},
            {"op": "pebbles", "fill": "#7e7a72", "light": "#9a968e", "shadow": "#2a2824", "count": 2, "size": [(1, 1), (2, 1)]},
        ]),
        # 16-19 — 2x2: a big sealed maintenance hatch, locking wheel, weld beads, a keep-clear hazard ring
        ("maintenance_hatch", {"span": (2, 2), "draw": "maintenance_hatch"}),
    ]},
    # Warehouse floor decals (shared: factory floor, loading docks, big-box stock rooms). The painted aisle
    # line and hazard stripe are 3x1 east-west SPANs (west end, repeating middle, east end) laid by `lines`
    # (`axis: 'ew'`); the 2x2 pallet ghost by `stamps`.
    "warehouse-floor-decals": {"columns": 5, "cells": [
        # 0-2 — a wide safety-yellow aisle line, west end / middle / east end
        ("aisle_line_ew", {"span": (3, 1), "draw": "aisle_line_ew"}),
        # 3-5 — the same, ground down by forklift tyres
        ("aisle_line_ew_worn", {"span": (3, 1), "draw": "aisle_line_ew_worn"}),
        # 6-8 — a yellow-and-black diagonal hazard stripe (dock edge, keep-clear lane)
        ("hazard_stripe_ew", {"span": (3, 1), "draw": "hazard_stripe_ew"}),
        # 9-11 — the same, chipped and faded
        ("hazard_stripe_ew_worn", {"span": (3, 1), "draw": "hazard_stripe_ew_worn"}),
        # 12-15 — 2x2: the pale clean ghost of a pallet that stood there for years, a dust ring round it
        ("pallet_ghost", {"span": (2, 2), "draw": "pallet_ghost"}),
        # 16 — a single pallet's shadow, its deck boards printed in the dust
        ("pallet_shadow", [
            {"op": "lattice", "color": "#24221c", "alpha": 0.32, "spacing": (16, 16), "offset": (0, 0), "stamp": PALLET_RING},
            {"op": "lattice", "color": "#b4ae9e", "alpha": 0.2, "spacing": (16, 16), "offset": (0, 0), "stamp": PALLET_FIELD},
            {"op": "lattice", "color": "#c8c2b2", "alpha": 0.24, "spacing": (16, 16), "offset": (0, 0), "stamp": PALLET_BOARDS},
            {"op": "specks", "color": "#24221c", "alpha": 0.3, "count": 2, "stamps": [DOT]},
        ]),
        # 17 — forklift tracks: two narrow solid-rubber tyre lines swinging through
        ("forklift_tracks", [
            {"op": "lattice", "color": "#141210", "alpha": 0.34, "spacing": (16, 16), "offset": (0, 0), "stamp": FORKLIFT_TRACKS},
            {"op": "lattice", "color": "#141210", "alpha": 0.18, "spacing": (16, 16), "offset": (0, 0), "stamp": FORKLIFT_SCUFF},
        ]),
        # 18 — a crumpled sheet of stretch wrap, glinting
        ("shrink_wrap", [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.18, "spacing": (16, 16), "offset": (0, 0), "stamp": WRAP_SHADOW},
            {"op": "lattice", "color": "#d6dcde", "alpha": 0.42, "spacing": (16, 16), "offset": (0, 0), "stamp": WRAP_FILM},
            {"op": "lattice", "color": "#f2f6f6", "alpha": 0.75, "spacing": (16, 16), "offset": (0, 0), "stamp": WRAP_GLINT},
        ]),
        # 19 — a pallet stomped apart: two snapped deck boards, nails, splinters
        ("pallet_boards", [
            {"op": "lattice", "color": "#0e0e0c", "alpha": 0.35, "spacing": (16, 16), "offset": (0, 0), "stamp": BOARD_SHADOW},
            {"op": "lattice", "color": "#9a7e56", "spacing": (16, 16), "offset": (0, 0), "stamp": BOARD_BODY},
            {"op": "lattice", "color": "#b89a6c", "spacing": (16, 16), "offset": (0, 0), "stamp": BOARD_LIT},
            {"op": "lattice", "color": "#5a5a58", "spacing": (16, 16), "offset": (0, 0), "stamp": BOARD_NAILS},
            {"op": "specks", "color": "#8a6e48", "count": 3, "stamps": [DIAG, DASH_H, ANTI]},
        ]),
    ]},
    # Armory floor decals (shared: police armory, bunker armory, gun shop back room). The AUTHORIZED
    # PERSONNEL stripe is a 3x1 east-west SPAN laid inside the front door by `doormat`; the cage threshold a
    # 3x1 (west end, repeating middle, east end) laid across a partition doorway by `thresholds`.
    "armory-floor-decals": {"columns": 5, "cells": [
        # 0-2 — a yellow AUTHORIZED PERSONNEL stripe stenciled in black, hazard-ticked ends
        ("authorized_stripe_ew", {"span": (3, 1), "draw": "authorized_stripe_ew"}),
        # 3-5 — the same, boot-worn through in the middle, chipped and grimed
        ("authorized_stripe_ew_worn", {"span": (3, 1), "draw": "authorized_stripe_ew_worn"}),
        # 6-8 — a riveted steel threshold strip painted in yellow-and-black hazard bands
        ("cage_threshold_ew", {"span": (3, 1), "draw": "cage_threshold_ew"}),
        # 9-11 — the same, the paint chipped to bare steel
        ("cage_threshold_ew_worn", {"span": (3, 1), "draw": "cage_threshold_ew_worn"}),
        # 12 — a stenciled NO SMOKING roundel
        ("no_smoking", pixel_ops(armory_no_smoking)),
        # 13 — a yellow stencil arrow pointing north, to the way out
        ("floor_arrow", pixel_ops(armory_floor_arrow)),
        # 14 — live rifle rounds spilled loose
        ("loose_rounds", pixel_ops(armory_loose_rounds)),
        # 15 — a stripper clip of five rounds
        ("stripper_clip", pixel_ops(armory_stripper_clip)),
        # 16 — two pulled grenade pins and a spoon
        ("grenade_pins", pixel_ops(armory_grenade_pins)),
        # 17 — an oily rifle-cleaning rag in a pool of gun oil
        ("oil_rag", pixel_ops(armory_oil_rag)),
        # 18 — sheared anchor bolts where a rack was torn out
        ("anchor_bolts", pixel_ops(armory_anchor_bolts)),
        # 19 — a flattened, torn ammo carton
        ("ammo_carton", pixel_ops(armory_ammo_carton)),
    ]},
    # Clinic floor decals (medical clinic / small hospital; shared: pharmacy, lab levels). The worn 1x3 N-S
    # wayfinding stripe pairs with `medical-floor-decals`' `direction_stripe` (laid by `lines`); the 1x2 N-S
    # blood drag and the 2x2 operating-room pool by `stamps`.
    "clinic-floor-decals": {"columns": 5, "cells": [
        # 0-2 — the blue wayfinding stripe north-south, scuffed by gurney wheels and boots
        ("direction_stripe_worn", {"span": (1, 3), "draw": "direction_stripe_worn"}),
        # 3-4 — 1x2: the blood drag trail north-south, handprint smudges at the north end
        ("blood_trail_ns", {"span": (1, 2), "draw": "blood_trail_ns"}),
        # 5-8 — 2x2: a wide pool where the operating table stood, mop swirls through it, prints walking out
        ("or_blood_pool", {"span": (2, 2), "draw": "or_blood_pool"}),
        # 9 — amber pill bottles tipped over, pills spilt
        ("pill_bottles", pixel_ops(drawn_px(clinic_pill_bottles_px))),
        # 10 — foil blister packs stamped flat, half popped
        ("blister_packs", pixel_ops(drawn_px(clinic_blister_packs_px))),
        # 11 — torn prescription slips
        ("prescription_slips", pixel_ops(drawn_px(clinic_prescription_slips_px))),
        # 12 — shattered vials in a clear puddle
        ("vial_glass", pixel_ops(clinic_vial_glass)),
        # 13 — a scalpel, forceps and a clamp knocked off a tray
        ("instrument_spill", pixel_ops(drawn_px(clinic_instrument_spill_px))),
        # 14 — torn suture packets, a curved needle trailing thread
        ("suture_packets", pixel_ops(drawn_px(clinic_suture_packets_px))),
        # 15 — scrub-sink water, pink with rinsed blood, soap bubbles
        ("scrub_puddle", pixel_ops(clinic_scrub_puddle)),
        # 16 — a dropped surgical mask
        ("surgical_mask", pixel_ops(drawn_px(clinic_surgical_mask_px))),
        # 17 — waiting-room magazines splayed open
        ("magazines", pixel_ops(drawn_px(clinic_magazines_px))),
        # 18 — a paper coffee cup on its side, the dregs run out
        ("coffee_spill", pixel_ops(clinic_coffee_spill)),
        # 19 — wheelchair tracks rolling north-south through the grime
        ("wheelchair_tracks", pixel_ops(clinic_wheelchair_tracks)),
    ]},
    # Factory floor decals (shared: machine shops, assembly halls). The yellow walkway line is a 1x3 north-south
    # SPAN laid by `lines` (the warehouse's `aisle_line_ew` turned); the machine footprint and KEEP CLEAR box 2x2 by `stamps`.
    "factory-floor-decals": {"columns": 5, "cells": [
        # 0-2 — a wide safety-yellow walkway line, north end / middle / south end
        ("walkway_line", {"span": (1, 3), "draw": "walkway_line"}),
        # 3-5 — the same, worn through by boots and cart wheels
        ("walkway_line_worn", {"span": (1, 3), "draw": "walkway_line_worn"}),
        # 6-9 — 2x2: a machine's grouted pad on the slab, six anchor bolts, oil soaked into its middle
        ("machine_footprint", {"span": (2, 2), "draw": "machine_footprint"}),
        # 10-13 — 2x2: a yellow-hatched KEEP CLEAR box stenciled on the floor
        ("keep_clear", {"span": (2, 2), "draw": "keep_clear"}),
        # 14 — a milky puddle of cutting fluid, an oily sheen on it
        ("cutting_fluid", [
            {"op": "blotch", "color": "#c8c4b0", "alpha": 0.42, "count": 1, "radius": (4, 5)},
            {"op": "blotch", "color": "#e2dece", "alpha": 0.32, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#8aa4b8", "alpha": 0.5, "count": 2, "stamps": [DASH_H, DOT]},
            {"op": "specks", "color": "#b89ac0", "alpha": 0.45, "count": 1, "stamps": [DASH_H]},
        ]),
        # 15 — curls of steel swarf from a lathe
        ("metal_swarf", pixel_ops(factory_swarf)),
        # 16 — a dropped length of chain
        ("chain_links", pixel_ops(factory_chain)),
        # 17 — sheared steel offcuts
        ("scrap_offcuts", pixel_ops(factory_offcuts)),
        # 18 — weld spatter and slag
        ("weld_spatter", pixel_ops(factory_weld_spatter)),
        # 19 — a bolted steel base plate left behind
        ("bolt_plate", pixel_ops(factory_bolt_plate)),
    ]},
    # Concrete ruin floor decals (shared: any shelled / burnt-out building). The 2x2 `floor_hole` is laid by
    # `stamps` (visual only — the drop to a basement is MULTI-LEVEL); `rebar_hole` is its 1x1 small twin.
    "ruin-floor-decals": {"columns": 5, "cells": [
        # 0 — broken concrete chunks in their own dust
        ("rubble", [
            {"op": "blotch", "color": "#9a958a", "alpha": 0.25, "count": 1, "radius": (4, 5)},
            {"op": "pebbles", "fill": RUIN_CONCRETE, "light": RUIN_CONCRETE_LIT, "shadow": "#24221e", "count": 5,
             "size": [(2, 2), (3, 2), (2, 1), (3, 3)]},
            {"op": "specks", "color": "#6e6a62", "count": 4, "stamps": [DOT, DASH_H]},
        ]),
        # 1 — red brick chunks, mortar crumbs
        ("brick_chunks", [
            {"op": "pebbles", "fill": "#8a4a34", "light": "#a8664a", "shadow": "#241a14", "count": 4,
             "size": [(3, 2), (2, 2), (4, 2), (2, 1)]},
            {"op": "specks", "color": "#b0a898", "alpha": 0.8, "count": 4, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#6a3626", "count": 2, "stamps": [DOT]},
        ]),
        # 2 — plaster dust drifted down off the walls
        ("plaster_dust", [
            {"op": "blotch", "color": "#c8c2b4", "alpha": 0.3, "count": 1, "radius": (4, 6)},
            {"op": "blotch", "color": "#d4cec0", "alpha": 0.25, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#dcd6c8", "alpha": 0.7, "count": 6, "stamps": [DOT, DOT, DASH_H]},
        ]),
        # 3 — snapped lengths of bent rebar
        ("rebar_bits", pixel_ops(ruin_rebar_bits)),
        # 4 — window glass blown in across the floor
        ("broken_glass", [
            {"op": "specks", "color": "#a8c4c8", "alpha": 0.75, "count": 5, "stamps": [SHARD, SHARD_FLIP, SLIVER, DIAG]},
            {"op": "specks", "color": "#e8f4f4", "alpha": 0.9, "count": 3, "stamps": [DOT]},
        ]),
        # 5 — a blast scorch, soot flung outward
        ("scorch_mark", pixel_ops(ruin_blast_scorch)),
        # 6 — a heap of grey ash, cinders in it
        ("ash_pile", [
            {"op": "blotch", "color": "#8a8680", "alpha": 0.5, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#a8a49c", "alpha": 0.45, "count": 1, "radius": (2, 3)},
            {"op": "specks", "color": "#2a2622", "count": 4, "stamps": [DOT, DASH_H]},
            {"op": "specks", "color": "#c4c0b8", "alpha": 0.7, "count": 3, "stamps": [DOT]},
        ]),
        # 7 — a black soot smear
        ("soot", [
            {"op": "blotch", "color": "#141210", "alpha": 0.35, "count": 1, "radius": (4, 6)},
            {"op": "blotch", "color": "#141210", "alpha": 0.25, "count": 2, "radius": (2, 3)},
            {"op": "specks", "color": "#0e0c0a", "alpha": 0.5, "count": 3, "stamps": [DASH_H, DIAG]},
        ]),
        # 8 — charred timber and furniture bits, one ember still glowing
        ("burnt_debris", [
            {"op": "blotch", "color": "#141210", "alpha": 0.25, "count": 1, "radius": (3, 5)},
            {"op": "pebbles", "fill": "#1e1a16", "light": "#3a322a", "shadow": "#0e0c0a", "count": 5,
             "size": [(4, 1), (5, 1), (3, 2), (1, 4), (2, 1)]},
            {"op": "specks", "color": "#a2502a", "alpha": 0.7, "count": 1, "stamps": [DOT]},
            {"op": "specks", "color": "#9a958c", "alpha": 0.6, "count": 3, "stamps": [DOT]},
        ]),
        # 9 — spent brass kicked across the floor
        ("shell_casings", pixel_ops(ruin_shell_casings)),
        # 10 — a dried pool of blood
        ("blood_pool", [
            {"op": "blotch", "color": "#5a1410", "alpha": 0.7, "count": 1, "radius": (3, 5)},
            {"op": "blotch", "color": "#3e0c0a", "alpha": 0.6, "count": 1, "radius": (1, 2)},
            {"op": "specks", "color": "#7a1c16", "alpha": 0.8, "count": 3, "stamps": [DOT, DASH_H]},
        ]),
        # 11 — blood spattered in drops and flicks
        ("blood_spatter", [
            {"op": "specks", "color": "#5e1612", "alpha": 0.8, "count": 8, "stamps": [DOT, DOT, DASH_H, DIAG, CROSS]},
        ]),
        # 12 — a fallen slab of ceiling, a rebar stub out its end
        ("ceiling_chunk", pixel_ops(ruin_ceiling_chunk)),
        # 13 — ceiling plaster and lath come down in lumps and splinters
        ("ceiling_debris", [
            {"op": "blotch", "color": "#c4beb0", "alpha": 0.25, "count": 1, "radius": (4, 6)},
            {"op": "pebbles", "fill": "#b0aa9c", "light": "#d0cabc", "shadow": "#2a2824", "count": 4,
             "size": [(2, 1), (2, 2), (3, 2), (1, 1)]},
            {"op": "specks", "color": "#7a5e3e", "count": 3, "stamps": [DIAG, ANTI, [(0, 0), (1, 0), (2, 0), (3, 0)]]},
            {"op": "specks", "color": "#dcd6c8", "alpha": 0.7, "count": 4, "stamps": [DOT]},
        ]),
        # 14 — a shell's impact pit in the slab, scorch round its lip
        ("shell_pit", pixel_ops(ruin_shell_pit)),
        # 15 — a small hole punched through the slab, rebar across it
        ("rebar_hole", pixel_ops(ruin_rebar_hole)),
        # 16-19 — 2x2: the collapsed floor hole, its far wall's slab section, snapped rebar over the dark
        ("floor_hole", {"span": (2, 2), "draw": "floor_hole"}),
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
                canvas.paint(cells, color, alpha=op.get("alpha", 1.0))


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
def op_pixels(canvas: Canvas, _rnd: random.Random, op) -> None:
    # `draw(x, y)` -> hex, (hex, alpha) or None for each inner pixel (see pixel_ops).
    for y in range(1, TILE - 1):
        for x in range(1, TILE - 1):
            c = op["draw"](x, y)
            if c:
                color, alpha = (c, 1.0) if isinstance(c, str) else c
                canvas.paint([(x, y)], hex_to_rgb(color), alpha=alpha)


OPS = {"blotch": op_blotch, "specks": op_specks, "pebbles": op_pebbles, "hashed": op_hashed, "seam": op_seam, "crack": op_crack, "lattice": op_lattice, "hole": op_hole, "grate": op_grate, "pixels": op_pixels, **ANIMATED_OPS}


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
        if kind == "flags":
            def slab(x, y, seeds=op["seeds"]):
                wrap = lambda d: min(d % TILE, -d % TILE)
                return min(range(len(seeds)), key=lambda k: wrap(x - seeds[k][0]) ** 2 + wrap(y - seeds[k][1]) ** 2)
            slabs = [[slab(x, y) for x in range(TILE)] for y in range(TILE)]
            at = lambda x, y: slabs[y % TILE][x % TILE]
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
                elif kind == "flags":
                    k = at(x, y)
                    stone = darken(base, op["tones"][k % len(op["tones"])])
                    if at(x + 1, y) != k or at(x, y + 1) != k:
                        here = resolve_color(op["mortar"], base)
                    elif at(x - 1, y) != k or at(x, y - 1) != k:
                        here = resolve_color(op["light"], stone)
                    else:
                        here = stone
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
                if "fray" in cfg and d < cfg["inset"] + 2 and pixel_hash(col * TILE + x, row * TILE + y, 190) < cfg["fray"] * (1 - (d - cfg["inset"]) / 2):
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


def draw_paint_line(w: int, h: int, worn: bool = False, colors=("#c8a43a", "#dcbc54", "#3a3428"),
                    salt: int = 110) -> Image.Image:
    """A 2px painted floor line running north-south down the middle column: square ends 3px inside
    the first and last cell, the middle cell edge to edge so it repeats. `worn` scuffs it — gaps,
    faded patches, tyre grime ground in. `colors` is (paint, lit edge, grime)."""
    paint, lit, grime = (hex_to_rgb(c) for c in colors)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    x0 = w // 2 - 1
    for y in range(3, h - 3):
        for x in (x0, x0 + 1):
            n = pixel_hash(x, y % TILE, salt + 1 if worn else salt)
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


def draw_service_pit(w: int, h: int, open_: bool = False) -> Image.Image:
    """A covered service pit seen from above, long side north-south: a dark rim, a 2px yellow-and-black
    hazard-striped lip, a steel angle frame (lit north / west, shaded south / east) and one steel-bar
    grate panel per cell, the pit's dark showing between the bars. `open_` slides the top panel off
    onto the middle one — the pit and the ladder's top rungs beneath — wears the stripes and rusts
    the grates. 1px clear margin."""
    rim, yellow, yellow_lit, black = (hex_to_rgb(c) for c in ("#1a1816", "#c8a43a", "#dcbc54", "#1c1a18"))
    frame, frame_lit, frame_shade = (hex_to_rgb(c) for c in ("#5a5a56", "#8a8a84", "#3a3a38"))
    bar, gap, oil = (hex_to_rgb(c) for c in ("#55554f", "#0a0908", "#1c1a16"))
    pit, pit_wall, ladder, scuff = (hex_to_rgb(c) for c in ("#050404", "#26231e", "#9a9a92", "#57534c"))
    rust, rust_lit = hex_to_rgb("#6a3a1e"), hex_to_rgb("#8a4e28")
    x0, x1, y0, y1 = 1, w - 2, 1, h - 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()

    def grate(x, y, salt):
        n = pixel_hash(x, y % TILE, salt)
        if y % 2:
            return darken(gap, 2.2) if n < 0.1 else gap
        color = bar
        if open_ and n < (0.4 if y >= 2 * TILE else 0.16):
            color = rust_lit if n < 0.08 else rust
        elif n > 0.92:
            color = oil
        return color

    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            d = min(x - x0, x1 - x, y - y0, y1 - y)
            n = pixel_hash(x, y, 260 + open_)
            if d == 0:
                color = rim
            elif d <= 2:
                color = (yellow_lit if d == 1 and n > 0.8 else yellow) if (x + y) // 2 % 2 else black
                if open_ and n < 0.24:
                    color = scuff
            elif d == 3:
                color = frame_lit if (y - y0 == 3 or x - x0 == 3) and x1 - x > 3 and y1 - y > 3 else frame_shade
            elif y % TILE == TILE - 1:
                color = frame_shade
            elif y % TILE == 0:
                color = frame_lit
            elif open_ and y < TILE:
                # The open pit: the inner wall under the north lip, then black; a steel ladder down
                # the north wall, its rungs dimming with depth.
                depth = y - (y0 + 4)
                color = pit_wall if depth < 2 or x == x0 + 4 else pit
                if x in (x0 + 5, x1 - 5) or (depth in (1, 4, 7) and x0 + 5 <= x <= x1 - 5):
                    color = darken(ladder, max(0.25, 1 - depth * 0.1))
            else:
                color = grate(x, y, 261)
            px[x, y] = (*color, 255)

    if open_:
        # The slid-off top panel lying skewed east over the middle grate and the east lip, shadow west and south.
        ax0, ax1, ay0, ay1 = x0 + 6, x1 - 2, TILE + 1, TILE + 11
        for y in range(ay0, ay1 + 2):
            px[ax0 - 1, y] = (*darken(px[ax0 - 1, y][:3], 0.4), 255)
        for x in range(ax0, ax1 + 2):
            px[x, ay1 + 1] = (*darken(px[x, ay1 + 1][:3], 0.4), 255)
        for y in range(ay0, ay1 + 1):
            for x in range(ax0, ax1 + 1):
                if x == ax0 or y == ay0:
                    color = frame_lit
                elif x == ax1 or y == ay1:
                    color = frame_shade
                else:
                    color = grate(x - 2, y, 262)
                px[x, y] = (*color, 255)
    return img


def draw_trench_drain(w: int, h: int, clogged: bool = False) -> Image.Image:
    """A trench drain running east-west, seen from above: a 6px channel set in a pale concrete
    collar, a steel angle frame (lit north, shaded south) and a cast slot grate — one bar every
    other column over the dark channel, grime ground in. End caps close 2px inside the first and last
    cell; the middle cell runs edge to edge so it repeats. `clogged` silts the slots up, drops leaves
    and oil sludge in, rusts the bars and bends one in the east cap."""
    collar, collar_lit, collar_shade = (hex_to_rgb(c) for c in ("#7e7a72", "#96928a", "#5a5650"))
    frame, frame_lit, frame_shade = (hex_to_rgb(c) for c in ("#5a5a56", "#8e8e88", "#36363a"))
    bar, bar_lit, slot = (hex_to_rgb(c) for c in ("#6a6a64", "#9a9a92", "#0a0908"))
    grime, oil = hex_to_rgb("#2a2620"), hex_to_rgb("#141210")
    silt, silt_lit, leaf, leaf_dry, sludge, sheen = (hex_to_rgb(c) for c in (
        "#4e4232", "#6a5a44", "#5e5a24", "#7a4c1e", "#0e0c0a", "#3e4256"))
    rust, rust_lit = hex_to_rgb("#6a3a1e"), hex_to_rgb("#8a4e28")
    x0, x1, y0, y1 = 2, w - 3, h // 2 - 4, h // 2 + 3
    bent = w - TILE + 6 if clogged else -1
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            d = min(x - x0, x1 - x, y - y0, y1 - y)
            n = pixel_hash(x, y, 270 + clogged)
            alpha = 255
            if d == 0:
                color = collar_lit if y == y0 else collar_shade if y == y1 else collar
                alpha = 200
            elif d == 1:
                color = frame_lit if y == y0 + 1 or x == x0 + 1 else frame_shade
            elif (x - x0) % 2 == 0 and x != bent:
                color = bar_lit if y == y0 + 2 else bar
                if n > 0.9:
                    color = grime
                if clogged and n < 0.14:
                    color = rust_lit if n < 0.04 else rust
            else:
                color = darken(slot, 2.4) if y == y0 + 2 else slot
                if n < 0.08:
                    color = oil
            if clogged and d >= 2:
                # Silt banked in the slots (deeper toward the low middle rows), leaves and sludge on top.
                m = pixel_hash(x // 2, y, 272)
                if (x - x0) % 2 or x == bent:
                    if m < (0.55 if y in (y0 + 3, y0 + 4) else 0.3):
                        color = silt_lit if n > 0.85 else silt
                if m > 0.94:
                    color = leaf_dry if n < 0.5 else leaf
                elif 0.84 < m <= 0.94 and pixel_hash(x // 4, 0, 273) < 0.5:
                    color = sheen if n > 0.88 else sludge
            px[x, y] = (*color, alpha)
    if clogged:
        # The bent bar: knocked loose, lying skewed across the next slots, its shadow beside it.
        for k, y in enumerate(range(y0 + 2, y1 - 1)):
            x = bent + (k + 1) // 2
            px[x + 1, y] = (*darken(px[x + 1, y][:3], 0.5), 255)
            px[x, y] = (*(bar_lit if k == 0 else rust if k % 2 else bar), 255)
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


def draw_counter_mat(w: int, h: int, worn: bool = False) -> Image.Image:
    """A gun-shop counter's black anti-fatigue rubber mat seen from above, long side east-west: a black
    rim, a lit top / west bevel and a shaded bottom / east one, a dark rubber field perforated with two
    staggered rows of drain holes. The ends are 2px inside the first and last cell, the middle cell edge
    to edge so it repeats (texture hashed on the column within its cell). `worn` scuffs it grey, grinds
    dirt in, cracks it and tears a chunk out of the east end's front edge. 3px clear margin top and bottom."""
    rim, lit, shade = hex_to_rgb("#101112"), hex_to_rgb("#3a3c3f"), hex_to_rgb("#18191b")
    field, hole, hole_lip = hex_to_rgb("#242629"), hex_to_rgb("#08090a"), hex_to_rgb("#303236")
    scuff, dirt = hex_to_rgb("#4a4844"), hex_to_rgb("#5a4c38")
    x0, x1, y0, y1 = 2, w - 3, 3, h - 4
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            tx = x % TILE
            n = pixel_hash(tx, y, 190 + worn)
            if x in (x0, x1) or y in (y0, y1):
                color = rim
            elif x == x0 + 1 or y == y0 + 1:
                color = lit
            elif x == x1 - 1 or y == y1 - 1:
                color = shade
            elif (y - y0) % 3 == 0 and (tx + (2 if (y - y0) % 6 else 0)) % 4 == 1:
                color = hole
            elif (y - y0) % 3 == 1 and (tx + (2 if (y - y0 - 1) % 6 else 0)) % 4 == 1:
                color = hole_lip
            else:
                color = darken(field, 0.9) if n < 0.12 else field
            if worn:
                m = pixel_hash(tx, y, 196)
                inner = x0 + 1 < x < x1 - 1 and y0 + 1 < y < y1 - 1
                if inner and color != hole and m < 0.22:
                    color = tuple(round(c + (s - c) * 0.4) for c, s in zip(color, scuff))
                elif inner and m > 0.95:
                    color = dirt
            px[x, y] = (*color, 255)
    if worn:
        # A crack across the middle cell, and a ragged chunk torn out of the east end's front edge
        # (each inside one cell, so worn and plain pieces still mix cell by cell).
        for k, y in enumerate(range(y0 + 1, y1)):
            x = TILE + 7 + (k % 3 == 2) - (k > 3)
            px[x, y] = (*hole, 255)
        cx, cy = w - TILE + 7, y1
        for y in range(y0, y1 + 1):
            for x in range(w - TILE + 2, w - 3):
                d = ((x - cx) / 3.2) ** 2 + ((y - cy) / 2.6) ** 2
                if d <= 0.8 or (d <= 1.0 and pixel_hash(x, y, 197) < 0.6):
                    px[x, y] = (0, 0, 0, 0)
                elif d <= 1.7 and px[x, y][3]:
                    px[x, y] = (*rim, 255)
    return img


def draw_fallen_pane(w: int, h: int) -> Image.Image:
    """A greenhouse pane fallen flat from the roof, seen from above: a white-painted glazing-bar frame
    (a muntin across the middle) round thin pale glass, starred by cracks from where it hit, a hole
    knocked through there (floor showing), shards flung round it. 2px clear margin."""
    frame, frame_dark = hex_to_rgb("#c8ccc4"), hex_to_rgb("#6a6e68")
    glass, crack, glint, shard = hex_to_rgb("#9cc4c8"), hex_to_rgb("#eef4f4"), hex_to_rgb("#ffffff"), hex_to_rgb("#b8c8cc")
    x0, x1, y0, y1 = 3, w - 5, 4, h - 5
    hx, hy = x0 + (x1 - x0) * 0.62, y0 + (y1 - y0) * 0.4
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    mid = (y0 + y1) // 2
    rnd = random.Random("fallen_pane")
    # Crack rays out from the impact, a ring of short cross-cracks a few px out.
    cracks = set()
    for k in range(8):
        ang = k * 0.785 + rnd.uniform(-0.25, 0.25)
        x, y = hx, hy
        for _ in range(rnd.randint(7, 14)):
            ang += rnd.uniform(-0.3, 0.3)
            x, y = x + math.cos(ang), y + math.sin(ang)
            cracks.add((round(x), round(y)))
    for k in range(14):
        ang = k * 0.449
        r = 6.5 + pixel_hash(k, 0, 141) * 1.5
        cracks.add((round(hx + r * math.cos(ang)), round(hy + r * math.sin(ang))))
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            d = ((x - hx) / 4.4) ** 2 + ((y - hy) / 3.4) ** 2
            n = pixel_hash(x, y, 140)
            edge = x in (x0, x1) or y in (y0, y1)
            if edge or y == mid:
                lit = y == y0 or x == x0 or y == mid
                px[x, y] = (*(frame if lit or n > 0.2 else frame_dark), 255)
                if not lit and y == y1:
                    px[x, y] = (*frame_dark, 255)
            elif d <= 1.0 or (d <= 1.5 and n < 0.5):
                continue  # knocked through
            elif (x, y) in cracks:
                px[x, y] = (*crack, round(255 * 0.85))
            else:
                px[x, y] = (*(glint if n < 0.02 else glass), round(255 * (0.9 if n < 0.02 else 0.24)))
    # Shadow under the frame's south and east bars, and shards thrown off the impact.
    for x in range(x0 + 1, x1 + 2):
        if px[x, y1 + 1][3] == 0:
            px[x, y1 + 1] = (20, 18, 16, 90)
    for y in range(y0 + 1, y1 + 2):
        if px[x1 + 1, y][3] == 0:
            px[x1 + 1, y] = (20, 18, 16, 90)
    for k in range(9):
        sx = round(hx + (pixel_hash(k, 1, 142) - 0.5) * w * 0.9)
        sy = round(hy + (pixel_hash(k, 2, 142) - 0.5) * h * 0.9)
        for dx, dy in (SHARD if k % 3 == 0 else DIAG if k % 3 == 1 else DOT):
            x, y = sx + dx, sy + dy
            if 1 <= x < w - 1 and 1 <= y < h - 1 and px[x, y][3] == 0:
                px[x, y] = (*(glint if k % 3 == 2 else shard), round(255 * 0.8))
    return img


def draw_weed_overgrowth(w: int, h: int) -> Image.Image:
    """A ragged mat of weeds grown up through the floor, seen from above: a dark root-and-soil
    underlay of overlapping lobes, dense blades in three greens with lit tips, a few yellow and
    white flowers. 1px clear margin."""
    under = hex_to_rgb("#1e2814")
    greens = [hex_to_rgb("#3e5a2a"), hex_to_rgb("#5a7a3a"), hex_to_rgb("#4a6a30")]
    tip, flower, bloom = hex_to_rgb("#8aaa52"), hex_to_rgb("#d8b830"), hex_to_rgb("#e8e4d8")
    lobes = [(w * 0.5, h * 0.52, w * 0.36, h * 0.3), (w * 0.32, h * 0.36, w * 0.2, h * 0.22),
             (w * 0.66, h * 0.68, w * 0.22, h * 0.2), (w * 0.7, h * 0.34, w * 0.16, h * 0.16)]

    def depth(x, y):
        return min(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 for cx, cy, rx, ry in lobes)

    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            d = depth(x, y)
            if d <= 0.8 or (d <= 1.0 and pixel_hash(x, y, 150) < 0.5):
                px[x, y] = (*under, round(255 * 0.4))
    # Blades: short upright strokes rooted inside the mat, a lit tip on most.
    for k in range(70):
        bx = 2 + round(pixel_hash(k, 0, 151) * (w - 5))
        by = 4 + round(pixel_hash(k, 1, 151) * (h - 6))
        if depth(bx, by) > 1.0:
            continue
        length = 2 + round(pixel_hash(k, 2, 151) * 2)
        lean = (-1, 0, 0, 1)[k % 4]
        color = greens[k % 3]
        for s in range(length):
            x, y = bx + (lean if s == length - 1 else 0), by - s
            if 1 <= x < w - 1 and 1 <= y < h - 1:
                px[x, y] = (*(tip if s == length - 1 and k % 5 else color), 255)
    for k in range(5):
        fx = round(w * 0.25 + pixel_hash(k, 3, 152) * w * 0.5)
        fy = round(h * 0.25 + pixel_hash(k, 4, 152) * h * 0.5)
        if depth(fx, fy) <= 0.8:
            px[fx, fy] = (*(flower if k % 2 else bloom), 255)
    return img


def draw_dock_edge(w: int, h: int) -> Image.Image:
    """The dock's south-facing edge over the water, edge to edge so it runs on along a row: the boards
    darkened wet toward the end, the worn pale plank ends (chipped), a 3px dark timber fascia with a
    nail every 8px and algae at the waterline, then the dock's shadow on the bottom row."""
    lip, face, grain = hex_to_rgb("#a89878"), hex_to_rgb("#3e3224"), hex_to_rgb("#2e2418")
    wet, shadow, nail = hex_to_rgb("#101814"), hex_to_rgb("#080c0a"), hex_to_rgb("#9a968a")
    chip, algae = hex_to_rgb("#4a3c2a"), hex_to_rgb("#4a6a34")
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for x in range(w):
        n = [pixel_hash(x, y, 181) for y in range(h)]
        px[x, h - 7] = (*wet, round(255 * 0.14))
        px[x, h - 6] = (*wet, round(255 * 0.24))
        px[x, h - 5] = (*(chip if n[0] < 0.1 else darken(lip, 0.88) if n[0] > 0.75 else lip), 255)
        for y in (h - 4, h - 3, h - 2):
            color = (nail if y == h - 4 and x % 8 == 3 else algae if y == h - 2 and n[y] < 0.25
                     else grain if n[y] < 0.3 else face)
            px[x, y] = (*color, 255)
        px[x, h - 1] = (*shadow, round(255 * 0.8))
    return img


def draw_runner(w: int, h: int, wear: int = 0) -> Image.Image:
    """A church aisle's red carpet runner running north-south, 12px wide down the middle: a dark
    selvedge, a gold border stripe, a red pile field with a faint gold diamond every 8px; a cream
    fringe and gold cross-band at each end, 2px inside the first and last cell, the middle cell edge to
    edge so it repeats (texture hashed on the row within its cell). `wear` 1 fades and soils it
    threadbare; 2 also rips it — holes down to the floor, frayed edges, a flap torn back."""
    edge, gold, gold_dark = hex_to_rgb("#2a0e0c"), hex_to_rgb("#b8903a"), hex_to_rgb("#7a5a24")
    red, red_dark, fringe = hex_to_rgb("#8a2420"), hex_to_rgb("#5e1614"), hex_to_rgb("#d8ccb0")
    faded, dirt = hex_to_rgb("#a86a5e"), hex_to_rgb("#3a2c20")
    motif = tuple(round(r + (g - r) * 0.45) for r, g in zip(red, gold))
    x0, x1 = 2, w - 3
    top, bottom = 3, h - 4
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(top - 1, bottom + 2):
        ty = y % TILE
        for x in range(x0, x1 + 1):
            n = pixel_hash(x, ty, 160 + wear)
            if y in (top - 1, bottom + 1):
                if x % 2 == 0 and x0 < x < x1 and not (wear and n < 0.3):
                    px[x, y] = (*fringe, 255)
                continue
            d = min(x - x0, x1 - x)
            if wear == 2 and d == 0 and n < 0.35:
                continue  # frayed selvedge
            if d == 0 or y in (top, bottom):
                color = edge
            elif d == 1 or y in (top + 1, bottom - 1):
                color = gold_dark if wear and n < 0.4 else gold
            elif d == 2:
                color = red_dark
            else:
                # Pile, and a faint gold diamond outline every 8px down the middle.
                cx = (x0 + x1) / 2
                diamond = abs(x - cx) + abs(ty % 8 - 3.5) in (2.0, 3.0) and abs(x - cx) <= 3
                color = motif if diamond else darken(red, 0.86) if n < 0.16 else darken(red, 1.08) if n > 0.94 else red
            if wear:
                m = pixel_hash(x, ty, 170 + wear)
                if d > 2 and abs(x - (x0 + x1) / 2) < 3.5 and m < 0.55:
                    color = tuple(round(c + (f - c) * 0.35) for c, f in zip(color, faded))
                if m > 0.9:
                    color = dirt
            px[x, y] = (*color, 255)
    if wear == 2:
        # Rips down to the floor beneath, each inside one cell (pieces mix cell by cell): ragged holes
        # rimmed with loose threads, a torn-back flap of pale jute backing beside the first.
        rips = [(w * 0.55, TILE * 1.5, 2.6, 3.6), (w * 0.4, h - TILE * 0.6, 2.0, 2.4)]
        for y in range(h):
            for x in range(w):
                for cx, cy, rx, ry in rips:
                    d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
                    if d <= 0.7 or (d <= 1.0 and pixel_hash(x, y, 175) < 0.6):
                        px[x, y] = (0, 0, 0, 0)
                    elif d <= 1.6 and px[x, y][3] and pixel_hash(x, y, 176) < 0.35:
                        px[x, y] = (*darken(fringe, 0.8), 255)
        cx, cy, rx, _ = rips[0]
        for dy in range(-2, 3):
            for dx in (-round(rx) - 2, -round(rx) - 1):
                px[round(cx) + dx, round(cy) + dy] = (*hex_to_rgb("#7a6a4a" if dy in (-2, 2) else "#9a8a64"), 255)
    return img


def draw_blood_circle(w: int, h: int) -> Image.Image:
    """A crude ring daubed in blood on the floor, seen from above: an uneven thick stroke round the
    middle, a gap where the daub ran dry, drips and spatter flung off it, a dark pool at its centre.
    2px clear margin."""
    blood, dark, wet = hex_to_rgb("#5a0e0c"), hex_to_rgb("#3a0806"), hex_to_rgb("#7a1a14")
    cx, cy, r = (w - 1) / 2, (h - 1) / 2, min(w, h) * 0.34
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(2, h - 2):
        for x in range(2, w - 2):
            dx, dy = x - cx, y - cy
            d = (dx * dx + dy * dy) ** 0.5
            ang = math.atan2(dy, dx)
            thick = 1.1 + 0.7 * math.sin(ang * 3 + 0.6) + 0.4 * math.sin(ang * 7)
            n = pixel_hash(x, y, 180)
            if abs(d - r) <= thick and not (0.6 < ang < 0.95 and n < 0.7):
                px[x, y] = (*(wet if n < 0.15 else blood), round(255 * (0.9 if n > 0.2 else 0.7)))
            elif d <= 2.6 or (d <= 3.4 and n < 0.4):
                px[x, y] = (*dark, round(255 * 0.6))
            elif abs(d - r) <= thick + 3 and n < 0.035:
                px[x, y] = (*dark, round(255 * 0.75))
    for k in range(5):
        ang = k * 1.256 + pixel_hash(k, 0, 181)
        for s in range(2 + k % 3):
            x, y = round(cx + (r + 2 + s) * math.cos(ang)), round(cy + (r + 2 + s) * math.sin(ang))
            if 2 <= x < w - 2 and 2 <= y < h - 2:
                px[x, y] = (*blood, round(255 * 0.75))
    return img


def draw_bone_pile(w: int, h: int) -> Image.Image:
    """Bones heaped out of a robbed coffin, seen from above: grave dust under the heap, knobbed long
    bones crossed every way, a spill of ribs, a skull face up on top, each piece lit on its upper edge
    and shadowed below. 2px clear margin."""
    bone, light, rib = hex_to_rgb("#d4ccb4"), hex_to_rgb("#ece6d2"), hex_to_rgb("#c4bca4")
    dark, shadow, dust = hex_to_rgb("#2a2620"), hex_to_rgb("#1e1c18"), hex_to_rgb("#a8a296")
    cx, cy = (w - 1) / 2, (h - 1) / 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(2, h - 2):
        for x in range(2, w - 2):
            d = ((x - cx) / (w * 0.4)) ** 2 + ((y - cy) / (h * 0.34)) ** 2
            if d <= 1 and pixel_hash(x, y, 230) < 0.9 - 0.5 * d:
                px[x, y] = (*dust, round(255 * (0.28 - 0.12 * d)))
    pix = {}

    def long_bone(x0, y0, x1, y1):
        n = max(abs(x1 - x0), abs(y1 - y0))
        for i in range(n + 1):
            pix[(round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n))] = bone
        nx, ny = -(y1 - y0) / n, (x1 - x0) / n
        for ex, ey in ((x0, y0), (x1, y1)):
            for s in (-1, 1):
                pix[(round(ex + nx * s), round(ey + ny * s))] = bone

    for seg in ((5, 9, 20, 14), (9, 23, 24, 18), (12, 6, 10, 21), (18, 25, 27, 25), (5, 18, 9, 24), (23, 6, 26, 15)):
        long_bone(*seg)
    for k in range(3):
        for a in range(200, 341, 10):
            r = math.radians(a)
            pix[(round(22 + 4 * math.cos(r)), round(12 + 3 * k + 4 * math.sin(r)))] = rib
    for (x, y) in glyph(SKULL, "XL"):
        pix[(13 + x, 11 + y)] = light if SKULL[y][x] == "L" else bone
    for (x, y) in glyph(SKULL, "on"):
        pix[(13 + x, 11 + y)] = dark
    pix = {(x, y): c for (x, y), c in pix.items() if 2 <= x < w - 2 and 2 <= y < h - 2}
    for (x, y) in pix:
        if (x, y + 1) not in pix and y + 1 < h - 2:
            px[x, y + 1] = (*shadow, round(255 * 0.55))
    for (x, y), c in pix.items():
        if c == bone and (x, y - 1) not in pix and pixel_hash(x, y, 231) < 0.5:
            c = light
        px[x, y] = (*c, 255)
    return img


def draw_cable_run(w: int, h: int, taped: bool = False) -> Image.Image:
    """Bundled cables snaking north-south down the middle column — a thin olive field wire, a grey
    signal line and a thick black power lead, each swaying on a 16-px period so the middle cell
    repeats; steel plugs 3px inside the first and last cell. `taped` binds the bundle with a strip of
    silver tape in every cell."""
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    cx = w // 2
    cables = [  # (x offset, sway px, phase, width, body, lit)
        (1, 1.0, 2.6, 1, "#3c4024", "#5a5e38"),
        (1, 1.2, 1.3, 2, "#4c4e50", "#70726f"),
        (-2, 1.2, 0.0, 2, "#1c1c1e", "#3c3c42"),
    ]
    painted = {}
    for off, sway, phase, width, body, lit in cables:
        for y in range(3, h - 3):
            x0 = cx + off + round(sway * math.sin(2 * math.pi * (y % TILE) / TILE + phase))
            for k in range(width):
                end = y in (3, h - 4)
                color = ("#b0b2ae" if k == 0 else "#8a8c88") if end else (lit if k == 0 and width > 1 else body)
                painted[(x0 + k, y)] = hex_to_rgb(color)
    shadow = hex_to_rgb("#0e0e0c")
    for x, y in painted:
        if (x + 1, y) not in painted:
            px[x + 1, y] = (*shadow, 90)
    for (x, y), c in painted.items():
        px[x, y] = (*c, 255)
    if taped:
        xs = [x for x, _ in painted]
        lo, hi = min(xs) - 1, max(xs) + 1
        for y in range(4, h - 4):
            r = y % TILE
            if not 6 <= r <= 8:
                continue
            for x in range(lo, hi + 1):
                if x == hi and pixel_hash(x, y, 251) < 0.5:
                    continue
                color = "#c2c4be" if r == 6 else "#5c5e5a" if r == 8 else "#9a9c96"
                px[x, y] = (*hex_to_rgb(color), 255)
    return img


def draw_chalk_zone(w: int, h: int) -> Image.Image:
    """A cot bay outlined in chalk on the slab: a wobbly rectangle 2px in, its corners overshot, the
    stroke rubbed thin in places, a small T1 chalked inside the north-west corner. 2px clear margin."""
    chalk, faint = hex_to_rgb("#e2e0d6"), hex_to_rgb("#d4d2c8")
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    x0, y0, x1, y1 = 2, 2, w - 3, h - 3
    pts = set()
    for x in range(x0, x1 + 1):
        pts.add((x, y0 + (1 if pixel_hash(x, 0, 260) < 0.12 and x0 < x < x1 else 0)))
        pts.add((x, y1 - (1 if pixel_hash(x, 1, 260) < 0.12 and x0 < x < x1 else 0)))
    for y in range(y0, y1 + 1):
        pts.add((x0 + (1 if pixel_hash(0, y, 261) < 0.12 and y0 < y < y1 else 0), y))
        pts.add((x1 - (1 if pixel_hash(1, y, 261) < 0.12 and y0 < y < y1 else 0), y))
    pts |= {(x0 + 1, y0 - 1), (x1 + 1, y1 - 1), (x1 - 1, y0 + 1 - 2), (x0 - 1, y1 - 1)}
    pts |= set(chalk_at(CHALK_T1_SMALL, x0 + 2, y0 + 2))
    for x, y in pts:
        if not (1 <= x < w - 1 and 1 <= y < h - 1):
            continue
        n = pixel_hash(x, y, 262)
        if n < 0.08:
            continue
        px[x, y] = (*(faint if n < 0.3 else chalk), round(255 * (0.45 if n < 0.3 else 0.82)))
    return img


def draw_aisle_line(w: int, h: int, worn: bool = False) -> Image.Image:
    """A 4px safety-yellow warehouse aisle line running east-west across the middle rows: square ends
    3px inside the first and last cell, the middle cell edge to edge so it repeats (hashed per tile column).
    `worn` grinds it down — tyre-width bald patches, chips, black rubber smeared over it."""
    paint, lit, shade, grime = (hex_to_rgb(c) for c in ("#d8ac24", "#ecc44a", "#b08a1e", "#2a2620"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    y0 = h // 2 - 2
    for x in range(3, w - 3):
        for y in range(y0, y0 + 4):
            n = pixel_hash(x % TILE, y, 290 + worn)
            color = lit if y == y0 else shade if y == y0 + 3 else paint
            alpha = 0.86
            if worn:
                if pixel_hash((x % TILE) // 2, 0, 292) < 0.1 or n < 0.06:
                    continue
                color, alpha = (grime, 0.45) if n < 0.2 else (color, 0.55 if n < 0.45 else 0.76)
            px[x, y] = (*color, round(255 * alpha))
    return img


def draw_hazard_stripe(w: int, h: int, worn: bool = False) -> Image.Image:
    """An 8px yellow-and-black diagonal hazard stripe running east-west: 4px bands on an 8px period
    (divides the tile, so the middle cell repeats), square ends 2px inside the first and last cell.
    `worn` chips the yellow through to the slab, fades the black, grinds tyre grime across it."""
    yellow, lit, black, grime = (hex_to_rgb(c) for c in ("#d4a822", "#e8c046", "#1c1a18", "#2a2620"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    y0, y1 = h // 2 - 4, h // 2 + 3
    for x in range(2, w - 2):
        for y in range(y0, y1 + 1):
            n = pixel_hash(x % TILE, y, 294 + worn)
            band = ((x + y) // 4) % 2 == 0
            color = (lit if y == y0 else yellow) if band else black
            alpha = 0.9 if band else 0.82
            if worn:
                if n < 0.08 or (band and pixel_hash((x % TILE) // 2, y // 2, 296) < 0.12):
                    continue
                if n < 0.16:
                    color, alpha = grime, 0.5
                else:
                    alpha *= 0.6 if n < 0.55 else 0.8
            px[x, y] = (*color, round(255 * alpha))
    return img


def draw_pallet_ghost(w: int, h: int) -> Image.Image:
    """Where a loaded pallet stood for years, seen from above: a pale, cleaner footprint with its three
    bottom deck boards printed paler still, a ragged ring of dust banked round it, and two fork-tine
    scrapes dragged out its south side. 1px clear margin."""
    field, board, dust, scrape = (hex_to_rgb(c) for c in ("#b8b2a2", "#ccc6b6", "#24221c", "#141210"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    x0, y0, x1, y1 = 3, 3, w - 4, h - 5
    third = (y1 - y0 + 1) // 3
    boards = {y for k in range(3) for y in range(y0 + k * third + (third - 4) // 2, y0 + k * third + (third - 4) // 2 + 4)}
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x, y, 298)
            d = max(x0 - x, x - x1, y0 - y, y - y1)
            if d <= 0:
                px[x, y] = (*(board if y in boards else field), round(255 * (0.22 if y in boards else 0.15)))
            elif d == 1 and n > 0.12:
                px[x, y] = (*dust, round(255 * 0.36))
            elif d == 2 and n > 0.45:
                px[x, y] = (*dust, round(255 * 0.2))
    for sx in (x0 + 6, x1 - 7):
        for y in range(y1 - 6, h - 2):
            if pixel_hash(sx, y, 299) > 0.2:
                px[sx, y] = (*scrape, round(255 * 0.32))
    return img


def draw_maintenance_hatch(w: int, h: int) -> Image.Image:
    """A big round maintenance hatch seen from above (the sealed way down to the tunnels — visual only):
    a scuffed hazard-striped keep-clear ring painted on the slab, a lit / shaded steel rim, a tread-plate
    cover with a red locking hand wheel at its middle, a hinge block on its north edge and weld beads
    tacked across the seam where someone sealed it. 1px clear margin."""
    cx, cy = (w - 1) / 2, (h - 1) / 2
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    welds = [(cx + 10.6 * math.cos(a), cy + 10.6 * math.sin(a)) for a in (0.6, 2.3, 3.8, 5.3)]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            d = math.hypot(x - cx, y - cy)
            n = pixel_hash(x, y, 520)
            color, alpha = None, 255
            if d <= 14.5 and d > 12.5:
                color = hex_to_rgb(hazard(x, y, 3))
                if n < 0.16:
                    color = hex_to_rgb("#57534c")
                alpha = 220
            elif 12.5 >= d > 11.2:
                color = hex_to_rgb(STEEL_LIT if x + y < w - 1 else STEEL_SHADE)
            elif 11.2 >= d > 10.4:
                color = hex_to_rgb("#202224")
            elif d <= 10.4:
                color = hex_to_rgb(RUST if n < 0.025 else tread(x, y))
                if abs(y - (cy - 9.5)) <= 1 and abs(x - cx) <= 3:
                    color = hex_to_rgb("#3a3c3e" if y < cy - 9.5 else "#6e7270")
                if 3.0 <= d <= 4.2 or d <= 4.2 and (abs(x - cx) < 0.6 or abs(y - cy) < 0.6):
                    color = hex_to_rgb("#9a2a20" if x + y < w - 2 else "#6a1c16")
                if d <= 1.0:
                    color = hex_to_rgb("#3a3c3e")
                elif 4.2 < d <= 5.0 and x + y > w - 1:
                    color = darken(color, 0.6)
            elif d <= 15.4 and x + y > w:
                color, alpha = hex_to_rgb("#0e0e0c"), 90
            if any(math.hypot(x - wx, y - wy) <= 1.3 for wx, wy in welds):
                color, alpha = hex_to_rgb("#8a5a2a" if n < 0.5 else "#b07a3a"), 255
            if color:
                px[x, y] = (*color, alpha)
    return img


def draw_floor_tape(w: int, h: int) -> Image.Image:
    """Red-and-white quarantine tape stuck east-west across the floor: a 4px band across the middle rows,
    diagonal 4px stripes on an 8px period, hashed per tile column so the middle cell repeats; torn square
    ends 2px inside the first and last cell, its edges peeling up (paler, a shadow under) here and there."""
    red, white, lit, shadow = (hex_to_rgb(c) for c in ("#b0261e", "#e8e4da", "#f6f4ee", "#0e0e0c"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    y0 = h // 2 - 2
    for x in range(2, w - 2):
        lift = pixel_hash(x % TILE, 0, 301) < 0.18
        for y in range(y0, y0 + 4):
            if (x < 4 or x >= w - 4) and pixel_hash(x, y, 302) < 0.4:
                continue
            band = ((x % TILE) + y) % 8 < 4
            color = (lit if lift else white) if band else red
            px[x, y] = (*color, 235)
        if lift:
            px[x, y0 + 4] = (*shadow, 80)
    return img


def draw_blood_trail(w: int, h: int) -> Image.Image:
    """A long blood smear dragged east-west: a wobbling band thick and wet at the west end where the body lay,
    thinning and streaking east (drag lines along it), smudged handprints at the start, drips flung off the edges.
    2px clear margin."""
    wet, dark, streak = (hex_to_rgb(c) for c in ("#6a0e0c", "#3a0806", "#4a0a08"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for x in range(3, w - 3):
        t = (x - 3) / (w - 6)
        mid = h / 2 + 1.4 * math.sin(x / 5.0)
        half = 3.4 - 2.2 * t
        for y in range(2, h - 2):
            d = abs(y - mid)
            if d > half or (t > 0.55 and pixel_hash(x, y, 311) < t - 0.45):
                continue
            color = streak if (y + round(mid)) % 3 == 0 else wet
            alpha = 0.75 - 0.35 * t - (0.15 if d > half - 1 else 0)
            px[x, y] = (*color, round(255 * alpha))
    for dx, dy in ((0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (3, 1), (1, 2), (2, 2), (3, 2), (-1, -1), (1, -1), (3, -1)):
        for x0, y0 in ((4, 3), (7, 11)):
            px[x0 + dx, y0 + dy] = (*dark, 200)
    for x, y in ((12, 2), (18, 12), (24, 3), (9, 13), (27, 11)):
        px[x, y] = (*dark, 170)
    return img


def draw_authorized_stripe(w: int, h: int, worn: bool = False) -> Image.Image:
    """The painted threshold stripe inside an armory door: a safety-yellow band 1px in all round, lit top
    row, shaded bottom row, 2px yellow-and-black hazard ticks at each end, AUTHORIZED over PERSONNEL
    stenciled in black (STENCIL_FONT). `worn` scuffs it bald down the middle cell where boots cross,
    chips it all over, fades the lettering and smears grime across it."""
    yellow, lit, shade, black, grime = (hex_to_rgb(c) for c in ("#d4a822", "#e8c046", "#a8841a", "#1c1a18", "#2a2620"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    text = set(stencil_text("AUTHORIZED", (w - stencil_width("AUTHORIZED")) // 2, 3))
    text |= set(stencil_text("PERSONNEL", (w - stencil_width("PERSONNEL")) // 2, 9))
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x, y, 540 + worn)
            if x <= 2 or x >= w - 3:
                color = hex_to_rgb(hazard(x, y, 2))
            elif (x, y) in text:
                color = black
            else:
                color = lit if y == 1 else shade if y == h - 2 else yellow
            alpha = 0.9
            if worn:
                walk = abs(x - w / 2) < TILE / 2 - 2 and pixel_hash(x // 3, y // 4, 542) < 0.3
                if n < 0.05 or walk and n < 0.7:
                    continue
                if n < 0.12:
                    color, alpha = grime, 0.45
                else:
                    alpha = 0.62 if n < 0.4 else 0.8
            px[x, y] = (*color, round(255 * alpha))
    return img


def draw_cage_threshold(w: int, h: int, worn: bool = False) -> Image.Image:
    """A steel threshold strip across a cage doorway: lit / shaded steel edges with a rivet every 8px,
    yellow-and-black 4px diagonal bands between (8px period, so the middle cell repeats), square ends
    1px inside the first and last cell. `worn` chips the paint through to bare steel and grimes it."""
    yellow, black, steel, grime = (hex_to_rgb(c) for c in (HAZARD_YELLOW, HAZARD_BLACK, STEEL, "#2a2620"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x % TILE, y, 544 + worn)
            if y in (1, h - 2):
                color = hex_to_rgb("#2e3032") if x % 8 == 4 else hex_to_rgb(STEEL_LIT if y == 1 else STEEL_SHADE)
                px[x, y] = (*color, 255)
                continue
            band = ((x + y) // 4) % 2 == 0
            color = yellow if band else black
            if worn:
                if n < 0.14 or (band and pixel_hash((x % TILE) // 2, y // 2, 546) < 0.16):
                    color = steel
                elif n < 0.22:
                    color = grime
            px[x, y] = (*color, 255)
    return img


def draw_or_blood_pool(w: int, h: int) -> Image.Image:
    """A wide blood pool spread under where the operating table stood: a lobed ragged rim, a darker wet core,
    thinner mop swirls dragged through it, drops flung round it and a line of bloody prints walking out east.
    2px clear margin."""
    wet, dark, smear = (hex_to_rgb(c) for c in ("#6a0e0c", "#3a0806", "#7a2a22"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    cx, cy = w / 2 - 2, h / 2
    for y in range(2, h - 2):
        for x in range(2, w - 2):
            ang = math.atan2(y - cy, x - cx)
            r = 9.0 + 2.0 * math.sin(ang * 3 + 0.7) + 1.3 * math.sin(ang * 5 + 2.1) + 0.8 * pixel_hash(x, y, 548)
            d = math.hypot(x - cx, (y - cy) * 1.12)
            if d > r:
                continue
            swirl = d > 3 and round(d + ang * 2.2) % 5 == 0
            color = smear if swirl else dark if d < r * 0.45 else wet
            alpha = 0.5 if swirl else 0.8 if d < r - 1.5 else 0.6
            px[x, y] = (*color, round(255 * alpha))
    for x, y in ((3, 4), (5, 27), (26, 3), (27, 22), (14, 28)):
        px[x, y] = (*dark, 190)
    for x0, y0 in ((22, 12), (26, 17)):
        for dx, dy in BOOT_PRINT:
            px[x0 + dx, y0 + dy] = (*dark, 150)
    return img


# The military center line's (paint, lit edge, grime): a deeper safety yellow than the garage's.
MILITARY_LINE = ("#d0a028", "#e4bc44", "#2e2c24")
# The medical wayfinding stripe's (paint, lit edge, grime): hospital blue.
MEDICAL_LINE = ("#3a6a9c", "#5a8abc", "#2a2c2e")

def draw_blast_threshold(w: int, h: int, worn: bool = False) -> Image.Image:
    """The heavy steel sill a blast door seats on, laid east-west: lit / shaded steel edges with a rivet
    every 4px, the dark door track groove along its north side with a lit lower lip, then broad 4px
    yellow-and-black hazard bands (8px period, so the middle cell repeats); bolted steel end plates 1px
    inside the first and last cell. `worn` chips the paint to bare steel, gouges it with bright drag
    scratches and scorches it black where the door was forced."""
    yellow, lit_y, black, steel, lit, shade, rivet, groove, grime = (hex_to_rgb(c) for c in (
        "#d4a822", "#e8c046", HAZARD_BLACK, STEEL, STEEL_LIT, STEEL_SHADE, "#2e3032", "#121314", "#2a2620"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x % TILE, y, 570 + worn)
            end = x <= 3 or x >= w - 4
            if y == 1 or y == h - 2:
                color = lit if y == 1 else shade
            elif y in (2, h - 3):
                color = rivet if x % 4 == 2 else steel
            elif y in (3, 4):
                color = groove
            elif y == 5:
                color = lit
            elif end:
                color = rivet if (x in (2, w - 3) and y in (7, 11)) else lit if x in (1, w - 4) else steel
            else:
                band = ((x + y) // 4) % 2 == 0
                color = (lit_y if y == 6 else yellow) if band else black
                if worn:
                    scratch = (x - 2 * y) % 13 == 0 and pixel_hash(x // 4, 0, 572) < 0.6
                    burn = math.hypot((x - w * 0.62) / 1.8, y - 9) < 4.5 + 2 * n
                    if scratch:
                        color = lit
                    elif burn and n < 0.75:
                        color = darken(color, 0.32)
                    elif n < 0.14 or band and pixel_hash((x % TILE) // 2, y // 2, 574) < 0.18:
                        color = steel
                    elif n < 0.22:
                        color = grime
            px[x, y] = (*color, 255)
    return img


def draw_freight_lift(w: int, h: int) -> Image.Image:
    """The freight elevator's deck seen from above, flush with the floor and sealed (its shaft below, the car
    parked at the surface — walkable): a 2px hazard-striped keep-clear band painted round it, a dark shaft gap
    with weld beads tacked across it where it was locked down, a diamond tread-plate deck with a lit / shaded
    rim and seams into three panels, the guide-rail shoes at the middle of its east and west sides, and boot
    and pallet-jack scuffs worn across the deck. 1px clear margin."""
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    x0, y0, x1, y1 = 4, 4, w - 5, h - 5
    welds = {(x0 + 7, y0 - 1), (x1 - 9, y0 - 1), (x0 + 15, y1 + 1), (x1 - 3, y1 + 1), (x0 - 1, y0 + 9), (x1 + 1, y1 - 7)}
    mid = (y0 + y1) // 2
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x, y, 580)
            d = max(x0 - x, x - x1, y0 - y, y - y1)
            color, alpha = None, 255
            if d >= 2:
                color = hex_to_rgb(hazard(x, y, 3))
                if n < 0.12:
                    color = hex_to_rgb("#57534c")
                alpha = 225
            elif d == 1:
                color = hex_to_rgb("#101112")
                if any(abs(x - wx) + abs(y - wy) <= 1 for wx, wy in welds):
                    color = hex_to_rgb("#b07a3a" if n < 0.5 else "#8a5a2a")
            elif d == 0:
                color = hex_to_rgb(STEEL_LIT if x == x0 or y == y0 else STEEL_SHADE)
            else:
                color = hex_to_rgb(tread(x, y))
                if (x - x0) in ((x1 - x0) // 3, 2 * (x1 - x0) // 3):
                    color = hex_to_rgb("#2a2c2e")
                elif abs(y - mid) <= 2 and (x - x0 <= 2 or x1 - x <= 2):
                    color = hex_to_rgb("#3a3c3e" if abs(y - mid) == 2 else "#7a7e7e")
                elif n < 0.03:
                    color = hex_to_rgb(RUST)
                elif (y - mid) % 6 == 0 and pixel_hash(x // 3, y, 581) < 0.35:
                    color = darken(color, 0.7)
            if color:
                px[x, y] = (*color, alpha)
    return img


def draw_queue_line(w: int, h: int) -> Image.Image:
    """The checkpoint's painted queue line, east-west: a 3px safety-yellow bar dashed 6 on / 2 off (8px
    period, so the middle cell repeats), lit top row, black ticks between the dashes, square ends 2px inside
    the first and last cell, the paint scuffed where the queue shuffled over it."""
    yellow, lit, black, grime = (hex_to_rgb(c) for c in (STENCIL_YELLOW, "#e8c046", HAZARD_BLACK, "#2a2620"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    y0 = h // 2 - 1
    for x in range(2, w - 2):
        for y in range(y0, y0 + 3):
            n = pixel_hash(x % TILE, y, 590)
            if x % 8 in (6, 7):
                if y == y0 + 1:
                    px[x, y] = (*black, 200)
                continue
            if n < 0.07:
                continue
            color, alpha = (grime, 0.45) if n < 0.15 else (lit if y == y0 else yellow, 0.88)
            px[x, y] = (*color, round(255 * alpha))
    return img


# Multi-tile decal pictures by `draw` name (a DECALS cell's {"span": (w, h), "draw": ...}).
def draw_machine_footprint(w: int, h: int) -> Image.Image:
    """The bolted-down footprint of a machine, seen from above: a paler grouted pad on the slab (lit north /
    west edge, shaded south / east), six anchor bolts on square washers in two rows with rust bled round
    them, an oil-soaked ragged stain at its middle where the machine dripped for years, grime banked round
    the pad. Reads as a machine's base under one, the ghost of a pulled one without. 1px clear margin."""
    x0, y0, x1, y1 = 3, 3, w - 4, h - 4
    cx, cy = (w - 1) / 2, (h - 1) / 2
    bolts = [(bx, by) for bx in (x0 + 3, round(cx), x1 - 3) for by in (y0 + 3, y1 - 3)]
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x, y, 564)
            d = max(x0 - x, x - x1, y0 - y, y - y1)
            color = None
            if d <= 0:
                oil = ((x - cx) / (w * 0.26)) ** 2 + ((y - cy) / (h * 0.2)) ** 2
                if oil <= 0.5 + 0.3 * n:
                    color = ("#141010", 0.44)
                elif oil <= 1.0 + 0.3 * n:
                    color = ("#141010", 0.26)
                elif x == x0 or y == y0:
                    color = ("#aca898", 0.36)
                elif x == x1 or y == y1:
                    color = ("#2a2824", 0.4)
                else:
                    color = ("#9a968a", 0.2)
            elif d == 1 and n > 0.25:
                color = ("#24221c", 0.3)
            elif d == 2 and n > 0.6:
                color = ("#24221c", 0.16)
            for bx, by in bolts:
                if abs(x - bx) <= 2 and abs(y - by) <= 2:
                    if abs(x - bx) <= 1 and abs(y - by) <= 1:
                        color = (STEEL_LIT if x - bx + y - by < 0 else STEEL if x - bx + y - by == 0 else STEEL_SHADE, 1.0)
                    else:
                        color = ("#4a4e50", 1.0) if n > 0.2 else (RUST, 0.7)
                elif abs(x - bx) <= 3 and abs(y - by) <= 3 and n < 0.4:
                    color = (RUST, 0.45)
            if color:
                c, a = color
                px[x, y] = (*hex_to_rgb(c), round(255 * a))
    return img


def draw_keep_clear(w: int, h: int) -> Image.Image:
    """A KEEP CLEAR box painted on the factory floor (in front of a panel, a fire exit): a 2px safety-yellow
    border, yellow diagonal hatching inside, a clear panel in the middle with KEEP over CLEAR stenciled
    in yellow (STENCIL_FONT). Chipped and boot-scuffed. 1px clear margin."""
    yellow, lit, grime = (hex_to_rgb(c) for c in ("#d4a822", "#e8c046", "#2a2620"))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    text = set(stencil_text("KEEP", (w - stencil_width("KEEP")) // 2, h // 2 - 6))
    text |= set(stencil_text("CLEAR", (w - stencil_width("CLEAR")) // 2, h // 2 + 1))
    panel = (5, h // 2 - 8, w - 6, h // 2 + 7)
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x, y, 566)
            if n < 0.07 and (x, y) not in text:
                continue
            border = min(x - 1, y - 1, w - 2 - x, h - 2 - y) < 2
            in_panel = panel[0] <= x <= panel[2] and panel[1] <= y <= panel[3]
            if border:
                color, alpha = (lit if y <= 2 else yellow), 0.85
            elif (x, y) in text:
                color, alpha = yellow, 0.85
            elif not in_panel and (x + y) % 6 < 2:
                color, alpha = yellow, 0.7
            else:
                continue
            if n < 0.13:
                color, alpha = (yellow, 0.55) if (x, y) in text else (grime, 0.4)
            px[x, y] = (*color, round(255 * alpha))
    return img




def draw_hay_pile(w: int, h: int, spoiled: bool = False) -> Image.Image:
    """A heap of loose hay forked onto the floor, seen from above: overlapping lobes, lit north-west and
    shaded south-east, crossed by stalks in three tones, a ragged fringe of strays and a soft shadow.
    `spoiled`: slumped flatter, grey-brown with mould blooms, a dark wet ring soaked out round it. 1px clear margin."""
    if spoiled:
        tones = [hex_to_rgb(c) for c in ("#4e4430", "#625636", "#3a3224")]
        lit, dark, mould, fleck = hex_to_rgb("#7a6c48"), hex_to_rgb("#241e14"), hex_to_rgb("#5e6a4a"), hex_to_rgb("#c8ccb4")
    else:
        tones = [hex_to_rgb(c) for c in ("#b0944e", "#c8ac62", "#8a7238")]
        lit, dark = hex_to_rgb("#e0c878"), hex_to_rgb("#5a4826")
    lobes = [(w * 0.5, h * 0.5, w * 0.38, h * 0.34), (w * 0.34, h * 0.4, w * 0.22, h * 0.24),
             (w * 0.64, h * 0.62, w * 0.24, h * 0.22), (w * 0.62, h * 0.34, w * 0.18, h * 0.18)]

    def depth(x, y):
        return min(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 for cx, cy, rx, ry in lobes)

    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    salt = 811 if spoiled else 810
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            d, n = depth(x, y), pixel_hash(x, y, salt)
            if d <= 0.85 or (d <= 1.0 and n < 0.55):
                c = tones[int(n * 3)]
                # Light falls from the north-west: the far side of the heap darkens, its near rim lit.
                if depth(x - 2, y - 2) > 1.0 and n < 0.7:
                    c = lit
                elif depth(x + 2, y + 2) > 1.0 and n < 0.7:
                    c = dark
                px[x, y] = (*c, 255)
            elif depth(x - 2, y - 2) <= 1.0:
                px[x, y] = (20, 16, 10, 80)
            elif spoiled and d <= 1.6 and n < 0.7:
                px[x, y] = (26, 20, 12, 70)
    # Stalks laid across the heap, and strays flung out past its edge.
    rnd = random.Random(f"hay_pile:{spoiled}")
    for k in range(40):
        sx, sy = rnd.randint(3, w - 4), rnd.randint(3, h - 4)
        stalk = rnd.choice(STALKS)
        inside = depth(sx, sy) <= 0.8
        if not inside and (k % 3 or depth(sx, sy) > 1.8):
            continue
        c = tones[1] if k % 2 else lit if not spoiled else tones[0]
        for dx, dy in stalk:
            x, y = sx + dx, sy + dy
            if 1 <= x < w - 1 and 1 <= y < h - 1:
                px[x, y] = (*c, 255)
    if spoiled:
        for k in range(14):
            mx, my = rnd.randint(4, w - 5), rnd.randint(4, h - 5)
            if depth(mx, my) > 0.7:
                continue
            for dx, dy in ((0, 0), (1, 0), (0, 1), (-1, 0), (1, 1)):
                if pixel_hash(mx + dx, my + dy, 812) < 0.75:
                    px[mx + dx, my + dy] = (*(fleck if (dx, dy) == (0, 0) and k % 3 == 0 else mould), 255)
    return img


def draw_floor_hole(w: int, h: int) -> Image.Image:
    """A collapsed patch of floor seen from above (visual only — no drop): a ragged hole through the slab,
    black below; the slab's broken cross-section showing on its far (north) wall, snapped rebar of the
    reinforcing mat poking out over the void, a broken rim, chunks and dust thrown round it. 1px clear margin."""
    cx, cy = (w - 1) / 2, (h - 1) / 2 + 0.5
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()

    def edge(x, y):
        a = math.atan2(y - cy, x - cx)
        return 10.6 + 1.4 * math.sin(3 * a + 0.7) + 0.9 * math.sin(5 * a + 2.1) + 0.6 * math.sin(11 * a)

    hole = {(x, y) for y in range(h) for x in range(w) if math.hypot(x - cx, (y - cy) * 1.08) <= edge(x, y)}
    top = {x: min(y for (hx, y) in hole if hx == x) for x in {hx for hx, _ in hole}}
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            n = pixel_hash(x, y, 720)
            d = math.hypot(x - cx, (y - cy) * 1.08) - edge(x, y)
            color, alpha = None, 255
            if (x, y) in hole:
                depth = y - top[x]
                if depth < 3:
                    color = hex_to_rgb("#5e5a52" if n < 0.15 else "#4e4a44" if depth < 1.5 else "#3a3630")
                elif depth < 5:
                    color = hex_to_rgb("#1c1a17")
                else:
                    color = hex_to_rgb("#1a1815" if n < 0.04 else RUIN_VOID)
            elif d <= 1.6:
                color = hex_to_rgb("#7a756c" if n < 0.12 else "#5a564e" if y < cy - 3 else "#9a958a")
            elif d <= 5.5 and n < 0.24 - 0.04 * d:
                color, alpha = hex_to_rgb(RUIN_CONCRETE), 200
            elif d <= 4.5 and n > 0.8:
                color, alpha = hex_to_rgb("#b0aa9e"), 70
            if color:
                px[x, y] = (*color, alpha)
    # Snapped rebar: east-west bars run in from both sides of the hole, north-south from its far lip.
    bars = set()
    for y0, left, right in ((round(cy) - 4, 5, 4), (round(cy) + 3, 4, 6)):
        xs = sorted(x for x, y in hole if y == y0)
        bars |= {(x, y0 + (i > left - 2)) for i, x in enumerate(range(xs[0] - 1, xs[0] + left))}
        bars |= {(x, y0) for x in range(xs[-1] - right + 1, xs[-1] + 2)}
    for x0, length in ((round(cx) - 3, 6), (round(cx) + 5, 4)):
        bars |= {(x0 + (i > length - 2), y) for i, y in enumerate(range(top[x0] - 1, top[x0] + length))}
    for x, y in bars:
        if 1 <= x < w - 1 and 1 <= y < h - 1:
            c = ruin_rebar(x, y, bars)
            px[x, y] = (*hex_to_rgb(c), 255)
    return img


SPAN_ART = {
    "blast_threshold_ew": draw_blast_threshold,
    "blast_threshold_ew_worn": lambda w, h: draw_blast_threshold(w, h, worn=True),
    "freight_lift": draw_freight_lift,
    "queue_line_ew": draw_queue_line,
    "floor_hole": draw_floor_hole,
    "runner": draw_runner,
    "runner_worn": lambda w, h: draw_runner(w, h, wear=1),
    "runner_torn": lambda w, h: draw_runner(w, h, wear=2),
    "blood_circle": draw_blood_circle,
    "bone_pile": draw_bone_pile,
    "dock_edge": draw_dock_edge,
    "fallen_pane": draw_fallen_pane,
    "weed_overgrowth": draw_weed_overgrowth,
    "hay_pile": draw_hay_pile,
    "spoiled_hay_pile": lambda w, h: draw_hay_pile(w, h, spoiled=True),
    "bear_skin": draw_bear_skin,
    "paint_line": draw_paint_line,
    "paint_line_worn": lambda w, h: draw_paint_line(w, h, worn=True),
    "oil_slick": draw_oil_slick,
    "service_pit": draw_service_pit,
    "service_pit_open": lambda w, h: draw_service_pit(w, h, open_=True),
    "trench_drain_ew": draw_trench_drain,
    "trench_drain_ew_clogged": lambda w, h: draw_trench_drain(w, h, clogged=True),
    "center_line": lambda w, h: draw_paint_line(w, h, colors=MILITARY_LINE, salt=210),
    "center_line_worn": lambda w, h: draw_paint_line(w, h, worn=True, colors=MILITARY_LINE, salt=210),
    # East-west: the north-south line drawn on the transposed span, turned back.
    "center_line_ew": lambda w, h: draw_paint_line(h, w, colors=MILITARY_LINE, salt=210).transpose(Image.Transpose.TRANSPOSE),
    "center_line_ew_worn": lambda w, h: draw_paint_line(h, w, worn=True, colors=MILITARY_LINE, salt=210).transpose(Image.Transpose.TRANSPOSE),
    "chalk_zone": draw_chalk_zone,
    "cable_run": draw_cable_run,
    "cable_run_ew": lambda w, h: draw_cable_run(h, w).transpose(Image.Transpose.TRANSPOSE),
    "cable_run_ew_taped": lambda w, h: draw_cable_run(h, w, taped=True).transpose(Image.Transpose.TRANSPOSE),
    "doormat": draw_doormat,
    "doormat_worn": lambda w, h: draw_doormat(w, h, worn=True),
    "doormat_red": lambda w, h: draw_doormat(w, h, field="#6a2c28", border="#2a2626", rib=0.86),
    "counter_mat": draw_counter_mat,
    "counter_mat_worn": lambda w, h: draw_counter_mat(w, h, worn=True),
    "aisle_line_ew": draw_aisle_line,
    "aisle_line_ew_worn": lambda w, h: draw_aisle_line(w, h, worn=True),
    "hazard_stripe_ew": draw_hazard_stripe,
    "hazard_stripe_ew_worn": lambda w, h: draw_hazard_stripe(w, h, worn=True),
    "pallet_ghost": draw_pallet_ghost,
    "maintenance_hatch": draw_maintenance_hatch,
    "direction_stripe": lambda w, h: draw_paint_line(w, h, colors=MEDICAL_LINE, salt=320),
    "direction_stripe_ew": lambda w, h: draw_paint_line(h, w, colors=MEDICAL_LINE, salt=320).transpose(Image.Transpose.TRANSPOSE),
    "direction_stripe_ew_worn": lambda w, h: draw_paint_line(h, w, worn=True, colors=MEDICAL_LINE, salt=320).transpose(Image.Transpose.TRANSPOSE),
    "quarantine_tape_ew": draw_floor_tape,
    "blood_trail": draw_blood_trail,
    "authorized_stripe_ew": draw_authorized_stripe,
    "authorized_stripe_ew_worn": lambda w, h: draw_authorized_stripe(w, h, worn=True),
    "cage_threshold_ew": draw_cage_threshold,
    "cage_threshold_ew_worn": lambda w, h: draw_cage_threshold(w, h, worn=True),
    "direction_stripe_worn": lambda w, h: draw_paint_line(w, h, worn=True, colors=MEDICAL_LINE, salt=320),
    # North-south: the east-west trail drawn on the transposed span, turned back.
    "blood_trail_ns": lambda w, h: draw_blood_trail(h, w).transpose(Image.Transpose.TRANSPOSE),
    "or_blood_pool": draw_or_blood_pool,
    # North-south: the warehouse's east-west aisle line drawn on the transposed span, turned back.
    "walkway_line": lambda w, h: draw_aisle_line(h, w).transpose(Image.Transpose.TRANSPOSE),
    "walkway_line_worn": lambda w, h: draw_aisle_line(h, w, worn=True).transpose(Image.Transpose.TRANSPOSE),
    "machine_footprint": draw_machine_footprint,
    "keep_clear": draw_keep_clear,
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
