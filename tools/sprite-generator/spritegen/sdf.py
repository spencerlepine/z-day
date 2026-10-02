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
