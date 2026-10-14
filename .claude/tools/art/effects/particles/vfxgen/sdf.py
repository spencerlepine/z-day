"""Signed-distance primitives and blending operators (all vectorised over N points)."""
import numpy as np


def ellipsoid(p, c, r):
    """Approximate SDF of an axis-aligned ellipsoid (iq's bound)."""
    q = (p - c) / r
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / r, axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def round_cone(p, a, b, r1, r2):
    """Exact SDF of a capsule that tapers from radius r1 at a to r2 at b."""
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = p - a
    y = pa @ ba
    z = y - l2
    w = pa * l2 - ba[None, :] * y[:, None]
    x2 = np.einsum("ij,ij->i", w, w)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d_b = np.sqrt(x2 + z2) * il2 - r2
    d_a = np.sqrt(x2 + y2) * il2 - r1
    d_m = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    return np.where(np.sign(z) * a2 * z2 > k, d_b,
                    np.where(np.sign(y) * a2 * y2 < k, d_a, d_m))


def round_box(p, c, half, radius):
    """Exact SDF of a box with half-extents `half`, corners rounded by `radius`."""
    q = np.abs(p - c) - (half - radius)
    outside = np.linalg.norm(np.maximum(q, 0.0), axis=-1)
    inside = np.minimum(np.max(q, axis=-1), 0.0)
    return outside + inside - radius


def smin(a, b, k):
    """Polynomial smooth minimum (union). k = blend radius in metres; 0 = hard."""
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def ssub(a, b, k):
    """Smooth subtraction: carve b out of a."""
    return -smin(-a, b, k)


def _lattice(ix, iy, iz, seed):
    """Deterministic hash of integer lattice points -> [-1, 1] (pure integer arithmetic, so
    every machine gets the same pixels)."""
    h = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (np.int64(seed) * 2654435761)
    h &= 0xFFFFFFFF
    h = ((h >> 16) ^ h) * 0x45D9F3B & 0xFFFFFFFF
    h = ((h >> 16) ^ h) * 0x45D9F3B & 0xFFFFFFFF
    h = (h >> 16) ^ h
    return (h & 0xFFFF) / 32767.5 - 1.0


def value_noise(q, seed):
    """Smooth 3D value noise in [-1, 1] at points q (N, 3), one lattice cell per unit.
    Its gradient is at most ~3 per unit, which the ray marcher's step factor allows for."""
    f = np.floor(q)
    w = q - f
    s = w * w * (3.0 - 2.0 * w)
    i = f.astype(np.int64)
    out = np.zeros(len(q))
    for dx in (0, 1):
        wx = s[:, 0] if dx else 1.0 - s[:, 0]
        for dy in (0, 1):
            wy = s[:, 1] if dy else 1.0 - s[:, 1]
            for dz in (0, 1):
                wz = s[:, 2] if dz else 1.0 - s[:, 2]
                out += wx * wy * wz * _lattice(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return out
