"""Command line: python -m vfxgen <command> [models/<effect>.model ...] [options]

  build    render effects -> output/<effect>/<W>x<H>-<effect>-sheet.png + <effect>.json + preview/
           (no model given = every models/*.model)
  strip    one effect's frames as a zoomed strip, no sheet written (fast iteration)
  frame    a single frame, zoomed, for close inspection

  build --preview-only [models]   quick look: three frames of variant 0 per effect (default: the first
           model), zoomed, in output/preview-only/<effect>.png; no sheet, JSON or GIF
"""
import argparse
import glob
import os
import sys

from PIL import Image

from .build import _zoom, build, output_dir, render_all, strip_image
from .model import Model, REPO
from .render import render_frame, to_rgba


def cmd_preview_only(paths):
    d = os.path.join(REPO, "output", "preview-only")
    os.makedirs(d, exist_ok=True)
    for p in paths:
        m = Model(p)
        n = m.anim.frames
        z = max(4, 64 // max(m.frame))
        tiles = [_zoom(to_rgba(m, render_frame(m, m.scene(f, 0))[0]), z) for f in sorted({0, n // 3, 2 * n // 3})]
        strip = Image.new("RGBA", (sum(t.width for t in tiles) + 4 * (len(tiles) - 1), tiles[0].height), (0, 0, 0, 0))
        for k, t in enumerate(tiles):
            strip.alpha_composite(t, (k * (t.width + 4), 0))
        out = os.path.join(d, f"{m.name}.png")
        strip.save(out)
        print("preview:", out)


def cmd_build(args):
    if args.preview_only:
        cmd_preview_only(args.models or sorted(glob.glob(os.path.join(REPO, "models", "*.model")))[:1])
        return 0
    paths = args.models or sorted(glob.glob(os.path.join(REPO, "models", "*.model")))
    warned = []
    for p in paths:
        _, warnings = build(p, args.workers, not args.no_preview)
        if warnings:
            warned.append(os.path.basename(p))
    if len(paths) > 1:
        print(f"built {len(paths)} effects" + (f"; warnings in {', '.join(warned)}" if warned else ", no warnings"))
    return 1 if warned else 0


def cmd_strip(args):
    m = Model(args.model)
    frames, overflow, _ = render_all(m, args.workers)
    if not m.rnd["edge_check"] or m.rnd["tile"]:
        overflow = []
    pdir = os.path.join(output_dir(m), "preview")
    os.makedirs(pdir, exist_ok=True)
    p = args.out or os.path.join(pdir, f"{m.name}_strip.png")
    strip_image(m, frames, p, overflow)
    print("wrote", p, "| frames touching the frame edge:", len(overflow))


def cmd_frame(args):
    m = Model(args.model)
    ind, over, seam = render_frame(m, m.scene(args.frame, args.variant))
    p = args.out or os.path.join(output_dir(m), "preview", "frame.png")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    _zoom(to_rgba(m, ind), args.zoom).save(p)
    print("wrote", p, "(touches frame edge)" if over else "", f"(seam mismatch {seam} px)" if seam else "")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="vfxgen", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    b = sub.add_parser("build", help="render sheets + JSON + previews")
    b.add_argument("models", nargs="*", help="default: every models/*.model")
    b.add_argument("--workers", type=int)
    b.add_argument("--no-preview", action="store_true")
    b.add_argument("--preview-only", action="store_true",
                   help="quick look: three frames of variant 0 (default: the first model) in output/preview-only/")

    s = sub.add_parser("strip", help="one effect as a zoomed strip")
    s.add_argument("model")
    s.add_argument("--workers", type=int)
    s.add_argument("-o", "--out")

    f = sub.add_parser("frame", help="one frame, zoomed")
    f.add_argument("model")
    f.add_argument("--frame", type=int, default=0)
    f.add_argument("--variant", type=int, default=0)
    f.add_argument("--zoom", type=int, default=16)
    f.add_argument("-o", "--out")

    args = ap.parse_args(argv)
    if args.cmd == "build":
        sys.exit(cmd_build(args))
    elif args.cmd == "strip":
        cmd_strip(args)
    elif args.cmd == "frame":
        cmd_frame(args)


if __name__ == "__main__":
    main()
