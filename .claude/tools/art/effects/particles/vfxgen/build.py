"""Render an effect, pack its sheet + Pixi atlas JSON, check it, and write preview images."""
import glob
import math
import os
import subprocess
import sys
import time
from multiprocessing import get_context

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .model import Model, REPO
from .render import render_frame, to_rgba

# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
GAME_ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=REPO,
                           capture_output=True, text=True, check=True).stdout.strip()
# Ground tiles the previews draw effects on (read only; a flat colour stands in if missing), found
# through the ground registry (content/art-v2/world/tilesets.json).
sys.path.insert(0, os.path.join(GAME_ROOT, ".claude", "tools", "art"))
from served_paths import ground_sheet  # noqa: E402
GROUNDS = (("grass", (62, 92, 76)), ("concrete-floor", (112, 110, 102)), ("dirt", (64, 52, 42)))

_M = None          # model shared with worker processes (fork)
# Ray-marched pixels outside a tiling frame may differ from the wrapped frame by float noise on
# a coverage threshold; more than this means the scene isn't periodic (render_frame).
SEAM_TOLERANCE = 2


def _work(task):
    v, f = task
    ind, over, seam = render_frame(_M, _M.scene(f, v))
    return task, ind, over, seam


def render_all(model, workers=None, extra=()):
    """Render every (variant, frame), plus `extra` tasks. Returns ({task: indices}, overflow, seams)."""
    global _M
    _M = model
    a = model.anim
    tasks = [(v, f) for v in range(a.variants) for f in range(a.frames)] + list(extra)
    workers = workers or os.cpu_count() or 1
    if workers > 1 and len(tasks) > 1:
        with get_context("fork").Pool(workers) as pool:
            results = pool.map(_work, tasks, chunksize=1)
    else:
        results = [_work(t) for t in tasks]
    frames, overflow, seams = {}, [], {}
    for task, ind, over, seam in results:
        frames[task] = ind
        if over:
            overflow.append(task)
        if seam:
            seams[task] = seam
    return frames, overflow, seams


def output_dir(model):
    d = model.out["dir"].format(name=model.name)
    return d if os.path.isabs(d) else os.path.join(REPO, d)


def names(model):
    fw, fh = model.frame
    fmt = dict(name=model.name, w=fw, h=fh)
    return model.out["sheet_name"].format(**fmt), model.out["atlas_name"].format(**fmt)


def frame_key(model, v, f):
    return f"{model.name}_{v}_{f}" if model.anim.named_variants else f"{model.name}_{f}"


def write_sheet(model, frames, outdir):
    """One row per variant, one column per frame; Pixi atlas JSON beside it."""
    fw, fh = model.frame
    a = model.anim
    W, H = a.frames * fw, a.variants * fh
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fr, groups = [], {}
    for v in range(a.variants):
        for f in range(a.frames):
            x, y = f * fw, v * fh
            img.paste(to_rgba(model, frames[(v, f)]), (x, y))
            key = frame_key(model, v, f)
            fr.append((key, x, y))
            groups.setdefault(key.rsplit("_", 1)[0], []).append(key)
    sheet, atlas = names(model)
    img.save(os.path.join(outdir, sheet + ".png"))
    fps = int(a.fps) if float(a.fps).is_integer() else a.fps
    num = lambda x: int(x) if float(x).is_integer() else x
    lines = ["{", '  "frames": {']
    for i, (k, x, y) in enumerate(fr):
        comma = "," if i < len(fr) - 1 else ""
        lines.append(f'    "{k}": {{ "frame": {{ "x": {x}, "y": {y}, "w": {fw}, "h": {fh} }} }}{comma}')
    lines += ["  },", '  "animations": {']
    for i, (k, ks) in enumerate(groups.items()):
        comma = "," if i < len(groups) - 1 else ""
        lines.append(f'    "{k}": [{", ".join(chr(34) + n + chr(34) for n in ks)}]{comma}')
    lines += ["  },", '  "meta": {',
              f'    "image": "{sheet}.png",',
              f'    "size": {{ "w": {W}, "h": {H} }},',
              '    "scale": 1,',
              f'    "fps": {fps},',
              f'    "loop": {"true" if a.loop else "false"},',
              f'    "anchor": {{ "x": {num(model.anchor[0])}, "y": {num(model.anchor[1])} }}',
              "  }", "}"]
    with open(os.path.join(outdir, atlas + ".json"), "w") as fh_:
        fh_.write("\n".join(lines) + "\n")
    return img


# ------------------------------------------------------------------ previews
BG = (34, 36, 39, 255)
TILE = (52, 55, 58, 255)
INK = (206, 200, 186, 255)
DIM = (140, 138, 130, 255)


def _font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    for p in (f"/usr/share/fonts/truetype/dejavu/{name}", name):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _zoom(im, z, bg=TILE):
    t = Image.new("RGBA", (im.width * z, im.height * z), bg)
    t.alpha_composite(im.resize((im.width * z, im.height * z), Image.NEAREST))
    return t


def _ground_tile(name, fallback):
    try:
        p = ground_sheet(name)
    except KeyError:
        p = None
    if p and p.exists():
        return Image.open(p).convert("RGBA").crop((0, 48, 16, 64))   # a plain fill tile
    return Image.new("RGBA", (16, 16), fallback + (255,))


def _ground(w, h, name, fallback):
    t = _ground_tile(name, fallback)
    g = Image.new("RGBA", (w, h))
    for y in range(0, h, 16):
        for x in range(0, w, 16):
            g.paste(t, (x, y))
    return g


def _gif(frames, path, fps, loop, hold_last=900):
    pal = [f.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128) for f in frames]
    durs = [int(round(1000 / fps))] * len(pal)
    if not loop:
        durs[-1] = hold_last
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=durs, loop=0, disposal=2)


def _in_context(model, im, z):
    """The frame on each ground (one tile of margin), zoomed z times."""
    fw, fh = model.frame
    m = 16
    gw, gh = fw + 2 * m, fh + 2 * m
    gw, gh = 16 * math.ceil(gw / 16), 16 * math.ceil(gh / 16)
    out = Image.new("RGBA", (len(GROUNDS) * (gw * z + 6), gh * z), BG)
    for j, (gname, col) in enumerate(GROUNDS):
        g = _ground(gw, gh, gname, col)
        g.alpha_composite(im, ((gw - fw) // 2, (gh - fh) // 2))
        out.alpha_composite(g.resize((gw * z, gh * z), Image.NEAREST), (j * (gw * z + 6), 0))
    return out


def effect_gif(model, frames, path):
    """Every variant enlarged on a plain tile, then the first on real ground at 3x and 1x."""
    a = model.anim
    fw, fh = model.frame
    z = max(4, 128 // max(fw, fh))
    gap = 8
    out = []
    for f in range(a.frames):
        big = [_zoom(to_rgba(model, frames[(v, f)]), z) for v in range(a.variants)]
        ctx3 = _in_context(model, to_rgba(model, frames[(0, f)]), 3)
        ctx1 = _in_context(model, to_rgba(model, frames[(0, f)]), 1)
        W = max(gap + len(big) * (fw * z + gap), ctx3.width + 2 * gap)
        H = gap + fh * z + gap + ctx3.height + gap + ctx1.height + gap
        c = Image.new("RGBA", (W, H), BG)
        for j, b in enumerate(big):
            c.alpha_composite(b, (gap + j * (fw * z + gap), gap))
        y = gap + fh * z + gap
        c.alpha_composite(ctx3, (gap, y))
        c.alpha_composite(ctx1, (gap, y + ctx3.height + gap))
        out.append(c)
    _gif(out, path, a.fps, a.loop)


def strip_image(model, frames, path, overflow=()):
    """Every frame (rows = variants) enlarged and labelled, then the same at 1x on ground."""
    a = model.anim
    fw, fh = model.frame
    z = max(4, 96 // max(fw, fh))
    lab = 16
    W = 16 + a.frames * (fw * z + 8)
    H = 16 + a.variants * (fh * z + lab + 6) + 3 * (fh + 32) + 16
    c = Image.new("RGBA", (max(W, 260), H), BG)
    dr = ImageDraw.Draw(c)
    for v in range(a.variants):
        y = 16 + v * (fh * z + lab + 6)
        for f in range(a.frames):
            x = 16 + f * (fw * z + 8)
            c.alpha_composite(_zoom(to_rgba(model, frames[(v, f)]), z), (x, y))
            mark = " edge!" if (v, f) in overflow else ""
            label = f"{v}/{f}" if a.named_variants else f"{f}"
            dr.text((x, y + fh * z + 1), label + mark, font=_font(11), fill=INK if mark else DIM)
    y = 16 + a.variants * (fh * z + lab + 6)
    for j, (gname, col) in enumerate(GROUNDS):            # 1x, what players see
        g = _ground(16 + a.frames * (fw + 4), fh + 16, gname, col)
        for f in range(a.frames):
            g.alpha_composite(to_rgba(model, frames[(0, f)]), (8 + f * (fw + 4), 8))
        c.alpha_composite(g, (16, y + j * (fh + 20)))
    dr.text((16 + a.frames * (fw + 4) + 24, y + 4), "1x", font=_font(11), fill=DIM)
    c.save(path)


def tiled_previews(model, frames, pdir):
    """3x3 of the tile: a still of frame 0 (4x and 1x) and an animated copy (3x)."""
    a = model.anim
    fw, fh = model.frame

    def tiled(f):
        g = _ground(fw * 3, fh * 3, *GROUNDS[0])
        im = to_rgba(model, frames[(0, f)])
        for ty in range(3):
            for tx in range(3):
                g.alpha_composite(im, (tx * fw, ty * fh))
        return g
    t0 = tiled(0)
    still = Image.new("RGBA", (t0.width * 5 + 24, t0.height * 4 + 16), BG)
    still.alpha_composite(t0.resize((t0.width * 4, t0.height * 4), Image.NEAREST), (8, 8))
    still.alpha_composite(t0, (t0.width * 4 + 16, 8))
    still.save(os.path.join(pdir, f"{model.name}-tiled.png"))
    _gif([_zoom(tiled(f), 3) for f in range(a.frames)], os.path.join(pdir, f"{model.name}-tiled.gif"), a.fps, True)


def trail_gif(model, frames, path):
    """~10 particles dropped along a line, staggered in time, each playing the sheet once, as
    the game will (README: Trail preview). The projectile moves `speed` px per frame and drops
    one particle every `spacing` px; a particle dropped between two frames shows its frame 0 on
    the next one. Each keeps drifting `drift` px per frame along the line. Drawn on ground at 4x
    and 1x, along x and along a 2:1 diagonal (the sprites are never rotated)."""
    a = model.anim
    fw, fh = model.frame
    cfg = (model.raw.get("preview") or {}).get("trail") or {}
    count = int(cfg.get("count", 10))
    spacing = float(cfg.get("spacing", 4))
    speed = float(cfg.get("speed", spacing))
    drift = float(cfg.get("drift", 0))
    rng = np.random.default_rng(int(cfg.get("seed", 1)))
    pick = rng.integers(0, a.variants, count)
    drop = [j * spacing / speed for j in range(count)]          # in frames
    sprites = {k: to_rgba(model, v) for k, v in frames.items()}
    span = int(spacing * count + drift * a.frames + fw + 8)
    W, H = span + 8, int(span * 0.5) + fh + 8
    steps = int(math.ceil(drop[-1])) + a.frames + 1
    out = []
    for g in range(steps):
        lines = []
        for ang in (0.0, 26.57):
            base = _ground(16 * math.ceil(W / 16), 16 * math.ceil(H / 16), *GROUNDS[0]).crop((0, 0, W, H))
            ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
            for j in range(count):                  # oldest first, newest drawn on top
                if g < drop[j]:
                    continue
                age = int(math.ceil(g - drop[j] - 1e-9))
                if age < a.frames:
                    d = j * spacing + drift * age
                    x = 4 + fw / 2 + d * ca - model.anchor[0]
                    y = 4 + fh / 2 + d * sa - model.anchor[1]
                    base.alpha_composite(sprites[(int(pick[j]), age)], (int(round(x)), int(round(y))))
            d = g * speed
            if cfg.get("marker", True) and d <= (count - 1) * spacing:   # the projectile, a 2 px dot
                px, py = 4 + fw / 2 + d * ca, 4 + fh / 2 + d * sa
                ImageDraw.Draw(base).rectangle([px - 1, py - 1, px, py], fill=(60, 58, 54, 255))
            lines.append(base)
        z = 4
        c = Image.new("RGBA", (W * z + W + 32, 2 * H * z + 24), BG)
        for k, im in enumerate(lines):
            c.alpha_composite(im.resize((W * z, H * z), Image.NEAREST), (8, 8 + k * (H * z + 8)))
            c.alpha_composite(im, (W * z + 24, 8 + k * (H + 8)))
        out.append(c)
    _gif(out, path, a.fps, False)


def build(model_path, workers=None, previews=True, log=print):
    t0 = time.time()
    model = Model(model_path)
    a = model.anim
    outdir = output_dir(model)
    os.makedirs(outdir, exist_ok=True)
    fw, fh = model.frame
    log(f"{model.name}: {fw}x{fh}, {a.frames} frames x {a.variants} variant(s), {a.fps:g} fps, "
        f"{'loop' if a.loop else 'one-shot'}, {len(model.emitters)} emitter(s), {len(model.palette) - 1} colours")
    # a loop's frame n must be its frame 0 again: render it too and compare
    extra = [(v, a.frames) for v in range(a.variants)] if a.loop else []
    frames, overflow, seams = render_all(model, workers, extra)
    warnings = []
    if a.loop:
        for v in range(a.variants):
            diff = int((frames.pop((v, a.frames)) != frames[(v, 0)]).any(axis=-1).sum())
            if diff:
                warnings.append(f"loop: frame {a.frames} differs from frame 0 by {diff} px (variant {v}); "
                                f"something isn't periodic in the loop period")
        overflow = [t for t in overflow if t[1] < a.frames]
        seams = {t: s for t, s in seams.items() if t[1] < a.frames}
    else:
        for v in range(a.variants):
            if (frames[(v, a.frames - 1)][..., 3] > 0).any():
                warnings.append(f"one-shot: the last frame of variant {v} is not empty")
    if not model.rnd["edge_check"] or model.rnd["tile"]:
        overflow = []                          # touching the edge is intended
    if overflow:
        warnings.append("these frames touch the frame edge (art clipped): "
                        + ", ".join(frame_key(model, *t) for t in overflow))
    levels = sorted({int(x) for fr in frames.values() for x in np.unique(fr[..., 3]) if 0 < x < 255})
    if len(levels) > int(model.rnd["max_alpha_levels"]):
        warnings.append(f"{len(levels)} translucent alpha levels {levels}; "
                        f"keep to render.max_alpha_levels ({model.rnd['max_alpha_levels']})")
    seams = {t: n for t, n in seams.items() if n > SEAM_TOLERANCE}
    if seams:
        warnings.append("tile: the scene isn't periodic (particles not wrapping?): " + ", ".join(f"{frame_key(model, *t)} ({s} px)"
                                                               for t, s in seams.items()))
    sheet = write_sheet(model, frames, outdir)
    sname, aname = names(model)
    log(f"  {sname}.png {sheet.width}x{sheet.height}  +  {aname}.json")
    for w in warnings:
        log(f"  WARNING: {w}")
    if previews:
        pdir = os.path.join(outdir, "preview")
        os.makedirs(pdir, exist_ok=True)
        for old in glob.glob(os.path.join(pdir, "*")):
            os.remove(old)
        effect_gif(model, frames, os.path.join(pdir, f"{model.name}.gif"))
        strip_image(model, frames, os.path.join(pdir, f"{model.name}_strip.png"), overflow)
        if model.rnd["tile"]:
            tiled_previews(model, frames, pdir)
        if a.named_variants and not a.loop:
            trail_gif(model, frames, os.path.join(pdir, f"{model.name}-trail.gif"))
    log(f"  done in {time.time() - t0:.0f}s -> {os.path.relpath(outdir, REPO)}")
    return frames, warnings
