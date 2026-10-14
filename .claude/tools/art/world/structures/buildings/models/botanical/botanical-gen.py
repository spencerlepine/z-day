"""Writes the botanical garden family's building files (models/botanical/*.building.yaml).

The glass buildings carry long generated part lists (glazing bars, beds seen through the glass, the
dwarf walls) and per-condition pane damage, so they are written from here: edit this and rerun
`python3 models/botanical/botanical-gen.py` (from .claude/tools/art/world/structures/buildings), never the yaml.
"""
import random
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
T = 16
CONDS = ("abandoned-1", "abandoned-2", "damaged", "collapsed")
# per condition: cracked roof panes, missing roof panes, broken / empty wall panes
DAMAGE = {"abandoned-1": (3, 1, 2, 0), "abandoned-2": (5, 2, 3, 2), "damaged": (8, 6, 5, 4), "collapsed": (5, 1, 3, 3)}


def box(x0, y0, z0, x1, y1, z1, mat, tag, block=None, **kw):
    d = {"box": [x0, y0, z0, x1, y1, z1], "mat": mat, "decal": True, "tag": tag}
    if block is not None:
        d["block"] = block
    d.update(kw)
    return d


def bars_x(xs, y0, y1, z0, z1, mat, tag, block=None):
    return [box(x, y0, z0, x + 1, y1, z1, mat, tag, block) for x in xs]


def beds(w, d, z0, z1, block=None, mat="glass_beds"):
    """Plants against the inside of the glass on all four walls."""
    return [box(-1, -1, z0, w + 1, 1.5, z1, mat, "beds", block), box(-1, d - 1.5, z0, w + 1, d + 1, z1, mat, "beds", block),
            box(-1, -1, z0, 0.5, d + 1, z1, mat, "beds", block), box(w - 0.5, -1, z0, w + 1, d + 1, z1, mat, "beds", block)]


def dwarf_wall(w, d, h, mat, block=None):
    return [box(-1, -1, -1, w + 1, d + 1, h, mat, "dwarf-wall", block)]


def pane_damage(rng, roof_blocks, wall_specs, cond):
    """roof_blocks: [(block, w, d, pane_w)]; wall_specs: [(block, wall, u0, length, z, pane_w, h)]."""
    nc, nh, nb, ne = DAMAGE[cond]
    out = []
    for k in range(nc + nh):
        b, w, d, pw = rng.choice(roof_blocks)
        x = rng.randrange(1, max(2, w - pw - 1))
        y = rng.randrange(2, max(3, d - 10))
        if k < nc:
            out.append({"type": "stain", "mat": "glass_cracked", "block": b, "x": x, "y": y, "w": pw - 1, "d": 9,
                        "conditions": [cond]})
        else:
            out.append({"type": "roof_hole", "block": b, "x": x + 1, "y": y + 1, "w": pw - 3, "d": 7, "beams": 0,
                        "debris": 0, "seed": rng.randrange(1000), "conditions": [cond]})
    for k in range(nb + ne):
        b, wall, u0, L, z, pw, h = rng.choice(wall_specs)
        x = u0 + rng.randrange(2, max(3, L - pw - 2))
        out.append({"type": "window", "block": b, "wall": wall, "x": x, "z": z, "w": pw - 2, "h": h,
                    "state": "broken" if k < nb else "empty", "avoid_door": True, "conditions": [cond]})
    return out


def write(name, model, header):
    path = HERE / f"{name}.building.yaml"
    body = yaml.safe_dump(model, sort_keys=False, default_flow_style=None, width=140)
    path.write_text(header.strip() + "\n" + body)
    print("wrote", path.name)


# ---------------------------------------------------------------- palm house
def palm_house():
    # rotunda 5x5 tiles in the middle, two wings 4x3 behind its south face
    rot = [4, 0, 9, 5]
    wl, wr = [0, 1, 4, 4], [9, 1, 13, 4]
    parts = []
    # rotunda (block 0): dwarf wall, beds, mullions, rings round the dome, a band at the wall top
    RW, RD = 5 * T, 5 * T
    parts += dwarf_wall(RW, RD, 5, "brick", 0)
    parts += beds(RW, RD, 6, 13, 0)
    parts += bars_x(range(5, RW, 7), -1, RD + 1, -1, 200, "frame_white", "glazing-bar", 0)
    parts += [box(-1, -1, 16, RW + 1, RD + 1, 17, "frame_white", "transom", 0)]
    for z in (41, 50, 58, 64):
        parts.append(box(-2, -2, z, RW + 2, RD + 2, z + 1, "frame_white", "dome-ring", 0))
    # wings (blocks 1, 2): curved glass roofs along x
    WW, WD = 4 * T, 3 * T
    for b in (1, 2):
        parts += dwarf_wall(WW, WD, 5, "brick", b)
        parts += beds(WW, WD, 6, 12, b)
        parts += bars_x(range(4, WW, 8), -1, WD + 1, -1, 120, "frame_white", "glazing-bar", b)
        parts.append(box(-1, -1, 15, WW + 1, WD + 1, 16, "frame_white", "eave-plate", b))
        # a ridge vent along the crown: a low glazed box with its own capping bar
        parts.append({"box": [WW / 2 - 4, 4, 30, WW / 2 + 4, WD - 4, 36], "mat": "glass_pane", "tag": "ridge-vent", "block": b})
        parts.append(box(WW / 2 - 0.5, 3, 35, WW / 2 + 0.5, WD - 3, 37, "frame_white", "ridge", b))
        for y in (12, 24, 36):     # arched ribs over the curved roof
            parts.append(box(-1, y, 17, WW + 1, y + 1, 60, "frame_white", "rib", b))
    model = {
        "name": "botanical-palm-house",
        "description": "Victorian palm house, 13x5: a domed octagonal glass rotunda with a lantern between two curved-roof "
                       "glass wings, white-painted iron glazing bars on a brick dwarf wall, double glass door.",
        "blocks": [
            {"rect": rot, "h": "h+1", "roof": {"type": "dome", "chamfer": 22, "rise": 30, "sides": 16, "rings": 5,
                                                "overhang": 2, "fascia": 1, "lantern": {"r": 7, "h": 8, "cap": 9, "cap_mat": "roof_tin_dull"}}},
            {"rect": wl, "roof": {"type": "barrel", "ridge": "y", "rise": 16, "facets": 12, "overhang": 1, "fascia": 1}},
            {"rect": wr, "roof": {"type": "barrel", "ridge": "y", "rise": 16, "facets": 12, "overhang": 1, "fascia": 1}},
        ],
        "heights": [1],
        "entry": "enter",
        "seed": 3401,
        "materials": {"wall": "glass_pane", "roof": "glass_pane", "trim": "frame_white", "door": "door_glass"},
        "roof": {"storey_band": 0},
        "door": {"block": 0, "x": "center", "w": 12, "h": 14},
        "parts": parts,
        "features": [],
    }
    rng = random.Random(3401)
    roofs = [(1, WW, WD, 8), (2, WW, WD, 8), (0, RW, RD, 7)]
    walls = [(0, "south", 22, RW - 48, 20, 7, 9), (1, "south", 0, WW, 6, 8, 8), (2, "south", 0, WW, 6, 8, 8)]
    for c in CONDS:
        model["features"] += pane_damage(rng, roofs, walls, c)
    write("palm-house", model, """
# Botanical garden: the Victorian palm house, the area's landmark. A domed glass rotunda (opt-in `dome` roof
# with a `lantern`, walls `chamfer`ed into an octagon) between two curved (`barrel`) glass wings. GENERATED by
# botanical-gen.py: edit that and rerun, never this file.
""")


# ---------------------------------------------------------------- curved range (three-span ridge-and-furrow)
def curved_range():
    spans = [[0, 0, 2, 4], [2, 0, 5, 4], [5, 0, 7, 4]]
    rises = [11, 18, 11]
    parts, feats = [], []
    D = 4 * T
    for b, r in enumerate(spans):
        w = (r[2] - r[0]) * T
        parts += dwarf_wall(w, D, 6, "brick", b)
        parts += beds(w, D, 7, 13, b)
        parts += bars_x(range(4 if w == 32 else 6, w, 6), -1, D + 1, -1, 120, "frame_white", "glazing-bar", b)
        parts.append(box(-1, -1, 15, w + 1, D + 1, 16, "frame_white", "eave-plate", b))
        for y in (16, 32, 48):
            parts.append(box(-1, y, 16, w + 1, y + 1, 80, "frame_white", "rib", b))
    # a raised clerestory vent along the middle span's crown
    parts.append({"box": [16, 5, 33, 32, 59, 39], "mat": "glass_pane", "tag": "ridge-vent", "block": 1})
    parts.append(box(23.5, 4, 38, 24.5, 60, 41, "frame_white", "ridge", 1))
    model = {
        "name": "botanical-curved-range",
        "description": "Curvilinear glasshouse range, 7x4: three curved glass spans side by side (ridge-and-furrow), "
                       "the middle one taller with a crown vent, white iron bars on a brick dwarf wall, glass door.",
        "blocks": [{"rect": r, "roof": {"type": "barrel", "ridge": "y", "rise": rise, "facets": 12, "overhang": 0,
                                        "fascia": 1}} for r, rise in zip(spans, rises)],
        "heights": [1],
        "entry": "enter",
        "seed": 3402,
        "materials": {"wall": "glass_pane", "roof": "glass_pane", "trim": "frame_white", "door": "door_glass"},
        "roof": {"storey_band": 0},
        "door": {"block": 1, "x": 18, "w": 12, "h": 13},
        "parts": parts,
        "features": feats,
    }
    rng = random.Random(3402)
    roofs = [(0, 32, D, 6), (1, 48, D, 6), (2, 32, D, 6)]
    walls = [(0, "south", 0, 32, 6, 6, 8), (1, "south", 0, 48, 6, 6, 8), (2, "south", 0, 32, 6, 6, 8),
             (0, "west", 0, D, 6, 6, 8), (2, "east", 0, D, 6, 6, 8)]
    for c in CONDS:
        model["features"] += pane_damage(rng, roofs, walls, c)
    write("curved-range", model, """
# Botanical garden: a curvilinear glasshouse range, three curved glass spans side by side (`barrel` ridge y
# each, the middle span taller) so the skyline scallops. GENERATED by botanical-gen.py: edit that, never this.
""")


# ---------------------------------------------------------------- long greenhouse (the farm glasshouse, stretched)
def long_greenhouse():
    W, D = 7 * T, 3 * T
    parts = []
    parts += dwarf_wall(W, D, 3, "trim_concrete", 0)
    parts += beds(W, D, 3, 8, 0)
    parts += [box(4, 5, 14, W - 4 - 16, 17, 40, "glass_beds", "beds-roof", 0), box(4, 31, 14, W - 4 - 16, 43, 40, "glass_beds", "beds-roof", 0)]
    parts += bars_x(range(8, W - 16, 8), -1, D + 1, -1, 40, "frame_white", "glazing-bar", 0)
    parts.append(box(-1, -1, 15, W + 1, D + 1, 16, "frame_white", "eave-plate", 0))
    # ridge vent: a row of top-lights, every other one propped open (a dark gap under the raised sash)
    parts.append({"box": [6, 21, 21, W - 22, 27, 24], "mat": "glass_pane", "tag": "ridge-vent"})
    for x in range(10, W - 26, 16):
        parts.append({"box": [x, 20.5, 23, x + 7, 27.5, 25.5], "mat": "frame_white", "tag": "vent-sash"})
    parts.append(box(-1, 23.5, 24, W + 1, 24.5, 40, "frame_white", "ridge-cap", 0))
    # the boiler house on the east end (block 1): brick, a lean-to slate roof and a tall stack
    model = {
        "name": "botanical-long-greenhouse",
        "description": "Long glass greenhouse, 7x3 (the farm glasshouse stretched): white-framed glass gable with a "
                       "ridge of propped top-lights, concrete footing, and a brick boiler house with a stack on its east end.",
        "blocks": [{"rect": [0, 0, 6, 3]},
                   {"rect": [6, 0, 7, 3], "materials": {"wall": "brick", "roof": "roof_slate", "trim": "trim_concrete"},
                    "roof": {"type": "shed", "low": "south", "pitch": 0.2, "overhang": 1, "fascia": 1}}],
        "heights": [1],
        "entry": "enter",
        "seed": 3403,
        "materials": {"wall": "glass_pane", "roof": "glass_pane", "trim": "frame_white", "door": "door_metal"},
        "roof": {"type": "gable", "ridge": "x", "pitch": 0.35, "overhang": 1, "fascia": 0, "storey_band": 0},
        "door": {"block": 0, "x": 42, "w": 10, "h": 13},
        "parts": parts,
        "features": [{"type": "chimney", "block": 1, "x": 4, "y": 30, "w": 7, "d": 7, "h": 9, "mat": "brick"},
                     {"type": "window", "block": 1, "wall": "south", "x": "center", "w": 6, "h": 6, "z": 6, "state": "intact"}],
    }
    rng = random.Random(3403)
    roofs = [(0, W - 16, D, 8)]
    walls = [(0, "south", 0, W - 20, 3, 8, 9), (0, "west", 0, D, 3, 8, 9)]
    for c in CONDS:
        model["features"] += pane_damage(rng, roofs, walls, c)
    write("long-greenhouse", model, """
# Botanical garden: the farm's glass greenhouse (models/greenhouses/greenhouse-glass) stretched to a 7x3 range
# with propped ridge top-lights and a brick boiler house on the east end. GENERATED by botanical-gen.py.
""")


# ---------------------------------------------------------------- potting shed (brick + glass lean-to)
def potting_shed():
    parts = []
    LW = 4 * T
    # the lean-to (block 1) along the shed's front: glass on a brick dwarf wall, bars, beds
    parts += dwarf_wall(LW, T, 5, "brick", 1)
    parts += [box(-1, -1, 6, LW + 1, 1.5, 11, "glass_beds", "beds", 1)]
    parts += bars_x(range(6, LW, 8), -1, T + 1, -1, 80, "frame_white", "glazing-bar", 1)
    parts.append(box(-1, -1, 15, LW + 1, T + 1, 17, "frame_white", "eave-plate", 1))
    model = {
        "name": "botanical-potting-shed",
        "description": "Gardener's potting shed, 4x3: a two-storey-tall brick bothy with a slate gable and chimney, "
                       "a glass lean-to along its front on a brick dwarf wall, door in the lean-to.",
        "blocks": [{"rect": [0, 1, 4, 3], "h": "h+1", "roof": {"type": "gable", "ridge": "x", "pitch": 0.75, "overhang": 2, "fascia": 2}},
                   {"rect": [0, 0, 4, 1], "materials": {"wall": "glass_pane", "roof": "glass_pane", "trim": "frame_white"},
                    "roof": {"type": "shed", "low": "south", "pitch": 0.45, "overhang": 0, "fascia": 1}}],
        "heights": [1],
        "entry": "enter",
        "seed": 3404,
        "materials": {"wall": "brick", "roof": "roof_slate", "trim": "trim_wood", "door": "door_wood"},
        "roof": {"storey_band": 0},
        "door": {"block": 1, "x": 40, "w": 10, "h": 13},
        "parts": parts,
        "features": [{"type": "chimney", "block": 0, "x": 50, "y": 14, "w": 7, "d": 7, "h": 10, "mat": "brick"},
                     {"type": "window", "block": 0, "wall": "south", "x": 10, "z": 22, "w": 8, "h": 7},
                     {"type": "window", "block": 0, "wall": "south", "x": 44, "z": 22, "w": 8, "h": 7},
                     {"type": "window", "block": 0, "wall": "east", "x": 12, "z": 6, "w": 8, "h": 7},
                     {"type": "window", "block": 0, "wall": "west", "x": 12, "z": 6, "w": 8, "h": 7}],
    }
    rng = random.Random(3404)
    for c in CONDS:
        model["features"] += pane_damage(rng, [(1, LW, T, 8)], [(1, "south", 0, 34, 6, 8, 7)], c)
    write("potting-shed", model, """
# Botanical garden: the gardener's brick potting shed (bothy) with a glass lean-to along its front.
# GENERATED by botanical-gen.py: edit that, never this.
""")


# ---------------------------------------------------------------- bandstand (open octagonal pavilion)
def bandstand():
    W = D = 4 * T
    ov = 2
    c = 17.5          # regular octagon in the 60 px wall square
    parts = []
    # the open band: cut right through from the balustrade top to under the eaves, posts left standing
    parts.append({"box": [-2, -2, 11, W + 2, D + 2, 29], "subtract": True, "tag": "open-band"})
    w0, w1 = ov, W - ov
    corners = [(w0 + c, w0), (w1 - c, w0), (w1, w0 + c), (w1, w1 - c), (w1 - c, w1), (w0 + c, w1), (w0, w1 - c), (w0, w0 + c)]
    for x, y in corners:
        cx, cy = min(max(x, w0 + 2), w1 - 2), min(max(y, w0 + 2), w1 - 2)
        parts.append({"box": [cx - 2, cy - 2, 10, cx + 2, cy + 2, 30], "mat": "frame_white", "uncut": True, "tag": "post"})
    # the balustrade's iron rail and a lattice band on the plinth
    parts.append(box(-1, -1, 9, W + 1, D + 1, 11, "bars_iron", "rail"))
    parts.append(box(-1, -1, 0, W + 1, D + 1, 2, "trim_limestone", "plinth-foot"))
    # finial on the spire tip
    parts.append({"box": [30.5, 30.5, 48, 33.5, 33.5, 54], "mat": "bars_iron", "tag": "finial"})
    model = {
        "name": "botanical-bandstand",
        "description": "Octagonal cast-iron bandstand, 4x4: a limestone plinth with an iron-railed balustrade, eight slender "
                       "posts and an octagonal slate roof with a finial; open all round (a facade: no door).",
        "footprint": [4, 4],
        "heights": [2],
        "facings": ["S"],
        "entry": "facade",
        "seed": 3405,
        "materials": {"wall": "limestone", "roof": "roof_slate", "trim": "trim_limestone", "door": "door_wood"},
        "roof": {"type": "spire", "sides": 8, "height": 18, "chamfer": c, "overhang": ov, "fascia": 1, "storey_band": 0},
        "parts": parts,
        "features": [{"type": "roof_hole", "x": 24, "y": 22, "w": 12, "d": 10, "beams": 1, "seed": 5, "conditions": ["damaged", "collapsed"]},
                     {"type": "roof_hole", "x": 12, "y": 34, "w": 10, "d": 9, "beams": 1, "seed": 9, "conditions": ["collapsed"]},
                     {"type": "moss_patch", "x": 14, "y": 30, "w": 14, "d": 10, "conditions": ["abandoned-1", "collapsed"]}],
    }
    write("bandstand", model, """
# Botanical garden: an open octagonal bandstand. Walls `chamfer`ed into an octagon under a `spire` sides 8; a
# subtractive band cuts the pavilion open and the posts stand through it (opt-in part `uncut`). Facade only.
# GENERATED by botanical-gen.py: edit that, never this.
""")


# ---------------------------------------------------------------- ticket kiosk (octagonal booth)
def ticket_kiosk():
    model = {
        "name": "botanical-ticket-kiosk",
        "description": "Garden entrance ticket kiosk, 2x2: an octagonal green-painted booth with a ticket window on the "
                       "front, small windows round it, a cream cornice and an octagonal tin cap with a finial.",
        "footprint": [2, 2],
        "heights": [1],
        "entry": "facade",
        "seed": 3406,
        "materials": {"wall": "kiosk_panel_green", "roof": "kiosk_roof_green", "trim": "frame_white", "door": "door_wood"},
        "roof": {"type": "spire", "sides": 8, "height": 10, "chamfer": 8.5, "overhang": 1, "fascia": 1, "storey_band": 0},
        "parts": [box(-1, -1, 13, 33, 33, 15, "frame_white", "cornice"),
                  box(-1, -1, -1, 33, 33, 2, "kiosk_trim_green", "skirt"),
                  {"box": [14.5, 14.5, 29, 17.5, 17.5, 33], "mat": "bars_iron", "tag": "finial"}],
        "features": [{"type": "window", "wall": "south", "x": "center", "z": 5, "w": 10, "h": 6, "state": "intact"},
                     {"type": "window", "wall": "east", "x": "center", "z": 6, "w": 6, "h": 5, "state": "intact"},
                     {"type": "window", "wall": "west", "x": "center", "z": 6, "w": 6, "h": 5, "state": "intact"}],
    }
    write("ticket-kiosk", model, """
# Botanical garden: the entrance ticket kiosk, an octagonal booth (`chamfer` + `spire` sides 8). Facade: the
# ticket window is the front. GENERATED by botanical-gen.py: edit that, never this.
""")


if __name__ == "__main__":
    palm_house()
    curved_range()
    long_greenhouse()
    potting_shed()
    bandstand()
    ticket_kiosk()
