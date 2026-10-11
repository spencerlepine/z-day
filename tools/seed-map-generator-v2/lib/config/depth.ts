// Biome depth (lib/depth/): the world's height as data — a level per tile, 0 ground, +1…+3 raised,
// −1…−2 sunk. How much height a biome gets is its `climate.mountainous`; everything else is here.
// Tiles unless noted.
const DEPTH = {
  pad: 40, // the land is shaped this far past the world grid each side, then cropped to it
  blend: 40, // `mountainous` blends across a biome border over this many tiles either side
  shore: 6, // kept level 0 round every liquid (rivers, ponds, lakes) — they run through at ground level, and
  // stay clear of every cell the art draws into (up to 4 rows below a raised cell)
  // Elevation: rolling hills (`scale`) plus ridge lines (`ridgeScale`, `ridge` = their strength), both
  // times the tile's mountainous. Ridges only raise, so they make long walls that block the map off.
  elevation: { scale: 110, ridgeScale: 170, ridge: 0.7, ridgeSharpness: 2 },
  raise: [0.2, 0.42, 0.62], // elevation at or above which a tile is +1, +2, +3
  sink: [0.26, 0.42], // elevation at or below minus which a tile is −1, −2
  // Shape rules, so levels read as big terrain and nest: every level sits at least `inset` tiles inside
  // the one below (a terrace you can walk), unless the two drop together as a cliff; raised and sunk
  // ground stay `gap` apart; no arm or notch narrower than `smooth`; no region under `minArea`, no
  // pocket of the level below under `minHole`, no sliver of a level under `minTerrace`.
  inset: 4,
  gap: 6,
  smooth: 3,
  minArea: 80,
  minHole: 60,
  minTerrace: 30, // a run of one level smaller than this joins the level it shares most edge with
  // Cliffs: where this field is under `chance` × mountainous, a level runs right out to the edge of
  // the one below (if it gets within `reach` of it), so their walls stack into one sheer cliff, as many
  // rows tall as levels it drops. Elsewhere every edge is a 1-level ledge.
  cliff: { scale: 36, chance: 0.75, reach: 10 },
  // Stairs: south, east or west down (never north), `width` tiles across, with `landing` tiles of flat
  // ground above and below. One joins each walkable level to the next; long shared edges get another
  // every `every` tiles of candidate edge, at least `spacing` apart.
  stairs: { width: 3, landing: 2, every: 220, spacing: 40, style: 'dirt' as 'dirt' | 'stone' | 'log' },
  // Drawing it (lib/depth/legal.ts, paint.ts): levels and hole depths are rebuilt from aligned `block`-tile
  // blocks (the shapes the ledge sheets were cut from); ponds and hills/holes stay `apart` tiles apart;
  // ponds under `minPond` tiles are dropped; every feature stands in a patch of one ground, `patch` tiles
  // past every cell its art draws into; ground → ledge sheet material where they differ.
  art: { block: 4, apart: 4, minPond: 16, patch: 3, ledgeMaterial: { grass: 'grass-dirt', bog: 'mud', 'packed-dirt': 'dirt' } as Record<string, string> },
  // A valley's deepest floor, by weight (a biome may override `depth.floors`). Water and void floors
  // need no stairs. Void stays rare.
  floors: { land: 0.6, water: 0.35, void: 0.05 },
};

export { DEPTH };
