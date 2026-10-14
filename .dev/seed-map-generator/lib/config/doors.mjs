// `CONFIG.doorArt` — the door frames the map generator draws instead of a door type's registry default
// (`src/assets/sprites/tiles/objects/interactable/doors.json`, from .claude/tools/art/world/structures/doors).

export const doorArt = {
  // Door types whose frames follow the wall they sit in; every other type keeps its registry frames.
  themedTypes: ['door'],
  // `<prefix><wall material>-<closed|open|highlight>`: a room's `indoor-rooms-<material>`, or a chunk
  // ring's `outdoor-walls-<material>` (district links).
  indoorPrefix: 'doors-indoor-',
  outdoorPrefix: 'doors-outdoor-',
  // A building's bottom-storey door, per type (plain wall where the standard art has the roof-edge strip).
  lowerStorey: {
    door: 'doors-type-door',
    wooden_door: 'doors-type-wooden_door',
  },
  // `doors-boarded.json`: an outdoor-building door frame boarded up, named `<frame>-boarded`.
  boardedSuffix: '-boarded',
};
