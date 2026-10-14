"""Orthographic 3/4 camera, ray marching, cel shading, pixelisation, outlines and compositing.

Forked from .claude/tools/art/characters/body-sheets/spritegen/render.py. Differences: ramps may have any number of
tones (each material carries its own N.L thresholds), crevices are darkened by an ambient-occlusion
term (what makes a crown read as clumps of leaves rather than one ball), every instance of an
object is rendered on its own and composited back to front with its own outline, and ground
shadows are flat translucent ellipses drawn in pixel space under everything.
"""
import math

import numpy as np
from PIL import Image


def camera_basis(elev_deg):
    """World: X east (screen right), Y north (away from camera), Z up."""
    e = np.radians(elev_deg)
    D = np.array([0.0, np.cos(e), -np.sin(e)])   # view direction, into the scene
    R = np.array([1.0, 0.0, 0.0])                # screen right
    U = np.array([0.0, np.sin(e), np.cos(e)])    # screen up
    return D, R, U


def _raymarch(inst, yaw, elev, us, vs, max_steps=220):
    D, R, U = camera_basis(elev)
    o = us[:, None] * R + vs[:, None] * U - D * 14.0
    t = np.zeros(len(us))
    alive = np.ones(len(us), bool)
    hit = np.zeros(len(us), bool)
    for _ in range(max_steps):
        idx = np.nonzero(alive)[0]
        if len(idx) == 0:
            break
        dist = inst.sdf(o[idx] + t[idx, None] * D, yaw)
        h = dist < 8e-4
        hit[idx[h]] = True
        alive[idx[h]] = False
        t[idx] += np.maximum(dist, 3e-4) * 0.7          # < 1: noise makes the field non-Lipschitz
        alive[idx[t[idx] > 30.0]] = False
    return hit, t, o + t[:, None] * D


def _shade(obj, inst, yaw, p):
    rnd = obj.rnd
    _, pid, Q = inst.sdf(p, yaw, want=True)
    eps = 3e-3
    n = np.zeros_like(p)
    for k in range(3):
        dv = np.zeros(3)
        dv[k] = eps
        n[:, k] = inst.sdf(p + dv, yaw) - inst.sdf(p - dv, yaw)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    D, R, U = camera_basis(rnd["elevation"])
    ls = np.asarray(rnd["light"], float)
    ls /= np.linalg.norm(ls)
    L = ls[0] * R + ls[1] * U - ls[2] * D
    ndl = n @ L

    # ambient occlusion: how much solid there is just above the surface
    ao = rnd.get("ao") or {}
    drop = np.zeros(len(p), int)
    if float(ao.get("strength", 0)) > 0:
        occ = np.zeros(len(p))
        hs = (0.05, 0.11, 0.2)
        for h in hs:
            occ += np.clip((h - inst.sdf(p + n * h, yaw)) / h, 0, 1)
        occ = occ / len(hs) * float(ao["strength"])
        drop = (occ > float(ao["threshold"])).astype(int) + (occ > float(ao["threshold"]) * 1.9).astype(int)

    names = inst.material_of(pid, Q)
    out = np.empty(len(p), dtype=np.int32)
    for name in set(names):
        m = names == name
        mat = obj.mats[name]
        band = np.zeros(m.sum(), int)
        for th in mat["bands"]:
            band += (ndl[m] > th).astype(int)
        band = np.maximum(band - drop[m], 0)
        out[m] = np.asarray(mat["idx"])[band]
    return out, names


def render_instance(obj, inst, yaw):
    """Render one instance into the object's full frame.
    Returns (indices[h, w], filled mask, holes mask: pixels a `cutout` material left see-through)."""
    rnd = obj.rnd
    W, H = obj.size
    ss = int(rnd["supersample"])
    scale = float(rnd["px_per_m"])
    ax, ay = inst.foot
    D, R, U = camera_basis(rnd["elevation"])

    # only cast rays inside the instance's projected bounds
    lo, hi = inst.world_bounds()
    corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
    u, v = corners @ R, corners @ U
    c0 = max(int(math.floor(ax + u.min() * scale)) - 1, 0)
    c1 = min(int(math.ceil(ax + u.max() * scale)) + 1, W)
    r0 = max(int(math.floor(ay - v.max() * scale)) - 1, 0)
    r1 = min(int(math.ceil(ay - v.min() * scale)) + 1, H)
    out = np.zeros((H, W), np.int32)
    if c1 <= c0 or r1 <= r0:
        return out, out > 0, out > 0
    w, h = c1 - c0, r1 - r0
    cols = c0 + (np.arange(w * ss) + 0.5) / ss
    rows = r0 + (np.arange(h * ss) + 0.5) / ss
    cc, rr = np.meshgrid(cols, rows)
    us = ((cc - ax) / scale).ravel()
    vs = ((ay - rr) / scale).ravel()
    hit, t, p = _raymarch(inst, yaw, rnd["elevation"], us, vs)
    idx = np.zeros(len(us), np.int32)
    cut = np.zeros(len(us), bool)
    if hit.any():
        hidx, names = _shade(obj, inst, yaw, p[hit])
        # see-through materials (chain-link, grates): `cutout` is a numpy expression in the object
        # image's whole-pixel coords px, py; where it holds, the sample is a hole, not a hit
        hcut = np.zeros(len(hidx), bool)
        for name in set(names):
            expr = obj.mats[name].get("cutout")
            if expr:
                m = names == name
                px = np.floor(cc.ravel()[hit][m]).astype(int)
                py = np.floor(rr.ravel()[hit][m]).astype(int)
                hcut[m] = np.asarray(eval(expr, {"np": np, "abs": np.abs}, {"px": px, "py": py}), bool)
        hidx[hcut] = 0
        idx[hit] = hidx
        cut[hit] = hcut
        hit = hit & ~cut
    depth = np.where(hit, t, np.inf)

    blocks = idx.reshape(h, ss, w, ss).transpose(0, 2, 1, 3).reshape(h, w, ss * ss)
    dblocks = depth.reshape(h, ss, w, ss).transpose(0, 2, 1, 3).reshape(h, w, ss * ss)
    cblocks = cut.reshape(h, ss, w, ss).transpose(0, 2, 1, 3).reshape(h, w, ss * ss)
    sub = np.zeros((h, w), np.int32)
    zsub = np.full((h, w), np.inf)
    need = rnd["coverage"] * ss * ss
    holes = np.zeros((H, W), bool)
    holes[r0:r1, c0:c1] = cblocks.sum(-1) >= need
    npal = len(obj.palette)
    for r in range(h):
        for c in range(w):
            b = blocks[r, c]
            filled = b[b > 0]
            if len(filled) < need:
                continue
            counts = np.bincount(filled, minlength=npal) * obj.priority
            sub[r, c] = int(np.argmax(counts))
            zsub[r, c] = np.median(dblocks[r, c][b > 0])

    filled = sub > 0
    final = sub.copy()
    mode = rnd["inner_lines"]
    if mode and mode != "none":
        zp = np.pad(zsub, 1, constant_values=np.inf)
        nearer = np.zeros_like(filled)
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nz = zp[1 + dr:1 + dr + h, 1 + dc:1 + dc + w]
            with np.errstate(invalid="ignore"):
                nearer |= (zsub - nz) > rnd["depth_jump"]
        sel = filled & nearer
        final[sel] = obj.shadow_of[sub[sel]] if mode == "selout" else 1
    out[r0:r1, c0:c1] = final
    return out, out > 0, holes & (out == 0)


def outline(ind, holes=None):
    """Add the 1 px silhouette ring around the filled pixels (palette index 1); `holes` stay clear."""
    filled = ind > 0
    fp = np.pad(filled, 1)
    sil = (~filled) & (fp[:-2, 1:-1] | fp[2:, 1:-1] | fp[1:-1, :-2] | fp[1:-1, 2:])
    if holes is not None:
        sil &= ~holes
    out = ind.copy()
    out[sil] = 1
    return out


def shadow_mask(obj):
    W, H = obj.size
    yy, xx = np.mgrid[0:H, 0:W] + 0.5
    m = np.zeros((H, W), bool)
    for inst in obj.instances:
        if inst.shadow:
            rx, ry, dx, dy = inst.shadow
            cx, cy = inst.foot[0] + dx, inst.foot[1] + dy
            m |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1.0
    return m


def render_sprite(obj):
    """A `sprite` object: its PNG pasted at `at`, over the instances' shadows. Returns (RGBA image, warnings)."""
    W, H = obj.size
    src = Image.open(obj.sprite["image"]).convert("RGBA")
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    img.paste(src, obj.sprite["at"])
    warnings = []
    bbox = src.getbbox()
    if bbox:
        x, y = obj.sprite["at"]
        margin = int(obj.rnd.get("margin", 1))
        if x + bbox[0] < margin or y + bbox[1] < margin or x + bbox[2] > W - margin or y + bbox[3] > H - margin:
            warnings.append(f"{obj.name}: the sprite touches the image edge (keep {margin}px clear)")
    a = np.array(img)
    sm = shadow_mask(obj) & (a[..., 3] == 0)
    a[sm] = obj.shadow_rgba
    return Image.fromarray(a, "RGBA"), warnings


def render_object(obj, yaw=0.0):
    """Render every instance, composite back to front. Returns (RGBA image, list of warnings)."""
    if obj.sprite:
        return render_sprite(obj)
    W, H = obj.size
    canvas = np.zeros((H, W), np.int32)
    warnings = []
    margin = int(obj.rnd.get("margin", 1))
    order = sorted(range(len(obj.instances)), key=lambda i: (obj.instances[i].foot[1], obj.instances[i].foot[0]))
    for i in order:
        inst = obj.instances[i]
        ind, filled, holes = render_instance(obj, inst, yaw)
        if margin:
            inner = np.zeros_like(filled)
            inner[margin:H - margin, margin:W - margin] = True
            if (filled & ~inner).any():
                warnings.append(f"{obj.name}: instance {i} touches the image edge (keep {margin}px clear)")
        if obj.rnd["outline"]:
            ind = outline(ind, holes)
        canvas = np.where(ind > 0, ind, canvas)
    rgb = obj.palette[canvas]
    a = np.where(canvas > 0, 255, 0).astype(np.uint8)
    sm = shadow_mask(obj) & (canvas == 0)
    rgb[sm] = obj.shadow_rgba[:3]
    a[sm] = obj.shadow_rgba[3]
    return Image.fromarray(np.dstack([rgb, a]), "RGBA"), warnings
