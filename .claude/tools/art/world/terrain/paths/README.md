# Path tiles

```bash
cd .claude/tools/art/world/terrain/paths/ && python3 generate-path-tiles.py            # imported styles -> content/art-v2/world/outdoor/biome/path-roads
python3 generate-path-tiles.py --out --preview                              # every style -> output/, + preview.png
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 generate-path-tiles.py --preview-only dirt-path
```

Needs pillow (the venv at `.claude/tools/art/characters/body-sheets/.venv` has it). Writes one sheet per
road / path style, `<name>.png` (shipped to the file its tilesets.json entry names, in `world/outdoor/biome/path-roads/`). Forked from `.claude/tools/art/world/terrain/ground`, which recolours one
shared grayscale template; a road needs its own edge, so every piece here is drawn from the style's
definition in `STYLES` instead. **Edit the definitions, never the sheets.**

| Style | Status | Edge | Extras |
|---|---|---|---|
| `dirt-road` | gids 1141-1160 (5×4) | soft, irregular earth, dark far lip, crumbs | ruts #1 N/S, #2 E/W (directional) |
| `dirt-path` | gids 2001- (5×7) | softer, lighter, for a 2-wide footpath | — |
| `gravel-path` | gids 2101- (5×7) | loose and busy, stones spilt past it | — |
| `paved-road` | gids 2201- (5×13) | curb (pale lip, dark gutter), slight divots | lane dash N/S, E/W; `<PIECE>_LINED`: every edge piece with an edge line |
| `rail-road` | gids 2301- (5×14) | raised ballast bed: lit top lip, embankment face, drop shadow | track N/S, E/W, 4 sharp + 4 wide turns, crossing, 4 switches, 45° ╲ ╱ + their rail ends |

All five are imported. The map generator lays them: `dirt-path` on forest and field paths,
`gravel-path` on desert paths, `paved-road` on town paths, `rail-road` as `rooms[].rail` (Outskirts
East) — see `tools/v2-map-generator/lib/rail.mjs` and `lib/path-dressing.mjs`.

## Sheet layout

5 columns of 16×16 tiles.

- **Rows 0-2** — the 15-tile edge set, slot for slot the ground sheets' (`Tile` in
  `tools/v2-map-generator/lib/tiles.mjs`), so a path sheet is a drop-in ground material.
- **Row 3** — the centre with each of four variant overlays (cols 0-3). The overlays are a
  hand-editable 64×16 strip, `variants/<name>-variants.png`, drawn from `VARIANTS` only when missing
  (`--redraw-variants [names]` to throw edits away).
- **Rows 4+ — extended styles only** (every style but `dirt-road`, whose 5×4 layout every map's gids
  depend on):
  - row 4: chamfered outer corners `CHAMFER_NW, _NE, _SW, _SE`, `CHAMFER_BACK_SLASH`
  - row 5: chamfered inner corners `CHAMFER_INNER_NW, _NE, _SW, _SE`, `CHAMFER_FORWARD_SLASH`
  - row 6: alternate edges `EDGE_N_ALT, _E_ALT, _S_ALT, _W_ALT` — same shape, other bumps, to mix
    into long straight runs
  - row 7+: the style's `extras`, five per row, in definition order

An extended sheet is more than 20 tiles, so it takes a 100-gid block from 2001 (`GID_BLOCK`; the tool
fails if a sheet outgrows it). A normal run writes each extended sheet's `rows` and `pieces` — its piece
names in gid order — into its tilesets.json entry, and that list is the map generator's only copy of the
layout (`PATH_SHEETS` in lib/tiles.mjs): add, drop or reorder extras freely, then regenerate the maps.

## Edges

Each piece is a signed distance to its edge — half-planes for the sides grass lies on, rounded
notches for inner corners, 45° cuts for chamfers. Every edge crosses a tile border on the half-tile
line (pixel 8), as the ground template's do, so any two pieces meet with no step; the tool checks
every border of every piece on each run and prints `SEAM` if one is off. A style's `edge.jitter`
wanders the edge by value noise seeded per piece, faded out over `pin` px before each border.

## Diagonals

The 15-tile set draws a 45° road as a staircase of rounded outer + inner corners. A chamfered
corner keeps the same border pins, so it swaps in for its rounded one wherever the corner is a step
of a staircase:

- an outer corner whose diagonal neighbour carries the staircase on (`CORNER_NW` with road at NE or
  SW) → `CHAMFER_NW`;
- an inner corner with such a corner beside it (`INNER_NW` with grass two cells N or W) →
  `CHAMFER_INNER_NW`; both diagonals of a slash → the chamfered slash.

`autotile` / `chamfer` in the script do this for the preview, `dressPathSheets` for the maps.
A diagonal reads as wide as a 3-wide straight road at 5 cells across (4 for a 2-wide path). A 45°
pixel line can't hit both pins of both pieces, so there is a 1px jog where an outer and an inner
chamfer meet. 45° track lies corner to corner through the middle cell, and its rail ends cross into
the inner-chamfer cells either side (`TRACK_FWD_NW` / `_SE`, `TRACK_BACK_NE` / `_SW`).

## Track and markings

`dressPathSheets` (lib/path-dressing.mjs) — and the preview's `dress` / `lay_track`, by the same rules:

- **Track** runs through a rail bed's CENTER cells, each linked to the centre cells beside it: two
  opposite links a straight, two at right angles a sharp turn (`TRACK_NE` …), three a switch
  (`TRACK_SWITCH_<odd side>`: the through line and a turnout to that side), four the crossing. A
  turn whose arms both run straight on round the bed's inner corner sweeps the **wide turn** instead
  — four pieces, `TRACK_WIDE_<turn>_C/_<side>/_<side>/_D`, over that 2x2 block (D on the inner
  corner). A centre with only diagonal centres beside it is 45° track, and the inner chamfers beside
  it take its rail ends. Rails and ties are drawn in the 3/4 view: an E/W line squashed by
  `RAIL["foreshorten"]`, rails with a lit top and a south/east face, ties showing their south end,
  both shadowing what lies south of them.
- **Paved**: the middle of a 3-wide road (edge pieces either side across its heading) gets the
  centre dash; every edge piece its `_LINED` twin.
- Every other extended sheet swaps half its plain edges for their `_ALT`, by a hash of the world tile.

Not drawn: a transition between straight and 45° track, 45° lane dashes.

## Staging and importing

A style with no `tilesets.json` entry is not imported: a plain run skips it, so nothing unreferenced
lands in `content/art-v2` (`assetUsage.test.ts`). `--out [names]` builds into `output/` and never touches
`content/art-v2` or `tilesets.json`; `--preview` writes `output/preview.png` (4×: each sheet and a sample
layout over real grass, dirt-road before/after against `reference/16x16-dirt-road-before.png`).

To import a style: give it a `tilesets.json` entry (its gid block, `"rows": 0` — the run fills it in)
and a `Material` + firstgid in the map generator (lib/tiles.mjs, and verify-maps.mjs's table), set
`"imported": True`, rerun. A style marked imported without an entry (or the reverse) is an error.
