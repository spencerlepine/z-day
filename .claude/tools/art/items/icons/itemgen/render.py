"""Auto-fit an item into its 24 px frame with objgen's renderer, and check the result."""
import numpy as np
from PIL import Image

from objgen.render import render_object

from .model import SIZE


def _render_at(item, ppm, ss=None):
    """Render on an oversized canvas (grown until nothing touches its edge). Returns (img, bbox)."""
    c = SIZE * 4
    while True:
        item.size = (c, c)
        item.rnd["px_per_m"] = ppm
        if ss:
            item.rnd["supersample"] = ss
        for inst in item.instances:
            inst.foot = np.array([c / 2, c * 0.7])
        img, _ = render_object(item, item.yaw)
        bb = img.getbbox()
        if bb is None:
            return img, None
        if bb[0] > 0 and bb[1] > 0 and bb[2] < c and bb[3] < c:
            return img, bb
        c *= 2


def _binding(bb, frame):
    """(extent, limit) along the axis that fills its share of the frame first."""
    bw, bh = bb[2] - bb[0], bb[3] - bb[1]
    lw, lh = frame[0] - 2, frame[1] - 2
    return (bw, lw) if bw * lh >= bh * lw else (bh, lh)


def fit_item(item):
    """Pick px_per_m so the outlined art fills its frame (default 24x24) with 1 px clear all round,
    then centre it. Returns (RGBA image, px_per_m, warnings)."""
    ss = int(item.rnd["supersample"])
    fw, fh = item.frame
    ppm = 22.0
    _, bb = _render_at(item, ppm, ss=2)
    if bb is None:
        raise ValueError(f"{item.name}: renders nothing")
    L, T = _binding(bb, item.frame)
    ppm *= (T - 2) / max(L - 2, 1)                       # the outline adds a constant 2 px
    # bracket the scale (lo fits, hi is too big), then bisect: pixel snapping can jump 21 -> 23
    lo = hi = best = None
    for _ in range(14):
        img, bb = _render_at(item, ppm, ss=ss)
        L, T = _binding(bb, item.frame)
        if L <= T:
            lo = ppm
            if best is None or L > best[2]:
                best = (img, bb, L, ppm)
            if L == T:
                break
        else:
            hi = ppm
        if lo is not None and hi is not None:
            ppm = (lo + hi) / 2
        else:
            ppm *= (T - 2 + (0.6 if L < T else -0.4)) / max(L - 2, 1)
    while best is None:
        ppm *= 0.95
        img, bb = _render_at(item, ppm, ss=ss)
        L, T = _binding(bb, item.frame)
        if L <= T:
            best = (img, bb, L, ppm)
    img, bb, L, ppm = best
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    tile = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
    tile.paste(img.crop(bb), ((fw - w) // 2, (fh - h) // 2))
    return tile, ppm, check(item, tile)


def check(item, tile):
    """The build rules: nothing on the frame edge, only palette colours, no inline ramps,
    and every material still visible (thin parts flicker away)."""
    warnings = []
    a = np.array(tile)
    solid = a[..., 3] > 0
    if solid[0].any() or solid[-1].any() or solid[:, 0].any() or solid[:, -1].any():
        warnings.append(f"{item.name}: art touches the frame edge (keep 1 px clear)")
    if np.any((a[..., 3] > 0) & (a[..., 3] < 255)):
        warnings.append(f"{item.name}: semi-transparent pixels (no ground shadow on items)")
    used = {tuple(int(v) for v in px) for px in a[solid][:, :3]}
    unknown = used - item.allowed
    if unknown:
        warnings.append(f"{item.name}: {len(unknown)} colour(s) not in the palette, e.g. {sorted(unknown)[0]}")
    for name in item.inline:
        warnings.append(f"{item.name}: material {name} has an inline colour; add a ramp to palettes/items.yaml")
    for name in item.mats:
        if not (item.mat_colors(name) & used):
            warnings.append(f"{item.name}: material {name} has no pixels (too thin, hidden, or unused)")
    L, T = _binding(tile.getbbox(), item.frame)
    if L < T - 1:
        warnings.append(f"{item.name}: art is {L} px on its binding axis, not {T} (fit did not converge)")
    return warnings
