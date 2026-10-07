"""Pitched roofs: gable, hip, shed (mono-pitch), quonset, saltbox, gambrel and mansard. Each is one convex solid over the block's
walls (plus walls under it), so the engine needs nothing new; the ridge decides which faces the
camera sees. `flat` roofs live in model.py (they share a parapet ring across blocks).

Spec (block or model `roof`): type, ridge x|y (gable, shed, quonset; default along the longer side),
pitch (rise per px of run, default 0.6), overhang px (eaves past the walls, default 2), fascia px
(the eave board, default 2), low: south|north (shed: which side the roof falls to, default north).
saltbox: ridge_at (0..1 across the span from the front, default 0.35), pitch the front slope's.
gambrel: pitch_low (the steep lower slopes, default 1.4; past 1.5 a side-on slope turns to inner lines), knee (the lower slopes' share of each half
span, default 0.35), pitch the upper slopes'. mansard: the same on all four sides, `pitch` the cap's
(default 0.25; 0 = a flat cap). extend: {north|south|east|west: px} runs the roof past the block
along its ridge (not the walls), into a neighbouring block's roof, so the two meet in a valley.
spire: a pyramid on a tower, `sides` 4 or 8 (default 4), `height` px above the eaves (default 1.5x the
tower's width), `cut` px (a broken-off stub: flat at that height). Spires are `smooth` (no inner
lines down their steep faces). barrel: an arch across the span from eave to eave, `rise` px above
the eaves (default 0.4 of the half span; past ~0.6 the eaves get steep), `facets` (default 10).
dome (opt-in): a faceted half ellipsoid, `rise`, `sides`, `rings`, optional `lantern`. chamfer (opt-in, any
pitched type): the walls' corners cut at 45 degrees, px.
Eaves overhang by insetting the walls, so the roof still sits exactly on the footprint's cells.
"""
import numpy as np

from .geometry import Solid


N, S_, E, W_ = (0, 1, 0), (0, -1, 0), (1, 0, 0), (-1, 0, 0)


def _solid(planes, mat, tag, faces=(), axis=None):
    """`faces`: [(outward normal, mat)] for the solid's vertical faces (gable ends, eave boards)."""
    s = Solid(planes, mat, tag=tag)
    s.face_mats, s.axis = list(faces), axis
    return s


def _barges(up_a, up_b, end_planes, mid_plane, trim):
    """Barge boards down both sloped edges of one gable end: a band under each slope, split at the ridge."""
    nx, ny, nz, d = mid_plane
    return [_band(up_a, 2.5, end_planes + [mid_plane], trim, "barge"),
            _band(up_b, 2.5, end_planes + [(-nx, -ny, -nz, -d)], trim, "barge")]


def _band(planes_top, thick, extra, mat, tag):
    """A decal band `thick` px deep under one sloped plane (a barge board along a gable's edge)."""
    nx, ny, nz, d = planes_top
    return Solid([planes_top, (-nx, -ny, -nz, -d + thick * nz)] + extra, mat, tag=tag)


def _profile(axis, lo, hi, e, segs_lo, segs_hi):
    """Sloped planes across `axis` ('x' or 'y'), rising from both eaves at height e: each side a list of
    (pitch, run px from the eave, or None for the last) going inwards. Returns the planes in order
    across, from the lo eave to the hi eave (convex as long as the pitches fall going in)."""
    k = 0 if axis == "x" else 1

    def plane(nc, d):
        n = [0.0, 0.0, 1.0]
        n[k] = nc
        return (*n, d)
    out_lo, out_hi = [], []
    a, z = lo, e
    for p, run in segs_lo:          # z <= z + p (c - a)
        out_lo.append(plane(-p, z - p * a))
        if run is not None:
            a, z = a + run, z + p * run
    a, z = hi, e
    for p, run in segs_hi:          # z <= z + p (a - c)
        out_hi.append(plane(p, z + p * a))
        if run is not None:
            a, z = a - run, z + p * run
    return out_lo + out_hi[::-1]


def _end_barges(planes, axis, ends, trim):
    """Barge boards down the sloped edges of a gable end: under each plane, over the stretch of `axis`
    where it is the roof's top (between where it meets its neighbours)."""
    k = 0 if axis == "x" else 1
    cuts = []
    for a, b in zip(planes, planes[1:]):
        cuts.append((a[3] - b[3]) / (a[k] - b[k]))
    out = []
    for i, pl in enumerate(planes):
        lim = []
        if i > 0:
            n = [0, 0, 0]
            n[k] = -1
            lim.append((*n, -cuts[i - 1]))
        if i < len(cuts):
            n = [0, 0, 0]
            n[k] = 1
            lim.append((*n, cuts[i]))
        out.append(_band(pl, 2.5, ends + lim, trim, "barge"))
    return out


def pitched(rect, Hw, spec, mats):
    """Solids and decals for a pitched block. Returns (solids, decals, info) where info has `top`
    (highest z), `deck` (where a chimney or a fallen beam starts), `wall_top` (features below it) and
    `walls` (the walls' rect, inset under the eaves: where doors and windows go)."""
    x0, y0, x1, y1 = rect
    kind = spec["type"]
    s = float(spec.get("pitch", 0.6))
    ov = int(spec.get("overhang", 2))
    t = int(spec.get("fascia", 2))
    ridge = spec.get("ridge", "x" if (x1 - x0) >= (y1 - y0) else "y")
    wall, roof, trim = mats["wall"], mats["roof"], mats["trim"]
    S, D = [], []
    # The eave board sits ON the wall top (Hw .. Hw + t at the footprint edge) and the slopes rise from
    # there, so an overhang hides as little of a one-storey wall as possible.
    e = Hw + t
    bottom = (0, 0, -1, -Hw)
    # `extend` runs the roof on past the block along its ridge, into a neighbour's roof: two gables
    # meeting in a valley (an L or T house), a garage roof run into the house's slope
    ext = spec.get("extend", {})
    ex0, ex1 = x0 - ext.get("west", 0), x1 + ext.get("east", 0)
    ey0, ey1 = y0 - ext.get("south", 0), y1 + ext.get("north", 0)
    xb = [(1, 0, 0, ex1), (-1, 0, 0, -ex0)]
    yb = [(0, 1, 0, ey1), (0, -1, 0, -ey0)]
    south_up, north_up = (0, -s, 1, e - s * y0), (0, s, 1, e + s * y1)     # rising from the south / north eave
    west_up, east_up = (-s, 0, 1, e - s * x0), (s, 0, 1, e + s * x1)

    if kind == "gable" and ridge == "x":
        walls = (x0, y0 + ov, x1, y1 - ov)
        S.append(_solid(xb + yb + [south_up, north_up, bottom], roof, "roof",
                        faces=[(S_, trim), (N, trim), (E, wall), (W_, wall)], axis="x"))
        ym = (y0 + y1) / 2
        for xe in (ex0, ex1):   # both gable ends, seen when the house is turned
            ends = [(1, 0, 0, xe + 1), (-1, 0, 0, -(xe - 1))]
            D += _barges(south_up, north_up, ends, (0, 1, 0, ym), trim)
        top = e + s * (y1 - y0) / 2
    elif kind == "gable":
        walls = (x0 + ov, y0, x1 - ov, y1)
        S.append(_solid(xb + yb + [west_up, east_up, bottom], roof, "roof",
                        faces=[(S_, wall), (N, wall), (E, trim), (W_, trim)], axis="y"))
        xm = (x0 + x1) / 2
        for ye in (ey0, ey1):
            ends = [(0, 1, 0, ye + 1), (0, -1, 0, -(ye - 1))]
            D += _barges(west_up, east_up, ends, (1, 0, 0, xm), trim)
        top = e + s * (x1 - x0) / 2
    elif kind == "hip":
        walls = (x0 + ov, y0 + ov, x1 - ov, y1 - ov)
        S.append(_solid(xb + yb + [west_up, east_up, south_up, north_up, bottom], roof, "roof",
                        faces=[(S_, trim), (N, trim), (E, trim), (W_, trim)],
                        axis="x" if x1 - x0 >= y1 - y0 else "y"))
        top = e + s * min(x1 - x0, y1 - y0) / 2
    elif kind == "shed":
        low = spec.get("low", "north")
        walls = (x0, y0 + ov, x1, y1 - ov)
        if low == "north":     # tall front, the roof falling away from the camera
            S.append(_solid(xb + yb + [north_up, bottom], roof, "roof",
                            faces=[(S_, wall), (N, trim), (E, wall), (W_, wall)], axis="x"))
        else:                  # low front, the roof rising to the back
            S.append(_solid(xb + yb + [south_up, bottom], roof, "roof",
                            faces=[(S_, trim), (N, wall), (E, wall), (W_, wall)], axis="x"))
        top = e + s * (y1 - y0)
    elif kind == "quonset":
        # a half cylinder (a half ellipse, Hw tall) along the ridge; the ends are walls
        n = int(spec.get("facets", 12))
        if ridge == "y":
            c, R = (x0 + x1) / 2, (x1 - x0) / 2
            P = yb + [(0, 0, -1, 0)]
            for k in range(n + 1):
                a = np.pi * k / n
                nn = np.array([np.cos(a) / R, 0, np.sin(a) / Hw])
                pt = np.array([c + R * np.cos(a), 0, Hw * np.sin(a)])
                P.append((*nn, nn @ pt))
        else:
            c, R = (y0 + y1) / 2, (y1 - y0) / 2
            P = xb + [(0, 0, -1, 0)]
            for k in range(n + 1):
                a = np.pi * k / n
                nn = np.array([0, np.cos(a) / R, np.sin(a) / Hw])
                pt = np.array([0, c + R * np.cos(a), Hw * np.sin(a)])
                P.append((*nn, nn @ pt))
        ends = [(S_, wall), (N, wall)] if ridge == "y" else [(E, wall), (W_, wall)]
        S.append(_solid(P, roof, "quonset", faces=ends, axis=ridge))
        return S, D, {"top": Hw, "deck": Hw - 4, "wall_top": Hw * 0.55, "walls": rect, "surface": surface(S)}
    elif kind in ("saltbox", "gambrel"):
        across = "y" if ridge == "x" else "x"
        lo, hi = (y0, y1) if ridge == "x" else (x0, x1)
        span = hi - lo
        if kind == "saltbox":
            at = float(spec.get("ridge_at", 0.35))
            segs_lo, segs_hi = [(s, None)], [(s * at / (1 - at), None)]
        else:
            pl, kn = float(spec.get("pitch_low", 1.4)), float(spec.get("knee", 0.35)) * span / 2
            segs_lo = segs_hi = [(pl, kn), (s, None)]
        P = _profile(across, lo, hi, e, segs_lo, segs_hi)
        if ridge == "x":
            walls = (x0, y0 + ov, x1, y1 - ov)
            faces = [(S_, trim), (N, trim), (E, wall), (W_, wall)]
            ends = [[(1, 0, 0, xe + 1), (-1, 0, 0, -(xe - 1))] for xe in (ex0, ex1)]
        else:
            walls = (x0 + ov, y0, x1 - ov, y1)
            faces = [(S_, wall), (N, wall), (E, trim), (W_, trim)]
            ends = [[(0, 1, 0, ye + 1), (0, -1, 0, -(ye - 1))] for ye in (ey0, ey1)]
        roof_s = _solid(xb + yb + P + [bottom], roof, "roof", faces=faces, axis=ridge)
        S.append(roof_s)
        for en in ends:
            D += _end_barges(P, across, en, trim)
        top = roof_s.vertices()[:, 2].max()
    elif kind == "barrel":
        # a segment of a circle through both eaves and the crown, as facets tangent to it
        across = "y" if ridge == "x" else "x"
        lo, hi = (y0, y1) if ridge == "x" else (x0, x1)
        a = (hi - lo) / 2
        rise = float(spec.get("rise", 0.4 * a))
        R = (a * a + rise * rise) / (2 * rise)
        zc, mid = e + rise - R, (lo + hi) / 2
        th0 = np.arcsin(min(1.0, a / R))
        n = int(spec.get("facets", 10))
        k = 0 if across == "x" else 1
        P = []
        for j in range(n + 1):
            th = -th0 + 2 * th0 * j / n
            nn = [0.0, 0.0, np.cos(th)]
            nn[k] = np.sin(th)
            pt = [0.0, 0.0, zc + R * np.cos(th)]
            pt[k] = mid + R * np.sin(th)
            P.append((*nn, float(np.dot(nn, pt))))
        if ridge == "x":
            walls = (x0, y0 + ov, x1, y1 - ov)
            faces = [(S_, trim), (N, trim), (E, wall), (W_, wall)]
            ends = [[(1, 0, 0, xe + 1), (-1, 0, 0, -(xe - 1))] for xe in (ex0, ex1)]
        else:
            walls = (x0 + ov, y0, x1 - ov, y1)
            faces = [(S_, wall), (N, wall), (E, trim), (W_, trim)]
            ends = [[(0, 1, 0, ye + 1), (0, -1, 0, -(ye - 1))] for ye in (ey0, ey1)]
        S.append(_solid(xb + yb + P + [bottom], roof, "roof", faces=faces, axis=ridge))
        for en in ends:
            D += _end_barges(P, across, en, trim)
        top = e + rise
    elif kind == "spire":
        walls = (x0 + ov, y0 + ov, x1 - ov, y1 - ov)
        cx, cy, r = (x0 + x1) / 2, (y0 + y1) / 2, min(x1 - x0, y1 - y0) / 2
        h = float(spec.get("height", 1.5 * 2 * r))
        p = h / r
        n = int(spec.get("sides", 4))
        P = []
        for k in range(n):
            a = 2 * np.pi * k / n
            ux, uy = np.cos(a), np.sin(a)
            P.append((p * ux, p * uy, 1, e + p * r + p * (ux * cx + uy * cy)))
        if spec.get("cut"):
            P.append((0, 0, 1, e + float(spec["cut"])))
        sp = _solid(xb + yb + P + [bottom], roof, "roof", axis="x")     # steep faces: no eave-board face_mats
        sp.smooth = True
        S.append(sp)
        if spec.get("cut"):     # snapped off: the stub is hollow, the dark inside showing
            zc = e + float(spec["cut"])
            ri = r - (zc - e) / p - 2
            if ri > 1:
                hol = Solid([(np.cos(2 * np.pi * k / n), np.sin(2 * np.pi * k / n), 0,
                              ri + np.cos(2 * np.pi * k / n) * cx + np.sin(2 * np.pi * k / n) * cy) for k in range(n)]
                            + [(0, 0, -1, -(zc - 6)), (0, 0, 1, zc + 1)], "void", subtract=True, tag="spire-stub")
                hol.ledge_mat = "void"
                S.append(hol)
        top = e + min(h, float(spec.get("cut") or h))
    elif kind == "dome":
        # a glass conservatory dome: facets tangent to a half ellipsoid (radius the walls' half span,
        # `rise` px tall) sitting on the wall top, `sides` round x `rings` up; an optional `lantern`
        # (a small glazed drum with a pointed cap) on the crown
        walls = (x0 + ov, y0 + ov, x1 - ov, y1 - ov)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        r = min(x1 - x0, y1 - y0) / 2
        h = float(spec.get("rise", r))
        n, m = int(spec.get("sides", 16)), int(spec.get("rings", 5))
        P = []
        for j in range(m):
            el = (np.pi / 2) * (j + 0.5) / m
            for k in range(n):
                az = 2 * np.pi * (k + 0.5 * (j % 2)) / n
                pt = np.array([cx + r * np.cos(el) * np.cos(az), cy + r * np.cos(el) * np.sin(az), e + h * np.sin(el)])
                nn = np.array([(pt[0] - cx) / r ** 2, (pt[1] - cy) / r ** 2, (pt[2] - e) / h ** 2])
                nn /= np.linalg.norm(nn)
                P.append((*nn, float(nn @ pt)))
        P.append((0, 0, 1, e + h))
        dm = _solid(xb + yb + P + [bottom], roof, "roof", axis="x")
        dm.smooth = True
        S.append(dm)
        top = e + h
        lan = spec.get("lantern")
        if lan:
            lr, lh, lc = float(lan.get("r", 0.22 * r)), float(lan.get("h", 6)), float(lan.get("cap", 6))
            z0 = e + h - 2
            ring = [(np.cos(2 * np.pi * (k + 0.5) / 8), np.sin(2 * np.pi * (k + 0.5) / 8)) for k in range(8)]
            S.append(_solid([(ux, uy, 0, lr + ux * cx + uy * cy) for ux, uy in ring]
                            + [(0, 0, -1, -z0), (0, 0, 1, z0 + lh)], wall, "lantern"))
            p = lc / (lr + 1)
            cap = _solid([(p * ux, p * uy, 1, z0 + lh + lc + p * (ux * cx + uy * cy)) for ux, uy in ring]
                         + [(0, 0, -1, -(z0 + lh))], lan.get("cap_mat", trim), "lantern-cap", axis="x")
            cap.smooth = True
            S.append(cap)
            top = z0 + lh + lc
    elif kind == "mansard":
        walls = (x0 + ov, y0 + ov, x1 - ov, y1 - ov)
        pl, kn = float(spec.get("pitch_low", 1.4)), float(spec.get("knee", 0.35))
        cap = float(spec.get("pitch", 0.25))
        P = []
        for ax, lo, hi in (("x", x0, x1), ("y", y0, y1)):
            run = kn * min(x1 - x0, y1 - y0) / 2
            segs = [(pl, run), (cap, None)] if cap > 0 else [(pl, run)]
            P += _profile(ax, lo, hi, e, segs, segs)
        if cap <= 0:
            P.append((0, 0, 1, e + pl * kn * min(x1 - x0, y1 - y0) / 2))
        roof_s = _solid(xb + yb + P + [bottom], roof, "roof", faces=[(S_, trim), (N, trim), (E, trim), (W_, trim)],
                        axis="x" if x1 - x0 >= y1 - y0 else "y")
        S.append(roof_s)
        top = roof_s.vertices()[:, 2].max()
    else:
        raise ValueError(f"unknown roof type {kind!r}")
    S.insert(0, Solid.box(walls[0], walls[1], 0, walls[2], walls[3], Hw, wall, tag="wall"))
    if spec.get("chamfer"):
        # opt-in: the walls' four corners cut off at 45 degrees, `chamfer` px along each wall (an
        # octagonal rotunda, pavilion or kiosk); only the wall solid, so the roof decides its own plan
        c = float(spec["chamfer"])
        wx0, wy0, wx1, wy1 = walls
        S[0] = S[0].clipped(np.array([[1, 1, 0, wx1 + wy1 - c], [-1, 1, 0, -wx0 + wy1 - c],
                                      [1, -1, 0, wx1 - wy0 - c], [-1, -1, 0, -wx0 - wy0 - c]], float))
    return S, D, {"top": top, "deck": top - 6, "wall_top": Hw, "walls": walls, "surface": surface(S[1:])}


def surface(solids):
    """z of the roof top at model-local (x, y) px, the highest of the solids' upper faces there:
    where a roof accessory stands."""
    ups = [s.planes[s.planes[:, 2] > 0.05] for s in solids]

    def z(x, y):
        return max(((P[:, 3] - P[:, 0] * x - P[:, 1] * y) / P[:, 2]).min() for P in ups)
    return z
