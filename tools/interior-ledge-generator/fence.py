"""
The waist-high safety railing along a tall drop: a RAILED twin of every cliff piece with a drop edge.

A twin is its piece's pixels with a railing drawn over them along each drop side (the piece's `edges`), inside the
collider strip that side already has, so the twin keeps its piece's collider and bullet rule exactly and the map
generator swaps one gid for the other — no extra layer, nothing new to depth-sort.

- a south drop (the face in the cell's bottom half): the railing stands on the lip, rows 0-7 over the top's edge;
- a north drop (the cell's top rows): inside the north strip, rows 0-6;
- an east / west drop: down the side strip, its rails seen end-on as two lines, a post every 8 px.
Posts every 8 px (x / y 3 and 11), so a run tiles. The look is the setting's (`KINDS`): galvanised steel with a
safety-yellow top rail (industrial, bunkers, labs), timber (mines, caves, barns), black iron (crypts, churches).
"""

T = 16
# Keys: 'rp' post, 'rl' rail lit, 'rd' rail shade, 'O' outline. Colours per kind: post, rail lit, rail shade.
KINDS = {
    'steel': {'rp': (112, 116, 120), 'rl': (204, 170, 58), 'rd': (128, 104, 40)},
    'timber': {'rp': (92, 68, 46), 'rl': (138, 106, 72), 'rd': (78, 58, 40)},
    'iron': {'rp': (52, 52, 58), 'rl': (88, 88, 96), 'rd': (34, 34, 40)},
}
TIMBER = ('mine-rock', 'mine-wet-rock', 'mine-crystal', 'tunnel-rock', 'shored-earth', 'log', 'barn-board', 'weathered-plank',
          'wood-panel', 'wood-panel-dark', 'stud-plywood', 'scrap-patchwork')
IRON = ('gothic-stone', 'crypt-stone', 'ossuary-bone', 'haunted-wallpaper', 'stone', 'sewer-brick', 'sewer-brick-arch')
POSTS = (3, 11)


def kind_of(material):
    return 'timber' if material in TIMBER else 'iron' if material in IRON else 'steel'


def railed(grid, edges):
    """A copy of the 16x16 key grid (flat tuple) with a railing along each side in `edges` ('n', 'e', 's', 'w')."""
    g = [list(grid[v * T:(v + 1) * T]) for v in range(T)]

    def put(v, u, k):
        if 0 <= v < T and 0 <= u < T:
            g[v][u] = k

    def horizontal(base):
        # Top rail two rows above a mid rail, posts down to the base row, outlined.
        top = base - 6
        for u in range(T):
            put(top - 1, u, 'O')
            put(top, u, 'rl')
            put(top + 1, u, 'rd')
            put(top + 3, u, 'rl')
            put(top + 4, u, 'rd')
        for p in POSTS:
            for v in range(top, base + 1):
                put(v, p - 1, 'O')
                put(v, p, 'rp')
                put(v, p + 1, 'O')
            put(base + 1, p, 'O')

    def vertical(col, sign):
        # Rails end-on: two lines down the strip; a post every 8 px with its cap.
        for v in range(T):
            put(v, col, 'rl')
            put(v, col + sign, 'rd')
        for p in POSTS:
            for v in range(p - 3, p + 1):
                put(v, col - sign, 'O')
                put(v, col, 'rp')
                put(v, col + sign, 'rp')
                put(v, col + 2 * sign, 'O')
            put(p - 4, col, 'O')
            put(p - 4, col + sign, 'O')

    if 'e' in edges:
        vertical(12, 1)
    if 'w' in edges:
        vertical(3, -1)
    if 'n' in edges:
        horizontal(6)
    if 's' in edges:
        horizontal(7)
    return tuple(k for row in g for k in row)
