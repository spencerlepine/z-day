"""
Pixel primitives shared by the wall shapes: edge masks, cel-shaded tone steps, domes.

Light comes from the north-west, as everywhere in the game: the north and west planes are lit, the south and
east planes shaded. Shape is only ever drawn with those tone steps of the material's OWN colour (and by
adding or removing wall pixels), never by painting outline-coloured pixels.
"""
import math

import numpy as np

from materials import ihash

N, S, W, E = (0, -1), (0, 1), (-1, 0), (1, 0)


def nb(M, dx, dy):
    """out[y, x] = M[y + dy, x + dx]; False/0 outside."""
    out = np.zeros_like(M)
    H, Wd = M.shape[:2]
    y0, y1 = max(0, -dy), min(H, H - dy)
    x0, x1 = max(0, -dx), min(Wd, Wd - dx)
    out[y0:y1, x0:x1] = M[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
    return out


def depth(M, d, maxd=3):
    """For each pixel of M: how many px until you leave M walking along `d` (1 = on the edge), 0 if over maxd."""
    out = np.zeros(M.shape, int)
    run = M.copy()
    for k in range(1, maxd + 1):
        ahead = nb(M, d[0] * k, d[1] * k)
        out[run & ~ahead & (out == 0)] = k
        run &= ahead
    return out


_TABLES = {}


def hv(salt, X, Y):
    """A 0..1 hash of the pixel's place in its 16px cell, so a shaped piece tiles along a run."""
    if salt not in _TABLES:
        _TABLES[salt] = np.array([[ihash(salt, x, y) % 1000 / 1000 for x in range(16)] for y in range(16)])
    return _TABLES[salt][np.asarray(Y) % 16, np.asarray(X) % 16]


def tone(c, k):
    """Colour(s) `c` (…, 3) one cel step: k < 1 darker, k > 1 lighter and a touch paler."""
    c = np.asarray(c, float)
    k = np.asarray(k, float)
    if k.ndim:
        k = k[..., None]
    return np.clip(np.where(k > 1, c + (255 - c) * (k - 1) * 0.55, c * k), 0, 255)


class Layer:
    """The wall layer as float arrays, with the flat layer kept for reading the original."""

    def __init__(self, wall, wallcells=None):
        self.rgb = wall[..., :3].astype(float)
        self.a = wall[..., 3].astype(float)
        self.rgb0 = self.rgb.copy()
        self.a0 = self.a.copy()
        self.H, self.W = self.a.shape
        # Who painted each pixel that lies outside its own wall cell (a spill), by the owner's cell (cx, cy);
        # -1 elsewhere. `wallcells` (per px: the px is in a cell holding a wall piece) keeps one piece's art out of another's.
        self.owner = np.full((self.H, self.W), -1, np.int32)
        self.wallcells = wallcells
        self.cur = None

    @property
    def M(self):
        return self.a > 0

    def out(self):
        return np.dstack([np.clip(self.rgb, 0, 255), self.a]).round().astype(np.uint8)

    def inside(self, x, y):
        return 0 <= x < self.W and 0 <= y < self.H

    def own(self, cx, cy):
        """Everything painted from here on belongs to the wall piece in cell (cx, cy)."""
        self.cur = (cx, cy)

    def _claim(self, x, y):
        """May the current owner paint (x, y)? Not into another wall piece's cell; elsewhere the last painter owns it."""
        if self.cur is None:
            return True
        if (x // 16, y // 16) != self.cur:
            if self.wallcells is not None and self.wallcells[y, x]:
                return False
            self.owner[y, x] = self.cur[1] * 4096 + self.cur[0]
        return True

    def paint(self, x, y, rgb, a=255.0):
        if self.inside(x, y) and self._claim(x, y):
            self.rgb[y, x] = np.clip(rgb, 0, 255)
            self.a[y, x] = a

    def shadow(self, x, y, a=88.0):
        """A soft contact shadow on the floor: dark, partly see-through, never over wall."""
        if self.inside(x, y) and self.a[y, x] == 0 and self._claim(x, y):
            self.rgb[y, x] = (10, 10, 18)
            self.a[y, x] = a


LIGHT_DIR = np.array([-0.5, -0.62, 0.6])
LIGHT_DIR /= np.linalg.norm(LIGHT_DIR)
CEL = (0.6, 0.8, 1.0, 1.2)


def dome(L, cx, cy, rx, ry, base, boost=1.0, shadow=True, flat=0.0):
    """
    A rounded stone in 3/4 view: an ellipse (rx wide, ry tall on screen) lit from the north-west and cel-shaded
    in four steps of `base`, so it reads as a volume, with a contact shadow just below it. `flat` blends the normal
    toward the viewer for a softer bump.
    """
    x0, x1 = int(math.floor(cx - rx)) - 1, int(math.ceil(cx + rx)) + 1
    y0, y1 = int(math.floor(cy - ry)) - 1, int(math.ceil(cy + ry)) + 1
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            u, v = (x - cx) / rx, (y - cy) / ry
            r2 = u * u + v * v
            if r2 > 1.0:
                continue
            z = math.sqrt(max(0.0, 1 - r2))
            n = np.array([u * (1 - flat), v * (1 - flat), z + flat])
            n /= np.linalg.norm(n)
            lam = float(n @ LIGHT_DIR)
            step = CEL[min(3, max(0, int((lam + 0.15) / 0.55 * 4 * 0.5 + 0.5)))]
            if r2 > 0.72 and v > 0.2:  # the underside, turning away from the light
                step = min(step, CEL[0] if v > 0.55 else CEL[1])
            k = 1 + (step - 1) * boost
            L.paint(x, y, tone(np.asarray(base, float), k))
    if shadow:
        for x in range(int(round(cx - rx * 0.8)), int(round(cx + rx * 0.8)) + 1):
            L.shadow(x, int(math.ceil(cy + ry)) + 0)
            L.shadow(x, int(math.ceil(cy + ry)) + 1, 46.0)
