"""Game sheets for the mounted guns: twelve facings, the deck as its own floor sprite.

  $PY scripts/mounted-weapons/make-sheets.py [mounted-<name> ...]   (from the mounted-weapons root, see its README.md for $PY)

For each model (default: every models/mounted-*.model except the 50cal, whose sheets came from
its own one-off) writes output/<name>/game/:
  56x56-idle-sheet.png + idle.json   7 rows in one strip: idle_<row>_0
  56x56-fire-sheet.png + fire.json   the model's `fire` animation (muzzle flash, smoke puff, ...):
                                     one row per facing, one column per frame, fire_<row>_<n>.
                                     A model without `fire` gets the idle frame as fire_<row>_0
  56x56-manned-sheet.png + manned.json   only for a model with a `manned` animation (the tank's
                                     shut hatch): laid out like idle, manned_<row>_0
Sheet names lead with the model's frame size (56x56 for every gun but the tank turret).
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
    which, yaw, anim, f = task
    return render(_LAYERS[which], yaw, anim, f)


def render(model, yaw, anim="idle", f=0):
    from spritegen.render import fit_camera, render_frame, to_rgba
    scale, anchor = fit_camera(model)
    if anim in model.anims:
        posed = model.posed(anim, "right", f)
    else:
        posed = model.posed("idle", "down", 0) if "idle" in model.anims else model.part_matrices(model.rest_pose())
    ind, over = render_frame(model, posed, yaw, scale, anchor)
    return to_rgba(model, ind), over


def sheet_json(anim, size, fw, fh, columns, fps, loop, frames=1):
    """`frames` == 1: the rows laid out `columns` per line. Otherwise one row per facing."""
    lines = ["{", '  "frames": {']
    names = []
    cells = []
    for i, (row, _) in enumerate(ROWS):
        names.append((row, [f"{anim}_{row}_{k}" for k in range(frames)]))
        for k in range(frames):
            x, y = ((i % columns) * fw, (i // columns) * fh) if frames == 1 else (k * fw, i * fh)
            cells.append(f'    "{anim}_{row}_{k}": {{ "frame": {{ "x": {x}, "y": {y}, "w": {fw}, "h": {fh} }} }}')
    lines.append(",\n".join(cells))
    lines += ["  },", '  "animations": {']
    for i, (row, ns) in enumerate(names):
        sep = "," if i < len(names) - 1 else ""
        lines.append(f'    "{anim}_{row}": [{", ".join(json.dumps(n) for n in ns)}]{sep}')
    lines += ["  },", '  "meta": {',
              f'    "image": "{fw}x{fh}-{anim}-sheet.png",',
              f'    "size": {{ "w": {size[0]}, "h": {size[1]} }},',
              '    "scale": 1,', f'    "fps": {fps},', f'    "loop": {json.dumps(loop)}', "  }", "}"]
    return "\n".join(lines) + "\n"


def make(path):
    floor, top = mp.split(path)
    _LAYERS.update(top=top, floor=floor)
    nfire = top.anims["fire"].frames["right"] if "fire" in top.anims else 0
    manned = "manned" in top.anims
    tasks = [("top", yaw, "idle", 0) for _, yaw in ROWS] + \
            [("top", yaw, "fire", k) for _, yaw in ROWS for k in range(nfire)] + \
            ([("top", yaw, "manned", 0) for _, yaw in ROWS] if manned else []) + \
            ([("floor", -90, "idle", 0)] if floor is not None else [])
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    frames = [im for im, _ in res[:len(ROWS)]]
    fire_frames = [im for im, _ in res[len(ROWS):len(ROWS) * (1 + nfire)]]
    edge = [row for (row, _), (_, over) in zip(ROWS, res) if over]
    edge += sorted({f"fire_{ROWS[i // nfire][0]}" for i, (_, over) in enumerate(res[len(ROWS):len(ROWS) * (1 + nfire)]) if over})
    fw, fh = frames[0].size
    out = os.path.join(mp.ROOT, "output", top.name, "game")
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    idle = Image.new("RGBA", (fw * len(ROWS), fh), (0, 0, 0, 0))
    fire = Image.new("RGBA", (fw * max(nfire, 1), fh * len(ROWS)), (0, 0, 0, 0))
    for i, im in enumerate(frames):
        idle.paste(im, (i * fw, 0))
        if not nfire:
            fire.paste(im, (0, i * fh))
    for j, im in enumerate(fire_frames):
        fire.paste(im, ((j % nfire) * fw, (j // nfire) * fh))
    idle.save(os.path.join(out, f"{fw}x{fh}-idle-sheet.png"))
    fire.save(os.path.join(out, f"{fw}x{fh}-fire-sheet.png"))
    if manned:
        lo = len(ROWS) * (1 + nfire)
        sheet = Image.new("RGBA", idle.size, (0, 0, 0, 0))
        for i, (im, over) in enumerate(res[lo:lo + len(ROWS)]):
            sheet.paste(im, (i * fw, 0))
            if over:
                edge.append(f"manned_{ROWS[i][0]}")
        sheet.save(os.path.join(out, f"{fw}x{fh}-manned-sheet.png"))
        with open(os.path.join(out, "manned.json"), "w") as fh_:
            fh_.write(sheet_json("manned", sheet.size, fw, fh, len(ROWS), 1, True))
    with open(os.path.join(out, "idle.json"), "w") as fh_:
        fh_.write(sheet_json("idle", idle.size, fw, fh, len(ROWS), 1, True))
    with open(os.path.join(out, "fire.json"), "w") as fh_:
        fps = top.anims["fire"].fps if nfire else 30
        fh_.write(sheet_json("fire", fire.size, fw, fh, 1, fps, False, max(nfire, 1)))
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
