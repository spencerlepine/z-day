"""
Half-size stair pieces, drawn by hand as grids of colour keys (skin.py), in the material's own cap and face colours.

South, east and west only — never north (a stair down away from the camera breaks the illusion). A stair is a
walkable gap in the ledge collider: no piece here has one. It replaces its cells' edge pieces outright; its kerbs
are the border against the face either side, so it needs no join pieces.

- `stair-s-*`: in a south face's rim cell, under the top (rows 8-15): two 4 px steps — nose, tread, riser, shadow.
- `stair-s-*-cont`: a full cell of a cliff's wall, four steps; `stair-s-*-foot`: the top half of a cliff's last
  cell, two steps, the lower floor below (`-foot-pit`: a pit's darkened floor). A cliff N rows tall is the rim piece, N-1 conts and a foot.
- `stair-e-*` / `stair-w-*`: the east / west edge column's outer half (x 8-15): two treads stepping down across
  the lip, a kerb at the north end (showing a sliver of the cut each step is sunk into) and at the south end.
Columns: `w` / `e` carry a south stair's kerbs, `mid` none; rows: `n` / `s` a side stair's kerbs.
"""

T = 16
PIECES = [
    'stair-s-w', 'stair-s-mid', 'stair-s-e',
    'stair-s-w-cont', 'stair-s-mid-cont', 'stair-s-e-cont',
    'stair-s-w-foot', 'stair-s-mid-foot', 'stair-s-e-foot',
    'stair-e-n', 'stair-e-mid', 'stair-e-s',
    'stair-w-n', 'stair-w-mid', 'stair-w-s',
    # A foot down in a cliff pit, whose floor below it is the pit's dark.
    'stair-s-w-foot-pit', 'stair-s-mid-foot-pit', 'stair-s-e-foot-pit',
]
STEP = ['n', 't', 'r', 'd']     # a step's rows down the screen: lit nose, tread, riser, the shadow it drops on the next
KERB = ['O', 'c1', 'c0', 'O']   # a kerb, from its outer edge in


def blank():
    return [[None] * T for _ in range(T)]


def south(col, first, last, top_lip):
    """Steps from row `first` to `last` (inclusive) at every column; kerbs on a w / e column."""
    g = blank()
    for v in range(first, last + 1):
        for u in range(T):
            g[v][u] = STEP[(v - first) % 4]
    if top_lip:
        for u in range(T):
            g[first][u] = 'O'          # the face's top edge carries on across the stair's head
    if col in ('w', 'e'):
        c = (lambda i: i) if col == 'w' else (lambda i: T - 1 - i)
        for v in range(first if not top_lip else first - 1, last + 1):
            for i, k in enumerate(KERB):
                g[v][c(i)] = k
        if top_lip:
            g[first - 1][c(1)] = g[first - 1][c(2)] = 'cL'
    return g


def side(facing, row):
    """A side stair's cell: treads across x 8-15 of the edge column, stepping down toward `facing`."""
    g = blank()
    col = (lambda i: i) if facing == 'e' else (lambda i: T - 1 - i)
    for v in range(T):
        for i in range(8, T):
            g[v][col(i)] = STEP[(i - 8) % 4] if (i - 8) % 4 != 3 else 'r'
        g[v][col(T - 1)] = 'd'
    if row == 'n':
        for i in range(8, T):
            for n_, k in enumerate(KERB):
                g[n_][col(i)] = k
            depth = 1 + (i - 8) // 4     # each lower step shows one more px of the cut under the kerb
            for v in range(len(KERB), len(KERB) + depth):
                g[v][col(i)] = 'r'
            g[len(KERB) + depth][col(i)] = 'd'
    if row == 's':
        for i in range(8, T):
            for n_, k in enumerate(KERB):
                g[T - 1 - n_][col(i)] = k
    return g


def draw(name):
    part = name.split('-')
    if part[1] == 's':
        col = part[2]
        if name.endswith('-cont'):
            return south(col, 0, 15, False)
        if name.endswith('-foot') or name.endswith('-foot-pit'):
            g = south(col, 0, 7, False)
            for u in range(T):
                g[7][u] = 'O' if g[7][u] in ('d', 'c1', 'c0') else g[7][u]
                if name.endswith('-pit'):
                    for v in range(8, T):
                        g[v][u] = 'dk'
            return g
        return south(col, 8, 15, True)
    return side(part[1], part[2])
