"""Sentry-gun previews: the gun traversing its cone with the gunner standing behind it.

  $PY scripts/sentry-weapons/make-previews.py sentry-<name> [...]   (from the mounted-weapons root, see its README.md for $PY)

A sentry is placed facing one way (down / right / up / left) and only its `top` bone turns, through
the model's `traverse` animation. The gunner stands at `sentry.gunner` (model metres) behind it,
never moves, and turns to the gun's yaw. Writes into output/<name>/preview/:
  traverse-with-player.gif   the four placement facings side by side, the gun sweeping the cone
  rest-with-player.png       facing x traverse frame grid, gun alone and with the gunner, 6x, then 1x
  gunner.json                per facing: where the player frame is pasted on the gun frame (px)
  fire-with-player.gif       (if the model has `fire`) the four facings sweeping the cone, a shot at each step
  fire-with-player.png       per facing: flash frame (rows) x cone step (columns), with the gunner, 4x, then 1x
`fire` is laid out flash-frame-major: frame = flash * <cone steps> + step (see README.md).
Run `$PY -m spritegen build models/<name>.model` for the sheets, rest.png and turntable.gif.

Left is the right facing mirrored, as in game. Draw order: gun over the gunner for down and right
(he is behind it), gunner over the gun for up.
"""
import json
import os
import subprocess
import sys
from multiprocessing import get_context

import numpy as np
import yaml
from PIL import Image, ImageDraw, ImageOps

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
# The shared engine (spritegen), the palette and player.model live in body-sheets, found from the repo
# root (git, not a fixed number of `..`); ROOT is this tool, which owns the models and output/.
GAME_ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=os.path.dirname(os.path.abspath(__file__)),
                           capture_output=True, text=True, check=True).stdout.strip()
ENGINE = os.path.join(GAME_ROOT, ".claude", "tools", "art", "characters", "body-sheets")
sys.path.insert(0, ENGINE)
from spritegen.build import BG, DIM, INK, _font  # noqa: E402
from spritegen.model import Model  # noqa: E402
from spritegen.render import FACING, camera_basis, fit_camera, render_frame, rotz, to_rgba  # noqa: E402

DIRS = ["down", "right", "up"]
GROUND = (58, 66, 50, 255)
_M = {}


def _render(args):
    which, d, f, yaw = args
    m = _M[which]
    scale, anchor = fit_camera(m)
    anim = {"gun": "traverse", "fire": "fire"}.get(which)
    posed = m.posed(anim, d, f) if anim else m.posed("idle", "down", 0)
    ind, over = render_frame(m, posed, yaw, scale, anchor)
    return to_rgba(m, ind), over


def gunner_offset(gun, player, d):
    """Top-left of the player frame on the gun frame, so his feet land on `sentry.gunner`."""
    g = np.array([*gun.raw_sentry["gunner"], 0.0]) * gun.stylize
    w = rotz(FACING[d]) @ g
    _, R, U = camera_basis(gun.cam["elevation"])
    scale, ga = fit_camera(gun)
    _, pa = fit_camera(player)
    return round(ga[0] + (w @ R) * scale - pa[0]), round(ga[1] - (w @ U) * scale - pa[1])


def composite(gun_im, player_im, off, d):
    out = Image.new("RGBA", gun_im.size, (0, 0, 0, 0))
    lay = Image.new("RGBA", gun_im.size, (0, 0, 0, 0))
    lay.paste(player_im, off)
    for im in ((gun_im, lay) if d == "up" else (lay, gun_im)):
        out.alpha_composite(im)
    return out


def on_ground(im, z):
    t = Image.new("RGBA", (im.width * z, im.height * z), GROUND)
    t.alpha_composite(im.resize((im.width * z, im.height * z), Image.NEAREST))
    return t


def render_sentry(path, player_path):
    gun = Model(path)
    gun.raw_sentry = yaml.safe_load(open(path))["sentry"]
    player = Model(player_path)
    _M.update(gun=gun, fire=gun, player=player)
    n = gun.anims["traverse"].frames["right"]
    nf = gun.anims["fire"].frames["right"] if "fire" in gun.anims else 0
    yaws = [-gun.raw_sentry["cone"] + gun.raw_sentry["step"] * f for f in range(n)]
    tasks = [("gun", d, f, FACING[d]) for d in DIRS for f in range(n)] + \
            [("player", d, f, FACING[d] + yaws[f]) for d in DIRS for f in range(n)] + \
            [("fire", d, f, FACING[d]) for d in DIRS for f in range(nf)]
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    k = len(DIRS) * n
    guns = {d: [res[i * n + f][0] for f in range(n)] for i, d in enumerate(DIRS)}
    pls = {d: [res[k + i * n + f][0] for f in range(n)] for i, d in enumerate(DIRS)}
    fires = {d: [res[2 * k + i * nf + f][0] for f in range(nf)] for i, d in enumerate(DIRS)}
    edge = sorted({f"{t[0]}:{t[1]}:{t[2]}" for t, r in zip(tasks, res) if r[1] and t[0] != "player"})
    offs = {d: gunner_offset(gun, player, d) for d in DIRS}
    combos = {d: [composite(guns[d][f], pls[d][f], offs[d], d) for f in range(n)] for d in DIRS}
    # fire frame f is cone step f % n with flash frame f // n; the gunner is the traverse one for that step
    fcombos = {d: [composite(fires[d][f], pls[d][f % n], offs[d], d) for f in range(nf)] for d in DIRS}
    for dd in (guns, combos, fires, fcombos):
        dd["left"] = [ImageOps.mirror(im) for im in dd["right"]]
    fw = gun.frame[0]
    offs["left"] = (fw - offs["right"][0] - player.frame[0], offs["right"][1])
    return gun, yaws, guns, combos, offs, edge, fires, fcombos


def write(gun, yaws, guns, combos, offs):
    pdir = os.path.join(ROOT, "output", gun.name, "preview")
    os.makedirs(pdir, exist_ok=True)
    order = ["down", "right", "up", "left"]
    n = len(yaws)
    fw, fh = gun.frame

    # traverse GIF: ping-pong through the cone, all four facings side by side
    z = 6
    seq = list(range(n)) + list(range(n - 2, 0, -1))
    frames = []
    for f in seq:
        c = Image.new("RGBA", (len(order) * (fw * z + 8) + 8, fh * z + 16), BG)
        for i, d in enumerate(order):
            c.alpha_composite(on_ground(combos[d][f], z), (8 + i * (fw * z + 8), 8))
        frames.append(c.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128))
    frames[0].save(os.path.join(pdir, "traverse-with-player.gif"), save_all=True,
                   append_images=frames[1:], duration=[260 if f in (0, n - 1) else 120 for f in seq],
                   loop=0, disposal=2)

    # grid: one row per facing, one column per traverse frame
    z = 4
    W = max(120 + n * (fw * z + 8) + 16, 120 + len(order) * (n * (fw + 2) + 12) + 16)
    H = 40 + len(order) * 2 * (fh * z + 8) + len(order) * 24 + fh + 40
    c = Image.new("RGBA", (W, H), BG)
    dr = ImageDraw.Draw(c)
    dr.text((16, 12), f"{gun.name}: placement facing x traverse ({', '.join(f'{y:+d}' for y in yaws)} deg), "
            f"gun alone / with the gunner ({z}x), then 1x", font=_font(15, True), fill=INK)
    y = 40
    for d in order:
        dr.text((16, y + fh * z // 2), d, font=_font(14, True), fill=INK)
        dr.text((16, y + fh * z // 2 + 20), f"gunner at {offs[d]}", font=_font(12), fill=DIM)
        for f in range(n):
            x = 120 + f * (fw * z + 8)
            c.alpha_composite(on_ground(guns[d][f], z), (x, y))
            c.alpha_composite(on_ground(combos[d][f], z), (x, y + fh * z + 8))
        y += 2 * (fh * z + 8) + 24
    x = 120
    for d in order:
        for f in range(n):
            c.alpha_composite(on_ground(combos[d][f], 1), (x, y))
            x += fw + 2
        x += 12
    c.save(os.path.join(pdir, "rest-with-player.png"))

    with open(os.path.join(pdir, "gunner.json"), "w") as fh_:
        json.dump({"note": "top-left of the 32x32 player frame on the gun frame, per placement facing",
                   "cone_yaws": yaws, "player_frame_offset": {d: list(offs[d]) for d in order}}, fh_, indent=2)


def write_fire(gun, yaws, fires, fcombos):
    pdir = os.path.join(ROOT, "output", gun.name, "preview")
    order = ["down", "right", "up", "left"]
    n = len(yaws)
    nf = len(fires["right"])
    k = nf // n                                    # flash frames per cone step
    fw, fh = gun.frame
    fps = gun.anims["fire"].fps

    # GIF: ping-pong through the cone, one shot (k flash frames) per step, then the gun at rest
    z = 6
    steps = list(range(n)) + list(range(n - 2, -1, -1))
    seq = [(s_, j) for s_ in steps for j in range(k)]
    frames, durs = [], []
    for s_, j in seq:
        c = Image.new("RGBA", (len(order) * (fw * z + 8) + 8, fh * z + 16), BG)
        for i, d in enumerate(order):
            c.alpha_composite(on_ground(fcombos[d][j * n + s_], z), (8 + i * (fw * z + 8), 8))
        frames.append(c.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128))
        durs.append(max(int(1000 / fps), 40) if j < k - 1 else 120)
    frames[0].save(os.path.join(pdir, "fire-with-player.gif"), save_all=True,
                   append_images=frames[1:], duration=durs, loop=0, disposal=2)

    # grid: per facing, flash frame rows x cone step columns, with the gunner; then 1x
    z = 4
    W = max(120 + n * (fw * z + 8) + 16, 120 + len(order) * (n * (fw + 2) + 12) + 16)
    H = 40 + len(order) * (k * (fh * z + 8) + 24) + k * (fh + 2) + 40
    c = Image.new("RGBA", (W, H), BG)
    dr = ImageDraw.Draw(c)
    dr.text((16, 12), f"{gun.name}: fire, {k} flash frames (rows) x {n} cone steps (columns, "
            f"{', '.join(f'{y:+d}' for y in yaws)} deg), with the gunner ({z}x), then 1x; frame = flash*{n} + step",
            font=_font(15, True), fill=INK)
    y = 40
    for d in order:
        dr.text((16, y + fh * z // 2), d, font=_font(14, True), fill=INK)
        for j in range(k):
            for s_ in range(n):
                c.alpha_composite(on_ground(fcombos[d][j * n + s_], z), (120 + s_ * (fw * z + 8), y))
            y += fh * z + 8
        y += 24
    for j in range(k):
        x = 120
        for d in order:
            for s_ in range(n):
                c.alpha_composite(on_ground(fcombos[d][j * n + s_], 1), (x, y))
                x += fw + 2
            x += 12
        y += fh + 2
    c.save(os.path.join(pdir, "fire-with-player.png"))


def main(names):
    player = os.path.join(ENGINE, "models", "player.model")
    for name in names:
        gun, yaws, guns, combos, offs, edge, fires, fcombos = render_sentry(
            os.path.join(ROOT, "models", f"{name}.model"), player)
        write(gun, yaws, guns, combos, offs)
        if fires["right"]:
            write_fire(gun, yaws, fires, fcombos)
        warn = f"  EDGE at {edge}" if edge else ""
        print(f"{gun.name}: gunner offsets {offs}; wrote traverse-with-player.gif, rest-with-player.png, gunner.json"
              f"{', fire-with-player.gif/.png' if fires['right'] else ''}{warn}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("name the sentries: sentry-<name> ...")
    main(sys.argv[1:])
