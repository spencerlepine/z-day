"""Building files (`models/**/*.building.yaml`) -> solids, per facing and height.

A model is authored facing SOUTH (its front door in the south wall, x east, y north, origin at the
footprint's south-west corner on the ground). `build(model, facing, height)` turns it to face E, W or
N and puts the turned footprint back at the origin, so every facing is the same parts.

A building is one or more BLOCKS: boxes on the ground, each with its own wall height (an L-shape, a
main house with a lower side shed). A single-block model may just give `footprint`.
"""
from pathlib import Path

import numpy as np
import yaml

from . import conditions
from . import features as ft
from . import roofs
from .geometry import Scene, Solid, facing_transform

TILE = 16
ROOT = Path(__file__).resolve().parent.parent


def load_palette(name="buildings"):
    pal = yaml.safe_load((ROOT / "palettes" / f"{name}.yaml").read_text())
    return pal


def load_model(path):
    m = yaml.safe_load(Path(path).read_text())
    m.setdefault("facings", ["S", "E", "W", "N"])
    m.setdefault("heights", [1])
    m.setdefault("seed", 0)
    m.setdefault("roof", {})
    m.setdefault("parts", [])
    if "blocks" not in m:
        w, d = m["footprint"]
        m["blocks"] = [{"rect": [0, 0, w, d]}]
    xs = [v for b in m["blocks"] for v in (b["rect"][0], b["rect"][2])]
    ys = [v for b in m["blocks"] for v in (b["rect"][1], b["rect"][3])]
    assert min(xs) == 0 and min(ys) == 0, f"{path}: blocks must start at tile 0, 0"
    m["footprint"] = [max(xs), max(ys)]
    m["path"] = str(path)
    return m


def _num(v, env):
    return float(eval(v, {"__builtins__": {}}, env)) if isinstance(v, str) else float(v)


def block_heights(model, height):
    """Each block's wall height in tiles: `h` is an expression in the model height `h`, clamped 1..3."""
    return [int(min(3, max(1, _num(b.get("h", "h"), {"h": height})))) for b in model["blocks"]]


def _erode(mask, r):
    """Pixels whose whole (2r+1)^2 neighbourhood is inside `mask` (outside the grid counts as out)."""
    p = np.pad(mask, r)
    H, W = mask.shape
    out = np.ones_like(mask)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out &= p[r + dy:r + dy + H, r + dx:r + dx + W]
    return out


def _rects(mask):
    """Cover a boolean [y, x] grid with rectangles (x0, y0, x1, y1): row runs merged downwards."""
    H, W = mask.shape
    runs = {}
    out = []
    for y in range(H):
        row = mask[y]
        cur = set()
        x = 0
        while x < W:
            if row[x]:
                x0 = x
                while x < W and row[x]:
                    x += 1
                cur.add((x0, x))
            x += 1
        for k in list(runs):
            if k not in cur:
                out.append((k[0], runs.pop(k), k[1], y))
        for k in cur:
            runs.setdefault(k, y)
    out += [(k[0], y0, k[1], H) for k, y0 in runs.items()]
    return out


def _flat_roofs(blocks, W, D, roof, mats):
    """Walls, a parapet ring with a trim band down the facade, and a recessed deck, per block.

    Blocks of one height share one roof: the ring runs round their union, so an L-shape has one
    continuous parapet, while a lower block meeting a taller one keeps its rim against the wall.
    `fascia` px of trim at the top of every wall, `parapet` px from the ring's top down to the deck,
    `rim` px ring width. A block's ring top is its height, H_b. `mats` is per block: the model's
    materials with the block's overrides."""
    fascia = roof.get("fascia", 3)
    parapet = roof.get("parapet", 2)
    rim = roof.get("rim", 2)
    solids = []
    for ((x0, y0, x1, y1), Hb), bm in zip(blocks, mats):
        solids.append(Solid.box(x0, y0, 0, x1, y1, Hb - fascia, bm["wall"], tag="wall"))
    for Hb in sorted({h for _, h in blocks}):
        mask = np.zeros((D, W), bool)
        group = [i for i, (_, h) in enumerate(blocks) if h == Hb]
        for i in group:
            x0, y0, x1, y1 = blocks[i][0]
            mask[y0:y1, x0:x1] = True
        gm = mats[group[0]]          # a shared roof takes its first block's roof and trim
        inner = _erode(mask, rim)
        for x0, y0, x1, y1 in _rects(inner):
            solids.append(Solid.box(x0, y0, Hb - fascia, x1, y1, Hb - parapet, gm["roof"], tag="roof"))
        for x0, y0, x1, y1 in _rects(mask & ~inner):
            solids.append(Solid.box(x0, y0, Hb - fascia, x1, y1, Hb, gm["trim"], tag="parapet"))
    return solids, {"fascia": fascia, "parapet": parapet, "rim": rim}


# model walls that end up edge-on (facing screen east/west) per facing: features there would only
# notch the silhouette, so they are left out
EDGE_ON = {"S": {"east", "west"}, "N": {"east", "west"}, "E": {"south", "north"}, "W": {"south", "north"}}


def local_solids(model, height, facing="S", condition=None):
    """The south-facing model's solids and decals, px, and each block's rect and height (px)."""
    W, D = model["footprint"][0] * TILE, model["footprint"][1] * TILE
    mats = model["materials"]
    roof = model["roof"]
    hs = block_heights(model, height)
    blocks = [(tuple(int(v * TILE) for v in b["rect"]), h * TILE) for b, h in zip(model["blocks"], hs)]
    bmats = [{**mats, **b.get("materials", {})} for b in model["blocks"]]
    porch = [b.get("kind") in ("porch", "canopy") for b in model["blocks"]]
    shell = [i for i in range(len(blocks)) if not porch[i]]
    rspec = [{**roof, **b.get("roof", {})} for b in model["blocks"]]
    flat = [i for i in shell if rspec[i].get("type", "flat") == "flat"]
    solids, roof_env = _flat_roofs([blocks[i] for i in flat], W, D, roof, [bmats[i] for i in flat])
    decals = []
    H = max(h for _, h in blocks)
    fascia = roof_env["fascia"]
    # per block: the highest z, where roof-top things start, and the top of the wall features may use
    tops = {i: blocks[i][1] for i in range(len(blocks))}
    decks = {i: blocks[i][1] - roof_env["parapet"] for i in range(len(blocks))}
    wall_tops = {i: blocks[i][1] - fascia for i in range(len(blocks))}
    wall_rects = {i: blocks[i][0] for i in range(len(blocks))}
    surfaces = {i: (lambda x, y, z=decks[i]: z) for i in range(len(blocks))}
    for i in shell:
        if i not in flat:
            rs, rd, info = roofs.pitched(blocks[i][0], blocks[i][1], rspec[i], bmats[i])
            solids += rs
            decals += rd
            tops[i], decks[i], wall_tops[i] = info["top"], info["deck"], info["wall_top"]
            surfaces[i] = info["surface"]
            wall_rects[i] = tuple(int(v) for v in info["walls"])

    def block_env(i):
        (x0, y0, x1, y1), Hb = blocks[i]
        return {"W": x1 - x0, "D": y1 - y0, "H": Hb, **roof_env, "deck": decks[i], "top": tops[i]}

    def at_block(i, box):
        (x0, y0, _, _), _ = blocks[i]
        return [box[0] + x0, box[1] + y0, box[2], box[3] + x0, box[4] + y0, box[5]]

    def walls_free(i, wall, u, z=0):
        """Is this point of block i's wall open air (no other block against it at height z)?"""
        bx = ft.to_local(wall_rects[i], wall, (u, -1.5, 0, u, -1.5, 0))
        px, py = bx[0], bx[1]
        return not any(j != i and r[0] < px < r[2] and r[1] < py < r[3] and z < hj
                       for j, (r, hj) in enumerate(blocks))

    for i in range(len(blocks)):
        if porch[i] and model["blocks"][i].get("kind") == "canopy":
            ps, pd = ft.canopy(blocks[i][0], blocks[i][1], model["blocks"][i], bmats[i])
            solids += ps
            decals += pd
            decks[i] = tops[i] = wall_tops[i] = blocks[i][1]
            surfaces[i] = lambda x, y, z=blocks[i][1]: z
        elif porch[i]:
            ps, pd, _ = ft.porch(blocks[i][0], blocks[i][1], model["blocks"][i], bmats[i], model["seed"])
            solids += ps
            decals += pd

    # a condition (abandoned, burnt, ...) is more features plus window/door states
    cond = condition or model.get("condition")
    win_states, door_state, cond_feats = conditions.plan(model, cond, blocks, shell, roof_env["rim"],
                                                         roof_env["parapet"], fascia, flat)
    all_feats = model.get("features", []) + cond_feats
    # a feature may be limited to some conditions (`conditions: [abandoned, burnt-1]`: a kind or kind-n)
    ckind, cn = conditions.parse(cond)
    all_feats = [f for f in all_feats if "conditions" not in f
                 or any(c in (ckind, f"{ckind}-{cn}") for c in f["conditions"])]
    scattered = []
    for f in all_feats:
        if f["type"] == "roof_scatter":
            (x0, y0, x1, y1), _ = blocks[f.get("block", 0)]
            inset = roof_env["rim"] + 2 if f.get("block", 0) in flat else 6
            scattered += ft.roof_scatter(f, (x1 - x0, y1 - y0), inset, model["seed"])
    all_feats = all_feats + scattered

    # wall features: the door, explicit features, then auto windows round what is left
    wall_feats = []
    door_spans = {}
    door = model.get("door")
    if door:
        wall_feats.append({"type": "door", **door, **({"state": door_state} if cond and not door.get("force") else {})})
    wall_feats += [f for f in all_feats if f["type"] in ft.WALL_FEATURES or f["type"] == "weather"]
    hidden = EDGE_ON[facing]
    for f in wall_feats:
        i, wall = f.get("block", 0), f.get("wall", "south")
        if wall in hidden and f["type"] != "door":
            continue
        if f.get("avoid_door") and any(w == wall and f.get("x", 0) < b and f.get("x", 0) + 8 > a
                                       for w, a, b in door_spans.get(i, [])):
            continue
        rect, Hb = wall_rects[i], blocks[i][1]
        L = ft.wall_length(rect, wall)
        wl = ft.Wall(rect, wall)
        if f["type"] == "weather":
            ft.weather(wl, bmats[i], 0, 0, f, model["seed"], L, wall_tops[i])
        else:
            width = f.get("w", 8 if f["type"] in ("door", "window") else ft.HOLE_SIZES.get(f.get("size", "small"), (8,))[0])
            u = ft.resolve_u(f, L, width)
            if f["type"] == "door":
                # the game's door owns one cell: centre it in the cell its middle falls in
                x = rect[0] + u if wall == "south" else None
                if x is not None and (x // TILE) != ((x + width - 1) // TILE):
                    col = int((x + width / 2) // TILE)
                    u = col * TILE + (TILE - width) // 2 - rect[0]
                door_spans.setdefault(i, []).append((wall, u - 7, u + width + 7))   # boards reach 3 px past
                if wall not in hidden:      # edge-on, it would only notch the outline
                    ft.door(wl, bmats[i], u, f, model["seed"])
            else:
                z = f.get("z", 4)
                ft.WALL_FEATURES[f["type"]](wl, bmats[i], u, z, f, model["seed"])
        solids += wl.solids
        decals += wl.decals

    for i in shell:
        spec = model["blocks"][i].get("windows", model.get("windows"))
        if not spec:
            continue
        if win_states:
            spec = {**spec, "state": win_states}
        if rspec[i].get("type") == "quonset":     # only the end walls are walls
            spec = {**spec, "walls": [w for w in spec.get("walls", ft.WALLS) if w in ("south", "north")]}
        rect, Hb = wall_rects[i], blocks[i][1]
        spec = {**spec, "walls": [w for w in spec.get("walls", ft.WALLS) if w not in hidden]}
        for wall, u, z, f in ft.auto_windows(spec, rect, lambda w, uu, zz, i=i: walls_free(i, w, uu, zz), Hb,
                                             Hb - wall_tops[i],
                                             door_spans.get(i, []), model["seed"] + i):
            wl = ft.Wall(rect, wall)
            ft.window(wl, bmats[i], u, z, f, model["seed"])
            solids += wl.solids
            decals += wl.decals

    for f in all_feats:
        i = f.get("block", 0)
        rect, Hb = blocks[i]
        deck = decks[i]
        if f["type"] == "roof_hole":
            # beams lean from the wall top under a pitched roof, so they stay inside the slope
            beam_top = deck if i in flat else wall_tops[i] + 2
            solids += ft.roof_hole(rect, tops[i], beam_top, f, bmats[i])
        elif f["type"] == "rim_bite":
            if i in flat:
                solids += ft.rim_bites(rect, Hb, roof_env["rim"], roof_env["parapet"], f, bmats[i])
        elif f["type"] == "ruin_edge":
            solids += ft.ruin_edge(rect, Hb, f, bmats[i])
        elif f["type"] == "char":
            x0, y0, x1, y1 = rect
            decals.append(Solid.box(x0 - 3, y0 - 3, wall_tops[i] - 1, x1 + 3, y1 + 3, tops[i] + 8, "char", tag="char"))
        if f["type"] == "chimney":
            cs, cd = ft.chimney(rect, deck, f, bmats[i])
            solids += cs
            decals += cd
        elif f["type"] in ft.ROOF_FEATURES:
            # equipment over a hole in the roof has gone down with it
            cx, cy = f.get("x", 8) + f.get("w", 2 * f.get("r", 4)) / 2, f.get("y", 8) + f.get("d", 2 * f.get("r", 4)) / 2
            if any(g["type"] == "roof_hole" and g.get("block", 0) == i and g["x"] - 2 <= cx <= g["x"] + g["w"] + 2
                   and g["y"] - 2 <= cy <= g["y"] + g["d"] + 2 for g in all_feats):
                continue
            cs, cd = ft.ROOF_FEATURES[f["type"]](rect, surfaces[i], f, bmats[i])
            solids += cs
            decals += cd
        elif f["type"] == "roof_moss":
            x0, y0, x1, y1 = rect
            decals.append(Solid.box(x0 - 3, y0 - 3, wall_tops[i] - 1, x1 + 3, y1 + 3, tops[i] + 8, "roof_moss",
                                    tag="roof-moss"))

    # a trim line where each upper storey's floor meets the wall, all the way round, so a tall
    # facade reads as storeys in every facing
    band = roof.get("storey_band", 1)
    for i in shell:
        (x0, y0, x1, y1), Hb = blocks[i]
        if rspec[i].get("type") == "quonset":
            continue
        for k in range(1, Hb // TILE):
            if band:
                z = k * TILE
                decals.append(Solid.box(x0 - 1, y0 - 1, z - band, x1 + 1, y1 + 1, z, bmats[i]["trim"], tag="storey-band"))
                decals.append(Solid.box(x0 - 1, y0 - 1, z - band - 1, x1 + 1, y1 + 1, z - band, "band_shadow",
                                        tag="storey-band"))

    for part in model["parts"]:
        i = part.get("block", 0)
        env = block_env(i)
        b = at_block(i, [_num(v, env) for v in part["box"]])
        s = Solid.box(*b, part.get("mat", bmats[i]["trim"]), subtract=part.get("subtract", False),
                      tag=part.get("tag", "part"))
        (decals if part.get("decal") else solids).append(s)
    return solids, decals, (W, D, H), blocks, wall_rects


def build(model, facing="S", height=None, condition=None):
    """Solids for one facing and height. Returns a dict with the scene, decals, sprite size (px) and
    the footprint/colliders in sprite px."""
    height = height or model["heights"][0]
    solids, decals, (W, D, H), blocks, wall_rects = local_solids(model, height, facing, condition)
    rot, off, nW, nD = facing_transform(facing, W, D)
    solids = [s.transformed(rot, off) for s in solids]
    decals = [s.transformed(rot, off) for s in decals]
    # tall enough for the highest point (a ridge rises above the walls), in whole tiles
    top_yz = max((s.vertices()[:, 1] + s.vertices()[:, 2]).max() for s in solids if not s.subtract)
    img_w, img_h = nW, max(nD + H, int(np.ceil(top_yz / TILE - 1e-6)) * TILE)
    warnings = []
    # Clip everything to the sprite: a sill or shutter 1 px proud of what is now an edge-on side wall
    # would otherwise stick out past the cells. More than a pixel out is a model error.
    clip = np.array([[-1, 0, 0, 0], [1, 0, 0, img_w], [0, -1, -1, 0], [0, 1, 1, img_h]], float)
    for s in solids:
        if s.subtract:
            continue
        v = s.vertices()
        yz = v[:, 1] + v[:, 2]
        if v[:, 0].min() < -1.01 or v[:, 0].max() > img_w + 1.01 or yz.min() < -1.01 or yz.max() > img_h + 1.01:
            warnings.append(f"{model['name']} {facing} h{height}: solid '{s.tag}' leaves the sprite")
    solids = [s if s.subtract else s.clipped(clip) for s in solids]
    # each block's footprint, turned, in sprite px (x, row, w, h): the solid cells; the rest is open
    colliders = []
    for (x0, y0, x1, y1), _ in blocks:
        c = np.array([[x0, y0, 0], [x1, y1, 0]], float) @ rot.T + off
        lo, hi = c.min(0), c.max(0)
        colliders.append((int(lo[0]), int(img_h - hi[1]), int(hi[0] - lo[0]), int(hi[1] - lo[1])))
    # `walkable` tile rects (south-facing, like blocks) are open floor inside the footprint (a ruin's
    # slab): they leave the colliders, which become the rest of the footprint cut into rects
    walkable = []
    if model.get("walkable"):
        Wt, Dt = model["footprint"]
        solid = np.zeros((Dt, Wt), bool)
        for b in model["blocks"]:
            x0, y0, x1, y1 = b["rect"]
            solid[y0:y1, x0:x1] = True
        for x0, y0, x1, y1 in model["walkable"]:
            solid[y0:y1, x0:x1] = False

        def to_sprite(x0, y0, x1, y1):
            c = np.array([[x0, y0, 0], [x1, y1, 0]], float) * TILE @ rot.T + off
            lo, hi = c.min(0), c.max(0)
            return (int(lo[0]), int(img_h - hi[1]), int(hi[0] - lo[0]), int(hi[1] - lo[1]))

        colliders = [to_sprite(*r) for r in _rects(solid)]
        walkable = [to_sprite(*r) for r in model["walkable"]]
    return {
        "scene": Scene(solids), "decals": decals, "size": (img_w, img_h), "height": height,
        "wall_rects": wall_rects,     # south-facing model px (only meaningful for facing S)
        "facing": facing, "footprint_tiles": (nW // TILE, nD // TILE), "colliders": colliders,
        "walkable": walkable,         # open floor inside the footprint (`walkable`), sprite px
        # the bounding footprint: the bottom nD rows; everything above is walk-behind roof
        "collider": (0, img_h - nD, nW, nD),
        "warnings": warnings,
    }
