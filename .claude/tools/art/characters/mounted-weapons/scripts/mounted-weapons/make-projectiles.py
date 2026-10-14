"""In-flight sprites for the mounted guns that don't fire the M4's orange line or a player round.

  $PY scripts/mounted-weapons/make-projectiles.py   (from the mounted-weapons root, see its README.md for $PY)

Writes straight to src/assets/sprites/items/projectile-weapons/ (one .png + .json per frame, like
`rocket-tiny`). Each points right, the heading; the game turns it to the ray
(`MountedWeaponDef.tracerSprite`).

  ballista-bolt  12x5  carbon shaft, steel broadhead, grey vanes          (mounted-scrap-ballista)
  sonic-wave      9x11 three radio-wave arcs, the front one brightest      (mounted-sonic-dish)
  twin-tracer    11x5  two tracer streaks, the lower barrel a step behind  (mounted-twin-aa)
  tank-shell     14x4  hot tracer base, olive HE body, yellow band, steel nose  (mounted tank:
                       `ItemId.AMMO_TANK_SHELL`'s `_projectileSprite`, a real round)

The guns that fire real rounds reuse the player's: the grenade (mk19), the potato
(potato-cannon) and `rocket-tiny` (recoilless, rocket-pods).
"""
import json
import math
import os
import subprocess

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
GAME_ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=HERE,
                           capture_output=True, text=True, check=True).stdout.strip()
OUT = os.path.join(GAME_ROOT, "src", "assets", "sprites", "items", "projectile-weapons")


def rgba(hex_, a=255):
    return (int(hex_[0:2], 16), int(hex_[2:4], 16), int(hex_[4:6], 16), a)


def from_rows(rows, key):
    """A sprite from ASCII rows: each character a palette key, '.' clear."""
    im = Image.new("RGBA", (len(rows[0]), len(rows)), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != ".":
                im.putpixel((x, y), key[ch])
    return im


def ballista_bolt():
    key = {
        "v": rgba("8a8f96"),   # vane
        "V": rgba("5c6168"),   # vane, shaded
        "n": rgba("b8bec4"),   # steel nock
        "c": rgba("2e3036"),   # carbon shaft
        "C": rgba("45484f"),   # carbon shaft, lit
        "s": rgba("9aa2aa"),   # broadhead
        "S": rgba("d8dee2"),   # broadhead, lit edge
        "p": rgba("f2f6f8"),   # point
    }
    return from_rows([
        "vv..........",
        ".vV......s..",
        "ncCCCCCCCSSp",
        ".VV......s..",
        "VV..........",
    ], key)


def sonic_wave():
    w, h = 9, 11
    cx, cy = -3.0, (h - 1) / 2
    arcs = [  # radius, colour (back to front)
        (5.0, rgba("5fa8d0", 150)),
        (8.0, rgba("9fd8f0", 210)),
        (11.0, rgba("e8f8ff", 255)),
    ]
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - cx, y - cy)
            spread = abs(math.degrees(math.atan2(y - cy, x - cx)))
            for r, colour in arcs:
                if abs(d - r) < 0.6 and spread < 45:
                    im.putpixel((x, y), colour)
    return im


def twin_tracer():
    key = {
        "t": rgba("c25a10", 140),  # tail
        "o": rgba("ff8800", 230),  # body, the line tracer's colour
        "h": rgba("ffd27a"),       # hot
        "w": rgba("fff6d8"),       # head
    }
    return from_rows([
        "..ttoooohhw",
        "..ttoooohhw",
        "...........",
        "ttoooohhw..",
        "ttoooohhw..",
    ], key)


def tank_shell():
    key = {
        "t": rgba("c25a10", 150),  # tracer tail
        "o": rgba("ff8800", 230),  # tracer
        "h": rgba("ffd27a"),       # tracer, hot base
        "b": rgba("6e5a2e"),       # driving band (brass)
        "g": rgba("3c3f2c"),       # olive body, shaded
        "G": rgba("5a5e40"),       # olive body
        "L": rgba("7a7e58"),       # olive body, lit
        "y": rgba("b89a3a"),       # HE band
        "s": rgba("8a9096"),       # steel nose
        "S": rgba("c8ced2"),       # steel nose, lit
    }
    return from_rows([
        "....bLLLyLLS..",
        "ttohbGGGyGGSSS",
        "ttohbGGGyGGsss",
        "....bgggyggs..",
        "..............",
    ], key).crop((0, 0, 14, 4))


def mortar_shell():
    key = {
        "t": rgba("b84a18", 170),  # hot tracer tail
        "o": rgba("e56a24"),       # hot body
        "b": rgba("9b7a32"),       # brass driving band
        "g": rgba("4d5140"),       # olive body
        "G": rgba("70755a"),       # olive highlight
        "s": rgba("8d9290"),       # steel nose
        "S": rgba("d4d8cf"),       # steel nose highlight
    }
    return from_rows([
        "...bGGs...",
        "ttobggSS..",
        "ttobggss..",
        "...bbgg...",
        "..........",
    ], key).crop((0, 0, 10, 4))


def write(name, im):
    im.save(os.path.join(OUT, f"{name}.png"))
    atlas = {
        "image": f"/sprites/items/projectile-weapons/{name}.png",
        "size": {"w": im.width, "h": im.height},
        "frames": {name: {"x": 0, "y": 0, "w": im.width, "h": im.height}},
    }
    with open(os.path.join(OUT, f"{name}.json"), "w") as f:
        json.dump(atlas, f, indent=2)
        f.write("\n")
    print(f"{name}: {im.width}x{im.height}")


if __name__ == "__main__":
    write("ballista-bolt", ballista_bolt())
    write("sonic-wave", sonic_wave())
    write("twin-tracer", twin_tracer())
    write("tank-shell", tank_shell())
    write("mortar-shell", mortar_shell())
