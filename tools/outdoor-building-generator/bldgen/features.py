"""Overlays: doors, windows, holes, signs, awnings, chimneys, porches, weathering.

Every feature is built in a WALL FRAME and mapped onto a block's wall, so one window definition works
on any wall of any block: u = px along the wall from its left end *as seen from outside*, v = px into
the wall (negative = standing proud of it), z = px up from the ground. Walls are the model's own
(south = its front); turning the model brings each to the camera in its facing.

A feature returns (solids, decals). Subtractive solids cut into the wall; their `mat` is what the cut
reveals (glass, the dark inside), `ledge_mat` the broken top of the wall below a hole.
"""
import numpy as np

from .geometry import Solid
from .textures import hash01

WALLS = ("south", "east", "north", "west")


def wall_length(rect, wall):
    x0, y0, x1, y1 = rect
    return (x1 - x0) if wall in ("south", "north") else (y1 - y0)


def to_local(rect, wall, box):
    """A wall-frame box (u0, v0, z0, u1, v1, z1) -> a local box (x0, y0, z0, x1, y1, z1)."""
    x0, y0, x1, y1 = rect
    u0, v0, z0, u1, v1, z1 = box
    if wall == "south":
        return (x0 + u0, y0 + v0, z0, x0 + u1, y0 + v1, z1)
    if wall == "north":
        return (x1 - u1, y1 - v1, z0, x1 - u0, y1 - v0, z1)
    if wall == "east":
        return (x1 - v1, y0 + u0, z0, x1 - v0, y0 + u1, z1)
    return (x0 + v0, y1 - u1, z0, x0 + v1, y1 - u0, z1)   # west


class Wall:
    """Collects one wall's boxes in its frame, as local solids and decals."""

    def __init__(self, rect, wall):
        self.rect, self.wall = rect, wall
        self.solids, self.decals = [], []

    def add(self, box, mat, tag, subtract=False, ledge_mat=None, uncut=False):
        s = Solid.box(*to_local(self.rect, self.wall, box), mat, subtract=subtract, tag=tag)
        s.ledge_mat = ledge_mat
        s.uncut = uncut
        self.solids.append(s)

    def add_planes(self, planes, mat, tag):
        """A convex solid given by wall-frame planes (n_u, n_v, n_z, d), n . (u, v, z) <= d. Always
        `uncut`: these are boards and the like, nailed over the holes."""
        x0, y0, x1, y1 = self.rect
        # (u, v) as (a, b) . (x, y) + c, per wall
        U, V = {"south": ((1, 0, -x0), (0, 1, -y0)), "north": ((-1, 0, x1), (0, -1, y1)),
                "east": ((0, 1, -y0), (-1, 0, x1)), "west": ((0, -1, y1), (1, 0, -x0))}[self.wall]
        out = []
        for nu, nv, nz, d in planes:
            out.append([nu * U[0] + nv * V[0], nu * U[1] + nv * V[1], nz, d - nu * U[2] - nv * V[2]])
        s = Solid(out, mat, tag=tag)
        s.ledge_mat, s.uncut = None, True
        self.solids.append(s)

    def decal(self, box, mat, tag):
        self.decals.append(Solid.box(*to_local(self.rect, self.wall, box), mat, tag=tag))


BOARD_MATS = ("boards_dark", "boards", "boards_light")
BOARD_JOBS = ("rows", "cross", "slant", "sparse")


def _plank(wl, ua, za, ub, zb, tag, mat, v0=-1, thick=2):
    """One plank from (ua, za) to (ub, zb) on the wall (its bottom edge), `thick` px tall, standing
    proud from v0 to v0 + 1: a slanted parallelogram prism when za != zb."""
    s = (zb - za) / (ub - ua)
    # inside: ua <= u <= ub, v0 <= v <= v0 + 1, z >= za + s (u - ua), z <= za + s (u - ua) + thick
    wl.add_planes([(-1, 0, 0, -ua), (1, 0, 0, ub), (0, -1, 0, -v0), (0, 1, 0, v0 + 1),
                   (s, 0, -1, s * ua - za), (-s, 0, 1, za - s * ua + thick)], mat, tag)


def _boards(wl, u0, u1, z0, z1, n, tag, seed):
    """Boards nailed over an opening by someone in a hurry: separate planks with gaps, uneven ends,
    tilted, odd ones short, mixed tones. One of BOARD_JOBS per opening, by seed."""
    r = lambda k: hash01(k, seed, 77)
    job = BOARD_JOBS[int(r(0) * len(BOARD_JOBS))]
    mat = lambda k: BOARD_MATS[int(r(k) * 3)]
    w, h = u1 - u0, z1 - z0
    if job == "cross":
        _plank(wl, u0 - 1, z0, u1 + 1, z1 - 2, tag, mat(1))
        _plank(wl, u0 - 1, z1 - 2, u1 + 1, z0, tag, mat(2), v0=-2)
        return
    count = {"rows": n, "slant": n, "sparse": n}[job]
    step = h / count
    for i in range(count):
        zc = z0 + step * (i + 0.5) - 1 + (r(10 + i) - 0.5) * 1.5
        a = u0 - 1 - int(r(20 + i) * 3)
        b = u1 + 1 + int(r(30 + i) * 3)
        if r(40 + i) < 0.25:                       # a short one, stopping inside the opening
            if r(41 + i) < 0.5:
                a = u0 + 1 + int(r(42 + i) * (w // 3))
            else:
                b = u1 - 1 - int(r(43 + i) * (w // 3))
        tilt = (r(50 + i) - 0.5) * (5 if job == "sparse" else 2.5)
        if job == "sparse" and i == 0:            # thrown on: one plank hangs off a single nail
            tilt = 4 if r(51) < 0.5 else -4
        za, zb = zc - tilt / 2, zc + tilt / 2
        za, zb = max(min(za, z1 - 2), z0 - 1), max(min(zb, z1 - 2), z0 - 1)
        _plank(wl, a, za, b, zb, tag, mat(60 + i))
    if job == "slant":                             # one more thrown across the others
        up = r(70) < 0.5
        _plank(wl, u0 - 1, z0 if up else z1 - 2, u1 + 1, z1 - 2 if up else z0, tag, mat(71), v0=-2)


def door(wl, mats, u, f, seed):
    """f: w, h, depth, sill, frame, state (closed | open | broken | boarded)."""
    dw, dh = f.get("w", 8), f.get("h", 12)
    depth, sill, fr = f.get("depth", 2), f.get("sill", 1), f.get("frame", 1)
    state = f.get("state", "closed")
    if state == "closed":
        wl.add((u, -1, sill, u + dw, depth, dh), mats["door"], "door", subtract=True)
    else:
        deep = max(depth, 4)
        wl.add((u, -1, sill, u + dw, deep, dh), "void", "doorway", subtract=True, ledge_mat=mats["trim"])
        if state == "open":            # swung in: its edge on the hinge jamb
            wl.add((u, 0.5, sill, u + 2, deep, dh), mats["door"], "door-leaf", uncut=True)
        elif state == "broken":        # hanging off one hinge
            wl.add((u, 2, sill + 3, u + int(dw * 0.6), 3, dh - 1), mats["door"], "door-leaf", uncut=True)
        elif state == "boarded":
            _boards(wl, u, u + dw, sill + 1, dh, 3, "door-boards", seed + u + 5)
        elif state == "barricaded":    # a scrap sheet over the doorway, two planks nailed across it
            _scrap_sheet(wl, u - 1, u + dw + 1, sill, dh - 1, "door-scrap", seed + u + 7)
            _plank(wl, u - 2, sill + 3, u + dw + 2, dh - 4, "door-boards", BOARD_MATS[0], v0=-2)
            _plank(wl, u - 2, dh - 4, u + dw + 2, sill + 3, "door-boards", BOARD_MATS[2], v0=-3)
    if fr:
        wl.decal((u - fr, -1, 0, u + dw + fr, 0.5, dh + fr), mats["trim"], "door-frame")


def window(wl, mats, u, z, f, seed):
    """f: w, h, frame, depth, state (intact | broken | boarded | shuttered | empty | louvred: a belfry's
    slatted opening)."""
    w, h = f.get("w", 8), f.get("h", 7)
    fr, depth = f.get("frame", 1), f.get("depth", 1)
    state = f.get("state", "intact")
    lit = state in ("intact", "shuttered")
    wl.add((u, -1, z, u + w, depth, z + h), "glass" if lit else "void", "window", subtract=True,
           ledge_mat=mats["trim"])
    wl.decal((u - fr, -1, z - fr, u + w + fr, 0.5, z + h + fr), mats["trim"], "window-frame")
    wl.add((u - fr - 1, -1, z - fr - 1, u + w + fr + 1, 0, z - fr), mats["trim"], "sill")
    if lit:   # a centre mullion and a transom
        wl.decal((u + w // 2, -1, z, u + w // 2 + 1, depth + 0.5, z + h), mats["trim"], "mullion")
        wl.decal((u, -1, z + h // 2, u + w, depth + 0.5, z + h // 2 + 1), mats["trim"], "mullion")
    if state == "broken":
        wl.decal((u, depth - 0.5, z, u + w, depth + 0.5, z + h), "glass_shards", "shards")
    elif state == "boarded":
        _boards(wl, u, u + w, z, z + h, 2, "window-boards", seed + u)
    elif state == "scrap":     # a sheet of scrap metal / ply bolted over the opening
        _scrap_sheet(wl, u - fr - 1, u + w + fr + 1, z - fr, z + h + fr, "window-scrap", seed + u + z)
    elif state == "louvred":
        wl.decal((u, depth - 0.5, z, u + w, depth + 0.5, z + h), "louvre_dark", "louvre")
    elif state == "shuttered":
        sw = max(2, w // 2 - 1)
        wl.add((u - fr - sw, -1, z - fr, u - fr, 0, z + h + fr), "shutter", "shutter")
        wl.add((u + w + fr, -1, z - fr, u + w + fr + sw, 0, z + h + fr), "shutter", "shutter")


HOLE_SIZES = {"small": (4, 4), "medium": (7, 6), "large": (11, 9)}


def hole(wl, mats, u, z, f, seed):
    """A hole knocked through: a core box and a few offset bites so the edge is ragged."""
    w, h = HOLE_SIZES[f.get("size", "small")] if "w" not in f else (f["w"], f["h"])
    depth = f.get("depth", 3)
    boxes = [(u, z, u + w, z + h)]
    for i in range(4 if w > 4 else 2):
        a = hash01(i, 11, seed + u)
        bw, bh = max(2, int(w * (0.3 + 0.3 * a))), max(2, int(h * (0.3 + 0.3 * hash01(i, 12, seed + u))))
        bu = u + int(hash01(i, 13, seed + u) * (w - bw + 3)) - 1
        bz = z + int(hash01(i, 14, seed + u) * (h - bh + 3)) - 1
        boxes.append((bu, bz, bu + bw, bz + bh))
    for a0, b0, a1, b1 in boxes:
        wl.add((a0, -1, max(b0, 1), a1, depth, b1), "void", "hole", subtract=True, ledge_mat=mats["wall"])


def sign(wl, mats, u, z, f, seed):
    w, h = f.get("w", 16), f.get("h", 5)
    wl.add((u, -1, z, u + w, 0, z + h), f.get("mat", "sign_panel"), "sign")


def awning(wl, mats, u, z, f, seed):
    w, d, h = f.get("w", 14), f.get("depth", 5), f.get("h", 2)
    wl.add((u, -d, z, u + w, 0, z + h), f.get("mat", "awning"), "awning")


def weather(wl, mats, u, z, f, seed, length, top):
    """A decal band across the wall: moss climbing from the ground, grime or rust run down from the top."""
    kind = f.get("kind", "moss")
    z0 = f.get("z0", 0 if kind == "moss" else top - f.get("band", 10))
    z1 = f.get("z1", f.get("band", 7) if kind == "moss" else top)
    wl.decal((f.get("u0", 0), -1, z0, f.get("u1", length), 0.5, z1), kind, f"weather-{kind}")


WALL_FEATURES = {"door": door, "window": window, "hole": hole, "sign": sign, "awning": awning}


def resolve_u(f, length, width):
    x = f.get("x", "center")
    return int(np.floor((length - width) / 2)) if x == "center" else int(x)


def auto_windows(spec, rect, walls_free, height_px, fascia, door_spans, seed):
    """Window positions for a block: every storey of every wall in `spec['walls']`, evenly spaced
    `spacing` px apart, skipping a door's span and any stretch of wall another block covers.
    Returns [(wall, u, z, feature)]."""
    out = []
    w = spec.get("w", 8)
    sp = spec.get("spacing", 20)
    rng = np.random.default_rng(seed)
    states = spec.get("state", "intact")
    for wall in spec.get("walls", WALLS):
        L = wall_length(rect, wall)
        margin = 5                      # sills, shutters and boards reach 1-4 px past the opening
        if L < w + 2 * margin:
            continue
        n = int((L - 2 * margin - w) // sp) + 1
        for storey in range(height_px // 16):
            z = storey * 16 + spec.get("z", 4)
            if z + spec.get("h", 7) + 2 > height_px - fascia:
                continue
            for i in range(n):
                c = L / 2 + (i - (n - 1) / 2) * sp
                u = int(np.floor(c - w / 2))
                if any(dw == wall and storey == 0 and u < b and u + w > a for dw, a, b in door_spans):
                    continue
                if not (walls_free(wall, u - 2, z - 2) and walls_free(wall, u + w + 2, z - 2)):
                    continue
                st = states
                if isinstance(states, dict):
                    keys = list(states)
                    p = np.array([states[k] for k in keys], float)
                    st = keys[rng.choice(len(keys), p=p / p.sum())]
                out.append((wall, u, z, {**spec, "state": st}))
    return out


def chimney(rect, deck, f, mats):
    """A brick stack on the roof at block-local (x, y) px, `h` px above the deck, capped."""
    x0, y0, _, _ = rect
    x, y = x0 + f.get("x", 4), y0 + f.get("y", 4)
    w, d, h = f.get("w", 5), f.get("d", 4), f.get("h", 7)
    top = deck + h
    return ([Solid.box(x, y, deck - 1, x + w, y + d, top, f.get("mat", "brick"), tag="chimney"),
             Solid.box(x + 1, y + 1, top - 2, x + w - 1, y + d - 1, top + 1, "void", subtract=True, tag="flue")],
            [Solid.box(x - 1, y - 1, top - 2, x + w + 1, y + d + 1, top + 1, mats["trim"], tag="chimney-cap")])


def porch(rect, height_px, f, mats, seed):
    """A block with no walls: a board deck, posts, a rail with a gap for the steps, and a roof.
    From the camera its roof hides what is under it (as a porch does); its front is the way in."""
    x0, y0, x1, y1 = rect
    H = height_px
    deck_mat = f.get("deck", "boards")
    post = mats.get("post", mats["trim"])
    S = [Solid.box(x0, y0, 0, x1, y1, 2, deck_mat, tag="porch-deck")]
    xs = list(range(x0, x1 - 1, 32)) + [x1 - 2]
    for x in xs:
        S.append(Solid.box(x, y0, 2, x + 2, y0 + 2, H - 3, post, tag="porch-post"))
    gap = f.get("gap", "center")
    gw = f.get("gap_w", 12)
    g0 = (x0 + x1 - gw) // 2 if gap == "center" else x0 + int(gap)
    for a, b in ((x0, g0), (g0 + gw, x1)):
        if b - a > 0:
            S.append(Solid.box(a, y0, 7, b, y0 + 1, 8, post, tag="porch-rail"))
            S.append(Solid.box(a, y0, 2, b, y0 + 1, 3, post, tag="porch-rail"))
    S.append(Solid.box(x0, y0, H - 3, x1, y1, H, mats["roof"], tag="porch-roof"))
    D = [Solid.box(x0 - 1, y0 - 1, H - 3, x1 + 1, y0 + 0.5, H, mats["trim"], tag="porch-fascia")]
    return S, D, (g0, g0 + gw)


def canopy(rect, height_px, f, mats):
    """A block with no walls: a flat roof slab on posts (a gas station canopy, a carport). The slab's
    edge is a deep fascia band with a stripe round it; the ground under it stays open (and shaded).
    f: thick (fascia px, default 5), post (px square, default 3), inset (posts in from the edge,
    default 6), posts_x (how many along the long side, default 2), fascia / stripe / top materials."""
    x0, y0, x1, y1 = rect
    H, th = height_px, f.get("thick", 5)
    pw, ins = f.get("post", 3), f.get("inset", 6)
    post = f.get("post_mat", mats.get("post", mats["trim"]))
    S, D = [], []
    n = max(2, f.get("posts_x", 2))
    for k in range(n):
        px = x0 + ins + (x1 - x0 - 2 * ins - pw) * k / (n - 1)
        for py in (y0 + ins, y1 - ins - pw):
            S.append(Solid.box(px, py, 0, px + pw, py + pw, H - th, post, tag="canopy-post"))
            S.append(Solid.box(px - 1, py - 1, 0, px + pw + 1, py + pw + 1, 1.5, mats["trim"], tag="canopy-footing"))
    slab = Solid.box(x0, y0, H - th, x1, y1, H, f.get("top", "canopy_top"), tag="canopy")
    slab.face_mats = [(v, f.get("fascia", "canopy_fascia")) for v in ((0, -1, 0), (0, 1, 0), (1, 0, 0), (-1, 0, 0))]
    S.append(slab)
    D.append(Solid.box(x0 - 1, y0 - 1, H - th + 1, x1 + 1, y1 + 1, H - th + 1 + max(1, th // 2), f.get("stripe", "canopy_stripe"),
                       tag="canopy-stripe"))
    return S, D


def _uncut(planes, mat, tag):
    s = Solid(planes, mat, tag=tag)
    s.ledge_mat, s.uncut = None, True
    return s


def _beam(axis, a0, a1, c, za, zb, mat, tag, thick=2):
    """A beam along `axis` ('x' or 'y') from a0 (top end, at za) to a1 (at zb), c..c+2 across."""
    s = (zb - za) / (a1 - a0)
    if axis == "x":
        P = [(-1, 0, 0, -a0), (1, 0, 0, a1), (0, -1, 0, -c), (0, 1, 0, c + 2),
             (s, 0, -1, s * a0 - za), (-s, 0, 1, za - s * a0 + thick)]
    else:
        P = [(0, -1, 0, -a0), (0, 1, 0, a1), (-1, 0, 0, -c), (1, 0, 0, c + 2),
             (0, s, -1, s * a0 - za), (0, -s, 1, za - s * a0 + thick)]
    return _uncut(P, mat, tag)


def _slab_planes(a0, a1, c0, c1, za, zb, thick):
    """A slab spanning c0..c1 across x, sloping along y from (a0, za) to (a1, zb)."""
    s = (zb - za) / (a1 - a0)
    return [(0, -1, 0, -a0), (0, 1, 0, a1), (-1, 0, 0, -c0), (1, 0, 0, c1),
            (0, s, -1, s * a0 - za), (0, -s, 1, za - s * a0 + thick)]


def roof_hole(rect, Hb, deck, f, mats):
    """A hole through the roof into the dark inside: a ragged core, fallen beams leaning from its rim
    down to the floor, a little debris on the floor. Block-local px x, y, w, d."""
    x0, y0, _, _ = rect
    x, y, w, d = x0 + f["x"], y0 + f["y"], f["w"], f["d"]
    seed = f.get("seed", 0)
    r = lambda k: hash01(k, seed, 91)
    boxes = [(x, y, x + w, y + d)]
    for k in range(4):
        bw, bd = max(2, int(w * (0.25 + 0.3 * r(k)))), max(2, int(d * (0.25 + 0.3 * r(k + 10))))
        if r(k + 20) < 0.5:     # a bite on a south/north edge, else east/west
            bx = x + int(r(k + 30) * (w - bw))
            by = y - 1 if r(k + 40) < 0.5 else y + d - bd + 1
        else:
            bx = x - 1 if r(k + 40) < 0.5 else x + w - bw + 1
            by = y + int(r(k + 30) * (d - bd))
        boxes.append((bx, by, bx + bw, by + bd))
    S = []
    for a0, b0, a1, b1 in boxes:
        s = Solid.box(a0, b0, 1, a1, b1, Hb + 1, "void", subtract=True, tag="roof-hole")
        s.ledge_mat = "void"
        S.append(s)
    beam_mat = f.get("beam_mat", "trim_wood")
    floor = 2
    for k in range(f.get("slabs", 0)):
        # a piece of the roof hinged at one rim, its far edge down on the floor
        sw = max(4, int(w * (0.25 + 0.2 * r(k + 200))))
        sx = x + int(r(k + 210) * max(1, w - sw))
        north = r(k + 220) < 0.6
        reach = d * (0.4 + 0.3 * r(k + 230))
        a0, a1 = (y + d - reach, y + d + 1) if north else (y - 1, y + reach)
        za, zb = (floor + 1, deck - 1) if north else (deck - 1, floor + 1)
        S.append(_uncut(_slab_planes(a0, a1, sx, sx + sw, za, zb, 3), "roof_slab", "slab"))
    for k in range(f.get("beams", 0)):
        # from the rim on one side down to the floor part way across: broken, not tidy
        drop_to = floor + r(k + 70) * 4
        if r(k + 50) < 0.5:
            c = y + 1 + int(r(k + 60) * max(1, d - 4))
            span = w * (0.5 + 0.45 * r(k + 90))
            S.append(_beam("x", x - 2, x + span, c, deck - 1, drop_to, beam_mat, "beam") if r(k + 80) < 0.5
                     else _beam("x", x + w - span, x + w + 1, c, drop_to, deck - 1, beam_mat, "beam"))
        else:
            c = x + 1 + int(r(k + 60) * max(1, w - 4))
            span = d * (0.5 + 0.45 * r(k + 90))
            S.append(_beam("y", y + d - span, y + d + 2, c, drop_to, deck - 1, beam_mat, "beam"))
    for k in range(f.get("debris", 0)):
        dx, dy = x + int(r(k + 100) * max(1, w - 3)), y + int(r(k + 110) * max(1, d - 3))
        dw, dd, dh = 2 + int(r(k + 120) * 4), 2 + int(r(k + 130) * 3), 1 + int(r(k + 140) * 3)
        m = (mats["roof"], mats["trim"], mats["wall"])[int(r(k + 150) * 3)]
        S.append(_uncut(Solid.box(dx, dy, 1, dx + dw, dy + dd, 1 + dh, m).planes, m, "debris"))
    return S


def _rod(x, y, z0, h, sx, sy, mat, tag, w=0.8):
    """A thin rod from (x, y, z0), h px tall, leaning sx, sy px per px up (rebar bent by the blast)."""
    hw = w / 2
    return _uncut([(1, 0, -sx, x + hw - sx * z0), (-1, 0, sx, -(x - hw) + sx * z0),
                   (0, 1, -sy, y + hw - sy * z0), (0, -1, sy, -(y - hw) + sy * z0),
                   (0, 0, -1, -z0), (0, 0, 1, z0 + h)], mat, tag)


RUIN_SIDES = {"ne": (1, 1), "nw": (-1, 1), "se": (1, -1), "sw": (-1, -1),
              "north": (0, 1), "south": (0, -1), "east": (1, 0), "west": (-1, 0)}


def ruin_edge(rect, Hb, f, mats):
    """The top of a concrete building blown off on one corner or side, in steps down the storeys: each
    floor's slab left as a ledge (`concrete_slab`), the dark inside showing behind, ragged bites along
    every break, rebar sticking up from the slab edges, rubble on the ledges. f: at (ne | nw | se |
    sw | north | south | east | west, default ne), depth (share of the block it bites into, default
    0.55), levels (storeys it steps down, default all), rebar (rods per break, default 5), rubble
    (default 10), floor_holes (default true: each ledge broken through), seed."""
    x0, y0, x1, y1 = rect
    W, D = x1 - x0, y1 - y0
    sx, sy = RUIN_SIDES[f.get("at", "ne")]
    rng = np.random.default_rng([97, int(f.get("seed", 0))])
    storeys = max(1, int(Hb // 16))
    levels = min(storeys, f.get("levels", storeys))
    dep = f.get("depth", 0.55)
    S = []

    def region(frac):
        """The cut's plan rect at this share of the full bite: from the corner / side inwards."""
        ex, ey = W * dep * frac, D * dep * frac
        if sx > 0:
            ax0, ax1 = x1 - ex, x1 + 2
        elif sx < 0:
            ax0, ax1 = x0 - 2, x0 + ex
        else:
            ax0, ax1 = x0 + W * (0.5 - 0.4 * frac) * rng.uniform(0.6, 1.0), x1 - W * (0.5 - 0.4 * frac) * rng.uniform(0.6, 1.0)
        if sy > 0:
            ay0, ay1 = y1 - ey, y1 + 2
        elif sy < 0:
            ay0, ay1 = y0 - 2, y0 + ey
        else:
            ay0, ay1 = y0 + D * (0.5 - 0.4 * frac) * rng.uniform(0.6, 1.0), y1 - D * (0.5 - 0.4 * frac) * rng.uniform(0.6, 1.0)
        return ax0, ay0, ax1, ay1

    low = []      # plan rects cut below this ledge (bites, floor holes): no rubble floats over them

    def cut(a0, b0, z0, a1, b1, z1, zf=None):
        if zf is not None and z0 < zf - 0.5:
            low.append((a0, b0, a1, b1))
        c = Solid.box(a0, b0, z0, a1, b1, z1, "void", subtract=True, tag="ruin")
        c.ledge_mat = "concrete_slab"
        S.append(c)

    regions = [region(1.0 - 0.38 * k) for k in range(levels)]
    for k in range(levels):                     # k = 0: the top storey, the widest bite
        j = storeys - 1 - k
        zf = max(16 * j, 6) if j == 0 else 16 * j
        a0, b0, a1, b1 = regions[k]
        if k + 1 < levels:                      # the next storey down's bite takes this ledge with it
            low.append(regions[k + 1])
        cut(a0, b0, zf, a1, b1, Hb + 2)
        # ragged: bites out of the break's inner edges, some reaching down the wall below
        for _ in range(5):
            bw, bd = rng.uniform(2, 6), rng.uniform(2, 6)
            drop = rng.uniform(0, 5) if j > 0 else rng.uniform(0, 3)
            if rng.random() < 0.5:
                bx = a0 - bw * 0.6 if sx > 0 else a1 - bw * 0.4 if sx < 0 else rng.uniform(a0, a1 - bw)
                by = rng.uniform(b0, b1 - bd)
            else:
                by = b0 - bd * 0.6 if sy > 0 else b1 - bd * 0.4 if sy < 0 else rng.uniform(b0, b1 - bd)
                bx = rng.uniform(a0, a1 - bw)
            cut(bx, by, zf - drop, bx + bw, by + bd, Hb + 2, zf)
        # the slab left at this floor is broken through too: a ragged hole down into the storey below
        if f.get("floor_holes", True):
            ia0, ib0 = max(a0, x0 + 3), max(b0, y0 + 3)
            ia1, ib1 = min(a1, x1 - 3), min(b1, y1 - 3)
            if ia1 - ia0 > 6 and ib1 - ib0 > 5:
                hw, hd = (ia1 - ia0) * rng.uniform(0.4, 0.7), (ib1 - ib0) * rng.uniform(0.4, 0.7)
                hx, hy = rng.uniform(ia0, ia1 - hw), rng.uniform(ib0, ib1 - hd)
                for q in range(3):
                    qw, qd = hw * rng.uniform(0.5, 1.0), hd * rng.uniform(0.5, 1.0)
                    qx, qy = rng.uniform(hx, hx + hw - qw), rng.uniform(hy, hy + hd - qd)
                    low.append((qx, qy, qx + qw, qy + qd))
                    h = Solid.box(qx, qy, max(1, zf - 14), qx + qw, qy + qd, zf + 1, "void", subtract=True, tag="ruin-floor")
                    h.ledge_mat = "void"
                    S.append(h)
        # rebar up from the slab's broken edge, bent every which way
        for _ in range(f.get("rebar", 5)):
            if rng.random() < 0.5 and sx != 0:
                rx, ry = (a0 + rng.uniform(0, 2)) if sx > 0 else (a1 - rng.uniform(0, 2)), rng.uniform(max(b0, y0 + 1), min(b1, y1 - 1))
            else:
                rx = rng.uniform(max(a0, x0 + 1), min(a1, x1 - 1))
                ry = (b0 + rng.uniform(0, 2)) if sy > 0 else (b1 - rng.uniform(0, 2)) if sy < 0 else rng.uniform(b0, b1)
            S.append(_rod(rx, ry, zf - 1, rng.uniform(3, 7), rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6),
                          "rebar", "rebar"))
        # rubble on this ledge
        for i in range(f.get("rubble", 10) // levels + 1):
            r = rng.uniform(1.2, 2.6)
            cx, cy = rng.uniform(max(a0, x0) + r + 1, min(a1, x1) - r - 1), rng.uniform(max(b0, y0) + r + 1, min(b1, y1) - r - 1)
            if any(l0 - r < cx < l1 + r and m0 - r < cy < m1 + r for l0, m0, l1, m1 in low):
                continue
            rock = _rock(cx, cy, r, zf - 0.5, r * rng.uniform(0.6, 1.0) + 0.5, int(f.get("seed", 0)), i + 10 * k)
            rock.mat = ("rubble", "rubble_dark")[i % 2]
            rock.uncut, rock.ledge_mat = True, None
            S.append(rock)
    return S


def rim_bites(rect, Hb, rim, parapet, f, mats):
    """Chunks knocked out of the parapet's top, on random walls."""
    seed = f.get("seed", 0)
    r = lambda k: hash01(k, seed, 93)
    out = []
    for k in range(f.get("count", 3)):
        wall = WALLS[int(r(k) * 4)]
        L = wall_length(rect, wall)
        bw = 3 + int(r(k + 10) * 4)
        u = int(r(k + 20) * max(1, L - bw))
        drop = int(r(k + 30) * 3)
        wl = Wall(rect, wall)
        wl.add((u, -1, Hb - parapet - 1 - drop, u + bw, rim + 1, Hb + 1), mats["trim"], "rim-bite", subtract=True,
               ledge_mat=mats["trim"])
        out += wl.solids
    return out


# --- roof equipment: block-local roof px (x, y) like a chimney; `base(x, y)` is the roof's top there
# (the deck on a flat roof, the slope on a pitched one). Things stand from the lowest point of the roof
# under them, so on a slope their downhill face shows a little more.

def _foot(rect, base, f, w, d):
    x0, y0, _, _ = rect
    x, y = x0 + f.get("x", 8), y0 + f.get("y", 8)
    zs = [base(a, b) for a in (x, x + w) for b in (y, y + d)]
    return x, y, min(zs) - 1, max(zs)


def _octagon(cx, cy, r, z0, z1, n=8):
    """Planes of an n-gon prism round (cx, cy), r px to each face, z0..z1."""
    P = [(0, 0, -1, -z0), (0, 0, 1, z1)]
    for k in range(n):
        a = 2 * np.pi * (k + 0.5) / n
        P.append((np.cos(a), np.sin(a), 0, np.cos(a) * cx + np.sin(a) * cy + r))
    return P


def _dome(cx, cy, r, z0, h, n=8, rings=3):
    """A faceted half-ellipsoid, r wide and h tall, standing on z0."""
    P = [(0, 0, -1, -z0)]
    for j in range(rings + 1):
        e = np.pi / 2 * j / rings
        for k in range(n if j < rings else 1):
            a = 2 * np.pi * (k + 0.5) / n
            nn = np.array([np.cos(e) * np.cos(a) / r, np.cos(e) * np.sin(a) / r, np.sin(e) / h])
            pt = np.array([cx + r * np.cos(e) * np.cos(a), cy + r * np.cos(e) * np.sin(a), z0 + h * np.sin(e)])
            P.append((*nn, nn @ pt))
    return P


def _housing(x, y, z0, z1, w, d, mat, side_mat):
    s = Solid.box(x, y, z0, x + w, y + d, z1, mat, tag="housing")
    s.face_mats = [(v, side_mat) for v in ((0, -1, 0), (0, 1, 0), (1, 0, 0), (-1, 0, 0))]
    return s


def _fan(cx, cy, r, top, tag):
    """A round fan grille sunk 1 px into a housing's top, the motor hub a light dot in the middle."""
    hole = Solid(_octagon(cx, cy, r, top - 1, top + 1), "grille", subtract=True, tag=tag)
    hole.ledge_mat = "grille"
    hub = Solid.box(np.floor(cx) - 0.5, np.floor(cy) - 0.5, top - 1, np.floor(cx) + 0.5, np.floor(cy) + 0.5,
                    top - 0.5, "equipment", tag="fan-hub")
    hub.ledge_mat, hub.uncut = None, True
    return [hole, hub]


def ac_unit(rect, base, f, mats):
    """A boxy condenser: louvred sides, a fan grille on top. w d h px (default 10 x 8 x 5)."""
    w, d, h = f.get("w", 10), f.get("d", 8), f.get("h", 5)
    x, y, z0, zt = _foot(rect, base, f, w, d)
    top = zt + h
    S = [_housing(x, y, z0, top, w, d, f.get("mat", "equipment"), "louvre")]
    S += _fan(x + w / 2, y + d / 2, min(w, d) / 2 - 1, top, "ac-fan")
    return S, []


def vent_fan(rect, base, f, mats):
    """A low square exhaust fan housing, most of its top a round grille. w d h (default 8 x 8 x 3)."""
    w, d, h = f.get("w", 8), f.get("d", 8), f.get("h", 3)
    x, y, z0, zt = _foot(rect, base, f, w, d)
    top = zt + h
    S = [_housing(x, y, z0, top, w, d, f.get("mat", "equipment"), f.get("mat", "equipment"))]
    S += _fan(x + w / 2, y + d / 2, min(w, d) / 2 - 1, top, "vent-fan")
    return S, []


def turbine_vent(rect, base, f, mats):
    """A whirlybird: a short round stub and a ribbed dome cap. r (default 3), h stub px (default 2)."""
    r, h = f.get("r", 3), f.get("h", 2)
    x, y, z0, zt = _foot(rect, base, f, 2 * r, 2 * r)
    cx, cy = x + r, y + r
    S = [Solid(_octagon(cx, cy, r - 1.5, z0, zt + h), "pipe", tag="turbine-stub"),
         Solid(_octagon(cx, cy, r, zt + h, zt + h + 2), "turbine", tag="turbine"),
         Solid(_dome(cx, cy, r, zt + h + 2, r * 0.7, n=12), "turbine", tag="turbine")]
    return S, []


def roof_hatch(rect, base, f, mats):
    """A raised curb and a lid; `open: true` stands the lid up on its hinges and shows the shaft."""
    w, d = f.get("w", 9), f.get("d", 8)
    x, y, z0, zt = _foot(rect, base, f, w, d)
    top = zt + f.get("h", 2)
    S = [Solid.box(x, y, z0, x + w, y + d, top, mats["trim"], tag="hatch-curb")]
    if f.get("open"):
        shaft = Solid.box(x + 1, y + 1, z0 - 6, x + w - 1, y + d - 1, top + 1, "void", subtract=True, tag="hatch")
        shaft.ledge_mat = "void"
        lid = Solid.box(x + 0.5, y + d - 1, top, x + w - 0.5, y + d, top + d - 2, f.get("mat", "metal_ribbed"), tag="hatch-lid")
        lid.ledge_mat, lid.uncut = None, True
        S += [shaft, lid]
    else:
        S.append(Solid.box(x + 0.5, y + 0.5, top, x + w - 0.5, y + d - 0.5, top + 1, f.get("mat", "metal_ribbed"),
                           tag="hatch-lid"))
    return S, []


def vent_pipe(rect, base, f, mats):
    """A plumbing stack: a thin round pipe, a wider cap. h px above the roof (default 5)."""
    r = f.get("r", 1)
    x, y, z0, zt = _foot(rect, base, f, 2 * r, 2 * r)
    cx, cy, top = x + r, y + r, zt + f.get("h", 5)
    m = f.get("mat", "pipe")
    return [Solid(_octagon(cx, cy, r, z0, top), m, tag="vent-pipe"),
            Solid(_octagon(cx, cy, r + 0.75, top - 1, top), m, tag="vent-cap")], []


def skylight(rect, base, f, mats):
    """A curb with a pane of glass sunk 1 px into it; `broken: true` shows the dark inside."""
    w, d = f.get("w", 10), f.get("d", 7)
    x, y, z0, zt = _foot(rect, base, f, w, d)
    top = zt + f.get("h", 2)
    S = [Solid.box(x, y, z0, x + w, y + d, top, mats["trim"], tag="skylight-curb")]
    pane = Solid.box(x + 1, y + 1, top - (6 if f.get("broken") else 1), x + w - 1, y + d - 1, top + 1,
                     "void" if f.get("broken") else "skylight_glass", subtract=True, tag="skylight")
    pane.ledge_mat = pane.mat
    S.append(pane)
    if not f.get("broken"):     # a glazing bar across the middle
        bar = Solid.box(x + w // 2, y + 1, top - 1, x + w // 2 + 1, y + d - 1, top - 0.5, mats["trim"], tag="skylight-bar")
        bar.ledge_mat, bar.uncut = None, True
        S.append(bar)
    return S, []


def _rock(cx, cy, r, z0, h, seed, k):
    """One lumpy stone: a faceted dome, a little squashed one way, its facets turned by seed."""
    turn = hash01(k, 1, seed) * np.pi
    sx = 0.75 + 0.5 * hash01(k, 2, seed)
    P = [(0, 0, -1, -z0)]
    for j in range(3):
        e = np.pi / 2 * j / 2.5
        for i in range(6 if j < 2 else 1):
            a = turn + 2 * np.pi * (i + 0.5 * j) / 6
            rx, ry = r * sx, r / sx
            nn = np.array([np.cos(e) * np.cos(a) / rx, np.cos(e) * np.sin(a) / ry, np.sin(e) / h])
            pt = np.array([cx + rx * np.cos(e) * np.cos(a), cy + ry * np.cos(e) * np.sin(a), z0 + h * np.sin(e)])
            P.append((*nn, nn @ pt))
    return Solid(P, "rock", tag="rock")


def roof_rocks(rect, base, f, mats):
    """A heap of loose stones (ballast washed into a pile, chunks of a broken parapet): `count`
    rocks (default 5) within w x d (default 10 x 8), bigger ones first, each its own tone and
    mostly clear of the others so the heap reads as stones."""
    w, d = f.get("w", 10), f.get("d", 8)
    x, y, _, _ = _foot(rect, base, f, w, d)
    seed = f.get("seed", 0)
    rng = np.random.default_rng([95, int(seed)])
    n = f.get("count", 5)
    S, placed = [], []
    for k in range(n):
        rr = f.get("size", 2.5) * (1 - 0.4 * k / max(1, n)) * rng.uniform(0.8, 1.2)
        for t in range(10):     # a few tries for a spot that doesn't bury an earlier stone
            cx = x + rr + rng.random() * max(0, w - 2 * rr)
            cy = y + rr + rng.random() * max(0, d - 2 * rr)
            if all(np.hypot(cx - px, cy - py) > rr + pr for px, py, pr in placed):
                break
        placed.append((cx, cy, rr))
        rock = _rock(cx, cy, rr, base(cx, cy) - 1, rr * rng.uniform(0.7, 1.0) + 1, seed, k)
        rock.mat = ("rock", "rock_dark", "rock_light")[k % 3]
        S.append(rock)
    return S, []


def _patch(rect, base, f, mat, tag):
    """A decal over w x d of the roof (block-local x, y), its shape the material's coverage."""
    w, d = f.get("w", 12), f.get("d", 8)
    x, y, z0, zt = _foot(rect, base, f, w, d)
    return [], [Solid.box(x, y, z0 - 1, x + w, y + d, zt + 2, f.get("mat", mat), tag=tag)]


def puddle(rect, base, f, mats):
    """Standing water on the deck: a dark, ragged-edged pool with a sky sheen."""
    return _patch(rect, base, f, "puddle", "puddle")


def moss_patch(rect, base, f, mats):
    """A clump of moss in one place (`roof_moss` covers the whole roof)."""
    return _patch(rect, base, f, "moss_patch", "moss-patch")


def stain(rect, base, f, mats):
    """A water stain / patched-over tar: the roof a tone darker in a ragged blob."""
    return _patch(rect, base, f, "roof_stain", "stain")


def scrap_sheet(rect, base, f, mats):
    """A loose sheet lying on the roof askew, one edge propped up on something: `mat` scrap_tin
    (default) or scrap_ply, w x d px, turned `angle` degrees (default by seed), `lift` px at one end."""
    w, d = f.get("w", 10), f.get("d", 7)
    x, y, z0, zt = _foot(rect, base, f, w, d)
    seed = f.get("seed", 0)
    ang = np.radians(f.get("angle", (hash01(2, seed, 97) - 0.5) * 50))
    lift = f.get("lift", 1.5)
    c, s_ = np.cos(ang), np.sin(ang)
    cx, cy = x + w / 2, y + d / 2
    ua, va = (c, s_), (-s_, c)          # the sheet's own axes
    slope = lift / w * (1 if hash01(1, seed, 97) < 0.5 else -1)
    k0 = zt - 0.5 + abs(slope) * w / 2  # its middle sits on the roof, one end up, one end down on it
    P = [(ua[0], ua[1], 0, ua[0] * cx + ua[1] * cy + w / 2), (-ua[0], -ua[1], 0, -(ua[0] * cx + ua[1] * cy) + w / 2),
         (va[0], va[1], 0, va[0] * cx + va[1] * cy + d / 2), (-va[0], -va[1], 0, -(va[0] * cx + va[1] * cy) + d / 2)]
    # top: z <= k0 + slope * (u - u_c) + 1, bottom: z >= k0 + slope * (u - u_c)
    uc = ua[0] * cx + ua[1] * cy
    P += [(-slope * ua[0], -slope * ua[1], 1, k0 + 1 - slope * uc), (slope * ua[0], slope * ua[1], -1, -(k0 - slope * uc))]
    sh = _uncut(P, f.get("mat", "scrap_tin"), "scrap-sheet")
    return [sh], []


def _turned(planes, tilt, c):
    """Planes authored round the origin, tipped `tilt` radians about x (local +z leans to -y, towards
    the camera), then moved to c."""
    ct, st = np.cos(tilt), np.sin(tilt)
    R = np.array([[1, 0, 0], [0, ct, -st], [0, st, ct]])
    out = []
    for nx, ny, nz, d in planes:
        n = R @ np.array([nx, ny, nz], float)
        out.append((*n, d + n @ np.asarray(c, float)))
    return out


def satellite_dish(rect, base, f, mats):
    """A dish on a short post, tipped up towards the south sky: r px (default 3.5), post h (default 3),
    `tilt` degrees from flat (default 50). The dish face is pale, its back the post's grey."""
    r, h = f.get("r", 3.5), f.get("h", 3)
    x, y, z0, zt = _foot(rect, base, f, 2, 2)
    S = [Solid(_octagon(x + 1, y + 1, 0.75, z0, zt + h), "pipe", tag="dish-post")]
    c = (x + 1, y + 1, zt + h + r * 0.6)
    dish = Solid(_turned(_octagon(0, 0, r, -0.5, 0.75, n=10), np.radians(f.get("tilt", 50)), c), "pipe", tag="dish")
    tl = np.radians(f.get("tilt", 50))
    dish.face_mats = [((0, -np.sin(tl), np.cos(tl)), "dish")]
    S.append(dish)
    arm = Solid(_turned([(1, 0, 0, 0.5), (-1, 0, 0, 0.5), (0, 1, 0, 0.5), (0, -1, 0, 0.5), (0, 0, 1, r * 0.9),
                         (0, 0, -1, -0.5)], np.radians(f.get("tilt", 50)), c), "pipe", tag="dish-arm")
    return S + [arm], []


def water_tank(rect, base, f, mats):
    """A stub of a water tank: staved drum on four legs, a low conical cap, cut short to stay inside
    the 3-tile cap. r px (default 6), legs px (default 4), drum h (default 8), `mat` (tank_wood)."""
    r, legs, h = f.get("r", 6), f.get("legs", 4), f.get("h", 8)
    x, y, z0, zt = _foot(rect, base, f, 2 * r, 2 * r)
    cx, cy = x + r, y + r
    S = []
    for dx in (-1, 1):
        for dy in (-1, 1):
            lx, ly = cx + dx * (r - 1.5), cy + dy * (r - 1.5)
            S.append(Solid.box(lx - 0.75, ly - 0.75, z0, lx + 0.75, ly + 0.75, zt + legs, mats["trim"], tag="tank-leg"))
    top = zt + legs + h
    S.append(Solid(_octagon(cx, cy, r, zt + legs, top, n=16), f.get("mat", "tank_wood"), tag="tank"))
    cap = Solid(_dome(cx, cy, r + 0.5, top, f.get("cap", 3), n=16, rings=2), f.get("cap_mat", "roof_tin"), tag="tank-cap")
    cap.axis = "x"
    S.append(cap)
    return S, []


def solar_panel(rect, base, f, mats):
    """A row of `count` panels (default 2) on a low frame, tipped up to the south: each w x d px
    (default 8 x 6), `tilt` degrees (default 25). `broken: true` shatters some of the cells."""
    w, d, n = f.get("w", 8), f.get("d", 6), f.get("count", 2)
    tl = np.radians(f.get("tilt", 25))
    x, y, z0, zt = _foot(rect, base, f, n * (w + 1), d)
    S = []
    for k in range(n):
        px = x + k * (w + 1)
        c = (px + w / 2, y + d / 2 * np.cos(tl), zt + 1 + d / 2 * np.sin(tl))
        P = _turned([(1, 0, 0, w / 2), (-1, 0, 0, w / 2), (0, 1, 0, d / 2), (0, -1, 0, d / 2), (0, 0, 1, 0.5),
                     (0, 0, -1, 0.5)], tl, c)
        broken = f.get("broken") and hash01(k, f.get("seed", 0), 99) < 0.7
        S.append(Solid(P, "solar_broken" if broken else "solar", tag="solar-panel"))
        S.append(Solid.box(px + 1, y + d - 2, z0, px + w - 1, y + d - 1, zt + 1 + d * np.sin(tl), mats["trim"],
                           tag="solar-frame"))
    return S, []


def antenna(rect, base, f, mats):
    """A mast stub with crossbars near the top: h px (default 12), `bars` (default 3), bar w (default 7)."""
    h, bars, bw = f.get("h", 12), f.get("bars", 3), f.get("w", 7)
    x, y, z0, zt = _foot(rect, base, f, 2, 2)
    cx, cy = x + 1, y + 1
    m = f.get("mat", "pipe")
    S = [Solid(_octagon(cx, cy, 0.6, z0, zt + h), m, tag="antenna-mast")]
    for k in range(bars):
        z = zt + h - 1 - 3 * k
        half = bw / 2 * (1 - 0.2 * k)
        S.append(Solid.box(cx - half, cy - 0.5, z - 1, cx + half, cy + 0.5, z, m, tag="antenna-bar"))
    return S, []


def dormer(rect, base, f, mats):
    """A dormer on a south slope (ridge x): a little gable-fronted box standing out of the roof with a
    window in its face, its own roof run back into the main one. Block-local x (left edge), y (its
    face; default 6 px in from the eave), w (default 14), h (face height above the slope at the face,
    default 8), pitch (default 0.9), window: {w, h, state} like auto windows."""
    from .roofs import _barges, _solid
    x0, y0, _, y1 = rect
    w, h, p = f.get("w", 14), f.get("h", 8), f.get("pitch", 0.9)
    x, yf = x0 + f.get("x", 8), y0 + f.get("y", 6)
    zf = base(x + w / 2, yf)
    ez = zf + h
    yr = (y0 + y1) / 2                   # back to the main ridge: the rest is buried in the roof
    wall, roof, trim = mats["wall"], mats["roof"], mats["trim"]
    S = [Solid.box(x, yf, zf - 3, x + w, yr, ez, wall, tag="dormer-wall")]
    xa, xb = x - 1, x + w + 1
    west_up, east_up = (-p, 0, 1, ez - p * xa), (p, 0, 1, ez + p * xb)
    S.append(_solid([(1, 0, 0, xb), (-1, 0, 0, -xa), (0, 1, 0, yr), (0, -1, 0, -(yf - 1)), west_up, east_up,
                     (0, 0, -1, -(ez - 2))], roof, "roof", faces=[((0, -1, 0), wall), ((0, 1, 0), wall),
                                                                  ((1, 0, 0), trim), ((-1, 0, 0), trim)], axis="y"))
    D = _barges(west_up, east_up, [(0, 1, 0, yf), (0, -1, 0, -(yf - 2)), (0, 0, -1, -(ez - 2))], (1, 0, 0, x + w / 2), trim)
    wl = Wall((x, yf, x + w, yr), "south")
    wf = {"w": 6, "h": 5, **f.get("window", {})}
    window(wl, mats, (w - wf["w"]) // 2, int(np.ceil(zf)) + 2, wf, f.get("seed", 0))
    return S + wl.solids, D + wl.decals


ROOF_FEATURES = {"ac_unit": ac_unit, "vent_fan": vent_fan, "turbine_vent": turbine_vent, "roof_hatch": roof_hatch,
                 "vent_pipe": vent_pipe, "skylight": skylight, "roof_rocks": roof_rocks, "puddle": puddle,
                 "moss_patch": moss_patch, "stain": stain, "scrap_sheet": scrap_sheet,
                 "satellite_dish": satellite_dish, "water_tank": water_tank, "solar_panel": solar_panel,
                 "antenna": antenna, "dormer": dormer}

SCATTER_SIZES = {"roof_rocks": (10, 8), "puddle": (12, 8), "moss_patch": (14, 10), "stain": (12, 8),
                 "scrap_sheet": (10, 7), "vent_pipe": (2, 2), "turbine_vent": (6, 6), "vent_fan": (8, 8),
                 "ac_unit": (10, 8)}


def roof_scatter(f, block_px, inset, seed):
    """`{type: roof_scatter, kinds: [...], count, seed}` -> that many roof features of those kinds at
    seeded spots on the block's roof, `inset` px in from its edges (past a parapet). Sizes jitter a little."""
    W, D = block_px
    rng = np.random.default_rng([int(seed), int(f.get("seed", 0))])
    kinds = f.get("kinds", ["roof_rocks", "puddle", "moss_patch", "stain"])
    out = []
    for _ in range(f.get("count", 3)):
        kind = kinds[rng.integers(len(kinds))]
        w, d = SCATTER_SIZES.get(kind, (8, 8))
        w, d = int(w * rng.uniform(0.8, 1.3)), int(d * rng.uniform(0.8, 1.3))
        if W - 2 * inset - w < 1 or D - 2 * inset - d < 1:
            continue
        g = {"type": kind, "block": f.get("block", 0), "x": int(rng.integers(inset, W - inset - w)),
             "y": int(rng.integers(inset, D - inset - d)), "seed": int(rng.integers(1 << 30))}
        if kind not in ("vent_pipe", "turbine_vent"):
            g.update(w=w, d=d)
        out.append(g)
    return out


# --- cross-cutting layers (opt-in): survivor fortification, painted symbols, graffiti, drips, north moss.
# Painted marks are pixel masks (rows top -> bottom) laid as 1 px decal runs: on a wall in the wall
# frame (1:1 with the screen when the wall faces the camera), on a roof as screen-aligned prisms so the
# letters stay square on any roof shape and in any facing.

LAYER_FEATURES = ("graffiti", "paint", "smear", "barricade", "drips")   # laid in model.py after the windows
SCRAP_MATS = ("layer_scrap_tin", "plate_rust", "layer_scrap_ply", "layer_scrap_galv")


def _scrap_sheet(wl, ua, ub, za, zb, tag, seed, v0=-1, mat=None):
    """A scrap sheet nailed flat over the wall from ua..ub, za..zb, hung a little askew."""
    r = lambda k: hash01(k, seed, 61)
    m = mat or SCRAP_MATS[int(r(0) * len(SCRAP_MATS))]
    t = (r(1) - 0.5) * 2
    _plank(wl, ua, za - 0.5 + t / 2, ub, za - 0.5 - t / 2, tag, m, v0=v0, thick=zb - za + 0.5)


def _glyph(rows):
    return np.array([[c == "#" for c in r] for r in rows], bool)


PAINT_GLYPHS = {k: _glyph(v) for k, v in {
    "A": [".#.", "#.#", "###", "#.#", "#.#"], "B": ["##.", "#.#", "##.", "#.#", "##."],
    "C": [".##", "#..", "#..", "#..", ".##"], "D": ["##.", "#.#", "#.#", "#.#", "##."],
    "E": ["###", "#..", "##.", "#..", "###"], "F": ["###", "#..", "##.", "#..", "#.."],
    "G": [".##", "#..", "#.#", "#.#", ".##"], "H": ["#.#", "#.#", "###", "#.#", "#.#"],
    "I": ["###", ".#.", ".#.", ".#.", "###"], "J": ["..#", "..#", "..#", "#.#", ".#."],
    "K": ["#.#", "#.#", "##.", "#.#", "#.#"], "L": ["#..", "#..", "#..", "#..", "###"],
    "M": ["#...#", "##.##", "#.#.#", "#...#", "#...#"], "N": ["#..#", "##.#", "#.##", "#..#", "#..#"],
    "O": ["###", "#.#", "#.#", "#.#", "###"], "P": ["##.", "#.#", "##.", "#..", "#.."],
    "Q": [".#.", "#.#", "#.#", "#.#", ".##"], "R": ["##.", "#.#", "##.", "#.#", "#.#"],
    "S": ["###", "#..", "###", "..#", "###"], "T": ["###", ".#.", ".#.", ".#.", ".#."],
    "U": ["#.#", "#.#", "#.#", "#.#", "###"], "V": ["#.#", "#.#", "#.#", "#.#", ".#."],
    "W": ["#...#", "#...#", "#.#.#", "##.##", "#...#"], "X": ["#.#", "#.#", ".#.", "#.#", "#.#"],
    "Y": ["#.#", "#.#", ".#.", ".#.", ".#."], "Z": ["###", "..#", ".#.", "#..", "###"],
    "!": ["#", "#", "#", ".", "#"], "-": ["...", "...", "###", "...", "..."],
    "1": [".#", "##", ".#", ".#", ".#"], "2": ["##.", "..#", ".#.", "#..", "###"],
    "3": ["##.", "..#", ".#.", "..#", "##."], "4": ["#.#", "#.#", "###", "..#", "..#"],
}.items()}

# symbols: `glyph: x | cross | arrow_l | arrow_r | arrow_u | arrow_d | circle_x`
PAINT_SYMBOLS = {k: _glyph(v) for k, v in {
    "x": ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
    "cross": ["..#..", "..#..", "#####", "..#..", "..#.."],
    "arrow_r": ["..#..", "...#.", "#####", "...#.", "..#.."],
    "arrow_l": ["..#..", ".#...", "#####", ".#...", "..#.."],
    "arrow_u": ["..#..", ".###.", "#.#.#", "..#..", "..#.."],
    "arrow_d": ["..#..", "..#..", "#.#.#", ".###.", "..#.."],
    "circle_x": [".###.", "##.##", "#.#.#", "##.##", ".###."],
}.items()}

PAINT_DRIPS = {"layer_paint_white": "layer_paint_white_drip", "layer_paint_red": "layer_paint_red_drip",
               "layer_blood": "layer_blood_drip"}


def text_mask(text=None, glyph=None, scale=1):
    """A painted word (PAINT_GLYPHS letters, spaces) or a symbol as a bool mask, `scale` px per pixel."""
    if glyph:
        m = PAINT_SYMBOLS[glyph]
    else:
        cols = []
        for ch in str(text).upper():
            if ch == " ":
                cols.append(np.zeros((5, 2), bool))
            else:
                if cols and cols[-1].shape[1] != 2:
                    cols.append(np.zeros((5, 1), bool))
                cols.append(PAINT_GLYPHS[ch])
        m = np.concatenate(cols, 1) if cols else np.zeros((5, 1), bool)
    return np.kron(m, np.ones((scale, scale), bool)).astype(bool)


TAG_LETTERS = "AEKNRSTXZ"


def tag_mask(seed, letters=None):
    """A spray tag: 3-4 letters, italic, each bobbing a pixel, run together over a swoosh underline."""
    r = lambda k: hash01(k, seed, 63)
    if letters is None:
        n = 3 + int(r(0) * 2)
        letters = "".join(TAG_LETTERS[int(r(1 + k) * len(TAG_LETTERS))] for k in range(n))
    gl = [PAINT_GLYPHS[c] for c in letters]
    W = sum(g.shape[1] for g in gl) + len(gl) + 5
    m = np.zeros((8, W), bool)
    x = 1
    for k, g in enumerate(gl):
        dy = int(r(10 + k) * 2)
        for row in range(5):
            sh = (4 - row) // 2                                  # italic: the top leans right
            m[row + dy, x + sh:x + sh + g.shape[1]] |= g[row]
        x += g.shape[1] + (1 if r(20 + k) < 0.7 else 0)
    m[7, 0:x] = True                                             # the swoosh under it, flicked up at the end
    m[6, x:x + 1] = True
    m[5, x + 1:x + 2] = True
    return m[:, :max(x + 2, 1)]


def throwup_mask(seed, letters=None):
    """A throw-up: 2-3 bubble letters (scale 2), filled, with a 1 px outline round them. -> (fill, outline)."""
    r = lambda k: hash01(k, seed, 64)
    if letters is None:
        n = 2 + int(r(0) * 2)
        letters = "".join("AEKNORSZ"[int(r(1 + k) * 8)] for k in range(n))
    fill = text_mask(letters, scale=2)
    fill = np.pad(fill, 1)
    near = fill.copy()
    near[1:] |= fill[:-1]
    near[:-1] |= fill[1:]
    near[:, 1:] |= fill[:, :-1]
    near[:, :-1] |= fill[:, 1:]
    return fill, near & ~fill


def _runs(row):
    out, x = [], 0
    while x < len(row):
        if row[x]:
            a = x
            while x < len(row) and row[x]:
                x += 1
            out.append((a, x))
        x += 1
    return out


def mask_on_wall(wl, mask, u, z, mat, tag, v0=-1):
    """Lay a mask on a wall: its bottom row at z, left column at u (painting what stands out to v0)."""
    H = mask.shape[0]
    for r in range(H):
        zz = z + H - 1 - r
        for a, b in _runs(mask[r]):
            wl.decal((u + a, v0, zz, u + b, 0.5, zz + 1), mat, tag)


def mask_on_roof(mask, centre, zc, ex, ey, clip, mat, tag):
    """A mask painted on a roof as seen from the camera: each run is a prism aligned with the screen
    (world x across, world y + z down the rows), so letters stay square on a slope and in every facing.
    centre = local (x, y) the mask's middle sits on, zc the roof's z there; ex / ey = the world x / y
    axes in local plan coords; clip = local (x0, y0, x1, y1, z0, z1) the prisms are held inside."""
    H, W = mask.shape
    cx, cy = round(centre[0]), round(centre[1])
    zc = round(zc)
    kx, ky = ex[0] * cx + ex[1] * cy, ey[0] * cx + ey[1] * cy
    x0, y0, x1, y1, z0, z1 = clip
    bound = [(-1, 0, 0, -x0), (1, 0, 0, x1), (0, -1, 0, -y0), (0, 1, 0, y1), (0, 0, -1, -z0), (0, 0, 1, z1)]
    out = []
    for r in range(H):
        s0 = H // 2 - 1 - r                                       # screen rows above the centre
        for a, b in _runs(mask[r]):
            ua, ub = a - W // 2, b - W // 2
            P = bound + [(ex[0], ex[1], 0, ub + kx), (-ex[0], -ex[1], 0, -(ua + kx)),
                         (ey[0], ey[1], 1, s0 + 1 + ky + zc), (-ey[0], -ey[1], -1, -(s0 + ky + zc))]
            out.append(Solid(P, mat, tag=tag))
    return out


def drip_box(u0, u1, z_top, length):
    """A wall-frame decal box that streak coverage runs down from: under a sill, a sign, a painted word."""
    return (u0, -1, max(0, z_top - length), u1, 0.5, z_top)


def free_spot(L, top, w, h, blocked, rng, zs=None, margin=2):
    """Somewhere on a wall of length L (wall top `top`) a w x h mark fits clear of `blocked`
    [(u0, z0, u1, z1)]: tries seeded spots on preferred heights `zs`; None if the wall is full."""
    zs = zs or [3, 5, 2]
    for z in zs:
        if z + h > top - 1:
            continue
        us = list(range(2, int(L - w - 1)))
        rng.shuffle(us)
        for u in us:
            if all(u + w + margin <= a or u - margin >= b or z + h + margin <= c or z - margin >= d
                   for a, c, b, d in blocked):
                return u, z
    return None


def barricade(wl, f, L, top, blocked, walls_free, seed):
    """Scrap piled against the foot of a wall where survivors dug in: sheets of tin, ply and rusted
    plate leaning on it side by side, a plank nailed across, filling the stretches between the
    ground-floor openings (`blocked`). f: h (default 9), u0 / u1 (default the whole wall)."""
    r = lambda k: hash01(k, seed, 67)
    h = min(f.get("h", 9), top - 2)
    lo, hi = f.get("u0", 1), f.get("u1", L - 1)
    low = sorted((a - 2, b + 2) for a, c, b, d in blocked if c < h + 2)
    spans, u = [], lo
    for a, b in low + [(hi, hi)]:
        if a - u >= 6:
            spans.append((u, min(a, hi)))
        u = max(u, b)
    k = 0
    for a, b in spans:
        u = a
        while b - u >= 4:
            w = int(5 + r(k) * 7)
            if b - (u + w) < 4:
                w = b - u
            if walls_free(u + w / 2, 2):
                ht = h - int(r(k + 100) * 4)
                t = (r(k + 200) - 0.5) * 3
                m = SCRAP_MATS[int(r(k + 300) * len(SCRAP_MATS))]
                # alternate sheets stand a half pixel further out, so overlaps are clean
                v0 = -1 if k % 2 == 0 else -0.5
                wl.add_planes([(-1, 0, 0, -u), (1, 0, 0, u + w), (0, -1, 0, -v0), (0, 1, 0, 0),
                               (0, 0, -1, 0), (t / w, 0, 1, ht + t / 2 + t / w * u)], m, "barricade")
            u += w - 1
            k += 1
        if b - a >= 10 and r(k + 400) < 0.7:        # a plank across the lot
            za = 3 + r(k + 500) * 2
            _plank(wl, a, za, b, za + (r(k + 600) - 0.5) * 2, "barricade-plank", BOARD_MATS[int(r(k + 700) * 3)], v0=-2)


def graffiti_marks(f, seed):
    """The masks for one graffiti feature: [(mask, mat)] in paint order, and its (w, h)."""
    style = f.get("style", "tag")
    s = int(f.get("seed", 0)) * 7919 + seed
    paints = ["layer_paint_black", "layer_paint_red", "layer_paint_blue", "layer_paint_white"]
    if style == "throwup":
        fill, line = throwup_mask(s, f.get("letters"))
        fm = f.get("mat", ("layer_paint_white", "layer_paint_yellow", "layer_paint_blue")[int(hash01(1, s, 65) * 3)])
        lm = f.get("outline", "layer_paint_black" if fm != "layer_paint_blue" else "layer_paint_white")
        return [(line, lm), (fill, fm)], fill.shape[::-1]
    m = tag_mask(s, f.get("letters"))
    return [(m, f.get("mat", paints[int(hash01(2, s, 65) * len(paints))]))], m.shape[::-1]


def smear(wl, u, z, f, seed):
    """A blood smear on the wall: a ragged blotch (w x h, default 8 x 5) with runs dripping off it."""
    w, h = f.get("w", 8), f.get("h", 5)
    wl.decal((u, -1, z, u + w, 0.5, z + h), f.get("mat", "layer_blood_smear"), "smear")
    wl.decal(drip_box(u + 1, u + w - 1, z + 1, f.get("length", 6)), f.get("drip_mat", "layer_blood_drip"), "smear-drip")
