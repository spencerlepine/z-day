// What the generator lays on top of the ground, each switchable on its own (off = the step still runs where
// later steps read it, but draws nothing). With all off, a map is the default ground, ledges and cliffs,
// and the transitions.
export const FEATURES = {
  roads: false, // the world's roads and paths (lib/roads/paint.ts); routes are still found, for the transitions
  props: true, // the biomes' trees, bushes, rocks, logs and ground cover (lib/props/)
  areaContent: true, // what an area builds in its foundations: buildings, walls, roads, patches, props (lib/areas/stamp.ts)
  areaPaths: true, // the area's own streets, walks and paths (lib/areas/roads.ts)
  zones: false, // paved zones: runways, aprons, taxiways (lib/areas/zones.ts)
};
