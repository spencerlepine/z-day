"""
Indoor ledge geometry: the shape rules, the cell KEYS, the families the pieces are enumerated from, and the cut
that turns rendered placements into keyed pieces. Forked from .claude/tools/art/world/terrain/ledges/outdoor/outline.py; the drawing
itself is halfledge.py.

A placement is a LEVEL MAP {(x, y): level}, every other cell 0 — positive raised, negative an indent — with two
optional sets: `liquid` (cells whose surface is a liquid ground tile: a pool) and `cliffs` {cell: marker} (the
cells of a tall drop: 'c' a pit to a lower floor, 'v' a bottomless void, 'u' a raised block). A level is 8 screen px.

- `cell_key(R, x, y)` — the 25-bit mask of the 5x5 cells round a cell, exactly the outdoor key.
- `level_key(levels, liquid, x, y)` — the same window as letters, each cell's level from the window's lowest,
  upper case floor, lower case liquid. (Outdoor uses lower case for a hole's dirt floor: indoors a hole's floor
  is the room's own, so case carries the liquid.)
- `cliff_key(...)` — near a cliff: a window 5 wide from CLIFF_UP rows above to 2 below (a 3-row wall hangs past a
  5x5), letters, ':', then per cell '.', 'c', 'v' or 'u'.
- `add_map` asserts one key never draws two ways, so the windows can't silently be too small.

Colliders come from the level map, not the pixels (`cell_boxes`), so every corner style of a piece collides alike.
"""

import random

T = 16
H = 8                 # px a level stands
KEY_R = 2             # the key window: cells x-2..x+2, y-2..y+2
MAX_RAISE = 4
MAX_DEPTH = 3
MAX_CLIFF = 3         # rows a cliff drops (2 levels a row)
CLIFF_UP = MAX_CLIFF + 1


def rect(x0, y0, x1, y1):
    return {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}


def frame(cells, margin=3):
    xs, ys = [x for x, _ in cells], [y for _, y in cells]
    return rect(min(xs) - margin, min(ys) - margin, max(xs) + margin, max(ys) + margin)


# ─────────────────────────────────────────────────────────────────────────────
# Rules
# ─────────────────────────────────────────────────────────────────────────────

def mask_problems(R):
    """Every cell in a 2x2 block of R (no one-cell arms), and no cells touching only diagonally."""
    out = []
    has = lambda x, y: (x, y) in R
    for (x, y) in R:
        if not any(all(has(x + dx + i, y + dy + j) for i in (0, 1) for j in (0, 1)) for dx in (-1, 0) for dy in (-1, 0)):
            out.append(f'one-cell arm at {(x, y)}')
    if R:
        xs, ys = [x for x, _ in R], [y for _, y in R]
        for x in range(min(xs) - 1, max(xs) + 1):
            for y in range(min(ys) - 1, max(ys) + 1):
                a, b, c, d = has(x, y), has(x + 1, y), has(x, y + 1), has(x + 1, y + 1)
                if (a and d and not b and not c) or (b and c and not a and not d):
                    out.append(f'cells touching only diagonally at {(x, y)}')
    return out


def symmetric_problems(levels):
    """
    For every threshold t, both {level >= t} and the rest of the frame obey `mask_problems`: no one-cell arm of a
    level (a 6 px walkway between two lips) and no one-cell ridge of floor between two drops (2 px). This is what
    the outdoor 'one-cell face' and 'sandwiched face' rules become with the face inside its own cell.
    """
    out = []
    box = frame(levels)
    at = lambda c: levels.get(c, 0)
    for t in sorted({at(c) for c in box})[1:]:
        hi = {c for c in box if at(c) >= t}
        out += [f'level >= {t}: {p}' for p in mask_problems(hi)]
        out += [f'level < {t}: {p}' for p in mask_problems(box - hi)]
    return out


def nest_problems(levels):
    """Each level inside the one below on all eight sides, both ways from the floor: the pyramid rings."""
    out = []
    at = lambda c: levels.get(c, 0)
    for (x, y), v in levels.items():
        if v == 0:
            continue
        step = 1 if v > 0 else -1
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                n = at((x + dx, y + dy))
                if (n - v) * step < -1 or (v - n) * step > 1:
                    out.append(f'level {v} at {(x, y)} not inside level {v - step}')
                    return out
    return out


def liquid_problems(levels, liquid):
    out = []
    at = lambda c: levels.get(c, 0)
    for (x, y) in liquid:
        v = at((x, y))
        if v >= 0:
            out.append(f'liquid at {(x, y)} is not sunk')
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                c = (x + dx, y + dy)
                if c in liquid:
                    if at(c) != v:
                        out.append(f'liquid at {(x, y)} on two levels')
                elif at(c) != v + 1:
                    out.append(f'liquid at {(x, y)}: its rim at {c} is not one level up')
    return out


def cliff_groups(levels, cliffs):
    """Per 4-connected cliff group: (cells, base level round it, its own level, marker)."""
    out, seen = [], set()
    for c in sorted(cliffs):
        if c in seen:
            continue
        group, todo = set(), [c]
        while todo:
            p = todo.pop()
            if p in group or p not in cliffs:
                continue
            group.add(p)
            x, y = p
            todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
        seen |= group
        ring = {(x + dx, y + dy) for x, y in group for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - group
        out.append((group, min(levels.get(r, 0) for r in ring), levels.get(min(group), 0), cliffs[min(group)]))
    return out


def cliff_problems(levels, cliffs):
    """A cliff: one level all round, a drop of 2N levels (N rows, N <= MAX_CLIFF), room for its wall to hang."""
    out = []
    at = lambda c: levels.get(c, 0)
    for g, base, lv, mark in cliff_groups(levels, cliffs):
        where = min(g)
        drop = abs(lv - base)
        if drop % 2 or not 2 <= drop <= 2 * MAX_CLIFF:
            out.append(f'cliff at {where} drops {drop} levels: 2..{2 * MAX_CLIFF}, even')
            continue
        n = drop // 2
        if any(at(c) != lv or cliffs[c] != mark for c in g):
            out.append(f'cliff at {where} is not one level')
        ring = {(x + dx, y + dy) for x, y in g for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - g
        if any(at(r) != base or r in cliffs for r in ring):
            out.append(f'cliff at {where}: the floor round it is not all one level')
        if (mark == 'u') != (lv > base):
            out.append(f'cliff at {where}: a raised block is marked u, a pit c (to a floor) or v (a void)')
        out += [f'cliff at {where}: {p}' for p in mask_problems(g)]
        # The wall hangs from the higher side's south edges 16 n - 8 px into the lower cells.
        need = n + (0 if mark == 'v' else 1)
        if lv < base:
            # A pit: below every north rim, `need` pit rows.
            for (x, y) in g:
                if (x, y - 1) in g:
                    continue
                if not all((x, y + k) in g for k in range(need)):
                    out.append(f'cliff at {where}: pit too shallow for its {n}-row wall at {(x, y)}')
                    break
        else:
            for (x, y) in g:
                if (x, y + 1) in g:
                    continue
                for k in range(1, need + 1):
                    for dx in (-1, 0, 1):
                        c = (x + dx, y + k)
                        if c not in g and (at(c) != base or c in cliffs):
                            out.append(f'cliff at {where}: its wall at {c} is not on its base')
                    if (x, y + k) in g:
                        out.append(f'cliff at {where}: wall sandwiched at {(x, y + k)}')
    return out


def problems(levels, liquid=frozenset(), cliffs=None):
    """Why a placement can't be drawn (empty if it can). The map generator applies the same rules."""
    cliffs = cliffs or {}
    values = set(levels.values()) | {0}
    out = []
    if not cliffs and (max(values) > MAX_RAISE or -min(values) > MAX_DEPTH):
        out.append(f'levels {min(values)}..{max(values)} outside -{MAX_DEPTH}..{MAX_RAISE}')
    out += symmetric_problems(levels)
    if cliffs:
        out += cliff_problems(levels, cliffs)
    else:
        out += nest_problems(levels)
    out += liquid_problems(levels, liquid)
    return out


# ─────────────────────────────────────────────────────────────────────────────
# Keys
# ─────────────────────────────────────────────────────────────────────────────

def cell_key(R, x, y):
    """The 25-bit key of cell (x, y): its 5x5 mask neighbourhood, row-major from (x-2, y-2)."""
    k = 0
    bit = 0
    for dy in range(-KEY_R, KEY_R + 1):
        for dx in range(-KEY_R, KEY_R + 1):
            if (x + dx, y + dy) in R:
                k |= 1 << bit
            bit += 1
    return k


def letters(levels, liquid, cells):
    window = [levels.get(c, 0) for c in cells]
    low = min(window)
    return ''.join(chr((ord('a') if c in liquid else ord('A')) + v - low) for c, v in zip(cells, window))


def window5(x, y):
    return [(x + dx, y + dy) for dy in range(-KEY_R, KEY_R + 1) for dx in range(-KEY_R, KEY_R + 1)]


def cliff_window(x, y):
    return [(x + dx, y + dy) for dy in range(-CLIFF_UP, KEY_R + 1) for dx in range(-KEY_R, KEY_R + 1)]


def level_key(levels, liquid, x, y):
    return letters(levels, liquid, window5(x, y))


def near_cliff(cliffs, x, y):
    return any(c in cliffs for c in cliff_window(x, y))


def cliff_key(levels, liquid, cliffs, x, y):
    cells = cliff_window(x, y)
    return letters(levels, liquid, cells) + ':' + ''.join(cliffs.get(c, '.') for c in cells)


def keyed_cells(levels, cliffs=None):
    """The cells a placement draws into: within one of any raised or sunk cell, and MAX_CLIFF + 1 rows below."""
    near = set()
    down = MAX_CLIFF + 1 if cliffs else 1
    for (x, y), v in levels.items():
        if v == 0:
            continue
        for dx in (-1, 0, 1):
            for dy in range(-1, down + 1):
                near.add((x + dx, y + dy))
    return sorted(near)


# ─────────────────────────────────────────────────────────────────────────────
# Colliders: from the level map
# ─────────────────────────────────────────────────────────────────────────────

FACE_BOX_Y = H        # a face starts at its higher cell's mid-line
STRIP = 5             # a side strip's width, a north strip's height


def cell_boxes(levels, cliffs, x, y):
    """
    The collider boxes of cell (x, y), [x, y, w, h] tile-local. A face (its south neighbour lower) from y 8 down,
    hanging on into the cells below a drop of more than one level; a north edge from y 1 (walk-behind); west and
    east strips; a small corner box where only a diagonal is lower (the pinhole two strips leave); a void cell whole.
    """
    cliffs = cliffs or {}
    at = lambda cx, cy: levels.get((cx, cy), 0)
    if cliffs.get((x, y)) == 'v':
        return [[0, 0, T, T]]
    v = at(x, y)
    boxes = []
    # Faces hanging here: from this cell, and from cells up to MAX_CLIFF rows above.
    for k in range(0, MAX_CLIFF + 1):
        top = at(x, y - k)
        below = at(x, y - k + 1)
        drop = top - below
        if drop <= 0:
            continue
        y0, y1 = H - k * T, H + H * drop - k * T          # the face's extent, in this cell's px
        y0, y1 = max(0, y0), min(T, y1)
        if y0 < y1 and (k == 0 or all(at(x, y - j) < top for j in range(0, k))):
            boxes.append([0, y0, T, y1 - y0])
    face = any(b[1] + b[3] >= T for b in boxes) and v > at(x, y + 1)
    if at(x, y - 1) < v:
        boxes.append([0, 1, T, STRIP])
    if at(x - 1, y) < v:
        boxes.append([0, 0, STRIP, H if face else T])
    if at(x + 1, y) < v:
        boxes.append([T - STRIP, 0, STRIP, H if face else T])
    if at(x + 1, y - 1) < v and at(x + 1, y) >= v and at(x, y - 1) >= v:
        boxes.append([T - STRIP, 0, STRIP, STRIP + 1])
    if at(x - 1, y - 1) < v and at(x - 1, y) >= v and at(x, y - 1) >= v:
        boxes.append([0, 0, STRIP, STRIP + 1])
    out = []
    for b in boxes:
        if b not in out and not any(o[0] <= b[0] and o[1] <= b[1] and o[0] + o[2] >= b[0] + b[2] and o[1] + o[3] >= b[1] + b[3] for o in out):
            out.append(b)
    return out


def cell_edges(levels, x, y):
    """Which sides of a cell are a drop edge (its neighbour lower): the hook for a later railing pass."""
    at = lambda cx, cy: levels.get((cx, cy), 0)
    v = at(x, y)
    return ''.join(s for s, (dx, dy) in zip('nesw', ((0, -1), (1, 0), (0, 1), (-1, 0))) if at(x + dx, y + dy) < v)


# ─────────────────────────────────────────────────────────────────────────────
# Families: rooms are small, so are these
# ─────────────────────────────────────────────────────────────────────────────

def stair_cut(R, corner, size, x0, y0, x1, y1, tread=1):
    """Remove a stair-stepped triangle of `size` cells from one corner of the box (the diagonal shapes)."""
    for i in range(size * tread):
        for j in range(size - i // tread):
            x = x0 + i if corner in ('nw', 'sw') else x1 - i
            y = y0 + j if corner in ('nw', 'ne') else y1 - j
            R.discard((x, y))


def random_shape(rng, wmax=10, hmax=7):
    """Up to three rectangles, stair-cut corners (diagonal edges), a notch."""
    R = set()
    for n in range(rng.choice([1, 1, 2, 2, 3])):
        w, h = rng.randint(2, wmax), rng.randint(2, hmax)
        if not R:
            x0, y0 = 0, 0
        else:
            bx, by = rng.choice(sorted(R))
            x0, y0 = bx - rng.randint(0, w - 1), by - rng.randint(0, h - 1)
        part = rect(x0, y0, x0 + w - 1, y0 + h - 1)
        for corner in ('nw', 'ne', 'sw', 'se'):
            if rng.random() < 0.4 and min(w, h) > 3:
                stair_cut(part, corner, rng.randint(1, min(w, h) - 2), x0, y0, x0 + w - 1, y0 + h - 1)
        R |= part
    if R and rng.random() < 0.3:
        xs, ys = [x for x, _ in R], [y for _, y in R]
        if max(xs) - min(xs) >= 7:
            nx, nw = rng.randint(min(xs) + 2, max(xs) - 4), 2
            yy = min(ys) if rng.random() < 0.5 else max(ys) - 1
            R -= rect(nx, yy, nx + nw - 1, yy + 1)
    return R


def clean(R, rounds=60):
    """Pare a mask until it and its frame's rest obey `mask_problems`."""
    R = set(R)
    for _ in range(rounds):
        if not R:
            return R
        before = set(R)
        has = lambda x, y: (x, y) in R
        bad = {(x, y) for (x, y) in R
               if not any(all(has(x + dx + i, y + dy + j) for i in (0, 1) for j in (0, 1)) for dx in (-1, 0) for dy in (-1, 0))}
        for (x, y) in R:
            if has(x + 1, y + 1) and not has(x + 1, y) and not has(x, y + 1):
                bad.add((x, y))
            if has(x - 1, y + 1) and not has(x - 1, y) and not has(x, y + 1):
                bad.add((x, y))
        R -= bad
        if R:
            box = frame(R)
            rest = box - R
            hr = lambda x, y: (x, y) in rest
            fill = {(x, y) for (x, y) in rest
                    if not any(all(hr(x + dx + i, y + dy + j) for i in (0, 1) for j in (0, 1)) for dx in (-1, 0) for dy in (-1, 0))}
            R |= fill
        if R == before:
            return R
    return R


def inner(R):
    return {(x, y) for (x, y) in R if all((x + dx, y + dy) in R for dx in (-1, 0, 1) for dy in (-1, 0, 1))}


def valid_shape(rng, tries=300, **kw):
    for _ in range(tries):
        R = clean(random_shape(rng, **kw))
        if len(R) >= 4 and not mask_problems(R) and not symmetric_problems({c: 1 for c in R}):
            return R
    raise RuntimeError('no valid shape')


def random_level_map(rng, tries=300):
    """
    A placement of the ledge family: a base shape, levels nested inside it 1-3 high (pyramid rings), as a raised
    area or an indent; an indent's deepest level may be a liquid pool. Returns (levels, liquid).
    """
    for _ in range(tries):
        base = valid_shape(rng, wmax=12, hmax=9)
        levels = {c: 1 for c in base}
        current = base
        for k in range(2, rng.choice([1, 2, 2, 3, 3]) + 1):
            room = inner(current)
            if not room:
                break
            if rng.random() < 0.6:
                xs, ys = [x for x, _ in room], [y for _, y in room]
                w = rng.randint(min(2, max(xs) - min(xs) + 1), max(xs) - min(xs) + 1)
                h = rng.randint(min(2, max(ys) - min(ys) + 1), max(ys) - min(ys) + 1)
                x0, y0 = rng.randint(min(xs), max(xs) - w + 1), rng.randint(min(ys), max(ys) - h + 1)
                part = rect(x0, y0, x0 + w - 1, y0 + h - 1)
                for corner in ('nw', 'ne', 'sw', 'se'):
                    if rng.random() < 0.3 and min(w, h) > 3:
                        stair_cut(part, corner, rng.randint(1, min(w, h) - 2), x0, y0, x0 + w - 1, y0 + h - 1)
                part &= room
            else:
                part = set(room)
            part = clean(part) & room
            if len(part) < 4 or mask_problems(part):
                break
            for c in part:
                levels[c] = k
            current = part
        liquid = set()
        if rng.random() < 0.5:
            levels = {c: -v for c, v in levels.items()}
            if rng.random() < 0.45:
                deepest = min(levels.values())
                liquid = {c for c, v in levels.items() if v == deepest}
        if not problems(levels, liquid):
            return levels, liquid
    raise RuntimeError('no valid level map')


def random_cliff_map(rng, tries=300):
    """A placement of the cliff family: a pit 1-3 rows deep to a lower floor or a void, or a block 1-2 rows up."""
    for _ in range(tries):
        kind = rng.choice(['pit', 'pit', 'void', 'void', 'block'])
        n = rng.choice([1, 2, 3]) if kind != 'block' else rng.choice([1, 2])
        cells = valid_shape(rng, wmax=10, hmax=8)
        if kind == 'block':
            levels, cliffs = {c: 2 * n for c in cells}, {c: 'u' for c in cells}
        else:
            levels, cliffs = {c: -2 * n for c in cells}, {c: 'v' if kind == 'void' else 'c' for c in cells}
        if not problems(levels, cliffs=cliffs):
            return levels, cliffs
    raise RuntimeError('no valid cliff map')


# ─────────────────────────────────────────────────────────────────────────────
# Cut: a rendered placement into keyed pieces
# ─────────────────────────────────────────────────────────────────────────────

def add_map(levels, liquid, cliffs, render, tables, single=False):
    """
    Render a placement in every style (`render(levels, liquid, cliffs, x0, y0, w, h)` -> {style: keys}) and collect
    its cells. `tables` holds dicts by kind ('int', 'level', 'cliff'): key -> (pixels per style, boxes, edges), and
    the empty sets. Raises if one key ever draws two ways.
    """
    cliffs = cliffs or {}
    xs, ys = [x for x, _ in levels], [y for _, y in levels]
    x0, y0 = min(xs) - 3, min(ys) - 3
    w, h = max(xs) - x0 + 4, max(ys) - y0 + MAX_CLIFF + 6
    drawn = render(levels, liquid, cliffs, x0, y0, w, h)
    styles = list(drawn)   # render_all order: halfledge.STYLES
    cells = set(keyed_cells(levels, cliffs))
    R = {c for c, v in levels.items() if v > 0} if single else None
    if single and not R:
        R = {c for c in frame(levels) if levels.get(c, 0) == 0}   # an indent: the higher side is the floor round it
    for cy in range(h):
        for cx in range(w):
            x, y = x0 + cx, y0 + cy
            pix = tuple(tuple(drawn[s][cy * T:(cy + 1) * T, cx * T:(cx + 1) * T].flat) for s in styles)
            boxes = tuple(map(tuple, cell_boxes(levels, cliffs, x, y)))
            empty = all(all(v is None for v in p) for p in pix) and not boxes
            if (x, y) not in cells:
                if not empty:
                    raise AssertionError(f'a placement drew outside its keyed cells at {(x, y)}')
                continue
            if cliffs and near_cliff(cliffs, x, y):
                kinds = [('cliff', cliff_key(levels, liquid, cliffs, x, y))]
            else:
                kinds = [('level', level_key(levels, liquid, x, y))]
                if single and not liquid:
                    kinds.append(('int', cell_key(R, x, y)))
            entry = (pix, boxes, cell_edges(levels, x, y))
            for kind, key in kinds:
                pieces, none = tables[kind], tables[kind + '-empty']
                if empty:
                    if key in pieces:
                        raise AssertionError(f'{kind} key {key} draws both nothing and a piece')
                    none.add(key)
                    continue
                if key in none:
                    raise AssertionError(f'{kind} key {key} draws both nothing and a piece')
                if key in pieces and pieces[key] != entry:
                    raise AssertionError(f'{kind} key {key} draws two ways — the key window is not enough')
                pieces[key] = entry
