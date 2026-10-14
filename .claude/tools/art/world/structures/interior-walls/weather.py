"""
Weathered variants: every base piece again, grimier — for breaking up long runs of one piece.

A weathered piece only RECOLOURS: grime blotches, a water streak down a face, a chipped cap, dust
on the floor. Nothing within MARGIN px of any cell edge changes, so a weathered piece meets a plain
neighbour (or another weathered one) exactly where the plain pieces would. The build fails if a
variant moves its silhouette or touches the margin.

Weathered pieces sit at firstgid + 200 + k (rows 20-29), k the template index — the same layout as
the base, so a map moves a plain piece to its weathered twin by adding 200.
"""
import numpy as np

from materials import ihash, shade
from template import CAP, EMPTY, FACE, FLOOR, OUTLINE, T

MARGIN = 2
OFFSET = 200


def _darken(img, x, y, k):
    img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), k), 255)


def _inside(x, y):
    return MARGIN <= x < T - MARGIN and MARGIN <= y < T - MARGIN


def _stain(img, x, y, tint, t):
    c = tuple(int(v) for v in img[y, x][:3])
    img[y, x] = (*shade(tuple(int(round(a * (1 - t) + b * t)) for a, b in zip(c, tint)), 0.92), 255)


def weather(base, cell, seed, tint=None, spall=None):
    """The weathered twin of a painted piece. `tint` (a material's `weather_tint`): face blotches and
    the streak stain toward it — rust on sheet metal — instead of only darkening. `spall` (a material's
    `weather_spall`, the rebar's rust): on half the faces a chunk spalled off, a rebar bared in its pit."""
    img = np.array(base, copy=True)
    if cell.blank:
        return img
    c = cell.c

    # Grime blotches: 1-3 soft round patches on wall faces and floors.
    for b in range(1 + ihash('n', seed) % 3):
        cx = MARGIN + 1 + ihash('bx', seed, b) % (T - 2 * MARGIN - 2)
        cy = MARGIN + 1 + ihash('by', seed, b) % (T - 2 * MARGIN - 2)
        r = 1 + ihash('br', seed, b) % 2
        for y in range(cy - r, cy + r + 1):
            for x in range(cx - r, cx + r + 1):
                if not _inside(x, y) or c[y, x] not in (FACE, FLOOR):
                    continue
                if (x - cx) ** 2 + (y - cy) ** 2 <= r * r + (ihash('edge', seed, x, y) % 2):
                    if tint and c[y, x] == FACE:
                        _stain(img, x, y, tint, 0.5)
                    else:
                        _darken(img, x, y, 0.86 if c[y, x] == FACE else 0.9)

    # A water streak down a face, from the first face row in its column.
    if (c == FACE).any():
        x = MARGIN + 1 + ihash('sx', seed) % (T - 2 * MARGIN - 2)
        ys = [y for y in range(T) if c[y, x] == FACE and _inside(x, y)]
        for n, y in enumerate(ys[:4 + ihash('sl', seed) % 5]):
            if tint:
                _stain(img, x, y, tint, 0.6 - 0.06 * n)
            else:
                _darken(img, x, y, 0.8 + 0.03 * n)

    # A spalled chunk off a reinforced face: a dark pit, a lit broken rim over it, the rebar bared across it.
    face = [(x, y) for y in range(MARGIN + 1, T - MARGIN - 1) for x in range(MARGIN, T - MARGIN - 4)
            if all(c[y + dy, x + dx] == FACE for dx in range(5) for dy in (-1, 0, 1))]
    if spall and face and ihash('spall', seed) % 2 == 0:
        x0, y0 = face[ihash('sp', seed) % len(face)]
        w = 3 + ihash('spw', seed) % 3
        for dx in range(w):
            _darken(img, x0 + dx, y0 - 1, 1.12)
            _darken(img, x0 + dx, y0 + 1, 0.62)
            img[y0, x0 + dx] = (*(spall if dx % 3 != 2 else shade(spall, 0.78)), 255)

    # A chip off the cap: one or two darker pixels.
    caps = [(x, y) for y in range(T) for x in range(T) if c[y, x] == CAP and _inside(x, y)]
    if caps:
        x, y = caps[ihash('chip', seed) % len(caps)]
        _darken(img, x, y, 0.82)
        if _inside(x + 1, y) and c[y, x + 1] == CAP:
            _darken(img, x + 1, y, 0.9)

    # Dust specks on floor pixels.
    for y in range(MARGIN, T - MARGIN):
        for x in range(MARGIN, T - MARGIN):
            if c[y, x] == FLOOR and ihash('dust', seed, x, y) % 23 == 0:
                _darken(img, x, y, 0.88)
    return img


def check(cell, base, im, mname):
    """Same silhouette as the base, and nothing changed within MARGIN of an edge."""
    if ((cell.c == EMPTY) != (im[..., 3] == 0)).any():
        raise SystemExit(f'{mname} {cell.name}_weathered: silhouette differs from the template')
    edge = np.ones((T, T), bool)
    edge[MARGIN:T - MARGIN, MARGIN:T - MARGIN] = False
    if (im[edge] != base[edge]).any():
        raise SystemExit(f'{mname} {cell.name}_weathered: weathering reaches a cell edge')
    if (im[cell.c == OUTLINE] != base[cell.c == OUTLINE]).any():
        raise SystemExit(f'{mname} {cell.name}_weathered: weathering recoloured an outline')
