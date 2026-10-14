"""
The grayscale indoor-rooms template, read as pixel classes.

Unlike the outdoor template's three tones, this sheet carries SEVEN exact colours and they are the
classes: one outline, two cap whites (main + the alt pieces' brighter white), three face sages
(main + the two alt-run shadings) and two floor greys (tile + grout). The colours are pinned, not
sorted by luminance, because sage and grey interleave. Nothing about a piece's shape lives in code:
edit the template (or the 32px authoring sheet beside it, then re-halve) and every material follows.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
TEMPLATE_PNG = HERE / 'source' / '16x16-indoor-rooms.png'
TEMPLATE_JSON = HERE / 'source' / '16x16-indoor-rooms.json'
T = 16

EMPTY, OUTLINE, CAP, FACE, FLOOR = 0, 1, 2, 3, 4

# The template's ANCHOR colours -> (class, tone). Tone 0 is a class's main colour; higher tones are
# the template's own shading variants (the alt side runs, the grout lines), and a material supplies
# one colour per tone so those variants survive the re-skin. The sheet also carries off-anchor
# pixels — the floor tiles' baked noise, an outline highlight — and each of those classifies to its
# NEAREST anchor and keeps its brightness relative to it as a per-pixel scale, so the template's own
# shading survives in any material.
TONES = {
    (58, 58, 80): (OUTLINE, 0),
    (248, 248, 248): (CAP, 0),
    (253, 253, 253): (CAP, 1),
    (156, 169, 158): (FACE, 0),
    (140, 149, 148): (FACE, 1),
    (144, 159, 157): (FACE, 2),
    (210, 209, 214): (FLOOR, 0),
    (232, 231, 237): (FLOOR, 1),
}
TONE_COUNT = {OUTLINE: 1, CAP: 2, FACE: 3, FLOOR: 2}


def load_classes():
    """The template as three maps: class and tone (uint8, EMPTY where transparent) and a float
    brightness scale relative to the pixel's anchor colour (1.0 on the anchor itself)."""
    rgba = np.array(Image.open(TEMPLATE_PNG).convert('RGBA'))
    classes = np.zeros(rgba.shape[:2], np.uint8)
    tones = np.zeros(rgba.shape[:2], np.uint8)
    scales = np.ones(rgba.shape[:2], np.float32)
    opaque = rgba[..., 3] > 0
    anchors = list(TONES)
    for colour in {tuple(int(v) for v in p) for p in rgba[opaque][:, :3]}:
        nearest = min(anchors, key=lambda a: sum((a[i] - colour[i]) ** 2 for i in range(3)))
        cls, tone = TONES[nearest]
        hit = (rgba[..., :3] == colour).all(-1) & opaque
        classes[hit] = cls
        tones[hit] = tone
        scales[hit] = sum(colour) / sum(nearest)
    return classes, tones, scales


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


# Face DEPTH: how many rows a face pixel sits below the top of its wall's side, measured across the
# cells a tall wall stacks. In a cap-bearing cell the face starts at y6 (under the 6px cap band), so
# depth = y - 6. A fill or end cell continues the face a cap cell started 10 rows in, so depth =
# y + 10. Both are ≡ y + 2 (mod 4), so any texture with a 4px vertical period (block courses,
# wainscot lines) lines up across every stack the sheet can build, however tall.
FACE_CONTINUATION_PREFIXES = ('face_fill', 'face_end', 'pier_face_end')


def face_depth(piece_name, y):
    if piece_name.startswith(FACE_CONTINUATION_PREFIXES):
        return y + 10
    return y - 6


class Cell:
    """One 16x16 piece of the template, with what the painter reads off it."""

    def __init__(self, classes, tones, scales, name):
        self.c = classes
        self.t = tones
        self.s = scales
        self.name = name
        self.blank = not classes.any()

    def at(self, x, y):
        """The class at (x, y) inside the cell, EMPTY outside it."""
        if 0 <= x < T and 0 <= y < T:
            return self.c[y, x]
        return EMPTY

    def is_face_base(self, x, y):
        """A face pixel standing on the wall's base outline — where the wall meets the floor."""
        return self.c[y, x] == FACE and self.at(x, y + 1) == OUTLINE

    def is_under_cap(self, x, y):
        """The first face row under a cap's bottom outline."""
        return self.c[y, x] == FACE and self.at(x, y - 1) == OUTLINE and self.at(x, y - 2) == CAP

    def cap_orient(self, x, y):
        """A cap pixel's stroke direction: H if its horizontal run is at least its vertical one."""
        own = self.c[y, x]
        runs = []
        for dx, dy in ((1, 0), (0, 1)):
            n = 1
            for sgn in (1, -1):
                k = 1
                while 0 <= x + sgn * dx * k < T and 0 <= y + sgn * dy * k < T \
                        and self.c[y + sgn * dy * k, x + sgn * dx * k] == own:
                    n += 1
                    k += 1
            runs.append(n)
        return 0 if runs[0] >= runs[1] else 1
