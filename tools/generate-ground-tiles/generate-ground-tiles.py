#!/usr/bin/env python3
"""Recolor the grayscale ground-tile template into one tileset PNG per terrain, and add a row of
textured variants of each terrain's full centre tile.

The template uses three grays. The flat base gray (SOURCE_COLOR) becomes the terrain
color, the mid gray (MID_SOURCE_COLOR) becomes a darker shade of it, and the darkest
gray (the drop shadow / outline) is left untouched. That gives rows 0-2 — the 15-tile
edge sheet — and every tile of it, centre included, stays a single flat color.

Row 3 is the centre tile four more times, each with a VARIANT drawn over it: darker patches,
pebbles, blades, needles. The map generator picks plain-or-variant per tile at build time
(`CONFIG.groundVariants` in tools/map-generation/generate-maps.mjs), so a field of one material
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

    def paint(self, cells, color, claim: bool = True) -> None:
        for x, y in cells:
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
        canvas.paint(cells, color, claim=False)


def op_specks(canvas: Canvas, rnd: random.Random, op) -> None:
    color = resolve_color(op["color"], canvas.base)
    for _ in range(op["count"]):
        cells = place(canvas, rnd, rnd.choice(op["stamps"]))
        if cells:
            canvas.paint(cells, color)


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
OPS = {"blotch": op_blotch, "specks": op_specks, "pebbles": op_pebbles, "hashed": op_hashed, **ANIMATED_OPS}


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


def variant_strip_path(name: str) -> Path:
    return VARIANTS_DIR / f"{name}-variants.png"


def frames_strip_path(name: str) -> Path:
    return VARIANTS_DIR / f"{name}-frames.png"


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


def main(argv: list[str]) -> None:
    redraw = "--redraw-variants" in argv
    only = {a for a in argv if not a.startswith("--")}
    template = Image.open(TEMPLATE).convert("RGBA")
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    VARIANTS_DIR.mkdir(parents=True, exist_ok=True)

    for name, color in REPLACEMENTS.items():
        base = hex_to_rgb(color)
        sheet, replaced, mid_replaced, mid_target = recolor(template, base)
        extra = ""

        if name in VARIANTS:
            wants_redraw = redraw and (not only or name in only)
            strip_path = variant_strip_path(name)
            if not strip_path.exists() or wants_redraw:
                draw_variant_strip(name, base).save(strip_path)
                extra += f" (drew {strip_path.relative_to(HERE)})"
            strip = Image.open(strip_path).convert("RGBA")

            animated = animated_variants(name)
            frames = None
            if animated:
                frames_path = frames_strip_path(name)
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
                firstgid = registry[name]["firstgid"]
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
                frames_out = OUTPUT_DIR / f"{OUTPUT_PREFIX}{name}-frames.png"
                out.save(frames_out)
                animations = {
                    "image": f"/sprites/tiles/ground/{frames_out.name}",
                    "frameDuration": FRAME_DURATION,
                    "tiles": tiles,
                }
                extra += f", {len(animated)} animated ({frames_out.name})"
            write_animations(name, animations)

        path = OUTPUT_DIR / f"{OUTPUT_PREFIX}{name}.png"
        sheet.save(path)
        mid_hex = "#%02x%02x%02x" % mid_target
        print(f"{path.name}: {color} ({replaced} px) + mid {mid_hex} ({mid_replaced} px){extra}")


if __name__ == "__main__":
    main(sys.argv[1:])
