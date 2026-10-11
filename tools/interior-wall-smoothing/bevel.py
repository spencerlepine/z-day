"""
The BEVEL look on top of the nibble: the visible wall silhouette (face + cap, against the floor or the black void beyond) gets
its corners chamfered, and every wall edge a lit north-west / shaded south-east rim.

Shape is drawn by moving the silhouette (an opening then a closing with a diamond of radius 3, a 45-degree chamfer on every
convex corner and every inside corner) and by two flat tone steps on the pixels along the edge, never by painting a flat
fill inside the square tile. Wherever a corner is cut next to floor, floor shows. `protect` (pixels near doors, links, the
spawn, props and special pieces) keeps the nibble's art untouched so it still joins the doors.
"""
import numpy as np

import bands

sh = bands.shifted
RADIUS = 3
LIT = (1.5, 1.18)      # tone of the 1st and 2nd pixel in from a west / north edge
DARK = (0.5, 0.78)     # ... and from an east / south edge


def tone(rgb, k):
    rgb = np.asarray(rgb, float)
    k = np.asarray(k, float)
    if k.ndim:
        k = k[..., None]
    return np.clip(np.where(k > 1, rgb + (255 - rgb) * (k - 1) * 0.55, rgb * k), 0, 255)


def ball(r):
    return [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1) if abs(dy) + abs(dx) <= r]


def dil(M, offs):
    out = M.copy()
    for dy, dx in offs:
        if dy or dx:
            out |= sh(M, dy, dx)
    return out


def smooth(V, r):
    """Open (round every convex corner) then close (fill every inside corner) with a diamond of radius r; edge-padded."""
    offs = ball(r)
    P = np.pad(V, r + 1, mode='edge')
    opened = dil(~dil(~P, offs), offs) & P          # erode then dilate
    closed = ~dil(~dil(opened, offs), offs)          # dilate then erode
    out = closed | opened
    return out[r + 1:-(r + 1), r + 1:-(r + 1)]


def nearest_colour(rgb, valid, region, steps=8):
    rgb, valid = rgb.copy(), valid.copy()
    for _ in range(steps):
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            take = region & ~valid & sh(valid, dy, dx)
            if take.any():
                rgb[take] = sh(rgb, dy, dx)[take]
                valid |= take
    return rgb


def rim(rgb, V):
    """Tone the first two pixels in from every edge of V: lit on the west / north, shaded on the east / south."""
    floor = ~V
    k = np.ones(V.shape)
    for e in (1, 2):
        ew, ee = bands.edge_dist(floor, 0, -1, 2), bands.edge_dist(floor, 0, 1, 2)
        en, es = bands.edge_dist(floor, -1, 0, 2), bands.edge_dist(floor, 1, 0, 2)
        k = np.where((ew == e) & V, k * LIT[e - 1], k)
        k = np.where((en == e) & V, k * (1 + (LIT[e - 1] - 1) * 0.7), k)
        k = np.where((ee == e) & V, k * DARK[e - 1], k)
        k = np.where((es == e) & V, k * (1 + (DARK[e - 1] - 1) * 0.6), k)
    return tone(rgb, k)


def apply(N, after, zone, void_px, protect_px):
    """The nibble wall layer `N` re-shaped. Returns (W RGBA, drawn mask, exposed mask, added mask): `exposed` pixels were wall
    and are now open beside floor (floor must show), `added` pixels are new wall (inside corners). The visible wall is what `N`
    actually draws that is not the black void colour (so the flat tiles' own art decides, not the band model)."""
    drawn0 = N[..., 3] > 0
    V = drawn0 & ~(N[..., :3] == void_px[..., :3]).all(-1)
    V3 = np.where(protect_px, V, smooth(V, RADIUS))
    gone = V & ~V3
    add = V3 & ~V
    W = N.copy()
    grown = nearest_colour(W[..., :3].astype(float), V, add)
    W[..., :3] = np.where(add[..., None], tone(grown, 0.9).astype(np.uint8), W[..., :3])
    W[gone] = void_px[gone]
    toned = rim(W[..., :3].astype(float), V3).astype(np.uint8)
    W[..., :3] = np.where((V3 & ~protect_px)[..., None], toned, W[..., :3])
    near_floor = bands.box_near(~after, 6)
    exposed = gone & near_floor & ~add
    drawn = (drawn0 | add) & ~exposed
    W[..., 3] = np.where(drawn, 255, 0)
    W[drawn0 & drawn & ~add, 3] = N[..., 3][drawn0 & drawn & ~add]   # a part-transparent piece keeps its own alpha
    return W, drawn, exposed, add
