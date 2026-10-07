"""
Interior wall sheets: the grayscale `indoor-rooms` template re-skinned in every material. See README.md.

    python3 generate-interior-walls.py                            # every material, to output/ only
    python3 generate-interior-walls.py drywall concrete           # just these (mockups too)
    python3 generate-interior-walls.py --shadows-enabled false    # no baked shadows
    python3 generate-interior-walls.py --ship                     # material sheets into src/assets
    python3 generate-interior-walls.py --ship-base drywall        # overwrite the canonical
                                                                  # 16x16-indoor-rooms.* with this material
"""
import copy
import json
import sys

import numpy as np
from PIL import Image

from decor import DECOR, apply as apply_decor
from materials import MATERIALS
from mockup import PLANS, decor_plan, draw_plan, grid, label, sheet_preview
from paint import check, paint
from template import HERE, T, Cell, load_classes, load_pieces
from weather import OFFSET as WEATHERED, check as check_weathered, weather

ROOT = HERE.parent.parent
STATIC = ROOT / 'src' / 'assets' / 'sprites' / 'tiles' / 'objects' / 'static'
OUTPUT = HERE / 'output'
MOCKUPS = OUTPUT / 'mockups'

# Gid ranges: each material owns 1000 gids from its firstgid, append-only once shipped. The outdoor
# wall materials hold 50001-54xxx; interior materials start at 60001.
FIRSTGIDS = {'drywall': 60001, 'wood-panel': 61001, 'cinderblock': 62001, 'concrete': 63001,
             'wallpaper': 64001, 'clinical': 65001, 'sewer-brick': 66001, 'steel': 67001, 'stone': 68001,
             'cage': 69001, 'glass': 70001, 'wallpaper-floral': 71001, 'wallpaper-trellis': 72001,
             'drywall-painted': 73001, 'shored-earth': 74001,
             'wood-panel-dark': 75001, 'log': 76001, 'stud-plywood': 77001,
             'drywall-commercial': 78001, 'cinderblock-painted': 79001, 'diner-panel': 80001,
             'corrugated': 81001, 'scrap-patchwork': 82001, 'glass-greenhouse': 83001,
             'weathered-plank': 84001, 'military-block': 88001, 'quonset': 605001, 'quonset-olive': 606001,
             'barn-board': 610001,
             'concrete-shelled': 609001, 'concrete-scorched': 614001,
             'bunker-steel': 611001, 'bunker-concrete': 612001,
             'mine-rock': 617001, 'duct-steel': 623001, 'tunnel-rock': 621001,
             'sewer-brick-arch': 631001, 'bunker-infested': 641001,
             'gothic-stone': 642001, 'haunted-wallpaper': 643001, 'crypt-stone': 644001,
             'ossuary-bone': 645001,
             # --- mines ---
             'mine-wet-rock': 3230001, 'mine-crystal': 3231001,
             # --- end mines ---
             }

# Decor overflow: the first 100 decor tiles sit at 100-199 (rows 10-19); the next 100 at 300-399
# (rows 30-39), after the weathered rows, so no shipped gid moves; past 399 they run on (rows 40+) up
# to the material's 1000-gid block. Slots 1000-1999 live in the material's EXTENSION sheet
# (`indoor-rooms-<material>-ext`, firstgid EXT_OFFSET + the material's firstgid): slot k is its cell k - 1000.
DECOR_OVERFLOW = 300
DECOR_EXT = 1000
DECOR_END = 2000
EXT_OFFSET = 2_000_000


def decor_pieces(pieces):
    """The decor tiles' metadata: appended after the template's 100 cells, rows 10+ (append-only). An entry
    `(name, applies, at)` pins its tiles to decor indices at, at + 1, ... (a reserved slot range); the
    sequential entries skip those indices, so entries appended out of slot order never shift each other."""
    by_name = {p['name']: p for p in pieces}
    claimed = {e[2] + j for e in DECOR if len(e) > 2 for j in range(len(e[1]))}
    out = []
    k = 0
    for dname, applies, *at in DECOR:
        for j, pname in enumerate(applies):
            base = by_name[pname]
            if at:
                index = at[0] + j
            else:
                while True:
                    index = 100 + k if k < WEATHERED - 100 else DECOR_OVERFLOW + k - (WEATHERED - 100)
                    k += 1
                    if index not in claimed:
                        break
            local = index - DECOR_EXT if index >= DECOR_EXT else index
            out.append(dict(name=f'{pname}_{dname}', decor=dname, base=base, index=index, ext=index >= DECOR_EXT,
                            cx=local % 10, cy=local // 10, solid=base['solid'],
                            description=f"{base['name']} with a baked {dname.replace('_', ' ')} decal on its face — "
                                        f"same silhouette, connecting edges and collider as the base piece, which "
                                        f"its description explains. A fake window is a decal, not an opening."))
    if len({d['index'] for d in out}) != len(out):
        raise SystemExit('two decor tiles share a slot (a pinned `at` range overlaps another entry)')
    if out and max(d['index'] for d in out) >= DECOR_END:
        raise SystemExit(f'{len(out)} decor tiles overflow the decor rows (100-{WEATHERED - 1}, '
                         f'{DECOR_OVERFLOW}-{DECOR_EXT - 1}, ext {DECOR_EXT}-{DECOR_END - 1})')
    return out


def weathered_pieces(pieces):
    """The weathered twins' metadata: every named base piece again at firstgid + 200 + k, rows 20-29."""
    return [dict(name=f"{p['name']}_weathered", base=p, index=WEATHERED + p['index'], cx=p['cx'],
                 cy=WEATHERED // 10 + p['cy'], solid=p['solid'],
                 description=f"{p['name']}, weathered — grime, a water streak, a chipped cap, dust; recoloured only, "
                             f"and nothing within 2px of a cell edge, so it joins exactly as the base piece does. Same "
                             f"silhouette and collider as the base piece, which its description explains.")
            for p in pieces if not p['name'].startswith('unused_')]


SHEET_ROWS = WEATHERED // 10 + 10


def sheet_rows(decor):
    return max([SHEET_ROWS] + [d['cy'] + 1 for d in decor if not d['ext']])


def ext_rows(decor):
    return max([0] + [d['cy'] + 1 for d in decor if d['ext']])


def build(mat, classes, tones, scales, pieces, decor, weathered, shadows):
    """The material's sheet image (base, decor rows, weathered rows), its extension sheet image (decor
    slots 1000+, or None) and each piece's image by index."""
    images = {}
    cells = {}
    rows = sheet_rows(decor)
    sheet = np.zeros((rows * T, 10 * T, 4), np.uint8)
    ext = np.zeros((ext_rows(decor) * T, 10 * T, 4), np.uint8)
    for p in pieces:
        box = (slice(p['cy'] * T, (p['cy'] + 1) * T), slice(p['cx'] * T, (p['cx'] + 1) * T))
        cell = Cell(classes[box], tones[box], scales[box], p['name'])
        cells[p['name']] = cell
        im = paint(cell, mat, shadows)
        check(cell, im, mat['name'])
        images[p['index']] = im
        sheet[p['cy'] * T:(p['cy'] + 1) * T, p['cx'] * T:(p['cx'] + 1) * T] = im
    for d in decor:
        cell = cells[d['base']['name']]
        im = apply_decor(d['decor'], images[d['base']['index']], cell, d['index'])
        check(cell, im, mat['name'])
        images[d['index']] = im
        (ext if d['ext'] else sheet)[d['cy'] * T:(d['cy'] + 1) * T, d['cx'] * T:(d['cx'] + 1) * T] = im
    for w in weathered:
        cell = cells[w['base']['name']]
        base = images[w['base']['index']]
        im = weather(base, cell, (mat['name'], w['index']), mat.get('weather_tint'), mat.get('weather_spall'))
        check_weathered(cell, base, im, mat['name'])
        images[w['index']] = im
        sheet[w['cy'] * T:(w['cy'] + 1) * T, w['cx'] * T:(w['cx'] + 1) * T] = im
    return Image.fromarray(sheet, 'RGBA'), (Image.fromarray(ext, 'RGBA') if len(ext) else None), images


def tile_entries(sheet_name, pieces, extras, firstgid):
    tiles = {}
    for p in pieces + list(extras):
        tiles[f"{sheet_name}-{p['cx']}-{p['cy']}"] = {
            'name': p['name'],
            'description': p['description'],
            'gid': firstgid + (p['index'] - DECOR_EXT if p.get('ext') else p['index']),
            'position': {'x': p['cx'] * T, 'y': p['cy'] * T},
            'size': {'x': T, 'y': T},
            'solid': copy.deepcopy(p['solid']),
        }
    return tiles


def sheet_json(mat, template, obj_name, obj, pieces, decor, weathered, firstgid, shadows):
    """The material's sheet JSON: the template's tiles verbatim plus the decor and weathered rows."""
    name = f"{template['name']}-{mat['name']}"
    rows = sheet_rows(decor)
    return {
        'name': name,
        'description': f"{mat['label']} interior walls: {mat['summary']}. Generated by "
                       f"tools/interior-wall-generator from the grayscale `indoor-rooms` template — never hand-edit. "
                       f"Rows 0-9 are the template's layout, piece names, and colliders: firstgid + (indoor-rooms gid "
                       f"- {template['firstgid']}) is the same piece in this material. Rows 10+ are baked DECOR "
                       f"variants of face pieces (fake windows, posters, vents, grime) — same silhouette and collider "
                       f"as their base piece, append-only (100-199, then 300 on — rows 30+). Rows 20-29 are WEATHERED twins of the base: "
                       f"firstgid + 200 + k is piece k, grimier, joining exactly as the base does. Baked shadows "
                       f"{'on' if shadows else 'off'}.\n\n{template['description']}",
        'image': f"/sprites/tiles/objects/static/{T}x{T}-indoor-rooms-{mat['name']}.png",
        'tileWidth': T,
        'tileHeight': T,
        'size': {'x': 10, 'y': rows},
        'firstgid': firstgid,
        'objects': {f"{obj_name}-{mat['name']}": {**{k: copy.deepcopy(v) for k, v in obj.items() if k != 'tiles'},
                                                  'size': {'x': 10, 'y': rows},
                                                  'tiles': tile_entries(name, pieces, [d for d in decor if not d['ext']] + weathered, firstgid)}},
    }


def ext_sheet_json(mat, template, obj_name, obj, decor, firstgid):
    """The material's extension sheet JSON: decor slots 1000+, slot k at cell k - 1000, gid firstgid + EXT_OFFSET + k - 1000."""
    name = f"{template['name']}-{mat['name']}-ext"
    rows = ext_rows(decor)
    ext = [d for d in decor if d['ext']]
    return {
        'name': name,
        'description': f"{mat['label']} interior walls, decor slots {DECOR_EXT}+ (the `{template['name']}-{mat['name']}` "
                       f"sheet's 1000-gid block is full). Generated by tools/interior-wall-generator — never hand-edit. "
                       f"Every tile is a baked DECOR variant of a face piece of `{template['name']}-{mat['name']}`: same "
                       f"silhouette and collider as its base piece, append-only.",
        'image': f"/sprites/tiles/objects/static/{T}x{T}-indoor-rooms-{mat['name']}-ext.png",
        'tileWidth': T,
        'tileHeight': T,
        'size': {'x': 10, 'y': rows},
        'firstgid': EXT_OFFSET + firstgid,
        'objects': {f"{obj_name}-{mat['name']}-ext": {**{k: copy.deepcopy(v) for k, v in obj.items() if k != 'tiles'},
                                                      'size': {'x': 10, 'y': rows},
                                                      'tiles': tile_entries(name, [], ext, EXT_OFFSET + firstgid)}},
    }


def flag(name, default):
    if name not in sys.argv:
        return default
    v = sys.argv[sys.argv.index(name) + 1].lower()
    if v not in ('true', 'false'):
        raise SystemExit(f'{name} takes true or false')
    return v == 'true'


def main():
    argv = sys.argv[1:]
    shadows = flag('--shadows-enabled', True)
    ship = '--ship' in argv
    ship_base = argv[argv.index('--ship-base') + 1] if '--ship-base' in argv else None
    skip = {'--ship'}
    if '--shadows-enabled' in argv:
        i = argv.index('--shadows-enabled')
        skip |= {argv[i], argv[i + 1]}
    if ship_base:
        i = argv.index('--ship-base')
        skip |= {argv[i], argv[i + 1]}
    args = [a for a in argv if a not in skip and not a.startswith('--')]

    unknown = set(args) - {m['name'] for m in MATERIALS}
    if unknown:
        raise SystemExit(f'unknown material(s): {sorted(unknown)}')
    if ship_base and ship_base not in {m['name'] for m in MATERIALS}:
        raise SystemExit(f'--ship-base: unknown material {ship_base}')
    mats = [m for m in MATERIALS if not args or m['name'] in args or m['name'] == ship_base]

    classes, tones, scales = load_classes()
    template, obj_name, obj, pieces = load_pieces()
    decor = decor_pieces(pieces)
    weathered = weathered_pieces(pieces)
    by_name = {p['name']: p['index'] for p in pieces}
    by_name.update({d['name']: d['index'] for d in decor})
    MOCKUPS.mkdir(parents=True, exist_ok=True)

    template_images = {}
    tpl = np.array(Image.open(HERE / 'template' / f'{T}x{T}-indoor-rooms.png').convert('RGBA'))
    for p in pieces:
        template_images[p['index']] = tpl[p['cy'] * T:(p['cy'] + 1) * T, p['cx'] * T:(p['cx'] + 1) * T]

    by_mat = {}
    for mat in mats:
        if mat['name'] not in FIRSTGIDS:
            raise SystemExit(f"{mat['name']}: no firstgid in FIRSTGIDS")
        firstgid = FIRSTGIDS[mat['name']]
        sheet, ext, images = build(mat, classes, tones, scales, pieces, decor, weathered, shadows)
        data = sheet_json(mat, template, obj_name, obj, pieces, decor, weathered, firstgid, shadows)
        for dest in [OUTPUT] + ([STATIC] if ship else []):
            sheet.save(dest / f"{T}x{T}-indoor-rooms-{mat['name']}.png")
            (dest / f"indoor-rooms-{mat['name']}.json").write_text(json.dumps(data, separators=(',', ':')) + '\n')
            if ext is not None:
                ext.save(dest / f"{T}x{T}-indoor-rooms-{mat['name']}-ext.png")
                ext_data = ext_sheet_json(mat, template, obj_name, obj, decor, firstgid)
                (dest / f"indoor-rooms-{mat['name']}-ext.json").write_text(json.dumps(ext_data, separators=(',', ':')) + '\n')
        by_mat[mat['name']] = images
        sheet_preview(images, pieces, decor).save(MOCKUPS / f"{mat['name']}-sheet-4x.png")
        plans = PLANS + [('decor-demo', decor_plan([d['name'] for d in decor]))]
        rows = [[label(draw_plan(plan, images, by_name), f"{mat['label']} — {pname}")] for pname, plan in plans]
        grid(rows).save(MOCKUPS / f"{mat['name']}-rooms-3x.png")

        if ship_base == mat['name']:
            # Replace the canonical grayscale sheet in-game: same gids (4201-4300), names, image path —
            # every existing map keeps working, it just draws this material now. ONLY the 10x10:
            # `trees` owns 4301+, so decor rows live in the per-material sheets, never here.
            base = copy.deepcopy(template)
            base['description'] = (f"GENERATED by tools/interior-wall-generator ({mat['label']}; baked shadows "
                                   f"{'on' if shadows else 'off'}) — never hand-edit; the grayscale master lives in "
                                   f"that tool's template/. Decor variants (fake windows, posters, vents) are only in "
                                   f"the per-material `indoor-rooms-<material>` sheets.\n\n{template['description']}")
            sheet.crop((0, 0, 10 * T, 10 * T)).save(STATIC / f'{T}x{T}-indoor-rooms.png')
            (STATIC / '16x16-indoor-rooms.json').write_text(json.dumps(base, separators=(',', ':')) + '\n')
            print(f"shipped {mat['name']} as the base indoor-rooms sheet (gids {template['firstgid']}+)")
        n_ext = sum(d['ext'] for d in decor)
        print(f"{mat['name']}: gids {firstgid}-{firstgid + max(p['index'] for p in decor + weathered if not p.get('ext'))} "
              + (f"+ ext {EXT_OFFSET + firstgid}-{EXT_OFFSET + firstgid + max(d['index'] for d in decor) - DECOR_EXT} " if n_ext else '')
              + f"({len(decor)} decor, {n_ext} in ext, {len(weathered)} weathered)")

    # Side-by-side: the template and every built material on the suite plan.
    cols = {'template': template_images, **by_mat}
    rows = [[label(draw_plan(PLANS[1][1], images, by_name), name)] for name, images in cols.items()]
    grid([[r[0] for r in rows[i:i + 2]] for i in range(0, len(rows), 2)]).save(MOCKUPS / 'compare-3x.png')
    print(f"wrote {OUTPUT}" + (f' and {STATIC}' if ship or ship_base else '') + f": {', '.join(m['name'] for m in mats)}")


if __name__ == '__main__':
    main()
