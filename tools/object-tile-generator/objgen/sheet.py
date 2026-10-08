"""Pack rendered objects into one game object sheet: a PNG of 16x16 cells + its JSON.

The JSON is the format `TilesetSystem.objectSheetToTileset` reads (see the docblock at the top of
src/systems/world/TilesetSystem.ts). Two rules shape it:

* A map cell holds ONE gid per layer, so an object is a rectangle of whole cells, and two objects
  can never share a cell. Each cell of an object is its own tile with its own gid.
* Each tile sorts against entities on its OWN collider (`getDepthBaseline`: the lowest box bottom
  among boxes with y > 0). So every cell of an object declares the object's foot boxes, translated
  into that cell's local pixels: a crown three cells above the trunk still sorts at the trunk's
  foot. Collision is unaffected — `MapSystem.getCollidersInRect` maps every box to world space
  unclipped, so the copies all describe the same world rectangle.
  A foot box that crosses a cell row (a cluster's foot spans two rows) is split at the row line
  + 1 px, so the cell below still has a piece with y > 0 and stays sorted.

Gids are first-fit in the order objects are listed, so APPENDING an object never moves an existing
one; reordering or removing does, and would break every map that already places them.

A sheet with `format: atlas` is an interactable sprite atlas instead (the `frames` format
`SpriteAtlas` reads, beside `src/assets/sprites/tiles/objects/interactable/`): one named frame per
object, its `solid` the object's foot boxes, and with `highlight: true` a `<name>-highlight` copy
ringed 1 px in the palette's `highlight` colour, which the game draws while the player is in reach.
Frames are addressed by name, so an atlas has no gids and its order is free.
"""
import json
import os
from multiprocessing import get_context

import numpy as np
import yaml
from PIL import Image

from .model import Object
from .render import render_object


def _render(path):
    obj = Object(path)
    img, warns = render_object(obj, obj.views[0])
    return path, img, warns


def render_many(paths, workers=None):
    workers = workers or os.cpu_count() or 1
    if workers > 1 and len(paths) > 1:
        with get_context("fork").Pool(workers) as pool:
            res = pool.map(_render, paths, chunksize=1)
    else:
        res = [_render(p) for p in paths]
    return {p: (img, w) for p, img, w in res}


def split_box(box):
    """Split a box at each cell-row boundary it crosses (at the row line + 1 px)."""
    x, y, w, h = box
    cuts = [y]
    r = (y // 16 + 1) * 16 + 1
    while r < y + h:
        cuts.append(r)
        r += 16
    cuts.append(y + h)
    return [(x, a, w, b - a) for a, b in zip(cuts, cuts[1:]) if b > a]


def cell_solid(boxes, cx, cy):
    """The `solid` field for cell (cx, cy) of an object: its foot boxes in cell-local pixels."""
    pieces = [p for b in boxes for p in split_box(b)]
    local = [{"x": x - cx * 16, "y": y - cy * 16, "width": w, "height": h} for x, y, w, h in pieces]
    if not local:
        return False
    if all(b["y"] + b["height"] <= 0 for b in local):
        return False            # a row below the foot (only shadow): walkable, unsorted
    return local[0] if len(local) == 1 else local


def pack(sizes, columns):
    """First-fit placement in listed order. sizes: [(w, h)] in cells -> [(col, row)]."""
    occ = set()
    out = []
    for w, h in sizes:
        if w > columns:
            raise ValueError(f"an object {w} cells wide does not fit a {columns}-column sheet")
        r = 0
        while True:
            spot = next((c for c in range(columns - w + 1)
                         if not any((c + i, r + j) in occ for i in range(w) for j in range(h))), None)
            if spot is not None:
                break
            r += 1
        for i in range(w):
            for j in range(h):
                occ.add((spot + i, r + j))
        out.append((spot, r))
    rows = max((r + h for (c, r), (w, h) in zip(out, sizes)), default=0)
    return out, rows


def build_sheet(sheet_path, workers=None):
    """Returns (sheet JSON dict, sheet image, {object name: image}, warnings, gid->(img, baseline))."""
    base = os.path.dirname(os.path.abspath(sheet_path))
    with open(sheet_path) as fh:
        spec = yaml.safe_load(fh)
    entries = spec["objects"]
    paths = [os.path.join(base, e["model"]) for e in entries]
    rendered = render_many(paths, workers)
    objs = [Object(p) for p in paths]
    cols = int(spec["columns"])
    places, rows = pack([o.cells for o in objs], cols)
    n_tiles = cols * rows
    if n_tiles > int(spec["max_tiles"]):
        raise ValueError(f"{spec['name']}: {n_tiles} tiles exceed the gid budget of {spec['max_tiles']}")
    sheet = Image.new("RGBA", (cols * 16, rows * 16), (0, 0, 0, 0))
    out = {
        "name": spec["name"],
        "description": spec.get("description", "").strip(),
        "image": spec["game_image"],
        "tileWidth": 16,
        "tileHeight": 16,
        "size": {"x": cols, "y": rows},
        "firstgid": int(spec["firstgid"]),
        "objects": {},
    }
    # Sheet-wide game flag: bullets pass through its tiles.
    if spec.get("bullet_can_penetrate"):
        out["bulletCanPenetrate"] = True
    images, warnings, tiles = {}, [], {}
    seen = set()
    for e, obj, path, (c0, r0) in zip(entries, objs, paths, places):
        if obj.name in seen:
            raise ValueError(f"{spec['name']}: two objects are named {obj.name}")
        seen.add(obj.name)
        img, warns = rendered[path]
        warnings += warns
        images[obj.name] = img
        sheet.alpha_composite(img, (c0 * 16, r0 * 16))
        boxes = obj.foot_boxes()
        w, h = obj.cells
        tdefs = {}
        for cy in range(h):
            for cx in range(w):
                col, row = c0 + cx, r0 + cy
                gid = int(spec["firstgid"]) + row * cols + col
                solid = cell_solid(boxes, cx, cy)
                tile = {
                    "name": f"{obj.name}-{cx}-{cy}",
                    "gid": gid,
                    "minimapColor": e.get("minimap_color", spec.get("minimap_color", "#2b4232")),
                    "position": {"x": col * 16, "y": row * 16},
                    "size": {"x": 16, "y": 16},
                    "solid": solid,
                }
                # Game flag: a walkable deck (a dock) — liquid under this cell stops blocking.
                if obj.raw.get("deck"):
                    tile["deck"] = True
                tdefs[f"{spec['name']}-{col}-{row}"] = tile
                cell_img = img.crop((cx * 16, cy * 16, cx * 16 + 16, cy * 16 + 16))
                tiles[gid] = (cell_img, _baseline(solid))
        out["objects"][obj.name] = {
            "description": (e.get("description") or obj.description or "").strip(),
            "position": {"x": c0, "y": r0},
            "size": {"x": w, "y": h},
            "footprint": _footprint_doc(boxes),
            "tiles": tdefs,
        }
        # Game flag: bullets pass through this object's solid tiles (a sheet-wide flag covers all).
        if e.get("bullet_can_penetrate"):
            out["objects"][obj.name]["bulletCanPenetrate"] = True
    return out, sheet, images, warnings, tiles, objs, places


def _baseline(solid):
    """Mirror of TilesetSystem.getDepthBaseline for one tile's `solid`."""
    if solid is False or solid is True:
        return None
    boxes = solid if isinstance(solid, list) else [solid]
    bl = None
    for b in boxes:
        if b["y"] <= 0:
            continue
        bottom = b["y"] + b["height"]
        bl = bottom if bl is None else max(bl, bottom)
    return bl


def _footprint_doc(boxes):
    return [{"x": x, "y": y, "width": w, "height": h} for x, y, w, h in boxes]


def highlight(img, rgb):
    """The object with a 1 px ring (4-neighbour) round its opaque pixels; ground shadow kept."""
    a = np.asarray(img)
    solid = a[..., 3] == 255
    sp = np.pad(solid, 1)
    ring = (~solid) & (sp[:-2, 1:-1] | sp[2:, 1:-1] | sp[1:-1, :-2] | sp[1:-1, 2:])
    out = a.copy()
    out[ring] = (*rgb, 255)
    return Image.fromarray(out, "RGBA")


def build_atlas(sheet_path, workers=None):
    """Returns (atlas JSON dict, atlas image, {frame name: image}, warnings)."""
    base = os.path.dirname(os.path.abspath(sheet_path))
    with open(sheet_path) as fh:
        spec = yaml.safe_load(fh)
    entries = spec["objects"]
    paths = [os.path.join(base, e["model"]) for e in entries]
    rendered = render_many(paths, workers)
    objs = [Object(p) for p in paths]
    frames, warnings = [], []
    for e, obj, path in zip(entries, objs, paths):
        img, warns = rendered[path]
        warnings += warns
        # In the BOTTOM cell's pixels: the game draws a taller frame (`tileHeight`) up from the
        # instance's cell and places its colliders and depth baseline on that cell.
        lift = img.height - 16
        boxes = [{"x": x, "y": y - lift, "width": w, "height": h} for x, y, w, h in obj.foot_boxes()]
        frames.append((obj.name, img, boxes, (e.get("description") or "").strip()))
        if spec.get("highlight"):
            al = np.asarray(img)[..., 3] == 255
            if al[0].any() or al[-1].any() or al[:, 0].any() or al[:, -1].any():
                warnings.append(f"{obj.name}: outlined art touches the image edge, so its highlight "
                                "ring is cut off (use `margin: 2`)")
            frames.append((f"{obj.name}-highlight", highlight(img, obj.highlight_rgb), None, ""))
    names = [f[0] for f in frames]
    if len(set(names)) != len(names):
        raise ValueError(f"{spec['name']}: two frames share a name")
    cols = int(spec["columns"])
    places, rows = pack([(f[1].width // 16, f[1].height // 16) for f in frames], cols)
    sheet = Image.new("RGBA", (cols * 16, rows * 16), (0, 0, 0, 0))
    out = {
        "description": spec.get("description", "").strip(),
        "image": spec["game_image"],
        "size": {"w": cols * 16, "h": rows * 16},
        "frames": {},
    }
    for (name, img, boxes, desc), (c, r) in zip(frames, places):
        sheet.alpha_composite(img, (c * 16, r * 16))
        fr = {"x": c * 16, "y": r * 16, "w": img.width, "h": img.height}
        if desc:
            fr["_comment"] = desc
        if boxes:
            fr["solid"] = boxes[0] if len(boxes) == 1 else boxes
        elif boxes is not None:
            # `box: null`: walked over. An EMPTY list, because a frame with no `solid` at all blocks
            # its whole cell (SpriteAtlas.getFrameCollider). Highlight frames (None) stay without one.
            fr["solid"] = []
        out["frames"][name] = fr
    return out, sheet, {f[0]: f[1] for f in frames}, warnings


def write_sheet(sheet_path, workers=None):
    base = os.path.dirname(os.path.abspath(sheet_path))
    with open(sheet_path) as fh:
        spec = yaml.safe_load(fh)
    if spec.get("format") == "atlas":
        data, img, images, warnings = build_atlas(sheet_path, workers)
        tiles = objs = places = None
    else:
        data, img, images, warnings, tiles, objs, places = build_sheet(sheet_path, workers)
    png = os.path.normpath(os.path.join(base, spec["png"]))
    js = os.path.normpath(os.path.join(base, spec["json"]))
    os.makedirs(os.path.dirname(png), exist_ok=True)
    img.save(png)
    with open(js, "w") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    return data, png, js, images, warnings, tiles, objs, places


def load_game_sheet(json_path, png_path):
    """Read a written sheet back: {object name: {cells: {(cx, cy): gid}, size}} and gid tiles."""
    with open(json_path) as fh:
        data = json.load(fh)
    img = Image.open(png_path).convert("RGBA")
    objs, tiles = {}, {}
    for name, o in data["objects"].items():
        cells = {}
        for t in o["tiles"].values():
            px, py = t["position"]["x"], t["position"]["y"]
            cx, cy = px // 16 - o["position"]["x"], py // 16 - o["position"]["y"]
            cells[(cx, cy)] = t["gid"]
            tiles[t["gid"]] = (img.crop((px, py, px + 16, py + 16)), _baseline(t["solid"]))
        objs[name] = {"name": name, "cells": cells, "size": (o["size"]["x"], o["size"]["y"]),
                      "footprint": o.get("footprint", [])}
    return objs, tiles
