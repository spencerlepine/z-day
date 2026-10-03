"""Orthographic 3/4 top-down camera, ray marching, cel shading and pixelisation.

Effects have no facing: the camera always looks north at the model's +x = screen right,
+y = away from the camera, +z = up.
"""
import numpy as np


def camera_basis(elev_deg):
    """World: X east (screen right), Y north (away from camera), Z up."""
    e = np.radians(elev_deg)
    D = np.array([0.0, np.cos(e), -np.sin(e)])   # view direction, into the scene
    R = np.array([1.0, 0.0, 0.0])                # screen right
    U = np.array([0.0, np.sin(e), np.cos(e)])    # screen up
    return D, R, U


def raymarch(model, scene, us, vs, max_steps=200):
    D, R, U = camera_basis(model.cam["elevation"])
    o = us[:, None] * R + vs[:, None] * U - D * 3.0
    step = float(model.rnd["march_step"])
    t = np.zeros(len(us))
    alive = np.ones(len(us), bool)
    hit = np.zeros(len(us), bool)
    for _ in range(max_steps):
        idx = np.nonzero(alive)[0]
        if len(idx) == 0:
            break
        dist = model.sdf(o[idx] + t[idx, None] * D, scene)
        h = dist < 6e-4
        hit[idx[h]] = True
        alive[idx[h]] = False
        t[idx] += np.maximum(dist, 2e-4) * step
        alive[idx[t[idx] > 6.0]] = False
    return hit, t, o + t[:, None] * D


def shade(model, scene, p):
    """Palette index for each surface point. Lit materials band by N.L (screen-space light);
    emissive ones band by N.V, so a flame is hottest where it faces the camera (its core) and
    darkest at its silhouette (its rim), whatever the light does."""
    rnd = model.rnd
    _, pid, cpts = model.sdf(p, scene, want=True)
    eps = 2.5e-3
    n = np.zeros_like(p)
    for k in range(3):
        dv = np.zeros(3)
        dv[k] = eps
        n[:, k] = model.sdf(p + dv, scene) - model.sdf(p - dv, scene)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    D, R, U = camera_basis(model.cam["elevation"])
    ls = np.asarray(rnd["light"], float)
    ls /= np.linalg.norm(ls)
    L = ls[0] * R + ls[1] * U - ls[2] * D
    lo, hi = rnd["bands"]
    ndl = n @ L
    band = np.where(ndl > hi, 2, np.where(ndl > lo, 1, 0))
    elo, ehi = rnd["emissive_bands"]
    ndv = -(n @ D)
    eband = np.where(ndv > ehi, 2, np.where(ndv > elo, 1, 0))

    # far-side parts one band darker (the sprite depth cue, for static parts only)
    base = [p_.center @ D for p_ in model.parts if p_.group == model.base_group and p_.op == "union"]
    ref = float(np.mean(base)) if base else 0.0
    for i in np.unique(pid):
        if i < len(model.parts):
            part = model.parts[i]
            if part.far_shade and part.center @ D - ref > rnd["far_shade"]:
                band[pid == i] = np.maximum(band[pid == i] - 1, 0)

    names = model.material_of(pid, cpts, scene)
    out = np.empty(len(p), dtype=np.int32)
    for name in set(names):
        m = names == name
        mat = model.mats[name]
        out[m] = np.asarray(mat["idx"])[(eband if mat["emissive"] else band)[m]]
    return out


def render_frame(model, scene, pad=2):
    """Render one frame. Returns (rgba[h, w, 4] uint8, overflow_flag, seam_mismatches).

    `seam_mismatches` is only measured for `render.tile`: how many pixels of the ray-marched
    ring just outside the frame differ from the frame wrapped round (see below)."""
    rnd = model.rnd
    fw, fh = model.frame
    ss = int(rnd["supersample"])
    W, H = fw + 2 * pad, fh + 2 * pad
    ax, ay = model.anchor[0] + pad, model.anchor[1] + pad
    cols = (np.arange(W * ss) + 0.5) / ss
    rows = (np.arange(H * ss) + 0.5) / ss
    cc, rr = np.meshgrid(cols, rows)
    us = ((cc - ax) / model.scale).ravel()
    vs = ((ay - rr) / model.scale).ravel()
    hit, t, p = raymarch(model, scene, us, vs)
    idx = np.zeros(len(us), np.int32)
    if hit.any():
        idx[hit] = shade(model, scene, p[hit])
    depth = np.where(hit, t, np.inf)
    thick = np.ones(len(us), bool)
    if float(rnd["thin_alpha"]) < 1.0 and hit.any():
        D, _, _ = camera_basis(model.cam["elevation"])
        thick[hit] = model.sdf(p[hit] + D * float(rnd["thin_depth"]), scene) < 0

    # downsample: coverage threshold + priority-weighted majority colour
    blocks = idx.reshape(H, ss, W, ss).transpose(0, 2, 1, 3).reshape(H, W, ss * ss)
    dblocks = depth.reshape(H, ss, W, ss).transpose(0, 2, 1, 3).reshape(H, W, ss * ss)
    tblocks = thick.reshape(H, ss, W, ss).transpose(0, 2, 1, 3).reshape(H, W, ss * ss)
    thin = np.zeros((H, W), bool)
    out = np.zeros((H, W), np.int32)
    zout = np.full((H, W), np.inf)
    need = rnd["coverage"] * ss * ss
    npal = len(model.palette)
    for r in range(H):
        for c in range(W):
            b = blocks[r, c]
            filled = b[b > 0]
            if len(filled) < need:
                continue
            counts = np.bincount(filled, minlength=npal) * model.priority
            out[r, c] = int(np.argmax(counts))
            zout[r, c] = np.median(dblocks[r, c][b > 0])
            thin[r, c] = tblocks[r, c][b > 0].mean() < 0.5

    seam = 0
    if rnd["tile"]:
        # Seamless by construction: the ring outside the frame becomes a wrapped copy of the frame
        # itself before anything looks at neighbours. The ray-marched ring is kept only to check
        # that the scene really is periodic: a few threshold pixels may differ by float noise,
        # a particle that isn't wrapped differs by many.
        frame = (slice(pad, pad + fh), slice(pad, pad + fw))
        wrap = lambda a: np.pad(a[frame], pad, mode="wrap")
        ring = np.ones((H, W), bool)
        ring[pad:pad + fh, pad:pad + fw] = False
        ring[:pad - 1, :] = ring[pad + fh + 1:, :] = False
        ring[:, :pad - 1] = ring[:, pad + fw + 1:] = False
        seam = int((out != wrap(out))[ring].sum())
        out, zout, thin = wrap(out), wrap(zout), wrap(thin)
    filled = out > 0
    final = out.copy()
    mode = rnd["inner_lines"]
    if mode and mode != "none":
        zp = np.pad(zout, 1, constant_values=np.inf)
        nearer = np.zeros_like(filled)
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nz = zp[1 + dr:1 + dr + H, 1 + dc:1 + dc + W]
            with np.errstate(invalid="ignore"):
                nearer |= (zout - nz) > rnd["depth_jump"]
        sel = filled & nearer
        final[sel] = model.shadow_of[out[sel]] if mode == "selout" else 1
    # The silhouette outline is a ring of pixels OUTSIDE the filled shape, so a frame that draws
    # it must keep its art one pixel in from every edge. Without it the art may use the border.
    edge = 1 if rnd["outline"] else 0
    if rnd["outline"]:
        fp = np.pad(filled, 1)
        sil = (~filled) & (fp[:-2, 1:-1] | fp[2:, 1:-1] | fp[1:-1, :-2] | fp[1:-1, 2:])
        final[sil] = 1

    # opacity: the material's alpha for its band, capped at `thin_alpha` where the ray only grazes
    # the volume (so overlapping puffs are denser than one alone) and at `edge_alpha` on the
    # silhouette's own edge pixels (a filled pixel with an empty neighbour). Caps, not
    # multipliers, keep the set of alpha levels small and fixed.
    # Only materials that are translucent to begin with (alpha < 1) take the caps: fire stays solid.
    alpha = model.alpha[final].astype(float)
    soft = (alpha > 0) & (alpha < 255)
    sel = thin & soft
    alpha[sel] = np.minimum(alpha[sel], round(float(rnd["thin_alpha"]) * 255))
    ea = float(rnd["edge_alpha"])
    if ea < 1.0:
        fp = np.pad(filled, 1, constant_values=False)
        rim = filled & soft & ~(fp[:-2, 1:-1] & fp[2:, 1:-1] & fp[1:-1, :-2] & fp[1:-1, 2:])
        alpha[rim] = np.minimum(alpha[rim], round(ea * 255))
    rgba = np.dstack([model.palette[final], np.round(alpha).astype(np.uint8)])

    crop = rgba[pad:pad + fh, pad:pad + fw]
    inner = np.zeros_like(filled)
    inner[pad + edge:pad + fh - edge, pad + edge:pad + fw - edge] = True
    overflow = bool((filled & ~inner).any())
    return crop, overflow, seam


def to_rgba(model, frame):
    from PIL import Image
    return Image.fromarray(np.ascontiguousarray(frame), "RGBA")
