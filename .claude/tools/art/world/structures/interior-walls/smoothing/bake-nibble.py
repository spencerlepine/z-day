"""
Bakes the NIBBLE look for mass-wall rooms: a per-room tile sheet plus a patch the map generator applies.

    python3 bake-nibble.py                 # every room with mass walls
    python3 bake-nibble.py 012-001_room    # just this one
    python3 bake-nibble.py --check         # re-verify the committed patches/sheets without writing
    python3 bake-nibble.py --preview-only 012-001_room   # quick look: flat vs shaped walls of one room (default: the
                                                         # first candidate), 3x, in output/preview-only/; writes nothing else

On a mass wall's silhouette every convex 90-degree corner loses an 8x8 block and every concave corner gains one, so a
16px staircase becomes 8px steps (README.md). The wall art is a band model of the floor (bands.py): pixels whose class the
nibble does not change are copied from the flat tiles; the others are drawn from the material's own tiles. Only the 16px
cells that end up different become new tiles: one sheet `indoor-nibble-<map id>` per room, gid 20,000,001 + 1000 * k
(rooms.lock.json, append-only), and `patches/<map id>.json` says which cell takes which tile.

Run it again whenever a room's LAYOUT changes (the patch is keyed by a layout hash and is skipped, with a warning, if stale).
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import bands  # noqa: E402
import layout  # noqa: E402

STATIC = layout.STATIC
PATCHES = HERE / 'patches'
LOCK = HERE / 'rooms.lock.json'
FIRSTGID0, BLOCK = 20_000_001, 1000
CELL, HALF = 16, 8
PROTECT = 2          # cells round a door, link, arrival, the spawn or a special piece keep their square corners


def lock_k(map_id):
    lock = json.load(open(LOCK)) if LOCK.exists() else {}
    if map_id not in lock:
        lock[map_id] = max(lock.values(), default=-1) + 1
        LOCK.write_text(json.dumps(lock, indent=1, sort_keys=True) + '\n')
    return lock[map_id]


def dilate_cells(mask, r):
    out = mask.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out |= bands.shifted(mask, dy, dx)
    return out


def protected_cells(room, other):
    H, W = room['H'], room['W']
    # a corner beside furniture, a container or a prop keeps its square corner: a filled block would land under it
    p = other | room['objects']
    pts = [room['spawn']]
    for it in room['interactables']:
        pts.append((it.get('x'), it.get('y')))
        a = it.get('arrival')
        if a:
            pts.append((a.get('x'), a.get('y')))
    for x, y in pts:
        if x is not None and y is not None and 0 <= x < W and 0 <= y < H:
            p[y, x] = True
    return dilate_cells(p, PROTECT)


def flood(open_c, start):
    H, W = open_c.shape
    seen = np.zeros_like(open_c)
    if start is None or not open_c[start[1], start[0]]:
        return seen
    stack = [start]
    seen[start[1], start[0]] = True
    while stack:
        x, y = stack.pop()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < W and 0 <= ny < H and open_c[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                stack.append((nx, ny))
    return seen


def nibble(solid_c, protect, floor_c, spawn):
    """Pixel masks (before, after) for a cell mask: convex corners cut, concave corners filled, 8x8 each, away from `protect`.
    A fill blocks a whole cell for the game's path grid, so one that would cut floor off from the spawn is dropped."""
    H, W = solid_c.shape
    before = np.kron(solid_c, np.ones((CELL, CELL), bool))
    after = before.copy()
    P = np.pad(solid_c, 1, mode='edge')
    PP = np.pad(protect, 1, mode='edge')
    start = (spawn[0], spawn[1]) if spawn[0] is not None and 0 <= spawn[0] < W and 0 <= spawn[1] < H else None
    reach0 = flood(floor_c, start)
    blocked = np.zeros_like(floor_c)
    cuts = 0
    for i in range(1, H):
        for j in range(1, W):
            c = {'nw': P[i, j], 'ne': P[i, j + 1], 'sw': P[i + 1, j], 'se': P[i + 1, j + 1]}
            n = sum(c.values())
            if n not in (1, 3):
                continue
            if PP[i, j] or PP[i, j + 1] or PP[i + 1, j] or PP[i + 1, j + 1]:
                continue
            odd = next(k for k, v in c.items() if v == (n == 1))
            if n == 3:
                fy, fx = {'nw': (i - 1, j - 1), 'ne': (i - 1, j), 'sw': (i, j - 1), 'se': (i, j)}[odd]
                if reach0.any():
                    trial = blocked.copy()
                    trial[fy, fx] = True
                    reach = flood(floor_c & ~trial, start)
                    if (reach0 & ~trial & ~reach).any():
                        continue
                    blocked = trial
            top = CELL * i - (HALF if odd in ('nw', 'ne') else 0)
            left = CELL * j - (HALF if odd in ('nw', 'sw') else 0)
            after[top:top + HALF, left:left + HALF] = (n == 3)
            cuts += 1
    return before, after, cuts


def pieces_image(room, T, mask_cells=None):
    """The room as the flat tiles draw it (default pieces, no decor)."""
    H, W = room['H'], room['W']
    A = np.zeros((H * CELL, W * CELL, 4), np.uint8)
    for y in range(H):
        for x in range(W):
            n = room['piece'][y, x]
            if n and n in T.by_name:
                A[y * CELL:(y + 1) * CELL, x * CELL:(x + 1) * CELL] = T[n]
    return A


def nearest_floor(room, y, x, floor_c):
    best = None
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            yy, xx = y + dy, x + dx
            if 0 <= yy < room['H'] and 0 <= xx < room['W'] and floor_c[yy, xx]:
                d = abs(dy) + abs(dx)
                if best is None or d < best[0]:
                    best = (d, yy, xx)
    return None if best is None else best[1] * room['W'] + best[2]


STYLES = {
    'nibble': dict(sheet='indoor-nibble', patch='{id}.json', lock='{id}', word='nibble'),
    'bevel': dict(sheet='indoor-bevel', patch='{id}.bevel.json', lock='bevel:{id}', word='bevel'),
}


def bake(map_id, style='nibble'):
    room = layout.load(map_id)
    T = bands.Tiles(room['material'])
    H, W = room['H'], room['W']
    piece = room['piece']
    mass_c = np.array([[layout.is_mass(piece[y, x]) if piece[y, x] else False for x in range(W)] for y in range(H)])
    other_c = np.array([[bool(piece[y, x]) and not mass_c[y, x] for x in range(W)] for y in range(H)])
    protect = protected_cells(room, other_c)
    solid_c = mass_c | other_c
    floor_c = room['base'] & ~solid_c
    before, after, cuts = nibble(solid_c, protect, floor_c, room['spawn'])
    if not cuts:
        return None
    c0, c1 = bands.classify(before), bands.classify(after)
    A = pieces_image(room, T)
    keep = before & after & bands.same_class(c0, c1)
    N = bands.art(c1, T)
    N[keep] = A[keep]
    N[~after] = 0
    exposed = np.zeros_like(after)
    added = np.zeros_like(after)
    drawn = after
    if style == 'bevel':
        import bevel
        ys, xs = np.mgrid[0:after.shape[0], 0:after.shape[1]]
        void_px = T['void_fill'][ys % CELL, xs % CELL]
        protect_px = np.kron(protect, np.ones((CELL, CELL), bool))
        N, drawn, exposed, added = bevel.apply(N, after, c1['zone'], void_px, protect_px)
        N[~drawn] = 0

    def cell_of(mask, y, x):
        return mask[y * CELL:(y + 1) * CELL, x * CELL:(x + 1) * CELL]

    tiles, index, structure, fills, floor_from, spill = [], {}, {}, [], {}, {}
    for y in range(H):
        for x in range(W):
            new, old = cell_of(N, y, x), cell_of(A, y, x)
            if np.array_equal(new, old):
                continue
            cell = y * W + x
            carved = cell_of(before & ~after, y, x).any() or cell_of(exposed, y, x).any()
            filled = cell_of(after & ~before, y, x)
            kind = 's'
            if piece[y, x]:
                solid = T.solid.get(piece[y, x], True)
            elif filled.any():
                solid = boxes(filled)
                fills.append(cell)
            elif cell_of(added, y, x).any():
                solid, kind = False, 'p'       # an inside-corner sliver on bare floor: scenery, not a wall
            else:
                continue
            key = (new.tobytes(), json.dumps(solid, sort_keys=True), piece[y, x], kind)
            if key not in index:
                index[key] = len(tiles)
                tiles.append((new.copy(), solid, piece[y, x]))
            (spill if kind == 'p' else structure)[cell] = index[key]
            if carved and not room['base'][y, x] and piece[y, x]:
                src = nearest_floor(room, y, x, floor_c)
                if src is not None:
                    floor_from[cell] = src
    return dict(room=room, T=T, N=N, A=A, before=before, after=after, c1=c1, tiles=tiles, structure=structure, spill=spill,
                fills=fills, floor_from=floor_from, cuts=cuts, style=style)


def boxes(filled):
    """Colliders for the filled 8x8 blocks of a floor cell: one box per block, nudged to y >= 1 so the tile depth-sorts."""
    out = []
    for (y0, x0) in ((0, 0), (0, 8), (8, 0), (8, 8)):
        if filled[y0:y0 + 8, x0:x0 + 8].any():
            ys, xs = np.nonzero(filled[y0:y0 + 8, x0:x0 + 8])
            top = y0 + ys.min()
            bottom = y0 + ys.max() + 1
            top = max(1, top)
            out.append({'x': int(x0 + xs.min()), 'y': int(top), 'width': int(xs.max() - xs.min() + 1), 'height': int(bottom - top)})
    return out[0] if len(out) == 1 else out


def write(map_id, b):
    st = STYLES[b['style']]
    room, tiles = b['room'], b['tiles']
    k = lock_k(st['lock'].format(id=map_id))
    firstgid = FIRSTGID0 + BLOCK * k
    name = f'{st["sheet"]}-{map_id}'
    cols = 10
    rows = max(1, -(-len(tiles) // cols))
    sheet = np.zeros((rows * CELL, cols * CELL, 4), np.uint8)
    for i, (t, _, _) in enumerate(tiles):
        sheet[(i // cols) * CELL:(i // cols + 1) * CELL, (i % cols) * CELL:(i % cols + 1) * CELL] = t
    base = json.load(open(STATIC / '16x16-indoor-rooms.json'))
    obj = next(iter(base['objects'].values()))
    entries = {}
    for i, (t, solid, owner) in enumerate(tiles):
        entries[f'{name}-{i % cols}-{i // cols}'] = dict(
            name=f'{owner or st["word"] + "_floor"}__{st["word"]}{i}',
            description=f'{map_id} {st["word"]} tile {i}: {owner or "a floor cell"} with its corners shaped on the 8px grid.',
            gid=firstgid + i, position={'x': (i % cols) * CELL, 'y': (i // cols) * CELL}, size={'x': CELL, 'y': CELL}, solid=solid)
    doc = dict(name=name, description=f'{st["word"].capitalize()} walls of {map_id} (material {room["material"]}): generated by .claude/tools/art/world/structures/interior-walls/smoothing/bake-nibble.py, never hand-edit.',
               image=f'/sprites/tiles/objects/static/{CELL}x{CELL}-{name}.png', tileWidth=CELL, tileHeight=CELL,
               size={'x': cols, 'y': rows}, firstgid=firstgid,
               objects={name: dict(description=obj['description'], position=obj['position'], size={'x': cols, 'y': rows}, tiles=entries)})
    Image.fromarray(sheet, 'RGBA').save(STATIC / f'{CELL}x{CELL}-{name}.png')
    (STATIC / f'{name}.json').write_text(json.dumps(doc, separators=(',', ':')) + '\n')
    patch = dict(mapId=map_id, style=b['style'], layoutHash=layout.layout_hash(room), material=room['material'], sheet=name, firstgid=firstgid,
                 structure={str(c): i for c, i in sorted(b['structure'].items())},
                 floorFrom={str(c): s for c, s in sorted(b['floor_from'].items())}, fills=sorted(b['fills']),
                 spill={str(c): i for c, i in sorted(b['spill'].items())})
    PATCHES.mkdir(exist_ok=True)
    (PATCHES / st['patch'].format(id=map_id)).write_text(json.dumps(patch, indent=1) + '\n')
    return patch


def recompose(map_id, style='nibble'):
    """The room's walls rebuilt from the written patch and sheet alone: the flat tiles with the patch's cells swapped, the
    spill tiles added where the floor is bare."""
    st = STYLES[style]
    room = layout.load(map_id)
    T = bands.Tiles(room['material'])
    patch = json.load(open(PATCHES / st['patch'].format(id=map_id)))
    sheet = np.array(Image.open(STATIC / f'{CELL}x{CELL}-{patch["sheet"]}.png').convert('RGBA'))
    out = pieces_image(room, T)
    W = room['W']
    for group in ('structure', 'spill'):
        for cell, i in patch.get(group, {}).items():
            y, x = divmod(int(cell), W)
            out[y * CELL:(y + 1) * CELL, x * CELL:(x + 1) * CELL] = sheet[(i // 10) * CELL:(i // 10 + 1) * CELL, (i % 10) * CELL:(i % 10 + 1) * CELL]
    return out


def main():
    args = sys.argv[1:]
    check = '--check' in args
    styles = [args[args.index('--style') + 1]] if '--style' in args else list(STYLES)
    ids = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] != '--style')] or layout.candidates()
    if '--preview-only' in args:
        if not ids:
            raise SystemExit('no room with mass walls to preview')
        b = bake(ids[0], styles[0])
        if b is None:
            raise SystemExit(f'{ids[0]} [{styles[0]}]: nothing to shape')
        flat, shaped = b['A'], b['N']
        both = np.zeros((flat.shape[0], flat.shape[1] * 2 + 8, 4), np.uint8)
        both[:, :flat.shape[1]] = flat
        both[:, flat.shape[1] + 8:] = shaped
        img = Image.fromarray(both, 'RGBA')
        out = HERE / 'output' / 'preview-only' / f'{ids[0]}-{styles[0]}.png'
        out.parent.mkdir(parents=True, exist_ok=True)
        img.resize((img.width * 3, img.height * 3), Image.NEAREST).save(out)
        print(f'preview: {out}')
        return
    for style in styles:
        st = STYLES[style]
        for mid in ids:
            pfile = PATCHES / st['patch'].format(id=mid)
            if check:
                patch = json.load(open(pfile))
                room = layout.load(mid)
                ok = patch['layoutHash'] == layout.layout_hash(room)
                print(f'{mid} [{style}]: {"layout matches" if ok else "STALE patch"}, {len(patch["structure"])} cells')
                continue
            b = bake(mid, style)
            if b is None:
                for stale in (pfile, STATIC / f'{st["sheet"]}-{mid}.json', STATIC / f'{CELL}x{CELL}-{st["sheet"]}-{mid}.png'):
                    stale.unlink(missing_ok=True)
                print(f'{mid} [{style}]: nothing to shape')
                continue
            patch = write(mid, b)
            N = b['N']
            again = recompose(mid, style)
            changed = np.zeros(N.shape[:2], bool)
            for cell in list(b['structure']) + list(b['spill']):
                y, x = divmod(int(cell), b['room']['W'])
                changed[y * CELL:(y + 1) * CELL, x * CELL:(x + 1) * CELL] = True
            if not np.array_equal(again[changed], N[changed]):
                raise SystemExit(f'{mid} [{style}]: the written sheet does not rebuild the baked art')
            untouched = ~changed & (b['A'][..., 3] > 0)
            if not np.array_equal(again[untouched], b['A'][untouched]):
                raise SystemExit(f'{mid} [{style}]: untouched cells differ from the flat tiles')
            print(f'{mid} [{style}]: {b["cuts"]} corners, {len(b["structure"])} cells, {len(b["spill"])} slivers, {len(b["tiles"])} tiles, '
                  f'{len(b["fills"])} fills, {len(b["floor_from"])} floor patches, {patch["sheet"]} @ {patch["firstgid"]}')


if __name__ == '__main__':
    main()
