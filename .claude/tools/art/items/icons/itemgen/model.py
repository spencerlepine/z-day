"""Load an `.item.yaml` file: an objgen object with item defaults, the items palette and `tilt`.

See README.md -> "Item file reference". The shape format (materials, groups, parts, regions) is
objgen's, imported from .claude/tools/art/world/props unchanged; only the defaults and the frame
handling differ.
"""
import os
import subprocess
import sys

TOOL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
REPO = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=TOOL,
                      capture_output=True, text=True, check=True).stdout.strip()
sys.path.insert(0, os.path.join(REPO, ".claude", "tools", "art", "world", "props"))

from objgen.model import DEFAULTS, Object, deep_merge, euler  # noqa: E402

SIZE = 24          # px per item frame: 2 texels per pixel in the 12 px ground box and the slot icon
FIT = SIZE - 2     # long side of the outlined art: 1 px clear on every side

ITEM_RENDER = {
    "supersample": 4,
    "outline": True,
    "inner_lines": "selout",
    "depth_jump": 0.1,
    "ao": {"strength": 0.5, "threshold": 0.35},
    "margin": 0,       # the work canvas is oversized; the frame edge is checked after the fit
}


class Item(Object):
    def __init__(self, path):
        super().__init__(path)
        raw = self.raw
        self.name = str(self.name)      # `name: 1911` loads as an int
        self.category = raw.get("category") or os.path.basename(os.path.dirname(self.path))
        # Where the art ships, under content/art-v2: an item's icon lives in items/<category>; a
        # `projectiles` model is the in-flight sprite, which is world art, not an item icon.
        self.out_dir = "world/shared/projectiles" if self.category == "projectiles" else f"items/{self.category}"
        self.rnd = deep_merge(deep_merge(DEFAULTS["render"], ITEM_RENDER), raw.get("render") or {})
        self.yaw = float(raw.get("yaw", 0.0))
        # `frame: [w, h]` is for sprites the game draws at native size (a projectile in flight),
        # not as a 24 px item. The art is fitted to leave 1 px clear on every side
        self.frame = tuple(int(v) for v in raw.get("frame", (SIZE, SIZE)))
        # `tilt: [pitch, roll]` tips the whole item about the origin: the ~35-40° diagonal lay of
        # long items. The origin is also the ground clip: nothing renders below z = 0
        tilt = raw.get("tilt")
        # objgen clips everything below z = 0 (the ground). Tipping an item about the origin swings
        # its low end under that plane and slices it flat, so a tilted item may be lifted clear of it
        # (`lift: 1`, metres, opt-in: the default keeps the flat cut the approved items were drawn with)
        lift = float(raw.get("lift", 0.0))
        for inst in self.instances:
            if tilt:
                inst.tilt = euler(float(tilt[0]), 0.0, float(tilt[1]))
            inst.sink -= lift
        self.inline = [n for n, m in (raw.get("materials") or {}).items()
                       if not isinstance(m.get("ramp", m.get("color")), str)]

    def _load_palette(self, raw, materials):
        raw = dict(raw)
        pal = raw.get("palette", "items")
        if not os.path.exists(str(pal)):
            raw["palette"] = os.path.join(TOOL, "palettes", f"{pal}.yaml")
        self.enforce_palette = bool(raw.get("enforce_palette", True))
        super()._load_palette(raw, materials)
        self.allowed = _palette_colors(raw["palette"])

    def mat_colors(self, name):
        return {tuple(int(v) for v in self.palette[i]) for i in self.mats[name]["idx"]}


def _palette_colors(path):
    import yaml
    with open(path) as fh:
        lib = yaml.safe_load(fh) or {}
    cols = {tuple(lib.get("outline", [31, 28, 24]))}
    cols |= {tuple(c) for r in (lib.get("ramps") or {}).values() for c in r}
    cols |= {tuple(c) for c in (lib.get("singles") or {}).values()}
    return cols
