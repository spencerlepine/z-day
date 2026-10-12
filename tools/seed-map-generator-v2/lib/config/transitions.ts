// Transitions (lib/transitions.ts): the invisible `area_exit` zones that join two linked overworld areas.
// Each link end is a perfect rectangle, `width` tiles wide, along the line from the middle of the area toward
// the middle of its neighbour, from `start` of the way out to the area border.
// A link's size class follows its route (undrawn wilderness is wide open; a path is narrow), and an end
// only pairs with the same size or a larger one (checked by scripts/verify-maps.ts).
export type TransitionSize = 'small' | 'medium' | 'large';

export const TRANSITIONS = {
  // Size class per route tier (lib/config/roads.ts `tiers`): natural, path, track, road, highway.
  tierSize: ['large', 'small', 'medium', 'medium', 'medium'] as TransitionSize[],
  width: 6, // tiles across every strip
  start: 0.5, // how far out from the middle a strip starts, as a share of the way to the border (0 = the middle)
  landing: 2, // tiles between a zone and where a player arriving through it stands
  pad: 2, // tiles kept clear between a zone and a foundation (arrival only)
};
