"""Game sheets for a sentry: its `right` placement facing, one row per cone step.

  $PY scripts/sentry-weapons/make-sheets.py sentry-<name> [...]   (from the mounted-weapons root, see its README.md for $PY)

Run `$PY -m spritegen build models/<name>.model` first: this only re-cuts its sheets, no render.
For each sentry writes output/<name>/game/ in the mounted guns' layout (scripts/mounted-weapons/):
  56x56-idle-sheet.png + idle.json   the 7 traverse frames in one strip: idle_cone_<s>_0
  56x56-fire-sheet.png + fire.json   one row per cone step, one column per flash frame: fire_cone_<s>_<k>
                                     (the build's fire_right_<k * 7 + s>)

Row `cone_<s>` is the gun swung `-45 + 15*s` degrees on the tripod, frame 3 straight ahead. The game
reads the rows as the gun's `facings` (MountedWeaponRegistry.ts, a RIGHT `_directionFacing`), each at
the screen angle the 35-degree camera foreshortens its yaw to: atan(sin 35 * tan yaw), up-screen
for positive yaw. A placement facing left mirrors them; up and down placements aren't cut.
"""
import json
import math
import os
import shutil
import sys

import yaml
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FACING = "right"


def screen_angle(yaw):
    return -math.degrees(math.atan(math.sin(math.radians(35)) * math.tan(math.radians(yaw))))


def sheet_json(anim, size, fw, fh, rows, frames, fps, loop):
    """One line per row, `frames` columns."""
    cells = [f'    "{anim}_{row}_{k}": {{ "frame": {{ "x": {k * fw}, "y": {i * fh}, "w": {fw}, "h": {fh} }} }}'
             for i, row in enumerate(rows) for k in range(frames)]
    anims = [f'    "{anim}_{row}": [{", ".join(json.dumps(f"{anim}_{row}_{k}") for k in range(frames))}]'
             for row in rows]
    lines = ["{", '  "frames": {', ",\n".join(cells), "  },", '  "animations": {', ",\n".join(anims), "  },",
             '  "meta": {', f'    "image": "56x56-{anim}-sheet.png",', f'    "size": {{ "w": {size[0]}, "h": {size[1]} }},',
             '    "scale": 1,', f'    "fps": {fps},', f'    "loop": {json.dumps(loop)}', "  }", "}"]
    return "\n".join(lines) + "\n"


def cut(name, anim):
    src = os.path.join(ROOT, "output", name, f"56x56-{anim}-sheet")
    data = json.load(open(src + ".json"))
    sheet = Image.open(src + ".png").convert("RGBA")
    frames = [data["frames"][f]["frame"] for f in data["animations"][f"{anim}_{FACING}"]]
    return [sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])) for r in frames], data["meta"]


def make(name):
    sentry = yaml.safe_load(open(os.path.join(ROOT, "models", f"{name}.model")))["sentry"]
    traverse, _ = cut(name, "traverse")
    fire, fire_meta = cut(name, "fire")
    n = len(traverse)
    nflash = len(fire) // n
    yaws = [-sentry["cone"] + sentry["step"] * s for s in range(n)]
    rows = [f"cone_{s}" for s in range(n)]
    fw, fh = traverse[0].size
    out = os.path.join(ROOT, "output", name, "game")
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    idle = Image.new("RGBA", (fw * n, fh), (0, 0, 0, 0))
    for s, im in enumerate(traverse):
        idle.paste(im, (s * fw, 0))
    sheet = Image.new("RGBA", (fw * nflash, fh * n), (0, 0, 0, 0))
    for i, im in enumerate(fire):
        sheet.paste(im, ((i // n) * fw, (i % n) * fh))
    idle.save(os.path.join(out, "56x56-idle-sheet.png"))
    sheet.save(os.path.join(out, "56x56-fire-sheet.png"))
    with open(os.path.join(out, "idle.json"), "w") as fh_:
        fh_.write(sheet_json("idle", idle.size, fw, fh, rows, 1, 1, True))
    with open(os.path.join(out, "fire.json"), "w") as fh_:
        fh_.write(sheet_json("fire", sheet.size, fw, fh, rows, nflash, fire_meta.get("fps", 30), False))
    facings = ", ".join(f"{row}: {screen_angle(y) + 0.0:.1f}" for row, y in zip(rows, yaws))
    print(f"{name}: wrote {os.path.relpath(out, ROOT)}  screen angles {facings}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("name the sentries: sentry-<name> ...")
    for arg in sys.argv[1:]:
        make(arg)
