"""Mounted-weapon previews with the gunner standing on the turret axis.

  $PY scripts/mounted-weapons/make-previews.py [mounted-<name> ...]   (from the mounted-weapons root, see its README.md for $PY)
  $PY scripts/mounted-weapons/make-previews.py --preview-only [mounted-<name>]   quick look: that gun (default: the
      first) with the player, down and right, in output/preview-only/; no GIFs or lineup

For each model in models/mounted-*.model (or the ones named) writes into output/<name>/preview/:
  turntable-with-player.gif   the gun swept 360 degrees, the player turning with it
  rest-with-player.png        the eight game facings with the player, 6x and 1x
and output/mounted-weapons/lineup.png + lineup-with-player.gif (every gun side by side).
Run `$PY -m spritegen preview models/<name>.model` first for rest.png, model.png and turntable.gif.

The player is the real player model in its mounted pose (frame 0), rendered at the gun's yaw and
pasted with its anchor on the gun's (gun anchor - player anchor = (12, 12)). Draw order is the game's: gun over
player while the gun points toward the camera or sideways, player over gun once it points away.
Parts in a model's `floor` group (the deck plate the gunner stands on) are rendered as their own
layer and always drawn under the player, so the deck never paints over his boots.
"""
import glob
import math
import os
import subprocess
import sys
import tempfile

import yaml
from multiprocessing import get_context

from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
# The shared engine (spritegen), the palette and player.model live in body-sheets, found from the repo
# root (git, not a fixed number of `..`); ROOT is this tool, which owns the models and output/.
GAME_ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=os.path.dirname(os.path.abspath(__file__)),
                           capture_output=True, text=True, check=True).stdout.strip()
ENGINE = os.path.join(GAME_ROOT, ".claude", "tools", "art", "characters", "body-sheets")
sys.path.insert(0, ENGINE)
from spritegen.build import BG, DIM, INK, _font, _tile  # noqa: E402
from spritegen.model import Model, load_raw  # noqa: E402
from spritegen.render import fit_camera, render_frame, to_rgba  # noqa: E402

YAWS = list(range(-90, 270, 10))
FACINGS = [("down", -90), ("down_right", -45), ("right", 0), ("up_right", 45), ("up", 90),
           ("up_left", 135), ("left", 180), ("down_left", 225)]
GROUND = (58, 66, 50, 255)      # the game's dark grass, so the previews read like the map

_M = {}


def gun_on_top(yaw):
    # down, down_right, right (and their mirrors): gun is on the camera side of the gunner
    return math.sin(math.radians(yaw)) < 0.3


def _render(args):
    which, yaw = args
    m = _M[which]
    if m is None:
        return Image.new("RGBA", _M["gun"].frame, (0, 0, 0, 0)), False
    scale, anchor = fit_camera(m)
    anim = "mounted" if which == "player" else "idle"
    posed = m.posed(anim, "down", 0) if anim in m.anims else m.part_matrices(m.rest_pose())
    ind, over = render_frame(m, posed, yaw, scale, anchor)
    return to_rgba(m, ind), over


def split(gun_path):
    """The model as two temp model files: `floor`-group parts, and everything else (None if empty)."""
    raw = load_raw(gun_path)
    out = []
    for keep in (True, False):
        parts = [p for p in raw["parts"] if (p.get("group") == "floor") == keep]
        if not parts:
            out.append(None)
            continue
        fd, path = tempfile.mkstemp(suffix=".model")
        with os.fdopen(fd, "w") as fh:
            yaml.safe_dump({**raw, "parts": parts}, fh, sort_keys=False)
        out.append(Model(path))
        os.unlink(path)
    return out


def composite(floor, gun, player, yaw, gun_anchor, player_anchor):
    off = (round(gun_anchor[0] - player_anchor[0]), round(gun_anchor[1] - player_anchor[1]))
    out = Image.new("RGBA", gun.size, (0, 0, 0, 0))
    out.alpha_composite(floor)
    lay = Image.new("RGBA", gun.size, (0, 0, 0, 0))
    lay.paste(player, off)
    if gun_on_top(yaw):
        out.alpha_composite(lay)
        out.alpha_composite(gun)
    else:
        out.alpha_composite(gun)
        out.alpha_composite(lay)
    return out


def on_ground(im, z):
    t = Image.new("RGBA", (im.width * z, im.height * z), GROUND)
    t.alpha_composite(im.resize((im.width * z, im.height * z), Image.NEAREST))
    return t


def render_set(gun_path, player_path, yaws):
    whole = Model(gun_path)
    floor, top = split(gun_path)
    _M.update(gun=whole, floor=floor, top=top, player=Model(player_path))
    kinds = ("gun", "floor", "top", "player")
    tasks = [(k, y) for k in kinds for y in yaws]
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    n = len(yaws)
    lay = {k: [r[0] for r in res[i * n:(i + 1) * n]] for i, k in enumerate(kinds)}
    edge = [y for y, r in zip(yaws, res[:n]) if r[1]]
    ga, pa = fit_camera(whole)[1], fit_camera(_M["player"])[1]
    combos = [composite(f, t, p, y, ga, pa) for f, t, p, y in zip(lay["floor"], lay["top"], lay["player"], yaws)]
    return whole, lay["gun"], lay["player"], combos, edge


def gif(frames, path, zoom, ground=True, duration=90):
    tiles = [(on_ground(f, zoom) if ground else _tile(f, zoom)).convert("RGB")
             .convert("P", palette=Image.ADAPTIVE, colors=96) for f in frames]
    tiles[0].save(path, save_all=True, append_images=tiles[1:], duration=duration, loop=0, disposal=2)


def rest_sheet(name, guns, combos, path, z=6):
    fw, fh = guns[0].size
    cols = len(FACINGS)
    W = 16 + cols * (fw * z + 12) + 4
    H = 16 + 28 + 2 * (fh * z + 28) + fh * 2 + 60
    c = Image.new("RGBA", (W, H), BG)
    dr = ImageDraw.Draw(c)
    dr.text((16, 12), f"{name}: eight facings, gun alone / with the gunner ({z}x), then 2x and 1x",
            font=_font(15, True), fill=INK)
    y0 = 44
    for i, (d, _) in enumerate(FACINGS):
        x = 16 + i * (fw * z + 12)
        c.alpha_composite(on_ground(guns[i], z), (x, y0))
        c.alpha_composite(on_ground(combos[i], z), (x, y0 + fh * z + 28))
        dr.text((x, y0 + fh * z + 4), d, font=_font(13), fill=DIM)
    y = y0 + 2 * (fh * z + 28)
    x = 16
    for im in combos:
        c.alpha_composite(on_ground(im, 2), (x, y))
        x += fw * 2 + 6
    for im in combos:
        c.alpha_composite(on_ground(im, 1), (x + 8, y + fh // 2))
        x += fw + 4
    c.save(path)


def preview_only(name):
    """Quick look: the gun with the player, down and right, 4x on ground, in output/preview-only/; no GIFs or lineup."""
    path = os.path.join(ROOT, "models", f"{name}.model") if name else \
        sorted(glob.glob(os.path.join(ROOT, "models", "mounted-*.model")))[0]
    g, _, _, combos, edge = render_set(path, os.path.join(ENGINE, "models", "player.model"), [FACINGS[0][1], FACINGS[2][1]])
    tiles = [on_ground(c, 4) for c in combos]
    c = Image.new("RGBA", (sum(t.width for t in tiles) + 8 * (len(tiles) + 1), tiles[0].height + 16), BG)
    for k, t in enumerate(tiles):
        c.alpha_composite(t, (8 + k * (t.width + 8), 8))
    out = os.path.join(ROOT, "output", "preview-only", f"{g.name}-with-player.png")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    c.save(out)
    print("preview:", out + (f"  EDGE at yaw {sorted(set(edge))}" if edge else ""))


def main(names):
    if "--preview-only" in names:
        return preview_only(next((n for n in names if not n.startswith("--")), None))
    player = os.path.join(ENGINE, "models", "player.model")
    paths = [os.path.join(ROOT, "models", f"{n}.model") for n in names] if names else \
        sorted(glob.glob(os.path.join(ROOT, "models", "mounted-*.model")))
    lineup, lineup_spin = [], []
    for p in paths:
        g, guns, _, combos, edge = render_set(p, player, YAWS)
        pdir = os.path.join(ROOT, "output", g.name, "preview")
        os.makedirs(pdir, exist_ok=True)
        gif(combos, os.path.join(pdir, "turntable-with-player.gif"), 8)
        _, fg, _, fc, fedge = render_set(p, player, [y for _, y in FACINGS])
        rest_sheet(g.name, fg, fc, os.path.join(pdir, "rest-with-player.png"))
        lineup.append((g.name, fg[0], fc[0], fc[2]))
        lineup_spin.append(combos)
        warn = f"  EDGE at yaw {sorted(set(edge + fedge))}" if edge or fedge else ""
        print(f"{g.name}: wrote turntable-with-player.gif, rest-with-player.png{warn}")
    if not names:
        write_lineup(lineup, lineup_spin)


def write_lineup(lineup, spins, z=4):
    fw, fh = lineup[0][1].size
    cols = 4
    rows = (len(lineup) + cols - 1) // cols
    cell_w, cell_h = 2 * fw * z + 16, fh * z + 34
    c = Image.new("RGBA", (16 + cols * (cell_w + 16), 16 + rows * (cell_h + 12)), BG)
    dr = ImageDraw.Draw(c)
    for i, (name, gun, down, right) in enumerate(lineup):
        x, y = 16 + (i % cols) * (cell_w + 16), 16 + (i // cols) * (cell_h + 12)
        c.alpha_composite(on_ground(down, z), (x, y))
        c.alpha_composite(on_ground(right, z), (x + fw * z + 8, y))
        dr.text((x, y + fh * z + 6), name, font=_font(14, True), fill=INK)
    out = os.path.join(ROOT, "output", "mounted-weapons")
    os.makedirs(out, exist_ok=True)
    c.save(os.path.join(out, "lineup.png"))
    z = 3
    frames = []
    for k in range(len(spins[0])):
        f = Image.new("RGBA", (cols * (fw * z + 8) + 8, rows * (fh * z + 8) + 8), BG)
        for i, s in enumerate(spins):
            f.alpha_composite(on_ground(s[k], z), (8 + (i % cols) * (fw * z + 8), 8 + (i // cols) * (fh * z + 8)))
        frames.append(f.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128))
    frames[0].save(os.path.join(out, "lineup-with-player.gif"), save_all=True, append_images=frames[1:],
                   duration=90, loop=0, disposal=2)
    print("wrote output/mounted-weapons/lineup.png, lineup-with-player.gif")


if __name__ == "__main__":
    main(sys.argv[1:])
