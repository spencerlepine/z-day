# Interior half-height ledges, indents, pools and pits

Half-height (½ tile) ledges for interior rooms: raised platforms, recessed indents, liquid pools and tall drops
(pits, bottomless holes) that give big interiors — factory, warehouse, turbine hall, silo, bunker, sewer, mine — the
same height illusion the outdoor ledges give the overworld. The world stays flat: a ledge is art plus colliders.

New tool: `.claude/tools/art/world/terrain/ledges/indoor/` (a fork of `.claude/tools/art/world/terrain/ledges/outdoor`). Consumer: a new
`tools/v2-map-generator/lib/indoor-ledges.mjs`, called from `generateInteriorRoom` (`lib/interiors.mjs`).

## Guidelines

- Do not git add or commit anything.
- Do not run full `npm run build`, nor the full map generation (`generate-maps.mjs`): validate with the tool's own
  `output/` mockups.
- Phases, in order: (1) this doc, (2) the tool, (3) art + mockups, then PAUSE for human review, (4) map-generator
  integration only after explicit approval.
- Reuse existing art: the ledge faces are painted by `interior-wall-generator`'s own texture code, never redrawn.
- Small, scoped diffs. The two ledge tools are maintained separately and may diverge.

## 1. Feature spec

### Geometry (one level = 8 px)

A level is **8 screen px** — half the outdoor ledge's 16 px. A piece is a 16×16 tile. The basic piece, the south
edge of a raised area, is **8 px of walkable top over 8 px of face**:

```
 row  0-6   top (transparent: the room's floor tile shows through)
 row  7     lip — 1 px of the material's cap colour (the edge's nosing, lit)
 row  8     outline (the face's top edge)
 row  9-14  FACE — 6 px of the material's wall-face texture (block courses, panels, rivets, rock…)
 row 15     outline (the foot)
 next row   0-1 cast shadow on the lower floor (translucent, `--shadows-enabled`)
```

The rule that makes every case one model: **a face starts at the higher cell's mid-line and hangs down 8·Δ px**,
Δ being the level drop across that edge. Δ = 1 (a half ledge) ends exactly on the cell boundary, inside the higher
cell. Δ = 2 (a full-tile drop) ends at the lower cell's mid-line. Δ = 2N is an N-row cliff.

- **Tops stay on their cells.** A level's top covers its own cells (minus its south face band); the north edge is
  drawn on the cell boundary (outline + 1 px lip), not lifted 8 px as true projection would. This is the outdoor
  tool's "top stays on its cells" convention, and it is what makes the pieces tile on the cell grid.
- **East/west edges** show no face (a vertical side is edge-on in 3/4 view): outline on the boundary px, a 1 px lip
  inside it (lit on the west side, shaded on the east, the shared light being from the north-west).
- **North edges** show no face either (it faces away): outline + lit lip.
- Ledges tile and connect to each other; they never reach full 16 px height — expected.
- **3/4 projection:** the face is the foreshortened south wall; diagonal corner facets (chamfer, round) follow the
  footprint's south boundary column by column, so a cut corner shows a slanted face, shaded by its slope.

### Stacking (pyramid rings)

Levels nest: every cell at level ≥ k has all eight neighbours at level ≥ k−1 (`level_problems`, as outdoor). A ring
one cell wide gives exactly **8 face → 8 flat → 8 face → 8 flat** down the screen, because every ring cell is 8 px of
top over 8 px of face. Up (elevation, levels +1..+3) or down (indents, −1..−3) alike: only relative levels matter, so
a raised plateau and an indent of the same outline share pieces. N+ levels are a matter of nesting; the enumeration
covers 4 up and 3 down.

A face that drops more than one level at once (Δ ≥ 2) is a **cliff** (variation 3), never a stacked slope: ledge
maps keep Δ = 1 on every edge.

### Hitboxes

The world knows nothing of height; colliders enforce it. Colliders are derived per cell from the **level map**, not
the pixels, so every corner style of a piece has the same colliders (a collider needn't follow a chamfer's curve —
the outdoor rule). Boxes are tile-local px; a cell may carry several (`solid` as a list, supported by
`TilesetSystem`):

| Edge of a cell (its neighbour is lower) | Box | Why |
|---|---|---|
| south (a face) | `{x:0, y:8, w:16, h:8}`, and for Δ ≥ 2 the face's extent in every cell it hangs through | the face is solid: no walking up it or jumping down it |
| north | `{x:0, y:1, w:16, h:5}` | starts at y 1: walk-behind (`getDepthBaseline`), as outdoor north edges |
| west / east | `{x:0 or 11, y:0, w:5, h:16}` (h 8 over a face) | 5 px strip, the fence nine-slice's side thickness |
| concave NE / NW corner (only the diagonal is lower) | `{x:11 or 0, y:0, w:5, h:6}` | closes the 1 px pinhole where two strips meet |
| void pit cell | `true` (the whole cell) | a bottomless hole is not walkable |

- **Never walk or jump down through a ledge**, even half height: every edge between two levels is solid except a stair.
- **Stairs are the only pass-through gaps**: a stair piece has no collider and replaces the edge pieces of its cells.
- A face box (y 8) makes its tile depth-sort with entities (baseline 16): someone on the top half of the cell is
  drawn behind it, which is right — the face is south of them and its pixels are below their feet.
- **Bullets:** half-height pieces are waist high — their objects carry `bulletCanPenetrate: true` (as outdoor edge
  pieces and half-height water banks). Only **cliff** pieces (Δ ≥ 2) stop bullets, with the directional
  `bulletOutward` rule (`bullet_outward.py`, forked): a shot from the high side flies out over the drop, one from below
  stops on the wall. Void cells carry `bulletCanPenetrate` per tile (a bullet flies over a hole).
- **Liquid** cells get no ledge box: the liquid ground tile itself is solid (`swamp-water`'s colliders, shared by
  `sewer-sludge` / `radioactive-sludge`), so pools stay visual only.

### Corner progression

- **Iteration 1 — `square`:** 90° hard corners, cell aligned. Seams clean for square, stepped and diagonal-stepped
  (staircase) outlines. Every rule and key is proven on this style first.
- **Iteration 2 — variants**, the analogue of the outdoor ledges' rocky bumps, each a full re-render of the same
  family (same keys, same slots, same colliders, other pixels):
  - `chamfer` — convex corners cut at 45° (5 px), concave corners filled the same.
  - `round` — convex corners a 6 px quarter circle, concave corners filleted.
  - `bevel` — a 2 px bevelled nosing along every edge (lit north/west, shaded east/south) with mitred 3 px corners.
  - `rough` — the edge line jittered 0-2 px (16-periodic tables, so runs tile), chipped corners: worn concrete,
    rock, mine and cave pools.
  Variants must match the setting, so a material lists the styles it ships (`STYLES_BY_MATERIAL`): a clinical lab
  gets `square` + `bevel`, a mine `rough` + `round`, a bunker `square` + `chamfer`… `square` is in every list.

### Stairs

Half-size stairs facing **south, east and west only — never north** (a stair descending away from the camera breaks
the illusion; the map generator never asks for one, and the sheet has no north piece). A stair is a walkable gap in
the ledge collider: logically the player walks straight through, visually they climb.

| Piece | Where | Art |
|---|---|---|
| `stair-s-{w,mid,e}` | the rim cell's bottom half (Δ = 1), over the face band | two 4 px steps (nose in cap light, tread in cap, riser in face shade, shadow); 3 px kerbs on the outer columns |
| `stair-s-{w,mid,e}-cont` | a full cell of a cliff's wall (Δ ≥ 3) | four steps, kerbs full height |
| `stair-s-{w,mid,e}-foot` / `-foot-pit` | the top half of a cliff's last cell (Δ ≥ 2) | two steps, kerbs, the lower floor below (`-pit`: a pit's darkened floor) |
| `stair-e-{n,mid,s}`, `stair-w-{n,mid,s}` | the east/west edge column, x 8-15 (Δ = 1 only) | two 4 px treads across the lip, a kerb at the north and south ends, the north kerb showing a sliver of the cut |

Rules (as outdoor): a stair sits on a straight plain run with a plain cell either side; south stairs may climb a
cliff (top + `-cont` × (N−1)… + `-foot`); side stairs climb one level. Stairs are painted in the material's own cap
and face colours, so a steel bunker gets steel steps and a mine rock-cut ones. The cell south of a south stair (the
plain `shadow-s` piece) and the one beside a side stair (`shadow-e`) are cleared, so no shadow line crosses its foot.

## 2. Art and tooling approach

### Fork, don't share

`.claude/tools/art/world/terrain/ledges/indoor/` is a copy-and-adapt of `ledge-tile-generator`, maintained separately:

| File | From | What changes |
|---|---|---|
| `generate-interior-ledges.py` | `generate-ledge-tiles.py` | per interior material and style; stairs in material colours; per-material sheets |
| `outline.py` | `outline.py` | the same 5×5 `cell_key`, `level_key` (case = liquid, not hole), `cliff_key` (markers `c` cliff, `v` void); symmetric shape rules; indoor families (rooms are small: shapes 2-10 cells) |
| `halfledge.py` | replaces `heightfield.py` | a rectilinear raster renderer (no 3D bank, no boulders): footprint masks per level, corner styles, faces hung by Δ, lips, shadows, waterlines, void |
| `skin.py` | new | material swatches painted by `interior-wall-generator`'s `paint()`; key → RGBA |
| `stairs.py` | the stair half of `generate-ledge-tiles.py` | half-size stairs in material colours |
| `bullet_outward.py` | `bullet_outward.py` | letter parsing for the indoor key alphabet |
| `scenes.py` | new | demo rooms assembled from the shipped `indoor-rooms-<material>` room art + the ledge sheet, by key, exactly as the map generator will place them |

The pipeline is the outdoor one: render whole random placements (a *family*) → cut into 16 px cells → key each cell
by its window → assert one key never draws two ways (the key is provably big enough) → group keys by what they draw
into **slots** → pin slots in `pieces.lock.json` (append-only gids) → write sheets + keys.

### Per-material art, 1:1 with the indoor-rooms sheets

- **One master material list:** `interior-wall-generator/materials.py` `MATERIALS`, imported read-only. The ledge
  tool keeps no palette of its own; a new interior material gets ledge art on the next run, and the build fails if a
  material has no `FIRSTGIDS` entry here (so 1:1 can't silently drift).
- **Textures by the room's own code.** For each material the tool builds three synthetic template cells — a
  cap-bearing cell (cap rows 0-4, outline 5, face 6-11, outline 12, floor 13-15), a `face_fill` cell and a `face_end`
  cell — and paints them with `paint.paint(cell, material)`. Those swatches give, per material, the cap colours (lips,
  kerbs, stair treads), the face texture by `(x mod 16, face depth)` with its baseboard/contact shading on the foot
  row, the outline colour and the floor ramp. A ledge face is therefore the room wall's own texture (cinder-block
  courses, bunker rivets, rock fissures, sewer slime) at half height; nothing of the room art is redrawn.
- **See-through materials** (`cage`, `glass`) borrow a solid sibling's face (`FACE_FROM`: cage → `steel`,
  glass → `clinical`) — a waist-high ledge of bars is nonsense — but still get their own sheet, keeping 1:1.

### Pieces on parallel per-material sheets (decision)

Ledge pieces go on **parallel sheets, one per material**: `content/art-v2/world/shared/cliffs-ledges/`
`16x16-indoor-ledges-<material>.png` + `indoor-ledges-<material>.json` (sheet `indoor-ledges-<material>`), beside the
room sheets. Not on the `indoor-rooms-<material>` sheets, because:

1. Those 1000-gid blocks are append-only and already full (base 0-99, decor 100-199 and 300-999, weathered
   200-299; decor overflows into a 2,000,000-offset `-ext` sheet). Ledges need several hundred slots × styles.
2. The two have different lifecycles: room pieces are template-driven and silhouette-checked; ledge pieces are
   render-and-cut with their own lock. One generator overwriting the other's sheet is a merge hazard (the
   interior tool is regenerated often, by other agents too).
3. A room loads only the sheets it lists, so a room with no ledge never loads ledge pixels.

Maintainability holds anyway: the material list is the interior tool's, the sheet name is the material's
(`indoor-rooms-concrete` ↔ `indoor-ledges-concrete`), and the files live side by side.

**Gids.** `indoor-ledges-<material>` firstgid = `6_000_001 + 10_000 × i`, `i` pinned per material in the tool's
append-only `FIRSTGIDS` (free range: 5,231,001 mine ext ends below it; 4,000,001+ is `wall-decals`). Inside a sheet,
per style in the material's own style order: a **half block** (ledges + stairs, 512 tiles) then a **cliff block**
(1024 tiles). `gid = firstgid + styleIndex × 1536 + (isCliff ? 512 : 0) + slot`. Stairs take slots 0-31 of the half
block; edge pieces start at `AUTO_BASE` 32; cliff pieces at 0 of the cliff block. Sheets are 16 columns wide. As built (1500 maps per family): 18 stairs, 179 half and 444
cliff slots; the half count has converged, the cliff count still creeps with more maps, hence its larger block.
Tile JSON stays lean (name, gid, position, size, solid — descriptions only on stairs and the four plain pieces),
because every object-sheet JSON is bundled.

## 3. The piece-key output contract (with the map generator)

Same style as the outdoor contract — sheet PNG + sheet JSON (bundled) + a keys file (not bundled) mapping window
keys to pieces:

`.claude/tools/art/world/terrain/ledges/indoor/indoor-ledges.keys.json`

```jsonc
{
  "description": "...",
  "keyWindow": 5,
  "cliffWindow": { "width": 5, "up": 4, "down": 2 },
  "halfBlock": 512, "cliffBlock": 1024, "autoBase": 32,
  "styles": ["square", "chamfer", "round", "bevel", "rough"],
  "sheets": { "<material>": { "sheet": "indoor-ledges-<material>", "firstgid": 6000001, "styles": ["square", "chamfer"] } },
  "emptyKeys": [...], "emptyLevelKeys": [...], "emptyCliffKeys": [...],
  "pieces": [      // ONE list for every material and style: slots are shared (restyle)
    { "name": "edge-012", "slot": 44, "cliff": false, "keys": [...], "levelKeys": [...], "cliffKeys": [], "edges": "s" }
  ],
  "stairs": { "stair-s-w": 0, ... }   // name -> slot
}
```

- `keys`: the 25-bit **cell mask** of a single-level placement (bit i = cell `(x−2+i%5, y−2+⌊i/5⌋)` is the higher
  side) — `outline.cell_key`, bit-identical to outdoor.
- `levelKeys`: the 5×5 window, row-major, one letter per cell: its level counted from the window's lowest (`A`),
  **upper case floor, lower case liquid**. (Outdoor uses lower case for a hole's dirt floor; indoors a hole's floor
  is the room floor, so case carries the liquid instead.)
- `cliffKeys`: for any cell with a cliff cell within `cliffWindow` (5 wide, 4 rows up, 2 down — a 3-row cliff's
  wall hangs past a 5×5): the window's letters, `:`, then per cell `.` none, `c` pit to a lower floor, `v` void, `u` raised cliff block.
- `edges`: which sides of the cell are a drop edge (`n`,`e`,`s`,`w`) — what the railed twins (§8) are drawn from.
- Lookup is the outdoor one: `cliffKey` near a cliff, else `levelKey`, falling back to `cellKey` for a two-level
  window; a key in an `empty*` list draws nothing; **any other key drops the placement** (never ship a hole).
- The same slot means the same piece in every material and style; the consumer swaps material or style by gid
  arithmetic, no name lookups.
- The shape rules, keys and families are mirrored in `lib/indoor-ledges.mjs` — change both together.

## 4. Three variation categories (floor first)

### 4.1 Floor (default)

The ledge blends into the room's existing floor: tops and indent floors are transparent, so whatever the room laid —
the material's `floor_plain` from the indoor-rooms sheet, or a `floorSets` ground terrain (`concrete-floor`,
`bunker-plate`, `mine-stone`…) — continues across every level. Height reads from faces, lips and shadows only.

### 4.2 Liquid

A half ledge (Δ = 1) round a pool whose surface lies one level below the floor — water (sewer, bunker), green sludge
(lab, power plant), brown sludge (sewers). Mirrors `sunken.py`: the pool's cells are lower-case in the key; the
pieces leave the liquid surface transparent, so the map's own animated liquid ground tile shows through (the map
generator puts the full liquid tile in every pool cell's overlay). At the face's foot the baseboard row is replaced by
a **waterline**: the face's last two rows darkened wet and a 1 px translucent highlight on the liquid just below; no
cast shadow. Edges: `square` reads as a hard concrete tank, `rough` / `round` as a rocky pool (caves, mines). Pools
are visual only: the liquid tile is solid. Pools sit at the bottom of an indent (an indent may step down to a pool).

### 4.3 Cliff

Tall drops, Δ = 2N (N = 1-3 rows): the **top piece** is the half-ledge rim (top + first 8 px of wall), then **wall
pieces** (the face texture continued down, depth-periodic so it tiles), then the **bottom piece**:

- `c` (to a lower floor — mine, cave, a sunken loading bay): the wall's foot outline and cast shadow, the lower floor
  below under a translucent dark (it lies a row or more below the room's; the marker keeps that window-determined);
  reachable by a south cliff stair.
- `v` (bottomless — a warehouse hole, a silo pit, a mine shaft): the wall's last 8 px dither into black and every pit
  cell is opaque black and solid. Inaccessible.

Only the north rim (facing the camera) shows wall; the east and west rims are lips, the south rim a north edge.
Raised cliff blocks (`u`, a mezzanine 1-2 rows up) fall out of the same renderer and are enumerated, but the map generator
places pits first. Cliff pieces keep their own block so they can carry `bulletOutward`.

## 5. Rules (`outline.py`, mirrored in `indoor-ledges.mjs`)

- **Symmetric mask rule:** for every threshold t, both `{level ≥ t}` and its complement (within a 3-cell frame) are
  made of 2×2 blocks (no one-cell arms, which would leave a 6 px walkway or a 2 px ridge) and never touch only
  diagonally. This subsumes the outdoor "one-cell face" and "sandwiched face" rules.
- **Nesting:** each level inside the one below on all eight sides (ledge maps); every edge Δ = 1.
- **Liquid:** only the deepest level of an indent; liquid cells' neighbours are liquid or exactly one level up.
- **Cliffs:** a cliff group (4-connected) stands in ground of one level all round; Δ = 2N, N ≤ 3; below every north
  rim of a pit there are ≥ N+1 pit rows (≥ N for void); a raised cliff's wall hangs over N rows of base ground.
- **Placement** (map generator): a margin of plain floor round every placement, off passages, door slots, floor
  links, furniture and spawns; every level change gets a stair (except pools and void pits); the room's floor stays
  one connected region with stair cells passable and ledge cells blocked.

## 6. Mockup plan (Phase 3, `output/`)

All assembled from the cut sheet by key (as the map generator will), over real room art — the material's
`indoor-rooms` floor and wall ring from the shipped sheets, liquid tiles from the ground sheets:

1. `room-<material>-3x.png` — a full example room (24×16, factory/warehouse scale): a raised loading platform with a
   south stair, an indent with an east stair, a sludge pool, a void pit — in `concrete`, `bunker-steel`, `corrugated`,
   `mine-rock`, `sewer-brick`.
2. `corners-3x.png` — the same outlines (rectangle, L, stepped staircase diagonal, notch, cross) in every style:
   square, chamfer, round, bevel, rough.
3. `elevation-3x.png` — raised platforms 1, 2 and 3 levels with south / east / west stairs.
4. `indent-3x.png` — recessed areas 1-3 deep, a pool at the bottom of one, stairs down.
5. `multilayer-3x.png` — a 4-ring pyramid up and a 3-ring pyramid down, showing 8 face / 8 flat / 8 face / 8 flat.
6. `cliffs-3x.png` — pits 1-3 rows to a lower floor (with a cliff stair) and to void, a raised mezzanine.
7. `liquid-3x.png` — square and rocky pools in water, green sludge, brown sludge.
8. `sheet-<material>-4x.png` — every piece of the square style, colliders red (walk-behind blue).
9. `materials-3x.png` — the same small scene in every interior material (the 1:1 check).

## 7. Integration plan (Phase 4 — only after approval)

Conservative, the way `placePlateaus` places outdoor ledges:

- `lib/indoor-ledges.mjs`: loads `indoor-ledges.keys.json` + the material's sheet JSON; mirrors `levelKey`,
  `cliffKey`, `cellKey`, the rules and the families (`growLevels`-style); `placeIndoorLedges(ctx)`.
- `CONFIG.interiorLedges` (`lib/config/interiors.mjs`): `seedSalt`; per room kind (house kind or floorplan name:
  `warehouse*`, `factory*`, `turbine-hall*`, bunker/sewer/mine templates) a `chance`, `count {min:1, max:2}`,
  kind weights (`indent`, `elevation`, `pool`, `pit`), style weights (filtered by the material's styles), liquid
  terrain per kind (`sewer-sludge`, `radioactive-sludge`, `water`), `margin`, `minFloorCells`.
- Called in `generateInteriorRoom` after the house floors and floor links and BEFORE a house's furniture (a platform
  is architecture; the big floorplans are wall-to-wall shelving by the time furniture is down), so furniture, the
  spawn and containers route round it through `passages`: own RNG stream (no other roll moves), edge pieces on `objects`, stairs on `decor`, a pool's
  liquid full tile on `overlay`, `indoor-ledges-<material>` added to the room's `tilesets`. Every cell it touches
  joins `passages`-style occupancy. A key the sheet lacks, a broken connectivity flood, or no stair run drops the
  placement and tries again; nothing is forced.
- Rooms are small today; that limits placement and is fine. The goal is the framework and the art.

## 8. The waist-high safety fence (resolved: built)

First recommended as a follow-up (a different art problem, only some edges, purely visual); built in the wrap-up as
**railed twins** (`fence.py`), which keeps it small:

- Every cliff piece with a drop edge (`edges`) has a twin: its own pixels plus a waist-high railing along each drop
  side, drawn INSIDE the collider strip that side already has. Same slot, same collider, same `bulletOutward` — the
  map generator swaps one gid for the other. No extra layer, nothing new to depth-sort, stairs leave their gap.
- A south drop's railing stands on the lip (rows 0-7, in front of anyone on the top, which the face tile's depth sort
  already gets right); a north drop's inside the north strip; east / west rails run down the side strips end-on.
  Posts every 8 px, so a run tiles.
- The look follows the setting: galvanised steel with a safety-yellow top rail (industrial, bunkers, labs), timber
  (mines, caves, barns, wood rooms), black iron (crypts, churches, sewers, stone).
- Sheet layout: after every style's span, per style a railed block of `cliffBlock` tiles —
  `gid = firstgid + len(styles) × 1536 + styleIndex × 1024 + slot` (keys file: `railed: true` on the piece). 133 of
  the 405 cliff pieces have twins. Half ledges stay unrailed: waist high already.
- Map generator: `railChance` per room config (default 0.5; warehouse / factory 0.85, power plant 0.9) for tall drops
  (`pit`, `bay`, `block`). Mockup: `output/railed-3x.png`.

## Status

- Done. Sheets shipped (`--ship`): 44 `indoor-ledges-<material>` sheets (railed blocks included), `pieces.lock.json`,
  `indoor-ledges.keys.json`; `src/__tests__/tileGids.test.ts` passes.
- Map generator: `lib/indoor-ledges.mjs`, `CONFIG.interiorLedges` (`lib/config/interiors.mjs`), one call in
  `generateInteriorRoom` (before a house's furniture) and one in `generateNetworkRoom` (after its walls are skinned,
  the material known). Kinds: `elevation`, `indent` (1-2 levels, stairs), `pool`, `pit` (void, 1-2 rows), `bay`
  (1-row cliff pit with a stair), `block` (a raised cliff block, `u`, with a cliff stair), and for network tunnels
  `step` (a section of a horizontal tunnel raised one level wall to wall, an east and a west stair at its ends; raised
  only — a sunk one's faces would lie under the tunnel's north wall). Tall drops may be railed.
- Rooms: house kinds `warehouse`, `factory`, `power-plant`; non-house rooms of the industrial / bunker / mine / sewer
  materials with 150+ open floor cells; network levels by name (`networks`: sewers, power-plant and sludge galleries,
  bunker L1, lab L2, the mines). Network levels are 2-3 cell tunnels, so they mostly take steps, and only where a
  straight horizontal run is clear; sewer tunnels are liquid channels and rarely fit one.
- Verified on harness-generated rooms and levels (render-chunk); the full map generation was not run — regenerate
  maps to see them in game.
