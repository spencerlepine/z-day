"""
A floorplan as pixel layers, so a wall SHAPE can be drawn across cell edges.

The painted pieces of `mockup.room()` are laid out as a background (void + floor) and a wall layer, with the
template class of every wall pixel beside it. A shape rewrites the wall layer alone, and may paint on pixels the
flat piece leaves empty (a bulge, a footing on the floor in front of the wall), so nothing is held inside the
template's silhouette. A margin of PAD cells round the plan lets the art spill past the outer walls.
"""
import numpy as np
from PIL import Image

from shapes.ops import E, N, S, W, nb
from template import CAP, OUTLINE, T

PAD = 1
VOID = (28, 28, 38, 255)


def base_of(name, cells):
    """The template piece a (decor / weathered / opening) name is built on: its longest prefix in `cells`."""
    return max((k for k in cells if name.startswith(k)), key=len)


class Scene:
    def __init__(self, plan, images, by_name, cells):
        w, h, floor, struct = plan
        self.cw, self.ch = w, h
        self.W, self.H = (w + 2 * PAD) * T, (h + 2 * PAD) * T
        bg = Image.new('RGBA', (self.W, self.H), VOID)
        self.floor = np.zeros((self.H, self.W), bool)
        self.wall = np.zeros((self.H, self.W, 4), np.uint8)
        self.cls = np.zeros((self.H, self.W), np.int8)
        self.cell_at = {}
        self.cells_of = {}
        for (x, y), name in sorted(floor.items(), key=lambda kv: (kv[0][1], kv[0][0])):
            tile = Image.fromarray(images[by_name[name]], 'RGBA')
            bg.alpha_composite(tile, ((x + PAD) * T, (y + PAD) * T))
            self.floor[(y + PAD) * T:(y + PAD + 1) * T, (x + PAD) * T:(x + PAD + 1) * T] |= np.array(tile)[..., 3] > 0
        for (x, y), name in struct.items():
            box = (slice((y + PAD) * T, (y + PAD + 1) * T), slice((x + PAD) * T, (x + PAD + 1) * T))
            self.wall[box] = images[by_name[name]]
            self.cls[box] = cells[base_of(name, cells)].c
            self.cell_at[name] = self.cell_at.get(name, (x + PAD, y + PAD))
            self.cells_of.setdefault(name, []).append((x + PAD, y + PAD))
        cap = self.cls == CAP
        near = cap.copy()
        for d in (N, S, W, E):
            near |= nb(cap, *d)
        # The cap, with the template's outline row round it (the silhouette edge and the lip): that row is
        # OUTLINE in the template but is the cap's own edge.
        self.capish = (cap | ((self.cls == OUTLINE) & near)) & (self.wall[..., 3] > 0)
        self.wallcells = np.zeros((self.H, self.W), bool)
        for ps in self.cells_of.values():
            for cx, cy in ps:
                self.wallcells[cy * T:(cy + 1) * T, cx * T:(cx + 1) * T] = True
        self.bg = np.array(bg)

    def render(self, wall=None):
        """The scene as an RGBA image, `wall` (default: the flat wall layer) over the background."""
        wall = self.wall if wall is None else wall
        im = Image.fromarray(self.bg, 'RGBA')
        im.alpha_composite(Image.fromarray(wall.astype(np.uint8), 'RGBA'))
        return im

    def crop(self, im, name, margin=6):
        """The cell of piece `name` with `margin` px of what spills out of it."""
        cx, cy = self.cell_at[name]
        return im.crop((cx * T - margin, cy * T - margin, (cx + 1) * T + margin, (cy + 1) * T + margin))
