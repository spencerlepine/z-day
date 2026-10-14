"""Load an effect `.model` file (YAML): materials, optional static parts on bones, particle
emitters, and the one animation the effect plays.

See README.md -> "Model file reference" for the format. Forked from .claude/tools/art/characters/body-sheets's
spritegen/model.py; the differences are listed in the README ("Changes from character-sprite-generator").
"""
import copy
import math
import os

import numpy as np
import yaml

from . import sdf
from .expr import EXPR_ENV, REGION_ENV, compile_expr, eval_expr
from .particles import Emitter

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DEFAULTS = {
    "frame": [16, 16],
    "stylize": [1.0, 1.0, 1.0],
    # Effects pin their scale and anchor: the anchor is the ground point (world effects) or the
    # centre (trail particles), the same pixel in every frame.
    "camera": {"elevation": 35.0, "scale": 16.0, "anchor": None},
    "render": {
        "supersample": 8,        # sub-samples per pixel side
        "coverage": 0.38,        # fraction of a pixel that must be covered to fill it
        "outline": False,        # the 1 px silhouette outline (off by default for effects)
        "inner_lines": "none",   # "selout" | "black" | "none"
        "depth_jump": 0.12,      # metres of depth step that draws an inner line
        "light": [-0.45, 0.65, 0.62],  # screen space: right, up, toward viewer
        "bands": [0.05, 0.72],   # N.L thresholds: below first = shadow, above second = highlight
        "emissive_bands": [0.45, 0.8],  # N.V thresholds for emissive ramps: rim / body / core
        "ground_clip": True,     # nothing renders below z = 0
        "far_shade": 0.03,       # parts flagged far_shade get one band darker when this much behind
        "edge_check": True,      # warn when art reaches the frame edge (clipped)
        "tile": False,           # wrap particles across the frame edges (seamless tiling)
        "march_step": 0.7,       # ray-march step factor (< 1 because noise bends the distance field)
        "edge_alpha": 1.0,       # alpha cap for silhouette-edge pixels (a see-through fringe)
        "thin_alpha": 1.0,       # alpha cap where the volume is thinner than thin_depth behind the surface
        "thin_depth": 0.2,       # metres the ray must stay inside for a pixel to count as thick
        "max_alpha_levels": 4,   # warn when a sheet uses more distinct translucent alphas than this
    },
    "output": {
        "dir": "output/{name}",
        "sheet_name": "{w}x{h}-{name}-sheet",
        "atlas_name": "{name}",
    },
}

CHANNELS = ("pitch", "yaw", "roll", "tx", "ty", "tz", "scale", "swell")
CH = {c: i for i, c in enumerate(CHANNELS)}
REST = np.array([0, 0, 0, 0, 0, 0, 1, 1], dtype=float)
MIRROR_SIGN = np.array([1, -1, -1, 1, -1, 1, 1, 1], dtype=float)  # yaw, roll, ty flip on the right side


def deep_merge(base, over):
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def euler(pitch=0.0, yaw=0.0, roll=0.0):
    """Rotation matrix. pitch>0 tips +x up, yaw>0 turns +x toward +y, roll>0 tips +z toward +y."""
    p, y, r = np.radians([pitch, yaw, roll])
    cz, sz = math.cos(y), math.sin(y)
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    cp, sp = math.cos(-p), math.sin(-p)
    Ry = np.array([[cp, 0, sp], [0, 1, 0], [-sp, 0, cp]])
    cr, sr = math.cos(-r), math.sin(-r)
    Rx = np.array([[1, 0, 0], [0, cr, -sr], [0, sr, cr]])
    return Rz @ Ry @ Rx


# ------------------------------------------------------------------ model pieces

class Bone:
    def __init__(self, name, parent, pivot, scale, side):
        self.name, self.parent, self.side = name, parent, side
        self.pivot = np.asarray(pivot, float)          # canonical (authoring) space
        self.scale = float(scale)


class Part:
    KINDS = ("ellipsoid", "cone", "box")

    def __init__(self, name, spec, bone, flip_y, mat_names):
        self.name, self.bone, self.flip_y = name, bone, flip_y
        self.group = spec.get("group", "body")
        self.mat = spec.get("mat")
        if self.mat not in mat_names:
            raise ValueError(f"part {name}: unknown material {self.mat!r}")
        self.op = spec.get("op", "union")
        self.far_shade = bool(spec.get("far_shade", False))
        self.regions = []
        for i, r in enumerate(spec.get("regions", []) or []):
            if r["mat"] not in mat_names:
                raise ValueError(f"part {name}: region uses unknown material {r['mat']!r}")
            self.regions.append((compile_expr(r["where"], f"{name}.regions[{i}]"), r["mat"]))
        kinds = [k for k in self.KINDS if k in spec]
        if len(kinds) != 1:
            raise ValueError(f"part {name}: needs exactly one of {self.KINDS}")
        self.kind = kinds[0]
        g = spec[self.kind]
        f = (lambda v: np.array([v[0], -v[1], v[2]], float)) if flip_y else (lambda v: np.asarray(v, float))
        if self.kind == "ellipsoid":
            self.c, self.r = f(g["c"]), np.asarray(g["r"], float)
            self.center = self.c
        elif self.kind == "cone":
            self.a, self.b = f(g["a"]), f(g["b"])
            self.r1, self.r2 = float(g["r1"]), float(g.get("r2", g["r1"]))
            self.center = 0.5 * (self.a + self.b)
        else:
            self.c, self.half = f(g["c"]), np.asarray(g["half"], float)
            self.radius = float(g.get("radius", 0.0))
            self.center = self.c
        self.rot = None
        if "rot" in spec:
            pit, yaw, rol = spec["rot"]
            if flip_y:
                yaw, rol = -yaw, -rol
            self.rot = euler(pit, yaw, rol)
        self.squash = None
        if "squash" in spec:
            sc = spec["squash"]
            self.squash = (f(sc.get("center", self.center)), np.asarray(sc["scale"], float))

    def sdf(self, c):
        k = 1.0
        if self.squash is not None:
            sc, s = self.squash
            c = sc + (c - sc) / s
            k = s.min()
        if self.rot is not None:
            c = self.center + (c - self.center) @ self.rot
        if self.kind == "ellipsoid":
            d = sdf.ellipsoid(c, self.c, self.r)
        elif self.kind == "cone":
            d = sdf.round_cone(c, self.a, self.b, self.r1, self.r2)
        else:
            d = sdf.round_box(c, self.c, self.half, self.radius)
        return d * k


class Animation:
    """The effect's single animation. `variants` > 0 makes it a multi-row (trail) sheet."""

    def __init__(self, spec, model):
        self.fps = float(spec.get("fps", 10))
        self.loop = bool(spec.get("loop", True))
        self.frames = int(spec.get("frames", 8))
        self.named_variants = "variants" in spec
        self.variants = int(spec.get("variants", 1))
        self.period = self.frames / self.fps          # seconds; a loop repeats every `period`
        self.vars = [(k, compile_expr(v, f"animation.vars.{k}")) for k, v in (spec.get("vars") or {}).items()]
        self.channels = []
        for key, expr in (spec.get("channels") or {}).items():
            if "." not in key:
                raise ValueError(f"animation: channel {key!r} must look like bone.channel")
            bname, ch = key.rsplit(".", 1)
            if ch not in CH:
                raise ValueError(f"animation: unknown channel {ch!r} (use one of {CHANNELS})")
            code = compile_expr(expr, f"animation.channels.{key}")
            for bi, sign in model.resolve_bone(bname):
                self.channels.append((bi, CH[ch], sign[CH[ch]], code))

    def env(self, f, variant):
        env = dict(EXPR_ENV)
        env.update(f=float(f), n=float(self.frames), t=f / max(self.frames, 1), fps=self.fps,
                   T=self.period, time=f / self.fps, v=float(variant), variants=float(self.variants))
        for k, code in self.vars:
            env[k] = eval_expr(code, env)
        return env

    def pose(self, model, env):
        P = np.tile(REST, (len(model.bones), 1))
        for bi, ci, sign, code in self.channels:
            P[bi, ci] = eval_expr(code, env) * sign
        return P


class Scene:
    """Everything that is solid in one frame: posed parts plus this frame's particles."""

    def __init__(self, mats, scales, particles):
        self.mats, self.scales, self.particles = mats, scales, particles


class Model:
    def __init__(self, path):
        self.path = os.path.abspath(path)
        with open(path) as fh:
            raw = yaml.safe_load(fh)
        self.raw = raw
        self.name = raw.get("name") or os.path.splitext(os.path.basename(path))[0]
        cfg = deep_merge(DEFAULTS, {k: raw[k] for k in ("frame", "stylize", "camera", "render", "output") if k in raw})
        self.frame = tuple(int(v) for v in cfg["frame"])
        self.stylize = np.asarray(cfg["stylize"], float)
        self.cam = cfg["camera"]
        if self.cam.get("anchor") is None:
            raise ValueError(f"{self.name}: camera.anchor is required (the ground or centre pixel)")
        self.scale = float(self.cam["scale"])
        self.anchor = tuple(float(v) for v in self.cam["anchor"])
        self.rnd = cfg["render"]
        self.out = cfg["output"]
        self._load_palette(raw)
        self._load_rig(raw)
        self.anim = Animation(raw.get("animation") or {}, self)
        self.emitters = [Emitter(k, v, self) for k, v in (raw.get("emitters") or {}).items()]

    # ---------------------------------------------------------- palette
    def _load_palette(self, raw):
        lib = {"ramps": {}, "singles": {}, "outline": [26, 19, 16]}
        pal_name = raw.get("palette")
        if pal_name:
            lib = deep_merge(lib, load_palette(pal_name))
        outline = raw.get("outline", lib["outline"])
        if isinstance(outline, str):
            outline = lib["singles"][outline]
        colors = [(0, 0, 0), tuple(outline)]
        alphas = [0, 255]
        self.mats = {}
        for name, spec in (raw.get("materials") or {}).items():
            a = spec.get("alpha", 1.0)                  # one value, or [shadow, base, highlight]
            a = [float(x) for x in a] if isinstance(a, (list, tuple)) else [float(a)] * 3
            if len(a) != 3 or not all(0 < x <= 1 for x in a):
                raise ValueError(f"material {name}: alpha is one value or three, each in (0, 1]")
            m = {"priority": float(spec.get("priority", 1.0)), "emissive": bool(spec.get("emissive", False))}
            if "ramp" in spec:
                ramp = spec["ramp"]
                ramp = lib["ramps"][ramp] if isinstance(ramp, str) else ramp
                if len(ramp) != 3:
                    raise ValueError(f"material {name}: a ramp needs 3 colours (shadow, base, highlight)")
                ramp = [lib["singles"][c] if isinstance(c, str) else c for c in ramp]
                m["idx"] = list(range(len(colors), len(colors) + 3))
                colors += [tuple(c) for c in ramp]
                alphas += [int(round(x * 255)) for x in a]
            else:
                col = spec["color"]
                col = lib["singles"][col] if isinstance(col, str) else col
                m["idx"] = [len(colors)] * 3
                colors.append(tuple(col))
                alphas.append(int(round(a[1] * 255)))
            self.mats[name] = m
        self.palette = np.array(colors, dtype=np.uint8)
        self.alpha = np.array(alphas, dtype=np.uint8)
        self.priority = np.ones(len(colors))
        self.shadow_of = np.arange(len(colors))       # used for "selout" inner lines
        for m in self.mats.values():
            for i in set(m["idx"]):
                self.priority[i] = m["priority"]
            if m["idx"][0] != m["idx"][2]:
                # with no outline there's no near-black in the sprite, so a shadow pixel stays
                # shadow rather than becoming an isolated outline-coloured speck
                self.shadow_of[m["idx"][0]] = 1 if self.rnd["outline"] else m["idx"][0]
                self.shadow_of[m["idx"][1]] = m["idx"][0]
                self.shadow_of[m["idx"][2]] = m["idx"][0]

    # ---------------------------------------------------------- rig + parts
    def _load_rig(self, raw):
        self.bones, self.bone_index, self._mirrored = [], {}, set()
        for spec in raw.get("bones") or [{"name": "root"}]:
            sides = [("l", 1), ("r", -1)] if spec.get("mirror") else [(None, 1)]
            if spec.get("mirror"):
                self._mirrored.add(spec["name"])
            for side, s in sides:
                name = spec["name"] + (f"_{side}" if side else "")
                parent = spec.get("parent")
                if parent is not None:
                    if parent in self._mirrored:
                        if not side:
                            raise ValueError(f"bone {name}: parent {parent} is mirrored, so it must be too")
                        parent = f"{parent}_{side}"
                    if parent not in self.bone_index:
                        raise ValueError(f"bone {name}: parent {parent!r} must be listed before it")
                    parent = self.bone_index[parent]
                piv = np.asarray(spec.get("pivot", [0, 0, 0]), float) * [1, s, 1]
                self.bone_index[name] = len(self.bones)
                self.bones.append(Bone(name, -1 if parent is None else parent, piv, spec.get("scale", 1.0), side))

        self.groups = {}
        for gname, g in (raw.get("groups") or {"body": {}}).items():
            self.groups[gname] = {"k": float(g.get("k", 0.0)), "join": float(g.get("join", 0.0))}
        self.base_group = next(iter(self.groups))

        mat_names = set(self.mats)
        self.parts = []
        for spec in raw.get("parts") or []:
            sides = [("l", False), ("r", True)] if spec.get("mirror") else [(None, False)]
            for side, flip in sides:
                bname = spec.get("bone", "root")
                if bname in self._mirrored:
                    if not side:
                        raise ValueError(f"part {spec['name']}: bone {bname} is mirrored, so mirror the part too")
                    bname = f"{bname}_{side}"
                if bname not in self.bone_index:
                    raise ValueError(f"part {spec['name']}: unknown bone {bname!r}")
                name = spec["name"] + (f"_{side}" if side else "")
                p = Part(name, dict(spec, group=spec.get("group", self.base_group)), self.bone_index[bname],
                         flip, mat_names)
                if p.group not in self.groups:
                    raise ValueError(f"part {name}: unknown group {p.group!r}")
                self.parts.append(p)
        self.bone_parts = {}
        for i, p in enumerate(self.parts):
            self.bone_parts.setdefault(p.bone, []).append(i)

    def resolve_bone(self, name):
        """Bone name -> [(index, sign vector)]. A mirrored base name hits both sides."""
        if name in self._mirrored:
            return [(self.bone_index[f"{name}_l"], np.ones(8)), (self.bone_index[f"{name}_r"], MIRROR_SIGN)]
        if name not in self.bone_index:
            known = sorted(set(self.bone_index) | self._mirrored)
            raise ValueError(f"unknown bone {name!r}; bones are {known}")
        return [(self.bone_index[name], np.ones(8))]

    # ---------------------------------------------------------- posing
    def part_matrices(self, pose):
        """Per-bone 4x4 (rest -> posed model space) incl. swell, and uniform scale factors."""
        world, wscale = [], []
        mats, scales = [], []
        for bi, b in enumerate(self.bones):
            piv = b.pivot * self.stylize
            pv = pose[bi]
            s = b.scale * pv[CH["scale"]]
            L = np.eye(4)
            L[:3, :3] = euler(pv[0], pv[1], pv[2]) * s
            L[:3, 3] = piv + pv[3:6] - L[:3, :3] @ piv
            if b.parent >= 0:
                W = world[b.parent] @ L
                ws = wscale[b.parent] * s
            else:
                W, ws = L, s
            world.append(W)
            wscale.append(ws)
            sw = pv[CH["swell"]]
            S = np.eye(4)
            S[:3, :3] *= sw
            S[:3, 3] = piv - sw * piv
            mats.append(W @ S)
            scales.append(ws * sw)
        return mats, np.array(scales)

    def tile_period(self):
        """World offsets (x, y) that shift the image by exactly one frame width / height."""
        fw, fh = self.frame
        return fw / self.scale, fh / (self.scale * math.sin(math.radians(self.cam["elevation"])))

    def scene(self, f, variant=0):
        a = self.anim
        env = a.env(f, variant)
        mats, scales = self.part_matrices(a.pose(self, env))
        parts = []
        for em in self.emitters:
            parts += em.instances(f / a.fps, variant, env, a.loop, a.period)
        if self.rnd["tile"]:
            # wrap every particle into the tile and add its eight neighbours' copies, so whatever
            # leaves one edge comes back in at the opposite one
            px, py = self.tile_period()
            tiled = []
            for p in parts:
                cx = (p.c[0] + px / 2) % px - px / 2
                cy = (p.c[1] + py / 2) % py - py / 2
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        q = copy.copy(p)
                        q.c = np.array([cx + dx * px, cy + dy * py, p.c[2]])
                        tiled.append(q)
            parts = tiled
        return Scene(mats, scales, [p for p in parts if self._on_screen(p)])

    def _on_screen(self, p, pad=3):
        """False when a particle (plus its noise and its group's blend radius) can't reach any
        rendered pixel, so it can't change the frame: skipping it is only a speed-up."""
        e = math.radians(self.cam["elevation"])
        reach = (p.r.max() * (1 + p.rough) + self.groups[p.group]["k"]) * self.scale + pad
        x = self.anchor[0] + p.c[0] * self.scale
        y = self.anchor[1] - (p.c[1] * math.sin(e) + p.c[2] * math.cos(e)) * self.scale
        fw, fh = self.frame
        return -reach < x < fw + reach and -reach < y < fh + reach

    # ---------------------------------------------------------- distance field
    def _particle_sdf(self, P, pt):
        d = sdf.ellipsoid(P, pt.c, pt.r)
        if pt.rough <= 0 and pt.breakup <= 0:
            return d
        rm = float(pt.r.mean())
        reach = pt.rough * rm
        near = d < reach + 0.01                  # only points the noise can move get noise
        if near.any():
            q = (P[near] - pt.c) / rm * pt.freq
            q[:, 2] -= pt.churn * pt.age
            dn = d[near]
            if pt.rough > 0:
                dn = dn + reach * sdf.value_noise(q, pt.seed)
            if pt.breakup > 0:
                # keep only where a second noise is above a threshold that rises with breakup:
                # 0 = whole, 1 = gone, in between = ragged fragments
                thr = -1.1 + 2.2 * pt.breakup
                dn = np.maximum(dn, (thr - sdf.value_noise(q + 17.31, pt.seed + 1)) * 0.3 * rm / pt.freq)
            d = d.copy()
            d[near] = dn
        d[~near] -= reach                        # a lower bound out there: safe to march by
        return d

    def sdf(self, P, scene, want=False):
        mats, scales = scene.mats, scene.scales
        smin_style = self.stylize.min()
        rows, groups, ops = [], [], []
        canon, kscale = {}, {}
        for bi in self.bone_parts:
            Minv = np.linalg.inv(mats[bi])
            canon[bi] = (P @ Minv[:3, :3].T + Minv[:3, 3]) / self.stylize
            kscale[bi] = scales[bi] * smin_style
        for part in self.parts:                  # row i = part i, then the particles
            rows.append(part.sdf(canon[part.bone]) * kscale[part.bone])
            groups.append(part.group)
            ops.append(part.op)
        for pt in scene.particles:
            rows.append(self._particle_sdf(P, pt))
            groups.append(pt.group)
            ops.append("union")
        if not rows:
            d = np.full(len(P), 1e3)
            return (d, np.zeros(len(P), int), P.copy()) if want else d
        gd, subs = {}, {}
        for i, (g, op) in enumerate(zip(groups, ops)):
            if op == "subtract":
                subs.setdefault(g, []).append(i)
                continue
            gd[g] = rows[i] if g not in gd else sdf.smin(gd[g], rows[i], self.groups[g]["k"])
        for gname, ids in subs.items():
            for i in ids:
                if gname in gd:
                    gd[gname] = sdf.ssub(gd[gname], rows[i], self.groups[gname]["k"])
        d = None
        for gname, g in self.groups.items():
            if gname not in gd:
                continue
            d = gd[gname] if d is None else sdf.smin(d, gd[gname], g["join"])
        if d is None:
            d = np.full(len(P), 1e3)
        if self.rnd["ground_clip"]:
            d = np.maximum(d, -P[:, 2])
        if not want:
            return d
        union = np.array([i for i, op in enumerate(ops) if op == "union"])
        pid = union[np.argmin(np.stack([rows[i] for i in union]), axis=0)]
        cpts = P.copy()
        for i in np.unique(pid):
            if i < len(self.parts):
                m = pid == i
                cpts[m] = canon[self.parts[i].bone][m]
                if self.parts[i].flip_y:
                    cpts[m, 1] *= -1
        return d, pid, cpts

    def material_of(self, pid, cpts, scene):
        """Material name per point: a part's (after its region rules) or a particle's."""
        out = np.empty(len(pid), dtype=object)
        n_parts = len(self.parts)
        for i in np.unique(pid):
            m = pid == i
            if i >= n_parts:
                out[m] = scene.particles[i - n_parts].mat
                continue
            part = self.parts[i]
            names = np.full(m.sum(), part.mat, dtype=object)
            if part.regions:
                c = cpts[m]
                env = dict(REGION_ENV, x=c[:, 0], y=c[:, 1], z=c[:, 2])
                for code, mat in part.regions:
                    sel = np.asarray(eval(code, {"__builtins__": {}}, env), bool)
                    names[np.broadcast_to(sel, names.shape)] = mat
            out[m] = names
        return out


def load_palette(name):
    """A palette file from palettes/; `extends: <other>` merges the other file in underneath."""
    p = name if os.path.exists(name) else os.path.join(REPO, "palettes", f"{name}.yaml")
    with open(p) as fh:
        pal = yaml.safe_load(fh) or {}
    base = pal.pop("extends", None)
    return deep_merge(load_palette(base), pal) if base else pal
