"""Load an `.icon.yaml` file and the icon palette, and render the icon into its 16x16 frame.

See README.md -> "Icon file reference". An icon is a hand-placed grid of ramp tones; the outline
is never drawn by hand, it is added here so every icon gets the same one.
"""
import glob
import os
import subprocess

import numpy as np
import yaml
from PIL import Image

TOOL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
REPO = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=TOOL,
                      capture_output=True, text=True, check=True).stdout.strip()
# The status-effect icon atlases ship to content/art-v2/ui/icons/status-effects: debuff sheets in
# debuffs/, the rest in buffs/ (each folder's sprite-placeholder is not an icon atlas).
STATUS_ICONS = os.path.join(REPO, "content", "art-v2", "ui", "icons", "status-effects")


def sheet_dir(sheet):
    """The folder an icon sheet ships to (`debuff-icons` -> .../debuffs)."""
    return os.path.join(STATUS_ICONS, "debuffs" if sheet.startswith("debuff") else "buffs")


def sheet_jsons():
    """Every shipped icon atlas JSON, buffs then debuffs."""
    return [os.path.join(STATUS_ICONS, d, f) for d in ("buffs", "debuffs")
            for f in sorted(os.listdir(os.path.join(STATUS_ICONS, d)))
            if f.endswith(".json") and f != "sprite-placeholder.json"]

SIZE = 16           # px per icon frame
EMPTY = "."
INK = "#"           # an explicit outline-coloured pixel inside the art (eye sockets, seams)
# Tone keys, darkest -> lightest, one row per ramp slot: `ramps[0]` is drawn with 1-4, `ramps[1]`
# with a-d, `ramps[2]` with w-z. Three slots is the cap on colours per icon, by construction.
SLOTS = ["1234", "abcd", "wxyz"]


def load_palette():
    with open(os.path.join(TOOL, "palettes", "icons.yaml")) as fh:
        return yaml.safe_load(fh)


def all_icons():
    return sorted(glob.glob(os.path.join(TOOL, "icons", "*", "*.icon.yaml")))


class Icon:
    def __init__(self, path):
        self.path = path
        self.name = os.path.basename(path).split(".")[0]          # the SpriteAtlas frame name
        self.sheet = os.path.basename(os.path.dirname(path))      # hud/<sheet>.png + .json
        with open(path) as fh:
            data = yaml.safe_load(fh) or {}
        self.label = data.get("label", self.name)
        self.ramps = list(data.get("ramps") or [])
        self.rows = [r.rstrip() for r in (data.get("art") or "").strip("\n").split("\n")]
        self.offset = tuple(data.get("offset", (0, 0)))


def tone_key(icon, palette):
    """char -> RGB for this icon's ramps. Also returns warnings for ramps it cannot resolve."""
    key, warns = {}, []
    if len(icon.ramps) > len(SLOTS):
        warns.append(f"{len(icon.ramps)} ramps; the cap is {len(SLOTS)}")
    for slot, ramp in zip(SLOTS, icon.ramps):
        tones = palette["ramps"].get(ramp)
        if tones is None:
            warns.append(f"ramp '{ramp}' is not in palettes/icons.yaml")
            continue
        for ch, rgb in zip(slot, tones):
            key[ch] = tuple(rgb)
    return key, warns


def render(icon, palette):
    """-> (16x16 RGBA image, warnings)."""
    outline = palette["outline"]
    ink = tuple(outline["color"])
    t = int(outline.get("thickness", 1))
    key, warns = tone_key(icon, palette)

    h = len(icon.rows)
    w = max((len(r) for r in icon.rows), default=0)
    if any(len(r) != w for r in icon.rows):
        warns.append("art rows are not all the same width (short rows are padded with '.')")
    room = SIZE - 2 * t
    if w > room or h > room:
        warns.append(f"art is {w}x{h}; it must fit {room}x{room} so the outline stays in the frame")

    art = np.zeros((SIZE, SIZE, 4), np.uint8)
    solid = np.zeros((SIZE, SIZE), bool)
    x0 = (SIZE - w) // 2 + icon.offset[0]
    y0 = (SIZE - h) // 2 + icon.offset[1]
    bad = set()
    for y, row in enumerate(icon.rows):
        for x, ch in enumerate(row):
            if ch == EMPTY:
                continue
            px, py = x0 + x, y0 + y
            if not (0 <= px < SIZE and 0 <= py < SIZE):
                continue
            if ch == INK:
                rgb = ink
            elif ch in key:
                rgb = key[ch]
            else:
                bad.add(ch)
                continue
            art[py, px] = (*rgb, 255)
            solid[py, px] = True
    if bad:
        warns.append(f"unknown art key(s) {''.join(sorted(bad))!r} (see SLOTS; is the ramp listed?)")
    if not solid.any():
        warns.append("art is empty")
    edge = solid[:t].any() or solid[-t:].any() or solid[:, :t].any() or solid[:, -t:].any()
    if edge:
        warns.append("art reaches the frame edge, so its outline is cut off there (check `offset`)")

    ring = solid.copy()
    for _ in range(t):
        grow = ring.copy()
        grow[1:, :] |= ring[:-1, :]
        grow[:-1, :] |= ring[1:, :]
        grow[:, 1:] |= ring[:, :-1]
        grow[:, :-1] |= ring[:, 1:]
        if outline.get("corners"):
            grow[1:, 1:] |= ring[:-1, :-1]
            grow[1:, :-1] |= ring[:-1, 1:]
            grow[:-1, 1:] |= ring[1:, :-1]
            grow[:-1, :-1] |= ring[1:, 1:]
        ring = grow
    art[ring & ~solid] = (*ink, 255)
    return Image.fromarray(art, "RGBA"), warns
