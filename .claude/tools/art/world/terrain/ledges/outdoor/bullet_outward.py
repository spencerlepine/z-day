"""Which way a cliff piece faces, for the game's directional bullet rule.

A cliff is hard from outside but not from the plateau: a bullet fired from the top flies out over it. The
game knows nothing about height, so each cliff tile carries `bulletOutward` — a compass point (n, ne, e, se,
s, sw, w, nw), the way AWAY from the raised ground — and a bullet passes it only when it travels with a
positive component along that direction (`TilesetSystem.COMPASS8`, `CombatSystem.castRay`). A corner faces
diagonally. A tile with no clear facing carries nothing and stays hard.

The facing is read from the piece's keys: the window of levels round the cell (`cliffWindow`, 5 wide, 4 rows
up, 2 down). Outward is the pull of the lower cells minus the higher ones, nearer cells counting more, over
a small reach first (one cell round; then three rows up; then the whole window), because the far cells of a
window vary between the keys one piece draws for. A piece is keyed many ways, so its facing is the most common
across them.

`python3 bullet_outward.py` stamps `bulletOutward` onto the shipped ledge and water-ledge sheets from the keys
files (the generators call `from_keys` themselves, so a rebuild keeps it).
"""
import json
import math
import sys
from collections import Counter
import subprocess
from pathlib import Path

WIDTH, UP, DOWN = 5, 4, 2
# (dx, dy) -> compass point, y down
COMPASS = {(0, -1): 'n', (1, -1): 'ne', (1, 0): 'e', (1, 1): 'se', (0, 1): 's', (-1, 1): 'sw', (-1, 0): 'w', (-1, -1): 'nw'}
# Angle (45 degree steps from east, y down) -> (dx, dy)
_STEPS = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]
# Reach tried in turn: (cells either side, rows up, rows down)
_REACH = [(1, 1, 1), (1, 3, 1), (2, UP, DOWN)]
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=Path(__file__).resolve().parent,
                           capture_output=True, text=True, check=True).stdout.strip())
sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art'))
from served_paths import object_sheet  # noqa: E402  (the shipped ledge sheets, by name)


def _level(c):
    """Ledge letters: upper case is raised ground (A lowest), lower case a hole's floor. Water: '.' shore, '~' water."""
    if c == '.':
        return 1
    if c == '~':
        return 0
    return ord(c) - 65 if c.isupper() else -(ord(c) - 96)


def _pull(levels, reach):
    rx, up, down = reach
    cx, cy = WIDTH // 2, UP
    here = _level(levels[cy * WIDTH + cx])
    sx = sy = 0.0
    for r in range(UP + DOWN + 1):
        for c in range(WIDTH):
            dx, dy = c - cx, r - cy
            if (dx, dy) == (0, 0) or abs(dx) > rx or -dy > up or dy > down:
                continue
            d = _level(levels[r * WIDTH + c]) - here
            if d:
                w = d / math.hypot(dx, dy)
                sx -= w * dx
                sy -= w * dy
    return sx, sy


def facing(levels):
    """(dx, dy) of the way a cell faces given its window's levels, or None when nothing pulls."""
    for reach in _REACH:
        sx, sy = _pull(levels, reach)
        if math.hypot(sx, sy) > 1e-6:
            return _STEPS[round(math.atan2(sy, sx) / (math.pi / 4)) % 8]
    return None


def from_keys(windows):
    """Compass point most of a piece's key windows agree on (each a string of levels), or None."""
    votes = Counter(facing(w) for w in windows)
    top, _ = votes.most_common(1)[0]
    return COMPASS[top] if top else None


def ledge_cliff_facing(cliff_keys):
    """`cliffKeys` of a ledge piece: 'levels:markers' -> compass point."""
    return from_keys([k.split(':')[0] for k in cliff_keys])


def water_cliff_facing(keys):
    """Keys of a water piece. Only a piece drawn purely for cliffs ('B2:' / 'B3:') faces anywhere."""
    if not keys or not all(k.startswith('B') for k in keys):
        return None
    return from_keys([k.split(':')[1] for k in keys])


def _dump(path, data, like):
    """Write `data` in the shape `like` (the file's text before the edit) had: indented or minified."""
    ascii_ = '\\u' in like
    text = (json.dumps(data, indent=2, ensure_ascii=ascii_) if like.startswith('{\n')
            else json.dumps(data, separators=(',', ':'), ensure_ascii=ascii_))
    path.write_text(text + '\n')


def apply():
    keys = json.loads((Path(__file__).parent / 'ledges.keys.json').read_text())
    stamped = 0
    for material, gids in keys['materials'].items():
        path = object_sheet(gids['sheet'])
        text = path.read_text()
        data = json.loads(text)
        by_gid = {gids['cliffGid'] + t['index']: t for t in keys['cliffPieces']}
        for tile in data['objects'][f'{material}-cliffs']['tiles'].values():
            entry = by_gid.get(tile['gid'])
            facing_ = ledge_cliff_facing(entry['cliffKeys']) if entry and entry.get('cliffKeys') else None
            tile.pop('bulletOutward', None)
            if facing_ and tile['solid']:
                tile['bulletOutward'] = facing_
                stamped += 1
        _dump(path, data, text)
    water = json.loads((Path(__file__).parent / 'water-ledges.keys.json').read_text())
    path = object_sheet('water-ledges')
    text = path.read_text()
    data = json.loads(text)
    for shore, entries in water['shores'].items():
        by_gid = {t['gid']: t for t in entries}
        for tile in data['objects'][shore]['tiles'].values():
            tile.pop('bulletOutward', None)
            facing_ = water_cliff_facing(by_gid[tile['gid']]['keys'])
            if facing_ and tile['solid']:
                tile['bulletOutward'] = facing_
                stamped += 1
    _dump(path, data, text)
    print(f'{stamped} cliff tiles stamped with bulletOutward')


if __name__ == '__main__':
    sys.exit(apply())
