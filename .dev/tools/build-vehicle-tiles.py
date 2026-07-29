"""
Builds src/assets/sprites/world/map-tiles/vehicles.{png,json} from the full-size
neon-backdrop concept art in z-images/full-size-inspo/.

Re-run after editing OBJECTS to repack the sheet and regenerate the descriptor.
"""
from PIL import Image
from collections import deque
import json

TILE = 16
NEON = (120, 251, 0)
BACKDROP_TOL = 40      # RGB distance to count as the neon backdrop itself
FRINGE_GREEN = 150     # green channel above any olive on the subjects (they peak ~130)
SOLID_COVERAGE = 20    # % opaque pixels for a tile to block movement

def is_backdrop(p):
    return all(abs(p[i] - NEON[i]) <= BACKDROP_TOL for i in range(3))

def is_fringe(p):
    """Anti-aliased neon blended into an outline — far greener than any subject olive."""
    return p[1] > FRINGE_GREEN and p[1] > p[0] + 40 and p[1] > p[2] + 80

def key_out_backdrop(path):
    """
    Removes the neon-green backdrop and returns the cropped subject.

    A subject may itself be green (the tank), so removal is deliberately narrow:
      1. Seed every pixel that is the backdrop color outright. Nothing on the
         subjects comes close — their greens cap around g=130 while the backdrop
         needs g>=211 — and seeding globally also clears neon trapped inside
         enclosed shapes (e.g. the humvee's antenna loop) that a border-only flood
         fill cannot reach.
      2. Grow that region one step at a time through *fringe* pixels only, so the
         anti-aliased halo goes but interior detail can never be eaten.
      3. Keep the largest remaining blob, dropping the sparkle watermark and specks.
    """
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    px = im.load()

    bg = bytearray(w * h)
    q = deque()
    for y in range(h):
        for x in range(w):
            if is_backdrop(px[x, y]):
                bg[y*w+x] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
            nx, ny = x+dx, y+dy
            if 0 <= nx < w and 0 <= ny < h and not bg[ny*w+nx] and is_fringe(px[nx, ny]):
                bg[ny*w+nx] = 1
                q.append((nx, ny))

    label = bytearray(w * h)
    best, best_n = [], 0
    for sy in range(h):
        for sx in range(w):
            if bg[sy*w+sx] or label[sy*w+sx]:
                continue
            blob = []
            label[sy*w+sx] = 1
            stack = [(sx, sy)]
            while stack:
                x, y = stack.pop()
                blob.append((x, y))
                for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
                    nx, ny = x+dx, y+dy
                    if 0 <= nx < w and 0 <= ny < h and not bg[ny*w+nx] and not label[ny*w+nx]:
                        label[ny*w+nx] = 1
                        stack.append((nx, ny))
            if len(blob) > best_n:
                best, best_n = blob, len(blob)

    out = Image.new('RGBA', (w, h))
    op = out.load()
    for x, y in best:
        op[x, y] = px[x, y]

    xs = [p[0] for p in best]
    ys = [p[1] for p in best]
    crop = out.crop((min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    print(f'{path.split("/")[-1]}: subject {crop.size}')
    return crop

def to_tiles(crop, cols, rows):
    """Downscales to an exact tile grid, preserving pixel-art hard edges."""
    cw, ch = crop.size
    cp = crop.load()

    # Bleed edge colors into the transparent ring so resampling can't pull in black.
    bleed = crop.copy()
    bp = bleed.load()
    for y in range(ch):
        for x in range(cw):
            if cp[x, y][3]:
                continue
            for dx, dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)):
                nx, ny = x+dx, y+dy
                if 0 <= nx < cw and 0 <= ny < ch and cp[nx, ny][3]:
                    r, g, b, _ = cp[nx, ny]
                    bp[x, y] = (r, g, b, 0)
                    break

    small = bleed.resize((cols * TILE, rows * TILE), Image.LANCZOS)
    sp = small.load()
    for y in range(rows * TILE):
        for x in range(cols * TILE):
            r, g, b, a = sp[x, y]
            sp[x, y] = (r, g, b, 255) if a >= 128 else (0, 0, 0, 0)
    return small

# name, source art, tile cols, tile rows, row offset on the packed sheet
OBJECTS = [
    ('humvee-tan', 'z-images/full-size-inspo/128x128-humvee-tan.png', 6, 4, 0),
    ('tank-green', 'z-images/full-size-inspo/128x128-tank.png', 5, 6, 4),
    ('army-truck', 'z-images/full-size-inspo/128x128-army-truck.png', 7, 4, 10),
]
SHEET_COLS, SHEET_ROWS = 7, 14
FIRSTGID = 3101

sheet = Image.new('RGBA', (SHEET_COLS * TILE, SHEET_ROWS * TILE), (0, 0, 0, 0))
for name, path, cols, rows, row_off in OBJECTS:
    sheet.paste(to_tiles(key_out_backdrop(path), cols, rows), (0, row_off * TILE))

sheet.save('src/assets/sprites/world/map-tiles/vehicles.png')
sheet.resize((sheet.width * 5, sheet.height * 5), Image.NEAREST).save('/tmp/sheet-preview.png')
sp = sheet.load()

objects = {}
for name, _path, cols, rows, row_off in OBJECTS:
    tiles = {}
    for r in range(rows):
        for c in range(cols):
            sx, sy = c * TILE, (row_off + r) * TILE
            opaque = sum(1 for y in range(sy, sy + TILE)
                           for x in range(sx, sx + TILE) if sp[x, y][3])
            tiles[f'{name}-{c}-{r}'] = {
                'gid': FIRSTGID + (row_off + r) * SHEET_COLS + c,
                'position': {'x': sx, 'y': sy},
                'size': {'x': TILE, 'y': TILE},
                'solid': opaque * 100 // (TILE * TILE) >= SOLID_COVERAGE,
            }
    objects[name] = {
        'position': {'x': 0, 'y': row_off},
        'size': {'x': cols, 'y': rows},
        'tiles': tiles,
    }

with open('src/assets/sprites/world/map-tiles/vehicles.json', 'w') as f:
    json.dump({
        'name': 'vehicles',
        'image': '/sprites/world/map-tiles/vehicles.png',
        'tileWidth': TILE,
        'tileHeight': TILE,
        'size': {'x': SHEET_COLS, 'y': SHEET_ROWS},
        'firstgid': FIRSTGID,
        'objects': objects,
    }, f, indent=2)
    f.write('\n')

for name, o in objects.items():
    gids = [t['gid'] for t in o['tiles'].values()]
    solid = sum(1 for t in o['tiles'].values() if t['solid'])
    print(f"{name}: {o['size']['x']}x{o['size']['y']} tiles, {solid}/{len(gids)} solid, "
          f"gids {min(gids)}-{max(gids)}")
