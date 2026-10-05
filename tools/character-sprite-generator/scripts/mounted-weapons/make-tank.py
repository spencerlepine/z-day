"""The mountable tank: hull stills, and previews of the turret sitting on them.

  .venv/bin/python scripts/mounted-weapons/make-tank.py [olive|tan ...]   (from the generator root)

Per colour (default both) - hull `tank-hull[-tan]`, turret `mounted-tank-turret[-tan]`:
  output/<hull>/game/hull-horizontal.png   the hull at yaw 0 (east-west, glacis east: 4x3 cells)
  output/<hull>/game/hull-vertical.png     the hull at yaw -90 (north-south, glacis south: 3x4)
  output/<turret>/preview/rest-on-hull.png       the twelve game facings (the seven sheet rows plus
                                                 the game's mirrored twins) on both hulls: hatch
                                                 open (idle, unmanned) and shut (manned), 4x and 1x
  output/<turret>/preview/turntable-on-hull-horizontal.gif / -vertical.gif   the turret swept 360
With --fire, instead (the `fire` animation; the hatch is shut, as it is when manned):
  output/<turret>/preview/fire-on-hull.gif   the twelve facings on the horizontal hull, firing in a loop
  output/<turret>/preview/fire_strip.png     the seven sheet rows x fire frames, on the hull, 4x
The hull and the turret share frame and anchor (the turret axis), so a preview is the hull with
the turret pasted on it at (0, 0) - what the game draws, turret over hull. Turret game sheets come
from make-sheets.py; copy the hull PNGs beside them.
"""
import importlib.util
import os
import sys
from multiprocessing import get_context

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("make_sheets", os.path.join(HERE, "make-sheets.py"))
ms = importlib.util.module_from_spec(spec)
sys.modules["make_sheets"] = ms
spec.loader.exec_module(ms)
mp = ms.mp

from spritegen.model import Model  # noqa: E402

HULLS = [("horizontal", 0), ("vertical", -90)]
SPIN = list(range(-90, 270, 10))
_M = {}


def _render(task):
    which, yaw, anim, *f = task
    return ms.render(_M[which], yaw, anim, f[0] if f else 0)


def game_facings():
    """(label, yaw, mirrored) for the twelve facings the game shows, clockwise from right."""
    rows = dict(ms.ROWS)
    order = ["right", "down_right", "down_down_right", "down"]
    out = [(r, rows[r], False) for r in order]
    out += [(r.replace("right", "left"), rows[r], True) for r in reversed(order[1:-1])]
    out += [("left", 0, True), ("up_left", 45, True), ("up_up_left", rows["up_up_right"], True), ("up", 90, False),
            ("up_up_right", rows["up_up_right"], False), ("up_right", 45, False)]
    return out


def on_hull(hull, turret, mirror):
    out = hull.copy()
    out.alpha_composite(turret.transpose(Image.FLIP_LEFT_RIGHT) if mirror else turret)
    return out


def make(colour):
    sfx = "" if colour == "olive" else "-tan"
    hull_m = Model(os.path.join(mp.ROOT, "models", f"tank-hull{sfx}.model"))
    tur_m = Model(os.path.join(mp.ROOT, "models", f"mounted-tank-turret{sfx}.model"))
    _M.update(hull=hull_m, turret=tur_m)
    facings = game_facings()
    yaws = sorted({y for _, y, _ in facings})
    tasks = [("hull", y, "idle") for _, y in HULLS] + \
            [("turret", y, a) for a in ("idle", "manned") for y in yaws] + \
            [("turret", y, "idle") for y in SPIN]
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    edge = [f"{t[0]}:{t[2]}@{t[1]}" for t, (_, over) in zip(tasks, res) if over]
    hulls = {name: res[i][0] for i, (name, _) in enumerate(HULLS)}
    k = len(HULLS)
    tur = {(a, y): res[k + i * len(yaws) + j][0] for i, a in enumerate(("idle", "manned")) for j, y in enumerate(yaws)}
    spin = [im for im, _ in res[k + 2 * len(yaws):]]

    gdir = os.path.join(mp.ROOT, "output", hull_m.name, "game")
    os.makedirs(gdir, exist_ok=True)
    for name, im in hulls.items():
        im.save(os.path.join(gdir, f"hull-{name}.png"))

    pdir = os.path.join(mp.ROOT, "output", tur_m.name, "preview")
    os.makedirs(pdir, exist_ok=True)
    fw, fh = hull_m.frame
    z = 4
    cols = len(facings)
    W = 16 + cols * (fw * z + 8)
    H = 40 + 4 * (fh * z + 26) + 2 * (fh + 20)
    c = Image.new("RGBA", (W, H), mp.BG)
    dr = ImageDraw.Draw(c)
    dr.text((16, 10), f"{tur_m.name} on {hull_m.name}: twelve game facings, hatch open (unmanned) / shut (manned), {z}x then 1x",
            font=mp._font(15, True), fill=mp.INK)
    y = 40
    for hname, _ in HULLS:
        for anim in ("idle", "manned"):
            for i, (label, yaw, mirror) in enumerate(facings):
                x = 16 + i * (fw * z + 8)
                c.alpha_composite(mp.on_ground(on_hull(hulls[hname], tur[(anim, yaw)], mirror), z), (x, y))
                dr.text((x, y + fh * z + 4), f"{label}  {hname} {'open' if anim == 'idle' else 'shut'}",
                        font=mp._font(12), fill=mp.DIM)
            y += fh * z + 26
    for hname, _ in HULLS:
        for i, (_, yaw, mirror) in enumerate(facings):
            c.alpha_composite(mp.on_ground(on_hull(hulls[hname], tur[("manned", yaw)], mirror), 1), (16 + i * (fw + 6), y))
        y += fh + 20
    c.save(os.path.join(pdir, "rest-on-hull.png"))
    for hname, _ in HULLS:
        mp.gif([on_hull(hulls[hname], im, False) for im in spin],
               os.path.join(pdir, f"turntable-on-hull-{hname}.gif"), 4)
    warn = f"  EDGE: {', '.join(edge)}" if edge else ""
    print(f"{colour}: wrote {os.path.relpath(gdir, mp.ROOT)}/hull-*.png, {os.path.relpath(pdir, mp.ROOT)}/rest-on-hull.png, turntable-on-hull-*.gif{warn}")


def make_fire(colour):
    sfx = "" if colour == "olive" else "-tan"
    hull_m = Model(os.path.join(mp.ROOT, "models", f"tank-hull{sfx}.model"))
    tur_m = Model(os.path.join(mp.ROOT, "models", f"mounted-tank-turret{sfx}.model"))
    _M.update(hull=hull_m, turret=tur_m)
    n = tur_m.anims["fire"].frames["right"]
    yaws = [y for _, y in ms.ROWS]
    tasks = [("hull", 0, "idle")] + [("turret", y, "fire", f) for y in yaws for f in range(n)] + \
            [("turret", y, "manned") for y in yaws]
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    edge = sorted({f"{ms.ROWS[i // n][0]}:{i % n}" for i, (_, over) in enumerate(res[1:1 + len(yaws) * n]) if over})
    hull = res[0][0]
    fire = {(y, f): res[1 + i * n + f][0] for i, y in enumerate(yaws) for f in range(n)}
    rest = {y: res[1 + len(yaws) * n + i][0] for i, y in enumerate(yaws)}
    pdir = os.path.join(mp.ROOT, "output", tur_m.name, "preview")
    os.makedirs(pdir, exist_ok=True)
    fw, fh = hull_m.frame

    z = 4
    c = Image.new("RGBA", (16 + n * (fw * z + 8), 40 + len(yaws) * (fh * z + 8)), mp.BG)
    ImageDraw.Draw(c).text((16, 10), f"{tur_m.name}: fire, {n} frames at {tur_m.anims['fire'].fps} fps, per sheet row ({z}x)",
                           font=mp._font(15, True), fill=mp.INK)
    for i, y in enumerate(yaws):
        for f in range(n):
            c.alpha_composite(mp.on_ground(on_hull(hull, fire[(y, f)], False), z), (16 + f * (fw * z + 8), 40 + i * (fh * z + 8)))
    c.save(os.path.join(pdir, "fire_strip.png"))

    # three shots, then the gun at rest, the twelve facings in a 6x2 grid
    facings = game_facings()
    seq = [f for _ in range(3) for f in list(range(n)) + [None] * 4] + [None] * 6
    z, cols = 3, 6
    frames = []
    for f in seq:
        g = Image.new("RGBA", (cols * (fw * z + 6), 2 * (fh * z + 6)), mp.BG)
        for i, (_, y, mirror) in enumerate(facings):
            im = on_hull(hull, rest[y] if f is None else fire[(y, f)], mirror)
            g.alpha_composite(mp.on_ground(im, z), ((i % cols) * (fw * z + 6), (i // cols) * (fh * z + 6)))
        frames.append(g.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128))
    frames[0].save(os.path.join(pdir, "fire-on-hull.gif"), save_all=True, append_images=frames[1:],
                   duration=int(1000 / tur_m.anims["fire"].fps), loop=0, disposal=2)
    warn = f"  EDGE: {', '.join(edge)}" if edge else ""
    print(f"{colour}: wrote {os.path.relpath(pdir, mp.ROOT)}/fire-on-hull.gif, fire_strip.png{warn}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--fire"]
    for colour in args or ["olive", "tan"]:
        (make_fire if "--fire" in sys.argv else make)(colour)
