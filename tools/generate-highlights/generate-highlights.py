#!/usr/bin/env python3
"""
generate-highlights.py — bake white-outline "interactable" highlight cells into the
world object sprite sheets.

For each configured (frame_name, png, json) triple this:
  1. reads the source frame's pixel rect out of the sibling atlas JSON,
  2. traces the frame's alpha silhouette and paints every transparent pixel that is
     4-directionally adjacent to an opaque pixel solid white (opaque pixels are never
     touched, so a round barrel gets a round outline rather than a box),
  3. appends the result as a NEW cell on the sheet PNG, and
  4. adds a `<frame_name>-highlight` entry to the atlas JSON pointing at that cell.

Where the new cell goes depends on what kind of sheet it is:
  - a plain sprite atlas (declares only `frames`) grows to the RIGHT, keeping its height;
  - a TILE OBJECT sheet (declares `objects` + `firstgid`) grows DOWNWARD by one row,
    because TilesetSystem derives its column count from `size.x` — widening such a sheet
    would renumber every gid in it. Adding a row only appends unused gids at the end.

Existing pixels are never modified. Re-running is idempotent: a frame whose
`-highlight` entry already exists is skipped.

Requires: Pillow.
Usage: python3 tools/generate-highlights/generate-highlights.py
"""

import json
import os
import sys

try:
    from PIL import Image
except ImportError:
    sys.exit("Pillow is required: pip install Pillow")

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OBJECTS_DIR = os.path.join(REPO_ROOT, "src", "assets", "sprites", "tiles", "objects")

HIGHLIGHT_SUFFIX = "-highlight"
OUTLINE_COLOR = (255, 255, 255, 255)

# (frame_name, png_path, json_path) — paths are relative to OBJECTS_DIR, which is split
# into `static/` (tile sheets) and `interactable/` (sprite atlases).
TARGETS = [
    ("grayscale-box-closed", "interactable/grayscale-containers.png", "interactable/grayscale-containers.json"),
    ("grayscale-barrel-closed", "interactable/grayscale-containers.png", "interactable/grayscale-containers.json"),
    ("door-south-closed", "static/16x16-building-and-door.png", "static/building-and-door.json"),
    ("grayscale-sign", "interactable/grayscale-sign.png", "interactable/grayscale-sign.json"),
]


def outline_frame(sheet, rect):
    """
    Return a copy of the frame with a 1px white outline traced around its silhouette.

    The original art is preserved underneath — the outline only fills transparent pixels
    that touch it — so the highlighted cell is the object *plus* a rim, not a bare ring.
    """
    frame = sheet.crop((rect["x"], rect["y"], rect["x"] + rect["w"], rect["y"] + rect["h"]))
    w, h = frame.size
    src = frame.load()
    out = frame.copy()
    dst = out.load()

    for y in range(h):
        for x in range(w):
            if src[x, y][3] != 0:
                continue  # never paint over the art itself
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] != 0:
                    dst[x, y] = OUTLINE_COLOR
                    break
    return out


def is_tile_sheet(atlas):
    """A tile object sheet owns a gid range; its column count is `size.x`."""
    return "firstgid" in atlas and "objects" in atlas


def main():
    # Group targets per sheet so one PNG is opened, grown, and written once.
    sheets = {}
    order = []
    for frame_name, png_name, json_name in TARGETS:
        key = (png_name, json_name)
        if key not in sheets:
            sheets[key] = []
            order.append(key)
        sheets[key].append(frame_name)

    for png_name, json_name in order:
        png_path = os.path.join(OBJECTS_DIR, png_name)
        json_path = os.path.join(OBJECTS_DIR, json_name)
        with open(json_path, "r") as f:
            atlas = json.load(f)
        frames = atlas["frames"]
        sheet = Image.open(png_path).convert("RGBA")

        pending = []
        for frame_name in sheets[(png_name, json_name)]:
            out_name = frame_name + HIGHLIGHT_SUFFIX
            if out_name in frames:
                print(f"{png_name}: {out_name} already present, skipped")
                continue
            if frame_name not in frames:
                print(f"{png_name}: source frame '{frame_name}' not found, skipped")
                continue
            pending.append((frame_name, out_name, frames[frame_name]))

        if not pending:
            continue

        tiled = is_tile_sheet(atlas)
        old_w, old_h = sheet.size
        cell_w = max(r["w"] for _, _, r in pending)
        cell_h = max(r["h"] for _, _, r in pending)

        if tiled:
            # Grow downward by however many rows the new cells need.
            columns = atlas["size"]["x"]
            per_row = max(1, columns)
            rows_needed = (len(pending) + per_row - 1) // per_row
            new_size = (old_w, old_h + rows_needed * cell_h)
        else:
            new_size = (old_w + len(pending) * cell_w, max(old_h, cell_h))

        grown = Image.new("RGBA", new_size, (0, 0, 0, 0))
        grown.paste(sheet, (0, 0))

        for i, (frame_name, out_name, rect) in enumerate(pending):
            highlight = outline_frame(sheet, rect)
            if tiled:
                columns = atlas["size"]["x"]
                dest_x = (i % columns) * cell_w
                dest_y = old_h + (i // columns) * cell_h
            else:
                dest_x = old_w + i * cell_w
                dest_y = 0
            grown.paste(highlight, (dest_x, dest_y))
            frames[out_name] = {"x": dest_x, "y": dest_y, "w": rect["w"], "h": rect["h"]}
            print(f"{png_name}: {frame_name} → {out_name} at ({dest_x},{dest_y})")

        grown.save(png_path)

        size = atlas.get("size")
        if isinstance(size, dict):
            if "w" in size:
                size["w"] = new_size[0]
            if "h" in size:
                size["h"] = new_size[1]
            if tiled:
                size["y"] = new_size[1] // atlas["tileHeight"]
        with open(json_path, "w") as f:
            json.dump(atlas, f, indent=2)
            f.write("\n")


if __name__ == "__main__":
    main()
