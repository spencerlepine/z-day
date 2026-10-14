"""
Decal extraction: a decor painter draws over a painted wall piece, so the decal is recovered by DIFFERENCE
MATTING. The painter runs twice over the same cell filled with two flat greys; per pixel the two results give
the decal's coverage (alpha) and its colour independent of the wall:

    o1 = a*C + (1-a)*B1,  o2 = a*C + (1-a)*B2   ->   1-a = (o1-o2)/(B1-B2),  C = (o1 - (1-a)*B1) / a

Exact for opaque paint, lerp blends (glows, panes) and multiplicative darkening (shadows -> black at alpha
1-k). A lightening or per-channel wall tint is approximated (see `generate-wall-decals.py` regression report).
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=Path(__file__).resolve().parent,
                           capture_output=True, text=True, check=True).stdout.strip())
sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art' / 'world' / 'structures' / 'interior-walls'))

from decor import apply  # noqa: E402
from template import EMPTY, FACE, T, Cell  # noqa: E402

DARK, LIGHT = 64.0, 192.0
GRADE_SAT, GRADE_VAL = 0.8, 0.9  # the shared palette grade: interior-wall-generator's baked rows use it too


def _flat(cell, grey):
    im = np.zeros((T, T, 4), np.uint8)
    im[cell.c != EMPTY] = (grey, grey, grey, 255)
    return im


def extract(decor, cell, seed):
    """The decal as an RGBA uint8 array: alpha 0 off the face, coverage where the painter touched it."""
    o1 = apply(decor, _flat(cell, int(DARK)), cell, seed)[..., :3].astype(np.float32)
    o2 = apply(decor, _flat(cell, int(LIGHT)), cell, seed)[..., :3].astype(np.float32)
    transmit = ((o1 - o2) / (DARK - LIGHT)).mean(-1)  # 1 - alpha, averaged over channels
    alpha = np.clip(1.0 - transmit, 0.0, 1.0)
    alpha[cell.c != FACE] = 0.0
    alpha[alpha < 0.02] = 0.0
    out = np.zeros((T, T, 4), np.uint8)
    live = alpha > 0
    safe = np.where(live, alpha, 1.0)[..., None]
    colour = (o1 - (1.0 - alpha)[..., None] * DARK) / safe
    out[..., :3][live] = np.clip(np.rint(colour[live]), 0, 255).astype(np.uint8)
    out[..., 3] = np.rint(alpha * 255).astype(np.uint8)
    return out


def grade(decal, sat, val):
    """Desaturate and darken the decal's colour. Black shading tints are untouched by construction (no
    chroma, already dark); alpha is never changed."""
    out = decal.copy()
    rgb = decal[..., :3].astype(np.float32)
    lum = (rgb * np.array([0.299, 0.587, 0.114], np.float32)).sum(-1, keepdims=True)
    rgb = (lum + (rgb - lum) * sat) * val
    out[..., :3] = np.clip(np.rint(rgb), 0, 255).astype(np.uint8)
    return out


def composite(base, decal):
    """The decal over a painted base piece (straight alpha), alpha of the base kept."""
    out = base.copy()
    a = (decal[..., 3:4].astype(np.float32)) / 255.0
    mix = decal[..., :3].astype(np.float32) * a + base[..., :3].astype(np.float32) * (1.0 - a)
    out[..., :3] = np.clip(np.rint(mix), 0, 255).astype(np.uint8)
    out[..., 3] = base[..., 3]
    return out


def validate(decal, cell, name):
    if (decal[..., 3][cell.c != FACE] != 0).any():
        raise SystemExit(f'{name}: decal draws off the face')


def decals(decor, cells, sat=GRADE_SAT, val=GRADE_VAL):
    """Each decor tile's decal: sets `raw` (ungraded) and `image` (graded) on its dict."""
    for d in decor:
        cell = cells[d['base']['name']]
        d['raw'] = extract(d['decor'], cell, d['index'])
        validate(d['raw'], cell, d['name'])
        d['image'] = grade(d['raw'], sat, val)
    return decor


def load_cells(classes, tones, scales, pieces):
    """Every template piece as a Cell, by piece name."""
    cells = {}
    for p in pieces:
        box = (slice(p['cy'] * T, (p['cy'] + 1) * T), slice(p['cx'] * T, (p['cx'] + 1) * T))
        cells[p['name']] = Cell(classes[box], tones[box], scales[box], p['name'])
    return cells
