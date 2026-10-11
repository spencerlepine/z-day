"""Pack building variants into one game object sheet (PNG of 16x16 cells + JSON) and the doors into an
interactable atlas.

The sheet JSON is the format `TilesetSystem.objectSheetToTileset` reads (the docblock at the top of
src/systems/world/TilesetSystem.ts), as tools/object-tile-generator writes it. A building's cells:

* FOOTPRINT cells (inside a block's footprint) are `solid: true`: nothing stands inside them, so they
  need no depth sorting (getDepthBaseline is null for a full-height collider).
* ROOF cells over open ground (the top rows, the walk-behind band) carry the footprint box below them
  in their own cell-local pixels, unclipped: collision is unchanged (MapSystem maps every box to world
  space, so the copies are the same world rectangle), and the box's y > 0 makes the cell sort at the
  footprint's south edge, so an entity standing behind the building is drawn behind its roof.
* Cells with no building pixels (an L's notch, only shadow) have no collider: walkable ground.
* A shaped footprint (`cut_colliders`) has strips: a half-filled cell lists its boxes (`cell_solid_cut`).
* WALKABLE cells (a model's `walkable` tile rects: a ruin's open floor slab) have no collider either, so
  they are not depth sorted and draw under entities; the footprint's solid part is cut into rects round them.

The door cell is a tile like any other (a `facade` building keeps it), and the door's own frames go
in the atlas, keyed `<object>-door-closed` / `-open` / `-highlight`, for the map generator to swap in
as the door interactable (the cell left empty, as `placeBuildings` does with the template). Only a
south facing has a usable door: the game's doors face south (AGENTS.md); other facings get `door: null`.

Gids are first-fit in listed order (entries expand condition x height x facing, in that order), so
APPENDING an entry never moves an existing variant; editing an entry's lists or reordering does.
"""
import copy
import json
import os
from multiprocessing import get_context

import numpy as np
import yaml
from PIL import Image

from .footprint import strips
from .model import ROOT, TILE, build, load_model, load_palette
from .render import render

FACINGS = ["S", "E", "W", "N"]


def _render(job):
    model, facing, height, condition, shadows = job
    pal = load_palette()
    b = build(model, facing, height, condition)
    img, _ = render(b["scene"], b["decals"], *b["size"], pal["materials"], pal, model["seed"], shadows=shadows)
    door = None
    if facing == "S" and model.get("door"):
        door = _door_frames(model, height, condition, b, img, pal, shadows)
    return img, b, door


def _door_cell(model, b):
    """The door's cell (col, row) in a south-facing sprite, from its block's wall and its x."""
    d = model["door"]
    i = d.get("block", 0)
    rect = [int(v * TILE) for v in model["blocks"][i]["rect"]]
    inset = (b.get("wall_rects") or {}).get(i, rect)
    w = d.get("w", 8)
    L = inset[2] - inset[0]
    u = (L - w) // 2 if d.get("x", "center") == "center" else int(d["x"])
    x = inset[0] + u
    if (x // TILE) != ((x + w - 1) // TILE):        # as model.local_solids snaps it
        x = int((x + w / 2) // TILE) * TILE + (TILE - w) // 2
    col = int((x + w / 2) // TILE)
    row = (b["size"][1] - rect[1]) // TILE - 1
    spans_two = (x // TILE) != ((x + w - 1) // TILE)
    return col, row, (x - col * TILE, w, d.get("h", 12)), spans_two


def _door_frames(model, height, condition, b, img, pal, shadows):
    col, row, (dx, dw, dh), spans_two = _door_cell(model, b)
    cell = (col * TILE, row * TILE, (col + 1) * TILE, (row + 1) * TILE)
    # the open frame is the same building in the same condition with its door forced open, so the wall
    # round the doorway matches the sheet exactly
    m = copy.deepcopy(model)
    m["door"] = {**m["door"], "state": "open", "force": True}
    if "_pristine" in m:
        m["_pristine"]["door"] = m["door"]
    bo = build(m, "S", height, condition)
    io, _ = render(bo["scene"], bo["decals"], *bo["size"], pal["materials"], pal, m["seed"], shadows=shadows)
    closed = img.crop(cell)
    opened = io.crop(cell)
    hl = np.asarray(closed).copy()
    x0, x1 = max(dx - 1, 0), min(dx + dw, TILE - 1)
    y0 = max(TILE - 1 - dh - 1, 0)
    rgb = pal.get("highlight", [255, 255, 255])
    hl[y0, x0:x1 + 1, :3] = rgb
    hl[y0:TILE, x0, :3] = rgb
    hl[y0:TILE, x1, :3] = rgb
    return {"cell": [col, row], "closed": closed, "open": opened,
            "highlight": Image.fromarray(hl, "RGBA"), "spans_two": spans_two}


def expand(spec, base):
    """Sheet entries -> [(object name, model, facing, height, condition)] in gid order."""
    out = []
    for e in spec["entries"]:
        model = load_model(os.path.join(base, e["model"]))
        for cond in e.get("conditions", ["intact"]):
            for h in e.get("heights", model["heights"]):
                for f in e.get("facings", model["facings"]):
                    out.append((f"{model['name']}-{f.lower()}-h{h}-{cond}", model, f, h, cond))
    return out


def pack(sizes, columns):
    """First-fit placement in listed order. sizes: [(w, h)] in cells -> [(col, row)], rows."""
    occ = set()
    out = []
    for w, h in sizes:
        if w > columns:
            raise ValueError(f"a building {w} cells wide does not fit a {columns}-column sheet")
        r = 0
        while True:
            spot = next((c for c in range(columns - w + 1)
                         if not any((c + i, r + j) in occ for i in range(w) for j in range(h))), None)
            if spot is not None:
                break
            r += 1
        occ.update((spot + i, r + j) for i in range(w) for j in range(h))
        out.append((spot, r))
    return out, max((r + h for (c, r), (w, h) in zip(out, sizes)), default=0)


def cell_solid(colliders, img, cx, cy, walkable=()):
    """`solid` for cell (cx, cy): True inside a footprint, the footprint box below it for roof over
    open ground, None for open ground and for a `walkable` floor cell inside the footprint."""
    x0, y0 = cx * TILE, cy * TILE
    if any(bx <= x0 and x0 + TILE <= bx + bw and by <= y0 and y0 + TILE <= by + bh for bx, by, bw, bh in walkable):
        return None
    for bx, by, bw, bh in colliders:
        if bx <= x0 and x0 + TILE <= bx + bw and by <= y0 and y0 + TILE <= by + bh:
            return True
    a = np.asarray(img)[y0:y0 + TILE, x0:x0 + TILE, 3]
    if not (a == 255).any():
        return None
    below = [(by, (bx, by, bw, bh)) for bx, by, bw, bh in colliders
             if bx < x0 + TILE and bx + bw > x0 and by >= y0 + TILE]
    if not below:
        return "orphan"
    bx, by, bw, bh = min(below)[1]
    return {"x": bx - x0, "y": by - y0, "width": bw, "height": bh}


def cell_solid_cut(colliders, img, cx, cy):
    """`cell_solid` for a shaped footprint (`cut_colliders`; strips from bldgen/footprint.py): True for a cell
    the plan fills, a list of boxes (cell-local) for a half-filled cell, for roof over open ground the strips
    under its columns (the lowest one's bottom is the depth line), None for open ground."""
    x0, y0 = cx * TILE, cy * TILE
    cover = np.zeros((TILE, TILE), bool)
    for bx, by, bw, bh in colliders:
        a, b = max(bx, x0), max(by, y0)
        c, d = min(bx + bw, x0 + TILE), min(by + bh, y0 + TILE)
        if c > a and d > b:
            cover[b - y0:d - y0, a - x0:c - x0] = True
    if cover.all():
        return True
    if cover.any():
        return [{"x": c0, "y": r0, "width": c1 - c0, "height": r1 - r0} for c0, r0, c1, r1 in strips(cover)]
    if not (np.asarray(img)[y0:y0 + TILE, x0:x0 + TILE, 3] == 255).any():
        return None
    below = [{"x": bx - x0, "y": by - y0, "width": bw, "height": bh} for bx, by, bw, bh in colliders
             if bx < x0 + TILE and bx + bw > x0 and by >= y0 + TILE]
    return below or "orphan"


def build_sheet(sheet_path, workers=None, shadows=True):
    base = os.path.dirname(os.path.abspath(sheet_path))
    spec = yaml.safe_load(open(sheet_path))
    jobs = expand(spec, base)
    names = [j[0] for j in jobs]
    if len(set(names)) != len(names):
        raise ValueError(f"{spec['name']}: two variants share a name")
    workers = workers or os.cpu_count() or 1
    args = [(m, f, h, c, shadows) for _, m, f, h, c in jobs]
    if workers > 1:
        with get_context("fork").Pool(workers) as pool:
            res = pool.map(_render, args, chunksize=1)
    else:
        res = [_render(a) for a in args]
    cols = int(spec["columns"])
    sizes = [(img.width // TILE, img.height // TILE) for img, _, _ in res]
    places, rows = pack(sizes, cols)
    if cols * rows > int(spec["max_tiles"]):
        raise ValueError(f"{spec['name']}: {cols * rows} tiles exceed the gid budget of {spec['max_tiles']}")
    firstgid = int(spec["firstgid"])
    sheet = Image.new("RGBA", (cols * TILE, rows * TILE))
    out = {"name": spec["name"], "description": spec.get("description", "").strip(), "image": spec["game_image"],
           "tileWidth": TILE, "tileHeight": TILE, "size": {"x": cols, "y": rows}, "firstgid": firstgid, "objects": {}}
    atlas_frames, atlas_imgs, warnings = {}, [], []
    color = spec.get("minimap_color", "#5a5650")
    for (name, model, facing, h, cond), (img, b, door), (c0, r0) in zip(jobs, res, places):
        warnings += b["warnings"]
        if b.get("legacy_fallback"):
            print(f"{spec['name']}: {name}: legacy geometry (the new look would change its size)")
        sheet.alpha_composite(img, (c0 * TILE, r0 * TILE))
        w, hh = sizes[names.index(name)]
        tiles = {}
        for cy in range(hh):
            for cx in range(w):
                solid = (cell_solid_cut(b["colliders"], img, cx, cy) if b.get("cut")
                         else cell_solid(b["colliders"], img, cx, cy, b.get("walkable", ())))
                if solid == "orphan":
                    warnings.append(f"{name}: cell {cx},{cy} has art but no footprint below it")
                    solid = None
                col, row = c0 + cx, r0 + cy
                t = {"name": f"{name}-{cx}-{cy}", "gid": firstgid + row * cols + col, "minimapColor": color,
                     "position": {"x": col * TILE, "y": row * TILE}, "size": {"x": TILE, "y": TILE}}
                if solid is not None:
                    t["solid"] = solid
                tiles[f"{spec['name']}-{col}-{row}"] = t
        entry = model.get("entry", "enter")
        obj = {"description": model.get("description", ""), "position": {"x": c0, "y": r0}, "size": {"x": w, "y": hh},
               "facing": facing, "height": h, "condition": cond, "entry": entry if door else "facade",
               "footprint": [{"x": x, "y": y, "width": ww, "height": hh2} for x, y, ww, hh2 in b["colliders"]],
               "door": None, "tiles": tiles}
        if door:
            if b.get("cut") and cell_solid_cut(b["colliders"], img, *door["cell"]) is not True:
                warnings.append(f"{name}: the door cell is not wholly inside the shaped footprint")
            if door["spans_two"]:
                warnings.append(f"{name}: the door straddles two cells; move its x")
            obj["door"] = {"cell": door["cell"], "frames": {s: f"{name}-door-{s}" for s in ("closed", "open", "highlight")}}
            for s in ("closed", "open", "highlight"):
                atlas_frames[f"{name}-door-{s}"] = len(atlas_imgs)
                atlas_imgs.append(door[s])
        out["objects"][name] = obj
    # door atlas: one row of 16x16 frames per 32
    acols = 32
    arows = (len(atlas_imgs) + acols - 1) // acols
    atlas = Image.new("RGBA", (acols * TILE, max(arows, 1) * TILE))
    frames = {}
    for fname, k in atlas_frames.items():
        x, y = (k % acols) * TILE, (k // acols) * TILE
        atlas.paste(atlas_imgs[k], (x, y))
        frames[fname] = {"x": x, "y": y, "w": TILE, "h": TILE}
    atlas_json = {"name": spec["name"] + "-doors", "description": f"Door frames for the {spec['name']} sheet: per "
                  "south-facing variant its door cell closed, open and highlighted, for the door interactable.",
                  "image": spec["doors_game_image"], "size": {"w": TILE, "h": TILE}, "frames": frames}
    return out, sheet, atlas_json, atlas, warnings


def write(sheet_path, ship=False, shadows=True):
    base = os.path.dirname(os.path.abspath(sheet_path))
    spec = yaml.safe_load(open(sheet_path))
    js, img, ajs, aimg, warnings = build_sheet(sheet_path, shadows=shadows)
    for w in warnings:
        print("WARNING", w)
    dest = ROOT / "output" / "sheets"
    dest.mkdir(parents=True, exist_ok=True)
    targets = [(dest / f"16x16-{spec['name']}.png", dest / f"{spec['name']}.json",
                dest / f"16x16-{spec['name']}-doors.png", dest / f"{spec['name']}-doors.json")]
    if ship:
        targets.append((os.path.join(base, spec["png"]), os.path.join(base, spec["json"]),
                        os.path.join(base, spec["doors_png"]), os.path.join(base, spec["doors_json"])))
    for png, jsn, dpng, djsn in targets:
        img.save(png)
        open(jsn, "w").write(json.dumps(js, indent=2) + "\n")
        aimg.save(dpng)
        open(djsn, "w").write(json.dumps(ajs, indent=2) + "\n")
        print("wrote", png, "and", os.path.basename(str(jsn)), "+ doors")
    n = len(js["objects"])
    print(f"{spec['name']}: {n} variants, {js['size']['x']}x{js['size']['y']} cells, "
          f"gids {js['firstgid']}-{js['firstgid'] + js['size']['x'] * js['size']['y'] - 1}")
    return js, img, warnings
