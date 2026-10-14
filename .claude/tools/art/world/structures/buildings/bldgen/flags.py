"""Global flags (buildings-revamp round 2). The round-2 look is the DEFAULT (see DEFAULTS); `--legacy` turns it all off.

Set once from the command line (cli.main) before any Pool is created, so forked workers inherit
them; load_model / load_palette call apply_model / apply_palette at their end. A set flag FORCES
its model / material keys, overriding the per-model values. Keys a feature has not implemented yet
are simply ignored by the renderer.

`--legacy` = every flag off (the old pixels). `--round2` = the full preset (ROUND2). A model with
`legacy: true` ignores the model-level flags. Explicit flags override the defaults. `lip` and `cap` are exclusive: if both are on, lip
wins on flat roofs and the cap keys are not set.
"""

import copy

FLAGS = {
    "roof_lip": None,       # "inset-wide" | "inset-tall"
    "roof_chamfer": None,   # 4..6 (px)
    "ledges": False,
    "roof_cap": None,       # "dark"
    "corner_half": False,
    "base": None,           # "seeded"
    "round_px": False,
    "brick_varied": False,
    "brick_quoin": False,   # with brick_varied: stone quoins on the wall corners
    "brick_strength": None, # "soft" | "normal" (default) | "bold"
}

ROUND2 = {
    "roof_lip": "inset-wide", "roof_chamfer": 5, "ledges": True, "roof_cap": "dark",
    "corner_half": True, "base": "seeded", "round_px": True, "brick_varied": True,
}

# the shipped look: lip wins over cap/chamfer, so those two stay off; no quoins; normal brick strength
DEFAULTS = {
    "roof_lip": "inset-wide", "ledges": True, "base": "seeded", "round_px": True,
    "brick_varied": True, "corner_half": True,
}

LIPS = {"inset-wide": {"lip": "inset", "lip_w": 3, "lip_h": 2},
        "inset-tall": {"lip": "inset", "lip_w": 2, "lip_h": 4}}


def configure(**kw):
    """Reset FLAGS, then apply: legacy (all off) | round2 preset | DEFAULTS, then explicit flags over it.
    An explicit value of False / "off" switches that flag off."""
    for k in FLAGS:
        FLAGS[k] = False if isinstance(FLAGS[k], bool) else None
    if not kw.get("legacy"):
        FLAGS.update(ROUND2 if kw.get("round2") else DEFAULTS)
    for k, v in kw.items():
        if k not in FLAGS or v is None:
            continue
        off = v is False or v == "off"
        FLAGS[k] = (False if isinstance(FLAGS[k], bool) else None) if off else v


# Per-flag mapping tables: later steps fill/adjust their entry.
def apply_model(m):
    f = FLAGS
    if m.get("legacy"):
        return m
    if any(f.values()):
        m["_pristine"] = copy.deepcopy(m)  # model.build falls back to it where the new look would move the sprite size
    roof = m.setdefault("roof", {})
    if f["roof_lip"]:                                   # item 1
        roof.update(LIPS[f["roof_lip"]])
    if f["roof_chamfer"]:                               # item 2
        roof.update({"edge": "chamfer", "edge_w": int(f["roof_chamfer"]), "edge_blend": True})
    if f["ledges"]:                                     # item 3
        m["ledge"] = {"w": 2, "storeys": True}
    if f["roof_cap"] and not f["roof_lip"]:             # item 4 (lip wins)
        roof.update({"cap": "overhang", "cap_w": 1, "cap_mat": "cap_dark"})
    if f["corner_half"] and "corner_r" in m:            # item 5
        m["corner_r"] = 6
        m["cut_step"] = 2
    if f["base"]:                                       # item 6
        m["base"] = {"kinds": ["plinth", "footing", "curb", "bevel", "panels"], "seed": m.get("seed", 0)}
    if f["round_px"]:                                   # item 7
        m["round_px"] = True
    if m.get("brick_varied"):                           # item 8, per model: true | quoin
        twin = {"brick": "brick_varied", "brick_buff": "brick_buff_varied", "brick_brown": "brick_brown_varied"}
        suf = "_quoin" if m["brick_varied"] == "quoin" else ""
        for mm in [m] + list(m.get("blocks", [])):
            w = mm.get("materials", {}).get("wall")
            if w in twin:
                mm["materials"]["wall"] = twin[w] + suf
    return m


BRICK_VARIED = {"brick_red": "brick_varied", "brick_buff": "brick_buff_varied", "brick_brown": "brick_brown_varied"}
BRICK_STRENGTH = {"soft": (2.4, 0.04), "normal": (3.2, 0.07), "bold": (4.2, 0.12)}


def apply_palette(p):
    if FLAGS["brick_varied"]:                           # item 8: every brick-pattern brick material becomes its varied twin
        spread, off = BRICK_STRENGTH[FLAGS["brick_strength"] or "normal"]
        mats = p["materials"]
        for name, m in list(mats.items()):
            twin = BRICK_VARIED.get(m.get("ramp")) if m.get("pattern") == "brick" else None
            if twin:
                v = dict(mats[twin + ("_quoin" if FLAGS["brick_quoin"] else "")])
                v["varied"] = {**v["varied"], "spread": spread, "off": off}
                mats[name] = v
    return p


configure()   # the defaults are live on import; cli.main re-configures from the command line
