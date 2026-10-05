"""Load a `.model` file (YAML) into bones, parts, materials and animations.

See README.md -> "Model file reference" for the format.
"""
import copy
import math
import os

import numpy as np
import yaml

from . import sdf

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DEFAULTS = {
    "frame": [24, 24],
    "stylize": [1.0, 1.0, 1.0],
    "camera": {"elevation": 35.0, "scale": "auto", "anchor": "auto", "fit": ["idle"]},
    "render": {
        "supersample": 8,        # sub-samples per pixel side
        "coverage": 0.38,        # fraction of a pixel that must be covered to fill it
        "outline": True,         # the 1 px silhouette outline; false = the shape's own edge pixels
        "inner_lines": "selout", # "selout" | "black" | "none"
        "depth_jump": 0.12,      # metres of depth step that draws an inner line
        "light": [-0.45, 0.65, 0.62],  # screen space: right, up, toward viewer
        "bands": [0.05, 0.72],   # N.L thresholds: below first = shadow, above second = highlight
        "ground_clip": True,     # nothing renders below z = 0 (used by sink-into-ground deaths)
        "far_shade": 0.03,       # parts flagged far_shade get one band darker when this much behind
        "reach": 2.5,            # metres (after stylize) from the origin toward the camera that rays start at
    },
    "output": {
        "dir": "output/{name}",
        "sheet_name": "16x16-{anim}-sheet",
        "columns": 4,
        "directions": ["down", "right", "up"],
        "eight_directions": False,   # true: also render down_right and up_right (see README)
        "required": None,            # animations a full build warns about; None = build.REQUIRED_ANIMS
    },
}

# A diagonal view is between two cardinal ones; per-direction animation data that doesn't name
# the diagonal is derived from these two (vertical first: it supplies the frame count).
DIAGONALS = {"down_right": ("down", "right"), "up_right": ("up", "right")}
# How side-on a view is, for expressions: `side_on` = 1 right, 0.5 diagonal, 0 down/up.
SIDE_ON = {"right": 1.0, "down_right": 0.5, "up_right": 0.5}

CHANNELS = ("pitch", "yaw", "roll", "tx", "ty", "tz", "scale", "swell")
CH = {c: i for i, c in enumerate(CHANNELS)}
REST = np.array([0, 0, 0, 0, 0, 0, 1, 1], dtype=float)
MIRROR_SIGN = np.array([1, -1, -1, 1, -1, 1, 1, 1], dtype=float)  # yaw, roll, ty flip on the right side


def load_raw(path):
    """A model file's YAML, with its `include:` (a model path relative to it) merged underneath:
    the including file's keys win, dicts merging key by key (so `materials` can recolour a few)."""
    with open(path) as fh:
        raw = yaml.safe_load(fh)
    inc = raw.pop("include", None)
    if inc:
        raw = deep_merge(load_raw(os.path.join(os.path.dirname(os.path.abspath(path)), inc)), raw)
    return raw


def deep_merge(base, over):
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def euler(pitch=0.0, yaw=0.0, roll=0.0):
    """Rotation matrix. pitch>0 tips +x up (nose up / hanging limb swings forward),
    yaw>0 turns +x toward +y (turn left), roll>0 tips +z toward +y (lean left)."""
    p, y, r = np.radians([pitch, yaw, roll])
    cz, sz = math.cos(y), math.sin(y)
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    cp, sp = math.cos(-p), math.sin(-p)
    Ry = np.array([[cp, 0, sp], [0, 1, 0], [-sp, 0, cp]])
    cr, sr = math.cos(-r), math.sin(-r)
    Rx = np.array([[1, 0, 0], [0, cr, -sr], [0, sr, cr]])
    return Rz @ Ry @ Rx


# ------------------------------------------------------------------ expressions

def _clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def _smooth(x):
    x = _clamp(x)
    return x * x * (3 - 2 * x)


def _seq(i, values):
    i = int(round(i))
    return values[max(0, min(len(values) - 1, i))]


def _keys(x, pts):
    pts = sorted(pts, key=lambda kv: kv[0])
    if x <= pts[0][0]:
        return pts[0][1]
    for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
        if x <= t1:
            return v0 + (v1 - v0) * _smooth((x - t0) / max(t1 - t0, 1e-9))
    return pts[-1][1]


EXPR_ENV = {
    "sin": math.sin, "cos": math.cos, "tan": math.tan, "abs": abs, "min": min, "max": max,
    "sqrt": math.sqrt, "exp": math.exp, "pi": math.pi, "tau": math.tau,
    "radians": math.radians, "degrees": math.degrees,
    "clamp": _clamp, "smooth": _smooth, "lerp": lambda a, b, t: a + (b - a) * t,
    "seq": _seq, "keys": _keys,
    "tri": lambda x: 1 - abs((x % 1.0) * 2 - 1),
    "between": lambda x, a, b: 1.0 if a <= x < b else 0.0,
}

REGION_ENV = {"abs": np.abs, "sqrt": np.sqrt, "minimum": np.minimum, "maximum": np.maximum, "np": np}


def _compile(expr, where):
    if isinstance(expr, (int, float)):
        return float(expr)
    try:
        return compile(str(expr), where, "eval")
    except SyntaxError as e:
        raise ValueError(f"bad expression in {where}: {expr!r}: {e}") from None


def _eval(code, env):
    if isinstance(code, float):
        return code
    return float(eval(code, {"__builtins__": {}}, env))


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
            self.regions.append((_compile(r["where"], f"{name}.regions[{i}]"), r["mat"]))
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

    def bbox(self):
        if self.kind == "ellipsoid":
            ext = np.full(3, self.r.max())
            lo, hi = self.c - ext, self.c + ext
        elif self.kind == "cone":
            rmax = max(self.r1, self.r2)
            lo = np.minimum(self.a, self.b) - rmax
            hi = np.maximum(self.a, self.b) + rmax
        else:
            ext = np.full(3, np.linalg.norm(self.half))
            lo, hi = self.c - ext, self.c + ext
        if self.squash is not None:
            sc, s = self.squash
            lo, hi = sc + (lo - sc) * s.max(), sc + (hi - sc) * s.max()
            lo, hi = np.minimum(lo, hi), np.maximum(lo, hi)
        return lo, hi


class Animation:
    def __init__(self, name, spec, model):
        self.name = name
        self.fps = float(spec.get("fps", 8))
        self.loop = bool(spec.get("loop", True))
        fr = spec.get("frames", 4)
        dirs = model.out["directions"]

        def count(d):
            if not isinstance(fr, dict):
                return int(fr)
            return int(fr[d] if d in fr else fr[DIAGONALS[d][0]])
        self.frames = {d: count(d) for d in dirs}
        self.vars = [(k, _compile(v, f"{name}.vars.{k}")) for k, v in (spec.get("vars") or {}).items()]
        self.pivots = {}
        for bname, piv in (spec.get("pivots") or {}).items():
            for bi, sign in model.resolve_bone(bname):
                self.pivots[bi] = np.array([piv[0], piv[1] * sign[4], piv[2]], float)
        self.channels = []
        for key, expr in (spec.get("channels") or {}).items():
            if "." not in key:
                raise ValueError(f"{name}: channel {key!r} must look like bone.channel")
            bname, ch = key.rsplit(".", 1)
            if ch not in CH:
                raise ValueError(f"{name}: unknown channel {ch!r} (use one of {CHANNELS})")
            if isinstance(expr, dict):        # per-direction values: {down: .., right: .., up: ..}
                bad = set(expr) - set(dirs)
                if bad:
                    raise ValueError(f"{name}.channels.{key}: unknown direction(s) {sorted(bad)}")
                code = {d: _compile(v, f"{name}.channels.{key}.{d}") for d, v in expr.items()}
            else:
                code = _compile(expr, f"{name}.channels.{key}")
            for bi, sign in model.resolve_bone(bname):
                self.channels.append((bi, CH[ch], sign[CH[ch]], code))

    def pose(self, model, direction, f):
        n = self.frames[direction]
        env = dict(EXPR_ENV)
        env.update(f=float(f), n=float(n), t=f / max(n, 1), dir=direction, fps=self.fps,
                   side_on=SIDE_ON.get(direction, 0.0))
        for k, code in self.vars:
            env[k] = _eval(code, env)
        P = np.tile(REST, (len(model.bones), 1))
        for bi, ci, sign, code in self.channels:
            if isinstance(code, dict):
                if direction in code:
                    P[bi, ci] = _eval(code[direction], env) * sign
                elif direction in DIAGONALS:
                    # the mean of its two neighbours; a neighbour left out of the map is at rest
                    vals = [_eval(code[c], env) * sign if c in code else REST[ci] for c in DIAGONALS[direction]]
                    if any(c in code for c in DIAGONALS[direction]):
                        P[bi, ci] = sum(vals) / 2
                continue
            P[bi, ci] = _eval(code, env) * sign
        return P


class Model:
    def __init__(self, path):
        self.path = os.path.abspath(path)
        raw = load_raw(path)
        self.raw = raw
        self.name = raw.get("name") or os.path.splitext(os.path.basename(path))[0]
        cfg = deep_merge(DEFAULTS, {k: raw[k] for k in ("frame", "stylize", "camera", "render", "output") if k in raw})
        self.frame = tuple(int(v) for v in cfg["frame"])
        self.stylize = np.asarray(cfg["stylize"], float)
        self.cam = cfg["camera"]
        self.rnd = cfg["render"]
        self.out = cfg["output"]
        if self.out.get("eight_directions"):
            self.out["directions"] = list(self.out["directions"]) + [
                d for d in DIAGONALS if d not in self.out["directions"]]
        self._load_palette(raw)
        self._load_rig(raw)
        self.anims = {k: Animation(k, v, self) for k, v in (raw.get("animations") or {}).items()}
        self._samples = None

    # ---------------------------------------------------------- palette
    def _load_palette(self, raw):
        lib = {"ramps": {}, "singles": {}, "outline": [26, 19, 16]}
        pal_name = raw.get("palette")
        if pal_name:
            p = pal_name if os.path.exists(pal_name) else os.path.join(REPO, "palettes", f"{pal_name}.yaml")
            with open(p) as fh:
                lib = deep_merge(lib, yaml.safe_load(fh))
        outline = raw.get("outline", lib["outline"])
        colors = [(0, 0, 0), tuple(outline)]
        self.mats = {}
        for name, spec in (raw.get("materials") or {}).items():
            m = {"priority": float(spec.get("priority", 1.0))}
            if "ramp" in spec:
                ramp = spec["ramp"]
                ramp = lib["ramps"][ramp] if isinstance(ramp, str) else ramp
                if len(ramp) != 3:
                    raise ValueError(f"material {name}: a ramp needs 3 colours (shadow, base, highlight)")
                m["idx"] = list(range(len(colors), len(colors) + 3))
                colors += [tuple(c) for c in ramp]
            else:
                col = spec["color"]
                col = lib["singles"][col] if isinstance(col, str) else col
                m["idx"] = [len(colors)] * 3
                colors.append(tuple(col))
            self.mats[name] = m
        self.palette = np.array(colors, dtype=np.uint8)
        self.priority = np.ones(len(colors))
        self.shadow_of = np.arange(len(colors))       # used for "selout" inner lines
        for m in self.mats.values():
            for i in set(m["idx"]):
                self.priority[i] = m["priority"]
            if m["idx"][0] != m["idx"][2]:
                self.shadow_of[m["idx"][0]] = 1
                self.shadow_of[m["idx"][1]] = m["idx"][0]
                self.shadow_of[m["idx"][2]] = m["idx"][0]

    # ---------------------------------------------------------- rig + parts
    def _load_rig(self, raw):
        self.bones, self.bone_index, self._mirrored = [], {}, set()
        for spec in raw.get("bones") or []:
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
        if not self.bones:
            raise ValueError("model needs at least one bone")

        self.groups = {}
        for gname, g in (raw.get("groups") or {"body": {}}).items():
            self.groups[gname] = {"k": float(g.get("k", 0.0)), "join": float(g.get("join", 0.0))}
        self.base_group = next(iter(self.groups))

        mat_names = set(self.mats)
        self.parts = []
        for spec in raw.get("parts") or []:
            sides = [("l", False), ("r", True)] if spec.get("mirror") else [(None, False)]
            for side, flip in sides:
                bname = spec["bone"]
                if bname in self._mirrored:
                    if not side:
                        raise ValueError(f"part {spec['name']}: bone {bname} is mirrored, so mirror the part too")
                    bname = f"{bname}_{side}"
                if bname not in self.bone_index:
                    raise ValueError(f"part {spec['name']}: unknown bone {bname!r}")
                name = spec["name"] + (f"_{side}" if side else "")
                p = Part(name, spec, self.bone_index[bname], flip, mat_names)
                if p.group not in self.groups:
                    raise ValueError(f"part {name}: unknown group {p.group!r}")
                self.parts.append(p)
        self.bone_parts = {}
        for i, p in enumerate(self.parts):
            self.bone_parts.setdefault(p.bone, []).append(i)
        self.union_ids = np.array([i for i, p in enumerate(self.parts) if p.op == "union"])

    def resolve_bone(self, name):
        """Bone name -> [(index, sign vector)]. A mirrored base name hits both sides."""
        if name in self._mirrored:
            return [(self.bone_index[f"{name}_l"], np.ones(8)), (self.bone_index[f"{name}_r"], MIRROR_SIGN)]
        if name not in self.bone_index:
            known = sorted(set(self.bone_index) | self._mirrored)
            raise ValueError(f"unknown bone {name!r}; bones are {known} "
                             f"(mirrored bones get _l/_r appended, e.g. fl_lower_l)")
        return [(self.bone_index[name], np.ones(8))]

    # ---------------------------------------------------------- posing
    def rest_pose(self):
        return np.tile(REST, (len(self.bones), 1))

    def part_matrices(self, pose, pivots=None):
        """Per-bone 4x4 (rest -> posed model space) incl. swell, and uniform scale factors."""
        pivots = pivots or {}
        world, wscale = [], []
        mats, scales = [], []
        for bi, b in enumerate(self.bones):
            piv = (pivots.get(bi, b.pivot)) * self.stylize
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

    def posed(self, anim, direction, f):
        a = self.anims[anim]
        return self.part_matrices(a.pose(self, direction, f), a.pivots)

    # ---------------------------------------------------------- distance field
    def sdf(self, P, posed, want=False):
        mats, scales = posed
        smin_style = self.stylize.min()
        raw = np.empty((len(self.parts), len(P)))
        canon = {} if want else None
        for bi, pids in self.bone_parts.items():
            Minv = np.linalg.inv(mats[bi])
            q = P @ Minv[:3, :3].T + Minv[:3, 3]
            c = q / self.stylize
            k = scales[bi] * smin_style
            if want:
                canon[bi] = c
            for i in pids:
                raw[i] = self.parts[i].sdf(c) * k
        gd = {}
        subs = {}
        for i, p in enumerate(self.parts):
            g = self.groups[p.group]
            if p.op == "subtract":
                subs.setdefault(p.group, []).append(i)
                continue
            gd[p.group] = raw[i] if p.group not in gd else sdf.smin(gd[p.group], raw[i], g["k"])
        for gname, ids in subs.items():
            for i in ids:
                if gname in gd:
                    gd[gname] = sdf.ssub(gd[gname], raw[i], self.groups[gname]["k"])
        d = None
        for gname, g in self.groups.items():
            if gname not in gd:
                continue
            d = gd[gname] if d is None else sdf.smin(d, gd[gname], g["join"])
        if self.rnd["ground_clip"]:
            d = np.maximum(d, -P[:, 2])
        if not want:
            return d
        sub = raw[self.union_ids]
        pid = self.union_ids[np.argmin(sub, axis=0)]
        cpts = np.empty_like(P)
        for i in np.unique(pid):
            m = pid == i
            cpts[m] = canon[self.parts[i].bone][m]
            if self.parts[i].flip_y:
                cpts[m, 1] *= -1
        return d, pid, cpts

    def material_of(self, pid, cpts):
        """Palette-ramp material name per point, after region rules."""
        out = np.empty(len(pid), dtype=object)
        for i in np.unique(pid):
            m = pid == i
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

    # ---------------------------------------------------------- fitting helpers
    def interior_samples(self, step=0.012):
        """Points inside each union part (canonical space), for fast bounds of any pose."""
        if self._samples is None:
            self._samples = []
            for p in self.parts:
                if p.op != "union":
                    self._samples.append(np.zeros((0, 3)))
                    continue
                lo, hi = p.bbox()
                axes = [np.arange(lo[k], hi[k] + step, step) for k in range(3)]
                g = np.stack(np.meshgrid(*axes, indexing="ij"), -1).reshape(-1, 3)
                self._samples.append(g[p.sdf(g) < 0])
        return self._samples

    def posed_points(self, posed):
        mats, _ = posed
        pts = []
        for i, s in enumerate(self.interior_samples()):
            if len(s):
                M = mats[self.parts[i].bone]
                pts.append((s * self.stylize) @ M[:3, :3].T + M[:3, 3])
        P = np.concatenate(pts)
        if self.rnd["ground_clip"]:
            P = P[P[:, 2] >= 0]
        return P
