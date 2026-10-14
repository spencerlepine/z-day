"""
Lumpy silhouettes: a material's straight outer edges pushed out in low-poly bumps, 16-periodic along the edge.

Applied to the template's class map before painting, so every piece of a band or rail carries the same
profile and joins its neighbours exactly. Edges on a cell border (a base, a connecting side) are left alone,
and convex corners are rounded by a pixel.
"""
from template import CAP, EMPTY, OUTLINE, T

DIRS = {'N': (0, -1), 'S': (0, 1), 'W': (-1, 0), 'E': (1, 0)}
PHASE = {'N': 0, 'S': 5, 'W': 3, 'E': 9}


def lumpify(classes, profile):
    out = classes.copy()
    H, W = classes.shape
    inb = lambda x, y: 0 <= x < W and 0 <= y < H
    get = lambda x, y: classes[y, x] if inb(x, y) else EMPTY
    for ty in range(0, H, T):
        for tx in range(0, W, T):
            cell = classes[ty:ty + T, tx:tx + T]
            if not cell.any():
                continue
            for y in range(ty + 1, ty + T - 1):
                for x in range(tx + 1, tx + T - 1):
                    if classes[y, x] != OUTLINE:
                        continue
                    empties = [s for s, (dx, dy) in DIRS.items() if get(x + dx, y + dy) == EMPTY]
                    if len(empties) == 2 and empties[0] in 'NS' and empties[1] in 'WE':
                        out[y, x] = EMPTY  # round a convex corner
                        continue
                    if len(empties) != 1:
                        continue
                    s = empties[0]
                    nx, ny = DIRS[s]
                    tx_, ty_ = abs(ny), abs(nx)  # tangent
                    straight = all(get(x + k * tx_, y + k * ty_) == OUTLINE and get(x + k * tx_ + nx, y + k * ty_ + ny) == EMPTY
                                   for k in (-1, 1))
                    if not straight:
                        continue
                    t = (x if s in 'NS' else y) + PHASE[s]
                    o = profile[t % 16]
                    if o > 0:
                        ok = all(inb(x + nx * k, y + ny * k) and tx < x + nx * k < tx + T - 1 and ty < y + ny * k < ty + T - 1
                                 and get(x + nx * k, y + ny * k) == EMPTY for k in range(1, o + 1))
                        if ok:
                            for k in range(1, o + 1):
                                out[y + ny * k, x + nx * k] = OUTLINE
                            for k in range(o):
                                out[y + ny * k, x + nx * k] = CAP
                    elif o < 0:
                        out[y, x] = EMPTY
                        out[y - ny, x - nx] = OUTLINE
    return out
