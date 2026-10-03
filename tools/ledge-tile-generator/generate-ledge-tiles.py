#!/usr/bin/env python3
"""
Ledge + stair autotile generator: the one-level height illusion on the overworld.

    cd tools/ledge-tile-generator && python3 generate-ledge-tiles.py

Writes the `ledges` object sheet (`src/assets/sprites/tiles/objects/static/16x16-ledges.png` +
`ledges.json`) and, into `output/`, a test patch composed FROM the shipped pieces (`patch-1x.png`,
`patch-3x.png`) and a labelled sheet preview (`sheet-4x.png`). See README.md for the piece set and
why each piece exists.

Two kinds of piece:

- EDGE pieces (every lip, corner, diagonal, inner corner, face and face end) are not drawn one by
  one: `outline.py` renders whole plateaus of a random shape family through the profiles below and
  cuts them into cells, each keyed by the 5x5 mask around it. The map generator computes the same key
  and finds the piece by it (`keys` on each tile, `emptyKeys` for cells that draw nothing). Their
  slots are fixed in `pieces.lock.json`, so a gid never moves once a map stores it.
- HAND pieces (stairs, the joins beside them, the face variants) are drawn here, and sit only on
  straight runs, where the edge pieces they replace and abut are the plain profiles.

A material is a palette: adding grass/rock or sand is a new `MATERIALS` entry (appended, so gids never
move), not a redraw.
"""

import json
import math
import os
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw

import outline

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
STATIC = ROOT / 'src' / 'assets' / 'sprites' / 'tiles' / 'objects' / 'static'
OUTPUT = HERE / 'output'
GRASS_SHEET = ROOT / 'src' / 'assets' / 'sprites' / 'tiles' / 'ground' / '16x16-grass.png'

T = 16
SHEET_NAME = 'ledges'
FIRSTGID = 8001
COLUMNS = 8
# Tiles reserved per material: piece index i of material m is gid FIRSTGID + m * BLOCK + i. Fixed, so
# a new material appends a block and every gid a map already stores stays put.
BLOCK = 512
MAX_TILES = 2048
AUTO_BASE = 64        # edge pieces start at this index in a block; hand pieces live below it
LOCK = HERE / 'pieces.lock.json'
SHAPES = int(os.environ.get('LEDGE_SHAPES', 1500))   # random plateaus the edge pieces are enumerated from

OUTLINE = (31, 28, 24)  # the objects palette's warm worn-black

# ─────────────────────────────────────────────────────────────────────────────
# Materials — append only. Ramps run dark -> light.
#   top:   the plateau surface's colours. `base` MUST equal the ground sheet's centre colour, because
#          the face's top rows are opaque and continue the top that the ground layer draws.
#   earth: the cliff's soil (rim sliver and face body).   stone: face stones and the stair treads.
# ─────────────────────────────────────────────────────────────────────────────
MATERIALS = [
    {
        'name': 'grass-dirt',
        'description': 'Grass plateau over a dirt-and-stone cliff, with stone stairs.',
        'top': {'base': (68, 94, 78), 'light': (86, 114, 93), 'dark': (60, 83, 69)},
        # The dirt ground sheet's own colours (its centre is `base`), for a stair leading up to dirt.
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(46, 38, 30), (63, 52, 40), (80, 67, 51), (97, 82, 62), (116, 99, 75)],
        'stone': [(50, 49, 46), (68, 67, 62), (88, 86, 79), (108, 105, 96)],
        'minimap': '#4a4636',
    },
]

# ─────────────────────────────────────────────────────────────────────────────
# Pieces, in sheet order — APPEND ONLY (a piece's index is its gid offset in its material's block).
# Naming: `lip-*` / `corner-*` / `inner-*` are cells of the plateau TOP; `face-*` the cliff row just
# south of it; `stair-*` the walkable steps; `*-stair-*` a ledge cell with a stair beside it.
# `solid`: list of collider boxes [x, y, w, h], True for the whole cell, or False (walkable).
# ─────────────────────────────────────────────────────────────────────────────
BOX = 6          # lip collider thickness: the rim's width, as thick as the walls' strips

LIP_N = [[0, 0, 16, BOX]]
LIP_W = [[0, 0, BOX, 16]]
LIP_E = [[16 - BOX, 0, BOX, 16]]
FACE = [[0, 0, 16, 15]]   # the cliff down to its base outline; the 1px of shadow below it is ground

# Hand pieces. The plain lips and face are edge pieces (named lip-n / lip-w / lip-e / face-s), which
# these must match pixel for pixel where they meet; `check_plain` asserts it.
PIECES = [
    ('face-s-2', FACE),
    ('face-s-3', FACE),
    ('face-s-stair-e', FACE),   # a face cell whose EAST neighbour is a south stair
    ('face-s-stair-w', FACE),   # ... whose WEST neighbour is
    ('lip-e-stair-s', LIP_E),   # an east lip directly NORTH of an east stair (the stair is to its south)
    ('lip-e-stair-n', LIP_E),   # ... directly south of one
    ('lip-w-stair-s', LIP_W),
    ('lip-w-stair-n', LIP_W),
    ('stair-s-w', False),
    ('stair-s-mid', False),
    ('stair-s-e', False),
    ('stair-e-n', False),
    ('stair-e-mid', False),
    ('stair-e-s', False),
    ('stair-w-n', False),
    ('stair-w-mid', False),
    ('stair-w-s', False),
    ('dirt-stair-s-w', False),
    ('dirt-stair-s-mid', False),
    ('dirt-stair-s-e', False),
    ('dirt-stair-e-n', False),
    ('dirt-stair-e-mid', False),
    ('dirt-stair-e-s', False),
    ('dirt-stair-w-n', False),
    ('dirt-stair-w-mid', False),
    ('dirt-stair-w-s', False),
    ('lip-e-dirt-stair-s', LIP_E),   # an east lip tapering out into a dirt stair below it
    ('lip-e-dirt-stair-n', LIP_E),   # ... tapering back in below one
    ('lip-w-dirt-stair-s', LIP_W),
    ('lip-w-dirt-stair-n', LIP_W),
    ('dirt-stair-s-w-to-dirt', False),
    ('dirt-stair-s-mid-to-dirt', False),
    ('dirt-stair-s-e-to-dirt', False),
]
assert len(PIECES) <= AUTO_BASE

DESCRIPTIONS = {
    'lip-n': 'Plateau top, north edge: a thin rim (the cliff seen from behind). Blocks a 5px strip on the outside edge.',
    'lip-w': 'Plateau top, west edge: thin rim, 5px strip collider.',
    'lip-e': 'Plateau top, east edge: thin rim, 5px strip collider.',
    'face-s': 'Cliff face, the row directly south of the plateau top: grass overhang, dirt and stones, full-cell collider.',
    'face-s-2': 'Cliff face, stone variant 2 — same edges as face-s, interchangeable.',
    'face-s-3': 'Cliff face, stone variant 3.',
    'face-s-stair-e': 'Cliff face ending against a south stair on its east.',
    'face-s-stair-w': 'Cliff face ending against a south stair on its west.',
    'lip-e-stair-s': 'East lip ending against an east stair below it.',
    'lip-e-stair-n': 'East lip starting again below an east stair.',
    'lip-w-stair-s': 'West lip ending against a west stair below it.',
    'lip-w-stair-n': 'West lip starting again below a west stair.',
    'stair-s-w': 'South stair (descends toward the camera, cut into the face row), west column. Walkable.',
    'stair-s-mid': 'South stair, a middle column for stairs wider than two. Walkable.',
    'stair-s-e': 'South stair, east column. Walkable.',
    'stair-e-n': 'East stair (descends east, in the east lip column), north row. Walkable.',
    'stair-e-mid': 'East stair, a middle row. Walkable.',
    'stair-e-s': 'East stair, south row. Walkable.',
    'stair-w-n': 'West stair (descends west, in the west lip column), north row. Walkable.',
    'stair-w-mid': 'West stair, a middle row. Walkable.',
    'stair-w-s': 'West stair, south row. Walkable.',
    'dirt-stair-s-w': 'Dirt stair: the south stair\'s shape in rough chunks of earth, for the woods and fields, leading up to grass: a ragged fringe of the top\'s grass hangs over its first step, which is what tells it from the face beside it. West column. Walkable; same joins as a stair.',
    'dirt-stair-s-mid': 'Dirt south stair, a middle column. Walkable.',
    'dirt-stair-s-e': 'Dirt south stair, east column. Walkable.',
    'dirt-stair-e-n': 'Dirt east stair, north row. Walkable.',
    'dirt-stair-e-mid': 'Dirt east stair, a middle row. Walkable.',
    'dirt-stair-e-s': 'Dirt east stair, south row. Walkable.',
    'dirt-stair-w-n': 'Dirt west stair, north row. Walkable.',
    'dirt-stair-w-mid': 'Dirt west stair, a middle row. Walkable.',
    'dirt-stair-w-s': 'Dirt west stair, south row. Walkable.',
    'lip-e-dirt-stair-s': 'East lip whose rim tapers out into a dirt stair below it (a dirt stair has no hard end).',
    'lip-e-dirt-stair-n': 'East lip whose rim tapers back in below a dirt stair.',
    'lip-w-dirt-stair-s': 'West lip whose rim tapers out into a dirt stair below it.',
    'lip-w-dirt-stair-n': 'West lip whose rim tapers back in below a dirt stair.',
    'dirt-stair-s-w-to-dirt': 'Dirt south stair leading up to a DIRT top (a trail): the dirt ground crumbles over its first step instead of grass. West column.',
    'dirt-stair-s-mid-to-dirt': 'Dirt south stair leading up to dirt, a middle column.',
    'dirt-stair-s-e-to-dirt': 'Dirt south stair leading up to dirt, east column.',
}


# ─────────────────────────────────────────────────────────────────────────────
# Drawing primitives. A piece is a 16x16 grid of colour keys (None = transparent, so the ground layer
# beneath shows): 'O' outline, 't0/t1/t2' top dark/base/light, 'e0'..'e4' earth, 's0'..'s3' stone.
# ─────────────────────────────────────────────────────────────────────────────

def blank():
    return [[None] * T for _ in range(T)]


def put(grid, fn):
    for v in range(T):
        for u in range(T):
            k = fn(u, v)
            if k is not False:
                grid[v][u] = k
    return grid


# ── The rim ───────────────────────────────────────────────────────────────────
# Every N/E/W edge is one cross-section, by distance `d` in px in from the plateau's outer edge:
#   0 outline (against the low ground)   1-3 the earth sliver (the cliff, seen from above)
#   4 outline (the top's edge)           5 grass highlight            6+ the top (transparent)
# A tuft moves the top's edge one px outward: grass hangs over the sliver.
RIM_PROFILE = ['O', 'e3', 'e3', 'e2', 'O', 't2']
RIM = len(RIM_PROFILE)

# Where tufts hang, by the coordinate along the edge. Periodic in 16 with the ends clear, so runs of
# any length repeat seamlessly and no tuft is cut by a corner.
TUFTS = [0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0]


def rim(d, along=None):
    """The rim's colour at distance `d` (px, from pixel centre) inside the plateau's outer edge."""
    if d < 0 or d >= RIM:
        return None
    i = int(d)
    if along is not None and TUFTS[along % T]:
        return {3: 'O', 4: 't2'}.get(i, RIM_PROFILE[i])
    return RIM_PROFILE[i]


def lip(side):
    """A straight lip on `side` ('n', 'w', 'e')."""
    def fn(u, v):
        if side == 'n':
            return rim(v + 0.5, u)
        if side == 'w':
            return rim(u + 0.5, v)
        return rim(T - u - 0.5, v)
    return put(blank(), fn)


# ── The face ──────────────────────────────────────────────────────────────────
# Rows of a face cell, top to bottom:
#   0-1   the top's last rows (opaque base grass)   2  grass highlight   3  outline (or a hanging tuft)
#   4-13  the cliff: plates of earth rock           14 outline where it meets the low ground
#   15    the cliff's cast shadow on the low ground (translucent)
# The rock is a Voronoi of plates over a 16-px-periodic strip, so it repeats across cells with no
# seam; the variants re-roll the plates in the middle and are checked to leave columns 0 and 15
# exactly as the base face draws them, so every face piece abuts every other.
FACE_TUFTS = [0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0]
FACE_TOP, FACE_BASE = 4, 14
SHADOW_ROWS = (15,)
EDGE_SEEDS = [(0.5, 6.0), (15.0, 10.5), (14.0, 5.0), (1.5, 11.0)]
VARIANT_SEEDS = [
    [(5.5, 7.5), (9.0, 5.0), (10.5, 11.0), (6.0, 11.5)],
    [(6.5, 5.5), (8.5, 9.5), (4.5, 10.0), (11.0, 6.5)],
    [(7.5, 6.5), (5.0, 9.0), (10.0, 10.5), (11.0, 4.5)],
]


def plates(seeds):
    """Per body pixel: the index of its nearest seed (x wraps at 16), or -1 on a crack."""
    out = {}
    for v in range(FACE_TOP, FACE_BASE):
        for u in range(T):
            ds = []
            for i, (sx, sy) in enumerate(seeds):
                dx = min(abs(u + 0.5 - sx), T - abs(u + 0.5 - sx))
                ds.append((math.hypot(dx, (v + 0.5 - sy) * 1.3), i))
            ds.sort()
            out[(u, v)] = -1 if ds[1][0] - ds[0][0] < 0.9 else ds[0][1]
    return out


def face_body(variant):
    seeds = EDGE_SEEDS + VARIANT_SEEDS[variant]
    p = plates(seeds)
    g = blank()
    for (u, v), i in p.items():
        if i < 0:
            g[v][u] = 'e0'
            continue
        above = p.get((u, v - 1), -1)
        below = p.get((u, v + 1), -1)
        if above != i:
            k = 'e4'            # a plate's top lip catches the light
        elif below != i:
            k = 'e1'
        else:
            k = 'e3' if i % 3 else 'e2'
        g[v][u] = k
    return g


def check_face_variants():
    base = face_body(0)
    for n in range(1, len(VARIANT_SEEDS)):
        g = face_body(n)
        for v in range(T):
            if g[v][0] != base[v][0] or g[v][T - 1] != base[v][T - 1]:
                raise SystemExit(f'face variant {n} changes an edge column at row {v}: re-roll VARIANT_SEEDS[{n}]')


def face(variant=0, stair_e=False, stair_w=False):
    """A plain face cell (the renderer's straight face, `check_plain` asserts), optionally ending at a stair."""
    g = face_body(variant)
    for u in range(T):
        for v in range(FACE_TOP + 1):
            if v < FACE_TOP or FACE_TUFTS[u]:
                g[v][u] = face_row(v, u)
        g[FACE_BASE][u] = 'O'
        for v in SHADOW_ROWS:
            g[v][u] = 'sh'
    if stair_e:   # the face stops at a stair: a clean vertical end under the overhang
        for v in range(3, FACE_BASE + 1):
            g[v][T - 1] = 'O'
    if stair_w:
        for v in range(3, FACE_BASE + 1):
            g[v][0] = 'O'
    return g


# ── Hooks the edge renderer (outline.py) draws through ─────────────────────────
BODY = face_body(0)


def face_row(r, u):
    """Row r of a straight face at column u: overhang 0-2, outline (or tuft) 3, body, base 14, shadow 15."""
    if r < 2:
        return 't1'
    if r == 2:
        return 't2'
    if r == 3:
        return 't2' if FACE_TUFTS[u] else 'O'
    if r == 4 and FACE_TUFTS[u]:
        return 'O'
    if r == FACE_BASE:
        return 'O'
    if r >= FACE_BASE + 1:
        return 'sh'
    return BODY[r][u]


def face_end(r, i, base, u):
    """
    Row r of a face i px in from where it ends against low ground: the side lip's sliver runs down
    the cliff's corner in the lip's own tones and opens into the rock, and the foot is rounded off.
    """
    if r > FACE_BASE:
        return None if i == 0 else base
    if r == FACE_BASE:
        return 'O' if i < RIM - 1 else base
    if i == 0:
        return 'O'
    if i == 1:
        return 'e3'
    if i == 2:
        return 'e3' if r < 9 else 'e2'
    if i == 3:
        return 'e2'
    if i == 4:
        return 'O' if r == 3 else ('e2' if base in ('O', 'e0') else base)
    if r == 3:
        return 'O'
    if r == 4 and base == 'O' and FACE_TUFTS[u]:
        return 'e4'
    return base


ART = {'RIM': RIM, 'rim': rim, 'face_row': face_row, 'face_end': face_end}


# ── Stairs ────────────────────────────────────────────────────────────────────
# Two styles on one geometry: STONE (grey, clean steps, for towns) and DIRT (earth, the same steps
# broken into rough chunks, for the woods). A style is its tones plus `rough`.
#
# A south stair descends toward the camera inside the face row, so its rows line up with the face's:
# the top's overhang (0-2), an outline, then three steps of [nose, tread, riser, shadow]. A side stair
# descends across the lip column in four 4-px steps, each a pixel lower on screen than the one above
# it, so its north edge shows a sliver of the cut it is sunk into; its south end shows no side, the
# treads running on to the cell's edge where the lip below takes over.
STAIR_STYLES = {
    'stone': {'step': ['s3', 's2', 's1', 's0'], 'kerb': ['s2', 's1'], 'cut': 'e1', 'rough': False},
    'dirt': {'step': ['e4', 'e3', 'e2', 'e0'], 'kerb': ['e2', 'e1'], 'cut': 'e0', 'rough': True},
}


def clods(seed):
    """
    A dirt step's clods across 16 px: (first column, width, drop, gap after). Widths sum to exactly
    16, so the layout repeats with the cell and a stair of any width tiles.
    """
    rng = random.Random(seed)
    out, u = [], 0
    while u < T:
        w = min(rng.choice([3, 4, 4, 5, 6]), T - u)
        if T - u - w in (1, 2):
            w = T - u
        out.append((u, w, rng.choice([0, 0, 1]), rng.random() < 0.6))
        u += w
    return out


def crumb(a, b, seed):
    """A fixed hash in [0, 1) for a rough step's grit, per position (a wraps at 16)."""
    return random.Random(seed * 7919 + (a % T) * 131 + b).random()


def rough_steps(g, style, along, first, count, seed):
    """
    Paint `count` 4-px steps from `first` down the stair's descent axis, at every position across it;
    `along(a, d, tone)` writes position a across, d down. Stone steps are four flat rows. Dirt steps
    are a row of rounded clods — lit on top, shaded under — on dark earth, each step's last row the
    shadow it drops on the next.
    """
    tones = STAIR_STYLES[style]['step']
    for k in range(count):
        start = first + 4 * k
        if not STAIR_STYLES[style]['rough']:
            for a in range(T):
                for j in range(4):
                    along(a, start + j, tones[j])
            continue
        for a in range(T):
            for j in range(3):
                along(a, start + j, 'e1')
            along(a, start + 3, 'e0')
        for u0, w, drop, gap in clods(seed * 31 + k):
            body = w - (1 if gap else 0)
            top, bottom = start + drop, start + 2
            for i in range(body):
                for d in range(top, bottom + 1):
                    first_col, last_col = i == 0, i == body - 1
                    if (first_col or last_col) and d in (top, bottom) and body > 2:
                        continue             # rounded corners
                    if d == top:
                        tone = 'e4' if not last_col else 'e3'
                    elif d == bottom:
                        tone = 'e2'
                    else:
                        tone = 'e2' if last_col else ('e4' if crumb(u0 + i, d, seed) < 0.1 else 'e3')
                    along(u0 + i, d, tone)


# How far the top's edge hangs down over a dirt south stair's first step, per column (px past row
# 2). Periodic in 16, so stairs of any width tile; 1 at both ends, to meet the face's overhang line.
STAIR_FRAY = [1, 2, 1, 3, 2, 1, 2, 3, 3, 1, 2, 1, 2, 3, 2, 1]


def fray(g, top):
    """
    Hang the top's edge over a dirt stair: `top` 't' (grass) or 'p' (the dirt ground). Its tips catch
    the light, and a line of shadow lies under them on the step.
    """
    for u in range(T):
        h = STAIR_FRAY[u]
        for v in range(3, 3 + h):
            g[v][u] = f'{top}1' if v < 2 + h else f'{top}2'
        g[3 + h][u] = 'e0'


# A to-dirt stair's outer columns. The trail leading onto the stair ends at the stair's outer edges,
# drawn there by the dirt ground sheet's own W/E edge tiles, so the stair's dirt top must stop exactly
# where theirs does: per row, how many px of grass the top keeps at its outer edge, read from those
# tiles (their opaque pixels) rather than copied, so the two can never drift apart.
DIRT_SHEET = ROOT / 'src' / 'assets' / 'sprites' / 'tiles' / 'ground' / '16x16-dirt.png'


def trail_edge_profile(side):
    tile = Image.open(DIRT_SHEET).convert('RGBA').crop((0, T, T, 2 * T) if side == 'w' else (2 * T, T, 3 * T, 2 * T))
    out = []
    for v in range(T):
        alpha = [tile.getpixel((u, v))[3] for u in range(T)]
        if side == 'e':
            alpha.reverse()
        out.append(next(i for i, a in enumerate(alpha) if a > 127))
    return out


def trail_edge(g, col):
    profile = trail_edge_profile(col)
    c = (lambda i: i) if col == 'w' else (lambda i: T - 1 - i)
    for v in range(T):
        for i in range(profile[v]):
            k = g[v][c(i)]
            if k and k[0] == 'p':
                g[v][c(i)] = 't2' if v == 2 else 't1'


def stair_s(col, style='stone', top='t'):
    g = blank()
    for v in range(4):
        for u in range(T):
            g[v][u] = f'{top}1' if v < 2 else f'{top}2' if v == 2 else 'O'

    def at(u, v, k):
        g[v][u] = k
    rough_steps(g, style, at, 4, 3, seed=11)
    for u in range(T):
        g[15][u] = 'O'
    # The outer columns carry a kerb (the stair's sides).
    if col in ('w', 'e'):
        kerb = STAIR_STYLES[style]['kerb']
        c = (lambda i: i) if col == 'w' else (lambda i: T - 1 - i)
        rough = STAIR_STYLES[style]['rough']
        for v in range(3, T):
            g[v][c(0)] = 'O'
            g[v][c(1)] = kerb[0] if v < 15 else 'O'
            g[v][c(2)] = kerb[1] if v < 15 else 'O'
            if not rough:
                g[v][c(3)] = 'O'
            elif crumb(v, 0, 2) < 0.3 and v < 15:
                g[v][c(2)] = 'e0'              # a dirt stair's side is rough earth, not a kerb
        if not rough:
            g[3][c(1)] = g[3][c(2)] = 's3'
    if STAIR_STYLES[style]['rough']:
        fray(g, top)
    if top == 'p' and col in ('w', 'e'):
        trail_edge(g, col)
    return g


def stair_side(facing, row, style='stone'):
    g = blank()
    col = (lambda i: i) if facing == 'e' else (lambda i: T - 1 - i)

    def at(v, i, k):
        g[v][col(i)] = k
    rough_steps(g, style, at, 0, 4, seed={'n': 3, 'mid': 5, 's': 7}[row])
    for i in range(T):
        u = col(i)
        if STAIR_STYLES[style]['rough']:
            # No hard end: both corners of each end are rounded off into the ground, the top end
            # under a grass highlight, the bottom end on a shadow.
            inset = end_inset(i)
            if row == 'n':
                # The stepped cut the stair is sunk into, as on a stone stair (each lower step shows
                # one more px of the bank above it), in dark earth under the rounded corner.
                depth = round(i // 4 * 1.5)
                for v in range(inset):
                    g[v][u] = None
                if inset > 0:
                    g[inset - 1][u] = 't2'
                for v in range(inset, inset + depth):
                    g[v][u] = 'e2' if v == inset else 'e0'     # the bank's lit lip, then its dark face
                g[inset + depth][u] = 'O' if depth else 'e1'
            if row == 's':
                for v in range(T - inset, T):
                    g[v][u] = None
                g[T - 1 - inset][u] = 'e0'
            continue
        k = i // 4                     # 0 = the top step
        if row == 'n':
            for v in range(k):
                g[v][u] = STAIR_STYLES[style]['cut']
            g[k][u] = 'O'
        if row == 's':
            g[T - 1][u] = 'O'
    return g


# How far a dirt side stair's end is rounded in at column i (0 = the plateau side): a quarter circle
# off each corner, the larger on the plateau side, where the stair meets open grass.
END_R_TOP, END_R_FOOT = 6, 2


def end_inset(i):
    x = i + 0.5
    if x < END_R_TOP:
        return round(END_R_TOP - math.sqrt(END_R_TOP ** 2 - (END_R_TOP - x) ** 2))
    if x > T - END_R_FOOT:
        dx = x - (T - END_R_FOOT)
        return round(END_R_FOOT - math.sqrt(max(0, END_R_FOOT ** 2 - dx ** 2)))
    return 0


TAPER_ROWS = 6   # rows over which a lip narrows into a dirt stair


def lip_tapered(side, stair_at):
    """A side lip whose rim narrows to a sliver over its last TAPER_ROWS rows before a dirt stair."""
    def fn(u, v):
        d = (u + 0.5) if side == 'w' else (T - u - 0.5)
        left = (T - 1 - v) if stair_at == 's' else v      # rows from the stair
        if left < TAPER_ROWS:
            f = 0.35 + 0.65 * (left + 0.5) / TAPER_ROWS
            return rim(d / f, v) if d / f < RIM else None
        return rim(d, v)
    return put(blank(), fn)


def lip_by_stair(side, _stair_at):
    """
    A side lip beside a stair. The stair draws the line where the two meet, so the lip runs straight
    on: same pixels as the plain lip. A piece of its own anyway, so a later material can shape the
    join without the generator changing.
    """
    return lip(side)


def draw(name):
    if name == 'face-s-2':
        return face(1)
    if name == 'face-s-3':
        return face(2)
    if name == 'face-s-stair-e':
        return face(1, stair_e=True)
    if name == 'face-s-stair-w':
        return face(2, stair_w=True)
    if name.startswith('lip-') and '-dirt-stair-' in name:
        return lip_tapered(name[4], name[-1])
    if name.startswith('lip-') and '-stair-' in name:
        return lip_by_stair(name[4], name[-1])
    if name.startswith('stair-s-'):
        return stair_s(name.split('-')[-1])
    if name.startswith('dirt-stair-s-') and name.endswith('-to-dirt'):
        return stair_s(name.split('-')[3], 'dirt', top='p')
    if name.startswith('dirt-stair-s-'):
        return stair_s(name.split('-')[-1], 'dirt')
    if name.startswith('dirt-stair-'):
        return stair_side(name[11], name.split('-')[-1], 'dirt')
    if name.startswith('stair-e-') or name.startswith('stair-w-'):
        return stair_side(name[6], name.split('-')[-1])
    raise ValueError(name)


SHADOW = (24, 22, 20, 110)   # the face's cast shadow, translucent over whatever ground lies there


def colour(material, key):
    if key == 'O':
        return OUTLINE
    if key == 'sh':
        return SHADOW[:3]
    ramp = {'t': None, 'p': None, 'e': material['earth'], 's': material['stone']}[key[0]]
    if key[0] in 'tp':
        top = material['top' if key[0] == 't' else 'path']
        return [top['dark'], top['base'], top['light']][int(key[1])]
    return ramp[int(key[1:])]


def render(material, grid):
    im = Image.new('RGBA', (T, T), (0, 0, 0, 0))
    for v in range(T):
        for u in range(T):
            if grid[v][u] is not None:
                im.putpixel((u, v), colour(material, grid[v][u]) + ((SHADOW[3],) if grid[v][u] == 'sh' else (255,)))
    return im


# ─────────────────────────────────────────────────────────────────────────────
# Edge pieces: enumerated, slotted, checked
# ─────────────────────────────────────────────────────────────────────────────

def as_grid(flat):
    return [list(flat[v * T:(v + 1) * T]) for v in range(T)]


def check_plain(content_of):
    """The edge renderer's straight pieces must be exactly the profiles the hand pieces are built on."""
    want = {'lip-n': lip('n'), 'lip-w': lip('w'), 'lip-e': lip('e'), 'face-s': face(0)}
    found = {}
    for name, grid in want.items():
        flat = tuple(k for row in grid for k in row)
        match = [slot for slot, (pixels, _) in content_of.items() if pixels == flat]
        if not match:
            raise SystemExit(f'the edge renderer never draws the plain {name}: its profile and outline.py disagree')
        found[name] = match[0]
    return found


def slot_edges(pieces, extra_names):
    """
    Group edge keys into sheet slots, keeping every slot `pieces.lock.json` already holds (so gids
    stay put) and appending new ones. Returns [(name, keys, (pixels, boxes))].
    """
    lock = json.loads(LOCK.read_text()) if LOCK.exists() else []
    by_content = {}
    for key, entry in pieces.items():
        by_content.setdefault(entry, []).append(key)
    slots = []
    placed = set()
    for item in lock:
        keys = [k for k in item['keys'] if k in pieces]
        content = pieces[keys[0]] if keys else None
        slots.append([item['name'], set(keys), content])
        placed.update(keys)
    for content, keys in sorted(by_content.items(), key=lambda kv: min(kv[1])):
        new = [k for k in keys if k not in placed]
        if not new:
            continue
        home = next((sl for sl in slots if sl[2] == content), None)
        if home is None:
            name = extra_names.get(content) or f'edge-{len(slots):03d}'
            home = [name, set(), content]
            slots.append(home)
        home[1].update(new)
        placed.update(new)
    for sl in slots:
        if sl[2] is None:
            raise SystemExit(f'lock slot {sl[0]} lost all its keys: the shape family no longer draws it')
    LOCK.write_text(json.dumps([{'name': n, 'keys': sorted(k)} for n, k, _ in slots], indent=0) + '\n')
    return [(n, sorted(k), c) for n, k, c in slots]


EDGE_DESCRIPTIONS = {
    'lip-n': 'Plateau top, north edge: the thin rim (the cliff seen from behind). Blocks a 6px strip on its outer edge.',
    'lip-w': 'Plateau top, west edge: thin rim, 6px strip collider.',
    'lip-e': 'Plateau top, east edge: thin rim, 6px strip collider.',
    'face-s': 'Cliff face, the row south of the plateau top: grass overhang, earth plates, solid to its base line.',
}


# ─────────────────────────────────────────────────────────────────────────────
# Sheet
# ─────────────────────────────────────────────────────────────────────────────

def solid_json(solid):
    if solid is True or solid is False:
        return solid
    boxes = [{'x': x, 'y': y, 'width': w, 'height': h} for x, y, w, h in solid]
    return boxes[0] if len(boxes) == 1 else boxes


def build_sheet(edges, empty):
    rows = math.ceil(len(MATERIALS) * BLOCK / COLUMNS)
    sheet = Image.new('RGBA', (COLUMNS * T, rows * T), (0, 0, 0, 0))
    objects = {}
    images_by_material = []
    entries = [(i, name, draw(name), solid, None) for i, (name, solid) in enumerate(PIECES)]
    entries += [(AUTO_BASE + j, name, as_grid(pixels), [list(b) for b in boxes] or False, keys)
                for j, (name, keys, (pixels, boxes)) in enumerate(edges)]
    assert AUTO_BASE + len(edges) <= BLOCK, f'{len(edges)} edge pieces overflow the {BLOCK}-tile block'
    for m, material in enumerate(MATERIALS):
        tiles = {}
        images = {}
        for i, name, grid, solid, keys in entries:
            index = m * BLOCK + i
            col, row = index % COLUMNS, index // COLUMNS
            im = render(material, grid)
            images[name] = im
            sheet.paste(im, (col * T, row * T))
            tile = {
                'name': name,
                'description': DESCRIPTIONS.get(name) or EDGE_DESCRIPTIONS.get(name) or 'Edge piece, cut from the outline renderer (tools/ledge-tile-generator/outline.py); found by its keys.',
                'gid': FIRSTGID + index,
                'position': {'x': col * T, 'y': row * T},
                'size': {'x': T, 'y': T},
                'solid': solid_json(solid),
            }
            if keys is not None:
                tile['keys'] = keys
            if solid is not False:
                tile['minimapColor'] = material['minimap']
            tiles[f'{SHEET_NAME}-{col}-{row}'] = tile
        objects[material['name']] = {
            'description': material['description'],
            'position': {'x': 0, 'y': m * BLOCK // COLUMNS},
            'size': {'x': COLUMNS, 'y': BLOCK // COLUMNS},
            'tiles': tiles,
        }
        images_by_material.append(images)
    data = {
        'name': SHEET_NAME,
        'description': (
            'Ledges and stairs: the one-level height illusion. One object per edge material, each a block of '
            f'{BLOCK} tiles in the same order. EDGE pieces carry `keys`: the 25-bit mask of the 5x5 cells '
            'around a cell (bit i = cell (x - 2 + i % 5, y - 2 + i // 5) is plateau top), and the map generator '
            'places the piece whose keys hold that cell\'s key; `emptyKeys` are cells that draw nothing. HAND '
            'pieces (stairs and the joins beside them) are found by name. Every collider runs from the top of '
            'its cell, so no ledge tile depth-sorts. Generated by tools/ledge-tile-generator '
            '(`python3 generate-ledge-tiles.py --ship`) — edit its palettes and profiles and rebuild, never this PNG.'
        ),
        'image': f'/sprites/tiles/objects/static/{T}x{T}-{SHEET_NAME}.png',
        'tileWidth': T,
        'tileHeight': T,
        'size': {'x': COLUMNS, 'y': rows},
        'firstgid': FIRSTGID,
        'keyWindow': 2 * outline.KEY_R + 1,
        'emptyKeys': sorted(empty),
        'objects': objects,
    }
    assert rows * COLUMNS <= MAX_TILES
    return sheet, data, images_by_material


# ─────────────────────────────────────────────────────────────────────────────
# Test patch: looked up by key exactly as the map generator does, then stairs laid over it.
# ─────────────────────────────────────────────────────────────────────────────

def classify(R, stairs, by_key, empty):
    """
    Cell -> piece name for plateau mask R and `stairs` [(shape mask, facing, length, style)]: edge
    pieces by key, then each stair on the middle of the longest straight run of its facing that has a
    plain join either side. Raises on a key the sheet has no piece for.
    """
    out = {}
    for c in outline.keyed_cells(R):
        k = outline.cell_key(R, *c)
        if k in by_key:
            out[c] = by_key[k]
        elif k not in empty:
            raise ValueError(f'no piece for cell {c} (key {k})')
    for shape, facing, length, style in stairs:
        for cells in stair_runs(shape, out, facing, length):
            try:
                place_stair(out, facing, cells, (style,) if style else ())
                break
            except ValueError:
                continue
        else:
            print(f'WARNING: no room for a {length}-cell {facing} stair on the plateau at {min(shape)}')
    return out


def stair_runs(R, out, facing, length):
    """Candidate cell runs for a stair of `length` on plateau R, middle of each straight run first."""
    want = {'s': 'face-s', 'e': 'lip-e', 'w': 'lip-w'}[facing]
    plain = sorted(c for c in outline.keyed_cells(R) if out.get(c) == want)
    if not plain:
        return []
    step = (1, 0) if facing == 's' else (0, 1)
    runs, run = [], [plain[0]]
    for c in plain[1:]:
        if (c[0] - run[-1][0], c[1] - run[-1][1]) == step:
            run.append(c)
        else:
            runs.append(run)
            run = [c]
    runs.append(run)
    if facing == 's':
        runs = []
        for y in sorted({c[1] for c in plain}):
            row = sorted(c for c in plain if c[1] == y)
            cur = [row[0]]
            for c in row[1:]:
                if c[0] == cur[-1][0] + 1:
                    cur.append(c)
                else:
                    runs.append(cur)
                    cur = [c]
            runs.append(cur)
    else:
        runs = []
        for x in sorted({c[0] for c in plain}):
            col = sorted((c for c in plain if c[0] == x), key=lambda c: c[1])
            cur = [col[0]]
            for c in col[1:]:
                if c[1] == cur[-1][1] + 1:
                    cur.append(c)
                else:
                    runs.append(cur)
                    cur = [c]
            runs.append(cur)
    out_runs = []
    for run in sorted(runs, key=len, reverse=True):
        if len(run) < length + 2:
            continue
        mid = (len(run) - length) // 2
        for off in sorted(range(1, len(run) - length), key=lambda o: abs(o - mid)):
            out_runs.append(run[off:off + length])
    return out_runs


def place_stair(out, facing, cells, style):
    """Lay one stair over `out`: its cells and both joins must be plain runs, or nothing is written."""
    kind = 'dirt-stair' if style and style[0] in ('dirt', 'dirt-to-dirt') else 'stair'
    suffix = '-to-dirt' if style and style[0] == 'dirt-to-dirt' else ''
    want = {'s': 'face-s', 'e': 'lip-e', 'w': 'lip-w'}[facing]
    (x0, y0), (x1, y1) = cells[0], cells[-1]
    if facing == 's':
        joins = {(x0 - 1, y0): 'face-s-stair-e', (x1 + 1, y1): 'face-s-stair-w'}
    else:
        joins = {(x0, y0 - 1): f'lip-{facing}-{kind}-s', (x1, y1 + 1): f'lip-{facing}-{kind}-n'}
    for c in list(cells) + list(joins):
        if out.get(c) != want:
            raise ValueError(f'stair at {cells[0]} needs a plain {want} at {c}, found {out.get(c)}')
    for i, c in enumerate(cells):
        if facing == 's':
            part = 'w' if i == 0 else 'e' if i == len(cells) - 1 else 'mid'
        else:
            part = 'n' if i == 0 else 's' if i == len(cells) - 1 else 'mid'
        out[c] = f'{kind}-{facing}-{part}{suffix}'
    out.update(joins)


rect = outline.rect


def test_patch():
    """
    Plateaus showing every kind of turn — rounded corners both ways, stepped (meandering) edges,
    notches, an arm running on past a face — and every stair, spaced so no cell's key window sees
    two plateaus (as the map generator keeps them).
    """
    W, H = 76, 56
    shapes, stairs = [], []

    def cut(R, corner, size, box):
        outline.stair_cut(R, corner, size, *box)
        return R

    # A: a rectangle with a stone south stair.
    shapes.append(rect(3, 3, 14, 9))
    stairs.append((0, 's', 2, None))
    # B: stepped corners all round — the edge meanders — with an east and a west stair.
    box = (21, 3, 40, 17)
    B = rect(*box)
    for corner, size in (('ne', 5), ('sw', 3), ('nw', 2), ('se', 3)):
        cut(B, corner, size, box)
    shapes.append(B)
    stairs += [(1, 'w', 2, None), (1, 'e', 3, None), (1, 's', 3, 'dirt')]
    # C: a blob from two crossed rectangles, a to-dirt stair.
    box1, box2 = (47, 6, 66, 12), (49, 3, 64, 17)
    C = cut(cut(cut(cut(rect(*box1), 'nw', 2, box1), 'ne', 2, box1), 'sw', 2, box1), 'se', 2, box1)
    C |= cut(cut(cut(cut(rect(*box2), 'nw', 3, box2), 'ne', 3, box2), 'sw', 2, box2), 'se', 2, box2)
    shapes.append(C)
    stairs.append((2, 's', 3, 'dirt-to-dirt'))
    # D: an L whose arm runs on south past a face, and a notch with stepped sides.
    D = rect(3, 23, 22, 28) | rect(3, 29, 9, 36)
    D -= rect(11, 23, 16, 23) | rect(12, 24, 15, 24)
    shapes.append(D)
    stairs += [(3, 'w', 3, 'dirt'), (3, 's', 2, None)]
    # E: a mirrored L with a stepped south edge.
    box = (29, 25, 44, 30)
    E = cut(rect(*box), 'nw', 4, box) | cut(rect(38, 31, 45, 36), 'se', 3, (38, 31, 45, 36))
    shapes.append(E)
    stairs += [(4, 'e', 2, None), (4, 's', 2, 'dirt')]
    # F: a diamond: all four corners stepped to the middle.
    box = (52, 28, 67, 43)
    shapes.append(cut(cut(cut(cut(rect(*box), 'nw', 6, box), 'ne', 6, box), 'sw', 3, box), 'se', 3, box))
    # G: a long meandering ridge.
    G = rect(4, 43, 9, 48) | rect(8, 42, 15, 47) | rect(14, 44, 22, 49) | rect(21, 41, 30, 46) | rect(29, 43, 36, 48)
    shapes.append(G)
    stairs += [(6, 'e', 3, 'dirt'), (6, 's', 3, None), (6, 'w', 3, None)]
    R = set().union(*shapes)
    return W, H, R, shapes, [(shapes[i], f, n, st) for i, f, n, st in stairs]


FACE_VARIANTS = ['face-s', 'face-s-2', 'face-s-3']


def face_variant(x, y):
    """Which face variant a plain face cell draws — hashed from the world cell, as the map generator does."""
    return ((x * 73856093) ^ (y * 19349663)) % 7 % 3


def compose(images, W, H, R, stairs, by_key, empty):
    pieces = classify(R, stairs, by_key, empty)
    grass = Image.open(GRASS_SHEET).convert('RGBA')
    centre = grass.crop((T, T, 2 * T, 2 * T))
    variants = [grass.crop((i * T, 3 * T, (i + 1) * T, 4 * T)) for i in range(4)]
    im = Image.new('RGBA', (W * T, H * T))
    rng = random.Random(4)
    for y in range(H):
        for x in range(W):
            r = rng.random()
            im.paste(variants[int(r * 40) % 4] if r < 0.1 else centre, (x * T, y * T))
    # Preview only: a dirt trail on the plateau leading to the to-dirt stair, from the dirt ground sheet.
    dirt = Image.open(GRASS_SHEET.parent / '16x16-dirt.png').convert('RGBA')
    piece = lambda c, r: dirt.crop((c * T, r * T, (c + 1) * T, (r + 1) * T))
    for (x, y), name in [(c, n) for c, n in pieces.items() if n.endswith('-to-dirt')]:
        part = name.split('-')[3]
        for yy in range(y - 4, y):
            col = 0 if part == 'w' else 2 if part == 'e' else 1
            row = 0 if yy == y - 4 else 1
            im.alpha_composite(piece(col, row), (x * T, yy * T))
    for (x, y), name in pieces.items():
        if name == 'face-s':
            name = FACE_VARIANTS[face_variant(x, y)]
        im.alpha_composite(images[name], (x * T, y * T))
    return im, pieces


def main():
    check_face_variants()
    W, H, R, shapes, stairs = test_patch()
    pieces, empty = outline.enumerate_pieces(ART, SHAPES)
    for shape in shapes:
        if outline.problems(shape):
            raise SystemExit(f'test shape is not drawable: {outline.problems(shape)[:3]}')
        outline.add_shape(shape, ART, pieces, empty)
    plain = check_plain({k: v for k, v in pieces.items()})
    names = {pieces[k]: n for n, k in plain.items()}
    edges = slot_edges(pieces, names)
    sheet, data, images = build_sheet(edges, empty)
    OUTPUT.mkdir(exist_ok=True)
    # Without --ship the sheet goes to output/ only, for looking at before it is wired into the game.
    dest = STATIC if '--ship' in sys.argv else OUTPUT
    sheet.save(dest / f'{T}x{T}-{SHEET_NAME}.png')
    (dest / f'{SHEET_NAME}.json').write_text(json.dumps(data, indent=1) + '\n')
    by_key = {k: name for name, keys, _ in edges for k in keys}
    patch, used = compose(images[0], W, H, R, stairs, by_key, empty)
    patch.save(OUTPUT / 'patch-1x.png')
    patch.resize((patch.width * 3, patch.height * 3), Image.NEAREST).save(OUTPUT / 'patch-3x.png')
    # Labelled sheet preview, 4x, with the colliders in red.
    s, pad = 4, 12
    allp = [(n, sol) for n, sol in PIECES] + [(n, [list(b) for b in c[1]]) for n, _, c in edges]
    prev = Image.new('RGBA', (COLUMNS * (T * s + pad), math.ceil(len(allp) / COLUMNS) * (T * s + pad + 10)), (60, 60, 60, 255))
    d = ImageDraw.Draw(prev)
    for i, (name, solid) in enumerate(allp):
        col, row = i % COLUMNS, i // COLUMNS
        x, y = col * (T * s + pad), row * (T * s + pad + 10)
        bg = Image.new('RGBA', (T, T), (68, 94, 78, 255))
        bg.alpha_composite(images[0][name])
        prev.paste(bg.resize((T * s, T * s), Image.NEAREST), (x, y + 10))
        d.text((x, y), name, fill=(230, 230, 230, 255))
        for bx, by, bw, bh in (solid or []):
            d.rectangle([x + bx * s, y + 10 + by * s, x + (bx + bw) * s - 1, y + 10 + (by + bh) * s - 1], outline=(255, 60, 60, 255))
    prev.save(OUTPUT / 'sheet-4x.png')
    unused = [n for n, _ in PIECES if n not in set(used.values()) and not n.startswith('face-s-')]
    print(f'wrote {dest}: {SHEET_NAME}: {len(PIECES)} hand + {len(edges)} edge pieces x {len(MATERIALS)} material(s) '
          f'({len(pieces)} keys, {len(empty)} empty)')
    print(f'test patch uses {len(set(used.values()))} pieces' + (f'; hand pieces NOT exercised: {unused}' if unused else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
