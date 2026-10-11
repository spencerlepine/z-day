"""Vertical corners (opt-in): a block's plan corners chamfered, rounded or notched.

Keys on a block (or the model, for all its flat blocks): `corner: chamfer|round|notch`, `corner_r` px
(chamfer: the leg along each wall, default 8; round: the radius, default 8; notch: the square's side,
default 16 = one cell), `corner_which: [sw, se, nw, ne]` (default all four; model-local, south-facing).
Every cut is a vertical prism, so it foreshortens like any wall. Flat roofs only: the cut is subtracted
from wall, deck and parapet alike, then the parapet is rebuilt along the new edge. A pitched roof's
walls take `roof.chamfer`, which shares `corner_planes`.
"""
import numpy as np

from .geometry import Solid

# corner -> (inward x, inward y); the order is the legacy pitched chamfer's: ne, nw, se, sw
CORNERS = {"ne": (-1, -1), "nw": (1, -1), "se": (-1, 1), "sw": (1, 1)}
KINDS = ("chamfer", "round", "notch")
FACETS = 3


def _at(rect, name):
    x0, y0, x1, y1 = rect
    ix, iy = CORNERS[name]
    return (x0 if ix > 0 else x1), (y0 if iy > 0 else y1), ix, iy


def corner_planes(rect, kind, r, which=None):
    """{corner: [plane]} for the cuts that keep the plan (n.p <= d, vertical planes). chamfer: one 45
    degree plane `r` px along each wall; round: FACETS tangent planes of a circle of radius `r`."""
    out = {}
    for name in CORNERS:
        if which is not None and name not in which:
            continue
        cx, cy, ix, iy = _at(rect, name)
        if kind == "chamfer":
            angs = [(ix, iy, r)]
        else:
            angs = []
            for k in range(FACETS):
                th = np.radians(90.0 * (k + 0.5) / FACETS)
                c, s = np.cos(th), np.sin(th)
                angs.append((c * ix, s * iy, r * (c + s - 1)))
        out[name] = [[-a, -b, 0, -k - a * cx - b * cy] for a, b, k in angs]
    return out


def corner_spec(model, block):
    """(kind, r, which) for a block, or None."""
    kind = block.get("corner", model.get("corner"))
    if not kind:
        return None
    if kind not in KINDS:
        raise ValueError(f"corner must be chamfer, round or notch, not {kind!r}")
    r = float(block.get("corner_r", model.get("corner_r", 16 if kind == "notch" else 8)))
    which = block.get("corner_which", model.get("corner_which"))
    if which is not None and not set(which) <= set(CORNERS):
        raise ValueError(f"corner_which takes {sorted(CORNERS)}, not {which!r}")
    return kind, r, which


def flat_corners(rect, Hb, fascia, rim, spec, mats, others):
    """Solids for one flat-roofed block's cut corners: subtractive prisms (wall mat below the fascia,
    trim above) and the parapet rebuilt along each new edge. `others`: the other blocks' rects."""
    kind, r, which = spec
    x0, y0, x1, y1 = rect
    if 2 * r >= min(x1 - x0, y1 - y0):
        raise ValueError(f"corner_r {r} is too big for a {x1 - x0} x {y1 - y0} px block")
    zf = Hb - fascia
    out = []

    def prism(planes, z0, z1, mat, tag, sub=False):
        return Solid(planes + [[0, 0, 1, z1], [0, 0, -1, -z0]], mat, subtract=sub, tag=tag)

    def box(xs, ys):
        (a, b), (c, d) = sorted(xs), sorted(ys)
        return [[1, 0, 0, b], [-1, 0, 0, -a], [0, 1, 0, d], [0, -1, 0, -c]]

    for name, polygon in corner_planes(rect, "chamfer" if kind == "notch" else kind, r, which).items():
        cx, cy, ix, iy = _at(rect, name)
        reach = r if kind == "notch" else r + 1
        sq = box((cx - 2 * ix, cx + ix * reach), (cy - 2 * iy, cy + iy * reach))
        if any(o[0] < max(cx, cx + ix * reach) + 1 and o[2] > min(cx, cx + ix * reach) - 1
               and o[1] < max(cy, cy + iy * reach) + 1 and o[3] > min(cy, cy + iy * reach) - 1 for o in others):
            raise ValueError(f"corner {name} of block {rect} touches another block")

        def cut(planes):
            out.append(prism(sq + planes, -1, zf, mats["wall"], "corner", True))
            out.append(prism(sq + planes, zf, Hb + 2, mats["trim"], "corner", True))

        if kind == "notch":
            cut([])
            # the parapet turns in along the notch's two inner faces
            out.append(prism(box((cx + ix * r, cx + ix * (r + rim)), (cy, cy + iy * (r + rim))), zf, Hb, mats["trim"], "parapet"))
            out.append(prism(box((cx, cx + ix * r), (cy + iy * r, cy + iy * (r + rim))), zf, Hb, mats["trim"], "parapet"))
            continue
        for pl in polygon:
            cut([[-v for v in pl[:3]] + [-pl[3]]])
        # the parapet band: inside the cut, within `rim` of each facet
        for pl in polygon:
            ln = np.linalg.norm(pl[:3])
            out.append(prism(sq + polygon + [[-v for v in pl[:3]] + [-pl[3] + rim * ln]], zf, Hb, mats["trim"], "parapet"))
    return out
