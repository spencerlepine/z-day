"""Fire-animation previews for the mounted guns, with the gunner, in the game's draw order.

  $PY scripts/mounted-weapons/make-fire-previews.py mounted-<name> [...]   (from the mounted-weapons root, see its README.md for $PY)

For each model with a `fire` animation writes into output/<name>/preview/:
  fire-with-player.gif   the eight facings side by side, firing in a loop (a few bursts, then a rest)
  fire-with-player.png   facings x fire frames, gun alone / with the gunner, 6x, then 1x
  fire_strip.png         the fire frames for down / right / up, gun alone, 8x (no player in the way)

Convention (see README.md): the flash/smoke parts ride on a bone (usually `flash`) whose rest
`scale` is ~0, so idle, rest.png and the turntable never show them; `fire` grows them with the
bone's `scale` channel. The sheets come from make-sheets.py.
"""
import importlib.util
import os
import sys
from multiprocessing import get_context

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("make_previews", os.path.join(HERE, "make-previews.py"))
mp = importlib.util.module_from_spec(spec)
sys.modules["make_previews"] = mp
spec.loader.exec_module(mp)

from spritegen.render import fit_camera, render_frame, to_rgba  # noqa: E402

_L = {}


def _render(task):
    which, yaw, f = task
    m = _L[which]
    if m is None:
        return Image.new("RGBA", _L["whole"].frame, (0, 0, 0, 0)), False
    scale, anchor = fit_camera(m)
    if which == "player":
        posed = m.posed("mounted", "down", 0)
    elif "fire" in m.anims:
        posed = m.posed("fire", "right", f)
    else:
        posed = m.posed("idle", "down", 0)
    ind, over = render_frame(m, posed, yaw, scale, anchor)
    return to_rgba(m, ind), over


def make(name):
    path = os.path.join(mp.ROOT, "models", f"{name}.model")
    whole = mp.Model(path)
    if "fire" not in whole.anims:
        print(f"{name}: no `fire` animation, skipped")
        return
    n = whole.anims["fire"].frames["right"]
    floor, top = mp.split(path)
    _L.update(whole=whole, floor=floor, top=top, gun=whole, player=mp.Model(os.path.join(mp.ENGINE, "models", "player.model")))
    yaws = [y for _, y in mp.FACINGS]
    tasks = [(k, y, f) for k in ("gun", "top") for y in yaws for f in range(n)] + \
            [("floor", y, 0) for y in yaws] + [("player", y, 0) for y in yaws]
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    F = len(yaws) * n
    gun = [[res[i * n + f][0] for f in range(n)] for i in range(len(yaws))]
    top_ = [[res[F + i * n + f][0] for f in range(n)] for i in range(len(yaws))]
    fl = [res[2 * F + i][0] for i in range(len(yaws))]
    pl = [res[2 * F + len(yaws) + i][0] for i in range(len(yaws))]
    edge = sorted({f"{mp.FACINGS[i // n][0]}:{i % n}" for i, (_, over) in enumerate(res[:F]) if over})
    ga, pa = fit_camera(whole)[1], fit_camera(_L["player"])[1]
    combos = [[mp.composite(fl[i], top_[i][f], pl[i], yaws[i], ga, pa) for f in range(n)] for i in range(len(yaws))]

    pdir = os.path.join(mp.ROOT, "output", whole.name, "preview")
    os.makedirs(pdir, exist_ok=True)
    fw, fh = whole.frame

    # GIF: three bursts of the fire loop, then the idle-looking frame held, all facings side by side
    z = 4
    rest = [mp.composite(fl[i], top_[i][n - 1], pl[i], yaws[i], ga, pa) for i in range(len(yaws))]
    seq = [f for _ in range(3) for f in range(n)] + [None] * 6
    dur = max(int(1000 / whole.anims["fire"].fps), 40)
    frames = []
    for f in seq:
        c = Image.new("RGBA", (len(yaws) * (fw * z + 6) + 6, fh * z + 12), mp.BG)
        for i in range(len(yaws)):
            im = rest[i] if f is None else combos[i][f]
            c.alpha_composite(mp.on_ground(im, z), (6 + i * (fw * z + 6), 6))
        frames.append(c.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128))
    frames[0].save(os.path.join(pdir, "fire-with-player.gif"), save_all=True, append_images=frames[1:],
                   duration=[dur if f is not None else 120 for f in seq], loop=0, disposal=2)

    # PNG grid: one row per facing, gun alone then with the gunner per frame
    z = 6
    W = 140 + n * 2 * (fw * z + 8) + 16
    H = 40 + len(yaws) * (fh * z + 10) + fh + 30
    c = Image.new("RGBA", (W, H), mp.BG)
    dr = ImageDraw.Draw(c)
    dr.text((16, 12), f"{whole.name}: fire, {n} frames at {whole.anims['fire'].fps:g} fps - gun alone | with the gunner ({z}x), then 1x",
            font=mp._font(15, True), fill=mp.INK)
    y = 40
    for i, (d, _) in enumerate(mp.FACINGS):
        dr.text((16, y + fh * z // 2), d, font=mp._font(14, True), fill=mp.INK)
        for f in range(n):
            c.alpha_composite(mp.on_ground(gun[i][f], z), (140 + f * (fw * z + 8), y))
            c.alpha_composite(mp.on_ground(combos[i][f], z), (140 + (n + f) * (fw * z + 8) + 8, y))
        y += fh * z + 10
    x = 140
    for i in range(len(yaws)):
        for f in range(n):
            c.alpha_composite(mp.on_ground(combos[i][f], 1), (x, y))
            x += fw + 2
        x += 8
    c.save(os.path.join(pdir, "fire-with-player.png"))

    # strip: down / right / up, gun alone, big
    z = 8
    pick = [0, 2, 4]
    c = Image.new("RGBA", (16 + n * (fw * z + 8), 16 + len(pick) * (fh * z + 8)), mp.BG)
    for r, i in enumerate(pick):
        for f in range(n):
            c.alpha_composite(mp.on_ground(gun[i][f], z), (8 + f * (fw * z + 8), 8 + r * (fh * z + 8)))
    c.save(os.path.join(pdir, "fire_strip.png"))
    warn = f"  EDGE at {edge}" if edge else ""
    print(f"{whole.name}: wrote fire-with-player.gif, fire-with-player.png, fire_strip.png{warn}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("name the guns: mounted-<name> ...")
    for nm in sys.argv[1:]:
        make(nm)
