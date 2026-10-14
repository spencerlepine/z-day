"""Which way an indoor cliff piece faces, for the game's directional bullet rule.

Forked from .claude/tools/art/world/terrain/ledges/outdoor/bullet_outward.py (same rule, same window: 5 wide, 4 rows up, 2 down): a
cliff tile carries `bulletOutward`, the compass point away from the higher floor, and a bullet passes it only when
it heads that way — a shot from the high side flies out over the drop, one from below stops on the wall. Half-height
pieces never stop a bullet (their objects carry `bulletCanPenetrate`). The facing is read from a piece's
`cliffKeys`; the indoor alphabet is upper case floor, lower case liquid, the letter its level either way.
"""
import math
from collections import Counter

WIDTH, UP, DOWN = 5, 4, 2
COMPASS = {(0, -1): 'n', (1, -1): 'ne', (1, 0): 'e', (1, 1): 'se', (0, 1): 's', (-1, 1): 'sw', (-1, 0): 'w', (-1, -1): 'nw'}
_STEPS = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]
_REACH = [(1, 1, 1), (1, 3, 1), (2, UP, DOWN)]


def _level(c):
    return ord(c.lower()) - 97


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
    for reach in _REACH:
        sx, sy = _pull(levels, reach)
        if math.hypot(sx, sy) > 1e-6:
            return _STEPS[round(math.atan2(sy, sx) / (math.pi / 4)) % 8]
    return None


def cliff_facing(cliff_keys):
    """`cliffKeys` of a piece ('letters:markers') -> the compass point most of them agree on, or None."""
    votes = Counter(facing(k.split(':')[0]) for k in cliff_keys)
    top, _ = votes.most_common(1)[0]
    return COMPASS[top] if top else None
