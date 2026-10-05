"""Condition variants: one recipe per state, applied to any building.

`condition: <kind>[-<n>]` (abandoned-1, abandoned-2, damaged, burnt, collapsed, intact; opt-in fortified-1/-2,
tagged-1/-2, mossy-1/-2) turns into
plain features — window/door states, holes, weathering, roof holes, parapet bites — picked by a
generator seeded from the model's seed, the kind and the variant number, so a variant is stable
across facings and heights and the same building in two conditions shares its windows.
"""
import numpy as np

from .features import WALLS, wall_length

KINDS = ("intact", "abandoned", "damaged", "burnt", "collapsed", "fortified", "tagged", "mossy")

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
    # survivors dug in (opt-in: no shipped sheet lists it): fortified-1 holed up and calling for help,
    # fortified-2 the same place overrun — a warning painted on it, blood by the door
    "fortified": [dict(windows={"boarded": 3, "scrap": 2}, door=["barricaded"], holes=(0, 0), bites=(0, 0),
                       roof_holes=0, weather=["grime"], roof=[], fortify=1),
                  dict(windows={"boarded": 2, "scrap": 2, "broken": 1}, door=["boarded"], holes=(0, 1), bites=(0, 1),
                       roof_holes=0, weather=["grime", "rust_streaks"], roof=[], fortify=2)],
}

# layered variants (opt-in): a base condition with cross-cutting layers on top, planned and seeded as the base,
# so tagged-1 is abandoned-2 with the tags on. `roof` adds per-block roof decals, `layers` plain features.
_RUST = {"type": "drips", "kind": "rust", "under": ["sign", "awning"], "length": 10}
_WATER = {"type": "drips", "kind": "water", "under": ["window"]}
_ZS = [3, 5, 2, 13, 18, 22]      # low on the wall first, then up an upper storey


def _tags(seed, count=1, **kw):
    """`count` tags on each wall (so every facing shows some), across windows and boards too."""
    return [{"type": "graffiti", "wall": w, "count": count, "seed": seed + k, "zs": _ZS,
             "over_openings": True, **kw} for k, w in enumerate(WALLS)]


LAYERED = {
    # graffiti on the abandoned / broken-into building, rust run off its sign and awning frames
    "tagged": [dict(base="abandoned-2", layers=_tags(5, 2) + [_RUST]),
               dict(base="damaged", layers=_tags(20, 1, style="throwup") + _tags(30) + [_RUST])],
    # damp: moss on the world-north side of the roof, rain streaks under the sills
    "mossy": [dict(base="intact", roof=["north_moss"], layers=[_WATER]),
              dict(base="abandoned-2", roof=["north_moss"], layers=[_WATER])],
}
# the condition an opt-in one takes its model's condition-limited features from (windows authored per
# condition, awnings, roof kit; not graffiti and the other layers, which are opted into by name):
# fortified-1 holed up in an abandoned-1 building, fortified-2 broken into like damaged, a layered kind its base
LIKE = {"fortified-1": "abandoned-1", "fortified-2": "damaged",
        **{f"{k}-{n + 1}": v["base"] for k, vs in LAYERED.items() for n, v in enumerate(vs)}}


def keys(cond):
    """What a feature's `conditions` may name to show in `cond`: (for most features, for layer features)."""
    kind, n = parse(cond)
    own = {kind, f"{kind}-{n}"}
    like = LIKE.get(f"{kind}-{n}")
    if not like:
        return own, own
    bk, bn = parse(like)
    return own | {bk, f"{bk}-{bn}"}, own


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
    lay = None
    if kind in LAYERED:
        lay = LAYERED[kind][(n - 1) % len(LAYERED[kind])]
        kind, n = parse(lay["base"])
    r = RECIPES[kind]
    if isinstance(r, list):
        r = r[(n - 1) % len(r)]
    if lay:
        r = {**r, "roof": r["roof"] + lay.get("roof", [])}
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
    if r.get("fortify"):
        feats += _fortify(r["fortify"], blocks, shell, rim)
    if lay:
        feats += [dict(f) for f in lay["layers"]]
    return r["windows"], door, feats


def _fortify(n, blocks, shell, rim):
    """Barricades round every wall, and the message: SOS on the roof and HELP on the wall (n = 1), or
    DEAD INSIDE on the roof, blood smeared by the door and an X painted on the wall (n = 2)."""
    from .features import text_mask
    i = shell[0]
    (x0, y0, x1, y1), _ = blocks[i]
    room_w, room_d = x1 - x0 - 2 * rim - 6, y1 - y0 - 2 * rim - 4

    def fits(text, scale):
        h, w = text_mask(text, scale=scale).shape
        return w <= room_w and h <= room_d

    feats = [{"type": "barricade", "seed": n}]
    if n == 1:
        scale = 2 if fits("SOS", 2) else 1
        feats.append({"type": "paint", "surface": "roof", "block": i, "text": "SOS", "scale": scale, "mat": "layer_paint_white"})
        feats.append({"type": "paint", "block": i, "wall": "south", "text": "HELP", "mat": "layer_paint_white",
                      "drips": True, "seed": 1})
    else:
        text = "DEAD INSIDE" if fits("DEAD INSIDE", 1) else "DEAD"
        feats.append({"type": "paint", "surface": "roof", "block": i, "text": text, "mat": "layer_paint_white"})
        feats.append({"type": "smear", "block": i, "wall": "south", "count": 2, "seed": 2, "zs": [4, 6, 2]})
        feats.append({"type": "paint", "block": i, "wall": "south", "glyph": "x", "scale": 2, "mat": "layer_paint_red",
                      "drips": True, "seed": 3})
    return feats
