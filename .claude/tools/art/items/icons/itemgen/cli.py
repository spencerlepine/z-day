"""Command line: render items, lay out a contact sheet, or import one item into the game."""
import argparse
import glob
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

from .model import REPO, SIZE, TOOL, Item
from .render import fit_item
from . import preview as pv


def out_dir(*parts):
    d = os.path.join(TOOL, "output", *parts)
    os.makedirs(d, exist_ok=True)
    return d


def all_models():
    return sorted(glob.glob(os.path.join(TOOL, "models", "*", "*.item.yaml")))


def find_model(name):
    hits = [p for p in all_models() if os.path.basename(p) == f"{name}.item.yaml"]
    if len(hits) != 1:
        sys.exit(f"{name}: expected one models/<category>/{name}.item.yaml, found {len(hits)}")
    return hits[0]


def render_one(path):
    """Render one model into output/<name>/. Returns (name, summary line, warnings)."""
    t = time.time()
    item = Item(path)
    tile, ppm, warns = fit_item(item)
    d = out_dir(item.name)
    tile.save(os.path.join(d, f"{item.name}.png"))
    if item.frame == (SIZE, SIZE):
        prev = pv.item_preview(item.name, tile, pv.current_art(item.name))
    else:
        prev = pv.native_preview(item.name, tile, pv.native_art(item.name))
    prev.save(os.path.join(d, "preview.png"))
    return item.name, f"{item.name}: {item.category}, {ppm:.1f} px/m, {time.time() - t:.1f}s -> {d}/preview.png", warns


def cmd_render(a):
    paths = all_models() if a.all else [p if p.endswith(".yaml") else find_model(p) for p in a.items]
    if not paths:
        sys.exit("nothing to render")
    if a.preview_only:
        # Quick look: the sprite alone at 6x in output/preview-only/<item>.png (default: the first model).
        d = out_dir("preview-only")
        for path in paths if a.items else paths[:1]:
            item = Item(path)
            tile, _, warns = fit_item(item)
            out = os.path.join(d, f"{item.name}.png")
            pv.zoom(tile, 6).save(out)
            for w in warns:
                print("WARNING:", w)
            print("preview:", out)
        return
    bad = False
    if len(paths) == 1 or a.workers == 1:
        results = map(render_one, paths)
    else:
        results = ProcessPoolExecutor(a.workers).map(render_one, paths)
    for _, line, warns in results:
        print(line)
        for w in warns:
            print("WARNING:", w)
            bad = True
    if bad:
        sys.exit(1)


def cmd_contact(a):
    paths = [p if p.endswith(".yaml") else find_model(p) for p in a.items] if a.items else all_models()
    index = pv.frame_index()
    entries = []
    for p in paths:
        name = os.path.basename(p).split(".")[0]
        png = os.path.join(TOOL, "output", name, f"{name}.png")
        if not os.path.exists(png):
            print(f"skip {name}: not rendered")
            continue
        entries.append((name, Image.open(png).convert("RGBA"), pv.current_art(name, index)))
    if not entries:
        sys.exit("nothing rendered yet")
    path = os.path.join(out_dir(), a.out)
    pv.contact_sheet(entries).save(path)
    print(f"{len(entries)} items -> {path}")


def cmd_import(a):
    """Write content/art-v2/items/<category>/<item>.png + .json for ONE item (a `projectiles` model:
    content/art-v2/world/shared/projectiles/). Never deletes;
    refuses when the frame name already lives in a different sheet (the old art must go first)."""
    path = find_model(a.item)
    name, line, warns = render_one(path)
    print(line)
    if warns:
        for w in warns:
            print("WARNING:", w)
        sys.exit(f"{name}: not imported, fix the warnings first")
    item = Item(path)
    dst = os.path.join(pv.ART, item.out_dir)
    png, js = os.path.join(dst, f"{name}.png"), os.path.join(dst, f"{name}.json")
    others = [h[0] for h in pv.frame_index().get(name, []) if os.path.abspath(h[0]) != os.path.abspath(js)]
    if others:
        sys.exit(f"{name}: frame already defined in {', '.join(os.path.relpath(o, REPO) for o in others)}; "
                 "remove it there first (import only writes its own two files)")
    if not os.path.isdir(dst):
        sys.exit(f"{name}: no category folder {os.path.relpath(dst, REPO)}")
    if a.dry_run:
        print(f"would write {os.path.relpath(png, REPO)} and {os.path.relpath(js, REPO)}")
        return
    Image.open(os.path.join(TOOL, "output", name, f"{name}.png")).save(png)
    data = {"image": f"/art/{item.out_dir}/{name}.png", "size": {"w": item.frame[0], "h": item.frame[1]},
            "frames": {name: {"x": 0, "y": 0, "w": item.frame[0], "h": item.frame[1]}}}
    with open(js, "w") as fh:
        fh.write(json.dumps(data, indent=2))
    print(f"imported {name}\n  {os.path.relpath(png, REPO)}\n  {os.path.relpath(js, REPO)}")


def main(argv=None):
    p = argparse.ArgumentParser(prog="itemgen")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", help="render item(s) -> output/<item>/<item>.png + preview.png")
    r.add_argument("items", nargs="*", help="item names or .item.yaml paths")
    r.add_argument("--all", action="store_true", help="every model in models/")
    r.add_argument("--workers", type=int, default=os.cpu_count())
    r.add_argument("--preview-only", action="store_true",
                   help="quick look: the sprite alone at 6x in output/preview-only/ (no item named: the first model)")
    r.set_defaults(fn=cmd_render)
    c = sub.add_parser("contact", help="old vs new for rendered items -> output/<out>")
    c.add_argument("items", nargs="*", help="item names (default: every model)")
    c.add_argument("--out", default="contact.png")
    c.set_defaults(fn=cmd_contact)
    i = sub.add_parser("import", help="write ONE item's PNG + JSON into content/art-v2/items/<category>/")
    i.add_argument("item")
    i.add_argument("--dry-run", action="store_true", help="check and print the target files only")
    i.set_defaults(fn=cmd_import)
    a = p.parse_args(argv)
    if a.cmd == "render" and not a.items and not a.all:
        p.error("render: name item(s) or pass --all")
    a.fn(a)
