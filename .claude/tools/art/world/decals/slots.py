"""
Decal slots: which decor tiles exist and where. Shared by this tool (the decal sheet) and
interior-wall-generator (the baked composite rows), so both place a decor at the same slot.
"""
import subprocess
import sys
from pathlib import Path

# The repo root from git, not a fixed number of `..`, so the tool can live at any depth.
ROOT = Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=Path(__file__).resolve().parent,
                           capture_output=True, text=True, check=True).stdout.strip())
sys.path.insert(0, str(ROOT / '.claude' / 'tools' / 'art' / 'world' / 'structures' / 'interior-walls'))

from decor import DECOR  # noqa: E402
from weather import OFFSET as WEATHERED  # noqa: E402

# Decor overflow: the first 100 decor tiles sit at 100-199 (rows 10-19); the next 100 at 300-399
# (rows 30-39), after the weathered rows, so no shipped gid moves; past 399 they run on (rows 40+) up
# to the material's 1000-gid block. Slots 1000-1999 live in the material's EXTENSION sheet
# (`indoor-rooms-<material>-ext`, firstgid EXT_OFFSET + the material's firstgid): slot k is its cell k - 1000.
DECOR_OVERFLOW = 300
DECOR_EXT = 1000
DECOR_END = 2000
EXT_OFFSET = 2_000_000


def decor_pieces(pieces):
    """The decor tiles' metadata: appended after the template's 100 cells, rows 10+ (append-only). An entry
    `(name, applies, at)` pins its tiles to decor indices at, at + 1, ... (a reserved slot range); the
    sequential entries skip those indices, so entries appended out of slot order never shift each other."""
    by_name = {p['name']: p for p in pieces}
    claimed = {e[2] + j for e in DECOR if len(e) > 2 for j in range(len(e[1]))}
    out = []
    k = 0
    for dname, applies, *at in DECOR:
        for j, pname in enumerate(applies):
            base = by_name[pname]
            if at:
                index = at[0] + j
            else:
                while True:
                    index = 100 + k if k < WEATHERED - 100 else DECOR_OVERFLOW + k - (WEATHERED - 100)
                    k += 1
                    if index not in claimed:
                        break
            local = index - DECOR_EXT if index >= DECOR_EXT else index
            out.append(dict(name=f'{pname}_{dname}', decor=dname, base=base, index=index, ext=index >= DECOR_EXT,
                            cx=local % 10, cy=local // 10, solid=base['solid'],
                            description=f"{base['name']} with a baked {dname.replace('_', ' ')} decal on its face — "
                                        f"same silhouette, connecting edges and collider as the base piece, which "
                                        f"its description explains. A fake window is a decal, not an opening."))
    if len({d['index'] for d in out}) != len(out):
        raise SystemExit('two decor tiles share a slot (a pinned `at` range overlaps another entry)')
    if out and max(d['index'] for d in out) >= DECOR_END:
        raise SystemExit(f'{len(out)} decor tiles overflow the decor rows (100-{WEATHERED - 1}, '
                         f'{DECOR_OVERFLOW}-{DECOR_EXT - 1}, ext {DECOR_EXT}-{DECOR_END - 1})')
    return out
