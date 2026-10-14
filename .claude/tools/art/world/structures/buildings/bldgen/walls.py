"""Wall relief (opt-in): storey ledges and a varied base.

Both are built on the wall that faces the camera in the current facing (a wall turned away is never
seen, an edge-on one would only notch the outline), in the wall frame of features.py, from real solids
that never leave the sprite by more than the 1 px clip allowance.

`ledge: {w: 1-3, mat, storeys}` a cornice at each storey line k * 16 of a multi-storey block (h1 has none).
`base: {kinds: [plinth, footing, curb, bevel, panels], seed}` seeded segments along the foot of the wall
that step the bottom of the wall up and out by 1-2 px.
"""
from pathlib import Path

import numpy as np
import yaml

from . import features as ft
from .geometry import Solid

TILE = 16
ROOT = Path(__file__).resolve().parent.parent
KINDS = ("plinth", "footing", "curb", "bevel", "panels")
LEDGE_T = 2            # px the cornice is tall (its front face)

_PAL = None


def _palette():
    global _PAL
    if _PAL is None:
        _PAL = yaml.safe_load((ROOT / "palettes" / "buildings.yaml").read_text())
    return _PAL


def front_wall(sv):
    """The model wall that faces the camera, from the model-local direction towards it."""
    sx, sy = int(round(sv[0])), int(round(sv[1]))
    return {(0, -1): "south", (0, 1): "north", (1, 0): "east", (-1, 0): "west"}[(sx, sy)]


def _runs(free, min_len):
    """[(u0, u1)] of consecutive True entries of a 1-D bool array, at least min_len long."""
    out, u, n = [], 0, len(free)
    while u < n:
        if free[u]:
            v = u
            while v < n and free[v]:
                v += 1
            if v - u >= min_len:
                out.append((u, v))
            u = v
        else:
            u += 1
    return out


def _free_mask(L, blocked, z0, z1, covered):
    """Per-px (u = 0..L-1) True where no blocked box overlaps the rows z0..z1 and `covered(u)` is open air."""
    free = np.ones(L, bool)
    for a, bz0, b, bz1 in blocked:
        if bz0 < z1 and bz1 > z0:
            free[max(int(np.floor(a)), 0):max(int(np.ceil(b)), 0)] = False
    for u in range(L):
        if free[u] and not covered(u):
            free[u] = False
    return free


def ledges(spec, rect, wall, wall_top, mat, blocked, open_air, fascia_top=None):
    """Cornice solids on one wall: ([Solid], [decal], storeys placed). `blocked` is the wall's feature boxes
    (u0, z0, u1, z1); `open_air(u, z)` is False where another block stands against the wall.
    The cornice covers the wall rows a - w .. b on screen (front face a..b - ... , lit top face on top);
    its z (b = k*16 + 1, up to two px higher) is picked per storey so it clears the most features."""
    w = int(min(3, max(1, spec.get("w", 2))))
    t = int(spec.get("t", 1 if w == 3 else LEDGE_T))    # 3 px out leaves a 1 px front face: the band between the window rows is 4 rows
    L = ft.wall_length(rect, wall)
    storeys = spec.get("storeys", True)
    wl = ft.Wall(rect, wall)
    placed = []
    k = 1
    while k * TILE + 4 <= wall_top:
        zk = k * TILE
        if storeys is True or storeys == "all" or k in storeys:
            best = None
            for s in (0, 1, 2, 3, -1):
                b = zk + 1 + s
                a = b - t
                free = _free_mask(L, blocked, a - w, b, lambda u, a=a: open_air(u, a))
                runs = _runs(free, 8)
                score = sum(v - u for u, v in runs)
                if best is None or score > best[0]:
                    best = (score, a, b, runs)
            score, a, b, runs = best
            for u0, u1 in runs:
                wl.add((u0, -w, a, u1, 0, b), mat, "ledge")
                wl.solids[-1].no_cast = True      # the real shadow of a 3 px cornice runs 10 px down the wall
                wl.decal((u0, -1, a - w - {1: 2, 2: 1, 3: 2}[w], u1, 0.5, a - w), "ledge_shadow", "ledge-shade")
            if runs:
                placed.append(k)
                blocked.append((0, a - w, L, b))
        k += 1
    return wl.solids, wl.decals, placed


# --- base ------------------------------------------------------------------------------------------

def box_limit(rect, wall, b, near=3, top=6):
    """(u0, u1, z0) for a local box (x0, y0, z0, x1, y1, z1) standing on this wall's face near the ground
    (a bay, a door part, a hatch): the base must not reach above its bottom. None if it is elsewhere."""
    x0, y0, x1, y1 = rect
    bx0, by0, bz0, bx1, by1, bz1 = b
    if bz0 >= top:
        return None
    bz0 = 0 if bz0 <= 1 else bz0       # a doorway's sill: nothing in front of the whole opening
    if wall == "south" and by0 <= y0 + near and by1 >= y0 - near:
        return (bx0 - x0 - 1, bx1 - x0 + 1, bz0)
    if wall == "north" and by1 >= y1 - near and by0 <= y1 + near:
        return (x1 - bx1 - 1, x1 - bx0 + 1, bz0)
    if wall == "east" and bx1 >= x1 - near and bx0 <= x1 + near:
        return (by0 - y0 - 1, by1 - y0 + 1, bz0)
    if wall == "west" and bx0 <= x0 + near and bx1 >= x0 - near:
        return (y1 - by1 - 1, y1 - by0 + 1, bz0)
    return None


def _lum(pal, matname):
    m = pal["materials"][matname]
    return float(np.mean(pal["ramps"][m["ramp"]][2]))


def base_mats(pal, wall_mat, rng):
    """(plinth, footing, panel mats, curb) for a wall: light base on dark walls, dark on light ones."""
    lum = _lum(pal, wall_mat)
    light = ["base_pale", "base_stone"]
    dark = ["base_dark", "base_dark2"]
    main = (light if lum < 100 else dark)[int(rng.integers(2))]
    foot = "base_dark" if lum < 100 else "base_dark2"
    if main == foot:
        foot = "base_dark2" if foot == "base_dark" else "base_dark"
    panels = ["block_base", "base_panel"] if lum >= 100 else ["base_pale", "block_base"]
    return main, foot, panels, "base_curb"


def _segments(L, rng, lo=6, hi=16):
    out, u = [], 0
    while u < L:
        n = int(rng.integers(lo, hi + 1))
        if L - (u + n) < lo:
            n = L - u
        out.append((u, u + n))
        u += n
    return out


def base(spec, rect, wall, wall_mat, limits, open_air, avoid, seed, block, hmax=5, flush=False):
    """Foot-of-wall solids on one wall: (solids, decals, segments [(u0, u1, hp)]).
    Segments of 6-16 px along the wall each get a profile of the enabled kinds, from the seeded rng
    (same in every facing). A proud profile stands 1 px out of the wall (its top is a lit row);
    `panels` may instead sit flush with the wall bottom raised 1-2 px (a notch cut under them), which
    steps the silhouette up. `limits` is [(u0, u1, z)]: nothing may reach above z there (a window's
    sill, a door's frame); `avoid` is [(u0, u1)] that stay clear (the door's cell). `flush`: the wall is
    not the building's front edge, so a 1 px proud strip would land in a cell with no footprint: the
    profiles are painted on the wall face instead (no lit top row, no splay)."""
    kinds = [k for k in spec.get("kinds", KINDS) if k in KINDS]
    L = ft.wall_length(rect, wall)
    rng = np.random.default_rng([int(spec.get("seed", seed)), 6006, block, ft.WALLS.index(wall)])
    pal = _palette()
    main, foot, panels, curb = base_mats(pal, wall_mat, rng)
    mats = spec.get("mats") or {}
    main, foot, curb = mats.get("plinth", main), mats.get("footing", foot), mats.get("curb", curb)
    panels = mats.get("panels", panels)
    ceil = np.full(L, hmax)
    for a, b, z in limits + [(a, b, 0) for a, b in avoid]:
        lo, hi = max(int(np.floor(a)), 0), max(int(np.ceil(b)), 0)
        ceil[lo:hi] = np.minimum(ceil[lo:hi], z)
    free = np.array([ceil[u] >= 1 and open_air(u, 2) for u in range(L)])
    wl = ft.Wall(rect, wall)
    if flush:
        def add(box, mat, tag):
            wl.decal((box[0], -1, box[2], box[3], 0.5, box[5]), mat, tag)
    else:
        add = wl.add
    cuts = []           # wall cut away below z under a stepped-up segment: the ground shows
    segs = []           # (u0, u1, hp) of what stands at the foot, for the layers
    steps = [k for k in kinds if k in ("footing", "curb", "panels")]
    for u0, u1 in _segments(L, rng):
        for r0, r1 in _runs(free[u0:u1], 3):
            a, b = u0 + r0, u0 + r1
            m = int(ceil[a:b].min())
            kind = kinds[int(rng.integers(len(kinds)))] if kinds else None
            roll = rng.random()
            if roll < 0.08 or not kinds:                                  # plain wall now and then
                continue
            if roll < 0.30 and steps:                                     # the wall stepped up 1-2 px
                cuts.append((a, b, min(int(rng.integers(1, 3)), m)))
                continue
            if m < 2:
                continue
            if kind == "plinth":
                hp = min(int(rng.integers(3, 6)), m)
                add((a, -1, 0, b, 0, hp), main, "base-plinth")
            elif kind == "footing":
                hp = min(int(rng.integers(2, 4)), m)
                add((a, -1, 0, b, 0, hp), foot, "base-footing")
            elif kind == "curb":
                hp = 2
                add((a, -1, 0, b, 0, hp), curb, "base-curb")
            elif kind == "bevel":
                hp = min(int(rng.integers(4, 6)), m)
                c = np.sqrt(0.5)       # a 45 degree splay: z - v <= hp, v = -1 .. 0 (proud is negative)
                if flush:
                    add((a, -1, 0, b, 0, hp), main, "base-bevel")
                else:
                    wl.add_planes([(-1, 0, 0, -a), (1, 0, 0, b), (0, -1, 0, 1), (0, 1, 0, 0), (0, 0, -1, 0),
                                   (0, -c, c, c * hp)], main, "base-bevel")
            else:                                                         # panels
                x = a
                while x < b:
                    pw = int(rng.integers(5, 10))
                    if b - (x + pw) < 4:
                        pw = b - x
                    hp = min(int(rng.integers(3, 6)), int(ceil[x:x + pw].min()))
                    mat = panels[int(rng.integers(len(panels)))]
                    if hp >= 2 and rng.random() < 0.55:                   # a proud panel
                        add((x, -1, 0, x + pw, 0, hp), mat, "base-panel")
                    elif hp >= 2:                                         # flush, the bottom raised: a step up
                        zb = min(1 if rng.random() < 0.6 else 2, hp - 1)
                        wl.decal((x, -1, zb, x + pw, 0.5, hp), mat, "base-panel")
                        cuts.append((x, x + pw, zb))
                    segs.append((x, x + pw, hp))
                    x += pw
                continue
            segs.append((a, b, hp))
    notches = [Solid.box(*ft.to_local(rect, wall, (a, -1, -1, b, 3, zb)), "void", subtract=True, tag="base-notch")
               for a, b, zb in cuts]
    return wl.solids + notches, wl.decals, segs
