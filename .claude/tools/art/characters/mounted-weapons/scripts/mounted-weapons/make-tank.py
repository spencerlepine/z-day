"""The mountable vehicles (a turret on a hull): hull stills, and previews of the turret sitting on them.

  $PY scripts/mounted-weapons/make-tank.py [tank|humvee ...] [olive|tan ...] [--fire]   (from the mounted-weapons root, see its README.md for $PY)

Per vehicle (default all, see VEHICLES) and colour (default both) - hull `<hull>[-tan]`, turret `<turret>[-tan]`:
  output/<hull>/game/hull-horizontal.png   the hull at yaw 0 (east-west, nose east: the tank's 4x3 cells)
  output/<hull>/game/hull-vertical.png     the hull at yaw -90 (north-south, nose south: 3x4)
  output/<hull>/game/static-horizontal.png / -vertical.png   only for a `static` vehicle: hull and
                                                 turret flattened into one still, gun along the nose,
                                                 nobody aboard (a non-mountable decor prop)
  output/<turret>/preview/rest-on-hull.png       the twelve game facings (the seven sheet rows plus
                                                 the game's mirrored twins) on both hulls, 4x and 1x:
                                                 the tank's hatch open (idle, unmanned) and shut (manned)
  output/<turret>/preview/turntable-on-hull-horizontal.gif / -vertical.gif   the turret swept 360
With --fire, instead (the `fire` animation; the tank's hatch is shut, as it is when manned):
  output/<turret>/preview/fire-on-hull.gif   the twelve facings on the horizontal hull, firing in a loop
  output/<turret>/preview/fire_strip.png     the seven sheet rows x fire frames, on the hull, 4x
The hull and the turret share frame and anchor (the turret axis), so a preview is the hull with
the turret pasted on it at (0, 0) - what the game draws, turret over hull. A vehicle with a
`gunner` (the humvee) shows the player in the hatch: the real player model in its mounted pose,
lifted `lift` px to the roof, its bottom `crop` px cut away, drawn over the hull and over or under
the turret in make-previews.py's order. Turret game sheets come from make-sheets.py; copy the hull
PNGs beside them.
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

VEHICLES = {
    "tank": {"hull": "tank-hull", "turret": "mounted-tank-turret", "static": True},
    "humvee": {"hull": "humvee-hull", "turret": "mounted-humvee-turret", "gunner": {"lift": 10, "crop": 6}, "static": True},
}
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


def on_hull(hull, turret, mirror, player=None, yaw=0):
    """`player` is the gunner already lifted and cropped into the hull's frame (`gunner_layer`)."""
    out = hull.copy()
    flip = (lambda im: im.transpose(Image.FLIP_LEFT_RIGHT)) if mirror else (lambda im: im)
    layers = [flip(turret)] if player is None else \
        [flip(player), flip(turret)] if mp.gun_on_top(yaw) else [flip(turret), flip(player)]
    for im in layers:
        out.alpha_composite(im)
    return out


def gunner_layer(player, size, gunner):
    """The player frame pasted feet-on-axis, lifted to the roof, the bottom `crop` px cut away."""
    _, pa = mp.fit_camera(_M["player"])
    _, ga = mp.fit_camera(_M["turret"])
    cut = Image.new("RGBA", player.size, (0, 0, 0, 0))
    keep = int(-(-(pa[1] - gunner["crop"]) // 1))
    cut.paste(player.crop((0, 0, player.width, keep)), (0, 0))
    lay = Image.new("RGBA", size, (0, 0, 0, 0))
    lay.paste(cut, (round(ga[0] - pa[0]), round(ga[1] - pa[1]) - gunner["lift"]))
    return lay


def load(vehicle, colour):
    v = VEHICLES[vehicle]
    sfx = "" if colour == "olive" else "-tan"
    hull_m = Model(os.path.join(mp.ROOT, "models", f"{v['hull']}{sfx}.model"))
    tur_m = Model(os.path.join(mp.ROOT, "models", f"{v['turret']}{sfx}.model"))
    _M.update(hull=hull_m, turret=tur_m, player=Model(os.path.join(mp.ENGINE, "models", "player.model")))
    return v, hull_m, tur_m


def make(vehicle, colour):
    v, hull_m, tur_m = load(vehicle, colour)
    gunner = v.get("gunner")
    anims = ("idle", "manned") if "manned" in tur_m.anims else ("idle",)
    facings = game_facings()
    yaws = sorted({y for _, y, _ in facings})
    tasks = [("hull", y, "idle") for _, y in HULLS] + \
            [("turret", y, a) for a in anims for y in yaws] + \
            [("turret", y, "idle") for y in SPIN] + \
            ([("player", y, "mounted") for y in yaws + SPIN] if gunner else [])
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    edge = [f"{t[0]}:{t[2]}@{t[1]}" for t, (_, over) in zip(tasks, res) if over and t[0] != "player"]
    hulls = {name: res[i][0] for i, (name, _) in enumerate(HULLS)}
    k = len(HULLS)
    tur = {(a, y): res[k + i * len(yaws) + j][0] for i, a in enumerate(anims) for j, y in enumerate(yaws)}
    k += len(anims) * len(yaws)
    spin = [im for im, _ in res[k:k + len(SPIN)]]
    k += len(SPIN)
    size = tuple(hull_m.frame)
    gun = {y: gunner_layer(res[k + i][0], size, gunner) for i, y in enumerate(yaws)} if gunner else {}
    spin_gun = [gunner_layer(res[k + len(yaws) + i][0], size, gunner) for i in range(len(SPIN))] if gunner else [None] * len(SPIN)
    shown = "manned" if "manned" in anims else "idle"

    gdir = os.path.join(mp.ROOT, "output", hull_m.name, "game")
    os.makedirs(gdir, exist_ok=True)
    for name, im in hulls.items():
        im.save(os.path.join(gdir, f"hull-{name}.png"))
    if v.get("static"):
        for name, yaw in HULLS:
            on_hull(hulls[name], tur[("idle", yaw)], False).save(os.path.join(gdir, f"static-{name}.png"))

    pdir = os.path.join(mp.ROOT, "output", tur_m.name, "preview")
    os.makedirs(pdir, exist_ok=True)
    fw, fh = hull_m.frame
    z = 4
    cols = len(facings)
    W = 16 + cols * (fw * z + 8)
    H = 40 + 2 * len(anims) * (fh * z + 26) + 2 * (fh + 20)
    c = Image.new("RGBA", (W, H), mp.BG)
    dr = ImageDraw.Draw(c)
    what = "hatch open (unmanned) / shut (manned)" if "manned" in anims else "with the gunner" if gunner else "at rest"
    dr.text((16, 10), f"{tur_m.name} on {hull_m.name}: twelve game facings, {what}, {z}x then 1x",
            font=mp._font(15, True), fill=mp.INK)
    tag = {"idle": "open", "manned": "shut"} if "manned" in anims else {"idle": ""}
    y = 40
    for hname, _ in HULLS:
        for anim in anims:
            for i, (label, yaw, mirror) in enumerate(facings):
                x = 16 + i * (fw * z + 8)
                c.alpha_composite(mp.on_ground(on_hull(hulls[hname], tur[(anim, yaw)], mirror, gun.get(yaw), yaw), z), (x, y))
                dr.text((x, y + fh * z + 4), f"{label}  {hname} {tag[anim]}",
                        font=mp._font(12), fill=mp.DIM)
            y += fh * z + 26
    for hname, _ in HULLS:
        for i, (_, yaw, mirror) in enumerate(facings):
            c.alpha_composite(mp.on_ground(on_hull(hulls[hname], tur[(shown, yaw)], mirror, gun.get(yaw), yaw), 1), (16 + i * (fw + 6), y))
        y += fh + 20
    c.save(os.path.join(pdir, "rest-on-hull.png"))
    for hname, _ in HULLS:
        mp.gif([on_hull(hulls[hname], im, False, p, yaw) for im, p, yaw in zip(spin, spin_gun, SPIN)],
               os.path.join(pdir, f"turntable-on-hull-{hname}.gif"), 4)
    warn = f"  EDGE: {', '.join(edge)}" if edge else ""
    stills = "hull-*.png, static-*.png" if v.get("static") else "hull-*.png"
    print(f"{vehicle} {colour}: wrote {os.path.relpath(gdir, mp.ROOT)}/{stills}, {os.path.relpath(pdir, mp.ROOT)}/rest-on-hull.png, turntable-on-hull-*.gif{warn}")


def make_fire(vehicle, colour):
    v, hull_m, tur_m = load(vehicle, colour)
    gunner = v.get("gunner")
    shown = "manned" if "manned" in tur_m.anims else "idle"
    n = tur_m.anims["fire"].frames["right"]
    yaws = [y for _, y in ms.ROWS]
    tasks = [("hull", 0, "idle")] + [("turret", y, "fire", f) for y in yaws for f in range(n)] + \
            [("turret", y, shown) for y in yaws] + \
            ([("player", y, "mounted") for y in yaws] if gunner else [])
    with get_context("fork").Pool(os.cpu_count()) as pool:
        res = pool.map(_render, tasks, chunksize=1)
    edge = sorted({f"{ms.ROWS[i // n][0]}:{i % n}" for i, (_, over) in enumerate(res[1:1 + len(yaws) * n]) if over})
    hull = res[0][0]
    fire = {(y, f): res[1 + i * n + f][0] for i, y in enumerate(yaws) for f in range(n)}
    rest = {y: res[1 + len(yaws) * n + i][0] for i, y in enumerate(yaws)}
    k = 1 + len(yaws) * (n + 1)
    gun = {y: gunner_layer(res[k + i][0], tuple(hull_m.frame), gunner) for i, y in enumerate(yaws)} if gunner else {}
    pdir = os.path.join(mp.ROOT, "output", tur_m.name, "preview")
    os.makedirs(pdir, exist_ok=True)
    fw, fh = hull_m.frame

    z = 4
    c = Image.new("RGBA", (16 + n * (fw * z + 8), 40 + len(yaws) * (fh * z + 8)), mp.BG)
    ImageDraw.Draw(c).text((16, 10), f"{tur_m.name}: fire, {n} frames at {tur_m.anims['fire'].fps} fps, per sheet row ({z}x)",
                           font=mp._font(15, True), fill=mp.INK)
    for i, y in enumerate(yaws):
        for f in range(n):
            c.alpha_composite(mp.on_ground(on_hull(hull, fire[(y, f)], False, gun.get(y), y), z), (16 + f * (fw * z + 8), 40 + i * (fh * z + 8)))
    c.save(os.path.join(pdir, "fire_strip.png"))

    # three shots, then the gun at rest, the twelve facings in a 6x2 grid
    facings = game_facings()
    seq = [f for _ in range(3) for f in list(range(n)) + [None] * 4] + [None] * 6
    z, cols = 3, 6
    frames = []
    for f in seq:
        g = Image.new("RGBA", (cols * (fw * z + 6), 2 * (fh * z + 6)), mp.BG)
        for i, (_, y, mirror) in enumerate(facings):
            im = on_hull(hull, rest[y] if f is None else fire[(y, f)], mirror, gun.get(y), y)
            g.alpha_composite(mp.on_ground(im, z), ((i % cols) * (fw * z + 6), (i // cols) * (fh * z + 6)))
        frames.append(g.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128))
    frames[0].save(os.path.join(pdir, "fire-on-hull.gif"), save_all=True, append_images=frames[1:],
                   duration=int(1000 / tur_m.anims["fire"].fps), loop=0, disposal=2)
    warn = f"  EDGE: {', '.join(edge)}" if edge else ""
    print(f"{vehicle} {colour}: wrote {os.path.relpath(pdir, mp.ROOT)}/fire-on-hull.gif, fire_strip.png{warn}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--fire"]
    vehicles = [a for a in args if a in VEHICLES] or list(VEHICLES)
    colours = [a for a in args if a not in VEHICLES] or ["olive", "tan"]
    for vehicle in vehicles:
        for colour in colours:
            (make_fire if "--fire" in sys.argv else make)(vehicle, colour)
