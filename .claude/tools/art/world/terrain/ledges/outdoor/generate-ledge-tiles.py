#!/usr/bin/env python3
"""
Ledge + stair autotile generator: the one-level height illusion on the overworld.

    cd .claude/tools/art/world/terrain/ledges/outdoor && python3 generate-ledge-tiles.py [--ship]
    python3 generate-ledge-tiles.py --preview-only [material]   # quick look: the test patch of one material (default:
        # the first) at 1x in output/preview-only/, from a small enumeration (the LEDGE_* counts default to 40;
        # cached apart from a full run's); no sheet, keys or lock written

Writes the `ledges` object sheet (`ledges.png` + `ledges.json`) — to `output/` for looking at,
or with --ship to `content/art-v2/world/shared/cliffs-ledges/` — and, into `output/`, a test patch built
from the sheet exactly as the map generator places it (`patch-1x.png`, `patch-3x.png`) and a labelled
sheet preview with colliders (`sheet-4x.png`). README.md has the why.

Two kinds of piece:

- EDGE pieces — every lip, rock wall, cliff face and corner — are not drawn one by one.
  `heightfield.py` models whole plateaus of a random shape family (`outline.py`) as a rocky bank in
  3D and renders them; `outline.py` cuts the drawings into cells, each keyed by the 5x5 mask around
  it. The map generator computes the same key and finds the piece by it (`keys` on each tile,
  `emptyKeys` for cells that draw nothing). Their slots are fixed in `pieces.lock.json`, so a gid
  never moves once a map stores it.
- STAIR pieces are drawn here, and sit only on straight runs. A stair replaces its cells' edge
  pieces outright; its kerbs are the border against the rock either side, so it needs no joins.

A material is a palette: adding grass/rock or sand is a new `MATERIALS` entry (appended, so gids
never move), not a redraw.
"""

import hashlib
import json
import math
import multiprocessing
import os
import pickle
import random
import sys
import time
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw

import bullet_outward
import heightfield
import outline

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
# The game's ledge sheets (shipped with --ship), in their art-v2 folder.
LEDGES = ROOT / 'content' / 'art-v2' / 'world' / 'shared' / 'cliffs-ledges'
OUTPUT = HERE / 'output'
sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art'))
from served_paths import ground_sheet  # noqa: E402  (ground sheets by name, via the registry)
GRASS_SHEET = ground_sheet('grass')

T = 16
SHEET_NAME = 'ledges'
FIRSTGID = 8001
COLUMNS = 8
# Tiles reserved per material: piece index i of material m is gid FIRSTGID + m * BLOCK + i. Fixed, so
# a new material appends a block and every gid a map already stores stays put.
BLOCK = 1024
MAX_TILES = 2048
AUTO_BASE = 64        # edge pieces start at this index in a block; stair pieces live below it
LOCK = HERE / 'pieces.lock.json'
KEYS_FILE = f'{SHEET_NAME}.keys.json'   # the edge pieces' keys, for the map generator (not bundled)
PREVIEW = '--preview-only' in sys.argv   # small counts, one patch, nothing written but output/preview-only/
SHAPES = int(os.environ.get('LEDGE_SHAPES', 40 if PREVIEW else 1500))   # random plateaus the edge pieces are enumerated from
LEVEL_MAPS = int(os.environ.get('LEDGE_LEVEL_MAPS', 40 if PREVIEW else 1200))   # and random level maps (stacked plateaus, holes)
CLIFF_MAPS = int(os.environ.get('LEDGE_CLIFF_MAPS', 40 if PREVIEW else 1200))   # and random level maps with cliffs
ORGANIC_MAPS = int(os.environ.get('LEDGE_ORGANIC_MAPS', 40 if PREVIEW else 600))   # and organic holes / plateaus (noise snapped to blocks)
WORKERS = int(os.environ.get('LEDGE_WORKERS', os.cpu_count()))   # processes the maps are rendered over (the result does not depend on it)
ORGCLIFF_EXTRA_FILE = HERE / 'organic-cliff-extra.json'   # map numbers (of the organic cliff family) run after the counted ones: seeds that draw windows our world has and the counted maps rarely reach
ORGCLIFF_EXTRA = json.loads(ORGCLIFF_EXTRA_FILE.read_text()) if ORGCLIFF_EXTRA_FILE.exists() else []
ORGCLIFF_MAPS = int(os.environ.get('LEDGE_ORGCLIFF_MAPS', 40 if PREVIEW else 300))   # and organic hills with cliffs that meet slopes, step or differ in height
# Cliff pieces have a block of their own after the materials' (cliffs outnumber what is left of a
# material's block): a sheet's material m's cliffs are block len(its materials) + m, slotted by their own lock.
CLIFF_LOCK = HERE / 'cliff-pieces.lock.json'
CLIFF_BASE = 32       # cliff pieces start at this index in their block; below it is kept for hand-drawn ones

OUTLINE = (31, 28, 24)  # the objects palette's warm worn-black

# ─────────────────────────────────────────────────────────────────────────────
# Materials — append only. Ramps run dark -> light.
#   top:   the plateau surface's colours. `base` MUST equal the ground sheet's centre colour, because
#          the face's top rows are opaque and continue the top that the ground layer draws.
#   earth: the cliff's soil (rim sliver and face body).   stone: face stones and the stair treads.
#   sheet / firstgid: a material past the `ledges` sheet's full range is a sheet of its own (same
#          layout: its edge block, then its cliff block), at a free firstgid.
#   ground: the ground sheet its top continues, for the previews.
#   edge:  how the top's edge is drawn (`heightfield.EDGE`): 'fray' (default), grass clumps, or one of
#          `heightfield.EDGES` (e.g. 'rough', a crumbling lip with loose stones past it, for a ground
#          with no grass).   accent: the edge's extras (puddles, icicles, embers, vines), dark -> light.
# ─────────────────────────────────────────────────────────────────────────────
MATERIALS = [
    {
        'name': 'grass-dirt',
        'description': 'Grass plateau over a dirt-and-stone cliff, with stone stairs.',
        'ground': 'grass',
        'top': {'base': (68, 94, 78), 'light': (86, 114, 93), 'dark': (60, 83, 69)},
        # The dirt ground sheet's own colours (its centre is `base`), for a stair leading up to dirt.
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(46, 38, 30), (63, 52, 40), (80, 67, 51), (97, 82, 62), (116, 99, 75)],
        'stone': [(50, 49, 46), (68, 67, 62), (88, 86, 79), (108, 105, 96)],
        'minimap': '#4a4636',
        # A log stair's logs: bark dark -> light, and the sawn ends (the object sheets' conifer_bark, cut_wood).
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'forest-floor',
        'description': 'Forest-floor plateau over a dirt-and-stone cliff: the grass-dirt pieces with a forest-floor top.',
        'sheet': 'ledges-forest-floor',
        'firstgid': 16001,
        'ground': 'forest-floor',
        # The forest-floor ground sheet's colours (sunken.py's forest-floor shore).
        'top': {'base': (74, 69, 48), 'light': (86, 80, 57), 'dark': (64, 60, 41)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(46, 38, 30), (63, 52, 40), (80, 67, 51), (97, 82, 62), (116, 99, 75)],
        'stone': [(50, 49, 46), (68, 67, 62), (88, 86, 79), (108, 105, 96)],
        'minimap': '#4a4636',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'sand',
        'description': 'Sand plateau over a sandstone cliff, a crumbling edge, with sandstone stairs.',
        'sheet': 'ledges-sand',
        'firstgid': 19001,
        'ground': 'sand',
        'edge': 'rough',
        # sunken.py's sand shore.
        'top': {'base': (168, 148, 106), 'light': (186, 167, 124), 'dark': (152, 133, 94)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(88, 64, 44), (116, 86, 58), (142, 108, 72), (166, 130, 88), (188, 152, 106)],
        'stone': [(110, 92, 66), (140, 120, 88), (170, 150, 112), (196, 178, 140)],
        'minimap': '#74563a',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'gravel',
        'description': 'Gravel plateau over a grey rock cliff, a broken edge of pebbles, with stone stairs.',
        'sheet': 'ledges-gravel',
        'firstgid': 22001,
        'ground': 'gravel',
        'edge': 'rough',
        'top': {'base': (126, 123, 121), 'light': (139, 135, 133), 'dark': (113, 111, 109)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(44, 45, 49), (62, 63, 67), (82, 82, 85), (102, 101, 103), (120, 119, 120)],
        'stone': [(88, 87, 86), (114, 112, 110), (146, 144, 140), (176, 174, 170)],
        'minimap': '#3e3f43',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'dirt',
        'description': 'Dirt plateau over a dark earth cliff, a rough edge of clods and stones, with stone stairs.',
        'sheet': 'ledges-dirt',
        'firstgid': 25001,
        'ground': 'dirt',
        'edge': 'rough',
        'top': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(34, 27, 22), (48, 39, 31), (63, 51, 40), (80, 66, 51), (98, 82, 63)],
        'stone': [(50, 49, 46), (68, 67, 62), (88, 86, 79), (108, 105, 96)],
        'minimap': '#30271f',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'dead-grass',
        'description': 'Dead-grass plateau over a dirt-and-stone cliff: the grass-dirt pieces with a dead-grass top.',
        'sheet': 'ledges-dead-grass',
        'firstgid': 28001,
        'ground': 'dead-grass',
        'top': {'base': (85, 78, 56), 'light': (95, 87, 63), 'dark': (75, 69, 49)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(46, 38, 30), (63, 52, 40), (80, 67, 51), (97, 82, 62), (116, 99, 75)],
        'stone': [(50, 49, 46), (68, 67, 62), (88, 86, 79), (108, 105, 96)],
        'minimap': '#4a4636',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'rock',
        'description': 'Rock plateau over a granite cliff, a hard angular lip, with stone stairs.',
        'sheet': 'ledges-rock',
        'firstgid': 31001,
        'ground': 'rock',
        'edge': 'angular',
        'top': {'base': (102, 103, 106), 'light': (118, 119, 122), 'dark': (88, 89, 92)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(38, 39, 43), (54, 55, 60), (72, 73, 78), (92, 93, 98), (114, 115, 120)],
        'stone': [(72, 72, 74), (96, 96, 98), (124, 124, 126), (152, 152, 154)],
        'minimap': '#36373c',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'mud',
        'description': 'Mud plateau over a wet earth bank, a slumped lip and puddles at its foot, with dirt and log stairs.',
        'sheet': 'ledges-mud',
        'firstgid': 34001,
        'ground': 'bog',
        'edge': 'slumped',
        'top': {'base': (59, 56, 40), 'light': (70, 66, 48), 'dark': (50, 47, 34)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(26, 22, 17), (38, 32, 24), (52, 44, 33), (68, 58, 43), (96, 86, 66)],
        'stone': [(46, 46, 42), (62, 62, 56), (80, 80, 72), (98, 97, 88)],
        'accent': [(38, 44, 46), (84, 98, 102)],
        'minimap': '#28221a',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'snow',
        'description': 'Snow plateau over a frosted slate cliff, a rounded cornice with icicles, with stone stairs.',
        'sheet': 'ledges-snow',
        'firstgid': 37001,
        'ground': 'snow',
        'edge': 'drift',
        'top': {'base': (201, 208, 214), 'light': (226, 232, 238), 'dark': (178, 187, 196)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(40, 44, 52), (58, 63, 72), (80, 86, 96), (104, 110, 122), (132, 140, 152)],
        'stone': [(84, 90, 100), (112, 118, 128), (146, 152, 162), (184, 190, 198)],
        'accent': [(150, 178, 200), (222, 238, 248)],
        'minimap': '#3a3f48',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'ash',
        'description': 'Ash plateau over a charred cliff, a cinder lip with embers, with stone stairs.',
        'sheet': 'ledges-ash',
        'firstgid': 40001,
        'ground': 'ash',
        'edge': 'cinder',
        'top': {'base': (74, 70, 68), 'light': (86, 82, 79), 'dark': (62, 58, 56)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(26, 24, 24), (38, 35, 34), (52, 48, 46), (68, 63, 60), (86, 80, 76)],
        'stone': [(56, 54, 53), (76, 73, 71), (98, 95, 92), (122, 118, 114)],
        'accent': [(150, 68, 30), (222, 128, 52)],
        'minimap': '#262222',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
    {
        'name': 'grass-overgrown',
        'description': 'Grass plateau over a dirt-and-stone cliff whose south faces are overgrown: vines hang down the rock.',
        'sheet': 'ledges-grass-overgrown',
        'firstgid': 43001,
        'ground': 'grass',
        'edge': 'overgrown',
        'top': {'base': (68, 94, 78), 'light': (86, 114, 93), 'dark': (60, 83, 69)},
        'path': {'base': (69, 59, 46), 'light': (76, 65, 51), 'dark': (58, 50, 39)},
        'earth': [(46, 38, 30), (63, 52, 40), (80, 67, 51), (97, 82, 62), (116, 99, 75)],
        'stone': [(50, 49, 46), (68, 67, 62), (88, 86, 79), (108, 105, 96)],
        'accent': [(54, 88, 56), (96, 134, 78)],
        'minimap': '#4a4636',
        'wood': [(42, 31, 27), (62, 45, 37), (84, 62, 49), (106, 82, 64)],
        'grain': [(96, 82, 62), (122, 104, 79), (156, 138, 108)],
    },
]

# ─────────────────────────────────────────────────────────────────────────────
# Stair pieces, in sheet order — APPEND ONLY (a piece's index is its gid offset in its material's
# block). All walkable (no collider). A piece is a 16x16 grid of colour keys (None = transparent, so
# the ground layer beneath shows): 'O' outline, 't0/t1/t2' top dark/base/light, 'p*' the dirt ground,
# 'e0'..'e4' earth, 's0'..'s3' stone, 'sh' translucent shadow.
# ─────────────────────────────────────────────────────────────────────────────
PIECES = [
    'stair-s-w', 'stair-s-mid', 'stair-s-e',
    'stair-e-n', 'stair-e-mid', 'stair-e-s',
    'stair-w-n', 'stair-w-mid', 'stair-w-s',
    'dirt-stair-s-w', 'dirt-stair-s-mid', 'dirt-stair-s-e',
    'dirt-stair-e-n', 'dirt-stair-e-mid', 'dirt-stair-e-s',
    'dirt-stair-w-n', 'dirt-stair-w-mid', 'dirt-stair-w-s',
    'dirt-stair-s-w-to-dirt', 'dirt-stair-s-mid-to-dirt', 'dirt-stair-s-e-to-dirt',
    # Multi-level: a south stair's lower rows on a stacked cliff, and stairs up to a hole's dirt floor.
    'stair-s-w-cont', 'stair-s-mid-cont', 'stair-s-e-cont',
    'dirt-stair-s-w-cont', 'dirt-stair-s-mid-cont', 'dirt-stair-s-e-cont',
    'stair-s-w-to-floor', 'stair-s-mid-to-floor', 'stair-s-e-to-floor',
    'dirt-stair-s-w-to-floor', 'dirt-stair-s-mid-to-floor', 'dirt-stair-s-e-to-floor',
    # Log stairs: thin logs set into the earth for treads, between rough dirt sides.
    'log-stair-s-w', 'log-stair-s-mid', 'log-stair-s-e',
    'log-stair-e-n', 'log-stair-e-mid', 'log-stair-e-s',
    'log-stair-w-n', 'log-stair-w-mid', 'log-stair-w-s',
    'log-stair-s-w-cont', 'log-stair-s-mid-cont', 'log-stair-s-e-cont',
    'log-stair-s-w-to-floor', 'log-stair-s-mid-to-floor', 'log-stair-s-e-to-floor',
]
assert len(PIECES) <= AUTO_BASE

DESCRIPTIONS = {
    'stair-s-w': 'Stone south stair (descends toward the camera, in the cliff-face row), west column, with its kerb. Walkable.',
    'stair-s-mid': 'Stone south stair, a middle column for stairs wider than two. Walkable.',
    'stair-s-e': 'Stone south stair, east column. Walkable.',
    'stair-e-n': 'Stone east stair (descends east, in the east wall column), north row: kerb, then the stepped cut. Walkable.',
    'stair-e-mid': 'Stone east stair, a middle row. Walkable.',
    'stair-e-s': 'Stone east stair, south row: its kerb. Walkable.',
    'stair-w-n': 'Stone west stair, north row. Walkable.',
    'stair-w-mid': 'Stone west stair, a middle row. Walkable.',
    'stair-w-s': 'Stone west stair, south row. Walkable.',
    'dirt-stair-s-w': "Dirt south stair (rough clods of earth, for the woods and fields) leading up to grass: a ragged fringe of the top's grass hangs over its first step. West column. Walkable.",
    'dirt-stair-s-mid': 'Dirt south stair, a middle column. Walkable.',
    'dirt-stair-s-e': 'Dirt south stair, east column. Walkable.',
    'dirt-stair-e-n': 'Dirt east stair, north row: a rough kerb on a rounded end. Walkable.',
    'dirt-stair-e-mid': 'Dirt east stair, a middle row. Walkable.',
    'dirt-stair-e-s': 'Dirt east stair, south row. Walkable.',
    'dirt-stair-w-n': 'Dirt west stair, north row. Walkable.',
    'dirt-stair-w-mid': 'Dirt west stair, a middle row. Walkable.',
    'dirt-stair-w-s': 'Dirt west stair, south row. Walkable.',
    'dirt-stair-s-w-to-dirt': 'Dirt south stair leading up to a DIRT top (a trail): the dirt ground crumbles over its first step, and its outer columns fray back to grass where the trail\'s own edge tiles end. West column.',
    'dirt-stair-s-mid-to-dirt': 'Dirt south stair leading up to dirt, a middle column.',
    'dirt-stair-s-e-to-dirt': 'Dirt south stair leading up to dirt, east column.',
    'stair-s-w-cont': 'Stone south stair, a LOWER row: steps and kerb, no grass top — under a stair-s-w where it climbs a stacked (multi-level) cliff, one per extra level. West column.',
    'stair-s-mid-cont': 'Stone south stair, a lower row, a middle column.',
    'stair-s-e-cont': 'Stone south stair, a lower row, east column.',
    'dirt-stair-s-w-cont': 'Dirt south stair, a lower row on a stacked cliff. West column.',
    'dirt-stair-s-mid-cont': 'Dirt south stair, a lower row, a middle column.',
    'dirt-stair-s-e-cont': 'Dirt south stair, a lower row, east column.',
    'stair-s-w-to-floor': "Stone south stair leading up to a HOLE's dirt floor (a pit inside a hole): its top in the dirt ground's colours. West column.",
    'stair-s-mid-to-floor': "Stone south stair up to a hole's dirt floor, a middle column.",
    'stair-s-e-to-floor': "Stone south stair up to a hole's dirt floor, east column.",
    'dirt-stair-s-w-to-floor': "Dirt south stair up to a hole's dirt floor. West column.",
    'dirt-stair-s-mid-to-floor': "Dirt south stair up to a hole's dirt floor, a middle column.",
    'dirt-stair-s-e-to-floor': "Dirt south stair up to a hole's dirt floor, east column.",
    'log-stair-s-w': "Log south stair (thin logs set into the earth for treads, between rough dirt sides, a ragged fringe of the top's grass over its first log). West column. Walkable.",
    'log-stair-s-mid': 'Log south stair, a middle column. Walkable.',
    'log-stair-s-e': 'Log south stair, east column. Walkable.',
    'log-stair-e-n': 'Log east stair, north row: a rough dirt end. Walkable.',
    'log-stair-e-mid': 'Log east stair, a middle row. Walkable.',
    'log-stair-e-s': 'Log east stair, south row. Walkable.',
    'log-stair-w-n': 'Log west stair, north row. Walkable.',
    'log-stair-w-mid': 'Log west stair, a middle row. Walkable.',
    'log-stair-w-s': 'Log west stair, south row. Walkable.',
    'log-stair-s-w-cont': 'Log south stair, a lower row on a stacked cliff or a tall vertical one. West column.',
    'log-stair-s-mid-cont': 'Log south stair, a lower row, a middle column.',
    'log-stair-s-e-cont': 'Log south stair, a lower row, east column.',
    'log-stair-s-w-to-floor': "Log south stair up to a hole's dirt floor. West column.",
    'log-stair-s-mid-to-floor': "Log south stair up to a hole's dirt floor, a middle column.",
    'log-stair-s-e-to-floor': "Log south stair up to a hole's dirt floor, east column.",
}


def blank():
    return [[None] * T for _ in range(T)]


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
    # A dirt stair whose steps are logs: its sides, ends and fringe are the dirt stair's.
    'log': {'step': ['e3', 'w3', 'w1', 'e0'], 'kerb': ['e2', 'e1'], 'cut': 'e0', 'rough': True, 'logs': True},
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
        if STAIR_STYLES[style].get('logs'):
            # A step: a tread of packed earth, then the thin log that holds it, lit along its top,
            # its bark cracked here and there, then its shadow on the next tread. The marks are a hash
            # of the position, 16-periodic, so the logs tile.
            for a in range(T):
                for j in range(4):
                    along(a, start + j, tones[j])
                if crumb(a, k, seed + 3) < 0.25:
                    along(a, start, 'e2' if crumb(a, k, seed + 4) < 0.6 else 'e4')
                if crumb(a, k, seed + 1) < 0.18:
                    along(a, start + 1, 'w2')
                if crumb(a, k, seed) < 0.2:
                    along(a, start + 2, 'w0' if crumb(a, k, seed + 2) < 0.4 else 'w2')
            continue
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
# Another edge style's (`heightfield.EDGES`): a crumbling lip, or a smooth sagging one.
STAIR_FRAYS = {
    'fray': STAIR_FRAY, 'overgrown': STAIR_FRAY, 'drift': STAIR_FRAY,
    'rough': [1, 1, 2, 1, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 2, 1], 'cinder': [1, 1, 2, 1, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 2, 1],
    'angular': [1, 1, 1, 1, 2, 2, 2, 2, 1, 1, 1, 1, 2, 2, 2, 1], 'slumped': [1, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 2, 2, 2, 2, 1],
}


def fray(g, top, edge='fray'):
    """
    Hang the top's edge over a dirt stair: `top` 't' (grass) or 'p' (the dirt ground). Its tips catch
    the light, and a line of shadow lies under them on the step.
    """
    for u in range(T):
        h = STAIR_FRAYS[edge][u]
        for v in range(3, 3 + h):
            g[v][u] = f'{top}1' if v < 2 + h else f'{top}2'
        g[3 + h][u] = 'e0'


# A to-dirt stair's outer columns. The trail leading onto the stair ends at the stair's outer edges,
# drawn there by the dirt ground sheet's own W/E edge tiles, so the stair's dirt top must stop exactly
# where theirs does: per row, how many px of grass the top keeps at its outer edge, read from those
# tiles (their opaque pixels) rather than copied, so the two can never drift apart.
DIRT_SHEET = ground_sheet('dirt')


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


def stair_s(col, style='stone', top='t', trail=True, edge='fray'):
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
        log_ends(g, c, style, 4, 3)
    if STAIR_STYLES[style]['rough']:
        fray(g, top, edge)
    if top == 'p' and trail and col in ('w', 'e'):
        trail_edge(g, col)
    return g


def stair_s_cont(col, style='stone'):
    """
    A south stair's LOWER row, for a stair climbing a stacked cliff (one per level past the first):
    steps the whole height and the kerb full length, no grass top — it continues the row above.
    """
    g = blank()

    def at(u, v, k):
        g[v][u] = k
    rough_steps(g, style, at, 0, 4, seed=13)
    for u in range(T):
        g[T - 1][u] = 'O'
    if col in ('w', 'e'):
        kerb = STAIR_STYLES[style]['kerb']
        c = (lambda i: i) if col == 'w' else (lambda i: T - 1 - i)
        rough = STAIR_STYLES[style]['rough']
        for v in range(T):
            g[v][c(0)] = 'O'
            g[v][c(1)] = kerb[0] if v < 15 else 'O'
            g[v][c(2)] = kerb[1] if v < 15 else 'O'
            if not rough:
                g[v][c(3)] = 'O'
            elif crumb(v, 0, 2) < 0.3 and v < 15:
                g[v][c(2)] = 'e0'
        log_ends(g, c, style, 0, 4)
    return g


def log_ends(g, c, style, first, count):
    """A log stair's outer column: each log's sawn end, its pale rings, where it runs into the dirt side."""
    if not STAIR_STYLES[style].get('logs'):
        return
    for k in range(count):
        start = first + 4 * k
        for j, tone in ((1, 'g2'), (2, 'g1')):
            g[start + j][c(3)] = tone
        g[start + 2][c(4)] = 'g0'


KERB = 4   # a stair's kerb: outline, two tones, an inner line — the south stair's sides, a side stair's ends


def stair_side(facing, row, style='stone'):
    """
    A side stair's cell. Like the south stair's sides, its north and south ends carry a kerb, so the
    stair reads as a built thing against the rock either side; inside the north kerb, each lower step
    shows one more px of the cut it is sunk into. A dirt stair's kerb is rough earth and follows its
    rounded ends.
    """
    g = blank()
    col = (lambda i: i) if facing == 'e' else (lambda i: T - 1 - i)
    st = STAIR_STYLES[style]
    rough = st['rough']

    def at(v, i, k):
        g[v][col(i)] = k
    rough_steps(g, style, at, 0, 4, seed={'n': 3, 'mid': 5, 's': 7}[row])

    def kerb(rows, i):
        # rows: the kerb's rows from its OUTER edge inward.
        u = col(i)
        for n_, v in enumerate(rows):
            if not 0 <= v < T:
                continue
            if n_ == 0:
                g[v][u] = 'O'
            elif n_ == 3:
                g[v][u] = 'O' if not rough else ('e0' if crumb(i, v, 4) < 0.5 else st['kerb'][1])
            else:
                k = st['kerb'][n_ - 1]
                g[v][u] = 'e0' if rough and crumb(i, v, 2) < 0.25 else k

    for i in range(T):
        u = col(i)
        inset = end_inset(i) if rough else 0
        if row == 'n':
            for v in range(inset):
                g[v][u] = None
            if rough and inset > 0:
                g[inset - 1][u] = 't2'
            kerb([inset + n_ for n_ in range(KERB)], i)
            depth = round(i // 4 * 1.5) if rough else i // 4
            first = inset + KERB
            for v in range(first, first + depth):
                g[v][u] = st['cut'] if not rough else ('e2' if v == first else 'e0')
            if depth:
                g[first + depth][u] = 'O'
        if row == 's':
            for v in range(T - inset, T):
                g[v][u] = None
            kerb([T - 1 - inset - n_ for n_ in range(KERB)], i)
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


def draw(name, edge='fray'):
    part = name.split('-')[2 if name.startswith('stair-') else 3]
    style = 'dirt' if name.startswith('dirt-') else 'log' if name.startswith('log-') else 'stone'
    if name.endswith('-cont'):
        return stair_s_cont(part, style)
    if name.endswith('-to-floor'):
        return stair_s(part, style, top='p', trail=False, edge=edge)
    if name.startswith('stair-s-'):
        return stair_s(name.split('-')[-1])
    if name.startswith('dirt-stair-s-') and name.endswith('-to-dirt'):
        return stair_s(name.split('-')[3], 'dirt', top='p', edge=edge)
    if name.startswith('dirt-stair-s-'):
        return stair_s(name.split('-')[-1], 'dirt', edge=edge)
    if name.startswith('dirt-stair-'):
        return stair_side(name[11], name.split('-')[-1], 'dirt')
    if name.startswith('log-stair-s-'):
        return stair_s(name.split('-')[-1], 'log', edge=edge)
    if name.startswith('log-stair-'):
        return stair_side(name[10], name.split('-')[-1], 'log')
    if name.startswith('stair-e-') or name.startswith('stair-w-'):
        return stair_side(name[6], name.split('-')[-1])
    raise ValueError(name)


SHADOW = (24, 22, 20, 110)   # the face's cast shadow, translucent over whatever ground lies there


def colour(material, key):
    if key == 'O':
        return OUTLINE
    if key == 'sh':
        return SHADOW[:3]
    ramp = {'t': None, 'p': None, 'e': material['earth'], 's': material['stone'], 'w': material.get('wood'),
            'g': material.get('grain'), 'a': material.get('accent')}[key[0]]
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
# Edge pieces: enumerated, named, slotted
# ─────────────────────────────────────────────────────────────────────────────

def as_grid(flat):
    return [list(flat[v * T:(v + 1) * T]) for v in range(T)]


def plain_keys():
    """
    The keys of the four plain pieces stairs sit on — the middle of a long straight north, west and
    east wall and south face — read off a big rectangle, so they are whatever the renderer draws there.
    """
    R = outline.rect(0, 0, 11, 7)
    return {'lip-n': outline.cell_key(R, 6, 0), 'lip-w': outline.cell_key(R, 0, 4),
            'lip-e': outline.cell_key(R, 11, 4), 'face-s': outline.cell_key(R, 6, 8)}


RETIRED = ((None,) * (T * T), ())   # a retired slot's content: blank, no collider
# A CARRIED cliff slot's content: the enumeration no longer reproduces its keys, so its tile (pixels, collider,
# facing) is copied from the shipped sheet, never re-rendered (`slot_cliffs`, `old_cliff_tile`).
CARRIED = (('carried',) * (T * T), ())
CARRY = [n for a in sys.argv if a.startswith('--carry=') for n in a.split('=', 1)[1].split(',')]   # slots to mark carried


def slot_edges(pieces, level_pieces, names_by_key, write_lock, empty=frozenset()):
    """
    Group edge keys — single-level `keys` (ints) and `levelKeys` (strings) alike, by what they draw —
    into sheet slots, keeping every slot `pieces.lock.json` already holds (so gids stay put) and
    appending new ones. A slot whose keys all draw nothing now is RETIRED: kept, blank, keyless, so
    a map that still holds its gid draws nothing there. Returns [(name, keys, levelKeys, (pixels, boxes))].
    """
    lock = json.loads(LOCK.read_text()) if LOCK.exists() else []
    by_content = {}
    for key, entry in pieces.items():
        by_content.setdefault(entry, ([], []))[0].append(key)
    for key, entry in level_pieces.items():
        by_content.setdefault(entry, ([], []))[1].append(key)
    slots = []
    placed, placed_lv = set(), set()
    canonical = {n: k for k, n in names_by_key.items()}
    for item in lock:
        keys = [k for k in item['keys'] if k in pieces]
        lkeys = [k for k in item.get('levelKeys', []) if k in level_pieces]
        if not keys and not lkeys and (item.get('retired') or (item['keys'] + item.get('levelKeys', []))) \
                and all(k in empty for k in item['keys'] + item.get('levelKeys', [])):
            slots.append([item['name'], set(), set(), RETIRED])
            continue
        if not keys and not lkeys:
            if '--ship' in sys.argv:
                raise SystemExit(f'lock slot {item["name"]} lost all its keys: the shape family no longer draws it')
            continue   # a quick run (few shapes) may not reach every slot
        # The art may have changed since the lock was written, splitting a slot's keys: the slot keeps
        # the keys that still draw alike — a named piece the ones its canonical key draws, any other the
        # most — and the rest are re-homed below by what they draw now. Gids never move.
        groups = {}
        for k in keys:
            groups.setdefault(pieces[k], ([], []))[0].append(k)
        for k in lkeys:
            groups.setdefault(level_pieces[k], ([], []))[1].append(k)
        if item['name'] in canonical and canonical[item['name']] in pieces:
            content = pieces[canonical[item['name']]]
        else:
            content = max(groups, key=lambda c: len(groups[c][0]) + len(groups[c][1]))
        keep, keep_lv = groups[content]
        slots.append([item['name'], set(keep), set(keep_lv), content])
        placed.update(keep)
        placed_lv.update(keep_lv)
    def order(kv):
        ints, strs = kv[1]
        return (0, min(ints)) if ints else (1, min(strs))
    for content, (ints, strs) in sorted(by_content.items(), key=order):
        new = [k for k in ints if k not in placed]
        new_lv = [k for k in strs if k not in placed_lv]
        if not new and not new_lv:
            continue
        home = next((sl for sl in slots if sl[3] == content), None)
        if home is None:
            name = next((names_by_key[k] for k in ints if k in names_by_key), None)
            if name is None:
                # Numbered past every name the lock holds, so a quick run (which skips lock slots it
                # never draws) can't hand out a name a skipped slot already has.
                taken = {item['name'] for item in lock} | {sl[0] for sl in slots}
                n = len(slots)
                while f'edge-{n:03d}' in taken:
                    n += 1
                name = f'edge-{n:03d}'
            home = [name, set(), set(), content]
            slots.append(home)
        home[1].update(new)
        home[2].update(new_lv)
        placed.update(new)
        placed_lv.update(new_lv)
    kept = {sl[0]: (sl[1], sl[2]) for sl in slots}
    for item in lock:
        for field, i, table in (('keys', 0, pieces), ('levelKeys', 1, level_pieces)):
            moved = [k for k in item.get(field, []) if k in table and item['name'] in kept and k not in kept[item['name']][i]]
            if moved and '--ship' in sys.argv:
                raise SystemExit(f'edge slot {item["name"]}: {len(moved)} locked keys would move to another gid (e.g. {moved[0]!r}): the art of a locked key changed')
    if write_lock:   # only a shipped sheet moves the lock: a preview or quick run never touches it
        LOCK.write_text(json.dumps([{'name': n, 'keys': sorted(k), 'levelKeys': sorted(lk), **({'retired': True} if c is RETIRED else {})}
                                    for n, k, lk, c in slots], indent=0) + '\n')
    return [(n, sorted(k), sorted(lk), c) for n, k, lk, c in slots]


def slot_cliffs(cliff_pieces, write_lock, empty=frozenset(), variants=None):
    """
    `slot_edges` for the cliff pieces (keyed by `cliffKeys`) in their own block and lock: every slot
    `cliff-pieces.lock.json` holds is kept (a split slot keeps its majority, an empty one is retired),
    new content gets new slots. Returns [(name, cliffKeys, (pixels, boxes))]. `variants` {key: what the other edge styles draw
    for it}: two keys that draw alike in the fray style but not in another style cannot share a slot (the styles swap by slot).
    """
    ident = lambda k: (cliff_pieces[k], variants.get(k) if variants else None)
    lock = json.loads(CLIFF_LOCK.read_text()) if CLIFF_LOCK.exists() else []
    slots, placed = [], set()
    for item in lock:
        keys = [k for k in item['cliffKeys'] if k in cliff_pieces]
        if item.get('carried') or (not keys and item['name'] in CARRY and not all(k in empty for k in item['cliffKeys'])):
            if keys:
                raise SystemExit(f'carried cliff slot {item["name"]} is drawn by the enumeration now: drop its "carried" mark by hand')
            slots.append([item['name'], set(item['cliffKeys']), CARRIED, None])
            placed.update(item['cliffKeys'])
            continue
        if not keys and all(k in empty for k in item['cliffKeys']):
            slots.append([item['name'], set(), RETIRED, None])
            continue
        if not keys:
            if '--ship' in sys.argv:
                raise SystemExit(f'cliff lock slot {item["name"]} lost all its keys: the cliff family no longer draws it')
            continue
        groups = {}
        for k in keys:
            groups.setdefault(ident(k), []).append(k)
        content = max(groups, key=lambda c: len(groups[c]))
        # Keys the enumeration no longer reaches (not drawn, not empty) stay in their slot: a locked key is never dropped.
        stale = {k for k in item['cliffKeys'] if k not in cliff_pieces and k not in empty}
        slots.append([item['name'], set(groups[content]) | stale, content[0], content])
        placed.update(groups[content])
        placed.update(stale)
    by_content = {}
    for key in cliff_pieces:
        by_content.setdefault(ident(key), []).append(key)
    taken = {item['name'] for item in lock}
    for content, keys in sorted(by_content.items(), key=lambda kv: min(kv[1])):
        new = [k for k in keys if k not in placed]
        if not new:
            continue
        home = next((sl for sl in slots if sl[3] == content), None)
        if home is None:
            n = len(slots)
            while f'cliff-{n:03d}' in taken | {sl[0] for sl in slots}:
                n += 1
            home = [f'cliff-{n:03d}', set(), content[0], content]
            slots.append(home)
        home[1].update(new)
        placed.update(new)
    kept = {sl[0]: sl[1] for sl in slots}
    for item in lock:
        moved = [k for k in item['cliffKeys'] if item['name'] in kept and k in cliff_pieces and k not in kept[item['name']]]
        if moved and '--ship' in sys.argv:
            raise SystemExit(f'cliff slot {item["name"]}: {len(moved)} locked keys would move to another gid (e.g. {moved[0]!r}): the art of a locked key changed')
    if write_lock:
        CLIFF_LOCK.write_text(json.dumps([{'name': n, 'cliffKeys': sorted(k), **({'retired': True} if c is RETIRED else {}), **({'carried': True} if c is CARRIED else {})}
                                          for n, k, c, _ in slots], indent=0) + '\n')
    return [(n, sorted(k), c) for n, k, c, _ in slots]


def restyle(edges, cliff_edges, drawn):
    """
    The slots of `slot_edges` / `slot_cliffs` with the pixels another edge style draws (`drawn`, that
    style's enumeration, `enumerate_styles`): the same names, keys and colliders, so a material swaps in piece for
    piece; a slot that style draws as nothing is blank. Fails if the style splits a slot.
    """
    pieces, empty, level_pieces, level_empty, cliff_pieces, cliff_empty = drawn

    def pixels(name, keys, table, none):
        got = set()
        for k in keys:
            t, e = (table, none) if isinstance(k, int) or table is cliff_pieces else (level_pieces, level_empty)
            if table is cliff_pieces and k not in t and k not in e:
                continue   # a locked cliff key the enumeration no longer reaches (`slot_cliffs`)
            assert k in t or k in e, f'key {k} of slot {name} drawn in one edge style only'
            got.add(t[k][0] if k in t else RETIRED[0])
        if len(got) > 1:
            raise SystemExit(f'slot {name} draws two ways in another edge style: its key is not enough')
        return got.pop() if got else RETIRED[0]

    out = [(n, k, lk, c if c is RETIRED else (pixels(n, k + lk, pieces, empty), c[1])) for n, k, lk, c in edges]
    cliffs = [(n, k, c if c is RETIRED or c is CARRIED else (pixels(n, k, cliff_pieces, cliff_empty), c[1])) for n, k, c in cliff_edges]
    return out, cliffs


EDGE_DESCRIPTIONS = {
    'lip-n': 'Plateau top, north edge: the thin lip behind the brow. Solid to its foot.',
    'lip-w': 'Plateau top, west wall: a column of rock. Solid across the rock.',
    'lip-e': 'Plateau top, east wall: a column of rock. Solid across the rock.',
    'face-s': 'Cliff face, the row south of the plateau top: a row of boulders under the grass brow. Solid to the foot.',
}


# ─────────────────────────────────────────────────────────────────────────────
# Sheet
# ─────────────────────────────────────────────────────────────────────────────

def solid_json(boxes):
    if not boxes:
        return False
    out = [{'x': x, 'y': y, 'width': w, 'height': h} for x, y, w, h in boxes]
    return out[0] if len(out) == 1 else out


def sheets_of_materials():
    """Sheet name -> (firstgid, its materials in order): `ledges` and any material's own sheet."""
    out = {}
    for material in MATERIALS:
        name = material.get('sheet', SHEET_NAME)
        out.setdefault(name, (material.get('firstgid', FIRSTGID), []))[1].append(material)
    return out


def build_sheet(styled, empty, level_empty, cliff_empty):
    """`styled`: edge style -> (edge slots, cliff slots), the same slots drawn in that style (`restyle`)."""
    entries, cliff_entries = {}, {}
    for edge, (edges, cliff_edges) in styled.items():
        entries[edge] = [(i, name, draw(name, edge), [], None, None) for i, name in enumerate(PIECES)]
        entries[edge] += [(AUTO_BASE + j, name, as_grid(pixels), [list(b) for b in boxes], keys, lkeys)
                          for j, (name, keys, lkeys, (pixels, boxes)) in enumerate(edges)]
        assert AUTO_BASE + len(edges) <= BLOCK, f'{len(edges)} edge pieces overflow the {BLOCK}-tile block'
        cliff_entries[edge] = [(CLIFF_BASE + j, name, None if pixels is CARRIED[0] else as_grid(pixels), [list(b) for b in boxes], ckeys)
                               for j, (name, ckeys, (pixels, boxes)) in enumerate(cliff_edges)]
        assert CLIFF_BASE + len(cliff_edges) <= BLOCK, f'{len(cliff_edges)} cliff pieces overflow the {BLOCK}-tile block'
    sheets = []
    images_by_material = {}
    gids = {}
    for sheet_name, (firstgid, materials) in sheets_of_materials().items():
        sheet, data = build_one_sheet(sheet_name, firstgid, materials, entries, cliff_entries, images_by_material)
        sheets.append((sheet_name, sheet, data))
        gids.update({material['name']: {'sheet': sheet_name, 'edgeGid': firstgid + m * BLOCK, 'cliffGid': firstgid + (len(materials) + m) * BLOCK}
                     for m, material in enumerate(materials)})
    keydata = {
        'description': (
            "How the map generator finds the ledge sheets' pieces. Every material has the same pieces in the same slots: a "
            "piece's gid is its material's `edgeGid` (`pieces`, `stairs`) or `cliffGid` (`cliffPieces`) plus its `index`. "
            "An edge piece's `keys`: the 25-bit mask of the 5x5 cells round a cell (bit i = cell (x - 2 + i % 5, y - 2 + i // 5) "
            "is plateau top); its `levelKeys`, for multi-level ground: the same window as 25 letters, each cell's level counted "
            "from the window's lowest, upper case for grass, lower case for a hole's dirt floor. A cliff piece's `cliffKeys`, "
            "for cells near a vertical cliff: a window `cliffWindow.width` cells wide, from `cliffWindow.up` rows above to "
            "`cliffWindow.down` below, as level letters, ':', then per cell '.' (no cliff), 'c' (a cliff) or 'b' (a cliff whose "
            "face has the bump at its foot). Place the piece whose keys hold the cell's key; `emptyKeys` / `emptyLevelKeys` / "
            "`emptyCliffKeys` are cells that draw nothing; any other key is a shape the sheets cannot draw. `stairs` are found "
            "by name. Generated with the sheets; never edit."
        ),
        'keyWindow': 2 * outline.KEY_R + 1,
        'cliffWindow': {'width': 2 * outline.KEY_R + 1, 'up': outline.CLIFF_UP, 'down': outline.KEY_R},
        'materials': gids,
        'stairs': {name: i for i, name in enumerate(PIECES)},
        'pieces': [{'name': name, 'index': i, 'keys': keys, 'levelKeys': lkeys}
                   for i, name, _, _, keys, lkeys in entries['fray'] if keys is not None],
        'cliffPieces': [{'name': name, 'index': i, 'cliffKeys': ckeys} for i, name, _, _, ckeys in cliff_entries['fray']],
        'emptyKeys': sorted(empty),
        'emptyLevelKeys': sorted(level_empty),
        'emptyCliffKeys': sorted(cliff_empty),
    }
    return sheets, keydata, images_by_material


_OLD_SHEETS = {}


def old_cliff_tile(sheet_name, material, name):
    """A cliff tile of the SHIPPED sheet: (its image, its JSON entry), for a carried slot."""
    if sheet_name not in _OLD_SHEETS:
        _OLD_SHEETS[sheet_name] = (Image.open(LEDGES / f'{sheet_name}.png').convert('RGBA'),
                                   json.loads((LEDGES / f'{sheet_name}.json').read_text()))
    png, data = _OLD_SHEETS[sheet_name]
    for tile in data['objects'][f'{material}-cliffs']['tiles'].values():
        if tile['name'] == name:
            x, y = tile['position']['x'], tile['position']['y']
            return png.crop((x, y, x + T, y + T)), tile
    raise SystemExit(f'carried cliff slot {name} is not in the shipped {sheet_name} sheet ({material})')


def shipped_facing(sheet_name, material, name, ckeys):
    """A cliff slot's `bulletOutward`: the SHIPPED tile's if the slot is already in the shipped sheet (more keys joining a slot never turn
    a tile that is out in the world), else read from its keys (`bullet_outward`)."""
    try:
        old = old_cliff_tile(sheet_name, material, name)[1]
        return old.get('bulletOutward')
    except SystemExit:
        return bullet_outward.ledge_cliff_facing(ckeys) if ckeys else None


def build_one_sheet(sheet_name, firstgid, materials, entries, cliff_entries, images_by_material):
    rows = math.ceil(2 * len(materials) * BLOCK / COLUMNS)
    assert rows * COLUMNS <= MAX_TILES
    sheet = Image.new('RGBA', (COLUMNS * T, rows * T), (0, 0, 0, 0))
    objects = {}
    for m, material in enumerate(materials):
        tiles = {}
        images = {}
        edge = material.get('edge', 'fray')
        for i, name, grid, boxes, keys, lkeys in entries[edge]:
            index = m * BLOCK + i
            col, row = index % COLUMNS, index // COLUMNS
            im = render(material, grid)
            images[name] = im
            sheet.paste(im, (col * T, row * T))
            tile = {
                'name': name,
                'gid': firstgid + index,
                'position': {'x': col * T, 'y': row * T},
                'size': {'x': T, 'y': T},
                'solid': solid_json(boxes),
            }
            # Only the hand pieces and the named plain ones carry a description: the hundreds of edge
            # pieces are explained once, by the sheet's own, and this file is bundled into the game.
            described = DESCRIPTIONS.get(name) or EDGE_DESCRIPTIONS.get(name)
            if described:
                tile['description'] = described
            if boxes:
                tile['minimapColor'] = material['minimap']
            tiles[f'{sheet_name}-{col}-{row}'] = tile
        objects[material['name']] = {
            'description': material['description'],
            'position': {'x': 0, 'y': m * BLOCK // COLUMNS},
            'size': {'x': COLUMNS, 'y': BLOCK // COLUMNS},
            # A bullet flies over a ledge's edge, but not its cliffs (below).
            'bulletCanPenetrate': True,
            'tiles': tiles,
        }
        # The material's cliff pieces, in their own block.
        tiles = {}
        for i, name, grid, boxes, ckeys in cliff_entries[edge]:
            facing = shipped_facing(sheet_name, material['name'], name, ckeys)
            index = (len(materials) + m) * BLOCK + i
            col, row = index % COLUMNS, index // COLUMNS
            if grid is None:   # a carried slot: its shipped tile, as it is
                im, old = old_cliff_tile(sheet_name, material['name'], name)
                images[name] = im
                sheet.paste(im, (col * T, row * T))
                tiles[f'{sheet_name}-{col}-{row}'] = {**old, 'gid': firstgid + index, 'position': {'x': col * T, 'y': row * T}}
                continue
            im = render(material, grid)
            images[name] = im
            sheet.paste(im, (col * T, row * T))
            tiles[f'{sheet_name}-{col}-{row}'] = {
                'name': name,
                'gid': firstgid + index,
                'position': {'x': col * T, 'y': row * T},
                'size': {'x': T, 'y': T},
                'solid': solid_json(boxes),
                **({'minimapColor': material['minimap']} if boxes else {}),
                # Which way the cliff faces: a bullet passes it only heading that way (see bullet_outward.py).
                **({'bulletOutward': facing} if boxes and facing else {}),
            }
        objects[f"{material['name']}-cliffs"] = {
            'description': f"{material['description']} Its vertical cliffs: sheer walls one to three rows tall, found by key like the other edge pieces.",
            'position': {'x': 0, 'y': (len(materials) + m) * BLOCK // COLUMNS},
            'size': {'x': COLUMNS, 'y': BLOCK // COLUMNS},
            'tiles': tiles,
        }
        images_by_material[material['name']] = images
    data = {
        'name': sheet_name,
        'description': (
            'Ledges and stairs: the height illusion — plateaus one to three levels high, vertical cliffs, and holes. '
            f'One object per edge material, each a block of {BLOCK} tiles in the same order, then one per material for '
            f'its cliff pieces, a block of {BLOCK} each. EDGE pieces are found by the '
            "key of the cell they stand in, kept OUT of this file (it is bundled into the game, which never reads "
            "keys) in the ledge generator's keys file beside it; STAIR pieces are found by name and replace the "
            'edge piece of every cell they cover. Every collider runs from the top of its cell, so no ledge tile '
            'depth-sorts, except a north edge, which a player behind it walks behind. Generated by '
            '.claude/tools/art/world/terrain/ledges/outdoor (`python3 generate-ledge-tiles.py --ship`) — edit its palettes and model '
            'and rebuild, never this PNG.'
        ),
        'image': f'/art/world/shared/cliffs-ledges/{sheet_name}.png',
        'tileWidth': T,
        'tileHeight': T,
        'size': {'x': COLUMNS, 'y': rows},
        'firstgid': firstgid,
        'objects': objects,
    }
    return sheet, data


# ─────────────────────────────────────────────────────────────────────────────
# Test patch: looked up by key exactly as the map generator does, then stairs laid over it.
# ─────────────────────────────────────────────────────────────────────────────

STAIR_ON = {'s': 'face-s', 'e': 'lip-e', 'w': 'lip-w'}


def classify(R, stairs, by_key, empty):
    """
    Cell -> piece name for plateau mask R and `stairs` [(shape mask, facing, length, style)]: edge
    pieces by key, then each stair on the middle of the longest straight run of its facing with a
    plain cell either side. Raises on a key the sheet has no piece for.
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
            if place_stair(out, facing, cells, style):
                break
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
    """Lay one stair over `out` if its cells and one cell either side are the plain run; returns whether it did."""
    want = STAIR_ON[facing]
    (x0, y0), (x1, y1) = cells[0], cells[-1]
    ends = [(x0 - 1, y0), (x1 + 1, y1)] if facing == 's' else [(x0, y0 - 1), (x1, y1 + 1)]
    if any(out.get(c) != want for c in list(cells) + ends):
        return False
    kind = 'dirt-stair' if style in ('dirt', 'dirt-to-dirt') else 'stair'
    suffix = '-to-dirt' if style == 'dirt-to-dirt' else ''
    for i, c in enumerate(cells):
        if facing == 's':
            part = 'w' if i == 0 else 'e' if i == len(cells) - 1 else 'mid'
        else:
            part = 'n' if i == 0 else 's' if i == len(cells) - 1 else 'mid'
        out[c] = f'{kind}-{facing}-{part}{suffix}'
    return True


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
    stairs += [(1, 'w', 3, None), (1, 'e', 3, 'dirt'), (1, 's', 3, 'dirt')]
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
    stairs += [(6, 'e', 2, 'dirt'), (6, 's', 3, None), (6, 'w', 2, None)]
    R = set().union(*shapes)
    return W, H, R, shapes, [(shapes[i], f, n, st) for i, f, n, st in stairs]


def compose(images, W, H, R, stairs, by_key, empty, ground=GRASS_SHEET):
    pieces = classify(R, stairs, by_key, empty)
    grass = Image.open(ground).convert('RGBA')
    centre = grass.crop((T, T, 2 * T, 2 * T))
    variants = [grass.crop((i * T, 3 * T, (i + 1) * T, 4 * T)) for i in range(4)]
    im = Image.new('RGBA', (W * T, H * T))
    rng = random.Random(4)
    for y in range(H):
        for x in range(W):
            r = rng.random()
            im.paste(variants[int(r * 40) % 4] if r < 0.1 else centre, (x * T, y * T))
    # Preview only: a dirt trail on the plateau leading to the to-dirt stair, from the dirt ground sheet.
    dirt = Image.open(DIRT_SHEET).convert('RGBA')
    piece = lambda c, r: dirt.crop((c * T, r * T, (c + 1) * T, (r + 1) * T))
    for (x, y), name in [(c, n) for c, n in pieces.items() if n.endswith('-to-dirt')]:
        part = name.split('-')[3]
        for yy in range(y - 4, y):
            col = 0 if part == 'w' else 2 if part == 'e' else 1
            row = 0 if yy == y - 4 else 1
            im.alpha_composite(piece(col, row), (x * T, yy * T))
    for (x, y), name in pieces.items():
        im.alpha_composite(images[name], (x * T, y * T))
    return im, pieces


def level_scene():
    """
    The multi-level test patch: a three-level hill (terraces, a stacked two-row cliff, a level on top)
    and a hole two levels deep — with stairs of several widths, one climbing the stacked cliff.
    Stairs: (cells, facing, rows, style); a south stair's extra rows are its continuation pieces.
    """
    W, H = 50, 24
    levels = {}

    def fill(x0, y0, x1, y1, lv):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                levels[(x, y)] = lv
    fill(3, 3, 26, 16, 1)
    fill(5, 4, 13, 12, 2)
    fill(14, 4, 22, 15, 2)          # runs on to level 1's last row: a stacked two-row cliff below it
    fill(8, 5, 13, 8, 3)
    fill(31, 4, 45, 15, -1)
    fill(35, 8, 41, 12, -2)
    stairs = [
        ([(6, 17), (7, 17)], 's', 1, 'stone'),
        ([(17, 16), (18, 16), (19, 16)], 's', 2, 'stone'),
        ([(10, 9), (11, 9)], 's', 1, 'dirt'),
        ([(3, 9), (3, 10)], 'w', 1, 'stone'),
        ([(22, 7), (22, 8), (22, 9)], 'e', 1, 'stone'),
        ([(36, 4), (37, 4), (38, 4), (39, 4)], 's', 1, 'stone'),
        ([(37, 8), (38, 8)], 's', 1, 'stone'),
    ]
    return W, H, levels, stairs


STAIR_KIND = {'stone': 'stair', 'dirt': 'dirt-stair', 'log': 'log-stair'}   # a stair style's piece names


def log_scene():
    """
    The log stair test patch, as `level_scene`: a hill two levels high with a stacked cliff, a hole
    with a pit in it, and log stairs of every kind — south up one level and up the stacked cliff, east
    and west, and up to the hole's floor.
    """
    W, H = 42, 18
    levels = {}

    def fill(x0, y0, x1, y1, lv):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                levels[(x, y)] = lv
    fill(3, 3, 22, 13, 1)
    fill(14, 4, 20, 12, 2)
    fill(27, 3, 38, 12, -1)
    fill(30, 7, 35, 10, -2)
    stairs = [
        ([(6, 14), (7, 14)], 's', 1, 'log'),
        ([(16, 13), (17, 13), (18, 13)], 's', 2, 'log'),
        ([(3, 6), (3, 7), (3, 8)], 'w', 1, 'log'),
        ([(22, 6), (22, 7), (22, 8)], 'e', 1, 'log'),
        ([(31, 7), (32, 7), (33, 7)], 's', 1, 'log'),
    ]
    return W, H, levels, stairs


def compose_levels(images, W, H, levels, stairs, by_level_key, level_empty, ground=GRASS_SHEET):
    """The level scene from the sheet, by level key (the floor of a hole painted with the dirt ground)."""
    grass = Image.open(ground).convert('RGBA')
    dirt = Image.open(DIRT_SHEET).convert('RGBA')
    im = Image.new('RGBA', (W * T, H * T))
    for y in range(H):
        for x in range(W):
            src = dirt if levels.get((x, y), 0) < 0 else grass
            im.paste(src.crop((T, T, 2 * T, 2 * T)), (x * T, y * T))
    out = {}
    for c in outline.level_keyed_cells(levels):
        k = outline.level_key(levels, *c)
        if k in by_level_key:
            out[c] = by_level_key[k]
        elif k not in level_empty:
            raise ValueError(f'no piece for level cell {c} (key {k})')
    for cells, facing, rows, style in stairs:
        kind = STAIR_KIND[style]
        for i, (x, y) in enumerate(cells):
            if facing == 's':
                part = 'w' if i == 0 else 'e' if i == len(cells) - 1 else 'mid'
                floor = '-to-floor' if levels.get((x, y - 1), 0) < 0 else ''
                out[(x, y)] = f'{kind}-s-{part}{floor}'
                for r in range(1, rows):
                    out[(x, y + r)] = f'{kind}-s-{part}-cont'
            else:
                part = 'n' if i == 0 else 's' if i == len(cells) - 1 else 'mid'
                out[(x, y)] = f'{kind}-{facing}-{part}'
    for (x, y), name in out.items():
        if 0 <= x < W and 0 <= y < H:
            im.alpha_composite(images[name], (x * T, y * T))
    return im, out


def cliff_scene():
    """
    The cliff test patch: cliffs 1-3 rows tall with and without the bump, stepped and notched (convex
    and concave corners, a meandering north edge); a cliff on a slope hill, a slope terrace on a cliff,
    a slope plateau beside a cliff; and stairs — south ones climbing every height, side ones on a
    one-row cliff. Each placement is its own (levels, cliffs) map, spaced so no key window sees two.
    """
    W, H = 76, 47
    maps = []

    def cliff(cells, n, bump, base=None, terrace=None):
        levels = dict(base or {})
        for c in cells:
            levels[c] = (1 if base else 0) + n
        for c in terrace or ():
            levels[c] = (1 if base else 0) + n + 1
        maps.append((levels, {c: bump for c in cells}))

    def cut(R, corner, size, box, tread=None):
        outline.stair_cut(R, corner, size, *box, tread=tread)
        return R
    # Row 1: every height, with and without the bump, stepped south and north edges.
    for i, (n, bump) in enumerate([(1, False), (2, False), (2, True), (3, False), (3, True)]):
        box = (2 + i * 15, 2, 11 + i * 15, 6)
        R = cut(cut(rect(*box), 'se', 1, box, tread=3), 'nw', 1, box)
        if i % 2:
            R = cut(R, 'sw', 1, box, tread=2)
        cliff(R, n, bump)
    # Row 2: a cliff on a slope hill; a slope terrace on a cliff; side stairs on a one-row cliff; a
    # three-row cliff with two stairs.
    cliff(rect(4, 15, 11, 20), 2, False, base={c: 1 for c in rect(2, 14, 17, 26)})
    cliff(rect(22, 14, 35, 21), 2, True, terrace=rect(24, 15, 30, 18))
    cliff(rect(40, 14, 52, 20), 1, False)
    cliff(rect(57, 14, 70, 20), 3, False)
    # Row 3: a slope plateau beside a cliff; a notched L; a meandering ridge.
    maps.append(({c: 1 for c in rect(2, 35, 10, 40)}, {}))
    cliff(rect(14, 35, 22, 40), 2, True)
    L = (rect(27, 34, 44, 38) | rect(27, 39, 33, 41)) - rect(35, 34, 38, 35)
    cliff(L, 2, False)
    cliff(rect(49, 35, 54, 39) | rect(53, 34, 60, 38) | rect(59, 36, 66, 40), 1, False)
    stairs = [
        ([(6, 21), (7, 21), (8, 21)], 's', 2, 'stone'),
        ([(13, 27), (14, 27)], 's', 1, 'stone'),
        ([(26, 19), (27, 19)], 's', 1, 'dirt'),
        ([(31, 22), (32, 22), (33, 22)], 's', 2, 'log'),
        ([(52, 16), (52, 17), (52, 18)], 'e', 1, 'dirt'),
        ([(40, 17), (40, 18)], 'w', 1, 'dirt'),
        ([(44, 21), (45, 21), (46, 21), (47, 21)], 's', 1, 'dirt'),
        ([(60, 21), (61, 21), (62, 21)], 's', 3, 'stone'),
        ([(65, 21), (66, 21), (67, 21)], 's', 3, 'dirt'),
        ([(17, 41), (18, 41)], 's', 2, 'stone'),
        ([(29, 42), (30, 42)], 's', 2, 'dirt'),
    ]
    return W, H, maps, stairs


def compose_cliffs(images, W, H, maps, stairs, by_level_key, level_empty, by_cliff_key, cliff_empty, ground=GRASS_SHEET):
    """The cliff scene from the sheet, by cliff key near a cliff and level key elsewhere, then its stairs."""
    grass = Image.open(ground).convert('RGBA')
    im = Image.new('RGBA', (W * T, H * T))
    for y in range(H):
        for x in range(W):
            im.paste(grass.crop((T, T, 2 * T, 2 * T)), (x * T, y * T))
    levels = {c: v for lv, _ in maps for c, v in lv.items()}
    cliffs = {c: b for _, cl in maps for c, b in cl.items()}
    out = {}
    for c in outline.level_keyed_cells(levels):
        if outline.near_cliff(cliffs, *c):
            k, table, empty = outline.cliff_key(levels, cliffs, *c), by_cliff_key, cliff_empty
        else:
            k, table, empty = outline.level_key(levels, *c), by_level_key, level_empty
        if k in table:
            out[c] = table[k]
        elif k not in empty:
            raise ValueError(f'no piece for cliff scene cell {c} (key {k})')
    for cells, facing, rows, style in stairs:
        kind = STAIR_KIND[style]
        for i, (x, y) in enumerate(cells):
            if facing == 's':
                part = 'w' if i == 0 else 'e' if i == len(cells) - 1 else 'mid'
                out[(x, y)] = f'{kind}-s-{part}'
                for r in range(1, rows):
                    out[(x, y + r)] = f'{kind}-s-{part}-cont'
            else:
                part = 'n' if i == 0 else 's' if i == len(cells) - 1 else 'mid'
                out[(x, y)] = f'{kind}-{facing}-{part}'
    for (x, y), name in out.items():
        if 0 <= x < W and 0 <= y < H:
            im.alpha_composite(images[name], (x * T, y * T))
    return im, out


OLD_KEYS = json.loads((HERE / KEYS_FILE).read_text()) if (HERE / KEYS_FILE).exists() else None


def shipped_veto(edge):
    """
    The veto for the edge style `edge`: the keys of a map that it would draw differently from the SHIPPED sheet's tile (read once,
    lazily, before the new sheet is written) - such a key would leave its slot, and its gid would move - so those keys are left out.
    """
    material = next(m for m in MATERIALS if m.get('edge', 'fray') == edge)
    cache = {}
    same = {}   # (gid, entry) -> whether the shipped tile is that drawing

    def load():
        if not cache:
            first = material.get('firstgid', FIRSTGID)
            cache['img'] = Image.open(LEDGES / f"{material.get('sheet', SHEET_NAME)}.png").convert('RGBA')
            cache['first'] = first
            gids = OLD_KEYS['materials'][material['name']]
            cache['cliff'] = {k: gids['cliffGid'] + p['index'] for p in OLD_KEYS['cliffPieces'] for k in p['cliffKeys']}
            cache['level'] = {k: gids['edgeGid'] + p['index'] for p in OLD_KEYS['pieces'] for k in p['levelKeys']}
        return cache

    def veto(found):
        """The keys of `found` that the shipped sheet draws differently."""
        if OLD_KEYS is None:
            return set()
        c = load()
        bad = set()
        for near, key, entry in found:
            gid = c['cliff' if near else 'level'].get(key)
            if gid is None:
                continue
            if (gid, entry) not in same:
                pos = gid - c['first']
                old = c['img'].crop(((pos % COLUMNS) * T, (pos // COLUMNS) * T, (pos % COLUMNS) * T + T, (pos // COLUMNS) * T + T))
                new = render(material, as_grid(entry[0])) if entry is not None else Image.new('RGBA', (T, T), (0, 0, 0, 0))
                same[(gid, entry)] = old.tobytes() == new.tobytes()
            if not same[(gid, entry)]:
                bad.add(key)
        return bad
    return veto


PROGRESS_EVERY = 10   # s between progress lines
START = time.time()


def progress(fraction, what):
    """A progress line: [ledges] percent of the run, elapsed, a loose estimate of what is left (from the enumeration's rate), and what."""
    elapsed = time.time() - START
    left = f', ~{clock(elapsed / fraction * (1 - fraction))} left' if 0.02 < fraction < 1 else ''
    print(f'[ledges] {100 * fraction:3.0f}% {clock(elapsed)} elapsed{left} - {what}', flush=True)


def clock(seconds):
    return f'{int(seconds) // 60}m{int(seconds) % 60:02d}s'


ORGCLIFF_SEED = 5   # organic cliff map n is drawn from seed ORGCLIFF_SEED * 1000003 + n (the seeds the shipped lock was built with)


def random_maps(family):
    """A random family's maps, in order, each family from its own seed (fixed: the lock files were built from them)."""
    if family == 'shape':
        rng = random.Random(1)
        return [outline.valid_shape(rng) for _ in range(SHAPES)]
    if family == 'levels':
        rng = random.Random(2)
        return [outline.random_level_map(rng) for _ in range(LEVEL_MAPS)]
    if family == 'organic':
        rng = random.Random(4)
        return [outline.organic_level_map(rng, sign=-1 if n % 3 else 1) for n in range(ORGANIC_MAPS)]
    rng = random.Random(3)
    return [outline.random_cliff_map(rng) for _ in range(CLIFF_MAPS)]


def scene_maps():
    """The test scenes, checked drawable: {family: [map]}, each merged after its family's random maps."""
    out = {'shape': test_patch()[3], 'levels': [level_scene()[2], log_scene()[2]], 'cliffs': cliff_scene()[2],
           'composite': outline.composite_scene_maps()}
    for shape in out['shape']:
        if outline.problems(shape):
            raise SystemExit(f'test shape is not drawable: {outline.problems(shape)[:3]}')
    for scene in out['levels']:
        if outline.level_problems(scene):
            raise SystemExit(f'a level scene is not drawable: {outline.level_problems(scene)[:3]}')
    for lv, cl in out['cliffs']:
        if outline.cliff_problems(lv, cl):
            raise SystemExit(f'the cliff scene is not drawable: {outline.cliff_problems(lv, cl)[:3]}')
    for name, lv, cl in out['composite']:
        if outline.cliff_problems(lv, cl):
            raise SystemExit(f'the composite cliff scene {name} is not drawable: {outline.cliff_problems(lv, cl)[:3]}')
    return out


VETOES = {}   # per worker: edge style -> its `shipped_veto`


def render_map(job):
    """
    Worker: one map drawn in edge style `edges` - or in each of several (a tuple), from one render of what they share - cut into its
    keyed cells: `found_in` of each style's cells, a dict of them per style when several.
    """
    edges, family, m = job
    with heightfield.profile({'EDGE': edges}):
        if family == 'shape':
            found = outline.shape_found(m, heightfield.render)
        elif family in ('levels', 'organic'):
            lv = outline.levels_found(m, heightfield.render_levels)
            shape = outline.shape_found(set(m), heightfield.render) if family == 'organic' and max(m.values()) == 1 else None
            found = {edge: (lv[edge], shape and shape[edge]) for edge in edges} if isinstance(edges, tuple) else (lv, shape)
        else:
            if family == 'orgcliff':
                m = outline.organic_cliff_map(random.Random(ORGCLIFF_SEED * 1000003 + m))
            found = outline.cliff_found(*m[-2:], heightfield.render_levels)
    if isinstance(edges, tuple):
        return {edge: found_in(edge, family, found[edge]) for edge in edges}
    return found_in(edges, family, found)


def found_in(edge, family, found):
    """
    A map's cells in one edge style: (every key it holds, what it found, the keys the shipped sheet draws differently). Found is
    `outline.shape_found`'s list for a shape, (`levels_found`, `shape_found` or None) for a level map (an organic plateau of one level
    also goes into the single-level pieces), `cliff_found`'s for a cliff map (an organic one's vetoed keys left out).
    """
    if family == 'shape':
        return tuple({k for k, _ in found}), found, set()
    if family in ('levels', 'organic'):
        return tuple({k for k, _ in found[0] + (found[1] or [])}), found, set()
    keys = tuple({k for _, k, _ in found})
    vetoed = set()
    if family in ('composite', 'orgcliff'):
        vetoed = VETOES.setdefault(edge, shipped_veto(edge))(found)
        if family == 'orgcliff':
            found = [f for f in found if f[1] not in vetoed]
    return keys, found, vetoed


def merge(state, family, m, found, vetoed):
    """Add a map's `render_map` cells to a style's pieces, as the family's `outline` enumeration does."""
    pieces, empty, level_pieces, level_empty, cliff_pieces, cliff_empty = state
    if family == 'shape':
        outline.merge_strict(found, pieces, empty)
    elif family in ('levels', 'organic'):
        outline.merge_strict(found[0], level_pieces, level_empty, 'level ')
        if found[1] is not None:
            outline.merge_strict(found[1], pieces, empty)
    elif family == 'cliffs':
        outline.merge_found(found, level_pieces, level_empty, cliff_pieces, cliff_empty)
    elif family == 'composite':
        if vetoed or not outline.merge_found(found, level_pieces, level_empty, cliff_pieces, cliff_empty, strict=False):
            raise SystemExit(f'the composite cliff scene {m[0]} draws a shipped or earlier key differently')
    else:
        outline.merge_found(found, level_pieces, level_empty, cliff_pieces, cliff_empty, strict=False)


def map_keys(job):
    """Worker: the keys a map gives its cells (`outline.cut_keys`), worked out from its shape alone - the keys `render_map` finds."""
    family, m = job
    if family == 'shape':
        return tuple(outline.cut_keys(outline.shape_cut(m)))
    if family in ('levels', 'organic'):
        keys = outline.cut_keys(outline.level_cut(m))
        if family == 'organic' and max(m.values()) == 1:
            keys |= outline.cut_keys(outline.shape_cut(set(m)))
        return tuple(keys)
    if family == 'orgcliff':
        m = outline.organic_cliff_map(random.Random(ORGCLIFF_SEED * 1000003 + m))
    return tuple({k for _, k in outline.cut_keys(outline.level_cut(*m[-2:]))})


CHECK = '--check' in sys.argv   # render every map in the fray too, so a key drawn two ways anywhere fails the build


def enumerate_styles(styles):
    """
    Every edge piece, drawn in every edge style `styles` (the fray first): {style: (pieces, empty, level_pieces, level_empty,
    cliff_pieces, cliff_empty)}, from the random families and the test scenes, merged in order over WORKERS processes (the result
    does not depend on them).

    A map whose keys a style's pieces all hold already adds nothing to it (a key keeps its first drawing; one that draws two ways
    fails the build), so a map's keys are worked out from its shape first (`map_keys`) and only the maps that bring a key, and the
    test scenes, are rendered: in every style at once, from one render of what the styles share (`render_map`). With --check every
    map is rendered in the fray as well, so a key drawn two ways fails the build wherever it is.
    """
    t0 = time.time()
    with multiprocessing.get_context('fork').Pool(WORKERS) as pool:
        gens = {f: pool.apply_async(random_maps, (f,)) for f in ('cliffs', 'organic', 'levels', 'shape')}
        scenes = scene_maps()
        maps, firsts, always = [], [], set()
        shares = 0

        def submit(family, ms, scene=False):
            for m in ms:
                if scene:
                    always.add(len(maps))
                maps.append((family, m))
                firsts.append(pool.apply_async(render_map, (('fray', family, m),)) if CHECK else pool.apply_async(map_keys, ((family, m),)))
        for family in ('shape', 'levels'):
            submit(family, gens[family].get())
            submit(family, scenes[family], True)
        submit('organic', gens['organic'].get())
        submit('cliffs', gens['cliffs'].get())
        submit('cliffs', scenes['cliffs'], True)
        submit('composite', scenes['composite'], True)
        submit('orgcliff', list(range(ORGCLIFF_MAPS)) + sorted(set(ORGCLIFF_EXTRA) - set(range(ORGCLIFF_MAPS))))
        state = {edge: ({}, set(), {}, set(), {}, set()) for edge in styles}
        walkers = styles[1:] if CHECK else styles   # the styles merged from the shared renders
        shared = {}   # map -> [its render in all the walkers (one job), how many of them may still merge it]
        cursor = dict.fromkeys(walkers, 0)
        keys_of, seen = [], set()
        holds = lambda st, keys: all(any(k in t for t in st) for k in keys)
        done = 0   # shared renders every walker has merged
        last = [0.0]

        def report(final=False):
            """Every PROGRESS_EVERY s: how far the run is - the enumeration is most of it: a tenth the first pass over the maps, the rest the renders."""
            if not final and time.time() - last[0] < PROGRESS_EVERY:
                return
            last[0] = time.time()
            first = len(keys_of) / len(maps)
            progress(0.95 * (0.1 * first + 0.9 * (done / shares if shares and first == 1 else 0)),
                     f'maps {len(keys_of)}/{len(maps)}, renders {done}/{shares}' + ('' if first == 1 else '+'))

        def share(i):
            """Render map i in all the walkers at once, for every one not yet past it."""
            nonlocal shares
            shares += 1
            shared[i] = [pool.apply_async(render_map, ((tuple(walkers),) + maps[i],)), sum(cursor[edge] <= i for edge in walkers)]

        def advance(edge):
            """Merge a walker's maps in order, as far as they are rendered; a map it turns out to need is sent off."""
            nonlocal done
            st = state[edge]
            while cursor[edge] < len(keys_of):
                i = cursor[edge]
                if i not in shared:
                    if holds(st, keys_of[i]):
                        cursor[edge] += 1
                        continue
                    share(i)
                job = shared[i]
                if not job[0].ready():
                    return
                keys, found, vetoed = job[0].get()[edge]
                if set(keys) != set(keys_of[i]):
                    raise SystemExit(f'map {i} ({maps[i][0]}): map_keys and render_map disagree on its keys')
                job[1] -= 1
                if not job[1]:
                    del shared[i]
                    done += 1
                merge(st, *maps[i], found, vetoed)
                cursor[edge] += 1
        for i in range(len(firsts)):
            if CHECK:
                keys, found, vetoed = firsts[i].get()
                new = not holds(state['fray'], keys)
                merge(state['fray'], *maps[i], found, vetoed)
            else:
                keys = firsts[i].get()
                new = not seen.issuperset(keys)
                seen.update(keys)
            firsts[i] = None
            keys_of.append(tuple(sys.intern(k) if isinstance(k, str) else k for k in keys))
            if walkers and (i in always or new):
                share(i)
            for edge in walkers:
                advance(edge)
            report()
        # The styles side by side, so no style's renders pile up while another's are merged.
        while any(cursor[edge] < len(keys_of) for edge in walkers):
            for edge in walkers:
                advance(edge)
            waiting = [shared[cursor[edge]][0] for edge in walkers if cursor[edge] < len(keys_of)]
            if waiting:
                waiting[0].wait(1)
            report()
        report(final=True)
    print(f'enumerated {len(maps)} maps in {time.time() - t0:.0f}s on {WORKERS} workers: {shares} drawn in '
          + ('the other styles' if CHECK else 'every style') + (', every one in the fray' if CHECK else ''))
    return state


CACHE = HERE / '.cache' / ('preview-only' if PREVIEW else '')   # the last enumeration, keyed by everything it reads


def enumeration_hash():
    """A hash of every input of `enumerate_styles`: the model's code, the counts, and the shipped sheets and keys the veto reads."""
    h = hashlib.sha256(json.dumps([SHAPES, LEVEL_MAPS, CLIFF_MAPS, ORGANIC_MAPS, ORGCLIFF_MAPS, sorted(ORGCLIFF_EXTRA)]).encode())
    for path in [HERE / 'outline.py', HERE / 'heightfield.py', Path(__file__).resolve(), HERE / KEYS_FILE,
                 *sorted(LEDGES.glob(f'{SHEET_NAME}*.png'))]:
        if path.exists():
            h.update(path.name.encode() + path.read_bytes())
    return h.hexdigest()[:16]


def cached_enumeration(styles):
    """`enumerate_styles`, or the last run's if nothing it reads has changed since (a look, then a --ship, renders once; --check always renders)."""
    path = CACHE / f'enumeration-{enumeration_hash()}.pickle'
    if path.exists() and not CHECK:
        print(f'enumeration from {path.relative_to(HERE)} (delete {CACHE.name}/ to render again)')
        return pickle.loads(path.read_bytes())
    drawn = enumerate_styles(styles)
    # One object per distinct drawing, so the pickle holds each once.
    canon = {}
    for st in drawn.values():
        for table in (st[0], st[2], st[4]):
            for k, e in table.items():
                table[k] = canon.setdefault(e, e)
    CACHE.mkdir(exist_ok=True)
    for old in CACHE.glob('enumeration-*.pickle'):
        old.unlink()
    path.with_suffix('.tmp').write_bytes(pickle.dumps(drawn, protocol=pickle.HIGHEST_PROTOCOL))
    path.with_suffix('.tmp').rename(path)
    return drawn


def main():
    W, H, R, shapes, stairs = test_patch()
    LW, LH, scene, scene_stairs = level_scene()
    GW, GH, log_levels, log_stairs = log_scene()
    CW, CH, cliff_maps, cliff_stairs = cliff_scene()
    styles = sorted({material.get('edge', 'fray') for material in MATERIALS}, key=lambda e: e != 'fray')
    drawn = cached_enumeration(styles)
    progress(0.95, 'slotting the pieces')
    pieces, empty, level_pieces, level_empty, cliff_pieces, cliff_empty = drawn['fray']
    for edge in styles[1:]:
        p_, _, lp_, _, cp_, _ = drawn[edge]
        if (set(p_) & empty) | (set(lp_) & level_empty) | (set(cp_) & cliff_empty):
            raise SystemExit(f'the {edge} edge draws in a cell the fray leaves empty')
    names_by_key = {k: n for n, k in plain_keys().items()}
    missing = [n for n, k in plain_keys().items() if k not in pieces]
    if missing:
        raise SystemExit(f'the renderer never drew the plain {missing}')
    edges = slot_edges(pieces, level_pieces, names_by_key, write_lock='--ship' in sys.argv,
                        empty=empty | set(level_empty))
    variants = {k: tuple(drawn[edge][4].get(k) for edge in styles[1:]) for k in cliff_pieces}
    cliff_edges = slot_cliffs(cliff_pieces, write_lock='--ship' in sys.argv, empty=cliff_empty, variants=variants)
    # Likewise an empty cliff key of the shipped keys file that the enumeration no longer reaches stays empty.
    if (HERE / KEYS_FILE).exists():
        cliff_empty |= {k for k in json.loads((HERE / KEYS_FILE).read_text()).get('emptyCliffKeys', []) if k not in cliff_pieces}
    styled = {edge: restyle(edges, cliff_edges, drawn[edge]) if edge != 'fray' else (edges, cliff_edges) for edge in styles}
    progress(0.96, 'drawing the sheets')
    sheets, keydata, by_material = build_sheet(styled, empty, level_empty, cliff_empty)
    images = list(by_material.values())
    if PREVIEW:
        names = [a for a in sys.argv[1:] if not a.startswith('--')]
        material = next((m for m in MATERIALS if m['name'] == names[0]), None) if names else MATERIALS[0]
        if material is None:
            raise SystemExit(f'unknown material {names[0]}')
        by_key = {k: name for name, keys, _, _ in edges for k in keys}
        patch, _ = compose(by_material[material['name']], W, H, R, stairs, by_key, empty, ground_sheet(material['ground']))
        out = OUTPUT / 'preview-only' / f"{material['name']}-patch.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        patch.save(out)
        print(f'preview: {out}')
        return 0
    OUTPUT.mkdir(exist_ok=True)
    # Without --ship the sheet goes to output/ only, for looking at before it is wired into the game.
    dest = LEDGES if '--ship' in sys.argv else OUTPUT
    for sheet_name, sheet, data in sheets:
        sheet.save(dest / f'{sheet_name}.png')
        (dest / f'{sheet_name}.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')
    # The keys only the map generator reads, beside this tool rather than in the bundled sheet.
    (HERE if '--ship' in sys.argv else OUTPUT).joinpath(KEYS_FILE).write_text(json.dumps(keydata, separators=(',', ':')) + '\n')
    progress(0.98, 'drawing the previews')
    by_key = {k: name for name, keys, _, _ in edges for k in keys}
    patch, used = compose(images[0], W, H, R, stairs, by_key, empty)
    patch.save(OUTPUT / 'patch-1x.png')
    patch.resize((patch.width * 3, patch.height * 3), Image.NEAREST).save(OUTPUT / 'patch-3x.png')
    by_level_key = {k: name for name, _, lkeys, _ in edges for k in lkeys}
    lpatch, lused = compose_levels(images[0], LW, LH, scene, scene_stairs, by_level_key, level_empty)
    lpatch.save(OUTPUT / 'levels-patch-1x.png')
    lpatch.resize((lpatch.width * 3, lpatch.height * 3), Image.NEAREST).save(OUTPUT / 'levels-patch-3x.png')
    gpatch, gused = compose_levels(images[0], GW, GH, log_levels, log_stairs, by_level_key, level_empty)
    gpatch.save(OUTPUT / 'logs-patch-1x.png')
    gpatch.resize((gpatch.width * 3, gpatch.height * 3), Image.NEAREST).save(OUTPUT / 'logs-patch-3x.png')
    by_cliff_key = {k: name for name, ckeys, _ in cliff_edges for k in ckeys}
    cpatch, cused = compose_cliffs(images[0], CW, CH, cliff_maps, cliff_stairs, by_level_key, level_empty, by_cliff_key, cliff_empty)
    cpatch.save(OUTPUT / 'cliffs-patch-1x.png')
    cpatch.resize((cpatch.width * 3, cpatch.height * 3), Image.NEAREST).save(OUTPUT / 'cliffs-patch-3x.png')
    # Every material's patches, on its own ground.
    (OUTPUT / 'materials').mkdir(exist_ok=True)
    for material in MATERIALS:
        ims, ground = by_material[material['name']], ground_sheet(material['ground'])
        for stem, (mpatch, _) in [
                ('patch', compose(ims, W, H, R, stairs, by_key, empty, ground)),
                ('levels', compose_levels(ims, LW, LH, scene, scene_stairs, by_level_key, level_empty, ground)),
                ('cliffs', compose_cliffs(ims, CW, CH, cliff_maps, cliff_stairs, by_level_key, level_empty, by_cliff_key,
                                          cliff_empty, ground))]:
            mpatch.resize((mpatch.width * 3, mpatch.height * 3), Image.NEAREST).save(OUTPUT / 'materials' / f"{material['name']}-{stem}-3x.png")
    used = {**used, **{f'l{c}': n for c, n in lused.items()}, **{f'c{c}': n for c, n in cused.items()},
            **{f'g{c}': n for c, n in gused.items()}}
    # Labelled sheet preview, 4x, with the colliders in red.
    s, pad = 4, 12
    allp = ([(n, []) for n in PIECES] + [(n, [list(b) for b in c[1]]) for n, _, _, c in edges]
            + [(n, [list(b) for b in c[1]]) for n, _, c in cliff_edges])
    prev = Image.new('RGBA', (COLUMNS * (T * s + pad), math.ceil(len(allp) / COLUMNS) * (T * s + pad + 10)), (60, 60, 60, 255))
    d = ImageDraw.Draw(prev)
    for i, (name, boxes) in enumerate(allp):
        col, row = i % COLUMNS, i // COLUMNS
        x, y = col * (T * s + pad), row * (T * s + pad + 10)
        bg = Image.new('RGBA', (T, T), (68, 94, 78, 255))
        bg.alpha_composite(images[0][name])
        prev.paste(bg.resize((T * s, T * s), Image.NEAREST), (x, y + 10))
        d.text((x, y), name, fill=(230, 230, 230, 255))
        for bx, by, bw, bh in boxes:
            d.rectangle([x + bx * s, y + 10 + by * s, x + (bx + bw) * s - 1, y + 10 + (by + bh) * s - 1], outline=(255, 60, 60, 255))
    prev.save(OUTPUT / 'sheet-4x.png')
    # The cliff pieces alone, the rows from the first one on.
    first = (len(allp) - len(cliff_edges)) // COLUMNS * (T * s + pad + 10)
    prev.crop((0, first, prev.width, prev.height)).save(OUTPUT / 'cliffs-sheet-4x.png')
    unused = [n for n in PIECES if n not in set(used.values())]
    print(f'wrote {dest}: {", ".join(n for n, _, _ in sheets)}: {len(PIECES)} stair + {len(edges)} edge pieces x {len(MATERIALS)} material(s) '
          f'({len(pieces)} keys + {len(level_pieces)} level keys, {len(empty)} + {len(level_empty)} empty), '
          f'gids {FIRSTGID}-{FIRSTGID + AUTO_BASE + len(edges) - 1}; {len(cliff_edges)} cliff pieces '
          f'({len(cliff_pieces)} cliff keys, {len(cliff_empty)} empty), gids {FIRSTGID + BLOCK + CLIFF_BASE}-'
          f'{FIRSTGID + BLOCK + CLIFF_BASE + len(cliff_edges) - 1} (per sheet, from its firstgid)')
    print(f'test patch uses {len(set(used.values()))} pieces' + (f'; stairs NOT exercised: {unused}' if unused else ''))
    progress(1, 'done')
    return 0


if __name__ == '__main__':
    sys.exit(main())
