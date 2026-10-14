"""Render every animation, pack sprite sheets + JSON, and write preview images."""
import json
import math
import os
import time
from multiprocessing import get_context

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .model import Model, REPO
from .render import FACING, fit_camera, hires_frame, render_frame, to_rgba

# The sheets the game loads for every character (README: Required sheets). A full build of a
# model missing one still succeeds, but says so, so a new character can't ship short a sheet.
REQUIRED_ANIMS = ("idle", "walk", "run", "attack", "death")

_M = None          # model shared with worker processes (fork)
_CAM = None


def _work(task):
    anim, d, f = task
    ind, over = render_frame(_M, _M.posed(anim, d, f), FACING[d], *_CAM)
    return task, ind, over


def render_all(model, anims, workers=None, dirs=None):
    """Render frames for `anims` (optionally only `dirs`). Returns {(anim, dir, f): indices}
    and the overflow list."""
    global _M, _CAM
    _M, _CAM = model, fit_camera(model)
    tasks = [(a, d, f) for a in anims for d in (dirs or model.out["directions"])
             for f in range(model.anims[a].frames[d])]
    workers = workers or os.cpu_count() or 1
    out, overflow = {}, []
    if workers > 1 and len(tasks) > 1:
        with get_context("fork").Pool(workers) as pool:
            results = pool.map(_work, tasks, chunksize=1)
    else:
        results = [_work(t) for t in tasks]
    for task, ind, over in results:
        out[task] = ind
        if over:
            overflow.append(task)
    return out, overflow


def output_dir(model):
    """A relative `output.dir` is under the tool that owns the model: the folder holding its `models/`
    (body-sheets, or mounted-weapons, which renders through this engine), else this engine's folder."""
    d = model.out["dir"].format(name=model.name)
    if os.path.isabs(d):
        return d
    models = os.path.dirname(model.path)
    return os.path.join(os.path.dirname(models) if os.path.basename(models) == "models" else REPO, d)


def sheet_name(model, anim):
    return model.out["sheet_name"].format(anim=anim, name=model.name)


def _img(model, frame):
    """A frame as RGBA: rendered frames are palette indices, reused ones are already images."""
    return frame if isinstance(frame, Image.Image) else to_rgba(model, frame)


def reuse_frames(model, anim, dirs, outdir):
    """The frames of `dirs` cut from the sheet already on disk, so a build can re-render only
    some directions (`build --dirs`) and repack the rest pixel for pixel."""
    base = os.path.join(outdir, sheet_name(model, anim))
    if not (os.path.exists(base + ".json") and os.path.exists(base + ".png")):
        raise SystemExit(f"{model.name}: --dirs needs an existing {os.path.basename(base)}.png to keep "
                         f"{', '.join(dirs)} from; build it in full first")
    meta = json.load(open(base + ".json"))
    sheet = Image.open(base + ".png").convert("RGBA")
    out = {}
    for d in dirs:
        names = meta["animations"].get(f"{anim}_{d}")
        if names is None or len(names) != model.anims[anim].frames[d]:
            raise SystemExit(f"{model.name}: {os.path.basename(base)}.png has no {anim}_{d} row with "
                             f"{model.anims[anim].frames[d]} frames; rebuild that direction too")
        for f, n in enumerate(names):
            r = meta["frames"][n]["frame"]
            out[(anim, d, f)] = sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
    return out


def write_sheet(model, anim, frames, outdir):
    """Pack frames row-major (directions in output order) into a sheet + JSON."""
    fw, fh = model.frame
    cols = int(model.out["columns"])
    a = model.anims[anim]
    order = [(d, f) for d in model.out["directions"] for f in range(a.frames[d])]
    rows = math.ceil(len(order) / cols)
    W, H = cols * fw, rows * fh
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fr, groups = {}, {}
    for i, (d, f) in enumerate(order):
        x, y = (i % cols) * fw, (i // cols) * fh
        img.paste(_img(model, frames[(anim, d, f)]), (x, y))
        key = f"{anim}_{d}_{f}"
        fr[key] = {"frame": {"x": x, "y": y, "w": fw, "h": fh}}
        groups.setdefault(f"{anim}_{d}", []).append(key)
    base = sheet_name(model, anim)
    img.save(os.path.join(outdir, base + ".png"))
    fps = int(a.fps) if float(a.fps).is_integer() else a.fps
    # same layout as the hand-written spec: one frame per line
    lines = ["{", '  "frames": {']
    items = list(fr.items())
    for i, (k, v) in enumerate(items):
        f = v["frame"]
        comma = "," if i < len(items) - 1 else ""
        lines.append(f'    "{k}": {{ "frame": {{ "x": {f["x"]}, "y": {f["y"]}, "w": {f["w"]}, "h": {f["h"]} }} }}{comma}')
    lines.append("  },")
    lines.append('  "animations": {')
    for i, (k, names) in enumerate(groups.items()):
        comma = "," if i < len(groups) - 1 else ""
        lines.append(f'    "{k}": {json.dumps(names)}{comma}')
    lines.append("  },")
    lines.append('  "meta": {')
    lines.append(f'    "image": "{base}.png",')
    lines.append(f'    "size": {{ "w": {W}, "h": {H} }},')
    lines.append('    "scale": 1,')
    lines.append(f'    "fps": {fps},')
    lines.append(f'    "loop": {"true" if a.loop else "false"}')
    lines.append("  }")
    lines.append("}")
    with open(os.path.join(outdir, base + ".json"), "w") as fh_:
        fh_.write("\n".join(lines) + "\n")
    json.loads("\n".join(lines))  # sanity check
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


def _tile(im, z):
    t = Image.new("RGBA", (im.width * z, im.height * z), TILE)
    t.alpha_composite(im.resize((im.width * z, im.height * z), Image.NEAREST))
    return t


def anim_gif(model, anim, frames, path, zoom=6):
    """All directions side by side, each looping its own frames."""
    a = model.anims[anim]
    dirs = model.out["directions"]
    fw, fh = model.frame
    n = max(a.frames.values())
    if a.loop:
        n = int(np.lcm.reduce([a.frames[d] for d in dirs]))
    gap = 8
    out, durs = [], []
    for i in range(n):
        canvas = Image.new("RGBA", (len(dirs) * (fw * zoom + gap) + gap, fh * zoom + 2 * gap), BG)
        for j, d in enumerate(dirs):
            k = i % a.frames[d] if a.loop else min(i, a.frames[d] - 1)
            canvas.alpha_composite(_tile(_img(model, frames[(anim, d, k)]), zoom), (gap + j * (fw * zoom + gap), gap))
        out.append(canvas.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=64))
        durs.append(int(1000 / a.fps))
    if not a.loop:
        durs[-1] = 900
    out[0].save(path, save_all=True, append_images=out[1:], duration=durs, loop=0, disposal=2)


def strip_image(model, anim, frames, path, zoom=6, overflow=()):
    """Every frame of one animation, one row per direction (a still you can inspect)."""
    a = model.anims[anim]
    fw, fh = model.frame
    dirs = model.out["directions"]
    n = max(a.frames.values())
    c = Image.new("RGBA", (16 + n * (fw * zoom + 8), 16 + len(dirs) * (fh * zoom + 26)), BG)
    dr = ImageDraw.Draw(c)
    for j, d in enumerate(dirs):
        y = 16 + j * (fh * zoom + 26)
        for f in range(a.frames[d]):
            x = 16 + f * (fw * zoom + 8)
            c.alpha_composite(_tile(_img(model, frames[(anim, d, f)]), zoom), (x, y))
            mark = " edge!" if (anim, d, f) in overflow else ""
            dr.text((x, y + fh * zoom + 2), f"{d} {f}{mark}", font=_font(12), fill=INK if mark else DIM)
    c.save(path)


def contact_sheet(model, sheets, path, zoom=4):
    f_b, f_s = _font(18, True), _font(13)
    pad = 24
    W = max(im.width for im in sheets.values()) * zoom + 2 * pad
    W = max(W, 420)
    H = pad + 30 + sum(im.height * zoom + 40 for im in sheets.values()) + pad
    c = Image.new("RGBA", (W, H), BG)
    dr = ImageDraw.Draw(c)
    dr.text((pad, pad - 6), f"{model.name}: sprite sheets ({zoom}x)", font=f_b, fill=INK)
    y = pad + 30
    for anim, im in sheets.items():
        a = model.anims[anim]
        counts = ", ".join(f"{d} {a.frames[d]}" for d in model.out["directions"])
        dr.text((pad, y), f"{sheet_name(model, anim)}.png   {counts}   {a.fps:g} fps", font=f_s, fill=DIM)
        y += 20
        c.alpha_composite(_tile(im, zoom), (pad, y))
        y += im.height * zoom + 20
    c.save(path)


def turntable(model, path, zoom=8, step=10):
    scale, anchor = fit_camera(model)
    posed = model.posed("idle", model.out["directions"][0], 0) if "idle" in model.anims \
        else model.part_matrices(model.rest_pose())
    frames = []
    for yaw in range(-90, 270, step):
        ind, _ = render_frame(model, posed, yaw, scale, anchor)
        frames.append(_tile(to_rgba(model, ind), zoom).convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=64))
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=90, loop=0, disposal=2)


def hires_preview(model, path, zoom=4):
    scale, anchor = fit_camera(model)
    posed = model.part_matrices(model.rest_pose())
    tiles = [_tile(to_rgba(model, hires_frame(model, posed, FACING[d], scale, anchor, zoom)), 1)
             for d in model.out["directions"]]
    c = Image.new("RGBA", (sum(t.width + 12 for t in tiles) + 12, tiles[0].height + 24), BG)
    x = 12
    for t in tiles:
        c.alpha_composite(t, (x, 12))
        x += t.width + 12
    c.save(path)


def build(model_path, anims=None, workers=None, previews=True, log=print, dirs=None):
    t0 = time.time()
    model = Model(model_path)
    full = anims is None
    anims = anims or list(model.anims)
    missing = [a for a in anims if a not in model.anims]
    if missing:
        raise SystemExit(f"{model.name}: no animation(s) {missing}; has {list(model.anims)}")
    outdir = output_dir(model)
    os.makedirs(outdir, exist_ok=True)
    scale, anchor = fit_camera(model)
    log(f"{model.name}: {len(model.parts)} parts, {len(model.bones)} bones, {len(model.palette) - 1} colours, "
        f"scale {scale:.2f} px/m, anchor ({anchor[0]:.2f}, {anchor[1]:.2f})")
    if dirs:
        bad = [d for d in dirs if d not in model.out["directions"]]
        if bad:
            raise SystemExit(f"{model.name}: --dirs {bad} not in output.directions {model.out['directions']}")
        log(f"  rendering only {', '.join(dirs)}; other directions reused from the sheets on disk")
    frames, overflow = render_all(model, anims, workers, dirs)
    if dirs:
        keep = [d for d in model.out["directions"] if d not in dirs]
        for a in anims:
            frames.update(reuse_frames(model, a, keep, outdir))
    sheets = {}
    for a in anims:
        sheets[a] = write_sheet(model, a, frames, outdir)
        log(f"  {sheet_name(model, a)}.png  {sheets[a].width}x{sheets[a].height}")
    required = model.out.get("required") or REQUIRED_ANIMS
    absent = [r for r in required if r not in model.anims]
    if full and absent:
        log(f"  WARNING: no {', '.join(absent)} animation; the game needs all of {', '.join(required)}")
    if overflow:
        log("  WARNING: these frames touch the frame edge (outline clipped); move the pose or enlarge the frame:")
        for t in overflow:
            log(f"    {t[0]}_{t[1]}_{t[2]}")
    if previews:
        pdir = os.path.join(outdir, "preview")
        os.makedirs(pdir, exist_ok=True)
        for a in anims:
            anim_gif(model, a, frames, os.path.join(pdir, f"{a}.gif"))
            strip_image(model, a, frames, os.path.join(pdir, f"{a}_strip.png"), overflow=overflow)
        if set(anims) == set(model.anims):
            contact_sheet(model, sheets, os.path.join(pdir, "sheets.png"))
    log(f"  done in {time.time() - t0:.0f}s -> {os.path.relpath(outdir, REPO)}")
    return frames, overflow
