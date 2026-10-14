#!/usr/bin/env python3
"""Writes the conveyor corner / junction pieces (1x1): a steel turntable deck where the north-south
conveyor-vertical runs meet the east-west runs (factory-props' conveyor-horizontal). The junction
sits on the east-west belt line (y 0.11-0.43 m, centre 0.27) and the north-south one (x +-0.17), and
each arm runs out to the cell edge it joins. Run: python3 conveyor-junction-gen.py"""
ARMS = {'ne': 'NE', 'nw': 'NW', 'se': 'SE', 'sw': 'SW', 'tee-south': 'EWS', 'tee-north': 'EWN'}
WORD = {'N': 'north', 'S': 'south', 'E': 'east', 'W': 'west'}
CY = 0.27          # the east-west belt's centre line
TOP = 0.80         # the north arm's end (the cell's top edge at belt height)
HALF = 0.44        # the east / west arm's end

def arm(d):
    """(belt box c, half) and its two rails for one arm."""
    if d == 'N':
        c, h = [0, (CY + TOP) / 2, 0.45], [0.17, (TOP - CY) / 2, 0.025]
        rails = [([-0.215, c[1], 0.42], [0.03, h[1], 0.06]), ([0.215, c[1], 0.42], [0.03, h[1], 0.06])]
    elif d == 'S':
        lo = 0.03
        c, h = [0, (CY + lo) / 2, 0.45], [0.17, (CY - lo) / 2, 0.025]
        rails = [([-0.215, c[1], 0.42], [0.03, h[1], 0.06]), ([0.215, c[1], 0.42], [0.03, h[1], 0.06])]
    else:
        s = 1 if d == 'E' else -1
        c, h = [s * HALF / 2, CY, 0.45], [HALF / 2, 0.16, 0.025]
        rails = [([c[0], 0.1, 0.38], [HALF / 2, 0.025, 0.05]), ([c[0], 0.44, 0.42], [HALF / 2, 0.025, 0.06])]
    return c, h, rails

def f(v):
    return '[' + ', '.join(f'{x:.3f}'.rstrip('0').rstrip('.') if x else '0' for x in v) + ']'

for name, arms in ARMS.items():
    words = [WORD[a] for a in arms]
    joined = ' and '.join(words) if len(words) == 2 else f'{words[0]}, {words[1]} and {words[2]}'
    kind = 'corner' if len(arms) == 2 else 'tee'
    parts = []
    # legs under the deck corners
    for x, y in [(-0.2, 0.12), (0.2, 0.12), (-0.2, 0.42), (0.2, 0.42)]:
        parts.append(f"  - {{group: legs, mat: leg, box: {{c: {f([x, y, 0.18])}, half: [0.03, 0.03, 0.18]}}}}")
    for a in arms:
        c, h, rails = arm(a)
        seam = 'y' if a in 'NS' else 'x'
        parts.append(f"  - group: frame\n    mat: belt\n    box: {{c: {f(c)}, half: {f(h)}}}\n    regions:\n"
                     f"      - {{where: \"np.floor({seam} * 4.0) % 3 == 0\", mat: seam}}")
        for rc, rh in rails:
            parts.append(f"  - group: frame\n    mat: rail\n    box: {{c: {f(rc)}, half: {f(rh)}}}\n    regions:\n"
                         f"      - {{where: \"z > 0.465\", mat: steel}}")
    # the square deck housing and the round turntable on it (a foreshortened ellipse in the camera)
    parts.append(f"  - {{group: deck, mat: rail, box: {{c: {f([0, CY, 0.43])}, half: [0.24, 0.19, 0.04], radius: 0.01}}}}")
    parts.append(f"  - group: plate\n    mat: disc\n    cone: {{a: {f([0, CY, 0.5])}, b: {f([0, CY, 0.5])}, r1: 0.2, r2: 0.2}}\n"
                 f"    squash: {{scale: [1.0, 1.0, 0.15], center: {f([0, CY, 0.5])}}}\n    regions:\n"
                 f"      - {{where: \"x ** 2 + (y - {CY}) ** 2 < 0.0036\", mat: roller}}")
    head = (f"# The conveyor {kind}, {joined} (1x1), written by conveyor-junction-gen.py: a steel turntable\n"
            f"# deck on angle-iron legs where conveyor lines meet — belt arms run out {joined} to the cell\n"
            f"# edges, onto port-props' conveyor-vertical runs (north / south) and factory-props'\n"
            f"# conveyor-horizontal runs (east / west), so belts route round a sorting hall. Collides on its footprint.\n")
    body = f"""name: conveyor-{kind}-{name if kind == 'corner' else name[4:]}
description: A conveyor {kind} section, a steel turntable deck where belt arms run {joined}.
cells: [1, 1]
foot: [8, 15]
box: [14, 8]
shadow: {{rx: 6, ry: 3, dy: -3}}
seed: 1
render: {{margin: 1, depth_jump: 0.05, inner_lines: selout, ao: {{strength: 0.6, threshold: 0.3}}}}

materials:
  rail:   {{ramp: factory-machine, bands: [-0.9, -0.6, -0.1]}}
  belt:   {{ramp: tire-single-rubber-worn, bands: [-0.9, -0.5, 0.2]}}
  seam:   {{ramp: tire-single-rubber, bands: [-0.3, 0.2, 0.7], priority: 2}}
  steel:  {{ramp: payphone-steel, bands: [-0.6, -0.1, 0.4], priority: 2}}
  disc:   {{ramp: power-drum-yellow, bands: [-0.6, -0.2, 0.3]}}
  roller: {{ramp: cabin-iron, bands: [-0.5, 0.0, 0.5], priority: 3}}
  leg:    {{ramp: cabin-iron, bands: [-0.5, 0.0, 0.5]}}

groups:
  legs: {{k: 0.0}}
  frame: {{k: 0.0, join: 0.0}}
  deck: {{k: 0.0, join: 0.0}}
  plate: {{k: 0.0, join: 0.0}}

parts:
"""
    fname = f"conveyor-{kind}-{name if kind == 'corner' else name[4:]}.object.yaml"
    open(fname, 'w').write(head + body + '\n'.join(parts) + '\n')
    print(fname)
