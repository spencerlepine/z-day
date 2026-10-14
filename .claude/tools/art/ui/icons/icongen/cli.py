"""Command line: render icons with their previews, or import one sheet into the game."""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image

from .model import REPO, SIZE, TOOL, Icon, all_icons, load_palette, render, sheet_dir, sheet_jsons
from . import preview as pv

# The mean colour of an icon's coloured (non-outline) pixels must sit this far (RGB distance) from
# its cell's fill. Colour rather than luma, so a red heart on a green cell passes.
MIN_FILL_CONTRAST = 70


def out_dir():
    d = os.path.join(TOOL, "output")
    os.makedirs(d, exist_ok=True)
    return d


def contrast_warning(img, theme, palette):
    a = np.array(img)
    ink = np.array(palette["outline"]["color"])
    body = (a[..., 3] > 0) & ~np.all(a[..., :3] == ink, axis=-1)
    if not body.any():
        return None
    mean = a[body][:, :3].mean(axis=0)
    dist = float(np.linalg.norm(mean - np.array(theme["fill"])))
    if dist < MIN_FILL_CONTRAST:
        return f"art is {dist:.0f} from its cell fill (min {MIN_FILL_CONTRAST}): lighten or shift the ramps"
    return None


def build(paths):
    """Render every icon. -> ([(Icon, image)], warnings by name)."""
    palette = load_palette()
    themes = pv.cell_themes()
    out, warns = [], {}
    for p in paths:
        icon = Icon(p)
        img, w = render(icon, palette)
        theme = themes.get(icon.name)
        if theme is None:
            print(f"  note: {icon.name}: no BUFF_DEFS / DEBUFF_DEFS entry uses this frame yet (grey fill)")
        else:
            c = contrast_warning(img, theme, palette)
            if c:
                w.append(c)
        out.append((icon, img))
        warns[icon.name] = w
    return out, warns, themes


def cmd_render(a):
    paths = all_icons() if a.all or not a.icons else [p for p in all_icons() if Icon(p).name in a.icons]
    if not paths:
        sys.exit("nothing to render")
    if a.preview_only:
        # Quick look: the named icons (default: the first), one contact sheet, nothing else written.
        icons, warns, themes = build(paths if a.icons else paths[:1])
        d = os.path.join(out_dir(), "preview-only")
        os.makedirs(d, exist_ok=True)
        path = os.path.join(d, "contact.png")
        pv.contact([(i.name, img) for i, img in icons], themes).save(path)
        for icon, _ in icons:
            for w in warns[icon.name]:
                print(f"  WARNING: {icon.name}: {w}")
        print(f"preview: {path}")
        return
    icons, warns, themes = build(paths)
    d = out_dir()
    for icon, img in icons:
        img.save(os.path.join(d, f"{icon.name}.png"))
    entries = [(i.name, img) for i, img in icons]
    pv.contact(entries, themes).save(os.path.join(d, "contact.png"))
    buffs = [(i.name, img) for i, img in icons if not i.name.startswith("debuff-")]
    debuffs = [(i.name, img) for i, img in icons if i.name.startswith("debuff-")]
    pv.overlay(buffs, debuffs, themes).save(os.path.join(d, "overlay.png"))
    bad = False
    for icon, _ in icons:
        print(f"{icon.sheet}/{icon.name}: {', '.join(icon.ramps)}")
        for w in warns[icon.name]:
            print("  WARNING:", w)
            bad = True
    print(f"{len(icons)} icons -> {os.path.relpath(d, REPO)}/contact.png, overlay.png")
    if bad:
        sys.exit(1)


def hud_frames():
    """frame name -> icon atlas json file (base name) it is defined in."""
    out = {}
    for path in sheet_jsons():
        with open(path) as fh:
            for name in (json.load(fh).get("frames") or {}):
                out.setdefault(name, []).append(os.path.basename(path))
    return out


def cmd_import(a):
    """Write content/art-v2/ui/icons/status-effects/<buffs|debuffs>/<sheet>.png + .json: every icon in icons/<sheet>/, in a 16 px
    strip. Only ever writes those two files, and refuses to drop a frame the old sheet had."""
    paths = [p for p in all_icons() if Icon(p).sheet == a.sheet]
    if not paths:
        sys.exit(f"no icons/{a.sheet}/*.icon.yaml")
    icons, warns, _ = build(paths)
    if any(warns.values()):
        for name, ws in warns.items():
            for w in ws:
                print(f"WARNING {name}: {w}")
        sys.exit(f"{a.sheet}: not imported, fix the warnings first")
    names = [i.name for i, _ in icons]
    js = os.path.join(sheet_dir(a.sheet), f"{a.sheet}.json")
    png = os.path.join(sheet_dir(a.sheet), f"{a.sheet}.png")
    elsewhere = {n: f for n, fs in hud_frames().items() for f in fs if f != f"{a.sheet}.json"}
    clash = [f"{n} ({elsewhere[n]})" for n in names if n in elsewhere]
    if clash:
        sys.exit(f"{a.sheet}: frame(s) already defined in another sheet: {', '.join(clash)}")
    if os.path.exists(js):
        with open(js) as fh:
            dropped = sorted(set(json.load(fh).get("frames") or {}) - set(names))
        if dropped:
            sys.exit(f"{a.sheet}: the current sheet has frame(s) with no icon file: {', '.join(dropped)}")
    if a.dry_run:
        print(f"would write {os.path.relpath(png, REPO)} and {os.path.relpath(js, REPO)}: {', '.join(names)}")
        return
    sheet = Image.new("RGBA", (SIZE * len(icons), SIZE))
    frames = {}
    for i, (icon, img) in enumerate(icons):
        sheet.paste(img, (i * SIZE, 0))
        frames[icon.name] = {"x": i * SIZE, "y": 0, "w": SIZE, "h": SIZE}
    sheet.save(png)
    data = {"image": f"/art/{os.path.relpath(png, os.path.join(REPO, 'content', 'art-v2'))}", "size": {"w": sheet.width, "h": SIZE}, "frames": frames}
    with open(js, "w") as fh:
        fh.write(json.dumps(data, indent=2) + "\n")
    print(f"imported {a.sheet}: {', '.join(names)}\n  {os.path.relpath(png, REPO)}\n  {os.path.relpath(js, REPO)}")


def main(argv=None):
    p = argparse.ArgumentParser(prog="icongen")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", help="render icon(s) -> output/<icon>.png, contact.png, overlay.png")
    r.add_argument("icons", nargs="*", help="frame names (default: every icon)")
    r.add_argument("--all", action="store_true")
    r.add_argument("--preview-only", action="store_true",
                   help="quick look: only the named icons (default: the first), one contact sheet in output/preview-only/")
    r.set_defaults(fn=cmd_render)
    i = sub.add_parser("import", help="write ONE sheet's PNG + JSON into content/art-v2/ui/icons/status-effects/")
    i.add_argument("sheet", help="a folder under icons/, e.g. debuff-icons")
    i.add_argument("--dry-run", action="store_true", help="check and print the target files only")
    i.set_defaults(fn=cmd_import)
    a = p.parse_args(argv)
    a.fn(a)
