#!/usr/bin/env python3
"""Paints the airfield's flat ground-paint decals into sprites/*.png and writes one `sprite` object
file per decal (airfield-decals sheet). Ground paint is laid on the map grid, which is NOT
foreshortened (one tile north = 16 px up), so these are drawn tile-exact by hand here rather than
rendered through the 35-degree object camera: a stripe meets its neighbour's at the cell edge.

Worn faded paint: a per-pixel seeded dropout and a darker speckle, the same every run.
Run from anywhere: python3 models/airfield-decals/paint-decals.py, then rebuild the sheet.
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SPR = os.path.join(HERE, "sprites")

WHITE = [(146, 143, 128), (120, 117, 104)]      # faded runway white, worn tone
YELLOW = [(146, 124, 56), (114, 97, 46)]        # faded taxiway yellow, worn tone
BLACK = [(34, 32, 30), (46, 43, 40)]            # stand-box black infill
RUBBER = (28, 26, 24)
SOOT = (30, 27, 24)
TAR = (24, 23, 22)

# 3x5 digit masks, scaled up for runway / stand numbers
DIGITS = {
    "0": ["111", "101", "101", "101", "111"], "1": ["010", "110", "010", "010", "111"],
    "2": ["111", "001", "111", "100", "111"], "3": ["111", "001", "011", "001", "111"],
    "4": ["101", "101", "111", "001", "001"], "5": ["111", "100", "111", "001", "111"],
    "6": ["111", "100", "111", "101", "111"], "7": ["111", "001", "010", "010", "010"],
    "8": ["111", "101", "111", "101", "111"], "9": ["111", "101", "111", "001", "111"],
}


def worn(mask, cols, seed, drop=0.14, dark=0.22, alpha=235):
    """Paint `mask` (bool HxW) in `cols` (main, worn tone) with seeded dropout and speckle."""
    rng = np.random.default_rng(seed)
    H, W = mask.shape
    r = rng.random((H, W))
    keep = mask & (r > drop)
    tone = rng.random((H, W)) < dark
    img = np.zeros((H, W, 4), np.uint8)
    img[keep & ~tone] = (*cols[0], alpha)
    img[keep & tone] = (*cols[1], alpha)
    return img


def stain(mask_soft, col, seed, amax=150):
    """A translucent stain: alpha from a 0..1 field, broken up by noise."""
    rng = np.random.default_rng(seed)
    H, W = mask_soft.shape
    n = rng.random((H, W))
    a = np.clip(mask_soft * (0.55 + 0.6 * n), 0, 1) * amax
    a = (np.round(a / 30) * 30).astype(np.uint8)     # banded alpha: flat steps, no gradient
    img = np.zeros((H, W, 4), np.uint8)
    img[..., :3] = col
    img[..., 3] = np.where(a >= 30, a, 0)
    return img


def digits_mask(text, scale_x, scale_y, gap):
    rows = []
    for k in range(5):
        row = []
        for i, ch in enumerate(text):
            if i:
                row += [0] * gap
            for c in DIGITS[ch][k]:
                row += [int(c)] * scale_x
        rows += [row] * scale_y
    return np.array(rows, bool)


def put(canvas, m, x, y):
    canvas[y:y + m.shape[0], x:x + m.shape[1]] |= m


DECALS = []   # (name, cells, png array, description)


def add(name, cells, img, desc):
    DECALS.append((name, cells, img, desc))


def M(w=1, h=1):
    return np.zeros((16 * h, 16 * w), bool)


# --- runway (white) ---
m = M(); m[7:9, 2:14] = True
add("runway-centreline-ew", (1, 1), worn(m, WHITE, 1), "Faded white runway centreline dash, east-west; lay one per cell.")
m = M(); m[2:14, 7:9] = True
add("runway-centreline-ns", (1, 1), worn(m, WHITE, 2), "Faded white runway centreline dash, north-south; lay one per cell.")
m = M(); m[7:9, :] = True
add("runway-edge-stripe-ew", (1, 1), worn(m, WHITE, 3), "Faded white solid runway edge stripe, east-west, edge to edge.")
m = M(); m[:, 7:9] = True
add("runway-edge-stripe-ns", (1, 1), worn(m, WHITE, 4), "Faded white solid runway edge stripe, north-south, edge to edge.")
m = M(); m[2:6, :] = True; m[10:14, :] = True
add("runway-threshold-ew", (1, 1), worn(m, WHITE, 5), "Threshold piano-key bars for an east-west runway: two long white bars per cell, tiling every way.")
m = M(); m[:, 2:6] = True; m[:, 10:14] = True
add("runway-threshold-ns", (1, 1), worn(m, WHITE, 6), "Threshold piano-key bars for a north-south runway: two long white bars per cell, tiling every way.")
# runway designators: upright for a north-south runway, turned for an east-west one
for text, seed in (("18", 7), ("36", 8)):
    m = M(2, 2)
    put(m, digits_mask(text, 4, 5, 4), 2, 3)     # 2 digits x 12 px + 4 gap = 28, 25 tall
    add(f"runway-number-{text}", (2, 2), worn(m, WHITE, seed, drop=0.1),
        f"Faded white runway designator \"{text}\", upright (a north-south runway, read from the south).")
for text, seed, k in (("09", 9, -1), ("27", 10, 1)):
    d = digits_mask(text, 4, 5, 4)
    d = np.rot90(d, k)                            # 09 read heading east (bottom to the west), 27 heading west
    m = M(2, 2)
    put(m, d, 3, 2)
    add(f"runway-number-{text}", (2, 2), worn(m, WHITE, seed, drop=0.1),
        f"Faded white runway designator \"{text}\" turned for an east-west runway (read along the approach).")

# --- taxiway (yellow) ---
m = M(); m[7:9, :] = True
add("taxiway-line-ew", (1, 1), worn(m, YELLOW, 11), "Faded yellow taxiway centreline, east-west, edge to edge.")
m = M(); m[:, 7:9] = True
add("taxiway-line-ns", (1, 1), worn(m, YELLOW, 12), "Faded yellow taxiway centreline, north-south, edge to edge.")
yy, xx = np.mgrid[0:16, 0:16] + 0.5
for name, (cx, cy), seed in (("sw", (0, 16), 13), ("se", (16, 16), 14), ("nw", (0, 0), 15), ("ne", (16, 0), 16)):
    rr = np.hypot(xx - cx, yy - cy)
    m = (rr >= 7) & (rr < 9)
    add(f"taxiway-curve-{name}", (1, 1), worn(m, YELLOW, seed),
        f"Faded yellow taxiway centreline quarter curve joining the cell's {name[0].upper()}-{name[1].upper()} edge midpoints round its {name.upper()} corner.")
m = M(); m[7:9, :] = True; m[7:, 7:9] = True
add("taxiway-tee-south", (1, 1), worn(m, YELLOW, 17), "Faded yellow taxiway centreline tee: east-west with a branch off to the south.")
m = M(); m[7:9, :] = True; m[:9, 7:9] = True
add("taxiway-tee-north", (1, 1), worn(m, YELLOW, 18), "Faded yellow taxiway centreline tee: east-west with a branch off to the north.")
m = M(); m[2, :] = True; m[5, :] = True
for x0 in range(0, 16, 4):
    m[9, x0:x0 + 2] = True; m[12, x0:x0 + 2] = True
add("taxiway-holding-ew", (1, 1), worn(m, YELLOW, 19, drop=0.1),
    "Runway holding-position marking across a north-south taxiway: two solid and two dashed yellow lines (dashes on the runway side, south), edge to edge.")
m = M(); m[:, 2] = True; m[:, 5] = True
for y0 in range(0, 16, 4):
    m[y0:y0 + 2, 9] = True; m[y0:y0 + 2, 12] = True
add("taxiway-holding-ns", (1, 1), worn(m, YELLOW, 20, drop=0.1),
    "Runway holding-position marking across an east-west taxiway: two solid and two dashed yellow lines (dashes on the runway side, east), edge to edge.")
# apron stand: a stop bar across the lead-in, and the stand number box
m = M(); m[:, 7:9] = True; m[3:5, 2:14] = True
add("stand-stop-bar", (1, 1), worn(m, YELLOW, 21), "Apron stand stop bar: the yellow north-south lead-in line ending in a cross bar.")
box = M(2, 1)
box[2:14, 3:29] = True
ink = M(2, 1)
put(ink, digits_mask("12", 2, 2, 2), 9, 3)
img = worn(box & ~ink, YELLOW, 22, drop=0.08)
blk = worn(ink, BLACK, 23, drop=0.05)
img = np.where(blk[..., 3:4] > 0, blk, img)
add("stand-number-box", (2, 1), img, "Apron stand number box: a faded yellow panel with a black \"12\" stencilled in it.")

# --- wear and damage (translucent) ---
def streaks(w, h, horizontal, seed):
    rng = np.random.default_rng(seed)
    f = np.zeros((16 * h, 16 * w))
    L = 16 * (w if horizontal else h)
    for lane in (5, 10) if (h if horizontal else w) == 1 else (8, 14, 18, 24):
        a0 = int(rng.integers(1, 5)); a1 = L - int(rng.integers(1, 6))
        for t in range(a0, a1):
            fade = min(1.0, (t - a0) / 6.0, (a1 - t) / 4.0)
            wob = int(round(0.6 * np.sin(t * 0.3 + seed)))
            if horizontal:
                f[lane + wob:lane + wob + 2, t] = max(f[lane + wob, t], fade)
            else:
                f[t, lane + wob:lane + wob + 2] = max(f[t, lane + wob], fade)
    return f
add("tyre-skid-ew", (2, 1), stain(streaks(2, 1, True, 31), RUBBER, 31, 170), "Black tyre skid marks, a pair of rubber streaks east-west, fading at both ends.")
add("tyre-skid-ns", (1, 2), stain(streaks(1, 2, False, 32), RUBBER, 32, 170), "Black tyre skid marks, a pair of rubber streaks north-south, fading at both ends.")
# jet-blast scorch: a soot fan spreading west from where an engine stood (east)
yy, xx = np.mgrid[0:32, 0:32] + 0.5
ang = np.abs(np.arctan2(yy - 16, 30 - xx))
dist = 30 - xx
fan = np.clip(1.0 - ang / 0.55, 0, 1) * np.clip(dist / 6.0, 0, 1) * np.clip((30 - dist) / 10.0, 0, 1)
rng = np.random.default_rng(33)
fan *= 0.7 + 0.5 * rng.random(fan.shape)
fan[(xx < 1) | (xx > 31) | (yy < 1) | (yy > 31)] = 0
add("jet-blast-scorch", (2, 2), stain(fan, SOOT, 33, 180), "A jet-blast soot scorch fanning out west across the apron from where an engine ran up (east end).")
# asphalt seam: a tar-sealed crack crossing the cell, and a patched square
def crack(horizontal, seed):
    rng = np.random.default_rng(seed)
    m = np.zeros((16, 16), bool); p = 8
    for t in range(16):
        p = int(np.clip(p + rng.integers(-1, 2), 5, 10))
        if horizontal:
            m[p, t] = True
            if t % 5 == 2: m[p + 1, t] = True
        else:
            m[t, p] = True
            if t % 5 == 2: m[t, p + 1] = True
    m[:, 0] |= False
    return m
for k, (h, seed) in enumerate(((True, 34), (False, 35))):
    m = crack(h, seed)
    if h: m[8, 0] = m[8, 15] = True
    else: m[0, 8] = m[15, 8] = True
    img = np.zeros((16, 16, 4), np.uint8); img[m] = (*TAR, 220)
    add(f"asphalt-seam-{'ew' if h else 'ns'}", (1, 1), img,
        f"A tar-sealed crack wandering {'east-west' if h else 'north-south'} across the asphalt, entering and leaving at the cell's edge midpoints.")
pf = np.zeros((16, 16)); pf[2:14, 2:14] = 1.0
img = stain(pf, (34, 33, 31), 36, 120)
edge = np.zeros((16, 16), bool); edge[2, 2:14] = edge[13, 2:14] = edge[2:14, 2] = edge[2:14, 13] = True
img[edge] = (*TAR, 200)
add("asphalt-patch", (1, 1), img, "A square patch of newer, darker asphalt cut into the old, its seams tar-sealed.")


def main():
    os.makedirs(SPR, exist_ok=True)
    for name, (w, h), arr, desc in DECALS:
        assert arr.shape[:2] == (16 * h, 16 * w), name
        Image.fromarray(arr, "RGBA").save(os.path.join(SPR, f"{name}.png"))
        with open(os.path.join(HERE, f"{name}.object.yaml"), "w") as f:
            f.write(f"# Generated by paint-decals.py (edit that, rerun): flat ground paint, tile-exact, walked over.\n"
                    f"name: {name}\ndescription: {desc!r}\ncells: [{w}, {h}]\nfoot: [{8 * w}, {16 * h - 8}]\n"
                    f"box: null\nshadow: null\nrender: {{margin: 0}}\n"
                    f"sprite:\n  image: sprites/{name}.png\n  at: [0, 0]\n")
    print(f"{len(DECALS)} decals")


if __name__ == "__main__":
    main()
