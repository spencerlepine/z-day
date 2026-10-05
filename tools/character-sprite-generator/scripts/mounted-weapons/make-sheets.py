"""Game sheets for the mounted guns: twelve facings, the deck as its own floor sprite.

  .venv/bin/python scripts/mounted-weapons/make-sheets.py [mounted-<name> ...]   (from the generator root)

For each model (default: every models/mounted-*.model except the 50cal, whose sheets came from
its own one-off) writes output/<name>/game/:
  56x56-idle-sheet.png + idle.json   7 rows in one strip: idle_<row>_0
  56x56-fire-sheet.png + fire.json   the same 7 frames as fire_<row>_0 - no muzzle flash yet,
                                     the guns are stationary art only
  floor.png                          the `floor` group (the deck the gunner stands on), drawn by
                                     the game on the ground layer, under the gunner
The gun sheets leave the floor group out, so the deck never paints over the gunner's boots.

Rows match the 50cal's `facings` in MountedWeaponRegistry.ts: the 35-degree camera foreshortens
north-south, so screen 30 is yaw 45 and screen 60 is yaw atan(tan 60 / sin 35) = 71.7.
"""
import importlib.util
import json
import math
import os
import shutil
import sys
from multiprocessing import get_context

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("make_previews", os.path.join(HERE, "make-previews.py"))
mp = importlib.util.module_from_spec(spec)
sys.modules["make_previews"] = mp
spec.loader.exec_module(mp)

STEEP = math.degrees(math.atan(math.tan(math.radians(60)) / math.sin(math.radians(35))))
ROWS = [("down", -90), ("down_down_right", -STEEP), ("down_right", -45), ("right", 0),
        ("up_right", 45), ("up_up_right", STEEP), ("up", 90)]


_LAYERS = {}


def _render(task):
    which, yaw = task
    return render(_LAYERS[which], yaw)


def render(model, yaw):
    from spritegen.render import fit_camera, render_frame, to_rgba
    scale, anchor = fit_camera(model)
    posed = model.posed("idle", "down", 0) if "idle" in model.anims else model.part_matrices(model.rest_pose())
    ind, over = render_frame(model, posed, yaw, scale, anchor)
    return to_rgba(model, ind), over


def sheet_json(anim, size, fw, fh, columns, fps, loop):
    lines = ["{", '  "frames": {']
    names = []
    for i, (row, _) in enumerate(ROWS):
        n = f"{anim}_{row}_0"
        names.append((row, n))
        x, y = (i % columns) * fw, (i // columns) * fh
        sep = "," if i < len(ROWS) - 1 else ""
        lines.append(f'    "{n}": {{ "frame": {{ "x": {x}, "y": {y}, "w": {fw}, "h": {fh} }} }}{sep}')
    lines += ["  },", '  "animations": {']
    for i, (row, n) in enumerate(names):
        sep = "," if i < len(names) - 1 else ""
        lines.append(f'    "{anim}_{row}": ["{n}"]{sep}')
    lines += ["  },", '  "meta": {',
              f'    "image": "56x56-{anim}-sheet.png",',
              f'    "size": {{ "w": {size[0]}, "h": {size[1]} }},',
              '    "scale": 1,', f'    "fps": {fps},', f'    "loop": {json.dumps(loop)}', "  }", "}"]
    return "\n".join(lines) + "\n"


def make(path):
    floor, top = mp.split(path)
    _LAYERS.update(top=top, floor=floor)
    tasks = [("top", yaw) for _, yaw in ROWS] + ([("floor", -90)] if floor is not None else [])
    with get_context("fork").Pool(len(tasks)) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    frames = [im for im, _ in res[:len(ROWS)]]
    edge = [row for (row, _), (_, over) in zip(ROWS, res) if over]
    fw, fh = frames[0].size
    out = os.path.join(mp.ROOT, "output", top.name, "game")
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    idle = Image.new("RGBA", (fw * len(ROWS), fh), (0, 0, 0, 0))
    fire = Image.new("RGBA", (fw, fh * len(ROWS)), (0, 0, 0, 0))
    for i, im in enumerate(frames):
        idle.paste(im, (i * fw, 0))
        fire.paste(im, (0, i * fh))
    idle.save(os.path.join(out, "56x56-idle-sheet.png"))
    fire.save(os.path.join(out, "56x56-fire-sheet.png"))
    with open(os.path.join(out, "idle.json"), "w") as fh_:
        fh_.write(sheet_json("idle", idle.size, fw, fh, len(ROWS), 1, True))
    with open(os.path.join(out, "fire.json"), "w") as fh_:
        fh_.write(sheet_json("fire", fire.size, fw, fh, 1, 30, False))
    if floor is not None:
        im, over = res[-1]
        im.save(os.path.join(out, "floor.png"))
        if over:
            edge.append("floor")
    warn = f"  EDGE: {', '.join(edge)}" if edge else ""
    print(f"{top.name}: wrote {os.path.relpath(out, mp.ROOT)}{warn}")


def main(names):
    import glob
    paths = [os.path.join(mp.ROOT, "models", f"{n}.model") for n in names] if names else \
        [p for p in sorted(glob.glob(os.path.join(mp.ROOT, "models", "mounted-*.model"))) if "50cal" not in p]
    for p in paths:
        make(p)


if __name__ == "__main__":
    main(sys.argv[1:])
