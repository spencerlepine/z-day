"""Human-facing preview images. Nothing here is loaded by the game.

The in-world and slot mocks copy what the game does: ItemSystem stretches a ground drop into a
12x12 world-px box behind SpriteOutline's runtime rim (grey idle, white when it is the pickup
target), and SlotCell stretches the frame into the slot's icon box.
"""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

from .model import REPO

sys.path.insert(0, os.path.join(REPO, ".claude", "tools", "art"))
from served_paths import ground_sheet  # noqa: E402  (ground sheets by name, via the registry)

ART = os.path.join(REPO, "content", "art-v2")
ITEMS = os.path.join(ART, "items")
PROJECTILES = os.path.join(ART, "world", "shared", "projectiles")
GROUNDS = ["grass", "forest-floor", "dirt", "concrete-floor", "wood-plank"]
GROUND_ITEM_SIZE = 12      # src/systems/gameplay/ItemSystem.ts
BG = (24, 26, 22, 255)
INK = (210, 210, 190, 255)
RIM_IDLE = (0x76, 0x7c, 0x6a)
RIM_LIT = (0xf2, 0xf2, 0xf2)


def zoom(img, k):
    return img.resize((img.width * k, img.height * k), Image.NEAREST)


# ------------------------------------------------------------------ the game's current art

def frame_index():
    """Every frame name under content/art-v2/items and the projectiles -> (json path, png path, (x, y, w, h))."""
    out = {}
    sheets = glob.glob(os.path.join(ITEMS, "*", "*.json")) + glob.glob(os.path.join(PROJECTILES, "*.json"))
    for js in sorted(js for js in sheets if os.path.basename(js) != "sprite-placeholder.json"):
        with open(js) as fh:
            data = json.load(fh)
        png = os.path.join(os.path.dirname(js), os.path.basename(data.get("image", "")))
        for name, f in (data.get("frames") or {}).items():
            out.setdefault(name, []).append((js, png, (f["x"], f["y"], f["w"], f["h"])))
    return out


def current_art(name, index=None, n=24):
    """The item's current game art squashed to n px, as the game effectively shows it, or None."""
    hits = (index or frame_index()).get(name)
    if not hits or not os.path.exists(hits[0][1]):
        return None
    _, png, (x, y, w, h) = hits[0]
    im = Image.open(png).convert("RGBA").crop((x, y, x + w, y + h))
    return im.resize((n, n), Image.BOX if im.width > n else Image.NEAREST)


# ------------------------------------------------------------------ grounds

_tiles = {}


def ground_tiles(name):
    """The full-fill variants on the bottom row of an autotile sheet."""
    if name not in _tiles:
        sheet = Image.open(ground_sheet(name)).convert("RGBA")
        tiles = []
        for cx in range(sheet.width // 16):
            t = sheet.crop((cx * 16, 48, cx * 16 + 16, 64))
            if np.array(t)[..., 3].min() == 255:
                tiles.append(t)
        _tiles[name] = tiles or [sheet.crop((16, 16, 32, 32))]
    return _tiles[name]


def ground_field(name, w, h, seed=0):
    tiles = ground_tiles(name)
    rng = np.random.default_rng(seed)
    im = Image.new("RGBA", (w, h))
    for y in range(0, h, 16):
        for x in range(0, w, 16):
            im.paste(tiles[int(rng.integers(len(tiles)))], (x, y))
    return im


def silhouette_ring(sprite, radius, color):
    """SpriteOutline.createOutlineTexture: the silhouette grown by radius (Euclidean)."""
    a = np.array(sprite)[..., 3] > 0
    h, w = a.shape
    out = np.zeros((h + 2 * radius, w + 2 * radius), bool)
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx * dx + dy * dy <= radius * radius:
                out[radius + dy:radius + dy + h, radius + dx:radius + dx + w] |= a
    img = np.zeros(out.shape + (4,), np.uint8)
    img[out] = (*color, 255)
    return Image.fromarray(img, "RGBA")


def world_drop(canvas, sprite, x, y, k, lit=False):
    """Draw a ground drop at screen (x, y), k screen px per world px."""
    n = sprite.width
    radius = max(1, int(np.floor(n / 16 + 0.5)))   # JS Math.round
    ring = silhouette_ring(sprite, radius, RIM_LIT if lit else RIM_IDLE)
    s = GROUND_ITEM_SIZE * k / n
    rs = ring.resize((round(ring.width * s), round(ring.height * s)), Image.NEAREST)
    canvas.alpha_composite(rs, (round(x - radius * s), round(y - radius * s)))
    canvas.alpha_composite(sprite.resize((GROUND_ITEM_SIZE * k, GROUND_ITEM_SIZE * k), Image.NEAREST), (x, y))


# ------------------------------------------------------------------ slots

def slot(sprite, lit=False, rarity=None, u=1.75):
    """SlotCell at 1080p (u = 1.75: a 112 px slot with an 84 px icon box)."""
    s = round(64 * u)
    a = round(4 * u)
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, s - 1, s - 1), fill=(0xeb, 0xec, 0xd7) if lit else (0x0a, 0x0f, 0x09))
    d.rectangle((a // 2, a // 2, s - 1 - a // 2, s - 1 - a // 2), fill=rarity or ((0xb8, 0xae, 0x8e) if lit else (0x60, 0x67, 0x58)))
    d.rectangle((a, a, s - 1 - a, s - 1 - a), fill=(0x07, 0x08, 0x04))
    d.rectangle((a + a // 2, a + a // 2, s - 1 - a - a // 2, s - 1 - a - a // 2),
                fill=(0x53, 0x59, 0x47) if lit else (0x29, 0x2b, 0x24))
    inset = round(8 * u)
    isz = s - 2 * inset
    im.alpha_composite(sprite.resize((isz, isz), Image.NEAREST), (inset, inset))
    return im


# ------------------------------------------------------------------ the preview

def item_preview(name, sprite, old=None):
    """Row 1: current art, the sprite at 1x and 4x, and at 4x on each test ground.
    Row 2: drops in the world at zoom 4 (idle rim, then lit rim) on each ground.
    Row 3: slots at 1080p: plain, selected, rare, legendary."""
    k = 4
    big = zoom(sprite, k)
    pad = 10
    W = pad + len(GROUNDS) * (48 * k + pad)
    H = 16 + big.height + 2 * pad + 16 + 32 * k + pad + 16 + 112 + pad
    out = Image.new("RGBA", (W, H), BG)
    d = ImageDraw.Draw(out)
    x, y = pad, 16
    d.text((x, 2), f"{name}  (current | 1x | 4x | grounds)", fill=INK)
    if old is not None:
        out.alpha_composite(zoom(old, k), (x, y))
        x += big.width + pad
    out.alpha_composite(sprite, (x, y + big.height - sprite.height))
    x += sprite.width + pad
    out.alpha_composite(big, (x, y))
    x += big.width + pad
    for g, gname in enumerate(GROUNDS):
        field = zoom(ground_field(gname, 32, 32, seed=g + 3).crop((4, 4, 28, 28)), k)
        field.alpha_composite(big)
        out.paste(field, (x, y))
        x += big.width + 4
    y += big.height + 2 * pad
    d.text((pad, y), "in world, zoom 4 (idle rim | pickup rim)", fill=INK)
    y += 16
    for g, gname in enumerate(GROUNDS):
        x0 = pad + g * (48 * k + pad)
        field = zoom(ground_field(gname, 48, 32, seed=g * 7 + 1), k)
        world_drop(field, sprite, 7 * k, 10 * k, k)
        world_drop(field, sprite, 29 * k, 10 * k, k, lit=True)
        out.paste(field, (x0, y))
        d.text((x0 + 2, y + 32 * k - 12), gname, fill=INK)
    y += 32 * k + pad
    d.text((pad, y), "slot 1080p (plain | selected | rare | legendary)", fill=INK)
    y += 16
    for i, (lit, rar) in enumerate(((False, None), (True, None), (False, (0x6d, 0x8b, 0xa8)), (False, (0xc3, 0xa3, 0x4e)))):
        out.alpha_composite(slot(sprite, lit, rar), (pad + i * (112 + pad), y))
    return out


def contact_sheet(entries, k=4):
    """entries: [(name, sprite, old or None)] -> one labelled grid: old and new at k x, then the
    new one as a drop on grass and forest floor at zoom 3."""
    z = 3
    fw = 24 * z
    cw = 24 * k * 2 + 2 * (fw + 4) + 24
    ch = 24 * k + 22
    cols = 4
    rows = (len(entries) + cols - 1) // cols
    out = Image.new("RGBA", (cols * cw + 10, rows * ch + 10), BG)
    d = ImageDraw.Draw(out)
    for i, (name, spr, old) in enumerate(entries):
        x = 10 + (i % cols) * cw
        y = 10 + (i // cols) * ch
        d.text((x, y), name, fill=INK)
        if old is not None:
            out.alpha_composite(zoom(old, k), (x, y + 14))
        out.alpha_composite(zoom(spr, k), (x + 24 * k + 4, y + 14))
        for j, g in enumerate(("grass", "forest-floor")):
            f = zoom(ground_field(g, 32, 32, seed=i + j).crop((0, 0, 24, 24)), z)
            world_drop(f, spr, 6 * z, 6 * z, z)
            out.paste(f, (x + 48 * k + 12 + j * (fw + 4), y + 14))
    return out


def native_art(name, index=None):
    """The item's current game art at its own size, or None."""
    hits = (index or frame_index()).get(name)
    if not hits or not os.path.exists(hits[0][1]):
        return None
    _, png, (x, y, w, h) = hits[0]
    return Image.open(png).convert("RGBA").crop((x, y, x + w, y + h))


def native_preview(name, sprite, old=None):
    """For art the game draws at its own size (a projectile): current and new at 1x, 8x on each test
    ground, and rotated 35 degrees as it flies (nearest, like the engine's pixel-art sprites)."""
    k = 8
    pad = 10
    cw = max(sprite.width, old.width if old else 0) * k + 24
    ch = max(sprite.height, old.height if old else 0) * k + 24
    W = pad + max(len(GROUNDS) * (cw + pad), 4 * (cw + pad))
    out = Image.new("RGBA", (W, 16 + 2 * (ch + 16) + 130), BG)
    d = ImageDraw.Draw(out)
    d.text((pad, 2), f"{name}  native {sprite.width}x{sprite.height}  (top row: new, bottom row: current game art)", fill=INK)
    for row, spr in enumerate((sprite, old)):
        if spr is None:
            continue
        y = 16 + row * (ch + 16)
        for g, gname in enumerate(GROUNDS):
            x = pad + g * (cw + pad)
            cell = zoom(ground_field(gname, 48, 32, seed=g + 3).crop((0, 0, cw // k + 1, ch // k + 1)), k).crop((0, 0, cw, ch))
            cell.alpha_composite(zoom(spr, k), ((cw - spr.width * k) // 2, (ch - spr.height * k) // 2))
            out.paste(cell, (x, y))
    y = 16 + 2 * (ch + 16)
    d.text((pad, y), "1x (new, current) and rotated 35deg at 4x (new, current)", fill=INK)
    x = pad
    for spr in (sprite, old):
        if spr is not None:
            out.alpha_composite(spr, (x, y + 20))
            x += spr.width + 10
    for spr in (sprite, old):
        if spr is not None:
            r = zoom(spr, 4).rotate(35, expand=True, resample=Image.NEAREST)
            out.alpha_composite(r, (x + 10, y + 20))
            x += r.width + 20
    return out
