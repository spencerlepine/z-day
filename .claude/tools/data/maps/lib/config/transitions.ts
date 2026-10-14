// Transitions (lib/transitions.ts): the invisible `area_exit` zones that join two linked overworld areas.
// A land link leaves by a TIDE: an arc round the area's middle, deepest across the face toward the
// neighbour and closing off fast at its ends, its inner edge wobbling slowly (concave from the middle, it
// never spikes in). A road link (a drawn route) leaves by a COVE where its road crosses the border, about the
// road's width + `cove.margin` across. A cove outranks a tide; between any two exits a `gap` of angle is kept
// clear, and lib/seal.ts raises it into a headland, with the road's last stretch walled both sides into its
// cove (`shoulder`). Angles are in degrees, radii in the area's own stretched units (0 the middle, 1 the
// middle of a side, ~1.15 a corner).
// A link's size class follows its route (undrawn wilderness is wide open; a path is narrow), and an end
// only pairs with the same size or a larger one (checked by scripts/verify-maps.ts).
export type TransitionSize = 'small' | 'medium' | 'large';

export const TRANSITIONS = {
  // Size class per route tier (lib/config/roads.ts `tiers`): natural, path, track, road, highway.
  tierSize: ['large', 'small', 'medium', 'medium', 'medium'] as TransitionSize[],
  // `half` the arc's half-width, `close` where it starts closing; `depth` how far in from the border it reaches
  // across its face; `wobble` the noise on that, `waves` its bumps per turn.
  tide: { half: 60, close: 40, depth: 0.3, wobble: 0.1, waves: 5 },
  // `margin` tiles past the road's width; `min` its narrowest half-arc; `depth` its inner radius; it closes
  // off over the outer `close` of its half-arc.
  cove: { margin: 14, min: 8, depth: 0.8, close: 0.6 },
  gap: 10, // degrees kept clear between two exits' arcs: a headland
  headland: 0.78, // radius from which a gap is walled
  // The road's last stretch: walled from radius `from`, within `arc` degrees of its cove, `offset` tiles past
  // the road's half-width (drawing back `flare` more toward the cove), `thick` tiles thick.
  shoulder: { from: 0.58, arc: 40, offset: 4, flare: 8, thick: 3 },
  lane: 6, // tiles across each forest lane toward an exit (lib/forest/lanes.ts)
  landing: 2, // tiles between a zone and where a player arriving through it stands
  pad: 2, // tiles kept clear between a zone and a foundation (arrival only)
};
