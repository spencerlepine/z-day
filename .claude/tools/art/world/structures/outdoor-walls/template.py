"""
The grayscale wall template, read as pixel classes.

The template's three opaque tones ARE the classes — lightest is the cap, middle the fill, darkest the
outline — so nothing about a piece's shape lives in code: edit the template and every material follows.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
TEMPLATE_PNG = HERE / 'template' / '16x16-outdoor-walls.png'
TEMPLATE_JSON = HERE / 'template' / 'outdoor-walls.json'
T = 16

EMPTY, OUTLINE, FILL, CAP = 0, 1, 2, 3
# Orientation of a cap pixel's stroke: along a horizontal band or down a vertical rail.
H, V = 0, 1
SIDES = {'N': (0, -1), 'S': (0, 1), 'W': (-1, 0), 'E': (1, 0)}


def load_classes():
    """The template as a class map, its tones sorted by luminance."""
    rgba = np.array(Image.open(TEMPLATE_PNG).convert('RGBA'))
    opaque = rgba[..., 3] > 0
    tones = sorted({tuple(p) for p in rgba[opaque][:, :3]}, key=lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2])
    if len(tones) != 3:
        raise SystemExit(f'the template must have exactly 3 opaque tones (outline, fill, cap), found {len(tones)}')
    classes = np.zeros(opaque.shape, np.uint8)
    for cls, tone in zip((OUTLINE, FILL, CAP), tones):
        classes[(rgba[..., :3] == tone).all(-1) & opaque] = cls
    return classes


def load_pieces():
    """Every tile of the template JSON in sheet order, with its cell and the sheet-level metadata."""
    data = json.loads(TEMPLATE_JSON.read_text())
    (obj_name, obj), = data['objects'].items()
    pieces = []
    for key, tile in obj['tiles'].items():
        pieces.append(dict(key=key, name=tile['name'], description=tile['description'], solid=tile['solid'],
                           index=tile['gid'] - data['firstgid'], cx=tile['position']['x'] // T, cy=tile['position']['y'] // T))
    pieces.sort(key=lambda p: p['index'])
    return data, obj_name, obj, pieces


class Cell:
    """One 16x16 piece of the template, with everything a painter or a damage pass reads off it."""

    def __init__(self, classes):
        self.c = classes
        # A side CONNECTS when the art runs off it as cap or fill; a side closed by outline (a band's
        # base, an end cap) is the wall's edge against the world.
        border = {'N': classes[0, :], 'S': classes[-1, :], 'W': classes[:, 0], 'E': classes[:, -1]}
        self.connects = {s: bool(((b == CAP) | (b == FILL)).any()) for s, b in border.items()}
        self.blank = not classes.any()

    def at(self, x, y, own):
        """The class at (x, y); off the cell, a connecting side continues with `own`, a closed one is empty."""
        if 0 <= x < T and 0 <= y < T:
            return self.c[y, x]
        if (x < 0 and self.connects['W']) or (x >= T and self.connects['E']) \
                or (y < 0 and self.connects['N']) or (y >= T and self.connects['S']):
            return own
        return EMPTY

    def run(self, x, y, dx, dy):
        """How far the class at (x, y) runs along (dx, dy) and back; a run off a connecting side counts double."""
        own = self.c[y, x]
        n = 1
        for sgn in (1, -1):
            k = 1
            while True:
                nx, ny = x + sgn * dx * k, y + sgn * dy * k
                v = self.at(nx, ny, own)
                if v != own:
                    break
                if not (0 <= nx < T and 0 <= ny < T):
                    n += T
                    break
                n += 1
                k += 1
        return n

    def orient(self, x, y):
        """A cap pixel's stroke direction: the longer of its horizontal and vertical runs."""
        return H if self.run(x, y, 1, 0) >= self.run(x, y, 0, 1) else V

    def depth(self, x, y):
        """(rows of fill above, rows of fill below) a fill pixel, within its column."""
        up = 0
        while y - up - 1 >= 0 and self.c[y - up - 1, x] == FILL:
            up += 1
        down = 0
        while y + down + 1 < T and self.c[y + down + 1, x] == FILL:
            down += 1
        return up, down

    def neighbour(self, x, y, side):
        dx, dy = SIDES[side]
        return self.at(x + dx, y + dy, self.c[y, x])

    def protected(self, margin):
        """Pixels within `margin` of a connecting side: damage leaves them as the intact piece draws them."""
        p = np.zeros((T, T), bool)
        if self.connects['N']:
            p[:margin, :] = True
        if self.connects['S']:
            p[-margin:, :] = True
        if self.connects['W']:
            p[:, :margin] = True
        if self.connects['E']:
            p[:, -margin:] = True
        return p
