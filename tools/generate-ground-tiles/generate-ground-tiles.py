#!/usr/bin/env python3
"""Recolor the grayscale ground-tile template into one tileset PNG per terrain.

The template uses three grays. The flat base gray (SOURCE_COLOR) becomes the terrain
color, the mid gray (MID_SOURCE_COLOR) becomes a darker shade of it, and the darkest
gray (the drop shadow / outline) is left untouched.

Usage:  python3 generate-ground-tiles.py        (writes into OUTPUT_DIR, overwriting)
"""

from pathlib import Path

from PIL import Image

# --- configuration -------------------------------------------------------

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE / "template-grayscale-16x16.png"
OUTPUT_DIR = HERE.parent.parent / "src/assets/sprites/world/ground"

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

# terrain name -> replacement color. Output file is "<name>-color-temp-16x16.png".
# REPLACEMENTS = {
#     "dirt": "#453b2e",
#     "water": "#40696c",
#     "gravel": "#7e7b79",
#     "grass": "#445e4e",
# }
# Grayscale (fully desaturated) equivalents using luminance (0.299r+0.587g+0.114b):
REPLACEMENTS = {
    "dirt": "#3d3d3d",
    "water": "#5c5c5c",
    "gravel": "#7b7b7b",
    "grass": "#545454",
}

OUTPUT_SUFFIX = "-16x16.png"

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


def main() -> None:
    template = Image.open(TEMPLATE).convert("RGBA")
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    for name, color in REPLACEMENTS.items():
        image, replaced, mid_replaced, mid_target = recolor(template, hex_to_rgb(color))
        path = OUTPUT_DIR / f"{name}{OUTPUT_SUFFIX}"
        image.save(path)
        mid_hex = "#%02x%02x%02x" % mid_target
        print(f"{path.name}: {color} ({replaced} px) + mid {mid_hex} ({mid_replaced} px)")


if __name__ == "__main__":
    main()
