"""
A material's ledge colours, painted by the interior walls' own code.

The interior materials are `.claude/tools/art/world/structures/interior-walls/materials.py` `MATERIALS` — the ONE master list; this
tool keeps no palette of its own. For each material the painter (`paint.paint`) is run over a few synthetic
template cells, so a ledge's face is the room wall's own texture (block courses, rivets, rock fissures, slime) at
half height, and its lip, kerbs and treads the wall's cap:

- a face of n rows (n = 8 * drop - 2: 6 for a half ledge, 14, 30 and 46 for 1-3 row cliffs) is a stack of cells as
  the template stacks a tall wall: a cap-bearing cell (cap rows 0-4, outline 5, face from 6), `face_fill` cells,
  and a `face_end` cell whose last face row stands on its base outline, so its foot gets the wall's baseboard and
  contact shading. `template.face_depth` keeps a 4/16-periodic texture continuous down the stack.
- every texture is a function of the pixel's cell-local x, so a face run tiles cell to cell.

A piece is drawn as colour KEYS (`halfledge.py`, the stairs); `Skin.rgba` turns a key and the pixel's column into a
colour. Keys: None transparent, 'O' outline, 'c0'/'c1' cap (shaded/lit), 'cL'/'cD' its bevel highlight and shade,
'cp' coping (a liquid's rim stone), 'f<n>.<d>' face row d of an n-row face ('g' a facet turned south-east, darker;
'h' south-west, lighter; a trailing 'w' wet), 'wl' a waterline, 'wh' the ripple on a liquid under it, 'sh' cast
shadow, 'dk' a pit floor's dark, 'k' void black, 'kf' void black dithered in, 't'/'n'/'r' stair tread, nose and riser, 'rp'/'rl'/'rd' a safety railing's post and rails (fence.py).
"""
import sys
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
IWG = ROOT / '.claude' / 'tools' / 'art' / 'world' / 'structures' / 'interior-walls'
sys.path.insert(1, str(IWG))

from materials import MATERIALS, shade  # noqa: E402  (the interior tool's, read-only)
from paint import paint  # noqa: E402
from template import CAP, FACE, FLOOR, OUTLINE, Cell, T  # noqa: E402

import fence  # noqa: E402

# A see-through wall makes no sense waist high: those materials borrow a solid sibling's face (their sheet still
# exists, so every material keeps its 1:1 ledge sheet).
FACE_FROM = {'cage': 'steel', 'glass': 'clinical', 'glass-greenhouse': 'concrete'}

SHADOW = (20, 20, 26, 96)
VOID = (9, 9, 13)
PIT = (12, 12, 20, 88)       # a cliff pit's floor, darkened: it lies a row or more below the room's
RIPPLE = (230, 236, 226, 72)
FACE_SHADE = 0.86   # a ledge face is in the shade of its own top: darker than the floor it rises from
BY_NAME = {m['name']: m for m in MATERIALS}


def _cell(rows, name):
    """A synthetic template cell: `rows` is 16 class ids, one per row (every column alike)."""
    classes = np.array([[c] * T for c in rows], np.uint8)
    return Cell(classes, np.zeros((T, T), np.uint8), np.ones((T, T), np.float32), name)


def face_stack(n):
    """The cells of an n-row face, as the template stacks a tall wall, and where its face rows lie in each."""
    cells = []
    if n <= 10:
        rows = [CAP] * 5 + [OUTLINE] + [FACE] * n + [OUTLINE] + [FLOOR] * (T - 7 - n)
        return [(_cell(rows, 'ledge_cap'), range(6, 6 + n))]
    cells.append((_cell([CAP] * 5 + [OUTLINE] + [FACE] * 10, 'ledge_cap'), range(6, 16)))
    left = n - 10
    while left > 16 - 4:
        cells.append((_cell([FACE] * 16, 'face_fill_ledge'), range(0, 16)))
        left -= 16
    cells.append((_cell([FACE] * left + [OUTLINE] + [FLOOR] * (T - 1 - left), 'face_end_ledge'), range(0, left)))
    return cells


class Skin:
    """One material's colours for every ledge key."""

    def __init__(self, material, shadows=True):
        self.material = material
        mat = BY_NAME[FACE_FROM.get(material['name'], material['name'])]
        self.face_mat = mat
        self.shadows = shadows
        ramp = material['cap']['ramp']
        self.cap = {'c0': tuple(ramp[0]), 'c1': tuple(ramp[1]), 'cL': shade(ramp[1], 1.1), 'cD': shade(ramp[0], 0.8),
                    'cp': tuple(ramp[0])}
        self.faces = {}
        for n in (6, 14, 30, 46):
            out = []
            for cell, rows in face_stack(n):
                im = paint(cell, mat, shadows)
                out += [im[y, :, :3] for y in rows]
            self.faces[n] = np.array(out)
        face0 = self.faces[6][2]
        # No hard outline (as in interior-wall-generator's outline_colour): a step darker than the face itself.
        self.outline = shade(tuple(int(v) for v in face0.mean(0)), 0.8)
        self.stair = {'t': tuple(ramp[1]), 'n': shade(ramp[1], 1.12), 'r': shade(tuple(int(v) for v in face0.mean(0)), 0.72),
                      'd': shade(self.outline, 1.3)}
        self.wet = shade(tuple(int(v) for v in self.faces[6][-1].mean(0)), 0.5)
        self.rail = fence.KINDS[fence.kind_of(material['name'])]
        self._cache = {}

    def rgba(self, key, u):
        """The colour of `key` at cell column u."""
        if key is None:
            return (0, 0, 0, 0)
        c = self._cache.get((key, u))
        if c is not None:
            return c
        if key == 'O':
            c = self.outline + (255,)
        elif key in self.cap:
            c = self.cap[key] + (255,)
        elif key in self.rail:
            c = self.rail[key] + (255,)
        elif key in self.stair:
            c = self.stair[key] + (255,)
        elif key == 'dk':
            c = PIT
        elif key == 'sh':
            c = SHADOW if self.shadows else (0, 0, 0, 0)
        elif key in ('k', 'kf'):
            c = VOID + (255,)
        elif key == 'wl':
            c = self.wet + (255,)
        elif key == 'wh':
            c = RIPPLE
        elif key[0] in 'fgh':
            wet = key.endswith('w')
            n, d = key[1:].rstrip('w').split('.')
            col = shade(tuple(int(v) for v in self.faces[int(n)][int(d)][u]), FACE_SHADE)
            if key[0] == 'g':
                col = shade(col, 0.84)
            elif key[0] == 'h':
                col = shade(col, 1.1)
            if wet:
                col = shade(col, 0.72)
            c = col + (255,)
        else:
            raise KeyError(key)
        self._cache[(key, u)] = c
        return c

    def image(self, grid):
        """A 16x16 grid of keys (rows of lists, or a flat tuple of 256) as an RGBA array."""
        flat = grid if isinstance(grid, tuple) else tuple(k for row in grid for k in row)
        out = np.zeros((T, T, 4), np.uint8)
        for i, k in enumerate(flat):
            if k is not None:
                out[i // T, i % T] = self.rgba(k, i % T)
        return out
