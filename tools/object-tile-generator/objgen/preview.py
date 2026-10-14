"""Human-facing preview images. Nothing here is loaded by the game."""
import numpy as np
from PIL import Image, ImageDraw

# The game's ground colours (.claude/tools/art/world/terrain/ground REPLACEMENTS): what objects stand on.
GROUNDS = {"grass": (68, 94, 78), "forest-floor": (74, 69, 48), "dirt": (69, 59, 46)}


def on_ground(img, color):
    bg = Image.new("RGBA", img.size, color + (255,))
    bg.alpha_composite(img)
    return bg


def zoom(img, k):
    return img.resize((img.width * k, img.height * k), Image.NEAREST)


def object_preview(obj, img, boxes):
    """1x, 3x and 8x on each ground, plus an 8x copy with the tile grid and colliders drawn."""
    W, H = img.size
    tiles = []
    for col in GROUNDS.values():
        g = on_ground(img, col)
        tiles.append(g)
    row1 = Image.new("RGBA", ((W + 4) * 3, H + 4), (24, 22, 20, 255))
    for i, t in enumerate(tiles):
        row1.paste(t, (2 + i * (W + 4), 2))
    big = [zoom(t, 8) for t in tiles]
    grid = zoom(on_ground(img, GROUNDS["grass"]), 8)
    d = ImageDraw.Draw(grid)
    for x in range(0, W + 1, 16):
        d.line([(x * 8, 0), (x * 8, H * 8)], fill=(200, 200, 120, 255))
    for y in range(0, H + 1, 16):
        d.line([(0, y * 8), (W * 8, y * 8)], fill=(200, 200, 120, 255))
    for (x, y, w, h) in boxes:
        d.rectangle([x * 8, y * 8, (x + w) * 8 - 1, (y + h) * 8 - 1], outline=(220, 60, 60, 255), width=2)
    for inst in obj.instances:
        fx, fy = inst.foot * 8
        d.ellipse([fx - 4, fy - 4, fx + 4, fy + 4], outline=(80, 160, 230, 255), width=2)
    pw = W * 8 * 4 + 50
    ph = H * 8 + (H + 4) * 3 + 30
    out = Image.new("RGBA", (pw, ph), (24, 22, 20, 255))
    out.paste(zoom(row1, 3), (10, 10))
    for i, b in enumerate(big + [grid]):
        out.paste(b, (10 + i * (W * 8 + 10), (H + 4) * 3 + 20))
    return out


def contact_sheet(entries, k=3):
    """entries: [(name, img)] -> one labelled image, every object at k x on forest floor and grass."""
    pad = 6
    cells = []
    for name, img in entries:
        a = zoom(on_ground(img, GROUNDS["grass"]), k)
        b = zoom(on_ground(img, GROUNDS["forest-floor"]), k)
        c = Image.new("RGBA", (a.width * 2 + pad, a.height + 14), (24, 22, 20, 255))
        c.paste(a, (0, 14))
        c.paste(b, (a.width + pad, 14))
        ImageDraw.Draw(c).text((0, 1), name, fill=(200, 196, 180, 255))
        cells.append(c)
    width = 1400
    x = y = 0
    rowh = 0
    pos = []
    for c in cells:
        if x + c.width > width and x > 0:
            x, y = 0, y + rowh + pad
            rowh = 0
        pos.append((x, y))
        x += c.width + pad * 2
        rowh = max(rowh, c.height)
    out = Image.new("RGBA", (width, y + rowh + pad), (24, 22, 20, 255))
    for c, p in zip(cells, pos):
        out.paste(c, p)
    return out


def forest_scene(placements, tiles, size, seed=0):
    """Mock a map: `placements` is [(object, col, row)] with (col, row) the object's top-left map
    cell; `tiles` maps gid -> (image, baseline or None). Draws each cell as its own sprite and
    sorts exactly like the game (TilesetSystem.getDepthBaseline: zIndex = cell world y + baseline,
    unsorted cells below every entity), with player-sized markers to check walk-behind."""
    cols, rows = size
    rng = np.random.default_rng(seed)
    ground = Image.new("RGBA", (cols * 16, rows * 16), GROUNDS["grass"] + (255,))
    d = ImageDraw.Draw(ground)
    for _ in range(cols * rows // 3):
        x, y = int(rng.integers(cols * 16)), int(rng.integers(rows * 16))
        d.point((x, y), fill=(60, 84, 70, 255))
    sprites = []      # (z, x, y, image)
    occupied = {}
    for obj, c0, r0 in placements:
        for (cx, cy), gid in obj["cells"].items():
            key = (c0 + cx, r0 + cy)
            if key in occupied:
                raise ValueError(f"cell {key} used by {occupied[key]} and {obj['name']}")
            occupied[key] = obj["name"]
            img, base = tiles[gid]
            wy = key[1] * 16
            z = -1e9 if base is None else wy + base
            sprites.append((z, key[0] * 16, wy, img))
    return ground, sprites


def draw_scene(ground, sprites, markers):
    """markers: [(x_px, feet_y_px)] player-sized figures, sorted with zIndex = feet y."""
    fig = Image.new("RGBA", (10, 18), (0, 0, 0, 0))
    d = ImageDraw.Draw(fig)
    d.rectangle([1, 4, 8, 17], fill=(150, 60, 50, 255), outline=(31, 28, 24, 255))
    d.ellipse([2, 0, 7, 6], fill=(190, 150, 120, 255), outline=(31, 28, 24, 255))
    items = list(sprites) + [(fy, fx - 5, fy - 18, fig) for fx, fy in markers]
    items.sort(key=lambda s: s[0])
    out = ground.copy()
    for _, x, y, img in items:
        out.alpha_composite(img, (int(x), int(y)))
    return out
