"""Human-facing mockups. Nothing here is loaded by the game."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from .model import GAME_ROOT, TILE, ROOT

ASSETS = GAME_ROOT / "src" / "assets" / "sprites"
GROUND_SHEETS = {"grass": "16x16-grass.png", "dirt": "16x16-dirt.png", "sidewalk": "16x16-sidewalk.png",
                 "forest-floor": "16x16-forest-floor.png"}
BG = (24, 22, 20, 255)
TEXT = (200, 196, 180, 255)


def zoom(img, k):
    return img.resize((img.width * k, img.height * k), Image.NEAREST)


def ground(w, h, kind="grass", seed=0):
    """A w x h px patch of a game ground: its plain centre tile, now and then a texture variant."""
    sheet = Image.open(ASSETS / "tiles" / "ground" / GROUND_SHEETS[kind]).convert("RGBA")
    tiles = [sheet.crop((i * TILE, 3 * TILE, (i + 1) * TILE, 4 * TILE)) for i in range(4)]
    out = Image.new("RGBA", (w, h))
    rng = np.random.default_rng(seed)
    for y in range(0, h, TILE):
        for x in range(0, w, TILE):
            out.paste(tiles[0] if rng.random() < 0.7 else tiles[rng.integers(1, 4)], (x, y))
    return out


_player = None


def player():
    """The player's first idle frame, cropped to its pixels, and its feet (x, y) in the crop."""
    global _player
    if _player is None:
        sheet = Image.open(ASSETS / "characters" / "player" / "32x32-idle-sheet.png").convert("RGBA")
        f = sheet.crop((0, 0, 32, 32))
        bb = f.getbbox()
        f = f.crop(bb)
        _player = (f, (f.width // 2, f.height - 1))
    return _player


def stamp_player(canvas, x, y):
    """Draw the player with its feet at (x, y)."""
    f, (fx, fy) = player()
    canvas.alpha_composite(f, (int(x - fx), int(y - fy)))


def label(img, text, k):
    """Upscale k x and put a caption strip on top."""
    z = zoom(img, k)
    out = Image.new("RGBA", (z.width, z.height + 14), BG)
    out.paste(z, (0, 14))
    ImageDraw.Draw(out).text((1, 1), text, fill=TEXT)
    return out


def scene_tile(sprite, kind="grass", people=True, seed=0, pad=TILE):
    """A building on a patch of ground with a tile of margin, a player in front of its door row and
    one standing in its walk-behind band (half hidden, as in the game)."""
    W, H = sprite.size
    out = ground(W + 2 * pad, H + 2 * pad, kind, seed)
    if people and H > W // 2:
        stamp_player(out, pad + W - 7, pad + 6)        # behind the roof, NE: drawn first
    out.alpha_composite(sprite, (pad, pad))
    if people:
        stamp_player(out, pad + 6, pad + H + 10)       # in front, SW of the door
    return out


def grid_overlay(sprite, collider, k=6, colliders=None):
    """k x on grass with the tile grid (yellow), the solid footprint (red) and the walk-behind band
    (blue: roof over open ground, where an entity is drawn behind the building)."""
    W, H = sprite.size
    g = ground(W, H)
    g.alpha_composite(sprite)
    z = zoom(g, k)
    d = ImageDraw.Draw(z, "RGBA")
    cx, cy, cw, ch = collider
    if cy > 0:
        d.rectangle([0, 0, W * k - 1, cy * k - 1], fill=(80, 140, 230, 50))
    for bx, by, bw, bh in colliders or [collider]:
        d.rectangle([bx * k, by * k, (bx + bw) * k - 1, (by + bh) * k - 1], outline=(230, 60, 60, 255), width=2)
    for x in range(0, W + 1, TILE):
        d.line([(x * k, 0), (x * k, H * k)], fill=(220, 210, 110, 200))
    for y in range(0, H + 1, TILE):
        d.line([(0, y * k), (W * k, y * k)], fill=(220, 210, 110, 200))
    return z


def table(rows, col_titles, row_titles, gap=8):
    """rows: [[img or None]] -> one image, cells bottom-aligned per row, titled."""
    cw = [max((r[c].width for r in rows if r[c] is not None), default=0) for c in range(len(col_titles))]
    rh = [max((im.height for im in r if im is not None), default=0) for r in rows]
    lw = 110
    W = lw + sum(cw) + gap * (len(cw) + 1)
    H = 18 + sum(rh) + gap * (len(rh) + 1)
    out = Image.new("RGBA", (W, H), BG)
    d = ImageDraw.Draw(out)
    x = lw + gap
    for c, t in enumerate(col_titles):
        d.text((x, 4), t, fill=TEXT)
        x += cw[c] + gap
    y = 18 + gap
    for r, row in enumerate(rows):
        d.text((4, y + rh[r] // 2 - 6), row_titles[r], fill=TEXT)
        x = lw + gap
        for c, im in enumerate(row):
            if im is not None:
                out.alpha_composite(im, (x, y + rh[r] - im.height))
            x += cw[c] + gap
        y += rh[r] + gap
    return out


def save(img, path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    img.save(path)
    try:
        path = Path(path).relative_to(ROOT)
    except ValueError:
        pass
    print("wrote", path)
