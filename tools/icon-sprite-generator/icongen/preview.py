"""Human-facing preview images. Nothing here is loaded by the game.

The cell mock copies the HUD's status cell (`.ui-buff` in SharedStyles.ts) as measured off
`.dev/tmp/stat-hud-wit-icon.png`: dark outer ring, light rim (danger red for an affliction), the
def's border colour (black for an affliction), then the body in the def's fill with the icon
stretched nearest-neighbour into it, as `image-rendering: pixelated` does.
"""
import io
import json
import os
import re
import subprocess

import numpy as np
from PIL import Image, ImageDraw

from .model import HUD, REPO, SIZE

TRAITS = os.path.join(REPO, "src", "entities", "traits")
SCREENSHOT = os.path.join(REPO, ".dev", "tmp", "stat-hud-wit-icon.png")
# SharedStyles.ts UI_THEME
BORDER_DARK = (0x0a, 0x0f, 0x09)
BG_BLACK = (0x07, 0x08, 0x04)
RIM_BUFF = (0x8a, 0x8d, 0x7c)        # hudBarOutline
RIM_DEBUFF = (0x9a, 0x4d, 0x45)      # damage
# Screenshot px: ring, rim, border, body, body padding; the icon is the rest (43 px, ~2.7x).
GEOM = (3, 3, 4, 57, 7)
PITCH, ROW_X, ROW_Y, GROUP_GAP = 84, 70, 234, 21
BG = (24, 26, 22, 255)
TEXT = (210, 210, 190, 255)


def zoom(img, k):
    return img.resize((img.width * k, img.height * k), Image.NEAREST)


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def luma(rgb):
    return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]


def cell_themes():
    """sprite frame -> {fill, border, debuff, name}, read from the BUFF_DEFS / DEBUFF_DEFS source."""
    out = {}
    for fname, debuff in (("Buffs.ts", False), ("Debuffs.ts", True)):
        with open(os.path.join(TRAITS, fname)) as fh:
            src = fh.read()
        for m in re.finditer(r"name:\s*'([^']+)',\s*(?://[^\n]*\n\s*)*sprite:\s*'([^']+)',[\s\S]*?theme:\s*\{([^}]*)\}", src):
            name, sprite, body = m.groups()
            fill = re.search(r"fill:\s*'(#[0-9a-fA-F]{6})'", body)
            border = re.search(r"border:\s*'(#[0-9a-fA-F]{6})'", body)
            out.setdefault(sprite, {
                "name": name,
                "fill": hex_rgb(fill.group(1)) if fill else (60, 60, 60),
                "border": hex_rgb(border.group(1)) if border else None,
                "debuff": debuff,
            })
    return out


def _git_head(rel):
    try:
        return subprocess.run(["git", "-C", REPO, "show", f"HEAD:{rel}"], capture_output=True, check=True).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None


def old_art():
    """frame name -> the art committed at HEAD in src/assets/sprites/hud (before any import)."""
    out = {}
    for js in sorted(os.listdir(HUD)):
        if not js.endswith(".json"):
            continue
        rel = os.path.relpath(os.path.join(HUD, js), REPO)
        raw = _git_head(rel)
        if raw is None:
            continue
        data = json.loads(raw)
        png = _git_head(os.path.join(os.path.dirname(rel), os.path.basename(data.get("image", ""))))
        if png is None:
            continue
        sheet = Image.open(io.BytesIO(png)).convert("RGBA")
        for name, f in (data.get("frames") or {}).items():
            out[name] = sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))
    return out


def fit(img, box):
    """Old art is all sizes; scale it into `box` for a side-by-side."""
    k = box / max(img.width, img.height)
    small = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    out = Image.new("RGBA", (box, box))
    out.paste(small, ((box - small.width) // 2, (box - small.height) // 2))
    return out


def cell(icon, theme, scale=1.0):
    """The HUD status cell at screenshot size (scale 1) or bigger."""
    ring, rim, border, body, pad = (round(v * scale) for v in GEOM)
    side = 2 * (ring + rim + border) + body
    img = Image.new("RGBA", (side, side), (*BORDER_DARK, 255))
    d = ImageDraw.Draw(img)
    rim_c = RIM_DEBUFF if theme["debuff"] else RIM_BUFF
    border_c = BG_BLACK if theme["debuff"] else (theme["border"] or (0x4e, 0x52, 0x45))
    o = ring
    d.rectangle([o, o, side - 1 - o, side - 1 - o], fill=(*rim_c, 255))
    o += rim
    d.rectangle([o, o, side - 1 - o, side - 1 - o], fill=(*border_c, 255))
    o += border
    d.rectangle([o, o, side - 1 - o, side - 1 - o], fill=(*theme["fill"], 255))
    o += pad
    px = side - 2 * o
    img.alpha_composite(icon.resize((px, px), Image.NEAREST), (o, o))
    return img


def checker(w, h, a=(58, 60, 54), b=(44, 46, 40), step=8):
    yy, xx = np.mgrid[0:h, 0:w]
    m = ((xx // step + yy // step) % 2 == 0)[..., None]
    arr = np.where(m, np.array([*a, 255], np.uint8), np.array([*b, 255], np.uint8)).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def contact(entries, themes):
    """One row per icon: name | old art | 1x | 8x | HUD cell (game size) | HUD cell (x1.5)."""
    old = old_art()
    lab_w, gap = 150, 12
    big = zoom(Image.new("RGBA", (SIZE, SIZE)), 8)
    c1 = cell(Image.new("RGBA", (SIZE, SIZE)), {"debuff": True, "fill": (0, 0, 0), "border": None})
    c2 = cell(Image.new("RGBA", (SIZE, SIZE)), {"debuff": True, "fill": (0, 0, 0), "border": None}, 1.5)
    row_h = max(big.height, c2.height) + gap
    cols = [lab_w, 96, SIZE + gap, big.width, c1.width, c2.width]
    w = sum(cols) + gap * (len(cols) + 1)
    sheet = Image.new("RGBA", (w, gap + row_h * len(entries) + 20), BG)
    d = ImageDraw.Draw(sheet)
    d.text((gap, 4), "name | old | 1x | 8x | in cell (game size) | in cell x1.5", fill=TEXT)
    for i, (name, img) in enumerate(entries):
        y = 20 + gap + i * row_h
        theme = themes.get(name, {"debuff": name.startswith("debuff-"), "fill": (60, 60, 60), "border": None})
        x = gap
        d.text((x, y + 4), name, fill=TEXT)
        d.text((x, y + 18), theme.get("name", "(no def uses this frame)"), fill=TEXT)
        x += cols[0] + gap
        if name in old:
            sheet.alpha_composite(fit(old[name], 96), (x, y))
        x += cols[1] + gap
        sheet.alpha_composite(img, (x, y))
        x += cols[2] + gap
        sheet.alpha_composite(checker(big.width, big.height), (x, y))
        sheet.alpha_composite(zoom(img, 8), (x, y))
        x += cols[3] + gap
        sheet.alpha_composite(cell(img, theme), (x, y))
        x += cols[4] + gap
        sheet.alpha_composite(cell(img, theme, 1.5), (x, y))
    return sheet


def overlay(buffs, debuffs, themes):
    """The stat-HUD screenshot with its status row replaced by every new icon: buffs, then afflictions."""
    shot = Image.open(SCREENSHOT).convert("RGBA")
    x = ROW_X
    for group in (buffs, debuffs):
        for name, img in group:
            theme = themes.get(name, {"debuff": name.startswith("debuff-"), "fill": (60, 60, 60), "border": None})
            shot.alpha_composite(cell(img, theme), (x, ROW_Y))
            x += PITCH
        x += GROUP_GAP
    return shot
