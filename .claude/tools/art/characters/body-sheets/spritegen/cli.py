"""Command line: python -m spritegen <command> models/<name>.model [options]

  build    render every animation -> output/<name>/*.png + *.json + preview/
  preview  rest pose from every direction, the smooth 3D model and a turntable GIF
  strip    one animation as a zoomed strip (fast iteration while animating)
  frame    a single frame, zoomed, for close inspection
"""
import argparse
import os

from PIL import Image, ImageDraw

from .build import (BG, DIM, _font, _tile, build, hires_preview, output_dir, render_all,
                    strip_image, turntable)
from .model import Model
from .render import FACING, fit_camera, render_frame, to_rgba


def cmd_preview(args):
    m = Model(args.model)
    pdir = os.path.join(output_dir(m), "preview")
    os.makedirs(pdir, exist_ok=True)
    scale, anchor = fit_camera(m)
    posed = m.part_matrices(m.rest_pose())
    z = args.zoom
    tiles = []
    for d in m.out["directions"]:
        ind, over = render_frame(m, posed, FACING[d], scale, anchor)
        tiles.append((d, to_rgba(m, ind), over))
    fw, fh = m.frame
    c = Image.new("RGBA", (len(tiles) * (fw * z + 16) + 16 + len(tiles) * (fw * 4 + 14) + 16, fh * z + 56), BG)
    dr = ImageDraw.Draw(c)
    x = 16
    for d, im, over in tiles:
        c.alpha_composite(_tile(im, z), (x, 16))
        dr.text((x, 20 + fh * z), d + ("  (touches frame edge!)" if over else ""), font=_font(13), fill=DIM)
        x += fw * z + 16
    x0 = x
    for d, im, _ in tiles:                       # 3x and 1x: how players will see it
        c.alpha_composite(_tile(im, 3), (x, 16))
        c.alpha_composite(_tile(im, 1), (x, 16 + fh * 3 + 12))
        x += fw * 3 + 8
    dr.text((x0, 16 + fh * 4 + 20), "3x / 1x", font=_font(13), fill=DIM)
    p = os.path.join(pdir, "rest.png")
    c.save(p)
    hires_preview(m, os.path.join(pdir, "model.png"))
    turntable(m, os.path.join(pdir, "turntable.gif"))
    print(f"scale {scale:.2f} px/m anchor ({anchor[0]:.2f}, {anchor[1]:.2f})")
    print("wrote", p, "model.png, turntable.gif")


def cmd_strip(args):
    m = Model(args.model)
    frames, overflow = render_all(m, [args.anim], args.workers)
    pdir = os.path.join(output_dir(m), "preview")
    os.makedirs(pdir, exist_ok=True)
    p = args.out or os.path.join(pdir, f"{args.anim}_strip.png")
    strip_image(m, args.anim, frames, p, args.zoom, overflow)
    print("wrote", p, "| frames touching the frame edge:", len(overflow))


def cmd_frame(args):
    m = Model(args.model)
    scale, anchor = fit_camera(m)
    posed = m.posed(args.anim, args.dir, args.frame) if args.anim else m.part_matrices(m.rest_pose())
    ind, over = render_frame(m, posed, FACING.get(args.dir, None) if args.yaw is None else args.yaw, scale, anchor)
    im = _tile(to_rgba(m, ind), args.zoom)
    p = args.out or os.path.join(output_dir(m), "preview", "frame.png")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p)
    print("wrote", p, "(touches frame edge)" if over else "")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="spritegen", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    b = sub.add_parser("build", help="render all sheets + JSON + previews")
    b.add_argument("model")
    b.add_argument("--anims", help="comma list, default all")
    b.add_argument("--workers", type=int)
    b.add_argument("--no-preview", action="store_true")
    b.add_argument("--dirs", help="comma list: render only these directions, keep the rest from the "
                                  "sheets on disk (e.g. down_right,up_right after enabling eight_directions)")

    p = sub.add_parser("preview", help="rest pose, 3D model and turntable")
    p.add_argument("model")
    p.add_argument("--zoom", type=int, default=8)

    s = sub.add_parser("strip", help="one animation as a zoomed strip")
    s.add_argument("model")
    s.add_argument("anim")
    s.add_argument("--zoom", type=int, default=6)
    s.add_argument("--workers", type=int)
    s.add_argument("-o", "--out")

    f = sub.add_parser("frame", help="one frame, zoomed")
    f.add_argument("model")
    f.add_argument("--anim")
    f.add_argument("--dir", default="right", choices=list(FACING))
    f.add_argument("--frame", type=int, default=0)
    f.add_argument("--yaw", type=float, help="any facing angle in degrees (0 = right, -90 = down)")
    f.add_argument("--zoom", type=int, default=12)
    f.add_argument("-o", "--out")

    args = ap.parse_args(argv)
    if args.cmd == "build":
        build(args.model, args.anims.split(",") if args.anims else None, args.workers, not args.no_preview,
              dirs=args.dirs.split(",") if args.dirs else None)
    elif args.cmd == "preview":
        cmd_preview(args)
    elif args.cmd == "strip":
        cmd_strip(args)
    elif args.cmd == "frame":
        cmd_frame(args)


if __name__ == "__main__":
    main()
