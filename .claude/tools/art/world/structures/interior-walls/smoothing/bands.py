"""
The mass wall's BAND model, per pixel, and the art for any pixel from the material's own tiles.

A network's mass wall is a pure function of the floor (`.claude/tools/data/maps/lib/networks.mjs` `classify`): rock right
above floor is the face's END row, the rock above that its START row, rock within one cell of those a cap, the rest void.
In pixels, for a solid pixel p and `ds` = steps down to the first non-solid pixel in its column:

    ds 1..16   face_end row (16 - ds)         ds 17..26  face_start face rows (32 - ds, rows 6..15)
    ds 27      the lip (face_start row 5)     ds 28..32  face_start cap rows (32 - ds, rows 4..0)
    otherwise  cap if within 16px (Chebyshev) of floor or a ds<=32 pixel, else void

so the same model works when a floor edge sits on an 8px step instead of a cell edge. Pixels whose class is unchanged by
a nibble are copied from the flat tiles; only the others are drawn here (`art`).
"""
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=Path(__file__).resolve().parent,
                           capture_output=True, text=True, check=True).stdout.strip())
# The game's interior wall sheets (shipped with --ship), in their content/art folder.
WALLS = ROOT / 'content' / 'art' / 'world' / 'indoor' / 'interior-walls'
DS_MAX = 32
CAP_REACH = 16


def shifted(a, dy, dx):
    """out[y, x] = a[y - dy, x - dx], zero outside."""
    out = np.zeros_like(a)
    h, w = a.shape[:2]
    out[max(0, dy):min(h, h + dy), max(0, dx):min(w, w + dx)] = a[max(0, -dy):min(h, h - dy), max(0, -dx):min(w, w - dx)]
    return out


def box_near(mask, r):
    """True within r px (Chebyshev) of `mask`."""
    out = mask.copy()
    for d in range(1, r + 1):
        out |= shifted(mask, d, 0) | shifted(mask, -d, 0)
    both = out.copy()
    for d in range(1, r + 1):
        out |= shifted(both, 0, d) | shifted(both, 0, -d)
    return out


def edge_dist(floor, dy, dx, reach=2):
    """1..reach: how many px away the nearest floor pixel lies in direction (dy, dx) (1 = adjacent), 0 if none within reach."""
    out = np.zeros(floor.shape, np.uint8)
    for k in range(reach, 0, -1):
        out[shifted(floor, -dy * k, -dx * k)] = k
    return out


def classify(solid):
    """Per-pixel class arrays for a solid mask: zone (0 floor, 1 face band, 2 cap, 3 void), ds, and the floor distances
    west/east/north (0..2). Two pixels with equal class arrays are drawn identically."""
    h, w = solid.shape
    ds = np.zeros((h, w), np.uint8)
    for k in range(DS_MAX, 0, -1):
        hit = shifted(~solid, -k, 0)
        ds[hit & solid] = k          # smallest k wins (assigned last)
    face = solid & (ds > 0)
    seen = face | ~solid
    cap = solid & ~face & box_near(seen, CAP_REACH)
    void = solid & ~face & ~cap
    # a void pocket smaller than 13px across (only a nibble makes one) would read as a hole in the cap: it is cap
    void = box_near(~box_near(~void, 6), 6) & void
    cap = solid & ~face & ~void
    zone = np.zeros((h, w), np.uint8)
    zone[face] = 1
    zone[cap] = 2
    zone[void] = 3
    floor = ~solid
    ew, ee, en = edge_dist(floor, 0, -1), edge_dist(floor, 0, 1), edge_dist(floor, -1, 0)
    ew[~solid], ee[~solid], en[~solid] = 0, 0, 0
    return dict(zone=zone, ds=ds * face, ew=ew, ee=ee, en=en)


def same_class(a, b):
    return ((a['zone'] == b['zone']) & (a['ds'] == b['ds']) & (a['ew'] == b['ew']) & (a['ee'] == b['ee'])
            & ((a['en'] == b['en']) | (a['zone'] != 2)))


class Tiles:
    """One material's mass pieces, by name, as (16, 16, 4) uint8 arrays."""

    def __init__(self, material):
        d = json.load(open(WALLS / f'indoor-rooms-{material}.json'))
        im = np.array(Image.open(WALLS / f'indoor-rooms-{material}.png').convert('RGBA'))
        self.by_name = {t['name']: im[t['position']['y']:t['position']['y'] + 16, t['position']['x']:t['position']['x'] + 16]
                        for t in next(iter(d['objects'].values()))['tiles'].values()}
        self.solid = {t['name']: t['solid'] for t in next(iter(d['objects'].values()))['tiles'].values()}

    def __getitem__(self, name):
        return self.by_name[name]


def art(cls, T):
    """RGBA for every pixel of class `cls` (floor pixels transparent), from the material's own tiles `T`."""
    h, w = cls['zone'].shape
    ys, xs = np.mgrid[0:h, 0:w]
    out = np.zeros((h, w, 4), np.uint8)
    ty, tx = ys % 16, xs % 16
    face_end, start = T['face_end'], T['mass_face_start']
    fw, fe = T['face_end_west'], T['face_end_east']
    sw, se = T['mass_face_start_west'], T['mass_face_start_east']

    z = cls['zone']
    ds = cls['ds'].astype(int)
    end_band = (z == 1) & (ds <= 16)
    start_band = (z == 1) & (ds > 16)
    for band, tile, tw, te, row in ((end_band, face_end, fw, fe, 16 - ds), (start_band, start, sw, se, 32 - ds)):
        r = np.clip(row, 0, 15)
        px = tile[r, tx]
        # a floor edge 1-2 px to the side takes the closed-edge piece's own edge columns
        for e in (2, 1):
            px = np.where(((cls['ew'] == e) & band)[..., None], tw[r, e - 1], px)
            px = np.where(((cls['ee'] == e) & band)[..., None], te[r, 16 - e], px)
        out[band] = px[band]

    cap = z == 2
    px = T['mass_interior'][ty, tx]
    n_tile, w_tile, e_tile = T['mass_cap_north'], T['mass_west'], T['mass_east']
    for e in (2, 1):
        px = np.where(((cls['en'] == e) & cap)[..., None], n_tile[e - 1, tx], px)
        px = np.where(((cls['ew'] == e) & cap)[..., None], w_tile[ty, e - 1], px)
        px = np.where(((cls['ee'] == e) & cap)[..., None], e_tile[ty, 16 - e], px)
    out[cap] = px[cap]

    void = z == 3
    out[void] = T['void_fill'][ty, tx][void]
    return out
