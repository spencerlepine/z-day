#!/usr/bin/env python3
"""Writes the north-south warehouse pallet-rack runs (1x4): warehouse-props' orange-upright rack
drawn running away from the camera (stocked / sparse / empty). A turned copy of the horizontal run
would show only its top deck, so these are built for the view: side beams per level, wire-mesh
decks, the top tier's loads seen from above and the lower tiers through the south end frame.
Run: python3 rack-vertical-gen.py"""
YS = [0.12, 1.36, 2.6, 3.84]            # frame lines, south to north (3 bays)
LEVELS = [0.5, 0.98, 1.4]               # beam heights
X = 0.27

def b(c, h, mat, group='rack', extra=''):
    return f"  - {{group: {group}, mat: {mat}, box: {{c: [{c[0]:.3f}, {c[1]:.3f}, {c[2]:.3f}], half: [{h[0]:.3f}, {h[1]:.3f}, {h[2]:.3f}]}}{extra}}}"

def load(kind, y, z, i):
    """one pallet load centred in a bay at deck height z; returns parts."""
    out = [b([0, y, z + 0.05], [0.24, 0.5, 0.05], 'pallet', 'goods')]
    zt = z + 0.1
    if kind == 'wrap':
        out.append(f"  - group: goods\n    mat: card\n    box: {{c: [0, {y:.3f}, {zt + 0.15:.3f}], half: [0.22, 0.46, 0.15], radius: 0.02}}\n    regions:\n"
                   f"      - {{where: \"((y + 10 + z) % 0.3) < 0.1\", mat: wrap}}")
    elif kind == 'drums':
        for dy in (-0.25, 0.25):
            out.append(f"  - {{group: goods, mat: drum, cone: {{a: [0, {y + dy:.3f}, {zt:.3f}], b: [0, {y + dy:.3f}, {zt + 0.26:.3f}], r1: 0.18, r2: 0.18}}}}")
    elif kind == 'cartons':
        out.append(f"  - group: goods\n    mat: card\n    box: {{c: [0, {y - 0.2:.3f}, {zt + 0.12:.3f}], half: [0.21, 0.24, 0.12]}}\n    regions:\n"
                   f"      - {{where: \"abs(x) < 0.03\", mat: tape}}")
        out.append(b([0.02, y + 0.28, zt + 0.1], [0.18, 0.18, 0.1], 'card', 'goods'))
    elif kind == 'tote':
        out.append(f"  - {{group: goods, mat: tote, box: {{c: [0, {y:.3f}, {zt + 0.12:.3f}], half: [0.2, 0.36, 0.12], radius: 0.02}}}}")
    return out

PLANS = {
    'stocked': {2: ['wrap', 'drums', 'cartons'], 1: ['cartons', 'wrap', 'tote'], 0: ['drums', 'wrap', 'cartons']},
    'sparse': {2: [None, 'cartons', None], 1: ['tote', None, None], 0: [None, None, 'wrap']},
    'empty': {2: [None, None, None], 1: [None, None, None], 0: [None, None, None]},
}
DESC = {'stocked': 'every level loaded with shrink-wrapped pallets, cartons, blue drums, totes',
        'sparse': 'picked over, a few loads left', 'empty': 'stripped bare, mesh decks empty'}

for kind, plan in PLANS.items():
    parts = []
    for y in YS:
        for x in (-X, X):
            parts.append(b([x, y, 0.72], [0.035, 0.035, 0.72], 'upright'))
        parts.append(b([0, y, 0.72], [X, 0.02, 0.015], 'upright') if y == YS[0] else b([0, y, 1.0], [X, 0.02, 0.015], 'upright'))
    for zi, z in enumerate(LEVELS):
        for x in (-X, X):
            parts.append(b([x, 1.98, z], [0.03, 1.86, 0.03], 'beam'))
        # wire-mesh deck: a lattice, the gaps see-through
        parts.append(f"  - {{group: deck, mat: mesh, box: {{c: [0, 1.98, {z + 0.01:.3f}], half: [0.24, 1.84, 0.008]}}}}")
    for zi, row in plan.items():
        for bi, item in enumerate(row):
            if item:
                parts += load(item, (YS[bi] + YS[bi + 1]) / 2, LEVELS[zi] + 0.02 if zi < 2 else LEVELS[zi] + 0.02, bi)
    # floor level loads under the bottom beam (seen through the south end)
    parts.append(b([0, 1.98, 0.05], [0.24, 1.84, 0.012], 'pallet', 'goods') if kind != 'empty' else b([0, 0.6, 0.02], [0.1, 0.1, 0.02], 'pallet', 'goods'))
    head = (f"# The warehouse pallet-rack run north-south ({kind}, 1x4), written by rack-vertical-gen.py: warehouse-props'\n"
            f"# orange-upright rack drawn running away from the camera — {DESC[kind]}. Lines a side\n"
            f"# wall or runs as a north-south aisle in a port warehouse / transit shed; pairs with the east-west\n"
            f"# warehouse-rack-*-horizontal runs. Collides on its footprint.\n")
    txt = head + f"""name: warehouse-rack-{kind}-vertical
description: A warehouse pallet rack running north-south, orange uprights and grey beams, {DESC[kind]}.
cells: [1, 4]
foot: [8, 62]
box: [12, 36]
shadow: {{rx: 6, ry: 18, dy: -18}}
seed: 1
render: {{margin: 1, depth_jump: 0.05, inner_lines: selout, ao: {{strength: 0.6, threshold: 0.3}}}}

materials:
  upright: {{ramp: retail-rack, bands: [-0.3, 0.2, 0.7]}}
  beam:    {{ramp: payphone-steel, bands: [-0.3, 0.2, 0.7]}}
  mesh:    {{ramp: payphone-steel, bands: [0.2, 0.6, 0.95], cutout: "((px + py) % 3 != 0) & ((px - py) % 3 != 0)"}}
  pallet:  {{ramp: farm-fence-plank, bands: [-0.3, 0.15, 0.6], priority: 2}}
  card:    {{ramp: loot-cardboard-kraft, bands: [-0.3, 0.15, 0.6], priority: 2}}
  tape:    {{ramp: sign-trailhead-paper, bands: [-0.3, 0.15, 0.6], priority: 3}}
  wrap:    {{ramp: bench-bus-stop-glass, bands: [-0.3, 0.2, 0.7], priority: 3}}
  drum:    {{ramp: dumpster-blue, bands: [-0.3, 0.2, 0.7], priority: 2}}
  tote:    {{ramp: retail-goods-teal, bands: [-0.3, 0.2, 0.7], priority: 2}}

groups:
  deck: {{k: 0.0}}
  rack: {{k: 0.0, join: 0.0}}
  goods: {{k: 0.0, join: 0.0}}

parts:
""" + '\n'.join(parts) + '\n'
    open(f'warehouse-rack-{kind}-vertical.object.yaml', 'w').write(txt)
