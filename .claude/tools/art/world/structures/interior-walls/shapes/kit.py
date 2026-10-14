"""The template, its decor and weathered metadata, and one material's flat painted pieces: what shaping starts from."""
import importlib.util
import sys
from pathlib import Path

from template import HERE, ROOT, T, Cell, load_classes, load_pieces

sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art' / 'world' / 'decals'))
from matte import decals, load_cells  # noqa: E402
from slots import decor_pieces  # noqa: E402

_spec = importlib.util.spec_from_file_location('iwg', HERE / 'generate-interior-walls.py')
iwg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(iwg)


class Template:
    """Everything about the template that does not depend on a material."""

    def __init__(self):
        self.classes, self.tones, self.scales = load_classes()
        self.sheet, self.obj_name, self.obj, self.pieces = load_pieces()
        self.decor = decals(decor_pieces(self.pieces), load_cells(self.classes, self.tones, self.scales, self.pieces))
        self.weathered = iwg.weathered_pieces(self.pieces)
        self.by_name = {p['name']: p['index'] for p in self.pieces}
        self.by_name.update({d['name']: d['index'] for d in self.decor})
        self.cells = {}
        for p in self.pieces:
            box = (slice(p['cy'] * T, (p['cy'] + 1) * T), slice(p['cx'] * T, (p['cx'] + 1) * T))
            self.cells[p['name']] = Cell(self.classes[box], self.tones[box], self.scales[box], p['name'])


class FlatKit:
    """A material's flat sheet: `images` by piece index (base, decor, weathered), and the template's cells/names."""

    def __init__(self, tpl, mat, shadows=True):
        self.tpl, self.mat = tpl, mat
        self.cells, self.by_name = tpl.cells, tpl.by_name
        self.sheet, self.ext, self.images = iwg.build(mat, tpl.classes, tpl.tones, tpl.scales, tpl.pieces, tpl.decor,
                                                      tpl.weathered, shadows)
