#!/usr/bin/env python3
"""
Indoor half-height ledges: raised platforms, indents, liquid pools and tall drops for interior rooms, one object
sheet per interior material. Forked from .claude/tools/art/world/terrain/ledges/outdoor. README.md and
.dev/features/INTERIOR-HALF-HEIGHT-LEDGE.md have the why.

    cd .claude/tools/art/world/terrain/ledges/indoor
    python3 generate-interior-ledges.py                 # sheets + mockups to output/ only, for looking at
    python3 generate-interior-ledges.py concrete        # just these materials (mockups too)
    python3 generate-interior-ledges.py --ship          # sheets into content/art-v2/world/shared/cliffs-ledges, the lock, the keys file
    LEDGE_MAPS=80 python3 generate-interior-ledges.py   # quick iteration (default 1500 per family)
    python3 generate-interior-ledges.py --preview-only concrete   # quick look: the room scene in one material
                                                        # (default: the first) at 2x in output/preview-only/,
                                                        # LEDGE_MAPS default 40; no sheet, keys or lock

EDGE pieces are cut from rendered placements (halfledge.py) and keyed by their window (outline.py); their slots
are pinned in `pieces.lock.json`, so a gid never moves once a map stores it. STAIR pieces are drawn by hand
(stairs.py). A material is the interior tool's (`interior-wall-generator/materials.py`), painted by its own code
(skin.py): a new interior material is a new `FIRSTGIDS` entry here, not a redraw.
"""

import json
import math
import os
import random
import sys
from concurrent.futures import ProcessPoolExecutor
import subprocess
from pathlib import Path

from PIL import Image

import bullet_outward
import fence
import halfledge
import outline
import stairs
from skin import MATERIALS, Skin

HERE = Path(__file__).resolve().parent
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip())
# The game's ledge sheets (shipped with --ship), in their art-v2 folder.
LEDGES = ROOT / 'content' / 'art-v2' / 'world' / 'shared' / 'cliffs-ledges'
OUTPUT = HERE / 'output'
LOCK = HERE / 'pieces.lock.json'
KEYS_FILE = 'indoor-ledges.keys.json'
T = 16
COLUMNS = 16
HALF_BLOCK = 512     # tiles per style: its half block (stairs, then edge pieces) ...
CLIFF_BLOCK = 1024   # ... then its cliff block
SPAN = HALF_BLOCK + CLIFF_BLOCK
# After every style's span, per style a RAILED block (fence.py): the cliff pieces with a drop edge again, a safety
# railing along it, slot for slot (gid = firstgid + len(styles) * SPAN + styleIndex * CLIFF_BLOCK + slot).
AUTO_BASE = 32       # edge pieces start here in a half block; stairs below
MAPS = int(os.environ.get('LEDGE_MAPS', 40 if '--preview-only' in sys.argv else 1500))

# Sheet `indoor-ledges-<material>`'s firstgid — APPEND ONLY, one 10,000-gid range each from 6,000,001 (4,000,001+ is `wall-decals`').
FIRSTGIDS = {
    'drywall': 6000001, 'wood-panel': 6010001, 'cinderblock': 6020001, 'concrete': 6030001, 'wallpaper': 6040001,
    'clinical': 6050001, 'sewer-brick': 6060001, 'steel': 6070001, 'stone': 6080001, 'cage': 6090001,
    'glass': 6100001, 'wallpaper-floral': 6110001, 'wallpaper-trellis': 6120001, 'drywall-painted': 6130001,
    'shored-earth': 6140001, 'wood-panel-dark': 6150001, 'log': 6160001, 'stud-plywood': 6170001,
    'drywall-commercial': 6180001, 'cinderblock-painted': 6190001, 'diner-panel': 6200001, 'corrugated': 6210001,
    'scrap-patchwork': 6220001, 'glass-greenhouse': 6230001, 'weathered-plank': 6240001, 'barn-board': 6250001,
    'concrete-shelled': 6260001, 'concrete-scorched': 6270001, 'military-block': 6280001, 'quonset': 6290001,
    'quonset-olive': 6300001, 'bunker-steel': 6310001, 'bunker-concrete': 6320001, 'mine-rock': 6330001,
    'tunnel-rock': 6340001, 'duct-steel': 6350001, 'sewer-brick-arch': 6360001, 'bunker-infested': 6370001,
    'gothic-stone': 6380001, 'haunted-wallpaper': 6390001, 'crypt-stone': 6400001, 'ossuary-bone': 6410001,
    'mine-wet-rock': 6420001, 'mine-crystal': 6430001,
}

# The corner styles each material ships, `square` first: a variant must suit the setting — rock rough and round,
# built concrete and steel chamfered, finished rooms bevelled. APPEND to a list only (its order is its blocks').
ROCK = ['square', 'rough', 'round']
MASONRY = ['square', 'round', 'rough']
INDUSTRIAL = ['square', 'chamfer', 'bevel']
FINISHED = ['square', 'bevel']
STYLES_BY_MATERIAL = {
    **{m: ROCK for m in ('mine-rock', 'mine-wet-rock', 'mine-crystal', 'tunnel-rock', 'shored-earth', 'bunker-infested')},
    **{m: MASONRY for m in ('sewer-brick', 'sewer-brick-arch', 'stone', 'gothic-stone', 'crypt-stone', 'ossuary-bone',
                            'cinderblock', 'cinderblock-painted')},
    **{m: ['square', 'chamfer', 'rough'] for m in ('concrete', 'concrete-shelled', 'concrete-scorched', 'bunker-concrete',
                                                   'military-block')},
    **{m: INDUSTRIAL for m in ('steel', 'bunker-steel', 'duct-steel', 'corrugated', 'quonset', 'quonset-olive', 'cage',
                               'scrap-patchwork', 'diner-panel')},
}
DEFAULT_STYLES = FINISHED
ALL_STYLES = halfledge.STYLES

DESCRIPTIONS = {
    'stair-s-w': 'South stair (descends toward the camera, in a south face\'s rim cell, under its 8 px of top), west column with its kerb. Walkable.',
    'stair-s-mid': 'South stair, a middle column. Walkable.',
    'stair-s-e': 'South stair, east column. Walkable.',
    'stair-s-w-cont': 'South stair down a cliff\'s wall, a full cell of steps (one per wall row past the first), west column. Walkable.',
    'stair-s-mid-cont': 'South stair down a cliff\'s wall, a middle column. Walkable.',
    'stair-s-e-cont': 'South stair down a cliff\'s wall, east column. Walkable.',
    'stair-s-w-foot': 'South stair\'s foot on a cliff: the top half of its last cell, the lower floor below. West column. Walkable.',
    'stair-s-mid-foot': 'South stair\'s foot on a cliff, a middle column. Walkable.',
    'stair-s-e-foot': 'South stair\'s foot on a cliff, east column. Walkable.',
    'stair-s-w-foot-pit': 'South stair\'s foot down in a cliff pit: as stair-s-w-foot, the pit\'s darkened floor below. West column. Walkable.',
    'stair-s-mid-foot-pit': 'South stair\'s foot down in a cliff pit, a middle column. Walkable.',
    'stair-s-e-foot-pit': 'South stair\'s foot down in a cliff pit, east column. Walkable.',
    'stair-e-n': 'East stair (descends east across an east edge column\'s outer half), north row: its kerb. Walkable.',
    'stair-e-mid': 'East stair, a middle row. Walkable.',
    'stair-e-s': 'East stair, south row: its kerb. Walkable.',
    'stair-w-n': 'West stair, north row. Walkable.',
    'stair-w-mid': 'West stair, a middle row. Walkable.',
    'stair-w-s': 'West stair, south row. Walkable.',
    'lip-n': 'A raised area\'s north edge (the floor north of it is lower): outline and lip on the cell\'s top rows. Solid y 1-6 (walk-behind).',
    'lip-w': 'A raised area\'s west edge: outline and lip down the cell\'s west side. Solid x 0-5.',
    'lip-e': 'A raised area\'s east edge: outline and lip down the cell\'s east side. Solid x 11-16.',
    'face-s': 'A raised area\'s south edge: 8 px of walkable top over its 8 px face. Solid y 8-16.',
    'shadow-s': 'The floor south of a plain face: only its cast shadow. Walkable; cleared under a stair\'s foot.',
    'shadow-e': 'The floor east of a plain east edge: only its cast shadow. Walkable; cleared beside a side stair.',
}


def styles_of(name):
    return STYLES_BY_MATERIAL.get(name, DEFAULT_STYLES)


# ─────────────────────────────────────────────────────────────────────────────
# Enumeration
# ─────────────────────────────────────────────────────────────────────────────

def new_tables():
    return {**{k: {} for k in ('int', 'level', 'cliff')}, **{k + '-empty': set() for k in ('int', 'level', 'cliff')}}


def merge(into, other):
    for kind in ('int', 'level', 'cliff'):
        a, b = into[kind], other[kind]
        for key, entry in b.items():
            if key in a and a[key] != entry:
                raise SystemExit(f'{kind} key {key} draws two ways across families')
            if key in into[kind + '-empty']:
                raise SystemExit(f'{kind} key {key} draws both nothing and a piece')
            a[key] = entry
        for key in other[kind + '-empty']:
            if key in a:
                raise SystemExit(f'{kind} key {key} draws both nothing and a piece')
            into[kind + '-empty'].add(key)


def family(job):
    """One chunk of a family: (kind, seed, count) -> tables."""
    kind, seed, count = job
    rng = random.Random(seed)
    tables = new_tables()
    draw = halfledge.render_all(ALL_STYLES)
    for _ in range(count):
        if kind == 'single':
            R = outline.valid_shape(rng)
            sign = rng.choice([1, -1, -1])
            levels = {c: sign for c in R}
            liquid = set(R) if sign < 0 and rng.random() < 0.4 else set()
            if outline.problems(levels, liquid):
                continue
            outline.add_map(levels, liquid, {}, draw, tables, single=True)
        elif kind == 'levels':
            levels, liquid = outline.random_level_map(rng)
            outline.add_map(levels, liquid, {}, draw, tables)
        elif kind == 'cliffs':
            levels, cliffs = outline.random_cliff_map(rng)
            outline.add_map(levels, set(), cliffs, draw, tables)
    if kind == 'scene':
        import scenes
        levels, liquid, cliffs = scenes.placements()[seed]
        p = outline.problems(levels, liquid, cliffs)
        if p:
            raise SystemExit(f'a scene placement is not drawable: {p[:3]}')
        outline.add_map(levels, liquid, cliffs, draw, tables)
    return tables


def enumerate_all(extra):
    """Every family in parallel chunks, and the scenes' placements (`extra`: [(levels, liquid, cliffs)]), one job each."""
    jobs = []
    for kind, seed in (('single', 1), ('levels', 2), ('cliffs', 3)):
        chunks = 16
        for c in range(chunks):
            jobs.append((kind, seed * 1000 + c, math.ceil(MAPS / chunks)))
    jobs += [('scene', i, 1) for i in range(len(extra))]
    tables = new_tables()
    with ProcessPoolExecutor(16) as pool:
        for t in pool.map(family, jobs):
            merge(tables, t)
    return tables


def plain_keys():
    """The level keys of the plain pieces stairs sit on, read off a big raised rectangle."""
    R = outline.rect(0, 0, 11, 7)
    lv = {c: 1 for c in R}
    k = lambda x, y: outline.level_key(lv, set(), x, y)
    return {'lip-n': k(6, 0), 'lip-w': k(0, 4), 'lip-e': k(11, 4), 'face-s': k(6, 7), 'shadow-s': k(6, 8), 'shadow-e': k(12, 4)}


# ─────────────────────────────────────────────────────────────────────────────
# Slots: grouped by what they draw (in every style), pinned by the lock
# ─────────────────────────────────────────────────────────────────────────────

def slot(tables, write_lock):
    """
    [(name, cliff, keys, levelKeys, cliffKeys, entry)] — half pieces from AUTO_BASE of the half block, cliff
    pieces from 0 of the cliff block, in lock order then new ones. A slot whose keys all draw nothing now is
    retired (kept blank, so its gid stays valid).
    """
    lock = json.loads(LOCK.read_text()) if LOCK.exists() else []
    names = {v: k for k, v in plain_keys().items()}
    content = {}
    for kind in ('int', 'level', 'cliff'):
        for key, entry in tables[kind].items():
            content.setdefault((kind == 'cliff', entry), {'int': [], 'level': [], 'cliff': []})[kind].append(key)
    slots = []
    placed = set()
    empty = tables['int-empty'] | tables['level-empty'] | tables['cliff-empty']
    lookup = {(kind, key): (kind == 'cliff', e) for kind in ('int', 'level', 'cliff') for key, e in tables[kind].items()}
    for item in lock:
        keyed = [(kind, k) for kind, field in (('int', 'keys'), ('level', 'levelKeys'), ('cliff', 'cliffKeys')) for k in item[field]]
        live = [kk for kk in keyed if kk in lookup]
        if not live:
            if all(k in empty for _, k in keyed):
                slots.append([item['name'], item['cliff'], None])
                continue
            if '--ship' in sys.argv:
                raise SystemExit(f'lock slot {item["name"]} lost all its keys: the families no longer draw it')
            slots.append([item['name'], item['cliff'], None])
            continue
        votes = {}
        for kk in live:
            votes[lookup[kk]] = votes.get(lookup[kk], 0) + 1
        best = max(votes, key=votes.get)
        slots.append([item['name'], item['cliff'], best])
        placed.add(best)
    taken = {s[0] for s in slots}
    order = sorted(content.items(), key=lambda kv: (kv[0][0], min(str(k) for v in kv[1].values() for k in v)))
    for (cliff, entry), _ in order:
        if (cliff, entry) in placed:
            continue
        keys = content[(cliff, entry)]
        name = next((names[k] for k in keys['level'] if k in names), None)
        if name is None or name in taken:
            n = len(slots)
            while f"{'cliff' if cliff else 'edge'}-{n:03d}" in taken:
                n += 1
            name = f"{'cliff' if cliff else 'edge'}-{n:03d}"
        taken.add(name)
        slots.append([name, cliff, (cliff, entry)])
    out = []
    for name, cliff, ce in slots:
        keys = content.get(ce, {'int': [], 'level': [], 'cliff': []}) if ce else {'int': [], 'level': [], 'cliff': []}
        out.append((name, cliff, sorted(keys['int']), sorted(keys['level']), sorted(keys['cliff']), ce[1] if ce else None))
    if write_lock:
        LOCK.write_text(json.dumps([{'name': n, 'cliff': c, 'keys': k, 'levelKeys': lk, 'cliffKeys': ck, **({'retired': True} if e is None else {})}
                                    for n, c, k, lk, ck, e in out], indent=0) + '\n')
    return out


def indices(slots):
    """name -> (cliff, index in its block)."""
    half = [s for s in slots if not s[1]]
    cliff = [s for s in slots if s[1]]
    assert AUTO_BASE + len(half) <= HALF_BLOCK, f'{len(half)} half pieces overflow the {HALF_BLOCK}-tile block'
    assert len(cliff) <= CLIFF_BLOCK, f'{len(cliff)} cliff pieces overflow the {CLIFF_BLOCK}-tile block'
    out = {name: (False, i) for i, name in enumerate(stairs.PIECES)}
    out.update({s[0]: (False, AUTO_BASE + i) for i, s in enumerate(half)})
    out.update({s[0]: (True, i) for i, s in enumerate(cliff)})
    return out


# ─────────────────────────────────────────────────────────────────────────────
# Sheets
# ─────────────────────────────────────────────────────────────────────────────

def solid_json(boxes):
    if not boxes:
        return False
    out = [{'x': x, 'y': y, 'width': w, 'height': h} for x, y, w, h in boxes]
    return out[0] if len(out) == 1 else out


def build_material(material, slots, where, shadows=True):
    """The material's sheet image, JSON, and its piece images {style: {name: RGBA array}}."""
    name = material['name']
    skin = Skin(material, shadows)
    styles = styles_of(name)
    firstgid = FIRSTGIDS[name]
    rows = len(styles) * (SPAN + CLIFF_BLOCK) // COLUMNS
    sheet = Image.new('RGBA', (COLUMNS * T, rows * T), (0, 0, 0, 0))
    sheet_name = f'indoor-ledges-{name}'
    objects, images = {}, {}
    for si, style in enumerate(styles):
        sidx = ALL_STYLES.index(style)
        ims = {}
        for cliff in (False, True):
            first = si * SPAN + (HALF_BLOCK if cliff else 0)
            tiles = {}
            entries = [] if cliff else [(n, stairs.draw(n), [], None) for n in stairs.PIECES]
            for sname, scliff, keys, lkeys, ckeys, entry in slots:
                if scliff != cliff:
                    continue
                pix, boxes = (entry[0][sidx], entry[1]) if entry else ((None,) * (T * T), ())
                entries.append((sname, pix, boxes, ckeys))
            for sname, grid, boxes, ckeys in entries:
                index = first + where[sname][1]
                col, row = index % COLUMNS, index // COLUMNS
                arr = skin.image(grid)
                ims[sname] = arr
                sheet.paste(Image.fromarray(arr, 'RGBA'), (col * T, row * T))
                tile = {'name': sname, 'gid': firstgid + index, 'position': {'x': col * T, 'y': row * T},
                        'size': {'x': T, 'y': T}, 'solid': solid_json(boxes)}
                if DESCRIPTIONS.get(sname):
                    tile['description'] = DESCRIPTIONS[sname]
                if cliff and boxes:
                    if boxes == ((0, 0, T, T),):
                        tile['bulletCanPenetrate'] = True      # a void: a bullet flies over the hole
                    elif ckeys and bullet_outward.cliff_facing(ckeys):
                        tile['bulletOutward'] = bullet_outward.cliff_facing(ckeys)
                tiles[f'{sheet_name}-{col}-{row}'] = tile
            obj = {
                'description': (f"{material['label']} half-height ledges, {style} corners" + (
                    ': CLIFF pieces — tall drops (pits to a lower floor, bottomless voids, raised blocks), found by key; '
                    'they stop bullets from below (`bulletOutward`).' if cliff else
                    ': half ledges, indents and pool rims, found by key; stairs by name. Waist high: bullets pass.')),
                'position': {'x': 0, 'y': first // COLUMNS},
                'size': {'x': COLUMNS, 'y': (CLIFF_BLOCK if cliff else HALF_BLOCK) // COLUMNS},
                'tiles': tiles,
            }
            if not cliff:
                obj['bulletCanPenetrate'] = True
            objects[f'{style}-cliffs' if cliff else style] = obj
        # The railed twins: a cliff piece with a drop edge, a safety railing along it, same collider and bullet rule.
        first = len(styles) * SPAN + si * CLIFF_BLOCK
        tiles = {}
        for sname, scliff, keys, lkeys, ckeys, entry in slots:
            if not (scliff and entry and entry[1] and entry[2]):
                continue
            index = first + where[sname][1]
            col, row = index % COLUMNS, index // COLUMNS
            arr = skin.image(fence.railed(entry[0][sidx], entry[2]))
            ims[sname + '+rail'] = arr
            sheet.paste(Image.fromarray(arr, 'RGBA'), (col * T, row * T))
            tile = {'name': sname + '-railed', 'gid': firstgid + index, 'position': {'x': col * T, 'y': row * T},
                    'size': {'x': T, 'y': T}, 'solid': solid_json(entry[1])}
            if ckeys and bullet_outward.cliff_facing(ckeys):
                tile['bulletOutward'] = bullet_outward.cliff_facing(ckeys)
            tiles[f'{sheet_name}-{col}-{row}'] = tile
        objects[f'{style}-railed'] = {
            'description': (f"{material['label']} cliff pieces, {style} corners, RAILED: each with a waist-high "
                            f"{fence.kind_of(name)} safety railing along its drop edges — the same slot, collider and "
                            '`bulletOutward` as its cliff piece.'),
            'position': {'x': 0, 'y': first // COLUMNS},
            'size': {'x': COLUMNS, 'y': CLIFF_BLOCK // COLUMNS},
            'tiles': tiles,
        }
        images[style] = ims
    data = {
        'name': sheet_name,
        'description': (
            f"Indoor half-height ledges in {material['label']} (the `indoor-rooms-{name}` walls' own textures): raised "
            'platforms, indents, liquid pools and tall drops, one level = 8 px. Per corner style a block of '
            f'{HALF_BLOCK} half pieces (stairs first), then a block of {CLIFF_BLOCK} cliff pieces; every material lists the same '
            "slots, so a style or material swaps by gid. Edge pieces are found by the key of the cell they stand in, "
            "kept OUT of this bundled file in the indoor-ledges.keys file beside .claude/tools/art/world/terrain/ledges/indoor; stairs by name, "
            'replacing the edge piece of every cell they cover. Generated by .claude/tools/art/world/terrain/ledges/indoor — never '
            'hand-edit.'),
        'image': f'/art/world/shared/cliffs-ledges/{sheet_name}.png',
        'tileWidth': T, 'tileHeight': T,
        'size': {'x': COLUMNS, 'y': rows},
        'firstgid': firstgid,
        'objects': objects,
    }
    return sheet, data, images


def keys_json(slots, where, tables, materials):
    return {
        'description': (
            "How the map generator finds the `indoor-ledges-<material>` sheets' pieces. ONE list of pieces for every "
            "material and corner style: a piece's gid is `sheets[material].firstgid + styleIndex * (halfBlock + cliffBlock) "
            "+ (cliff ? halfBlock : 0) + slot`, styleIndex its index in `sheets[material].styles`. Keys: `keys` the 25-bit mask of the 5x5 cells "
            "round a cell (bit i = cell (x - 2 + i % 5, y - 2 + i // 5) is the higher side) of a single-level "
            "placement; `levelKeys` the same window as letters, each cell's level from the window's lowest, upper case "
            "floor, lower case liquid; `cliffKeys` near a cliff: the window `cliffWindow` (5 wide, `up` rows above to "
            "`down` below), letters, ':', then per cell '.', 'c' (a pit to a lower floor), 'v' (a void) or 'u' (a raised block). `edges` names a piece's "
            "drop sides (n e s w). A key in an `empty*` list draws nothing; any other key is a shape the sheets "
            'cannot draw. Stairs (`stairs`, name -> slot) are placed by name. Generated with the sheets; never edit.'),
        'keyWindow': 2 * outline.KEY_R + 1,
        'cliffWindow': {'width': 2 * outline.KEY_R + 1, 'up': outline.CLIFF_UP, 'down': outline.KEY_R},
        'railed': 'A cliff piece with `railed` has a twin with a safety railing along its drop edges (same collider): '
                  'gid firstgid + len(styles) * (halfBlock + cliffBlock) + styleIndex * cliffBlock + slot.',
        'halfBlock': HALF_BLOCK,
        'cliffBlock': CLIFF_BLOCK,
        'autoBase': AUTO_BASE,
        'styles': list(ALL_STYLES),
        'sheets': {m['name']: {'sheet': f"indoor-ledges-{m['name']}", 'firstgid': FIRSTGIDS[m['name']], 'styles': styles_of(m['name'])}
                   for m in materials},
        'stairs': {n: i for i, n in enumerate(stairs.PIECES)},
        'emptyKeys': sorted(tables['int-empty']),
        'emptyLevelKeys': sorted(tables['level-empty']),
        'emptyCliffKeys': sorted(tables['cliff-empty']),
        'pieces': [{'name': n, 'slot': where[n][1], 'cliff': c, 'keys': k, 'levelKeys': lk, 'cliffKeys': ck,
                    'edges': e[2] if e else '', **({'railed': True} if c and e and e[1] and e[2] else {})}
                   for n, c, k, lk, ck, e in slots],
    }


def main():
    import scenes
    ship = '--ship' in sys.argv
    shadows = '--shadows-enabled' not in sys.argv or sys.argv[sys.argv.index('--shadows-enabled') + 1] != 'false'
    args = [a for a in sys.argv[1:] if not a.startswith('--') and a not in ('true', 'false')]
    unknown = set(args) - {m['name'] for m in MATERIALS}
    if unknown:
        raise SystemExit(f'unknown material(s): {sorted(unknown)}')
    missing = [m['name'] for m in MATERIALS if m['name'] not in FIRSTGIDS]
    if missing:
        raise SystemExit(f'interior material(s) with no ledge sheet (add to FIRSTGIDS): {missing}')
    mats = [m for m in MATERIALS if not args or m['name'] in args]
    tables = enumerate_all(scenes.placements())
    slots = slot(tables, write_lock=ship)
    where = indices(slots)
    if '--preview-only' in sys.argv:
        material = mats[0]
        _, _, images = build_material(material, slots, where, shadows)
        lookup = scenes.Lookup(keys_json(slots, where, tables, MATERIALS))
        W, H, ps = scenes.scenes()['room']
        st = styles_of(material['name'])
        im = scenes.compose(material['name'], images, lookup, W, H, ps,
                            style_of=lambda i: st[1] if i >= 3 and len(st) > 1 else st[0])
        out = OUTPUT / 'preview-only' / f"{material['name']}-room.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        im.resize((im.width * 2, im.height * 2), Image.NEAREST).save(out)
        print(f'preview: {out}')
        return 0
    OUTPUT.mkdir(exist_ok=True)
    dest = LEDGES if ship else OUTPUT
    by_material = {}
    for material in mats:
        sheet, data, images = build_material(material, slots, where, shadows)
        sheet.save(dest / f"indoor-ledges-{material['name']}.png")
        (dest / f"indoor-ledges-{material['name']}.json").write_text(json.dumps(data, separators=(',', ':')) + '\n')
        by_material[material['name']] = images
    keydata = keys_json(slots, where, tables, MATERIALS)
    (HERE if ship else OUTPUT).joinpath(KEYS_FILE).write_text(json.dumps(keydata, separators=(',', ':')) + '\n')
    scenes.run(by_material, keydata, mats, styles_of, {n: e[1] for n, _, _, _, _, e in slots if e})
    half = sum(1 for s in slots if not s[1])
    print(f'wrote {dest}: {len(mats)} material sheet(s); {len(stairs.PIECES)} stair + {half} half + {len(slots) - half} cliff pieces '
          f"({len(tables['int'])} keys, {len(tables['level'])} level keys, {len(tables['cliff'])} cliff keys; "
          f"{len(tables['int-empty'])} + {len(tables['level-empty'])} + {len(tables['cliff-empty'])} empty)")


if __name__ == '__main__':
    sys.exit(main())
