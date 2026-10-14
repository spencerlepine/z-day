"""Expression helpers shared by bone channels and particle attributes (README: Expressions)."""
import math

import numpy as np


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


def compile_expr(expr, where):
    if isinstance(expr, (int, float)):
        return float(expr)
    try:
        return compile(str(expr), where, "eval")
    except SyntaxError as e:
        raise ValueError(f"bad expression in {where}: {expr!r}: {e}") from None


def eval_expr(code, env):
    if isinstance(code, float):
        return code
    return float(eval(code, {"__builtins__": {}}, env))
