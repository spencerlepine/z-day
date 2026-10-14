#!/usr/bin/env python3
"""Writes the botanical-decals models: the Botanical Garden's outdoor walk-over ground decals (1x1, no
collider, flat on the lawn / gravel walks). Run from this folder: `python3 botanical-decals-gen.py`.
Edit here and regenerate; the YAML it writes is ordinary object YAML (parts one per line as JSON).
"""
import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
RENDER = {"depth_jump": 0.2, "inner_lines": "none", "ao": {"strength": 0.3, "threshold": 0.35}}

MATS = {
    "leaf_rust": {"ramp": "bush_dead_leaf", "bands": [-0.2, 0.25, 0.6, 0.9]},
    "leaf_straw": {"ramp": "tall_grass_dry", "bands": [-0.2, 0.3, 0.75]},
    "leaf_oak": {"ramp": "oak_leaf", "bands": [-0.2, 0.2, 0.6, 0.9]},
    "leaf_wet": {"ramp": "barn-rot", "bands": [-0.2, 0.3, 0.75]},
    "mud": {"ramp": "oil_slick", "bands": [0.6, 0.95, 0.99]},
    "silt": {"ramp": "sewer-silt", "bands": [-0.2, 0.3, 0.75]},
    "stone": {"ramp": "stone", "bands": [-0.3, 0.2, 0.7]},
    "stone_dark": {"ramp": "stone_dark", "bands": [-0.3, 0.2, 0.7]},
    "flag": {"ramp": "crypt-limestone", "bands": [-0.4, 0.1, 0.6]},
    "moss": {"ramp": "mossy_rocks_moss_forest", "bands": [-0.2, 0.3, 0.75]},
    "moss_wet": {"ramp": "mossy_rocks_moss_swamp", "bands": [-0.2, 0.3, 0.75]},
    "clay": {"ramp": "greenhouse-clay", "bands": [-0.3, 0.2, 0.7]},
    "soil": {"ramp": "greenhouse-soil", "bands": [-0.3, 0.2, 0.7]},
    "petal": {"ramp": "lily_pads_flower", "bands": [-0.1, 0.4, 0.85]},
    "twig": {"ramp": "dead_wood", "bands": [-0.3, 0.2, 0.7]},
    "clip": {"ramp": "hemlock_leaf", "bands": [-0.2, 0.2, 0.55, 0.85]},
    "blade": {"ramp": "tall_grass_blade", "bands": [-0.2, 0.3, 0.75]},
    "weed": {"ramp": "bramble_leaf", "bands": [-0.2, 0.3, 0.75]},
}


def E(c, r, mat, rot=0, group="bits", **kw):
    p = {"group": group, "mat": mat, "ellipsoid": {"c": [round(v, 3) for v in c], "r": [round(v, 3) for v in r]}}
    if rot:
        p["rot"] = [0, round(rot, 1), 0]
    p.update(kw)
    return p


def B(c, half, mat, rot=0, group="bits", **kw):
    p = {"group": group, "mat": mat, "box": {"c": [round(v, 3) for v in c], "half": [round(v, 3) for v in half]}}
    if rot:
        p["rot"] = [0, round(rot, 1), 0]
    p.update(kw)
    return p


def C(a, b, r, mat, group="bits"):
    return {"group": group, "mat": mat, "cone": {"a": [round(v, 3) for v in a], "b": [round(v, 3) for v in b], "r1": r, "r2": r}}


def spots(rng, n, rx=0.34, ry=0.55, gap=0.13):
    """n points spread over the cell's ground ellipse, kept apart so their outlines don't merge."""
    out = []
    for _ in range(400):
        if len(out) == n:
            break
        a, r = rng.uniform(0, 2 * math.pi), math.sqrt(rng.uniform(0, 1))
        x, y = rx * r * math.cos(a), ry * r * math.sin(a)
        if all((x - u) ** 2 + ((y - v) * 0.6) ** 2 > gap * gap for u, v in out):
            out.append((x, y))
    return out


def leaves(seed, n, mats_, size=(0.07, 0.04)):
    rng = random.Random(seed)
    return [E([x, y, 0.01], [size[0] * rng.uniform(0.8, 1.2), size[1] * rng.uniform(0.8, 1.2), 0.012],
              rng.choice(mats_), rng.uniform(0, 180)) for x, y in spots(rng, n, gap=0.11)]


DECALS = {}


SPECKS = ("leaf-litter", "gravel-spill", "dead-petals", "topiary-clippings", "trampled-weeds")


def decal(name, desc, comment, mats, parts, groups=None):
    DECALS[name] = (desc, comment, mats, parts, groups or {"bits": {"k": 0.0}})


def build():
    decal("leaf-litter-variation-1", "Dead leaves blown across the ground in rust, straw and olive-brown.",
          "Dead leaf litter, 1x1: a dozen fallen leaves in rust, straw and olive-brown, scattered flat.",
          ["leaf_rust", "leaf_straw", "leaf_oak"], leaves(1, 12, ["leaf_rust", "leaf_straw", "leaf_oak"]))
    decal("leaf-litter-variation-2", "A thin scatter of dead leaves on the ground.",
          "Dead leaf litter, 1x1: a thinner scatter, mostly rust-brown.",
          ["leaf_rust", "leaf_straw", "leaf_oak"], leaves(2, 8, ["leaf_rust", "leaf_rust", "leaf_straw"]))
    rng = random.Random(3)
    pile = [E([0, 0.05, 0.0], [0.3, 0.32, 0.05], "leaf_wet", group="pile", noise={"amp": 0.02, "freq": 9})]
    pile += [E([x * 0.8, y * 0.55 + 0.05, 0.04], [0.07, 0.045, 0.015], rng.choice(["leaf_wet", "leaf_rust", "leaf_oak"]), rng.uniform(0, 180))
             for x, y in spots(rng, 10, gap=0.09)]
    decal("leaf-pile-wet-variation-1", "A sodden heap of rotting black-brown leaves.",
          "Wet leaf pile, 1x1: a low sodden mound of rotting leaves, a few on top still holding colour.",
          ["leaf_wet", "leaf_rust", "leaf_oak"], pile, {"pile": {"k": 0.03}, "bits": {"k": 0.0, "join": 0.0}})
    rng = random.Random(4)
    pile = [E([0.06, -0.05, 0.0], [0.26, 0.22, 0.035], "leaf_wet", group="pile", noise={"amp": 0.02, "freq": 9}),
            E([-0.18, 0.3, 0.0], [0.16, 0.14, 0.025], "leaf_wet", group="pile", noise={"amp": 0.02, "freq": 9})]
    pile += [E([x * 0.8, y * 0.55, 0.035], [0.06, 0.04, 0.012], rng.choice(["leaf_wet", "leaf_rust"]), rng.uniform(0, 180))
             for x, y in spots(rng, 8, gap=0.09)]
    decal("leaf-pile-wet-variation-2", "Two sodden clumps of rotting leaves.",
          "Wet leaf pile, 1x1: two smaller sodden clumps.", ["leaf_wet", "leaf_rust"], pile,
          {"pile": {"k": 0.03}, "bits": {"k": 0.0, "join": 0.0}})
    for v in (1, 2):
        rng = random.Random(10 + v)
        P = [E([x, y, 0.01], [0.035 * rng.uniform(0.8, 1.4), 0.03 * rng.uniform(0.8, 1.3), 0.02], rng.choice(["stone", "stone_dark"]),
               rng.uniform(0, 180)) for x, y in spots(rng, 14 if v == 1 else 9, gap=0.08)]
        decal(f"gravel-spill-variation-{v}", "Loose gravel kicked off a garden walk onto the grass.",
              "Gravel spill, 1x1: loose pea gravel kicked off a walk onto the lawn.", ["stone", "stone_dark"], P)
    for v, layout in ((1, [(-0.18, 0.42, 15), (0.12, 0.0, -10), (-0.1, -0.45, 25)]),
                      (2, [(0.15, 0.45, -20), (-0.15, 0.02, 12), (0.1, -0.45, -5)])):
        P = []
        for k, (x, y, a) in enumerate(layout):
            P.append(B([x, y, 0.015], [0.16, 0.13, 0.015], "flag", a, group=f"s{k}", radius=0.03,
                       regions=[{"where": f"(x - {x}) * {0.7 if v == 1 else -0.7} + (y - {y}) > 0.08", "mat": "moss"}]))
        decal(f"stepping-stones-variation-{v}", "Three flat limestone stepping stones set in the lawn, moss on their edges.",
              "Stepping stones, 1x1: three flat limestone slabs in a staggered line across the cell, moss on one\n"
              "edge. Lay them in a row for a stepping-stone path across a lawn.",
              ["flag", "moss"], P, {f"s{k}": {"k": 0.0, **({"join": 0.0} if k else {})} for k in range(3)})
    for v in (1, 2):
        rng = random.Random(20 + v)
        P = [E([0.05, 0.05, 0.0], [0.22, 0.18, 0.012], "soil", group="soil", noise={"amp": 0.02, "freq": 9})] if v == 1 else []
        for x, y in spots(rng, 7 if v == 1 else 5, gap=0.12):
            P.append(B([x, y, 0.02], [0.06 * rng.uniform(0.8, 1.3), 0.035, 0.02], "clay", rng.uniform(0, 180), radius=0.01))
        if v == 2:
            P.append(C([0.15, -0.2, 0.06], [-0.05, -0.15, 0.06], 0.06, "clay"))     # a pot rim lying on its side
        decal(f"pot-shards-variation-{v}", "Broken terracotta pot shards on the ground.",
              "Broken terracotta shards, 1x1" + (": a dropped pot's shards round a smear of soil." if v == 1 else ": shards and a rim."),
              ["clay", "soil"], P, {"soil": {"k": 0.0}, "bits": {"k": 0.0, "join": 0.0}})
    for v in (1, 2):
        rng = random.Random(30 + v)
        P = []
        for x, y in spots(rng, 6 if v == 1 else 4, gap=0.15):
            P.append(E([x, y, 0.025], [0.06, 0.05, 0.025], "petal" if rng.random() < 0.6 else "leaf_rust", rng.uniform(0, 180),
                       noise={"amp": 0.012, "freq": 14}))
            P.append(C([x, y, 0.01], [x + rng.uniform(-0.15, 0.15), y + rng.uniform(-0.25, 0.25), 0.01], 0.012, "leaf_straw"))
        P += leaves(32 + v, 5, ["petal", "leaf_straw"], size=(0.04, 0.025))
        decal(f"dead-petals-variation-{v}", "Fallen dead rose heads and faded petals.",
              "Dead flower heads, 1x1: fallen dead roses gone dusty-rose and brown on their dry stalks, loose petals.",
              ["petal", "leaf_rust", "leaf_straw"], P)
    for v in (1, 2):
        rng = random.Random(40 + v)
        P = [E([x * 0.8, y * 0.6, 0.0], [rng.uniform(0.1, 0.17), rng.uniform(0.08, 0.13), 0.03], "moss" if v == 1 else "moss_wet",
               group="moss", noise={"amp": 0.02, "freq": 10}) for x, y in spots(rng, 4, gap=0.18)]
        decal(f"moss-patch-variation-{v}", "A cushion of dusky moss creeping over the ground.",
              "Moss patch, 1x1: low cushions of dusky moss (" + ("forest olive" if v == 1 else "wet grey-green") + ") on a path or a shaded lawn.",
              ["moss", "moss_wet"], P, {"moss": {"k": 0.05}})
    for v in (1, 2):
        rng = random.Random(50 + v)
        P = []
        for x, y in spots(rng, 6, gap=0.13):
            a = rng.uniform(0, math.pi)
            P.append(C([x - 0.1 * math.cos(a), y - 0.15 * math.sin(a), 0.015], [x + 0.1 * math.cos(a), y + 0.15 * math.sin(a), 0.015], 0.014, "twig"))
            P.append(E([x + 0.05, y, 0.03], [0.05, 0.04, 0.025], "clip" if v == 1 else rng.choice(["clip", "leaf_oak"]), noise={"amp": 0.01, "freq": 14}))
        decal(f"topiary-clippings-variation-{v}", "Hedge clippings left where the shears stopped: cut twigs and sprigs.",
              "Topiary clippings, 1x1: cut twigs and dark sprigs left under a clipped hedge, the shears long gone.",
              ["twig", "clip", "leaf_oak"], P)
    for v in (1, 2):
        P = [E([0, 0, 0.0], [0.34, 0.42, 0.012], "silt", group="mud", noise={"amp": 0.006, "freq": 7})]
        for k in range(4):
            side = 1 if k % 2 else -1
            y = -0.36 + 0.22 * k
            x = 0.09 * side + (0.05 if v == 2 else 0)
            yaw = 8 if v == 1 else -12
            P.append(E([x, y, 0.02], [0.045, 0.075, 0.01], "mud", yaw, group="prints"))
            P.append(E([x, y + 0.1, 0.02], [0.04, 0.035, 0.01], "mud", group="prints"))
        decal(f"mud-footprints-variation-{v}", "Boot prints trodden through a muddy patch.",
              "Footprint trail in mud, 1x1: a wet silt patch with a line of boot prints walking north through it.",
              ["silt", "mud"], P, {"mud": {"k": 0.04}, "prints": {"k": 0.0, "join": 0.0}})
    for v in (1, 2):
        rng = random.Random(60 + v)
        P = []
        base = rng.uniform(-0.5, 0.5)
        for x, y in spots(rng, 9, rx=0.22, ry=0.4, gap=0.08):
            a = base + rng.uniform(-0.4, 0.4)
            L = rng.uniform(0.12, 0.2)
            P.append(C([x, y, 0.012], [x + L * math.cos(a), y + 1.6 * L * math.sin(a), 0.012], 0.016, rng.choice(["blade", "weed", "leaf_straw"])))
        decal(f"trampled-weeds-variation-{v}", "Weeds trodden flat into the lawn.",
              "Trampled weeds, 1x1: weed and grass blades trodden flat, all lying the same way, where something walked.",
              ["blade", "weed", "leaf_straw"], P)


def emit(name, desc, comment, mats, parts, groups):
    lines = ["# " + l for l in comment.strip().split("\n")]
    lines += ["# Walk-over: no collider. Generated by botanical-decals-gen.py: edit that and rerun, not this file.",
              f"name: {name}", f"description: {json.dumps(desc)}", "cells: [1, 1]", "foot: [8, 8]", "box: null",
              "shadow: null", "seed: 1",
              f"render: {json.dumps({**RENDER, 'outline': False} if name.startswith(SPECKS) else RENDER)}", "materials:"]
    lines += [f"  {m}: {json.dumps(MATS[m])}" for m in mats]
    lines.append("groups:")
    lines += [f"  {g}: {json.dumps(v)}" for g, v in groups.items()]
    lines.append("parts:")
    lines += [f"  - {json.dumps(p)}" for p in parts]
    (HERE / f"{name}.object.yaml").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    build()
    for name in sys.argv[1:] or DECALS:
        emit(name, *DECALS[name])
        print("wrote", name)
