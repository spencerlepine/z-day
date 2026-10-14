"""
Painting a template cell in a material, and the damage passes that turn an intact piece into a variant.

Damage only ever takes pixels away from the template's shape or recolours pixels inside it, and never
touches the PROTECTED band along a connecting side, so a damaged piece still joins an intact neighbour
(or another damaged one) exactly where the intact piece would.
"""
import random

import numpy as np

from materials import OVERGROWTH, cap_colour, face_colour, ihash, periodic_noise, unit_at
from template import CAP, EMPTY, FILL, OUTLINE, T, H, V

MARGIN = 2  # px kept intact along every connecting side


def _px(c):
    return np.array(list(c) + [255], np.uint8)


def paint(cell, mat, seed=0):
    """The intact piece: each class painted with the material's texture."""
    img = np.zeros((T, T, 4), np.uint8)
    for y in range(T):
        for x in range(T):
            k = cell.c[y, x]
            if k == OUTLINE:
                img[y, x] = _px(mat['outline'])
            elif k == FILL:
                d, rd = cell.depth(x, y)
                img[y, x] = _px(face_colour(mat, x, d, rd, seed))
            elif k == CAP:
                orient = cell.orient(x, y)
                corner = min(cell.run(x, y, 1, 0), cell.run(x, y, 0, 1)) >= 6
                n, w = cell.neighbour(x, y, 'N'), cell.neighbour(x, y, 'W')
                s, e = cell.neighbour(x, y, 'S'), cell.neighbour(x, y, 'E')
                lit = (orient == H and n == OUTLINE) or (orient == V and w == OUTLINE)
                shade = s == FILL or (orient == V and e in (OUTLINE, FILL))
                img[y, x] = _px(cap_colour(mat, x, y, orient, corner, lit, shade and not lit, seed))
    return img


class Damage:
    """One variant being drawn: the image, its live class map, and the pixels damage may touch."""

    def __init__(self, cell, mat, img, seed):
        self.cell, self.mat, self.img = cell, mat, img.copy()
        self.cls = cell.c.copy()
        self.free = ~cell.protected(MARGIN)
        self.rng = random.Random(seed)
        self.seed = seed

    def ok(self, x, y, *classes):
        return 0 <= x < T and 0 <= y < T and self.free[y, x] and self.cls[y, x] in classes

    def clear(self, x, y):
        """Free, and so are its neighbours — a pixel that can be cut away and its new edge outlined."""
        return all(not (0 <= x + dx < T and 0 <= y + dy < T) or self.free[y + dy, x + dx]
                   for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)))

    def where(self, *classes):
        return [(x, y) for y in range(T) for x in range(T) if self.ok(x, y, *classes)]

    def set(self, x, y, colour):
        self.img[y, x] = _px(colour)

    # --- passes -------------------------------------------------------------------------------------------

    def crack(self, length):
        """A hairline crack wandering down the face (or along a rail's cap), lit on its lower-right side."""
        starts = self.where(FILL) or self.where(CAP)
        if not starts:
            return
        x, y = self.rng.choice(starts)
        on = self.cls[y, x]
        for _ in range(length):
            if not self.ok(x, y, on):
                break
            self.set(x, y, self.mat['crack'])
            if self.ok(x + 1, y, on) and self.rng.random() < 0.5:
                self.img[y, x + 1, :3] = np.minimum(255, self.img[y, x + 1, :3].astype(int) + 14)
            if on == FILL:
                y += 1
                x += self.rng.choice((-1, 0, 0, 1))
            else:
                if self.cell.orient(x, y) == H:
                    x += self.rng.choice((-1, 1)) if self.rng.random() < 0.3 else 1
                    y += self.rng.choice((-1, 0, 0, 1))
                else:
                    y += 1
                    x += self.rng.choice((-1, 0, 0, 1))

    def missing_unit(self):
        """A brick or block knocked out of the face: a dark cavity, its top row in deepest shadow."""
        face = self.mat['face']
        fills = self.where(FILL)
        if not fills:
            return False
        self.rng.shuffle(fills)
        for x, y in fills:
            d, _ = self.cell.depth(x, y)
            u = unit_at(face, x, d)
            if u is None:
                continue
            ci, seg, left, right, row, h = u
            top = y - row
            cells = [(ux, uy) for uy in range(top, top + h) for ux in range(left + 1, right)]
            if not all(self.ok(ux, uy, FILL) for ux, uy in cells):
                continue
            for ux, uy in cells:
                self.set(ux, uy, self.mat['cavity'][0 if uy == top else 1])
            return True
        return False

    def chip(self, size, on=(FILL, CAP)):
        """A ragged chip or hole: a small blob in the cavity colours."""
        pts = self.where(*on)
        if not pts:
            return
        x, y = self.rng.choice(pts)
        blob = {(x, y)}
        while len(blob) < size:
            bx, by = self.rng.choice(sorted(blob))
            nx, ny = bx + self.rng.choice((-1, 0, 1)), by + self.rng.choice((-1, 0, 1))
            if self.ok(nx, ny, *on):
                blob.add((nx, ny))
            elif self.rng.random() < 0.2:
                break
        for bx, by in blob:
            above = (bx, by - 1) in blob
            self.set(bx, by, self.mat['cavity'][1 if above else 0])
        return blob

    def rebar(self, blob):
        """Rusted reinforcing bar showing across a spall."""
        rows = sorted({by for _, by in blob})
        if len(rows) < 2:
            return
        row = rows[len(rows) // 2]
        for bx, by in sorted(blob):
            if by == row:
                self.set(bx, by, self.mat['rebar'][1])
            elif by == row + 1 and (bx, row) in blob:
                self.set(bx, by, self.mat['rebar'][0])

    def spray_x(self, colour):
        """A search-and-rescue X sprayed on the face, faded: someone checked this place."""
        spots = [(x, y) for x, y in self.where(FILL) if self.cell.depth(x, y)[0] == 1]
        spots = [(x, y) for x, y in spots if all(self.ok(x + k, y + j, FILL) for k in range(4) for j in range(4))]
        if not spots:
            return
        x, y = self.rng.choice(spots)
        for k in range(4):
            self.set(x + k, y + k, colour)
            self.set(x + 3 - k, y + k, colour)

    def notch(self, width, depth):
        """
        Crumbles a bite out of an outer edge (top, or a rail's side — never the base, which stands on the
        ground): the edge's pixels go transparent and the outline is redrawn along the new edge. Stops
        short of the last cap pixel, so the stroke never breaks.
        """
        edges = []
        for x, y in self.where(OUTLINE):
            for (dx, dy) in ((0, -1), (-1, 0), (1, 0)):
                ox, oy = x + dx, y + dy
                if 0 <= ox < T and 0 <= oy < T and self.cls[oy, ox] == EMPTY:
                    edges.append((x, y, -dx, -dy))
        if not edges:
            return False
        x0, y0, ix, iy = self.rng.choice(edges)
        tx, ty = (1, 0) if iy else (0, 1)  # along the edge
        cut = []
        for k in range(width):
            ex, ey = x0 + tx * k, y0 + ty * k
            if not self.ok(ex, ey, OUTLINE) or not self.clear(ex, ey):
                break
            want = max(1, depth - (1 if k in (0, width - 1) else 0) + self.rng.choice((0, 0, -1)))
            # Walk inward: the outline, then cap. The pixel after the cut becomes the new outline, and at
            # least one cap pixel must remain behind that, or the stroke would break.
            line = [(ex, ey)]
            while len(line) < want and self.ok(line[-1][0] + ix, line[-1][1] + iy, CAP) \
                    and self.clear(line[-1][0] + ix, line[-1][1] + iy):
                line.append((line[-1][0] + ix, line[-1][1] + iy))
            cls_at = lambda px, py: self.cls[py, px] if 0 <= px < T and 0 <= py < T else EMPTY
            while line:
                nx, ny = line[-1][0] + ix, line[-1][1] + iy
                if self.ok(nx, ny, CAP) and cls_at(nx + ix, ny + iy) == CAP:
                    break
                line.pop()
            cut.extend(line)
        if not cut:
            return False
        for px, py in cut:
            self.cls[py, px] = EMPTY
            self.img[py, px] = 0
        # Close the new edge.
        for px, py in cut:
            for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                nx, ny = px + dx, py + dy
                if 0 <= nx < T and 0 <= ny < T and self.cls[ny, nx] in (CAP, FILL):
                    self.cls[ny, nx] = OUTLINE
                    self.set(nx, ny, self.mat['outline'])
                    # The broken top behind it: rough core, not the smooth cap.
                    bx, by = nx + ix, ny + iy
                    if self.ok(bx, by, CAP) and self.rng.random() < 0.7:
                        self.set(bx, by, self.mat['core'])
        return True

    def stain(self, count):
        """Water / soot streaks running down the face from under the cap."""
        tops = [(x, y) for x, y in self.where(FILL) if self.cell.depth(x, y)[0] == 1]
        self.rng.shuffle(tops)
        for x, y in tops[:count]:
            for k in range(self.rng.randint(2, 5)):
                if self.ok(x, y + k, FILL):
                    c = self.img[y + k, x, :3].astype(int)
                    self.img[y + k, x, :3] = (c * 0.55 + np.array(self.mat['stain']) * 0.45).astype(np.uint8)

    def dead_patch(self, size, bare=False):
        """Hedge die-back: brown leaves, or a bare hole with twigs crossing it."""
        pts = self.where(FILL, CAP)
        if not pts:
            return
        cx, cy = self.rng.choice(pts)
        r = size / 2
        for x, y in pts:
            dist = ((x - cx) ** 2 + ((y - cy) * 1.3) ** 2) ** 0.5
            if dist > r + self.rng.random() * 0.8:
                continue
            if bare:
                twig = (x + y + self.seed) % 3 == 0 or (x - y) % 4 == 0
                self.set(x, y, self.mat['twig'][(x + y) % 2] if twig else self.mat['cavity'][0 if dist < r - 1 else 1])
            else:
                n = int(periodic_noise(('dead', self.seed), x, y, 8) * 3)
                self.set(x, y, self.mat['dead'][min(2, n)])

    def overgrow(self, amount):
        """Moss (or scrub, or bramble): cushions on the cap, drips from under it, a fringe at the foot, a vine."""
        og = OVERGROWTH[self.mat['overgrowth']]
        ramp = og['ramp']
        nseed = ('moss', self.seed)
        for y in range(T):
            for x in range(T):
                if not self.ok(x, y, CAP, FILL):
                    continue
                n = periodic_noise(nseed, x, y, 4) * 0.6 + periodic_noise(nseed + (2,), x, y, 8) * 0.4
                if self.cls[y, x] == CAP:
                    if n < 1 - amount * 0.75:
                        continue
                    tone = 3 if self.cell.neighbour(x, y, 'N') == OUTLINE else 2 if n > 0.75 else 1
                else:
                    d, rd = self.cell.depth(x, y)
                    drip = ihash('drip', self.seed, x) % 5
                    if d <= drip * amount - 1 and n > 0.45:
                        tone = 1 if d else 2
                    elif rd <= 1 and n > 1.1 - amount * 0.6:
                        tone = 0 if rd == 0 else 1
                    else:
                        continue
                self.set(x, y, ramp[tone])
        # A vine climbing the face from the foot.
        foots = [(x, y) for x, y in self.where(FILL) if self.cell.depth(x, y)[1] == 0]
        if foots and amount > 0.5:
            x, y = self.rng.choice(foots)
            while self.ok(x, y, FILL, CAP):
                self.set(x, y, og['vine'])
                if self.ok(x + 1, y, FILL) and self.rng.random() < 0.45:
                    self.set(x + 1, y, ramp[2])
                y -= 1
                x += self.rng.choice((0, 0, 1, -1))
