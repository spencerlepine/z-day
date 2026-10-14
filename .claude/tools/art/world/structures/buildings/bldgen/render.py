"""The game's projection, shading, cast shadows and outlines.

Projection: a pixel row is a line y + z = const. One tile north on the ground and one tile up a wall
both move 16 px up the screen, which is what keeps a building's footprint on whole map cells. Only top
faces and south faces are visible (east and west walls are edge-on), the classic 16-bit town look.
Rays go (0, +1, -1): north and down.
"""
import numpy as np
from PIL import Image

from . import flags
from .geometry import Scene
from .textures import COVERAGE, INDENTS, PATTERNS, VARIED_MORTAR, VARIED_OFF, VARIED_QUOIN, brick_varied

# Towards the light: from the south-west, high. A roof lands on tone 3, a south wall on 2; a parapet
# throws a thin shadow on the deck along its west and south rims.
LIGHT = np.array([-0.5, -0.25, 0.83])
LIGHT = LIGHT / np.linalg.norm(LIGHT)
DEFAULT_BANDS = [-0.4, 0.0, 0.5, 0.95]
RAY = np.array([0.0, 1.0, -1.0])
INNER_JUMP = 1.5   # px of depth between neighbours that draws an inner line on the far one


def _tone(mat, ndl):
    t = np.zeros(len(ndl), int)
    for th in mat.get("bands", DEFAULT_BANDS):
        t += (ndl > th).astype(int)
    return t


def _slope_coords(p, n, axes):
    """Whole-pixel (along, down) on a roof face: down follows the face's fall line in plan, along the
    ridge. A flat facet (a quonset's crown) takes its solid's ridge axis."""
    h = n[:, :2].copy()
    hl = np.linalg.norm(h, axis=1)
    flat = hl < 1e-3
    h[flat] = np.where((axes[flat] == "x")[:, None], [[0.0, -1.0]], [[-1.0, 0.0]])
    h /= np.linalg.norm(h, axis=1, keepdims=True)
    down = (p[:, :2] * h).sum(1)
    along = p[:, 0] * -h[:, 1] + p[:, 1] * h[:, 0]
    return np.floor(along).astype(int), np.floor(down).astype(int)


def _pattern(mat, p, n, m, south, top, axes, seed):
    """A material's per-pixel pattern offsets over the pixels in mask m."""
    u = np.floor(p[m, 0]).astype(int)
    pat = np.zeros(m.sum(), int)
    if mat.get("pattern"):
        w = np.floor(p[m, 2]).astype(int)
        pw = PATTERNS[mat["pattern"]](u, w, seed)
        pat = np.where(south[m], pw, pat)
    if mat.get("indent"):
        # opt-in masonry depth: indent lines (shadow in the joint, highlight under it), optional jitter
        w = np.floor(p[m, 2]).astype(int)
        pw = INDENTS[mat["indent"]](u, w, seed, mat.get("jitter", 0))
        pat = np.where(south[m], pw, pat)
    if mat.get("top_pattern"):
        y = np.floor(p[m, 1]).astype(int)
        pt = PATTERNS[mat["top_pattern"]](u, y, seed)
        pat = np.where(top[m], pt, pat)
    if mat.get("roof_pattern"):
        # pitched roofs: courses run along the ridge, so the pattern takes (along, down) the slope
        along, down = _slope_coords(p[m], n[m], axes[m])
        pr = PATTERNS[mat["roof_pattern"]](along, down, seed)
        pat = np.where(n[m, 2] > 0.2, pr, pat)
    return pat


def _xbounds(s):
    """(x0, x1) of an additive wall box (its x planes; extra cuts are ignored), else (nan, nan). A door recess
    is subtractive: not a wall end."""
    pl = s.planes
    px = (np.abs(pl[:, 0]) == 1) & (np.abs(pl[:, 1:3]).max(1) == 0)
    hi, lo = pl[px & (pl[:, 0] == 1), 3], pl[px & (pl[:, 0] == -1), 3]
    if s.subtract or not len(hi) or not len(lo):
        return np.nan, np.nan
    return -lo.max(), hi.min()


def _varied(mat, p, m, south, si, solids, seed):
    """`varied` materials (individually varied brick): tone offsets and ramp selector per pixel in mask m."""
    v = mat["varied"]
    u = np.floor(p[m, 0]).astype(int)
    w = np.floor(p[m, 2]).astype(int)
    x0 = x1 = None
    if v.get("quoin"):
        b = np.array([_xbounds(s) for s in solids] + [(np.nan, np.nan)])[si[m]]
        ok = np.isfinite(b[:, 0])
        x0, x1 = np.where(ok, b[:, 0], 1e9).astype(int), np.where(ok, b[:, 1], 1e9).astype(int)
    pat, sel = brick_varied(u, w, seed, v.get("spread", 3.2), v.get("off", 0.07), x0, x1)
    return np.where(south[m], pat, 0), np.where(south[m], sel, 0)


def _corner_px(h, names):
    """The outermost pixel of every convex 90-degree corner of the silhouette `h` whose two arms each run
    straight for at least 3 px (1-px details survive; diagonal chamfers are left alone). Door pixels stay."""
    out = np.zeros_like(h)
    for fr, fc in ((False, False), (False, True), (True, False), (True, True)):
        g = h[::-1] if fr else h
        g = g[:, ::-1] if fc else g
        gp = np.pad(g, 3)
        H, W = g.shape

        def at(dr, dc):
            return gp[3 + dr:3 + dr + H, 3 + dc:3 + dc + W]
        ok = g & ~at(-1, 0) & ~at(0, -1)
        for k in (1, 2):
            ok &= at(0, k) & ~at(-1, k) & at(k, 0) & ~at(k, -1)
        ok = ok[::-1] if fr else ok
        ok = ok[:, ::-1] if fc else ok
        out |= ok
    door = np.array([("door" in n or n == "void") if n else False for n in names.ravel()]).reshape(names.shape)
    return out & ~door


def render(scene: Scene, decals, W, H, mats, palette, seed=0, shadows=True):
    """Render a scene into a W x H sprite. `decals` are solids that only repaint the surface inside
    them (a door frame, later a sign). `shadows=False` drops every cast shadow, on the building and
    on open ground; tones, outlines and inner lines stay. Returns (RGBA image, buffers dict)."""
    rr, cc = np.mgrid[0:H, 0:W]
    zs = float(H + 64)
    o = np.column_stack([cc.ravel() + 0.5, H - (rr.ravel() + 0.5) - zs, np.full(H * W, zs)])
    t, si, n = scene.cast(o, RAY)
    hit = np.isfinite(t)
    p = o + np.where(hit, t, 0)[:, None] * RAY

    mat_name = np.array([""] * (H * W), dtype=object)
    for i, s in enumerate(scene.solids):
        mat_name[si == i] = s.mat
        # a hole's floor (the broken top of the wall below it) is the wall, not the hole's dark inside
        if s.subtract and getattr(s, "ledge_mat", None):
            mat_name[(si == i) & (n[:, 2] > 0.5)] = s.ledge_mat
        for v, fm in getattr(s, "face_mats", None) or []:     # a gable end, an eave board, a quonset's end
            mat_name[(si == i) & (n @ v > 0.9)] = fm
    uncut = np.array([getattr(s, "uncut", False) for s in scene.solids] + [False])
    darken = np.zeros(H * W, int)
    dtone = np.zeros(H * W, int)          # tones a decal adds to what it repaints (`tone` on the decal: an edge band)
    under = None          # what `over` decals (paint) were laid on, for its pattern
    for dec in decals:
        # a decal paints the wall, never boards or a door leaf standing in front of it
        inside = hit & dec.inside(p - n * 0.25) & ~uncut[si]
        cov = mats[dec.mat].get("coverage")
        if cov and inside.any():
            # moss, grime: the decal only takes where its coverage noise says so
            lo, hi = dec.bounds()
            idx = np.nonzero(inside)[0]
            q = p[idx]
            along = np.floor(q[:, 0]).astype(int)
            up = np.where(n[idx, 2] > 0.5, np.floor(q[:, 1]), np.floor(q[:, 2])).astype(int)
            keep = COVERAGE[cov["kind"]](along, up, seed + int(cov.get("seed", 0)), cov, (lo, hi), q)
            inside[idx[~keep]] = False
        dk = mats[dec.mat].get("darken")
        if dk:
            darken[inside] = np.maximum(darken[inside], int(dk))   # grime: the same wall, a tone darker
        elif mats[dec.mat].get("over"):
            if under is None:
                under = mat_name.copy()
            mat_name[inside] = dec.mat
        else:
            mat_name[inside] = dec.mat
            if getattr(dec, "tone", 0):
                dtone[inside] += dec.tone
            if under is not None:
                under[inside] = dec.mat

    top = hit & (n[:, 2] > 0.5)
    south = hit & (n[:, 1] < -0.5) & (np.abs(n[:, 2]) < 0.3)     # walls; a roof slope facing south is not one
    axes = np.array([getattr(s, "axis", None) or "x" for s in scene.solids] + ["x"])[si]
    shade = np.zeros(H * W, bool)
    hi = np.nonzero(hit)[0]
    if shadows:
        shade[hi] = scene.occluded(p[hi] + n[hi] * 0.02, LIGHT)
    ndl = n @ LIGHT

    tone = np.zeros(H * W, int)
    rsel = np.zeros(H * W, int)           # per-pixel ramp choice of `varied` materials
    for name in set(mat_name[hit]):
        m = hit & (mat_name == name)
        mat = mats[name]
        tt = _tone(mat, ndl[m])
        if mat.get("over") and under is not None:
            # paint: its own ramp, the surface's pattern under it (lap lines, mortar through a tag)
            pat = np.zeros(m.sum(), int)
            um = under[m]
            for un in set(um):
                k = um == un
                mk = m.copy()
                mk[m] = k
                pat[k] = _pattern(mats[un], p, n, mk, south, top, axes, seed)
        elif mat.get("varied"):
            pat, rsel[m] = _varied(mat, p, m, south, si, scene.solids, seed)
        else:
            pat = _pattern(mat, p, n, m, south, top, axes, seed)
        tt = tt + pat - shade[m] * int(mat.get("shadow", 1)) + int(mat.get("offset", 0)) - darken[m] + dtone[m]
        tone[m] = tt

    # per-solid tone (roof.edge coping): an offset, or its own light bands
    for i, sd in enumerate(scene.solids):
        if getattr(sd, "tone", 0) or getattr(sd, "bands", None):
            m = hit & (si == i)
            if getattr(sd, "bands", None):
                tone[m] += _tone({"bands": sd.bands}, ndl[m]) - _tone(mats[sd.mat], ndl[m])
            tone[m] += getattr(sd, "tone", 0)

    tone = tone.reshape(H, W)
    rsel = rsel.reshape(H, W)
    hit2 = hit.reshape(H, W)
    t2 = np.where(hit, t, np.inf).reshape(H, W)
    top2, south2 = top.reshape(H, W), south.reshape(H, W)
    names = mat_name.reshape(H, W)

    # bevel: a top face's south edge, where it folds over a south face, catches the light
    below_south = np.zeros_like(top2)
    with np.errstate(invalid="ignore"):
        below_south[:-1] = south2[1:] & (np.abs(t2[1:] - t2[:-1]) < 1.01)
    for name in set(names[top2 & below_south]):
        b = mats[name].get("bevel", 0)
        if b:
            m = top2 & below_south & (names == name)
            tone[m] += b

    # creases: where two roof slopes meet (a ridge, a hip), the one facing away from the light
    # drops a tone, so the fold reads
    np2 = n.reshape(H, W, 3)
    ndl2 = ndl.reshape(H, W)
    for dr, dc in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        a = np2[max(dr, 0):H + min(dr, 0), max(dc, 0):W + min(dc, 0)]
        b = np2[max(-dr, 0):H + min(-dr, 0), max(-dc, 0):W + min(-dc, 0)]
        la = ndl2[max(dr, 0):H + min(dr, 0), max(dc, 0):W + min(dc, 0)]
        lb = ndl2[max(-dr, 0):H + min(-dr, 0), max(-dc, 0):W + min(-dc, 0)]
        ha = hit2[max(dr, 0):H + min(dr, 0), max(dc, 0):W + min(dc, 0)]
        hb = hit2[max(-dr, 0):H + min(-dr, 0), max(-dc, 0):W + min(-dc, 0)]
        na = names[max(dr, 0):H + min(dr, 0), max(dc, 0):W + min(dc, 0)]
        fold = ha & hb & ((a * b).sum(-1) < 0.97) & (la < lb - 0.05) & (a[..., 2] > 0.2) & (b[..., 2] > 0.2)
        crease = np.array([bool(mats[k].get("crease")) if k else False for k in na.ravel()]).reshape(na.shape)
        sub = tone[max(dr, 0):H + min(dr, 0), max(dc, 0):W + min(dc, 0)]
        sub[fold & crease] -= 1

    # inner lines: the far side of a depth jump (a parapet's inner rim, a door recess's jambs)
    tp = np.pad(t2, 1, constant_values=np.inf)
    far = np.zeros_like(hit2)
    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        nb = tp[1 + dr:1 + dr + H, 1 + dc:1 + dc + W]
        with np.errstate(invalid="ignore"):
            far |= hit2 & ((t2 - nb) > INNER_JUMP)
    # a `smooth` solid (a spire, a steep slope seen side-on) is one face, not a staircase: no inner
    # line between two of its pixels on the same plane, however fast the depth runs across it
    smooth = np.array([getattr(s, "smooth", False) for s in scene.solids] + [False])
    if smooth.any():
        si2, n3 = si.reshape(H, W), n.reshape(H, W, 3)
        sp = np.pad(si2, 1, constant_values=-1)
        npd = np.pad(n3, ((1, 1), (1, 1), (0, 0)))
        far = np.zeros_like(hit2)
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nb = tp[1 + dr:1 + dr + H, 1 + dc:1 + dc + W]
            same = ((sp[1 + dr:1 + dr + H, 1 + dc:1 + dc + W] == si2) & smooth[si2]
                    & ((npd[1 + dr:1 + dr + H, 1 + dc:1 + dc + W] * n3).sum(-1) > 0.999))
            with np.errstate(invalid="ignore"):
                far |= hit2 & ((t2 - nb) > INNER_JUMP) & ~same

    # silhouette: the outermost filled pixels, inside the sprite (a building fills its cells exactly)
    hit_in = hit2
    if flags.FLAGS["round_px"]:                      # round2 item 7: the 4 outermost corner pixels are cleared
        hit2 = hit2 & ~_corner_px(hit2, names)
    hp = np.pad(hit2, 1)
    edge = hit2 & ~(hp[:-2, 1:-1] & hp[2:, 1:-1] & hp[1:-1, :-2] & hp[1:-1, 2:])

    rgb = np.zeros((H, W, 3), np.uint8)
    for name in set(names[hit2]):
        m = hit2 & (names == name)
        ramp = np.asarray(palette["ramps"][mats[name]["ramp"]], np.uint8)
        k = np.clip(tone[m], 0, len(ramp) - 1)
        rgb[m] = ramp[k]
        if mats[name].get("varied"):
            vr = mats[name]["varied"]["ramps"]
            for code, key in ((VARIED_OFF, "off"), (VARIED_QUOIN, "quoin"), (VARIED_MORTAR, "mortar")):
                mm = m & (rsel == code)
                if key in vr and mm.any():
                    r2 = np.asarray(palette["ramps"][vr[key]], np.uint8)
                    rgb[mm] = r2[np.clip(tone[mm], 0, len(r2) - 1)]
        fm = m & far
        rgb[fm] = ramp[0]
    rgb[edge] = palette["outline"]
    a = np.where(hit2, 255, 0).astype(np.uint8)

    # open ground inside the sprite (the notch of an L) takes the building's cast shadow, translucent
    mi = np.nonzero(~hit)[0]
    if shadows and len(mi):
        g = o[mi] + zs * RAY
        g[:, 2] = 0.01
        gs = np.zeros(H * W, bool)
        gs[mi] = scene.occluded(g, LIGHT)
        gs = gs.reshape(H, W)
        sh = palette.get("shadow", [31, 28, 24, 110])
        rgb[gs] = sh[:3]
        a[gs] = sh[3]
    img = Image.fromarray(np.dstack([rgb, a]), "RGBA")
    buffers = {"hit": hit_in, "t": t2, "top": top2, "south": south2, "mat": names, "shade": shade.reshape(H, W),
               "p": p.reshape(H, W, 3)}
    return img, buffers
