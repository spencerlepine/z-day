// Transitions (lib/transitions.ts): the invisible `area_exit` zones that join two linked overworld areas.
// An area is like fog of war: its middle is clear (buildings live there) and the likelihood of a zone rises
// toward the border. The zone is a Voronoi field — seed points get denser toward the rim, and each cell is
// zone or not by the fog's odds there — so it is faceted, ragged, and always ends flush on the border. The
// area is then cut into 8 direction SLICES (N, NE, E … round the middle): each linked neighbour owns the
// slice its route leaves by (and sometimes a free one or two more), so different stretches of the edge lead
// to different rooms; a slice no neighbour owns has no zone at all. Where a drawn path runs through, the zone
// is sometimes cut away along it, leaving the path walkable up to a small door at the border.
// A link's size class follows its route (undrawn wilderness is wide open; a path is narrow), and an end
// only pairs with the same size or a larger one; the class scales how much zone its slices carry.
export type TransitionSize = 'small' | 'medium' | 'large';

export const TRANSITIONS = {
  // Size class per route tier (lib/config/roads.ts `tiers`): natural, path, track, road, highway.
  tierSize: ['large', 'small', 'medium', 'medium', 'medium'] as TransitionSize[],
  // `len` / `thick`: the straight fallback band, laid only when a neighbour's sector ends up with no zone at all.
  sizes: {
    small: { len: [10, 16], thick: 2 },
    medium: { len: [18, 28], thick: 2 },
    large: { len: [30, 48], thick: 3 },
  } as Record<TransitionSize, { len: [number, number]; thick: number }>,
  cell: 110, // tiles of area per Voronoi seed (smaller = finer facets)
  density: 1.1, // scale on the fog's odds that a cell is a zone
  rim: 5, // tiles between the seeds laid along the border itself, so the zone reaches it everywhere
  // Per size class: how much zone its slices carry (scales the odds).
  boost: { small: 0.8, medium: 1, large: 1.2 } as Record<TransitionSize, number>,
  // Chance a neighbour also owns a second, then a third, free slice (nearest the first, either way round).
  extra: [0.45, 0.2],
  pathGap: 0.55, // chance a drawn path is cut out of the zone where it crosses
  capDepth: 3, // tiles of zone kept at the border end of a cut-out path: the door
  gapMargin: 1, // tiles each side of the path's width cut away
  minTiles: 12, // a chunk smaller than this is no landmark: its neighbour falls back to a straight band
  up: 0.35, // chance a small end is made medium (small pairs with small or medium)
  landing: 2, // tiles between a zone and where a player arriving through it stands
  pad: 2, // tiles kept clear between a zone and a foundation
  minRun: 3, // shortest stretch of a fallback band worth keeping after splitting around obstacles
};
