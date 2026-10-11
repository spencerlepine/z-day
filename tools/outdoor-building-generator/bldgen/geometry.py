"""Solids and exact ray casting.

Units are pixels: 1 tile = 16 px, on the ground and up a wall alike. World axes: +x east (screen
right), +y north (away from the camera), +z up. A solid is a convex polytope (a list of planes
n.p <= d), so a box, a wedge or a gable prism is the same code; a scene is a union of additive solids
minus subtractive ones (a door recess, later a hole knocked through a wall).

Rays are cast analytically (Cyrus-Beck per solid), never marched, so an edge lands exactly on its
pixel and a 16 px wall is exactly 16 px.
"""
import itertools

import numpy as np

EPS = 1e-4
# a `shield`ed solid (a roof lip's deck, lower than the wall top) survives every cut but these roof-cutting ones
ROOF_CUTS = {"roof-hole", "hatch", "skylight", "flue", "ruin", "ruin-floor", "rim-bite"}


class Solid:
    """A convex polytope. `planes` is an (n, 4) array of [nx, ny, nz, d], inside where n.p <= d."""

    def __init__(self, planes, mat, subtract=False, tag=None):
        self.planes = np.asarray(planes, float)
        self.mat = mat
        self.subtract = subtract
        self.tag = tag

    @staticmethod
    def box(x0, y0, z0, x1, y1, z1, mat, subtract=False, tag=None):
        return Solid([[1, 0, 0, x1], [-1, 0, 0, -x0], [0, 1, 0, y1], [0, -1, 0, -y0],
                      [0, 0, 1, z1], [0, 0, -1, -z0]], mat, subtract, tag)

    def transformed(self, rot, offset):
        """Rotate the solid by the 3x3 `rot`, then move it by `offset`."""
        n = self.planes[:, :3] @ rot.T
        d = self.planes[:, 3] + n @ offset
        out = self._like(np.column_stack([n, d]))
        if out.face_mats:
            out.face_mats = [(rot @ np.asarray(v, float), m) for v, m in out.face_mats]
        if out.axis is not None:   # a quarter turn swaps the ridge between x and y
            v = rot @ np.array([1.0, 0, 0] if out.axis == "x" else [0, 1.0, 0])
            out.axis = "x" if abs(v[0]) > 0.5 else "y"
        return out

    def _like(self, planes):
        out = Solid(planes, self.mat, self.subtract, self.tag)
        out.ledge_mat = getattr(self, "ledge_mat", None)
        out.uncut = getattr(self, "uncut", False)
        out.face_mats = getattr(self, "face_mats", None)   # [(outward normal, mat)]: walls of a roof solid
        out.axis = getattr(self, "axis", None)             # a roof's ridge direction, for flat facets
        out.smooth = getattr(self, "smooth", False)        # no inner lines across one of its faces
        out.tone = getattr(self, "tone", 0)                # tones added to every pixel of it (a coping lip)
        out.bands = getattr(self, "bands", None)           # its own light bands (a rounded coping)
        out.shield = getattr(self, "shield", False)        # survives wall cuts (a lowered roof deck)
        out.no_cast = getattr(self, "no_cast", False)      # throws no shadow (a coping cap's overhang)
        return out

    def clipped(self, planes):
        """The same solid cut by extra half-spaces (still convex)."""
        return self._like(np.vstack([self.planes, planes]))

    def bounds(self):
        """Axis-aligned bounds of the polytope's vertices."""
        pts = self.vertices()
        return pts.min(0), pts.max(0)

    def vertices(self):
        """The polytope's vertices (brute force over plane triples, batched: a many-faceted dome has
        ~100 planes)."""
        P = self.planes
        if len(P) < 3:
            return np.array([])
        idx = np.array(list(itertools.combinations(range(len(P)), 3)))
        A, b = P[idx, :3], P[idx, 3]
        ok = np.abs(np.linalg.det(A)) >= 1e-9
        if not ok.any():
            return np.array([])
        pts = np.linalg.solve(A[ok], b[ok][..., None])[..., 0]
        inside = np.all(pts @ P[:, :3].T <= P[:, 3] + 1e-6, axis=1)
        return pts[inside] if inside.any() else np.array([])

    def intersect(self, o, d):
        """Rays o + t d (o: (N, 3); d: (3,) or (N, 3)). Returns tin, tout, entry plane, exit plane."""
        N = len(o)
        n, dist = self.planes[:, :3], self.planes[:, 3]
        num = dist[None, :] - o @ n.T                       # (N, P)
        den = (d @ n.T) if d.ndim == 1 else np.einsum("ij,kj->ik", d, n)
        if den.ndim == 1:
            den = np.broadcast_to(den, num.shape)
        with np.errstate(divide="ignore", invalid="ignore"):
            t = num / den
        enter = den < -1e-12
        leave = den > 1e-12
        miss = np.any((np.abs(den) <= 1e-12) & (num < 0), axis=1)
        t_in = np.where(enter, t, -np.inf)
        t_out = np.where(leave, t, np.inf)
        i_in = np.argmax(t_in, axis=1)
        i_out = np.argmin(t_out, axis=1)
        tin = t_in[np.arange(N), i_in]
        tout = t_out[np.arange(N), i_out]
        tout = np.where(miss | (tin >= tout), -np.inf, tout)
        return tin, tout, i_in, i_out

    def inside(self, p):
        return np.all(p @ self.planes[:, :3].T <= self.planes[:, 3] + 1e-9, axis=1)


class Scene:
    def __init__(self, solids):
        self.solids = list(solids)

    def solid_at(self, p):
        """Inside some additive solid and no subtractive one, or inside an `uncut` solid (boards
        nailed over a window, a door leaf: things that stand in a hole and must not be cut by it)."""
        add = np.zeros(len(p), bool)
        for s in self.solids:
            if not s.subtract and not getattr(s, "uncut", False):
                add |= s.inside(p)
        for s in self.solids:
            if s.subtract:
                add &= ~s.inside(p)
        for s in self.solids:
            if getattr(s, "uncut", False):
                add |= s.inside(p)
        for s in self.solids:
            if getattr(s, "shield", False) and not s.subtract:
                keep = s.inside(p)
                for c in self.solids:
                    if c.subtract and c.tag in ROOF_CUTS:
                        keep &= ~c.inside(p)
                add |= keep
        return add

    def cast(self, o, d, tmin=0.0):
        """First surface along each ray. Returns t (inf = miss), the solid index whose face was hit,
        and the surface normal (pointing back out of the solid, into the air the ray came through)."""
        N = len(o)
        best_t = np.full(N, np.inf)
        best_s = np.full(N, -1)
        best_n = np.zeros((N, 3))
        dd = d if d.ndim == 2 else np.broadcast_to(d, o.shape)
        for si, s in enumerate(self.solids):
            tin, tout, i_in, i_out = s.intersect(o, d)
            if s.subtract:
                t, plane, sign = tout, i_out, -1.0       # leaving a hole = arriving at the solid round it
            else:
                t, plane, sign = tin, i_in, 1.0
            ok = np.isfinite(t) & (tout > tin) & (t > tmin) & (t < best_t)
            if not ok.any():
                continue
            idx = np.nonzero(ok)[0]
            q = o[idx] + (t[idx, None] + EPS) * dd[idx]
            good = self.solid_at(q)
            idx = idx[good]
            best_t[idx] = t[idx]
            best_s[idx] = si
            best_n[idx] = sign * s.planes[plane[idx], :3]
        nn = np.linalg.norm(best_n, axis=1, keepdims=True)
        best_n = np.where(nn > 0, best_n / np.maximum(nn, 1e-12), 0)
        return best_t, best_s, best_n

    def occluded(self, p, d):
        if any(getattr(s, "no_cast", False) for s in self.solids):
            return Scene([s for s in self.solids if not getattr(s, "no_cast", False)]).occluded(p, d)
        t, _, _ = self.cast(p, d, tmin=1e-3)
        return np.isfinite(t)


FACINGS = {"S": 0, "E": 90, "N": 180, "W": 270}


def facing_transform(facing, w, d):
    """Rotation + offset that turns a south-facing model of footprint w x d (px) to face `facing`,
    keeping its footprint at the origin. Returns (rot, offset, new_w, new_d)."""
    a = np.radians(FACINGS[facing])
    c, s = round(np.cos(a)), round(np.sin(a))
    rot = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], float)
    corners = np.array([[0, 0, 0], [w, 0, 0], [0, d, 0], [w, d, 0]], float) @ rot.T
    lo = corners.min(0)
    nw, nd, _ = corners.max(0) - lo
    return rot, -lo, int(round(nw)), int(round(nd))
