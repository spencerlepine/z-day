"""Orthographic 3/4 top-down camera, ray marching, cel shading and pixelisation."""
import numpy as np

FACING = {"right": 0.0, "up": 90.0, "left": 180.0, "down": -90.0,
          # diagonals (output.eight_directions). Like `left`, the game mirrors the right-hand
          # pair to get down_left / up_left, so only these two are ever rendered.
          "down_right": -45.0, "up_right": 45.0, "down_left": -135.0, "up_left": 135.0}


def camera_basis(elev_deg):
    """World: X east (screen right), Y north (away from camera), Z up."""
    e = np.radians(elev_deg)
    D = np.array([0.0, np.cos(e), -np.sin(e)])   # view direction, into the scene
    R = np.array([1.0, 0.0, 0.0])                # screen right
    U = np.array([0.0, np.sin(e), np.cos(e)])    # screen up
    return D, R, U


def rotz(deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


def raymarch(model, posed, yaw, elev, us, vs, max_steps=180):
    D, R, U = camera_basis(elev)
    Minv = rotz(yaw).T                     # world -> model (facing removed)
    reach = float(model.rnd.get("reach", 2.5))
    o = (us[:, None] * R + vs[:, None] * U - D * reach) @ Minv.T
    d = Minv @ D
    t = np.zeros(len(us))
    alive = np.ones(len(us), bool)
    hit = np.zeros(len(us), bool)
    for _ in range(max_steps):
        idx = np.nonzero(alive)[0]
        if len(idx) == 0:
            break
        dist = model.sdf(o[idx] + t[idx, None] * d, posed)
        h = dist < 6e-4
        hit[idx[h]] = True
        alive[idx[h]] = False
        t[idx] += np.maximum(dist, 2e-4) * 0.85
        alive[idx[t[idx] > 2 * reach]] = False
    return hit, t, o + t[:, None] * d


def shade(model, posed, yaw, p):
    """Palette index for each model-space surface point."""
    rnd = model.rnd
    _, pid, cpts = model.sdf(p, posed, want=True)
    eps = 2.5e-3
    n = np.zeros_like(p)
    for k in range(3):
        dv = np.zeros(3)
        dv[k] = eps
        n[:, k] = model.sdf(p + dv, posed) - model.sdf(p - dv, posed)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    M = rotz(yaw)
    D, R, U = camera_basis(model.cam["elevation"])
    ls = np.asarray(rnd["light"], float)
    ls /= np.linalg.norm(ls)
    L = ls[0] * R + ls[1] * U - ls[2] * D
    ndl = (n @ M.T) @ L
    lo, hi = rnd["bands"]
    band = np.where(ndl > hi, 2, np.where(ndl > lo, 1, 0))

    # far-side parts one band darker (classic sprite depth cue)
    mats, _ = posed
    def depth(c_canon, bone):
        Mb = mats[bone]
        return (M @ (Mb[:3, :3] @ (c_canon * model.stylize) + Mb[:3, 3])) @ D
    base = [depth(pt.center, pt.bone) for pt in model.parts if pt.group == model.base_group and pt.op == "union"]
    ref = float(np.mean(base)) if base else 0.0
    for i in np.unique(pid):
        part = model.parts[i]
        if part.far_shade and depth(part.center, part.bone) - ref > rnd["far_shade"]:
            band[pid == i] = np.maximum(band[pid == i] - 1, 0)

    names = model.material_of(pid, cpts)
    out = np.empty(len(p), dtype=np.int32)
    for name in set(names):
        m = names == name
        out[m] = np.asarray(model.mats[name]["idx"])[band[m]]
    return out


def render_frame(model, posed, yaw, scale, anchor, pad=2, inner_lines=None):
    """Render one sprite. Returns (indices[h, w], overflow_flag)."""
    rnd = model.rnd
    fw, fh = model.frame
    ss = int(rnd["supersample"])
    W, H = fw + 2 * pad, fh + 2 * pad
    ax, ay = anchor[0] + pad, anchor[1] + pad
    cols = (np.arange(W * ss) + 0.5) / ss
    rows = (np.arange(H * ss) + 0.5) / ss
    cc, rr = np.meshgrid(cols, rows)
    us = ((cc - ax) / scale).ravel()
    vs = ((ay - rr) / scale).ravel()
    hit, t, p = raymarch(model, posed, yaw, model.cam["elevation"], us, vs)
    idx = np.zeros(len(us), np.int32)
    if hit.any():
        idx[hit] = shade(model, posed, yaw, p[hit])
    depth = np.where(hit, t, np.inf)

    # downsample: coverage threshold + priority-weighted majority colour
    blocks = idx.reshape(H, ss, W, ss).transpose(0, 2, 1, 3).reshape(H, W, ss * ss)
    dblocks = depth.reshape(H, ss, W, ss).transpose(0, 2, 1, 3).reshape(H, W, ss * ss)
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

    filled = out > 0
    final = out.copy()
    mode = inner_lines or rnd["inner_lines"]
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

    crop = final[pad:pad + fh, pad:pad + fw]
    inner = np.zeros_like(filled)
    inner[pad + edge:pad + fh - edge, pad + edge:pad + fw - edge] = True
    overflow = bool((filled & ~inner).any())
    return crop, overflow


def hires_frame(model, posed, yaw, scale, anchor, zoom=4):
    """Smooth, un-pixelised view of the 3D model (for previews/debugging)."""
    fw, fh = model.frame
    ss = 2
    W, H = fw * zoom, fh * zoom
    cols = (np.arange(W * ss) + 0.5) / (ss * zoom)
    rows = (np.arange(H * ss) + 0.5) / (ss * zoom)
    cc, rr = np.meshgrid(cols, rows)
    us = ((cc - anchor[0]) / scale).ravel()
    vs = ((anchor[1] - rr) / scale).ravel()
    hit, t, p = raymarch(model, posed, yaw, model.cam["elevation"], us, vs)
    idx = np.zeros(len(us), np.int32)
    if hit.any():
        idx[hit] = shade(model, posed, yaw, p[hit])
    idx = idx.reshape(H * ss, W * ss)[::ss, ::ss]
    return idx


def to_rgba(model, ind):
    from PIL import Image
    rgb = model.palette[ind]
    a = np.where(ind > 0, 255, 0).astype(np.uint8)
    return Image.fromarray(np.dstack([rgb, a]), "RGBA")


def fit_camera(model):
    """Pixels-per-metre and anchor so every fitted pose fits in the frame."""
    cam = model.cam
    fw, fh = model.frame
    if cam["scale"] != "auto" and cam["anchor"] != "auto":
        return float(cam["scale"]), tuple(float(v) for v in cam["anchor"])
    D, R, U = camera_basis(cam["elevation"])
    umax, vmin, vmax = 0.0, np.inf, -np.inf

    def acc(P, yaw):
        nonlocal umax, vmin, vmax
        w = P @ rotz(yaw).T
        u, v = w @ R, w @ U
        umax = max(umax, np.abs(u).max())
        vmin, vmax = min(vmin, v.min()), max(vmax, v.max())

    for aname in cam.get("fit") or []:
        if aname not in model.anims:
            continue
        a = model.anims[aname]
        for d in model.out["directions"]:
            for f in range(a.frames[d]):
                P = model.posed_points(model.posed(aname, d, f))
                if len(P) == 0:
                    continue
                yaws = range(0, 360, 10) if (aname == "idle" and f == 0) else [FACING[d]]
                for y in yaws:
                    acc(P, y)
    if not np.isfinite(vmin):
        acc(model.posed_points(model.part_matrices(model.rest_pose())), 0)
        for y in range(0, 360, 10):
            acc(model.posed_points(model.part_matrices(model.rest_pose())), y)
    half_w = fw / 2 - 1.4
    scale = min(half_w / umax, (fh - 2.4) / (vmax - vmin)) if cam["scale"] == "auto" else float(cam["scale"])
    anchor = (fw / 2, 1.2 + scale * vmax) if cam["anchor"] == "auto" else tuple(cam["anchor"])
    return scale, anchor
