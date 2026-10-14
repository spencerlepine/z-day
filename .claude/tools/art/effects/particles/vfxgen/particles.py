"""Seeded particle emitters: N puffs/flames/debris declared as data (README: Emitters).

An emitter draws each particle's constants (`vars`, `spawn`, `life`) once from its seed, then,
per frame, evaluates the over-life attributes (`pos`, `radius`, `mat`, `rough`, `breakup`) at
the particle's age. A looping effect wraps every particle's age around the loop period, so the
last frame flows into the first and the loop starts already "full"; a one-shot effect doesn't.
Same file, same seed -> same particles -> same pixels.
"""
import numpy as np

from .expr import EXPR_ENV, compile_expr, eval_expr

# The smallest radius worth ray-marching (metres); anything smaller is dropped for the frame.
MIN_RADIUS = 0.004


class Particle:
    """One particle instance at one frame: an ellipsoid with its own material and noise."""
    __slots__ = ("c", "r", "mat", "group", "rough", "breakup", "freq", "seed", "churn", "age")

    def __init__(self, c, r, mat, group, rough, breakup, freq, seed, churn, age):
        self.c, self.r, self.mat, self.group = c, r, mat, group
        self.rough, self.breakup, self.freq, self.seed = rough, breakup, freq, seed
        self.churn, self.age = churn, age


def _value(spec, where, rng):
    """A per-particle constant: a number, a [lo, hi] uniform range or an expression string.
    Always draws one random number so that editing one var never reshuffles the others."""
    x = rng.random()
    if isinstance(spec, (list, tuple)):
        if len(spec) != 2:
            raise ValueError(f"{where}: a range is [lo, hi]")
        lo, hi = float(spec[0]), float(spec[1])
        return lambda env: lo + (hi - lo) * x
    code = compile_expr(spec, where)
    return lambda env: eval_expr(code, env)


class Emitter:
    def __init__(self, name, spec, model):
        self.name = name
        self.group = spec.get("group", model.base_group)
        if self.group not in model.groups:
            raise ValueError(f"emitter {name}: unknown group {self.group!r}")
        self.count = int(spec.get("count", 1))
        self.seed = int(spec.get("seed", 1))
        self.var_specs = list((spec.get("vars") or {}).items())
        for k, _ in self.var_specs:
            if not isinstance(k, str) or not k.isidentifier():
                raise ValueError(f"emitter {name}: var name {k!r} is not a name (YAML reads on/off/yes/no "
                                 f"as booleans; pick another)")
        anim = model.anim
        self.spawn_spec = spec.get("spawn", "(i + 0.5) / count * T" if anim.loop else 0.0)
        self.life_spec = spec.get("life", "T")
        pos = spec.get("pos", [0, 0, 0])
        if not isinstance(pos, (list, tuple)) or len(pos) != 3:
            raise ValueError(f"emitter {name}: pos needs three entries [x, y, z]")
        self.pos = [compile_expr(e, f"{name}.pos[{k}]") for k, e in enumerate(pos)]
        rad = spec.get("radius", 0.1)
        rad = rad if isinstance(rad, (list, tuple)) else [rad]
        if len(rad) not in (1, 3):
            raise ValueError(f"emitter {name}: radius is one value or [rx, ry, rz]")
        self.radius = [compile_expr(e, f"{name}.radius[{k}]") for k, e in enumerate(rad)]
        mat = spec.get("mat")
        stops = [[0.0, mat]] if isinstance(mat, str) else (mat or [])
        if not stops:
            raise ValueError(f"emitter {name}: needs a mat (a material, or [[u, material], ...] over life)")
        for _, m in stops:
            if m not in model.mats:
                raise ValueError(f"emitter {name}: unknown material {m!r}")
        self.mat_stops = sorted(((float(u), m) for u, m in stops), key=lambda s: s[0])
        self.rough = compile_expr(spec.get("rough", 0.0), f"{name}.rough")
        self.breakup = compile_expr(spec.get("breakup", 0.0), f"{name}.breakup")
        self.freq = float(spec.get("noise_freq", 2.0))
        self.churn = float(spec.get("churn", 0.0))
        self.when = compile_expr(spec["when"], f"{name}.when") if "when" in spec else None
        self._cache = {}

    def constants(self, variant, env0):
        """Per-particle constants for one variant (drawn once, cached)."""
        if variant not in self._cache:
            rng = np.random.default_rng([self.seed, variant])
            out = []
            for i in range(self.count):
                env = dict(env0, i=float(i), count=float(self.count))
                for k, s in self.var_specs:
                    env[k] = _value(s, f"{self.name}.vars.{k}", rng)(env)
                env["spawn"] = _value(self.spawn_spec, f"{self.name}.spawn", rng)(env)
                env["life"] = max(_value(self.life_spec, f"{self.name}.life", rng)(env), 1e-6)
                out.append(env)
            self._cache[variant] = out
        return self._cache[variant]

    def instances(self, time, variant, env0, loop, period):
        """Particles alive at `time` (seconds)."""
        out = []
        for i, env in enumerate(self.constants(variant, env0)):
            life, spawn = env["life"], env["spawn"]
            if loop:
                base = (time - spawn) % period
                ages = [base + k * period for k in range(int(life // period) + 1) if base + k * period < life]
            else:
                ages = [time - spawn] if 0.0 <= time - spawn < life else []
            for age in ages:
                e = dict(env, age=age, u=age / life, time=time)
                if self.when is not None and not eval_expr(self.when, e):
                    continue
                c = np.array([eval_expr(p, e) for p in self.pos])
                r = [max(eval_expr(x, e), 0.0) for x in self.radius]
                r = np.array(r * 3 if len(r) == 1 else r)
                breakup = eval_expr(self.breakup, e)
                if r.max() < MIN_RADIUS or breakup >= 1.0:
                    continue
                mat = self.mat_stops[0][1]
                for u0, m in self.mat_stops:
                    if e["u"] >= u0:
                        mat = m
                seed = (self.seed * 7919 + variant * 104729 + i * 31) & 0x7FFFFFFF
                out.append(Particle(c, r, mat, self.group, eval_expr(self.rough, e), breakup,
                                    self.freq, seed, self.churn, age))
        return out
