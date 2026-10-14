"""Command line: render one object, build a sheet, or mock a forest from built sheets."""
import argparse
import glob
import os
import sys
import time

from .model import GAME_ROOT, REPO, Object
from .render import render_object
from . import preview as pv


def out_dir(*parts):
    d = os.path.join(REPO, "output", *parts)
    os.makedirs(d, exist_ok=True)
    return d


def preview_only(paths, yaw=None, supersample=None):
    """Quick look: each object at one view, 3x on grass, in output/preview-only/<name>.png; nothing else written."""
    d = out_dir("preview-only")
    for path in paths:
        obj = Object(path)
        if supersample:
            obj.rnd["supersample"] = supersample
        img, warns = render_object(obj, yaw if yaw is not None else obj.views[0])
        out = os.path.join(d, f"{obj.name}.png")
        pv.zoom(pv.on_ground(img, pv.GROUNDS["grass"]), 3).save(out)
        for w in warns:
            print("WARNING:", w)
        print("preview:", out)


def cmd_render(a):
    if a.preview_only:
        return preview_only(a.objects, a.yaw, a.supersample)
    for path in a.objects:
        t = time.time()
        obj = Object(path)
        if a.supersample:
            obj.rnd["supersample"] = a.supersample
        yaws = [a.yaw] if a.yaw is not None else obj.views
        d = out_dir(obj.name)
        for yaw in yaws:
            img, warns = render_object(obj, yaw)
            suffix = "" if len(yaws) == 1 else f"@{int(yaw)}"
            img.save(os.path.join(d, f"{obj.name}{suffix}.png"))
            pv.object_preview(obj, img, obj.foot_boxes()).save(os.path.join(d, f"preview{suffix}.png"))
            for w in warns:
                print("WARNING:", w)
        print(f"{obj.name}: {obj.cells[0]}x{obj.cells[1]} cells, {len(obj.instances)} instance(s), "
              f"{sum(len(i.parts) for i in obj.instances)} parts, {time.time() - t:.1f}s -> {d}/preview.png")


def cmd_sheet(a):
    if a.preview_only:
        import yaml
        paths = []
        for path in a.sheets:  # the first two objects of each sheet; the sheet PNG / JSON are not written
            with open(path) as fh:
                entries = yaml.safe_load(fh)["objects"][:2]
            paths += [os.path.join(os.path.dirname(os.path.abspath(path)), e["model"]) for e in entries]
        return preview_only(paths)
    from .sheet import write_sheet
    bad = False
    for path in a.sheets:
        t = time.time()
        data, png, js, images, warnings, *_ = write_sheet(path, a.workers)
        for w in warnings:
            print("WARNING:", w)
            bad = True
        d = out_dir("sheets")
        name = os.path.basename(path).split(".")[0]
        if "frames" in data:
            what = f"{len(data['frames'])} frames (atlas)"
        else:
            n = data["size"]["x"] * data["size"]["y"]
            what = f"{len(images)} objects, {n} tiles (gids {data['firstgid']}-{data['firstgid'] + n - 1})"
        pv.contact_sheet(list(images.items())).save(os.path.join(d, f"{name}.png"))
        print(f"{name}: {what}, {time.time() - t:.0f}s\n  {png}\n  {js}\n  preview: {d}/{name}.png")
    if bad:
        sys.exit(1)


def cmd_forest(a):
    """Lay out a mock forest edge from every built sheet: rows of clusters at the back, single
    trees and dead trees in front, player markers behind and in front of objects."""
    from .sheet import load_game_sheet
    import yaml
    objs, tiles = {}, {}
    for path in a.sheets:
        with open(path) as fh:
            spec = yaml.safe_load(fh)
        o, t = load_game_sheet(os.path.join(GAME_ROOT, spec["json"]), os.path.join(GAME_ROOT, spec["png"]))
        objs.update(o)
        tiles.update(t)
    # trios (a cluster with one slot open) tile band behind band like the clusters
    is_cluster = lambda n: "cluster" in n or "-trio-" in n
    clusters = sorted(n for n in objs if is_cluster(n))
    singles = sorted(n for n in objs if not is_cluster(n))
    cols = a.width
    placements = []
    used = set()

    def free(name, c, r):
        w, h = objs[name]["size"]
        if c < 0 or r < 0 or c + w > cols:
            return False
        return not any((c + i, r + j) in used for i in range(w) for j in range(h))

    def put(name, c, r):
        w, h = objs[name]["size"]
        for i in range(w):
            for j in range(h):
                used.add((c + i, r + j))
        placements.append((objs[name], c, r))

    # back: three staggered bands of clusters, each band's canopy filling the gap in front of the last
    r = 0
    k = 0
    for band in range(3):
        c = band % 2
        tallest = 0
        while c + 2 <= cols and clusters:
            name = clusters[k % len(clusters)]
            k += 1
            if free(name, c, r):
                put(name, c, r)
                tallest = max(tallest, objs[name]["size"][1])
            c += 2
        r += tallest          # the next band's crown row fills the ground in front of these trunks
    # front: a sparse row of single objects
    r += 3
    c = 0
    i = 0
    rows_used = 0
    while singles and i < len(singles) * 2 and rows_used < 4:
        name = singles[i % len(singles)]
        w, h = objs[name]["size"]
        if c + w > cols:
            c = 0
            r += 5
            rows_used += 1
            continue
        if free(name, c, r + (5 - h)):
            put(name, c, r + (5 - h))
        c += w + 1
        i += 1
    rows = max(cr[1] for cr in used) + 2
    ground, sprites = pv.forest_scene(placements, tiles, (cols, rows))
    markers = []
    for obj, c0, r0 in placements[::3]:
        w, h = obj["size"]
        for b in obj["footprint"][:1]:
            x = c0 * 16 + b["x"] + b["width"] / 2
            markers.append((x, r0 * 16 + b["y"] - 1))                 # just north of the collider: behind
            markers.append((x + 6, r0 * 16 + b["y"] + b["height"] + 3))   # just south of it: in front
    img = pv.draw_scene(ground, sprites, markers)
    d = out_dir(a.out)
    img.save(os.path.join(d, "forest-1x.png"))
    pv.zoom(img, a.zoom).save(os.path.join(d, "forest.png"))
    print(f"{len(placements)} objects on a {cols}x{rows} map -> {d}/forest.png")


def main(argv=None):
    p = argparse.ArgumentParser(prog="objgen")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", help="render object file(s) and write output/<name>/preview.png")
    r.add_argument("objects", nargs="+")
    r.add_argument("--yaw", type=float, help="one view angle in degrees (default: the file's `views`)")
    r.add_argument("--supersample", type=int, help="override render.supersample (3 for quick drafts)")
    r.add_argument("--preview-only", action="store_true",
                   help="quick look: one view, 3x on grass, in output/preview-only/<name>.png")
    r.set_defaults(fn=cmd_render)
    s = sub.add_parser("sheet", help="render a sheet's objects and write the game PNG + JSON")
    s.add_argument("sheets", nargs="+")
    s.add_argument("--workers", type=int)
    s.add_argument("--preview-only", action="store_true",
                   help="quick look: the sheet's first two objects in output/preview-only/; no PNG / JSON written")
    s.set_defaults(fn=cmd_sheet)
    f = sub.add_parser("forest", help="mock a forest from built sheets -> output/forest/forest.png")
    f.add_argument("sheets", nargs="*")
    f.add_argument("--width", type=int, default=20)
    f.add_argument("--zoom", type=int, default=3)
    f.add_argument("--out", default="forest", help="folder under output/ (default forest)")
    f.set_defaults(fn=cmd_forest)
    a = p.parse_args(argv)
    if a.cmd == "forest" and not a.sheets:
        a.sheets = sorted(glob.glob(os.path.join(REPO, "sheets", "*.sheet.yaml")))
    a.fn(a)
