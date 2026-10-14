"""
Shaped interior wall sheets: the flat sheets re-drawn with bevelled, rounded, broken, bumpy or rocky edges.

    python3 generate-wall-shapes.py                           # every material x shape in SHAPE_LISTS, to output/
    python3 generate-wall-shapes.py mine-rock                 # just this material
    python3 generate-wall-shapes.py --shapes rocky-low-poly   # just this shape
    python3 generate-wall-shapes.py --ship                    # also into content/art-v2/world/indoor/interior-walls (sheets) and shape-tables/
    python3 generate-wall-shapes.py --preview-only mine-rock --shapes rocky-low-poly
                                                              # quick look: one room for the first matching pair,
                                                              # output/preview-only/; no sheets or shape-tables/

Per (material, shape) it writes `indoor-rooms-<material>--<shape>` (the flat sheet's layout: each wall piece's
default tile at its base index, decor rows on shapes that allow decals, weathered twins), `indoor-wall-extras-
<material>--<shape>` (the tiles for the surroundings that change a piece, the run-piece variants and the spill tiles
the piece paints in the floor beside it) and, per shape, `shape-tables/<shape>.json`, which tells the map generator
which extras tile goes where. See README.md "Wall shapes".
"""
import copy
import json
import sys

import numpy as np
from PIL import Image

from materials import MATERIALS, shapes_of
from shapes import build
from shapes.kit import FlatKit, Template, iwg
from shapes.scene import PAD
from shapes.shipped import DECALS, SPILLS, VARIED
from template import HERE, ROOT, T
from weather import MARGIN, weather

sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art' / 'world' / 'decals'))
from matte import composite  # noqa: E402

OUTPUT, WALLS, MOCKUPS = iwg.OUTPUT, iwg.WALLS, iwg.MOCKUPS / 'shapes' / 'shipped'
TABLES = HERE / 'shape-tables'
REFERENCE = 'crypt-stone'

# One 1000-gid block per (material, shape), append-only: the sheet at 7000001 + 1000 * slot, its decor extension
# at +2,000,000 (as for the flat sheets) and its extras sheet at +4,000,000. Never reorder; add new pairs at the end.
SLOTS = [(m, s) for m, shapes in (
    *((m, ('rounded-top', 'bevel-chamfer', 'rough-damaged')) for m in ('sewer-brick', 'sewer-brick-arch', 'stone', 'gothic-stone', 'crypt-stone')),
    *((m, ('rounded-top', 'rough-damaged')) for m in ('concrete', 'concrete-shelled', 'concrete-scorched', 'bunker-concrete')),
    *((m, ('rounded-top', 'rough-damaged', 'bumpy-varying', 'rocky-low-poly')) for m in ('mine-rock', 'mine-wet-rock', 'mine-crystal', 'tunnel-rock', 'shored-earth', 'ossuary-bone')),
) for s in shapes]
FIRSTGID0, EXTRAS_OFFSET = 7_000_001, 4_000_000
CHECK_PLANS = ('suite', 'mass-2high', 'hall-corridor', 'tall-door', 'south-open-tall', '013-002_room', '003-001_room',
               '012-001_room', '013-001_room')


def firstgid(material, shape):
    return FIRSTGID0 + 1000 * SLOTS.index((material, shape))


def piece_solid(tpl, piece):
    return copy.deepcopy(next(p for p in tpl.pieces if p['name'] == piece)['solid'])


def spill_solid():
    return False


def extras_entries(tpl, lay):
    """The extras sheet's tiles, in layout order: name, description, solid."""
    out = []
    for e in lay['extras']:
        p = e['piece']
        if e['kind'] == 'ctx':
            name = f"{p}__ctx{len(out)}"
            desc = (f"{p} where its surroundings change its edges (e.g. a partition or pier meets it): {e['key']}. "
                    f"Same collider as {p}.")
            solid = piece_solid(tpl, p)
        elif e['kind'] == 'variant':
            name = f"{p}__v{e['v']}"
            desc = f"{p}, variant {e['v']}: an interchangeable look of the run piece that joins exactly as it does."
            solid = piece_solid(tpl, p)
        else:
            name = f"{p}__spill_{e['d']}" + (f"_v{e['v']}" if e['v'] else '')
            desc = (f"What {p}{' (variant %d)' % e['v'] if e['v'] else ''} paints on the floor cell to its "
                    f"{ {'s': 'south', 'e': 'east', 'w': 'west'}[e['d']] }: a bulge or footing in front of the wall. "
                    f"Placed on the wall-spill layer; not solid (it never changes which cells can be walked).")
            solid = spill_solid()
        out.append(dict(name=name, description=desc, solid=solid))
    return out


def sheet_image(tiles, cols=10):
    rows = max(1, -(-len(tiles) // cols))
    im = np.zeros((rows * T, cols * T, 4), np.uint8)
    for i, t in enumerate(tiles):
        im[(i // cols) * T:(i // cols + 1) * T, (i % cols) * T:(i % cols + 1) * T] = t
    return im, rows


def check_weathered(name, base, im, cell):
    if ((base[..., 3] == 0) != (im[..., 3] == 0)).any():
        raise SystemExit(f'{name}: weathering changed the shaped silhouette')
    edge = np.ones((T, T), bool)
    edge[MARGIN:T - MARGIN, MARGIN:T - MARGIN] = False
    if (im[edge] != base[edge]).any():
        raise SystemExit(f'{name}: weathering reaches a cell edge')


def main_sheet(tpl, kit, shape, default):
    """The shaped sheet: base pieces (default tiles), decor (decal shapes only), weathered twins."""
    mat = kit.mat
    decor = tpl.decor if shape in DECALS else []
    rows = iwg.sheet_rows(decor)
    sheet = np.zeros((rows * T, 10 * T, 4), np.uint8)
    ext = np.zeros((iwg.ext_rows(decor) * T, 10 * T, 4), np.uint8)
    images = {}
    for p in tpl.pieces:
        im = default.get(p['name'], kit.images[p['index']])
        images[p['index']] = im
        sheet[p['cy'] * T:(p['cy'] + 1) * T, p['cx'] * T:(p['cx'] + 1) * T] = im
    for d in decor:
        base = images[d['base']['index']]
        im = composite(base, d['image'])
        if ((base[..., 3] == 0) != (im[..., 3] == 0)).any():
            raise SystemExit(f"{mat['name']}--{shape} {d['name']}: decor changed the shaped silhouette")
        (ext if d['ext'] else sheet)[d['cy'] * T:(d['cy'] + 1) * T, d['cx'] * T:(d['cx'] + 1) * T] = im
    for w in tpl.weathered:
        base = images[w['base']['index']]
        im = weather(base, tpl.cells[w['base']['name']], (mat['name'], w['index']), mat.get('weather_tint'), mat.get('weather_spall'))
        im[base[..., 3] == 0] = base[base[..., 3] == 0]  # weathering only recolours: never re-opens a pixel the shape removed
        check_weathered(f"{mat['name']}--{shape} {w['name']}", base, im, tpl.cells[w['base']['name']])
        sheet[w['cy'] * T:(w['cy'] + 1) * T, w['cx'] * T:(w['cx'] + 1) * T] = im
    return Image.fromarray(sheet, 'RGBA'), (Image.fromarray(ext, 'RGBA') if len(ext) else None), decor


def describe(mat, shape):
    return (f"{mat['label']} interior walls, shape `{shape}`: the flat `indoor-rooms-{mat['name']}` sheet re-drawn by "
            f".claude/tools/art/world/structures/interior-walls/shapes (never hand-edit). Same layout, names and colliders as the flat sheet; a "
            f"piece's edges join the flat sheet's pieces only where the map generator picks them by context "
            f"(shape-tables/{shape}.json). ")


def write(dest, name, image, data):
    image.save(dest / f'{name}.png')
    (dest / f'{name}.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')


def seam_check(shaper, shape, lay, default, extra, plans):
    """The build-time check that every shaped piece meets its neighbours on its profile: floorplans and real maps,
    rebuilt from tiles alone the way the map generator lays them, must equal the shape drawn across the whole plan."""
    bad = build.ring_check(lay, default, extra)
    if bad:
        raise SystemExit(f'{shape}: variants differ on joining edges: {bad[:5]}')
    for name in CHECK_PLANS:
        if name not in plans:
            continue
        sc, rebuilt = build.rebuild(shaper, plans[name], lay, default, extra)
        layer, _ = build.SHAPES[shape](sc, 0)
        diff = (layer != rebuilt).any(-1)
        if diff.any():
            ys, xs = np.nonzero(diff)
            raise SystemExit(f"{shaper.kit.mat['name']}--{shape} {name}: tiles do not rebuild the shaped plan "
                             f"({int(diff.sum())} px, first at {xs[0] - PAD * T},{ys[0] - PAD * T})")


def mockup(shaper, shape, lay, default, extra, plans, mat):
    """A few rooms laid from the shipped tiles with the run pieces' variants mixed at random."""
    from mockup import grid, label
    pics = []
    for name in ('suite', 'mass-2high', 'hallway', '013-002_room'):
        if name not in plans:
            continue
        sc, wall = build.rebuild(shaper, plans[name], lay, default, extra,
                                 pick=lambda n, x, y: (hash((n, x, y)) * 2654435761 % 7) % 3 if shape in VARIED else 0)
        im = sc.render(wall)
        im = im.resize((im.width * 3, im.height * 3), Image.NEAREST)
        pics.append(label(im, f"{mat['label']} - {shape} - {name}"))
    MOCKUPS.mkdir(parents=True, exist_ok=True)
    grid([[p] for p in pics]).save(MOCKUPS / f"{shape}--{mat['name']}-rooms-3x.png")


def main():
    argv = sys.argv[1:]
    ship = '--ship' in argv
    only_shapes = argv[argv.index('--shapes') + 1].split(',') if '--shapes' in argv else None
    names = [a for i, a in enumerate(argv) if not a.startswith('--') and (i == 0 or argv[i - 1] != '--shapes')]
    unknown = set(names) - {m['name'] for m in MATERIALS}
    if unknown:
        raise SystemExit(f'unknown material(s): {sorted(unknown)}')
    todo = [(m, s) for m, s in SLOTS if (not names or m in names) and (not only_shapes or s in only_shapes)]
    if not todo:
        raise SystemExit('nothing to build: no (material, shape) pair matches')
    by_name = {m['name']: m for m in MATERIALS}
    for m, shapes in {m: shapes_of(m) for m in by_name}.items():
        if sorted(s for s in shapes if s != 'flat-90') != sorted(s for mm, s in SLOTS if mm == m):
            raise SystemExit(f'{m}: SHAPE_LISTS and SLOTS disagree - add the pair to SLOTS (append only)')
    tpl = Template()
    ref = build.Shaper(FlatKit(tpl, by_name[REFERENCE]))
    if '--preview-only' in argv:
        m, shape = todo[0]
        lay, plans = build.layout(ref, shape, tpl.cells)
        shaper = ref if m == REFERENCE else build.Shaper(FlatKit(tpl, by_name[m]))
        default, extra = build.render(shaper, shape, lay)
        sc, wall = build.rebuild(shaper, plans['suite'], lay, default, extra)
        im = sc.render(wall)
        out = OUTPUT / 'preview-only' / f'{m}--{shape}.png'
        out.parent.mkdir(parents=True, exist_ok=True)
        im.resize((im.width * 3, im.height * 3), Image.NEAREST).save(out)
        print(f'preview: {out}')
        return
    layouts = {}
    for shape in sorted({s for _, s in todo}):
        layouts[shape], plans = build.layout(ref, shape, tpl.cells)
        lay = layouts[shape]
        TABLES.mkdir(exist_ok=True)
        table = dict(shape=shape, ctx=lay['ctx'], variants=lay['variants'], spill=lay['spill'], extras=len(lay['extras']))
        (TABLES / f'{shape}.json').write_text(json.dumps(table, indent=1, sort_keys=True) + '\n')
        print(f"{shape}: {lay['contexts']} contexts, {len(lay['extras'])} extra tiles "
              f"({sum(e['kind'] == 'ctx' for e in lay['extras'])} context, {sum(len(v) for v in lay['variants'].values())} variant, "
              f"{len(lay['spill'])} spill)")
    OUTPUT.mkdir(exist_ok=True)
    for m, shape in todo:
        mat = by_name[m]
        shaper = ref if m == REFERENCE else build.Shaper(FlatKit(tpl, mat))
        lay = layouts[shape]
        default, extra = build.render(shaper, shape, lay)
        seam_check(shaper, shape, lay, default, extra, plans)
        sheet, ext, decor = main_sheet(tpl, shaper.kit, shape, default)
        fg = firstgid(m, shape)
        mat2 = dict(mat, name=f'{m}--{shape}', label=mat['label'])
        data = iwg.sheet_json(mat2, tpl.sheet, tpl.obj_name, tpl.obj, tpl.pieces, decor, tpl.weathered, fg, True)
        data['description'] = describe(mat, shape) + data['description'].split('. ', 1)[-1]
        tiles = extras_entries(tpl, lay)
        ex_img, ex_rows = sheet_image([np.zeros((T, T, 4), np.uint8) if t is None else t for t in extra])
        ex_name = f'indoor-wall-extras-{m}--{shape}'
        ex_fg = fg + EXTRAS_OFFSET
        ex_obj = {**{k: copy.deepcopy(v) for k, v in tpl.obj.items() if k != 'tiles'}, 'size': {'x': 10, 'y': ex_rows},
                  'tiles': {f'{ex_name}-{i % 10}-{i // 10}': dict(name=t['name'], description=t['description'], gid=ex_fg + i,
                                                                  position={'x': (i % 10) * T, 'y': (i // 10) * T},
                                                                  size={'x': T, 'y': T}, solid=t['solid'])
                            for i, t in enumerate(tiles)}}
        ex_data = dict(name=ex_name, description=describe(mat, shape) + 'This sheet holds the extra tiles: context tiles, run-piece variants and spill tiles.',
                       image=f'/art/world/indoor/interior-walls/{ex_name}.png', tileWidth=T, tileHeight=T,
                       size={'x': 10, 'y': ex_rows}, firstgid=ex_fg, objects={ex_name: ex_obj})
        for dest in [OUTPUT] + ([WALLS] if ship else []):
            write(dest, f'indoor-rooms-{m}--{shape}', sheet, data)
            if ext is not None:
                n_ext = ext.height // T
                write(dest, f'indoor-rooms-{m}--{shape}-ext', ext, iwg.ext_sheet_json(mat2, tpl.sheet, tpl.obj_name, tpl.obj, decor, fg))
            write(dest, ex_name, Image.fromarray(ex_img, 'RGBA'), ex_data)
        mockup(shaper, shape, lay, default, extra, plans, mat)
        print(f"{m}--{shape}: gids {fg}-{fg + 999}, extras {ex_fg}+{len(tiles)}" + (f", ext {fg + iwg.EXT_OFFSET}" if ext is not None else ''))
    print(f"wrote {OUTPUT}" + (f' and {WALLS}' if ship else '') + f' and {TABLES}')


if __name__ == '__main__':
    main()
