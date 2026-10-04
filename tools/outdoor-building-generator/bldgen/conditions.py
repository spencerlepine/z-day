"""Condition variants: one recipe per state, applied to any building.

`condition: <kind>[-<n>]` (abandoned-1, abandoned-2, damaged, burnt, collapsed, intact) turns into
plain features — window/door states, holes, weathering, roof holes, parapet bites — picked by a
generator seeded from the model's seed, the kind and the variant number, so a variant is stable
across facings and heights and the same building in two conditions shares its windows.
"""
import numpy as np

from .features import WALLS, wall_length

KINDS = ("intact", "abandoned", "damaged", "burnt", "collapsed")

RECIPES = {
    # window state weights, door states to pick from, holes per block, parapet bites, roof holes,
    # weathering kinds on every wall, roof decals
    "intact": dict(windows=None, door=["closed"], holes=(0, 0), bites=(0, 0), roof_holes=0,
                   weather=[], roof=[]),
    # abandoned-1 is overgrown (moss up the walls and over the roof); abandoned-2 boarded up and rusting
    "abandoned": [dict(windows={"intact": 1, "broken": 2, "boarded": 2, "empty": 1}, door=["broken"],
                       holes=(0, 1), bites=(0, 1), roof_holes=0, weather=["moss", "grime"], roof=["roof_moss"]),
                  dict(windows={"broken": 1, "boarded": 5}, door=["boarded"], holes=(1, 2), bites=(1, 2),
                       roof_holes=0, weather=["grime", "rust_streaks"], roof=[])],
    "damaged": dict(windows={"intact": 1, "broken": 3, "empty": 2, "boarded": 1}, door=["broken", "open"],
                    holes=(2, 4), bites=(2, 4), roof_holes=1, weather=["grime"], roof=[]),
    "burnt": dict(windows={"broken": 2, "empty": 3}, door=["open", "broken"], holes=(1, 2), bites=(3, 5),
                  roof_holes=2, weather=["soot", "grime"], roof=["char"]),
    "collapsed": dict(windows={"broken": 2, "empty": 2, "boarded": 1}, door=["broken", "boarded"], holes=(1, 2),
                      bites=(3, 5), roof_holes=0, collapse=True, weather=["grime", "moss"], roof=["roof_moss"]),
}


def parse(cond):
    if not cond:
        return "intact", 1
    kind, _, n = cond.partition("-")
    assert kind in KINDS, f"unknown condition {cond!r} (one of {KINDS})"
    return kind, int(n or 1)


def plan(model, cond, blocks, shell, rim, parapet, fascia, flat=None):
    """Features for one condition. `blocks` are [(rect px, height px)], `shell` the non-porch block
    indices. Returns (window state weights or None, door state, [feature dicts])."""
    kind, n = parse(cond)
    r = RECIPES[kind]
    if isinstance(r, list):
        r = r[(n - 1) % len(r)]
    rng = np.random.default_rng([int(model["seed"]), KINDS.index(kind), n])
    door = r["door"][(n - 1) % len(r["door"])]
    feats = []
    for i in shell:
        rect, Hb = blocks[i]
        top = Hb - fascia
        for wall in WALLS:
            for kind_w in r["weather"]:
                f = {"type": "weather", "kind": kind_w, "block": i, "wall": wall}
                if kind_w == "soot":
                    f.update(z0=0, z1=Hb)
                feats.append(f)
        for kind_r in r["roof"]:
            feats.append({"type": kind_r, "block": i})
        for _ in range(rng.integers(r["holes"][0], r["holes"][1] + 1)):
            wall = WALLS[rng.integers(4)]
            L = wall_length(rect, wall)
            size = "medium" if rng.random() < 0.35 else "small"
            w, h = (7, 6) if size == "medium" else (4, 4)
            if L < w + 8 or top - h - 3 < 2:
                continue
            feats.append({"type": "hole", "block": i, "wall": wall, "size": size,
                          "x": int(rng.integers(3, L - w - 3)), "z": int(rng.integers(2, top - h - 2)),
                          "avoid_door": True})
        bites = int(rng.integers(r["bites"][0], r["bites"][1] + 1))
        if bites and (flat is None or i in flat):
            feats.append({"type": "rim_bite", "block": i, "count": bites, "seed": int(rng.integers(1 << 30))})
        x0, y0, x1, y1 = rect
        W, D = x1 - x0, y1 - y0
        inset = rim + 3
        if r.get("collapse") and i == shell[0]:
            # most of the roof is down, not all of it: a big ragged hole off-centre, a slab of the roof
            # still leaning into it, beams fallen across, rubble on the floor
            hw = max(6, int((W - 2 * inset) * rng.uniform(0.6, 0.85)))
            hd = max(6, int((D - 2 * inset) * rng.uniform(0.6, 0.85)))
            feats.append({"type": "roof_hole", "block": i, "x": int(rng.integers(inset, W - inset - hw + 1)),
                          "y": int(rng.integers(inset, D - inset - hd + 1)), "w": hw, "d": hd,
                          "beams": 3, "slabs": 1, "debris": 10, "seed": int(rng.integers(1 << 30))})
        for _ in range(r["roof_holes"]):
            hw, hd = int(rng.integers(6, 12)), int(rng.integers(5, 10))
            if W - 2 * inset - hw < 1 or D - 2 * inset - hd < 1:
                continue
            feats.append({"type": "roof_hole", "block": i, "x": int(rng.integers(inset, W - inset - hw)),
                          "y": int(rng.integers(inset, D - inset - hd)), "w": hw, "d": hd,
                          "beams": int(rng.integers(0, 2)), "debris": 2, "seed": int(rng.integers(1 << 30))})
    return r["windows"], door, feats
