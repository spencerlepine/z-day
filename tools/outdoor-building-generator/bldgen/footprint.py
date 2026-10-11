"""Shaped footprints (opt-in `cut_colliders: true` on a model): colliders that follow the building's plan.

A block's `corner` cuts, and `collide: true` prism parts (a rounded end, an angled bay on a
`kind: footprint` block), shape the footprint. Without the key the colliders are one rect per block.
With it the plan is sampled on a `cut_step` px grid (default 4, divides 16) and cut into vertical strips:
a cell the plan fills is `solid: true`, a cell it half fills lists those strips, so the notch is walkable.
Strips are vertical on purpose: an open corner on the south leaves strips touching the cell top (never
depth sorted: an entity there stands in front), one on the north leaves strips on the cell floor (sorted
at the cell bottom: an entity there stands behind). `bldgen/sheet.py` reads them back per cell.
"""
import numpy as np

from . import corners


def _cut(rect, spec, px, py):
    """Sample points inside the block's cut corners."""
    kind, r, which = spec
    out = np.zeros(px.shape, bool)
    for name in corners.CORNERS:
        if which is not None and name not in which:
            continue
        cx, cy, ix, iy = corners._at(rect, name)
        reach = r if kind == "notch" else r + 1
        hit = (ix * (px - cx) <= reach) & (iy * (py - cy) <= reach)
        if kind != "notch":
            keep = np.ones(px.shape, bool)
            for a, b, _, d in corners.corner_planes(rect, kind, r, [name])[name]:
                keep &= a * px + b * py <= d
            hit &= ~keep
        out |= hit
    return out


def plan_mask(plan, solids, px, py):
    """Is each sample point (model-local px) inside the plan? `plan`: [(rect px, corner spec or None)],
    `solids`: the `collide` prism parts."""
    m = np.zeros(px.shape, bool)
    for (x0, y0, x1, y1), spec in plan:
        r = (px >= x0) & (px < x1) & (py >= y0) & (py < y1)
        if spec:
            r &= ~_cut((x0, y0, x1, y1), spec, px, py)
        m |= r
    for s in solids:
        z = s.bounds()[0][2] + 0.01
        p = np.stack([px.ravel(), py.ravel(), np.full(px.size, z)], 1)
        m |= s.inside(p).reshape(px.shape)
    return m


def strips(mask):
    """Cover a boolean [row, col] grid with vertical strips (c0, r0, c1, r1): columns of equal runs merged."""
    H, W = mask.shape
    cols = []
    for c in range(W):
        runs, r = [], 0
        while r < H:
            if mask[r, c]:
                r0 = r
                while r < H and mask[r, c]:
                    r += 1
                runs.append((r0, r))
            else:
                r += 1
        cols.append(runs)
    out, open_ = [], {}
    for c in range(W + 1):
        cur = set(cols[c]) if c < W else set()
        for k in list(open_):
            if k not in cur:
                out.append((open_.pop(k), k[0], c, k[1]))
        for k in cur:
            open_.setdefault(k, c)
    return sorted(out)


def colliders(plan, solids, rot, off, nW, nD, img_h, step):
    """The plan's strips in sprite px (x, y, w, h), for a sprite turned by `rot` / `off`."""
    if 16 % step:
        raise ValueError(f"cut_step must divide 16, not {step}")
    xs = (np.arange(nW // step) + 0.5) * step
    ys = (np.arange(nD // step) + 0.5) * step
    sx, sy = np.meshgrid(xs, ys)
    pts = np.stack([sx, sy, np.zeros(sx.shape)], -1).reshape(-1, 3)
    loc = ((pts - off) @ rot).reshape(sx.shape + (3,))
    up = plan_mask(plan, solids, loc[..., 0], loc[..., 1])
    y0 = img_h - nD
    return [(c0 * step, y0 + r0 * step, (c1 - c0) * step, (r1 - r0) * step) for c0, r0, c1, r1 in strips(up[::-1])]
