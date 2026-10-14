"""python3 -m bldgen render <model.building.yaml>...   one model: every facing and height + preview
python3 -m bldgen mockups [models/<family>]          the family sheets -> output/mockups/<family>/
python3 -m bldgen mockups-all [--out DIR]               every model folder's sheets -> <DIR>/<family>/ (+ failures.log)
python3 -m bldgen mockups-contact --before D --after D  every model, before | after, contact sheets -> <after>/contact-*
python3 -m bldgen overlays                           every overlay on the test house -> output/mockups/overlays/
python3 -m bldgen sheet sheets/<name>.sheet.yaml [--ship]   pack a game sheet + door atlas (output/sheets/)
"""
import argparse
import contextlib
import copy
import io
import json
import multiprocessing
import time
from pathlib import Path

from PIL import Image, ImageDraw

from . import flags
from . import mockup as mk
from .model import ROOT, TILE, build, load_model, load_palette
from .render import render

OUT = ROOT / "output"


SETTINGS = {"shadows": True}   # set once from the command line (--shadow-enabled)


CONDITIONS = ["intact", "abandoned-1", "abandoned-2", "damaged", "burnt", "collapsed"]
# opt-in conditions: on `render --condition`, and in a family's conditions-3x.png only when one of its
# models lists them in `mockup_conditions`
EXTRA_CONDITIONS = ["fortified-1", "fortified-2", "mossy-1", "mossy-2"]


WARN_SINK = None   # mockups-all: a list of (model name, text) collected instead of printed


def render_one(model, palette, facing="S", height=None, condition=None):
    b = build(model, facing, height, condition)
    for w in b["warnings"]:
        if WARN_SINK is not None:
            WARN_SINK.append((model["name"], str(w)))
        else:
            print("WARNING", w)
    img, _ = render(b["scene"], b["decals"], *b["size"], palette["materials"], palette, model["seed"],
                    shadows=SETTINGS["shadows"])
    return img, b


def cmd_preview_only(jobs):
    """Quick look: each (model, facing, height, condition) on a patch of grass at 2x in
    output/preview-only/<name>.png; no sheets, JSON or mockup tables."""
    pal = load_palette()
    for name, m, facing, height, cond in jobs:
        img, _ = render_one(m, pal, facing, height, cond)
        mk.save(mk.zoom(mk.scene_tile(img), 2), OUT / "preview-only" / f"{name}.png")


def cmd_render(paths, condition=None):
    pal = load_palette()
    for path in paths:
        m = load_model(path)
        if condition:
            m["condition"] = condition
            m["name"] = f"{m['name']}-{condition}"
        d = OUT / m["name"]
        d.mkdir(parents=True, exist_ok=True)
        rows, titles = [], []
        for h in m["heights"]:
            row = []
            for f in m["facings"]:
                img, b = render_one(m, pal, f, h)
                stem = f"{m['name']}-{f}-h{h}"
                img.save(d / f"{stem}.png")
                (d / f"{stem}.json").write_text(json.dumps({
                    "name": stem, "facing": f, "height": h, "cells": [img.width // TILE, img.height // TILE],
                    "footprint": list(b["footprint_tiles"]), "collider_px": list(b["collider"]),
                    "colliders_px": [list(c) for c in b["colliders"]],
                    "entry": m.get("entry")}, indent=2))
                row.append(mk.label(mk.scene_tile(img), f"{f}  {b['footprint_tiles'][0]}x{b['footprint_tiles'][1]}", 3))
            rows.append(row)
            titles.append(f"h{h}")
        sheet = mk.table(rows, m["facings"], titles)
        s_img, s_b = render_one(m, pal, "S", m["heights"][0])
        grid = mk.grid_overlay(s_img, s_b["collider"], 6, s_b["colliders"])
        out = Image.new("RGBA", (max(sheet.width, grid.width + 16), sheet.height + grid.height + 24), mk.BG)
        out.alpha_composite(sheet, (0, 0))
        out.alpha_composite(grid, (8, sheet.height + 16))
        mk.save(out, d / "preview.png")


def family(folder):
    models = [load_model(p) for p in Path(folder).glob("*.building.yaml")]
    return sorted(models, key=lambda m: (m["footprint"][0] * m["footprint"][1], m["name"]))


def short(m):
    return m["name"].split("-", 1)[-1]


def cmd_mockups(folder, out=None, models=None, guard=None):
    """The family sheets for one folder of models, into output/mockups/<folder name>/ (or <out>/<folder name>/).
    `models` replaces the folder scan; `guard(step)` is a context manager per sheet (mockups-all logs and continues)."""
    pal = load_palette()
    models = family(folder) if models is None else models
    dest = (Path(out) if out else OUT / "mockups") / Path(folder).name
    g = guard or (lambda step: contextlib.nullcontext())

    # 1. overview: the family left to right, south facing, default height, 3x and 1x
    with g("overview"):
        imgs = [(m, *render_one(m, pal)) for m in models]
        row3 = [mk.label(mk.scene_tile(img, seed=i), f"{short(m)}  {m['footprint'][0]}x{m['footprint'][1]} h{b['height']}", 3)
                for i, (m, img, b) in enumerate(imgs)]
        row1 = [mk.label(mk.scene_tile(img, seed=i), "1x", 1) for i, (m, img, b) in enumerate(imgs)]
        mk.save(mk.table([row3, row1], [""] * len(imgs), ["3x", "1x"]), dest / "overview-3x.png")

    # 2. facings: every model S/E/W/N at its default height
    with g("facings"):
        rows = [[mk.label(mk.scene_tile(render_one(m, pal, f)[0]), f, 3) for f in "SEWN"] for m in models]
        mk.save(mk.table(rows, ["S (door)", "E", "W", "N"], [short(m) for m in models]), dest / "facings-3x.png")

    # 3. heights: every model at h1, h2, h3 (south facing; a block's `h` follows the model height)
    with g("heights"):
        rows = [[mk.label(mk.scene_tile(render_one(m, pal, "S", h)[0]), f"h{h}", 3) for h in (1, 2, 3)] for m in models]
        mk.save(mk.table(rows, ["h1", "h2", "h3"], [short(m) for m in models]), dest / "heights-3x.png")

    # 4. materials: the family's middle model in every wall material
    with g("materials"):
        base = models[len(models) // 2]
        walls = [k for k, v in pal["materials"].items() if v.get("pattern") and not k.startswith("door") and not v.get("prop")]
        cells = []
        for wm in walls:
            mm = copy.deepcopy(base)
            mm["materials"]["wall"] = wm
            cells.append(mk.label(mk.scene_tile(render_one(mm, pal)[0], people=False), wm, 3))
        half = (len(cells) + 1) // 2
        rows = [cells[:half], cells[half:] + [None] * (2 * half - len(cells))]
        mk.save(mk.table(rows, [""] * half, [short(base), ""]), dest / "materials-3x.png")

    # 5. grid: each model south facing with tiles, colliders and walk-behind band
    with g("grid"):
        grids = [mk.grid_overlay(img, b["collider"], 4, b["colliders"]) for m, img, b in imgs]
        mk.save(mk.table([grids], [short(m) for m in models], ["4x"]), dest / "grid-4x.png")

    # 6. conditions: every model in every condition variant (south facing)
    with g("conditions"):
        conds = CONDITIONS + [c for c in EXTRA_CONDITIONS if any(c in m.get("mockup_conditions", []) for m in models)]
        rows = [[mk.label(mk.scene_tile(render_one(m, pal, "S", None, c)[0], people=False), c, 3) for c in conds]
                for m in models]
        mk.save(mk.table(rows, conds, [short(m) for m in models]), dest / "conditions-3x.png")

    # 7. street: the family on a block, mixed facings and heights, players for scale
    with g("street"):
        street(models, pal, dest)


def _family_job(args):
    """One family folder for mockups-all (runs in a worker): load, probe, sheets. Returns the log lines."""
    global WARN_SINK
    folder, out = args
    fam = Path(folder).name
    log, models = [], []
    WARN_SINK = []

    def note(kind, model, text):
        log.append((fam, model, kind, " ".join(str(text).split())))

    t0 = time.time()
    pal = load_palette()
    for p in sorted(Path(folder).glob("*.building.yaml")):
        try:
            m = load_model(p)
            render_one(m, pal)
            models.append(m)
        except Exception as e:
            note("ERROR", p.name, f"{type(e).__name__}: {e}")
    models.sort(key=lambda m: (m["footprint"][0] * m["footprint"][1], m["name"]))

    @contextlib.contextmanager
    def guard(step):
        try:
            yield
        except Exception as e:
            note("ERROR", f"[sheet {step}]", f"{type(e).__name__}: {e}")

    if models:
        with contextlib.redirect_stdout(io.StringIO()):
            cmd_mockups(folder, out, models, guard)
    seen = set()
    for name, w in WARN_SINK:
        if (name, w) not in seen:
            seen.add((name, w))
            note("WARNING", name, w)
    return fam, len(models), len(list(Path(folder).glob("*.building.yaml"))), log, time.time() - t0


def cmd_mockups_all(out, jobs):
    """Every models/<family>/ folder through cmd_mockups into <out>/<family>/; failures never abort."""
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    folders = sorted(p for p in (ROOT / "models").iterdir() if p.is_dir())
    t0 = time.time()
    with multiprocessing.get_context("fork").Pool(jobs) as pool:
        results = pool.map(_family_job, [(str(f), str(out)) for f in folders], chunksize=1)
    lines, models, total = [], 0, 0
    for fam, n, nfiles, log, dt in results:
        models += n
        total += nfiles
        for fam_, model, kind, text in log:
            lines.append(f"{fam_}\t{model}\t{kind}\t{text}")
        print(f"{fam}: {n}/{nfiles} models, {dt:.0f}s")
    (out / "failures.log").write_text("family\tmodel\tkind\ttext\n" + "\n".join(lines) + ("\n" if lines else ""))
    errs = sum(1 for l in lines if "\tERROR\t" in l)
    print(f"{models}/{total} models, {len(folders)} families, {errs} failures, {len(lines) - errs} warnings, "
          f"{time.time() - t0:.0f}s wall -> {out}/failures.log")


def _contact_cell(fam, name, before, after, k):
    """before | after pair at k x with the family-model caption above."""
    gap = 4 * k
    cap = f"{fam}-{name}"
    w = max((before.width + after.width) * k + gap, 6 * len(cap) + 2)
    h = max(before.height, after.height)
    img = Image.new("RGBA", (w, h * k + 14), mk.BG)
    ImageDraw.Draw(img).text((1, 1), cap, fill=mk.TEXT)
    img.paste(mk.zoom(before, k), (0, 14 + (h - before.height) * k))
    img.paste(mk.zoom(after, k), (before.width * k + gap, 14 + (h - after.height) * k))
    return img


def _shelf(cells, maxw, gap=6):
    """Cells left to right, wrapped at maxw. Returns (positions, width, height)."""
    pos, x, y, rh, W = [], gap, gap, 0, 0
    for c in cells:
        if x + c.width + gap > maxw and x > gap:
            x, y, rh = gap, y + rh + gap, 0
        pos.append((x, y))
        x += c.width + gap
        W = max(W, x)
        rh = max(rh, c.height)
    return pos, W, y + rh + gap


def cmd_contact(before_dir, after_dir, after_flags, maxpx=4200, maxh=4200):
    """Every model, south facing, default height, intact: flags off | flags on, per family group."""
    dest = Path(after_dir)
    folders = sorted(p for p in (ROOT / "models").iterdir() if p.is_dir())
    shots = {}
    for tag, kw in (("before", {"legacy": True}), ("after", after_flags)):
        flags.configure(**kw)
        pal = load_palette()
        for f in folders:
            for p in sorted(f.glob("*.building.yaml")):
                try:
                    m = load_model(p)
                    img, _ = render_one(m, pal)
                    shots.setdefault((f.name, m["name"], p.stem), {})[tag] = mk.scene_tile(img, people=False, pad=4)
                except Exception as e:
                    print(f"ERROR {f.name}/{p.name} ({tag}): {type(e).__name__}: {e}")
    items = {}
    for (fam, name, stem), d in shots.items():
        if len(d) == 2:
            items.setdefault(fam, []).append((stem.replace(".building", ""), d["before"], d["after"]))

    def cells(fams, k):
        return [_contact_cell(f, n, b, a, k) for f in fams for n, b, a in items[f]]

    groups, cur = [], []
    for f in sorted(items):
        if cur and _shelf(cells(cur + [f], 3), maxpx)[2] > maxh:
            groups.append(cur)
            cur = []
        cur.append(f)
    groups.append(cur)
    for g in groups:
        gname = g[0] if len(g) == 1 else f"{g[0]}..{g[-1]}"
        for k in (1, 3):
            cs = cells(g, k)
            pos, W, H = _shelf(cs, maxpx)
            sheet = Image.new("RGBA", (W, H), mk.BG)
            for c, xy in zip(cs, pos):
                sheet.paste(c, xy)
            mk.save(sheet, dest / f"contact-{gname}-{k}x.png")
    print(f"{sum(len(v) for v in items.values())} models, {len(groups)} groups: " + "; ".join(f"{g[0]}..{g[-1]}" for g in groups))


def street(models, pal, dest):
    """Shelf-pack every model twice (south, then a turned facing at another height) north of and south
    of a sidewalk, a tile of grass between buildings, players on the sidewalk and in the gaps."""
    W = 30 * TILE
    picks = []
    for i, m in enumerate(models):
        picks.append((m, "S", m["heights"][0]))
        picks.append((m, "EWN"[i % 3], m["heights"][-1]))
    sprites = [render_one(m, pal, f, h) for m, f, h in picks]
    rows, row, x = [], [], TILE
    for img, b in sprites:
        if x + img.width > W - TILE:
            rows.append(row)
            row, x = [], TILE
        row.append((x, img))
        x += img.width + TILE
    rows.append(row)
    heights = [max(im.height for _, im in r) for r in rows]
    walk = 2 * TILE
    H = sum(heights) + TILE * (len(rows) + 1) + walk
    canvas = mk.ground(W, H, "grass", 3)
    mid = len(rows) // 2 + len(rows) % 2
    y = TILE
    items = []
    for ri, r in enumerate(rows):
        if ri == mid:
            canvas.alpha_composite(mk.ground(W, walk, "sidewalk", 4), (0, y - TILE // 2))
            items += [(y + 10, ("p", px, y + 10)) for px in range(3 * TILE, W, 7 * TILE)]
            y += walk
        for x, im in r:
            top = y + heights[ri] - im.height
            items.append((top + im.height, ("b", im, x, top)))
            items.append((top + im.height - 2, ("p", x + im.width + 8, top + im.height - 2)))
        y += heights[ri] + TILE
    for _, it in sorted(items, key=lambda e: e[0]):
        if it[0] == "b":
            canvas.alpha_composite(it[1], (it[2], it[3]))
        else:
            mk.stamp_player(canvas, it[1], it[2])
    mk.save(mk.zoom(canvas, 3), dest / "street-3x.png")
    mk.save(canvas, dest / "street-1x.png")


def cmd_overlays():
    """Every overlay on the test house, one at a time -> output/mockups/overlays/."""
    pal = load_palette()
    base = load_model(ROOT / "models" / "overlays" / "test-house.building.yaml")
    dest = OUT / "mockups" / "overlays"

    def variant(**kw):
        m = copy.deepcopy(base)
        for k, v in kw.items():
            if k == "door":
                m["door"] = {**m["door"], **v}
            else:
                m[k] = v
        return m

    def cell(m, title, facing="S"):
        return mk.label(mk.scene_tile(render_one(m, pal, facing)[0], people=False), title, 3)

    win = lambda st: {"type": "window", "state": st}
    states = ["intact", "broken", "boarded", "shuttered", "empty"]
    # windows: one state per building, a window each side of the door on both storeys
    rows = [[cell(variant(windows={"walls": ["south"], "spacing": 20, "state": st}), st) for st in states]]
    # doors
    rows.append([cell(variant(door={"state": st}), f"door {st}") for st in ("closed", "open", "broken", "boarded")] + [None])
    mk.save(mk.table(rows, [""] * 5, ["windows", "doors"]), dest / "windows-doors-3x.png")

    holes = [{"type": "hole", "size": "small", "x": 8, "z": 6}, {"type": "hole", "size": "medium", "x": 52, "z": 20},
             {"type": "hole", "size": "large", "x": 10, "z": 17}, {"type": "hole", "size": "small", "x": 62, "z": 4}]
    extras = [
        ("holes", variant(features=holes)),
        ("sign + awning", variant(features=[{"type": "sign", "x": 28, "z": 18, "w": 24, "h": 6},
                                            {"type": "awning", "x": 30, "z": 14, "w": 17}])),
        ("moss", variant(features=[{"type": "weather", "kind": "moss"}, {"type": "roof_moss"}])),
        ("grime + rust", variant(features=[{"type": "weather", "kind": "grime"},
                                           {"type": "weather", "kind": "rust_streaks", "u0": 50, "u1": 80}])),
        ("chimney", variant(features=[{"type": "chimney", "x": 60, "y": 24, "h": 8}])),
    ]
    rows = [[cell(m, t) for t, m in extras]]
    porch = variant(blocks=[{"rect": [0, 1, 5, 4]}, {"rect": [1, 0, 4, 1], "kind": "porch", "h": 1}],
                    door={"x": 34 - 16})
    porch["footprint"] = [5, 4]
    lived = variant(windows={"spacing": 20, "state": {"intact": 3, "broken": 1, "boarded": 1, "shuttered": 1}},
                    features=[{"type": "chimney", "x": 60, "y": 24, "h": 8}, {"type": "weather", "kind": "grime"}])
    rows.append([cell(porch, "porch"), cell(lived, "mixed S"), cell(lived, "mixed E", "E"),
                 cell(lived, "mixed N", "N"), None])
    mk.save(mk.table(rows, [""] * 5, ["", ""]), dest / "features-3x.png")

    # cross-cutting layers (README "Layers"): one per building, then the fortified condition
    flat_moss = variant(features=[{"type": "north_moss"}])
    gable = variant(roof={"type": "gable", "ridge": "x", "pitch": 0.6, "overhang": 2},
                    materials={**base["materials"], "roof": "roof_shingle", "trim": "trim_wood"})
    sill_house = variant(windows={"walls": ["south"], "spacing": 20})
    layers = [
        ("paint SOS roof", variant(features=[{"type": "paint", "surface": "roof", "text": "SOS", "scale": 2}])),
        ("paint HELP + arrow", variant(features=[{"type": "paint", "text": "HELP", "x": 3, "z": 20, "drips": True},
                                                 {"type": "paint", "glyph": "arrow_r", "x": 20, "z": 20}])),
        ("blood smear + X", variant(features=[{"type": "smear", "x": 46, "z": 4},
                                              {"type": "paint", "glyph": "x", "scale": 2, "x": 58, "z": 3,
                                               "mat": "layer_blood", "drips": True}])),
    ]
    layers2 = [
        ("drips water", variant(windows={"walls": ["south"], "spacing": 20}, features=[{"type": "drips"}])),
        ("drips rust (sign)", variant(features=[{"type": "sign", "x": 4, "z": 20, "w": 26, "h": 6, "mat": "sign_panel"},
                                                {"type": "drips", "kind": "rust", "under": ["sign"], "length": 12}])),
        ("north moss flat", flat_moss),
        ("north moss gable", {**gable, "features": [{"type": "north_moss"}]}),
        ("north moss gable E", {**gable, "features": [{"type": "north_moss"}]}),
    ]
    layers3 = [
        ("windows scrap", variant(windows={"walls": ["south"], "spacing": 20, "state": "scrap"})),
        ("door barricaded", variant(door={"state": "barricaded"})),
        ("barricade", variant(windows={"walls": ["south"], "spacing": 20, "state": "boarded"},
                              features=[{"type": "barricade"}])),
        ("fortified-1", {**sill_house, "windows": {"spacing": 20}, "condition": "fortified-1"}),
        ("fortified-2", {**sill_house, "windows": {"spacing": 20}, "condition": "fortified-2"}),
    ]
    rows = [[cell(m, t) for t, m in layers] + [None] * (len(layers2) - len(layers)),
            [cell(m, t, "E" if t.endswith(" E") else "S") for t, m in layers2],
            [cell(m, t) for t, m in layers3]]
    mk.save(mk.table(rows, [""] * 5, ["marks", "weather", "fortified"]), dest / "layers-3x.png")


def maptest(js, sheet, doors_json, k=3):
    """Lay a few variants on the ground FROM THE SHEET JSON ALONE, as the game would: the door cell
    left empty and the door atlas' closed frame drawn there, tiles without a baseline under the
    entities, the rest depth-sorted with the players by baseline (TilesetSystem.getDepthBaseline).
    Players stand just behind each building (must be hidden) and just in front (must not be)."""
    import json as _json
    atlas = _json.loads(open(doors_json).read())
    aimg = Image.open(OUT / "sheets" / f"16x16-{atlas['name']}.png").convert("RGBA")
    names = [n for n in js["objects"] if n.endswith("-intact") or n.endswith("-collapsed")]
    pick = [n for n in names if "-s-" in n][:5] + [n for n in names if "-e-" in n][:2]
    W, x, placed, rowh = 30 * 16, 16, [], 0
    for n in pick:
        o = js["objects"][n]
        placed.append((n, x, 16))
        x += (o["size"]["x"] + 1) * 16
        rowh = max(rowh, o["size"]["y"])
    H = (rowh + 3) * 16
    canvas = mk.ground(max(W, x), H, "grass", 7)
    unsorted, sortable = [], []
    for n, ox, oy in placed:
        o = js["objects"][n]
        oy = 16 + (rowh - o["size"]["y"]) * 16
        door = tuple(o["door"]["cell"]) if o.get("door") else None
        for t in o["tiles"].values():
            cx = (t["position"]["x"] // 16) - o["position"]["x"]
            cy = (t["position"]["y"] // 16) - o["position"]["y"]
            wx, wy = ox + cx * 16, oy + cy * 16
            if door == (cx, cy):
                f = atlas["frames"][o["door"]["frames"]["closed"]]
                crop = aimg.crop((f["x"], f["y"], f["x"] + 16, f["y"] + 16))
                unsorted.append((crop, wx, wy))
                continue
            crop = sheet.crop((t["position"]["x"], t["position"]["y"], t["position"]["x"] + 16, t["position"]["y"] + 16))
            sol = t.get("solid")
            if isinstance(sol, dict) and sol["y"] > 0:
                sortable.append((wy + sol["y"] + sol["height"], "t", crop, wx, wy))
            else:
                unsorted.append((crop, wx, wy))
        top = oy + min(b["y"] for b in o["footprint"])
        bottom = oy + max(b["y"] + b["height"] for b in o["footprint"])
        sortable.append((top - 2, "p", None, ox + 10, top - 2))           # behind: just north of the footprint
        sortable.append((bottom + 6, "p", None, ox + 6, bottom + 6))      # in front
    for crop, wx, wy in unsorted:
        canvas.alpha_composite(crop, (wx, wy))
    for _, kind, crop, wx, wy in sorted(sortable, key=lambda e: e[0]):
        if kind == "t":
            canvas.alpha_composite(crop, (wx, wy))
        else:
            mk.stamp_player(canvas, wx, wy)
    mk.save(mk.zoom(canvas, k), OUT / "sheets" / f"{js['name']}-maptest-3x.png")


def cmd_sheet(paths, ship):
    """Pack sheets; check every object reassembles from its tiles; write a collider preview."""
    from PIL import ImageDraw
    from .sheet import write
    for path in paths:
        js, img, warnings = write(path, ship=ship, shadows=SETTINGS["shadows"])
        # preview: the sheet at 2x, footprint cells tinted red, walk-behind cells blue (with their box)
        k = 2
        z = mk.zoom(img, k)
        bg = Image.new("RGBA", z.size, mk.BG)
        bg.alpha_composite(z)
        d = ImageDraw.Draw(bg, "RGBA")
        bad = 0
        for name, obj in js["objects"].items():
            for t in obj["tiles"].values():
                x, y = t["position"]["x"] * k, t["position"]["y"] * k
                sol = t.get("solid")
                if sol is True:
                    d.rectangle([x, y, x + 16 * k - 1, y + 16 * k - 1], fill=(230, 60, 60, 45))
                elif isinstance(sol, dict):
                    d.rectangle([x, y, x + 16 * k - 1, y + 16 * k - 1], fill=(80, 140, 230, 45))
                    if sol["y"] < 0 or sol["y"] + sol["height"] <= 0:
                        bad += 1
            ox, oy = obj["position"]["x"] * 16 * k, obj["position"]["y"] * 16 * k
            d.rectangle([ox, oy, ox + obj["size"]["x"] * 16 * k - 1, oy + obj["size"]["y"] * 16 * k - 1],
                        outline=(220, 210, 110, 160))
        mk.save(bg, OUT / "sheets" / f"{js['name']}-preview-2x.png")
        maptest(js, img, OUT / "sheets" / f"{js['name']}-doors.json")
        print(f"{js['name']}: {len(warnings)} warnings, {bad} walk-behind boxes above their cell")


def main():
    # accepted before or after the subcommand; SUPPRESS so a subcommand's default can't undo the former
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--shadow-enabled", choices=["true", "false"], default=argparse.SUPPRESS,
                        help="cast shadows on the building and open ground (default true)")
    onoff = dict(nargs="?", const="on", choices=["on", "off"], default=argparse.SUPPRESS)
    common.add_argument("--legacy", action="store_true", default=argparse.SUPPRESS, help="every round-2 behaviour off (the old pixels)")
    common.add_argument("--roof-lip", choices=["inset-wide", "inset-tall", "off"], default=argparse.SUPPRESS,
                        help="inset roof lip (default inset-wide; wins over --roof-cap)")
    common.add_argument("--roof-chamfer", choices=["4", "5", "6", "off"], default=argparse.SUPPRESS,
                        help="wide roof edge chamfer, px (default off)")
    common.add_argument("--ledges", help="storey ledges (default on)", **onoff)
    common.add_argument("--roof-cap", choices=["dark", "off"], default=argparse.SUPPRESS, help="dark overhanging roof cap (default off)")
    common.add_argument("--corner-half", help="half-size footprint corner cuts (default on)", **onoff)
    common.add_argument("--base", choices=["seeded", "off"], default=argparse.SUPPRESS, help="seeded base elements (default seeded)")
    common.add_argument("--round-px", help="round silhouette corner pixels (default on)", **onoff)
    common.add_argument("--brick-varied", help="varied brick (default on)", **onoff)
    common.add_argument("--brick-quoin", help="with varied brick: stone quoins on wall corners (default off)", **onoff)
    common.add_argument("--brick-strength", choices=["soft", "normal", "bold"], default=argparse.SUPPRESS, help="varied brick tone spread (default normal)")
    common.add_argument("--round2", action="store_true", default=argparse.SUPPRESS, help="the full round-2 preset (adds chamfer and cap)")
    ap = argparse.ArgumentParser(prog="bldgen", parents=[common])
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", parents=[common])
    r.add_argument("models", nargs="+")
    r.add_argument("--condition", choices=CONDITIONS + EXTRA_CONDITIONS, help="render this condition variant (name gets a suffix)")
    r.add_argument("--preview-only", action="store_true", help="quick look: south facing, first height, in output/preview-only/")
    sub.add_parser("overlays", parents=[common])
    sh = sub.add_parser("sheet", parents=[common])
    sh.add_argument("sheets", nargs="+")
    sh.add_argument("--ship", action="store_true", help="also write into content/art-v1 (then wire it into map gen)")
    sh.add_argument("--preview-only", action="store_true",
                    help="quick look: the sheet's first two objects in output/preview-only/; no sheet written")
    mo = sub.add_parser("mockups", parents=[common])
    mo.add_argument("folder", nargs="?", default=str(ROOT / "models" / "box"))
    ma = sub.add_parser("mockups-all", parents=[common])
    ma.add_argument("--out", default=str(OUT / "mockups" / "all"))
    ma.add_argument("--jobs", type=int, default=8, help="parallel families (default 8)")
    mc = sub.add_parser("mockups-contact", parents=[common])
    mc.add_argument("--before", default=str(OUT / "mockups" / "baseline"))
    mc.add_argument("--after", default=str(OUT / "mockups" / "round2"))
    a = ap.parse_args()
    SETTINGS["shadows"] = getattr(a, "shadow_enabled", "true") == "true"
    fl = {k: v for k, v in vars(a).items() if k in flags.FLAGS or k in ("round2", "legacy")}
    for k, v in fl.items():
        if v in ("on", "off") and k in flags.FLAGS:
            fl[k] = v == "on"
    if "roof_chamfer" in fl and fl["roof_chamfer"] != "off":
        fl["roof_chamfer"] = int(fl["roof_chamfer"])
    flags.configure(**fl)
    if getattr(a, "preview_only", False) and a.cmd == "render":
        jobs = []
        for path in a.models:
            m = load_model(path)
            jobs.append((f"{m['name']}-s-h{m['heights'][0]}-{a.condition or 'intact'}", m, "S", m["heights"][0], a.condition))
        cmd_preview_only(jobs)
    elif getattr(a, "preview_only", False) and a.cmd == "sheet":
        from .sheet import expand
        import yaml
        jobs = []
        for path in a.sheets:
            jobs += expand(yaml.safe_load(open(path)), str(Path(path).resolve().parent))[:2]
        cmd_preview_only(jobs)
    elif a.cmd == "render":
        cmd_render(a.models, a.condition)
    elif a.cmd == "overlays":
        cmd_overlays()
    elif a.cmd == "sheet":
        cmd_sheet(a.sheets, a.ship)
    elif a.cmd == "mockups-all":
        cmd_mockups_all(a.out, a.jobs)
    elif a.cmd == "mockups-contact":
        cmd_contact(a.before, a.after, {k: v for k, v in fl.items() if k != "legacy"})
    else:
        cmd_mockups(a.folder)
