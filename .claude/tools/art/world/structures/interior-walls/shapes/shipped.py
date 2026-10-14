"""
The approved wall shapes, in the form that ships: one function per shape, `fn(scene, variant) -> wall layer`.

The prototypes in rungs.py were drawn across whole rooms. These are the same looks reworked so each piece can be a
tile of its own and still join its neighbours exactly:

  - every feature is placed by its position in the 16px cell (never by a running count over the room), so a piece
    is the same wherever it stands;
  - features that vary between VARIANTS of a run piece stay clear of the cell edges they join on (or are zero
    there), so any variant meets any other variant, an end piece or a corner;
  - art that leaves the wall's cell (a bulge, a footing stone) is contained in the cell's own columns (or rows,
    beside a side wall), so each wall piece owns its spill tiles outright and no two pieces ever paint one pixel.

`variant` 0 is the piece every shaped sheet keeps at the base index; 1 and 2 are the interchangeable variants.
"""
import numpy as np

from materials import ihash, periodic_noise
from shapes import rungs
from shapes.ops import E, N, S, W, Layer, depth, dome, hv, nb, tone
from template import FACE, T

# Template pieces that repeat along a run: the ones given variants.
RUN_PIECES = ('wall_run_north', 'wall_run_south', 'wall_west_run', 'wall_east_run', 'wall_west_run_alt',
              'wall_east_run_alt', 'face_fill', 'face_end', 'face_end_alt', 'mass_cap_north', 'mass_face_start',
              'pier_run')
VARIANTS = 3


def _plain(sc, layer):
    return layer, np.full(layer.shape[:2], -1, np.int32)


def flat(sc, v=0):
    return _plain(sc, sc.wall.copy())


def rounded_top(sc, v=0):
    """B: radius-3 rounding on every convex corner of the silhouette, the new edge lit north-west, shaded south-east."""
    return _plain(sc, rungs.rounded(sc, 'B'))


def bevel_chamfer(sc, v=0):
    """A: a one pixel bevel on the cap only, lit north-west, shaded south-east and under the cap's lip."""
    return _plain(sc, rungs.bevel(sc, 'A'))


def rough_damaged(sc, v=0):
    """B: breaks on the silhouette (two planes of exposed broken stone) and hairline cracks across the face."""
    L = Layer(sc.wall, sc.wallcells)
    M0 = L.M.copy()
    H, Wd = M0.shape
    Y, X = np.mgrid[0:H, 0:Wd]
    opens = {d: M0 & ~nb(M0, *d) for d in (N, S, W, E)}
    for d in (N, W, E):
        # One candidate per cell edge, at a column (row, beside a side wall) 4-11 px along the cell: the break's
        # span (+-3) then never reaches a cell edge, which is what lets variants swap.
        target = 4 + ihash('chipt', v, d[0], d[1]) % 8
        along = X if d[1] else Y
        sites = opens[d] & (along % T == target) & (hv(f'chip{v}{d}', X, Y) < 0.62)
        for y, x in zip(*np.nonzero(sites)):
            rungs.chip(L, M0, opens, int(x), int(y), 2 + int(hv(f'sz{v}', x, y) > 0.7))
    tx, ty = 4 + ihash('crkx', v) % 8, 4 + ihash('crky', v) % 5
    if ihash('crkp', v) % 4:  # three cells in four carry a crack
        sg = 1 if ihash('crks', v) % 2 else -1
        start = (sc.cls == FACE) & M0 & (depth(M0, N, 4) >= 3) & (X % T == tx) & (Y % T == ty)
        for y, x in zip(*np.nonzero(start)):
            for i in range(6):
                px, py = int(x) + (i // 2) * sg, int(y) + i
                if L.inside(px, py) and sc.cls[py, px] == FACE and M0[py, px]:
                    L.rgb[py, px] = tone(L.rgb0[py, px], 0.6)
                    if L.inside(px - 1, py) and sc.cls[py, px - 1] == FACE and M0[py, px - 1]:
                        L.rgb[py, px - 1] = tone(L.rgb0[py, px - 1], 1.2)
    return L.out(), L.owner


def bumpy_varying(sc, v=0):
    """C: rounded lobes 8px wide, up to 4px deep, with a 2px gap between (so a cell edge is always a gap), and a
    wobble 0-2px into the room beside the side walls."""
    L = Layer(sc.wall, sc.wallcells)
    M0 = L.M.copy()

    def prof(x):
        j, c = (x % T) // 8, x % 8
        if c in (0, 7):
            return 0
        D = 2 + int(hv(f'pil{v}', j * 8, 0) * 3)
        return int(round(D * max(0.0, 1 - ((c - 3.5) / 3.0) ** 2) ** 0.5))

    rungs.bulge_south(L, M0, sc, prof)
    for dx in (-1, 1):
        edge = M0 & ~nb(M0, dx, 0) & nb(sc.floor, dx, 0)

        def ext(y, dx=dx):
            # variant-independent on the two rows that touch the next cell, so neighbours agree there
            seed = ('bumpside', dx, v if 1 <= y % T <= T - 2 else 0)
            return int(3 * periodic_noise(seed, 0, y % T, 4))

        for y, x in zip(*np.nonzero(edge)):
            x, y = int(x), int(y)
            L.own(x // T, y // T)
            e = ext(y)
            base = L.rgb0[y, x - dx] if M0[y, x - dx] else L.rgb0[y, x]
            for k in range(1, e + 1):
                if M0[y, x + dx * k]:
                    break
                f = 1.0 if k < e else (1.14 if dx < 0 else 0.86)
                if ext(y - 1) < e:
                    f *= 1.18
                elif ext(y + 1) < e:
                    f *= 0.8
                L.paint(x + dx * k, y, tone(base, f))
            if dx > 0 and e:
                L.shadow(x + e + 1, y, 60)
    return L.out(), L.owner


def rocky_low_poly(sc, v=0):
    """B: faceted walls, and along the foot and up the floor side of the walls a row of rounded stones, each
    contained in its 8px (or, beside a side wall, 8 rows) share of the cell, like the outdoor cliff's foot."""
    L = Layer(sc.wall, sc.wallcells)
    M0 = L.M.copy()
    rungs.facets(L, M0, sc, 3, 'fb')
    H, Wd = M0.shape
    foot = M0 & ~nb(M0, 0, 1) & nb(sc.floor, 0, 1) & ~sc.capish
    for gx in range(0, Wd, T):
        for i, cx in enumerate((3.5, 11.5)):
            rx = 3.7 + 0.3 * hv(f'rx{v}', i, 0)
            ry = 3.2 + 1.0 * hv(f'ry{v}', i, 1)
            ofs = 0.9 + 0.7 * hv(f'of{v}', i, 2)
            col = gx + int(cx)
            for y0 in np.nonzero(foot[:, col])[0]:
                y0 = int(y0)
                L.own(gx // T, y0 // T)
                cells = [(xx, yy) for xx in range(col - 1, col + 2) for yy in (y0 - 3, y0 - 2, y0 - 1) if M0[yy, xx]]
                base = np.mean([L.rgb0[yy, xx] for xx, yy in cells] or [L.rgb0[y0, col]], axis=0)
                dome(L, gx + cx, y0 + ofs, rx, ry, base)
    for dx in (-1, 1):
        edge = M0 & ~nb(M0, dx, 0) & nb(sc.floor, dx, 0)
        for gy in range(0, H, T):
            for i, cy in enumerate((3.5, 11.5)):
                srx = 2.2 + 0.4 * hv(f'srx{v}', i, 3)
                sry = 3.5 + 0.4 * hv(f'sry{v}', i, 4)
                row = gy + int(cy)
                for x in np.nonzero(edge[row])[0]:
                    x = int(x)
                    L.own(x // T, row // T)
                    base = L.rgb0[row, x - dx] if M0[row, x - dx] else L.rgb0[row, x]
                    dome(L, x + dx * 0.4 * srx, gy + cy, srx, sry, base, shadow=False)
    return L.out(), L.owner


SHAPES = {
    'flat-90': flat,
    'rounded-top': rounded_top,
    'bevel-chamfer': bevel_chamfer,
    'rough-damaged': rough_damaged,
    'bumpy-varying': bumpy_varying,
    'rocky-low-poly': rocky_low_poly,
}
# Shapes whose run pieces get variants (the ones with features that would visibly repeat every 16px).
VARIED = ('rough-damaged', 'bumpy-varying', 'rocky-low-poly')
# Shapes that put art in the neighbouring floor cells.
SPILLS = ('bumpy-varying', 'rocky-low-poly')
# Wall decals and baked decor only land on these (the others are too bumpy for flat overlays to read).
DECALS = ('flat-90', 'rough-damaged')
