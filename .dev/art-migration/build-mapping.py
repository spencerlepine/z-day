"""Builds .dev/art-v1-to-v2-mapping.json: where every file in content/art-v1 goes in content/art-v2.

Rules follow the decisions for this migration: mixed sheets are SPLIT by v2 category (one v2 file per
object, named by the object), files are RENAMED to the v2 conventions in content/art-v2/**/TODO.txt,
and v1 folders with no v2 home get PROPOSED new v2 folders (listed under `newFolders`).

Re-run after editing the rules; edit the generated JSON by hand only for one-off overrides.
    python3 .dev/art-migration/build-mapping.py
"""
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
V1 = ROOT / 'content' / 'art-v1'
V2 = ROOT / 'content' / 'art-v2'
CHECKLIST = ROOT / '.dev' / 'old-art-checklist.json'
OUT = ROOT / '.dev' / 'art-v1-to-v2-mapping.json'

# v2 folders this mapping proposes that content/art-v2 does not have yet.
NEW_FOLDERS = {
    'ui/cutscenes': 'cutscene/ (intro panels, sunburst overlays)',
    'ui/hud/icons': 'hud/ fixed-name icons (stat, book, search)',
    'ui/hud/crosshair': 'hud/15x11-crosshair',
    'ui/hud/key-hints': 'hud/key-hint-icons',
    'ui/hud/map': 'hud/map-marker-icons, military-grid-tile, ui/10x10-radar-badge',
    'ui/icons/inventory-filters': 'ui/24x24-icon-* (inventory sort/filter tabs)',
    'ui/chrome': 'ui/ rivets, grime, rust, chevron, hazard trims',
    'ui/prompts': 'ui/ world speech bubbles, keycaps, tails (v2 ui/TODO "prompts")',
    'ui/screens/loading': 'hud/loading-brain-v5',
    'ui/screens/guide': 'ui/guide/',
    'world/shared/mounted-weapons': 'mounted-weapons/ (turrets, vehicle mounts, sentries)',
    'world/tilesets.json': 'tiles/ground/tilesets.json (ground tileset registry; v2 TODO_PENDING "tileset registry")',
}

# ---------------------------------------------------------------------------------------------
# tiles/ground: one autotile sheet per material, named by material (no 16x16- prefix).
GROUND_TERRAIN = {'ash', 'bog', 'bog-frames', 'crop-rows', 'crop-rows-dead', 'dead-grass', 'dirt', 'forest-floor',
                  'grass', 'gravel', 'packed-dirt', 'rock', 'sand', 'snow'}
GROUND_PATHS = {'dirt-path', 'dirt-road', 'gravel-path', 'paved-road', 'rail-road', 'sidewalk', 'dock-plank'}
GROUND_WATER = {'water', 'water-frames', 'swamp-water', 'swamp-water-frames', 'radioactive-sludge',
                'radioactive-sludge-frames', 'sewer-sludge', 'sewer-sludge-frames'}
GROUND_FLOOR_DECOR_RE = re.compile(r'(-floor-decals|-decals|^floor-(litter|rust|stains)|^rug-|^bunker-wayfinding)$|^rug-')
GROUND_RENAMES = {'64x64-rocks': 'world/outdoor/biome/decor/rocks'}  # room.mjs loads it as the `rocks` tileset

# tiles/objects/static sheets by family. Props/decor sheets are split per object on `solid`.
OUTDOOR_PROP_SHEETS = {'airfield-aircraft', 'airfield-props', 'airport-props', 'broadcast-yard-props', 'barriers',
                       'cemetery', 'city-street-props', 'city-vehicles', 'dock-props', 'junk', 'military',
                       'port-props', 'port-yard-props', 'radio-towers', 'roadside-signs', 'street-props',
                       'train-cars', 'vehicles', 'yard-props', 'mine-yard-props', 'mine-camp-props', 'train-props'}
BIOME_SHEETS = {'fir-trees', 'hemlock-trees', 'oak-trees', 'prunus-trees', 'swamp-trees', 'placeholder-trees', 'trees',
                'boulders', 'logs', 'shrubs', 'ground-cover', 'desert-flora', 'botanical-props', 'woods-props',
                'shore-props'}
OUTDOOR_DECAL_SHEETS = {'airfield-decals', 'botanical-decals'}
UNSURE_SHEETS = {
    'throwables': 'items/weapons',
}

# Objects that share a name with an object in another sheet: renamed by what they are (all are different art).
OBJECT_RENAMES = {
    ('cabin-furniture', 'pantry-shelf'): 'pine-pantry-shelf',
    ('cabin-furniture', 'pantry-shelf-looted'): 'pine-pantry-shelf-looted',
    ('mess-props', 'pantry-shelf'): 'steel-pantry-shelving',
    ('mess-props', 'pantry-shelf-looted'): 'steel-pantry-shelving-looted',
    ('cellar-props', 'produce-crate-stack-horizontal'): 'root-cellar-crate-stack-horizontal',
    ('factory-props', 'control-console-horizontal'): 'control-desk-horizontal',
    ('factory-props', 'control-console-smashed-horizontal'): 'control-desk-smashed-horizontal',
    ('lab-office-props', 'control-console-horizontal'): 'computer-console-horizontal',
    ('lab-office-props', 'control-console-smashed-horizontal'): 'computer-console-smashed-horizontal',
}

# Files not carried over, and why.
DELETES = {
    'branding/title-screen-bg.gif': 'animated title; replaced by branding/title-screen-bg.png',
    'tiles/objects/static/ledges.keys.json': 'stale copy; the live keys file is the ledge tool\'s own ledges.keys.json',
}
# Files the checklist does not list but that migrate too.
EXTRA_FILES = ['branding/title-screen-bg.png']

ITEM_KEYS = re.compile(r'(key-card|door-key|-badge)$')
ITEM_MATERIALS = {'circuit-board', 'logic-board', 'salvaged-circuit-board', 'nails', 'scrap-metal', 'wooden-planks',
                  'generator-control-module', 'motor-control-module'}
ITEM_QUEST = {'antidote-vial', 'journal', 'vinyl-record'}
PLACEABLE_ICON_CATEGORY = {'c4': 'weapons', 'barbwire': 'materials', 'fuel-can': 'materials', 'propane': 'materials',
                           'sleeping-bag': 'tools', 'sleeping-bag-tan': 'tools'}
PROJECTILES = {'ballista-bolt', 'mortar-shell', 'potato', 'rocket', 'rocket-small', 'rocket-tiny', 'sonic-wave',
               'tank-shell', 'twin-tracer'}

VFX_COMBAT = {'combat-bullet-impact', 'combat-melee-hit', 'combat-muzzle-flash', 'fireball-burst', 'grenade-explosion',
              'rocket-explosion', 'molotov-fire', 'poison-ball-splash', 'smash-cardboard', 'smash-metal', 'smash-wood'}
VFX_PLAYER = {'move-dash-trail', 'move-dust', 'move-roll-burst'}

ANIMALS = {'bat', 'crow', 'deer', 'rodent'}
SIZE_PREFIX = re.compile(r'^\d+x\d+-')


def strip_size(name: str) -> str:
    return SIZE_PREFIX.sub('', name)


def flatten(tree, prefix=''):
    for k, v in tree.items():
        path = f'{prefix}{k}'
        if isinstance(v, dict):
            yield from flatten(v, path + '/')
        else:
            yield path


def is_solid(obj) -> bool:
    if obj.get('footprint'):
        return True
    return any(t.get('solid') for t in (obj.get('tiles') or {}).values())


def sheet_json(rel_png_or_json: str):
    """The sheet JSON a static/interactable PNG or JSON belongs to, and the sheet's name (no size prefix)."""
    p = Path(rel_png_or_json)
    stem = strip_size(p.stem)
    for j in (V1 / p.parent / f'{stem}.json', V1 / p.parent / f'{p.stem}.json'):  # `16x16-indoor-rooms.json`
        if j.exists():
            return j, stem
    return None, stem


def item_dest(folder: str, item: str) -> str:
    if folder == 'projectile-weapons':
        if item.startswith('ammo-'):
            return f'items/ammo/{item}'
        if item in PROJECTILES:
            return f'world/shared/projectiles/{item}'
        return f'items/weapons/{item}'
    if folder in ('handheld-weapons', 'throwables'):
        return f'items/weapons/{item}'
    if folder == 'misc':
        if ITEM_KEYS.search(item):
            return f'items/keys/{item}'
        if item in ITEM_MATERIALS:
            return f'items/materials/{item}'
        if item in ITEM_QUEST:
            return f'items/quest-items/{item}'
        return '?'
    if folder == 'placeables':
        # The v1 art is the inventory icon: it goes to its item category. The placed-in-world sprite is
        # separate art that isn't drawn yet (PLACEABLE_TODO): world/shared/placeables/sprite-placeholder.
        return f'items/{PLACEABLE_ICON_CATEGORY[item]}/{item}'
    return {'armor': 'items/armor', 'consumables': 'items/consumables', 'tools': 'items/tools'}[folder] + f'/{item}'


def split_sheet(json_path: Path, solid_dest: str, flat_dest: str):
    """One v2 file per object: solid objects to `solid_dest`, the rest to `flat_dest`."""
    sheet = json.loads(json_path.read_text())
    out = defaultdict(list)
    for name, obj in (sheet.get('objects') or {}).items():
        out[solid_dest if is_solid(obj) else flat_dest].append(OBJECT_RENAMES.get((json_path.stem, name), name))
    return {'split': {folder: sorted(names) for folder, names in out.items()}}


# Trailing frame-name tokens that are a state or facing of one object, not part of its name.
FRAME_STATE_TOKENS = {'closed', 'open', 'opened', 'highlight', 'smashed', 'looted', 'locked', 'blocked', 'broken',
                      'empty', 'full', 'north', 'south', 'east', 'west', 'n', 's', 'e', 'w', 'h', 'v', 'door'}


def frame_objects(frames) -> list[str]:
    """Groups an atlas's frames into objects: `wooden-crate-closed-south` -> `wooden-crate`."""
    names = set()
    for frame in frames:
        tokens = frame.split('-')
        while len(tokens) > 1 and (tokens[-1] in FRAME_STATE_TOKENS or tokens[-1].isdigit()):
            tokens.pop()
        names.add('-'.join(tokens))
    return sorted(names)


def split_all(json_path, dest: str):
    """Every object of the sheet (or every frame group of an atlas) to one v2 folder, one file each."""
    if json_path is None:
        return '?'
    sheet = json.loads(json_path.read_text())
    names = sorted(sheet['objects']) if sheet.get('objects') else frame_objects(sheet.get('frames') or {})
    return {'split': {dest: names}}


def static_dest(rel: str):
    json_path, stem = sheet_json(rel)
    ext = Path(rel).suffix
    if stem in UNSURE_SHEETS:
        return {'?': UNSURE_SHEETS[stem]}
    if stem.startswith('buildings-'):
        return split_all(json_path, 'world/outdoor/structures/buildings')
    if stem.startswith(('outdoor-walls', 'fences')):
        return f'world/outdoor/structures/walls-fence/{stem}{ext}'
    if stem.startswith(('indoor-rooms', 'indoor-bevel', 'indoor-nibble', 'indoor-wall-extras')) or stem == 'indoor-rooms':
        return f'world/indoor/interior-walls/{stem}{ext}'
    if stem.startswith(('indoor-ledges', 'ledges', 'water-ledges')):
        return f'world/shared/cliffs-ledges/{stem}{ext}'
    if stem.startswith('void-ledges'):
        return f'world/shared/voids/{stem}{ext}'
    if stem == 'building-and-door':  # the grayscale shell buildings are stamped from, kept whole
        return f'world/outdoor/structures/buildings/{stem}{ext}'
    if stem == 'decals':  # outdoor ground decals: blood, oil, scorch, litter, casings, manholes, drains
        return split_all(json_path, 'world/outdoor/biome/decor')
    if stem == 'wall-decals':
        return f'world/indoor/interior-wall-decals/{stem}{ext}'
    if json_path is None:
        return '?'
    if stem in BIOME_SHEETS:
        return split_sheet(json_path, 'world/outdoor/biome/props', 'world/outdoor/biome/decor')
    if stem in OUTDOOR_DECAL_SHEETS:
        return split_sheet(json_path, 'world/outdoor/biome/props', 'world/outdoor/biome/decor')
    if stem in OUTDOOR_PROP_SHEETS:
        return split_sheet(json_path, 'world/outdoor/structures/props', 'world/outdoor/biome/decor')
    # Everything else in static/ is a place's furniture/props set placed indoors.
    return split_sheet(json_path, 'world/indoor/props', 'world/indoor/decor')


def interactable_dest(rel: str):
    json_path, stem = sheet_json(rel)
    if stem.startswith('buildings-') or stem in ('cave-entrances', 'mine-entrances', 'mine-adit'):
        return split_all(json_path, 'world/outdoor/structures/building-doors')
    if stem in ('doors-boarded', 'side-doors'):
        return split_all(json_path, 'world/outdoor/structures/building-doors')
    if stem == 'doorway':
        return split_all(json_path, 'world/indoor/interior-doors')
    if stem == 'doors':
        # indoor-* sit on interior walls; outdoor-* are district doors in the outdoor walls; type-* are the
        # InteractableRegistry defaults, drawn on the building template, so they live with the building doors.
        frames = json.loads(json_path.read_text())['frames']
        homes = {'doors-indoor': 'world/indoor/interior-doors', 'doors-outdoor': 'world/outdoor/structures/walls-fence',
                 'doors-type': 'world/outdoor/structures/building-doors'}
        out = defaultdict(list)
        for frame in frames:
            out[homes['-'.join(frame.split('-')[:2])]].append(frame)
        return {'split': {folder: frame_objects(group) for folder, group in sorted(out.items())}}
    if stem in ('bunker-hatch', 'cellar-hatch', 'ladder-holes', 'manholes'):
        return split_all(json_path, 'world/shared/holes')
    if stem in ('vertical-links', 'vent-links', 'mine-links'):
        return split_all(json_path, 'world/indoor/hole-interiors')
    if stem in ('loot-containers', 'grayscale-containers'):
        return split_all(json_path, 'world/shared/containers')
    if stem == 'chain-link-fence':
        return f'world/outdoor/structures/walls-fence/{stem}{Path(rel).suffix}'
    if stem in ('generators', 'signs'):
        return split_all(json_path, 'world/outdoor/structures/props')
    return '?'


def character_dest(parts):
    # parts: ['characters', <group>, (<id>,) <file>]
    group = parts[1]
    if group == 'player':
        base = 'world/characters/player'
        ident = None
    elif group == 'enemy':
        ident = parts[2]
        base = f"world/characters/hostile/{'bosses' if 'boss' in ident else 'enemies'}/{ident}"
    elif group == 'dog':
        ident = parts[2]
        base = f'world/characters/passive/npc/{ident}'
    elif group in ANIMALS:
        ident = '/'.join(parts[2:-1]) or group
        base = f'world/characters/passive/animals/{ident}'
    else:
        return '?'
    sub = parts[3:-1] if group != 'player' else parts[2:-1]
    if group in ANIMALS:
        sub = []
    f = parts[-1]
    if re.search(r'(portrait|potrait|profile-pic)', f):  # keeps its name: the game builds it from the folder
        return f'{base}/{f}'
    if f.endswith('_CREDIT.txt'):
        return f'{base}/{f}'
    if sub:  # e.g. enemy/swamp-lurker-zombie/plop/*
        return {'merge': f'{base}/sprite-sheet', 'note': f'sub-animation {"/".join(sub)}'}
    return {'merge': f'{base}/sprite-sheet'}


def dest_for(rel: str):
    parts = rel.split('/')
    top, f = parts[0], parts[-1]
    stem, ext = Path(f).stem, Path(f).suffix
    if rel in DELETES:
        return {'delete': DELETES[rel]}
    if top == 'branding':
        return {'logo-medium-outline.png': 'ui/branding/logo.png', 'title-screen-bg.png': 'ui/branding/title-screen-bg.png'}[f]
    if top == 'cutscene':
        return f'ui/cutscenes/{f}'
    if top == 'characters':
        return character_dest(parts)
    if top == 'mounted-weapons':
        return f'world/shared/mounted-weapons/{parts[1]}/{strip_size(f).replace("-sheet", "")}'
    if top == 'items':
        if len(parts) == 2:
            return {'retire': 'replaced by each v2 folder\'s own sprite-placeholder.{png,json}'}
        d = item_dest(parts[1], stem)
        return d if d == '?' else f'{d}{ext}'
    if top == 'vfx':
        name = parts[1]
        folder = ('world/shared/vfx/combat' if name in VFX_COMBAT
                  else 'world/characters/player/vfx' if name in VFX_PLAYER else 'world/shared/vfx')
        return f'{folder}/{name}{ext}'
    if top == 'effects':
        name = strip_size(stem).replace('-sheet', '')
        folder = 'world/shared/vfx/combat' if name == 'blood' else 'world/shared/vfx'
        return f'{folder}/{name}{ext}'
    if top == 'hud':
        name = strip_size(stem).replace('-sheet', '')
        if name.startswith('buff-icons') or name == 'debuff-icons':
            folder = 'buffs' if name.startswith('buff') else 'debuffs'
            frames = json.loads((V1 / 'hud' / f'{name}.json').read_text())['frames']
            return {'split': {f'ui/icons/status-effects/{folder}': sorted(frames)}}
        return {'crosshair': f'ui/hud/crosshair/crosshair{ext}', 'loading-brain-v5': f'ui/screens/loading/loading-brain{ext}',
                'key-hint-icons': f'ui/hud/key-hints/key-hint-icons{ext}', 'map-marker-icons': f'ui/hud/map/map-marker-icons{ext}',
                'military-grid-tile': f'ui/hud/map/military-grid-tile{ext}'}.get(name, f'ui/hud/icons/{name}{ext}')
    if top == 'ui':
        if parts[1] == 'guide':
            return f'ui/screens/guide/{f}'
        name = strip_size(stem)
        if name.startswith('silhouette-'):
            return f'ui/icons/equip-slots/{name.removeprefix("silhouette-")}{ext}'
        if name.startswith('icon-'):
            return f'ui/icons/inventory-filters/{name.removeprefix("icon-")}{ext}'
        if name == 'radar-badge':
            return f'ui/hud/map/{name}{ext}'
        if name.startswith('world-'):
            return f'ui/prompts/{name.removeprefix("world-")}{ext}'
        return f'ui/chrome/{name}{ext}'
    if top == 'tiles' and parts[1] == 'ground':
        if f == 'tilesets.json':
            return 'world/tilesets.json'
        name = strip_size(stem)
        if stem in GROUND_RENAMES:
            return f'{GROUND_RENAMES[stem]}{ext}'
        if name in GROUND_TERRAIN:
            return f'world/outdoor/biome/terrain/{name}{ext}'
        if name in GROUND_PATHS:
            return f'world/outdoor/biome/path-roads/{name}{ext}'
        if name in GROUND_WATER:
            return f'world/shared/water/{name}{ext}'
        if GROUND_FLOOR_DECOR_RE.search(name):
            return f'world/indoor/interior-floor-decor/{name}{ext}'
        return f'world/indoor/interior-floors/{name}{ext}'
    if top == 'tiles' and parts[2] == 'static':
        return static_dest(rel)
    if top == 'tiles' and parts[2] == 'interactable':
        return interactable_dest(rel)
    return '?'


def whole_file(rel: str, dest):
    """Decision (2026-10-13): sheets are moved whole, not split or merged. A split sheet goes to the folder
    holding most of its objects (renamed without its size prefix); a character's per-animation sheets go
    into its v2 folder under their own names. Splitting/merging is later work in the tools."""
    if isinstance(dest, dict) and isinstance(dest.get('split'), dict):
        folder = max(dest['split'], key=lambda f: len(dest['split'][f]) if isinstance(dest['split'][f], list) else 0)
        p = Path(rel)
        return f'{folder}/{strip_size(p.stem)}{p.suffix}'
    if isinstance(dest, dict) and 'merge' in dest:
        base = dest['merge'].rsplit('/', 1)[0]
        sub = dest.get('note', '').removeprefix('sub-animation ')
        return f"{base}/{sub + '/' if sub else ''}{Path(rel).name}"
    return dest


def main():
    files = sorted([*flatten(json.loads(CHECKLIST.read_text())), *EXTRA_FILES])
    moves = {rel: whole_file(rel, dest_for(rel)) for rel in files}

    # Per-object names inside split sheets: flag any two objects that would share one v2 file.
    seen = defaultdict(list)
    for rel, dest in moves.items():
        if rel.endswith('.json') and isinstance(dest, dict) and isinstance(dest.get('split'), dict):
            for folder, names in dest['split'].items():
                if isinstance(names, list):
                    for n in names:
                        seen[f'{folder}/{n}'].append(rel)
    for rel, dest in moves.items():  # two v1 files landing on one v2 file
        if isinstance(dest, str):
            seen[dest].append(rel)
    collisions = {k: v for k, v in seen.items() if len(v) > 1}

    kinds = Counter(
        'unsure' if (d == '?' or (isinstance(d, dict) and '?' in d)) else
        next(iter(d)) if isinstance(d, dict) else 'move' for d in moves.values())
    OUT.write_text(json.dumps({
        '_readme': [
            'Every content/art-v1 file (keys match .dev/old-art-checklist.json) -> its content/art-v2 destination.',
            'string: move + rename to that path. {"split": {folder: [objects]}}: the sheet is cut into one v2 file per object.',
            '{"merge": path}: per-animation sheets combined into one v2 sprite-sheet. {"retire"|"delete": why}: not carried over.',
            '"?" or {"?": guess}: needs your call. Edit values here, or the rules in build-mapping.py and re-run.',
        ],
        '_summary': dict(kinds),
        'newFolders': NEW_FOLDERS,
        'nameCollisions': collisions,
        'moves': moves,
    }, indent=2) + '\n')
    print(OUT.relative_to(ROOT), dict(kinds), f'{len(collisions)} name collisions')


if __name__ == '__main__':
    main()
