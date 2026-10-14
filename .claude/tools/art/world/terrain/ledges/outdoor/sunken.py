#!/usr/bin/env python3
"""
SUNKEN WATER: water whose surface lies below the ground round it, behind a visible bank — the
`water-ledges` object sheet.

    cd .claude/tools/art/world/terrain/ledges/outdoor
    python3 sunken.py            # to output/ only, for looking at (water-*)
    python3 sunken.py --ship     # into content/art-v2/world/shared/cliffs-ledges + water-pieces.lock.json + water-ledges.keys.json
    LEDGE_WATER_MAPS=60 python3 sunken.py      # quick iteration (default 1500 per kind)
    python3 sunken.py --preview-only [shore]   # quick look: the scene on one shore (default: the first) at 1x in
                                         # output/preview-only/, LEDGE_WATER_MAPS default 40; no sheet, keys or lock

The model is a v1 hole (`heightfield.render_levels`, the water cells at a level below the shore) whose
floor is the real water ground. A body of water is one KIND: `b` a half-height slope bank
(`heightfield.SUNKEN`), `B2` / `B3` a vertical cliff two or three rows tall with the bump of rocks at
the waterline (`walled`). As for a hole, only the north shore's bank (facing the camera) shows rock;
the south shore is the shore ground's frayed edge over the water; east and west banks are a side band.

- Pieces paint nothing on a water cell's open surface, so the map's own water tiles — the full water
  tile and its animated centre variants — show through. Where a shore's top reaches into a water cell
  (the brow, a rounded corner) it is painted in the shore's colour; where open water reaches into a
  shore cell (a north-facing convex corner of the shore) it is painted the water's flat centre
  colour ('q1').
- A cell's piece is keyed by `water_key`: its kind, then per cell of its window '~' water or '.'
  shore — 5x5 for a bank, and for a cliff 5 wide from CLIFF_UP rows above to 2 below (its face hangs
  past a 5x5 window). One key never draws two ways (`add_water`).
- One sheet block per SHORE palette (grass, sand, ...): the same pieces, the shore's colours. Slots are
  pinned in `water-pieces.lock.json`, gids append-only, exactly as `pieces.lock.json`.
- The shape rules (`water_problems`), the keys and the cleaning (`clean_water`) are mirrored in
  tools/v2-map-generator/lib/sunken-water.mjs — change both together.
"""

import json
import math
import os
import random
import sys
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import bullet_outward
import heightfield
import outline

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
OUTPUT = HERE / 'output'
sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art'))
from served_paths import ground_frames, ground_sheet  # noqa: E402  (ground sheets via the registry)
# The game's water-ledge sheet (shipped with --ship), in its art-v2 folder.
LEDGES = ROOT / 'content' / 'art-v2' / 'world' / 'shared' / 'cliffs-ledges'
T = 16

SHEET_NAME = 'water-ledges'
FIRSTGID = 11001     # after `military` (10701-10892); the sheet owns 11001-15096 (8 shores, full)
COLUMNS = 8
BLOCK = 512          # gids per shore palette: piece i of shore m is FIRSTGID + m * BLOCK + i
MAX_TILES = 4096
LOCK = HERE / 'water-pieces.lock.json'
KEYS_FILE = f'{SHEET_NAME}.keys.json'
MAPS = int(os.environ.get('LEDGE_WATER_MAPS', 40 if '--preview-only' in sys.argv else 1500))   # random bodies of water per kind

# Kinds of body: (cliff rows, bump), None for the half-height slope bank.
KINDS = {'b': None, 'B2': (2, True), 'B3': (3, True)}

# Shore palettes — APPEND ONLY (a shore's index is its block). `base` MUST equal the ground sheet's
# centre colour: the top round the water is the ground layer, and the brow continues it.
SHORES = [
    {'name': 'grass', 'top': {'base': (68, 94, 78), 'light': (86, 114, 93), 'dark': (60, 83, 69)}},
    {'name': 'sand', 'top': {'base': (168, 148, 106), 'light': (186, 167, 124), 'dark': (152, 133, 94)}},
    {'name': 'dirt', 'top': {'base': (69, 59, 46), 'light': (80, 69, 54), 'dark': (58, 50, 39)}},
    {'name': 'forest-floor', 'top': {'base': (74, 69, 48), 'light': (86, 80, 57), 'dark': (64, 60, 41)}},
    # Colours as the `ledges-*` materials' tops (= each ground sheet's centre); the shore edge is the fray, as for the four above.
    {'name': 'bog', 'top': {'base': (59, 56, 40), 'light': (70, 66, 48), 'dark': (50, 47, 34)}},               # = ledges `mud`
    {'name': 'gravel', 'top': {'base': (126, 123, 121), 'light': (139, 135, 133), 'dark': (113, 111, 109)}},
    {'name': 'dead-grass', 'top': {'base': (85, 78, 56), 'light': (95, 87, 63), 'dark': (75, 69, 49)}},
    {'name': 'rock', 'top': {'base': (102, 103, 106), 'light': (118, 119, 122), 'dark': (88, 89, 92)}},
]
EARTH = [(46, 38, 30), (63, 52, 40), (80, 67, 51), (97, 82, 62), (116, 99, 75)]
OUTLINE = (31, 28, 24)
SHADOW = (24, 22, 20, 110)
WATER = (75, 97, 108)    # the water sheet's centre colour
MINIMAP = '#4a4636'


def colour(shore, key):
    if key == 'O':
        return OUTLINE + (255,)
    if key == 'sh':
        return SHADOW
    if key[0] == 't':
        top = shore['top']
        return [top['dark'], top['base'], top['light']][int(key[1])] + (255,)
    if key[0] == 'q':
        return WATER + (255,)
    return EARTH[int(key[1])] + (255,)


def tile_image(shore, flat):
    im = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    px = im.load()
    for i, k in enumerate(flat):
        if k is not None:
            px[i % T, i // T] = colour(shore, k)
    return im


# ─────────────────────────────────────────────────────────────────────────────
# Shape rules, keys
# ─────────────────────────────────────────────────────────────────────────────

def frame(water, margin=3):
    xs, ys = [x for x, _ in water], [y for _, y in water]
    return outline.rect(min(xs) - margin, min(ys) - margin, max(xs) + margin, max(ys) + margin)


def cliff_rows(kind):
    return KINDS[kind][0] if KINDS[kind] else 0


def short_runs(water, n):
    """Water cells of a column run too short for a cliff n rows tall: below a shore, n + 1 water rows."""
    bad = set()
    for (x, y) in water:
        if (x, y - 1) in water:
            continue
        run = 0
        while (x, y + run) in water:
            run += 1
        if run < n + 1:
            bad |= {(x, y + k) for k in range(run)}
    return bad


def mask_problems(R):
    """The rules any mask keeps, water or shore: every cell in a 2x2 block (no one-cell arms), no cells touching only diagonally."""
    out = []
    has = lambda x, y: (x, y) in R
    for (x, y) in R:
        if not any(all(has(x + dx + i, y + dy + j) for i in (0, 1) for j in (0, 1)) for dx in (-1, 0) for dy in (-1, 0)):
            out.append(f'one-cell arm at {(x, y)}')
    xs, ys = [x for x, _ in R], [y for _, y in R]
    for x in range(min(xs) - 1, max(xs) + 1):
        for y in range(min(ys) - 1, max(ys) + 1):
            a, b, c, d = has(x, y), has(x + 1, y), has(x, y + 1), has(x + 1, y + 1)
            if (a and d and not b and not c) or (b and c and not a and not d):
                out.append(f'cells touching only diagonally at {(x, y)}')
    return out


def water_problems(water, kind):
    """
    Why a body of water can't be drawn as `kind` (empty if it can). The map generator applies the same.
    Ponds are round, so both shores step by single cells: the water's south edge is the shore's frayed
    north edge, which meanders well, and a stepped north shore is a bank (or a cliff) stepping down in
    one-cell faces — so the plateau's face rules don't apply. A cliff's face needs water under it.
    """
    shore = frame(water) - water
    out = [f'water: {p}' for p in mask_problems(water)] + [f'shore: {p}' for p in mask_problems(shore)]
    n = cliff_rows(kind)
    if n and short_runs(water, n):
        out.append(f'water too short below a shore for a {n}-row cliff at {min(short_runs(water, n))}')
    return out


def clean_mask(R):
    """Pare a mask until `mask_problems` is clear: drop arms, and one cell of each diagonal touch."""
    R = set(R)
    for _ in range(100):
        has = lambda x, y: (x, y) in R
        bad = {(x, y) for (x, y) in R
               if not any(all(has(x + dx + i, y + dy + j) for i in (0, 1) for j in (0, 1)) for dx in (-1, 0) for dy in (-1, 0))}
        for (x, y) in R:
            if has(x + 1, y + 1) and not has(x + 1, y) and not has(x, y + 1):
                bad.add((x, y))
            if has(x - 1, y + 1) and not has(x - 1, y) and not has(x, y + 1):
                bad.add((x, y))
        if not bad:
            return R
        R -= bad
    return R


def clean_water(water, kind, rounds=50):
    """Pare a body of water until `water_problems` is clear (the map generator only checks: its ponds stay as they are, or flat)."""
    water = set(water)
    for _ in range(rounds):
        if not water:
            return water
        before = set(water)
        water = clean_mask(water)
        if not water:
            return water
        box = frame(water)
        n = cliff_rows(kind)
        water = box - clean_mask(box - water)
        if n:
            water -= short_runs(water, n)
        if water == before:
            return water
    return water


def window(kind, x, y):
    if KINDS[kind] is None:
        return [(x + dx, y + dy) for dy in range(-outline.KEY_R, outline.KEY_R + 1) for dx in range(-outline.KEY_R, outline.KEY_R + 1)]
    return outline.cliff_window(x, y)


def water_key(water, kind, x, y):
    return kind + ':' + ''.join('~' if c in water else '.' for c in window(kind, x, y))


def keyed_cells(water):
    """The cells a body of water draws into: its own and every shore cell within one of it."""
    return sorted({(x + dx, y + dy) for (x, y) in water for dx in (-1, 0, 1) for dy in (-1, 0, 1)})


# ─────────────────────────────────────────────────────────────────────────────
# Render and cut
# ─────────────────────────────────────────────────────────────────────────────

def render_scene(water, kind, x0, y0, w, h):
    """(keys, solid, behind) of a whole body of water over cells x0.., y0.. (w x h)."""
    spec = KINDS[kind]
    levels = {c: -(spec[0] if spec else 1) for c in water}
    if spec is None:
        with heightfield.profile(heightfield.SUNKEN):
            keys, solid, behind, surface = heightfield.render_levels(levels, x0, y0, w, h)
    else:
        keys, solid, behind, surface = heightfield.render_levels(levels, x0, y0, w, h, walled=spec[1])
    # Top-coloured paint belonging to the water's own level is open water (a shore cell's corner).
    for j, i in zip(*(surface < 0).nonzero()):
        if keys[j, i] is not None and keys[j, i][0] == 't':
            keys[j, i] = 'q1'
    # A shore's top left transparent (the ground layer draws it) but lying in a water cell would show
    # water: there it is painted, in the shore's own colour.
    for (x, y) in water:
        if not (x0 <= x < x0 + w and y0 <= y < y0 + h):
            continue
        sl = (slice((y - y0) * T, (y - y0 + 1) * T), slice((x - x0) * T, (x - x0 + 1) * T))
        cell = keys[sl]
        cell[(surface[sl] >= 0) & (cell == None)] = 't1'   # noqa: E711 (elementwise)
    return keys, solid, behind


def add_water(water, kind, pieces, empty):
    """Render a body of water and collect its cells by `water_key`; raises if a key draws two ways."""
    box = frame(water)
    xs, ys = [x for x, _ in box], [y for _, y in box]
    x0, y0, w, h = min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
    keys, solid, behind = render_scene(water, kind, x0, y0, w, h)
    cells = set(keyed_cells(water))
    for cy in range(h):
        for cx in range(w):
            x, y = x0 + cx, y0 + cy
            sl = (slice(cy * T, (cy + 1) * T), slice(cx * T, (cx + 1) * T))
            k16 = keys[sl]
            drawn = any(v is not None for v in k16.flat)
            if (x, y) not in cells:
                if drawn:
                    raise AssertionError(f'a body of water drew outside its keyed cells at {(x, y)}')
                continue
            key = water_key(water, kind, x, y)
            if not drawn:
                if key in pieces:
                    raise AssertionError(f'water key {key} draws both nothing and a piece')
                empty.add(key)
                continue
            if key in empty:
                raise AssertionError(f'water key {key} draws both nothing and a piece')
            entry = (tuple(k16.flat), tuple(map(tuple, outline.cell_boxes(solid[sl], behind[sl]))))
            if key in pieces and pieces[key] != entry:
                raise AssertionError(f'water key {key} draws two ways — the key window is not enough')
            pieces[key] = entry


# ─────────────────────────────────────────────────────────────────────────────
# The family of bodies of water the pieces are enumerated from
# ─────────────────────────────────────────────────────────────────────────────

def blob(rng):
    """A lake: a wobbly ellipse (a few harmonics on its radius), maybe with rectangles and bites."""
    rx, ry = rng.uniform(3, 11), rng.uniform(2.5, 8)
    harm = [(k, rng.uniform(0, 0.28 / k ** 0.6), rng.uniform(0, 2 * math.pi)) for k in range(2, 7)]
    W = set()
    for y in range(-int(ry * 1.5) - 2, int(ry * 1.5) + 3):
        for x in range(-int(rx * 1.5) - 2, int(rx * 1.5) + 3):
            a = math.atan2(y / ry, x / rx)
            r = 1 + sum(amp * math.cos(k * a + ph) for k, amp, ph in harm)
            if (x / rx) ** 2 + (y / ry) ** 2 < r * r:
                W.add((x, y))
    for _ in range(rng.choice([0, 0, 1, 2])):
        bx, by = rng.choice(sorted(W))
        w, h = rng.randint(2, 6), rng.randint(2, 5)
        part = outline.rect(bx, by, bx + w - 1, by + h - 1)
        if rng.random() < 0.6:
            W |= part
        else:
            W -= part
    return W


STAMP = [(i, j) for i in range(4) for j in range(4) if (i, j) not in ((0, 0), (3, 0), (0, 3), (3, 3))]


def noise_pond(rng):
    """
    A pond the way the map generator makes them: smooth noise under a threshold, then opened with its
    rounded 4x4 stamp (ground-overlay.mjs `enforceWaterMinWidth`): water only where a whole stamp fits.
    """
    w, h = rng.randint(10, 26), rng.randint(8, 20)
    waves = [(rng.uniform(0.15, 0.45), rng.uniform(0.15, 0.45), rng.uniform(0, 6.3), rng.uniform(0.4, 1)) for _ in range(4)]
    cx, cy = w / 2, h / 2
    raw = set()
    for y in range(h):
        for x in range(w):
            v = sum(a * math.sin(fx * x + fy * y + ph) for fx, fy, ph, a in waves) / 2
            d = ((x - cx) / (w / 2)) ** 2 + ((y - cy) / (h / 2)) ** 2
            if v + 1.2 * (1 - d) > rng.uniform(0.55, 0.75):
                raw.add((x, y))
    W = set()
    for x in range(-3, w):
        for y in range(-3, h):
            cells = [(x + i, y + j) for i, j in STAMP]
            if all(c in raw for c in cells):
                W.update(cells)
    return W


def random_water(rng, kind, tries=200):
    for _ in range(tries):
        r = rng.random()
        W = noise_pond(rng) if r < 0.7 else blob(rng) if r < 0.9 else outline.random_shape(rng)
        W = clean_water(W, kind)
        if len(W) >= 8 and not water_problems(W, kind):
            return W
    raise RuntimeError('no valid body of water')


def enumerate_water(count, seed=5):
    pieces, empty = {}, set()
    for kind in KINDS:
        rng = random.Random(seed + len(kind) * 101 + sum(map(ord, kind)))
        for _ in range(count):
            add_water(random_water(rng, kind), kind, pieces, empty)
    return pieces, empty


# ─────────────────────────────────────────────────────────────────────────────
# Slots, sheet
# ─────────────────────────────────────────────────────────────────────────────

RETIRED = ((None,) * (T * T), ())


def slot_water(pieces, write_lock, empty=frozenset()):
    """Group keys by what they draw into slots, keeping every slot the lock holds (gids never move)."""
    lock = json.loads(LOCK.read_text()) if LOCK.exists() else []
    slots, placed = [], set()
    for item in lock:
        keys = [k for k in item['keys'] if k in pieces]
        if not keys and all(k in empty for k in item['keys']):
            slots.append([item['name'], set(), RETIRED])
            continue
        if not keys:
            if '--ship' in sys.argv:
                raise SystemExit(f'water lock slot {item["name"]} lost all its keys: the family no longer draws it')
            slots.append([item['name'], set(), None])   # a quick run: keep its place, draw nothing
            continue
        groups = {}
        for k in keys:
            groups.setdefault(pieces[k], []).append(k)
        content = max(groups, key=lambda c: len(groups[c]))
        slots.append([item['name'], set(groups[content]), content])
        placed.update(groups[content])
    by_content = {}
    for key, entry in pieces.items():
        by_content.setdefault(entry, []).append(key)
    taken = {item['name'] for item in lock}
    for content, keys in sorted(by_content.items(), key=lambda kv: min(kv[1])):
        new = [k for k in keys if k not in placed]
        if not new:
            continue
        home = next((sl for sl in slots if sl[2] == content), None)
        if home is None:
            n = len(slots)
            while f'water-{n:03d}' in taken | {sl[0] for sl in slots}:
                n += 1
            home = [f'water-{n:03d}', set(), content]
            slots.append(home)
        home[1].update(new)
        placed.update(new)
    if write_lock:
        LOCK.write_text(json.dumps([{'name': n, 'keys': sorted(k), **({'retired': True} if c is RETIRED else {})}
                                    for n, k, c in slots], indent=0) + '\n')
    return [(n, sorted(k), c if c is not None else RETIRED) for n, k, c in slots]


def solid_json(boxes):
    if not boxes:
        return False
    out = [{'x': x, 'y': y, 'width': w, 'height': h} for x, y, w, h in boxes]
    return out[0] if len(out) == 1 else out


def build_sheet(slots, empty):
    assert len(slots) <= BLOCK, f'{len(slots)} water pieces overflow the {BLOCK}-tile block'
    assert len(SHORES) * BLOCK <= MAX_TILES
    rows = math.ceil(len(SHORES) * BLOCK / COLUMNS)
    sheet = Image.new('RGBA', (COLUMNS * T, rows * T), (0, 0, 0, 0))
    objects, key_tiles, images = {}, {}, []
    for m, shore in enumerate(SHORES):
        tiles, ims = {}, {}
        for i, (name, keys, (pixels, boxes)) in enumerate(slots):
            index = m * BLOCK + i
            col, row = index % COLUMNS, index // COLUMNS
            im = tile_image(shore, pixels)
            ims[name] = im
            sheet.paste(im, (col * T, row * T))
            tiles[f'{SHEET_NAME}-{col}-{row}'] = {
                'name': name, 'gid': FIRSTGID + index,
                'position': {'x': col * T, 'y': row * T}, 'size': {'x': T, 'y': T},
                'solid': solid_json(boxes),
                **({'minimapColor': MINIMAP} if boxes else {}),
                # A bullet flies over a half-height bank, but not a vertical cliff (B2 / B3 keys).
                **({'bulletCanPenetrate': True} if all(k.startswith('b:') for k in keys) else {}),
                **({'bulletOutward': bullet_outward.water_cliff_facing(keys)} if boxes and bullet_outward.water_cliff_facing(keys) else {}),
            }
            key_tiles.setdefault(shore['name'], []).append({'name': name, 'gid': FIRSTGID + index, 'keys': keys})
        objects[shore['name']] = {
            'description': f"Sunken water's banks on a {shore['name']} shore.",
            'position': {'x': 0, 'y': m * BLOCK // COLUMNS},
            'size': {'x': COLUMNS, 'y': BLOCK // COLUMNS},
            'tiles': tiles,
        }
        images.append(ims)
    data = {
        'name': SHEET_NAME,
        'description': (
            "Sunken water: the bank round water whose surface lies below the ground — a half-height rocky bank, or a "
            'vertical cliff two or three rows tall with rocks at the waterline. The pieces leave the water open, so '
            'the water ground tiles beneath show (and animate) through. One object per shore ground, each a block of '
            f'{BLOCK} tiles in the same order. Pieces are found by the key of the cell they stand in, kept out of this '
            "file in the ledge generator's water keys file. Every collider runs from the top of its cell, except a "
            'north edge, which a player behind it walks behind. Generated by .claude/tools/art/world/terrain/ledges/outdoor '
            '(`python3 sunken.py --ship`) — edit its model and palettes and rebuild, never this PNG.'
        ),
        'image': f'/art/world/shared/cliffs-ledges/{SHEET_NAME}.png',
        'tileWidth': T, 'tileHeight': T,
        'size': {'x': COLUMNS, 'y': rows},
        'firstgid': FIRSTGID,
        'objects': objects,
    }
    keydata = {
        'description': (
            "How the map generator finds the `water-ledges` sheet's pieces. Per shore ground, per piece: `keys` — the "
            "body of water's kind (`kinds`: b a half-height bank, B2 / B3 a cliff two / three rows tall with the bump), "
            "':', then per cell of the cell's window '~' (sunken water) or '.' (shore), row-major: 5x5 round the cell "
            'for a bank, `cliffWindow` for a cliff. `emptyKeys` are cells that draw nothing; any other key is a shape '
            'the sheet cannot draw. Generated with the sheet; never edit.'
        ),
        'sheet': SHEET_NAME,
        'kinds': {k: ({'rows': v[0], 'bump': v[1]} if v else {'rows': 0}) for k, v in KINDS.items()},
        'keyWindow': 2 * outline.KEY_R + 1,
        'cliffWindow': {'width': 2 * outline.KEY_R + 1, 'up': outline.CLIFF_UP, 'down': outline.KEY_R},
        'emptyKeys': sorted(empty),
        'shores': key_tiles,
    }
    return sheet, data, keydata, images


# ─────────────────────────────────────────────────────────────────────────────
# Previews: assembled from the cut pieces over the real water and shore tiles
# ─────────────────────────────────────────────────────────────────────────────

class Ground:
    def __init__(self):
        sheet = lambda n: Image.open(ground_sheet(n)).convert('RGBA')
        self.water = sheet('water')
        self.frames = Image.open(ground_frames('water')).convert('RGBA')
        self.shore = {s['name']: sheet(s['name']).crop((T, T, 2 * T, 2 * T)) for s in SHORES}

    def water_tile(self, x, y, frame):
        """The full water tile, or a centre variant (as the map generator scatters them), at an animation frame."""
        r = ((x * 73856093) ^ (y * 19349663)) % 100
        if r >= 24:
            return self.water.crop((T, T, 2 * T, 2 * T))
        v = r % 4
        if v >= 2:   # the animated variants (frames 0-3 and 4-7)
            f = (v - 2) * 4 + frame % 4
            tile = self.water.crop((T, T, 2 * T, 2 * T))
            tile.alpha_composite(self.frames.crop((f % 4 * T, f // 4 * T, (f % 4 + 1) * T, (f // 4 + 1) * T)))
            return tile
        return self.water.crop((v * T, 3 * T, (v + 1) * T, 4 * T))


def compose(ground, images, bodies, shore, W, H, by_key, empty, frame=0):
    """A scene of `bodies` [(water, kind)] from the sheet's pieces, looked up exactly as the map generator does."""
    water = set().union(*(w for w, _ in bodies))
    im = Image.new('RGBA', (W * T, H * T))
    for y in range(H):
        for x in range(W):
            im.paste(ground.water_tile(x, y, frame) if (x, y) in water else ground.shore[shore], (x * T, y * T))
    used = set()
    for wat, kind in bodies:
        for c in keyed_cells(wat):
            k = water_key(wat, kind, *c)
            if k in by_key:
                im.alpha_composite(images[by_key[k]], (c[0] * T, c[1] * T))
                used.add(by_key[k])
            elif k not in empty:
                raise ValueError(f'no water piece for cell {c} (key {k})')
    return im, used


def scene():
    """Every kind, convex and concave corners both ways, stepped shores, a peninsula and a bay, a narrow channel."""
    bodies = []
    box = (2, 2, 15, 10)
    P = outline.rect(*box)
    outline.stair_cut(P, 'nw', 2, *box)
    outline.stair_cut(P, 'se', 2, *box)
    outline.stair_cut(P, 'ne', 1, *box)
    P -= outline.rect(7, 8, 9, 10)
    P -= outline.rect(11, 2, 12, 3)
    P |= outline.rect(2, 11, 6, 12)
    bodies.append((clean_water(P, 'b'), 'b'))
    # A long channel two wide, bending, and a round pond.
    C = outline.rect(19, 3, 20, 10) | outline.rect(19, 9, 30, 10) | outline.rect(29, 3, 30, 10)
    bodies.append((C, 'b'))
    bodies.append((clean_water({(x, y) for x in range(34, 46) for y in range(2, 13) if ((x - 39.5) / 5.6) ** 2 + ((y - 7) / 4.8) ** 2 < 1}, 'b'), 'b'))
    for i, kind in enumerate(('B2', 'B3')):
        x0 = 2 + i * 22
        Wc = outline.rect(x0, 17, x0 + 15, 27)
        outline.stair_cut(Wc, 'ne', 2, x0, 17, x0 + 15, 27)
        outline.stair_cut(Wc, 'sw', 1, x0, 17, x0 + 15, 27)
        Wc -= outline.rect(x0 + 4, 17, x0 + 6, 17)
        Wc -= outline.rect(x0 + 9, 25, x0 + 11, 27)
        bodies.append((clean_water(Wc, kind), kind))
    for wat, kind in bodies:
        if water_problems(wat, kind):
            raise SystemExit(f'the water scene is not drawable: {water_problems(wat, kind)[:3]}')
    return 48, 31, bodies


def save(im, name, scale=3):
    im.save(OUTPUT / f'{name}-1x.png')
    im.resize((im.width * scale, im.height * scale), Image.NEAREST).save(OUTPUT / f'{name}-{scale}x.png')


def preview_only(pieces, empty, W, H, bodies):
    """The scene on one shore, 1x, in output/preview-only/; the sheet, keys and lock are not written."""
    names = [a for a in sys.argv[1:] if not a.startswith('--')]
    m = next((i for i, sh in enumerate(SHORES) if sh['name'] == names[0]), None) if names else 0
    if m is None:
        raise SystemExit(f'unknown shore {names[0]}')
    slots = slot_water(pieces, write_lock=False, empty=empty)
    _, _, *rest = build_sheet(slots, empty)
    images = rest[-1]
    by_key = {k: name for name, keys, _ in slots for k in keys}
    im, _ = compose(Ground(), images[m], bodies, SHORES[m]['name'], W, H, by_key, empty)
    out = OUTPUT / 'preview-only' / f"water-patch-{SHORES[m]['name']}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out)
    print(f'preview: {out}')
    return 0


def main():
    ship = '--ship' in sys.argv
    pieces, empty = enumerate_water(MAPS)
    W, H, bodies = scene()
    for wat, kind in bodies:
        add_water(wat, kind, pieces, empty)
    if '--preview-only' in sys.argv:
        return preview_only(pieces, empty, W, H, bodies)
    slots = slot_water(pieces, write_lock=ship, empty=empty)
    sheet, data, keydata, images = build_sheet(slots, empty)
    OUTPUT.mkdir(exist_ok=True)
    dest = LEDGES if ship else OUTPUT
    sheet.save(dest / f'{SHEET_NAME}.png')
    (dest / f'{SHEET_NAME}.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')
    (HERE if ship else OUTPUT).joinpath(KEYS_FILE).write_text(json.dumps(keydata, separators=(',', ':')) + '\n')
    by_key = {k: name for name, keys, _ in slots for k in keys}
    ground = Ground()
    # Every shore, the whole scene from pieces; and the grass one animated.
    used = set()
    for m, shore in enumerate(SHORES):
        im, u = compose(ground, images[m], bodies, shore['name'], W, H, by_key, empty)
        used |= u
        save(im, f'water-patch-{shore["name"]}')
    frames = [compose(ground, images[0], bodies, 'grass', W, H, by_key, empty, frame=f)[0].resize((W * T * 3, H * T * 3), Image.NEAREST)
              for f in range(4)]
    frames[0].save(OUTPUT / 'water-patch-anim-3x.gif', save_all=True, append_images=frames[1:], duration=400, loop=0)
    # The sheet, 4x, colliders in red, walk-behind boxes (starting below y 0) in blue.
    s, pad = 4, 12
    prev = Image.new('RGBA', (COLUMNS * (T * s + pad), math.ceil(len(slots) / COLUMNS) * (T * s + pad + 10)), (60, 60, 60, 255))
    d = ImageDraw.Draw(prev)
    for i, (name, _, (pixels, boxes)) in enumerate(slots):
        col, row = i % COLUMNS, i // COLUMNS
        x, y = col * (T * s + pad), row * (T * s + pad + 10)
        bg = ground.water_tile(0, 0, 0).copy()
        bg.alpha_composite(images[0][name])
        prev.paste(bg.resize((T * s, T * s), Image.NEAREST), (x, y + 10))
        d.text((x, y), name, fill=(230, 230, 230, 255))
        for bx, by, bw, bh in boxes:
            d.rectangle([x + bx * s, y + 10 + by * s, x + (bx + bw) * s - 1, y + 10 + (by + bh) * s - 1],
                        outline=(60, 120, 255, 255) if by > 0 else (255, 60, 60, 255))
    prev.save(OUTPUT / 'water-sheet-4x.png')
    print(f'wrote {dest}: {SHEET_NAME}: {len(slots)} pieces x {len(SHORES)} shore(s) ({len(pieces)} keys, {len(empty)} empty), '
          f'gids {FIRSTGID}-{FIRSTGID + (len(SHORES) - 1) * BLOCK + len(slots) - 1}; the scene uses {len(used)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
