// Bosses, cutscenes and the bunkers: hatches, placement and templates.

import { Material } from '../tiles.mjs';
import { ContainerSite, ContainerType } from '../vocabulary.mjs';

// The red emergency kit, the lootable container's own frames (the `loot-containers` atlas).
const EMERGENCY_KIT_SPRITES = { intact: 'emergency-kit-closed-south', damaged: 'emergency-kit-open-south' };

// ───────────────────────────────────────────────────────────────────────────
// BOSSES — authored placements, keyed by chunk index (0-based; chunk 0 is `001_overworld`).
//
// A boss is hand-assigned, not rolled: at most one per map, on a chosen tile, and it must
// live HERE rather than in the map JSON, because the generator deletes and rewrites every
// generated map file. Editing a placement into a generated file loses it on the
// next run — this config is the only durable home for one.
//
// `type` is an `EnemyType` whose definition carries a `boss` block (see EnemyTypes.ts).
// `offsetX` / `offsetY` are tiles from the map's own spawn point, so a boss sits a fixed
// distance from where the player arrives however the terrain scattered this seed. The
// generator searches outward from that tile for a valid one, and warns if it finds none.
// ───────────────────────────────────────────────────────────────────────────
// Empty until boss rooms are placed: the Sand Golem was pinned to the starting chunk for testing,
// which put a boss fight in front of a player holding nothing but their fists.
export const bosses = {};

// Optional cutscenes keyed by overworld map index. The scene plays once when that map is
// entered, before its location card appears.
export const cutscenes = {
  0: 'intro',
};

// Rings (in tiles) searched outward from a boss's requested tile for a valid placement.
export const bossPlacementSearchRadius = 12;

// BUNKERS — authored underground rooms, keyed by chunk index like `bosses`, entered through a hatch
// on open ground (`placeBunker`, the `bunkerHatchType` interactable: opened by hand, then stepped onto). `offsetX` / `offsetY`
// are tiles from the chunk's spawn, searched outward like a boss's. The room is fixed: `width` x
// `height` including its ring, `northDepth` 1 for a 2-high north wall, no pier layout, no room
// deeper in, in `material`. `lore` pins decor on the north run by column — `{ decor, x }`, a decor
// kind from .claude/tools/art/world/structures/interior-walls's `DECOR`, kept off the exit door's column and the two
// beside it.
//
// A chunk may list several (an array); each is placed in turn, keeping off the hatches before it.
//
export const bunkerHatchType = 'bunker_hatch';

export const bunkers = {
  // Chunk 0 (the start) has none: a bunker beside the spawn is a place to hide in forever.
  // The hidden veteran bunkers (plot: a suburb full of veterans with hidden bunkers), from
  // `bunkerTemplates`. Residential South (7) has two, Pinewood Trail (3) one.
  // Pinewood Trail also hides a survivor's dug cache off the trail (`survivor-cache`, a dirt ladder hole), and
  // the old mine's boarded-up shaft in the trees (`mine`).
  3: [
    { template: 'veteran-dead', name: 'Hidden Bunker', offsetX: 14, offsetY: -10 },
    { template: 'survivor-cache', name: 'Dug Cache', offsetX: -18, offsetY: 6 },
    { template: 'mine', name: 'Old Mine', offsetX: -12, offsetY: -16 },
  ],
  7: [
    { template: 'veteran-pristine', name: 'Hidden Bunker', offsetX: -16, offsetY: 12 },
    { template: 'veteran-raided', name: 'Hidden Bunker', offsetX: 18, offsetY: 14 },
  ],
  // Outskirts East's farm fields: the root cellar.
  1: [{ template: 'root-cellar', name: 'Root Cellar', offsetX: -12, offsetY: 10 }],
  // Southern Fields' farm: the storm cellar.
  // Southern Fields' farm: the storm cellar; out in the swamp grass, a survivor's dug cache.
  6: [
    { template: 'storm-cellar', name: 'Storm Cellar', offsetX: 10, offsetY: 8 },
    { template: 'survivor-cache', name: 'Dug Cache', offsetX: -16, offsetY: -12 },
  ],
  // The sewers (`bunkerTemplates.sewers`): ONE level under downtown, a street manhole into it in Industrial
  // Zone (its owner, the lowest chunk), Factory Grounds and Warehouse District — each a way in and out, so
  // the tunnels join them. Another hatch joins it with `template: 'sewers'` (or `shared: 'sewers'` + `network`).
  2: [{ template: 'sewers', name: 'Sewers', offsetX: 12, offsetY: 6 }],
  5: [{ template: 'sewers', name: 'Sewers', offsetX: -10, offsetY: 10 }],
  8: [{ template: 'sewers', name: 'Sewers', offsetX: -12, offsetY: 8 }],
  // Town Center: an open utility shaft (a grate ladder hole) on a concrete pad or the pavement, into the same
  // sewers. One hatch per chunk into a shared level: its way back up lands at the chunk's first hatch on it.
  // And the desert's cave mouth in the sand beyond the streets (`bunkerTemplates['desert-cave']`).
  4: [
    { template: 'sewers', hatchType: 'ladder_hole_grate', name: 'Sewers', offsetX: 10, offsetY: -8,
      ground: [Material.CONCRETE_FLOOR, Material.METAL_GRATE, Material.SIDEWALK, Material.PAVED_ROAD] },
    { template: 'desert-cave', name: 'Desert Cave', offsetX: -16, offsetY: 14 },
  ],
  // Fort Ridgeway: a vent-shaft housing on the base's open concrete / gravel (`bunkerTemplates['vent-crawl']`), the
  // way into the ventilation crawl network behind the bunker levels.
  10: [{ template: 'vent-crawl', name: 'Ventilation Ducts', offsetX: 14, offsetY: -9 }],
  // Vesper Mine (`.dev/features/MINES-DESIGN.md`): the timber adit, the concrete adit and the caved portal, each a short
  // drift on into the upper galleries (L1); the shaft collar straight into the ore workings (L2), the ground hatch's raise
  // over them — L1 and L3 have their one overworld door on the magazine and the headframe (`CONFIG.buildings`).
  12: [
    { template: 'mines-adit-timber', name: 'Vesper Mine — Timber Adit', offsetX: -20, offsetY: -14 },
    { template: 'mines-adit-concrete', name: 'Vesper Mine — Concrete Adit', offsetX: 20, offsetY: -14 },
    { template: 'mines-adit-caved', name: 'Vesper Mine — Caved Adit', offsetX: 24, offsetY: 12 },
    { template: 'mines-cave-rock', name: 'Vesper Mine — Quarry Cave', offsetX: -2, offsetY: -22 },
    { template: 'mines-collar', name: 'Vesper Mine — Ore Workings', offsetX: -18, offsetY: 14 },
    { template: 'mines-ground-hatch', name: 'Vesper Mine — Prospect Raise', offsetX: 6, offsetY: 20 },
  ],
};

// How far `placeBunker` looks from the requested tile for a hatch on its template's `ground`.
export const bunkerGroundSearchRadius = 30;

// Reusable bunker rooms: a `bunkers` entry naming one with `template` takes its keys, its own on
// top. The veteran bunkers are the smallest an authored room may be (8 x 8 with its ring, a 1-high
// north wall, the exit slot at column 2), one per variant: a pristine prepper stash, a long-dead
// occupant, and one already emptied and raided. `containers` / `containerTypes` tune its room containers
// as an area type's `containers` and a room's `containerTypes` do (the loot tier).
export const bunkerTemplates = {
  'veteran-pristine': {
    material: 'concrete', width: 8, height: 8, northDepth: 0, exitType: 'bunker_ladder',
    lore: [{ decor: 'checklist', x: 4 }, { decor: 'wall_map', x: 6 }],
    // The jackpot: the gun wall and a stocked shelf along the north wall, a made cot, the radio.
    furniture: [
      { sheet: 'bunker-props', object: 'gun-wall', x: 3, y: 1 },
      { sheet: 'bunker-props', object: 'prepper-shelf-stocked', x: 5, y: 1 },
      { sheet: 'bunker-props', object: 'cot-vertical', x: 1, y: 4 },
      { sheet: 'bunker-props', object: 'ham-radio-desk-horizontal', x: 5, y: 6 },
    ],
    // Loot tier: ammo and supply crate stacks crowd out the usual room containers.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.AMMO_CRATE_STACK]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 1.2 } },
  },
  'veteran-dead': {
    material: 'concrete', width: 8, height: 8, northDepth: 0, exitType: 'bunker_ladder',
    lore: [{ decor: 'tally_marks', x: 4 }, { decor: 'last_words', x: 6 }],
    // The occupant on his cot by the east wall, the radio under his last words, a shelf run dry.
    furniture: [
      { sheet: 'bunker-props', object: 'prepper-shelf-sparse', x: 3, y: 1 },
      { sheet: 'bunker-props', object: 'ham-radio-desk-horizontal', x: 5, y: 1 },
      { sheet: 'bunker-props', object: 'cot-skeleton-vertical', x: 6, y: 3 },
    ],
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.SUPPLY_CRATE_STACK]: 0.6 } },
  },
  'veteran-raided': {
    material: 'concrete', width: 8, height: 8, northDepth: 0, exitType: 'bunker_ladder',
    lore: [{ decor: 'bare_outline', x: 4 }, { decor: 'empty_brackets', x: 6 }],
    // Picked clean: a stripped shelf, one pulled over, the cot slashed, its owner in the corner.
    furniture: [
      { sheet: 'bunker-props', object: 'prepper-shelf-empty', x: 3, y: 1 },
      { sheet: 'bunker-props', object: 'skeleton-slumped', x: 6, y: 1 },
      { sheet: 'bunker-props', object: 'cot-bare-vertical', x: 1, y: 4 },
      { sheet: 'bunker-props', object: 'prepper-shelf-toppled-horizontal', x: 4, y: 5 },
    ],
    // Fewer containers, mostly picked-over cardboard.
    containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 2 } },
  },
  // A farm's storm cellar (tornado country): the same bones, hatch-entered. `hatchType` overrides
  // `bunkerHatchType`; `floorSet` lays its floor from `CONFIG.floorSets` as one `floor` zone.
  'storm-cellar': {
    material: 'shored-earth', width: 8, height: 8, northDepth: 0, exitType: 'stairs_up',
    hatchType: 'cellar_hatch', floorSet: 'cellar',
    lore: [{ decor: 'emergency_poster', x: 4 }, { decor: 'shelter_sign', x: 6 }],
    // Sitting out the storm (sheets/cellar-props): benches along the north and both side walls, the
    // lantern between them, the water and the kits by the walls, the radio in the corner; the
    // south-west corner is left for the supplies.
    furniture: [
      { container: ContainerType.FIRST_AID_KIT, sprites: EMERGENCY_KIT_SPRITES, x: 1, y: 1 },
      { sheet: 'cellar-props', object: 'bench-horizontal', x: 3, y: 1 },
      { sheet: 'cellar-props', object: 'water-jug-crate-horizontal', x: 5, y: 1 },
      { sheet: 'cellar-props', object: 'bench-vertical', x: 1, y: 3 },
      { sheet: 'cellar-props', object: 'bench-vertical', x: 6, y: 3 },
      { sheet: 'cellar-props', object: 'battery-lantern', x: 3, y: 4 },
      { sheet: 'cellar-props', object: 'water-jugs', x: 6, y: 5 },
      { sheet: 'cellar-props', object: 'emergency-kit-tote', x: 4, y: 6 },
      { container: ContainerType.FIRST_AID_KIT, sprites: EMERGENCY_KIT_SPRITES, x: 5, y: 6 },
      { sheet: 'cellar-props', object: 'weather-radio-crate', x: 6, y: 6 },
    ],
    // Loot tier: a few supply boxes, mostly cardboard.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 1.5, [ContainerType.SUPPLY_CRATE_STACK]: 0.5 } },
  },
  // The sewers under downtown (`CONFIG.bunkers` 2 / 5 / 8): a street manhole (sheets/manholes) on the road or
  // sidewalk straight into the `networks.sewers` tunnels, the bunker's steel ladder back up. `shared` joins
  // every chunk's manhole into one level (`joinSharedLevels`), each chunk's ladder a way out to it.
  sewers: {
    network: 'sewers', shared: 'sewers', material: 'sewer-brick', exitType: 'bunker_ladder', hatchType: 'manhole',
    ground: [Material.PAVED_ROAD, Material.SIDEWALK], difficulty: 'hostile',
  },
  // The old mine (`CONFIG.bunkers` 3): a boarded-up `mine_adit` shaft on the forest floor straight into the
  // `networks.mine` galleries, the wooden ladder back up.
  mine: {
    network: 'mine', material: 'mine-rock', exitType: 'cellar_ladder', hatchType: 'mine_adit',
    ground: [Material.FOREST_FLOOR, Material.DIRT, Material.ROCK, Material.GRASS], difficulty: 'dangerous',
  },
  // Vesper Mine's ways in (`CONFIG.bunkers` 12, config/mines.mjs). The 2x2 portals (`hatchWidth` 2, mine-entrances atlas)
  // stand on the worked ground, each into an adit of its own (`networks['mines-adit']`) that runs on into the upper
  // galleries; the shaft collar (2x2) drops straight into the ore workings (`shared`: the level's one door in), the ground
  // hatch into its raise (`networks['mines-raise']`) over them. Each climbs out the way it came: a threshold, the mine ladder.
  'mines-adit-timber': {
    network: 'mines-adit', material: 'mine-rock', exitType: 'doorway', hatchType: 'mine_portal_timber', hatchWidth: 2,
    ground: [Material.ROCK, Material.DIRT, Material.GRAVEL, Material.GRASS], difficulty: 'hostile',
  },
  'mines-adit-concrete': {
    network: 'mines-adit', material: 'mine-rock', exitType: 'doorway', hatchType: 'mine_portal_concrete', hatchWidth: 2,
    ground: [Material.ROCK, Material.GRAVEL, Material.DIRT, Material.GRASS], difficulty: 'hostile',
  },
  'mines-adit-caved': {
    network: 'mines-adit', material: 'mine-rock', exitType: 'doorway', hatchType: 'mine_portal_caved', hatchWidth: 2,
    ground: [Material.ROCK, Material.DIRT, Material.GRASS], difficulty: 'hostile',
  },
  // The quarry cave (`cave-entrances` atlas, `cave_mouth_rock`): the same short drift into L1 (`mines-adit`), by a rock-ringed
  // mouth in the colours of the worked cliffs.
  'mines-cave-rock': {
    network: 'mines-adit', material: 'mine-rock', exitType: 'doorway', hatchType: 'cave_mouth_rock', hatchWidth: 2,
    ground: [Material.ROCK, Material.DIRT, Material.GRAVEL, Material.GRASS], difficulty: 'hostile',
  },
  // The desert cave (`cave_mouth_sand`): a sandstone-ringed mouth on the sand, a gallery of its own (`networks.mine`) with a
  // threshold back out. Falls back to any open ground when the overlay shows no sand under the search (sand is the underlay).
  'desert-cave': {
    network: 'mine', material: 'mine-rock', exitType: 'doorway', hatchType: 'cave_mouth_sand', hatchWidth: 2,
    ground: [Material.SAND, Material.GRAVEL, Material.DIRT], difficulty: 'dangerous',
  },
  'mines-collar': {
    network: 'mines-workings', shared: 'mines-workings', material: 'mine-rock', exitType: 'mine_ladder_up', hatchType: 'mine_shaft_collar', hatchWidth: 2,
    ground: [Material.DIRT, Material.GRAVEL, Material.ROCK, Material.GRASS], difficulty: 'hostile',
  },
  'mines-ground-hatch': {
    network: 'mines-raise', material: 'mine-rock', exitType: 'mine_ladder_up', hatchType: 'mine_ground_hatch',
    ground: [Material.GRAVEL, Material.DIRT, Material.GRASS], difficulty: 'hostile',
  },
  // Vesper Mine's rooms off the galleries (`networks['mines-galleries' | 'mines-workings'].rooms`), shored earth behind
  // wooden doors (mine-camp-props / mine-workings-props). The lamp room: the lamp rack and the brass check-tag board with
  // every night-shift tag still hanging, the pine lockers, a triple bunk, lunch pails and the first-aid box.
  'mine-lamp-room': {
    material: 'shored-earth', width: 9, height: 8, northDepth: 0, exitType: 'door', floorSet: 'mines-room',
    lore: [{ decor: 'hard_hat_hooks', x: 4 }, { decor: 'sign_out_board', x: 6 }],
    furniture: [
      { sheet: 'mine-camp-props', object: 'mine-lamp-rack-horizontal', x: 4, y: 1 },
      { sheet: 'mine-camp-props', object: 'mine-check-tag-board', x: 7, y: 1 },
      { sheet: 'mine-camp-props', object: 'mine-lockers-pine', x: 6, y: 3 },
      { sheet: 'mine-camp-props', object: 'mine-bunk-triple-vertical', x: 1, y: 4 },
      { sheet: 'mine-camp-props', object: 'mine-lunch-pails', x: 4, y: 6 },
      { sheet: 'mine-camp-props', object: 'mine-first-aid-box-opened', x: 7, y: 6 },
    ],
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 1, [ContainerType.TOOLBOX]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
  // Amos Rook's office underground: his ransacked desk under the survey map, the shift board, the plan table with the
  // Motherlode circled, the payroll safe (blown) and the cold stove.
  'mine-foreman-office': {
    material: 'shored-earth', width: 9, height: 8, northDepth: 0, exitType: 'door', floorSet: 'mines-room',
    lore: [{ decor: 'wall_map', x: 5 }, { decor: 'tally_marks', x: 7 }],
    furniture: [
      { sheet: 'mine-camp-props', object: 'mine-foreman-desk-ransacked-horizontal', x: 4, y: 1 },
      { sheet: 'mine-camp-props', object: 'mine-shift-board', x: 7, y: 1 },
      { sheet: 'mine-camp-props', object: 'mine-plan-table-askew', x: 4, y: 4 },
      { sheet: 'mine-camp-props', object: 'mine-payroll-safe-blown', x: 1, y: 6 },
      { sheet: 'mine-camp-props', object: 'mine-potbelly-stove-cold', x: 7, y: 5 },
    ],
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.METAL_BOX]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
  // Rook's powder magazine under the hill (`networks['mines-galleries'].rooms`): dynamite crate stacks and kegs on the
  // magazine shelves (one looted), the plunger detonator and its wire, the cap tins, the DANGER sign by the door.
  'mines-magazine-room': {
    material: 'mine-rock', width: 9, height: 8, northDepth: 0, exitType: 'door', floorSet: 'mines-room',
    lore: [{ decor: 'mine_warning_sign', x: 4 }, { decor: 'warning_signs', x: 7 }],
    furniture: [
      { sheet: 'mine-blasting-props', object: 'mine-powder-magazine-shelf-horizontal', x: 5, y: 1 },
      { sheet: 'mine-blasting-props', object: 'mine-dynamite-crate-stack-tall', x: 6, y: 3 },
      { sheet: 'mine-blasting-props', object: 'mine-powder-keg-stack', x: 1, y: 4 },
      { sheet: 'mine-blasting-props', object: 'mine-plunger-detonator', x: 4, y: 4 },
      { sheet: 'mine-blasting-props', object: 'mine-firing-wire-coil', x: 4, y: 6 },
      { sheet: 'mine-blasting-props', object: 'mine-powder-magazine-shelf-looted-horizontal', x: 6, y: 6 },
    ],
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 1.5, [ContainerType.TOOLBOX]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
  // The ore workings' hoist room: the hoist drum and the chain hoist, a windlass over the old winze, the beam pump.
  'mine-hoist-room': {
    material: 'mine-rock', width: 10, height: 8, northDepth: 0, exitType: 'door', floorSet: 'mines-room',
    lore: [{ decor: 'mine_warning_sign', x: 5 }, { decor: 'lantern_hook', x: 8 }],
    furniture: [
      { sheet: 'mine-workings-props', object: 'mine-hoist-drum', x: 5, y: 1 },
      { sheet: 'mine-workings-props', object: 'mine-chain-hoist-tripod', x: 8, y: 1 },
      { sheet: 'mine-workings-props', object: 'mine-windlass-winze', x: 6, y: 4 },
      { sheet: 'mine-workings-props', object: 'mine-beam-pump', x: 1, y: 5 },
      { sheet: 'mine-props', object: 'timber-pile-horizontal', x: 4, y: 6 },
    ],
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.TOOLBOX]: 1.2, [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
  // The mine's powder magazine (`networks.mine.rooms`), behind a wooden door off a gallery: a rock-cut room of
  // old dynamite crates, a picked-over pickaxe rack, a timber pile and the foreman's lantern.
  'mine-powder-magazine': {
    material: 'mine-rock', width: 8, height: 8, northDepth: 0, exitType: 'door', floorSet: 'cellar',
    lore: [{ decor: 'mine_warning_sign', x: 5 }],
    furniture: [
      { sheet: 'mine-props', object: 'dynamite-crate', x: 5, y: 1 },
      { sheet: 'mine-props', object: 'dynamite-crate-opened', x: 6, y: 1 },
      { sheet: 'mine-props', object: 'pickaxe-rack-picked-over-horizontal', x: 5, y: 3 },
      { sheet: 'mine-props', object: 'miner-lantern-post', x: 1, y: 4 },
      { sheet: 'mine-props', object: 'timber-pile-horizontal', x: 4, y: 6 },
      { sheet: 'mine-props', object: 'ore-sacks', x: 6, y: 6 },
    ],
    // Loot tier: the mine company's stores, wooden crates and toolboxes.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 1.5, [ContainerType.TOOLBOX]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
  // The ventilation crawl network (`CONFIG.bunkers` 10): a pried-open vent-shaft housing (sheets/vent-links) straight
  // into the `networks['vent-crawl']` ducts, the steel ladder back up. `shared` so the bunker levels' wall vents join it.
  'vent-crawl': {
    network: 'vent-crawl', shared: 'vent-crawl', material: 'duct-steel', exitType: 'bunker_ladder', hatchType: 'vent_shaft',
    ground: [Material.CONCRETE_FLOOR, Material.GRAVEL], difficulty: 'nightmare',
  },
  // The sewers' drain valve room (`networks.sewers.rooms`), behind a metal door off a tunnel: sewer brick,
  // the city's drain valves and gauges on the north wall, a wrecked sump pump, a pipe stub dripping by the door.
  'storm-drain': {
    material: 'sewer-brick', width: 8, height: 8, northDepth: 0, exitType: 'door',
    lore: [{ decor: 'pipe', x: 5 }, { decor: 'drip_pipe', x: 2 }],
    furniture: [
      { sheet: 'utility-props', object: 'gauge-panel', x: 4, y: 1 },
      { sheet: 'utility-props', object: 'valve-station', x: 6, y: 1 },
      { sheet: 'utility-props', object: 'pump-machinery-wrecked', x: 5, y: 5 },
      { sheet: 'utility-props', object: 'spare-parts-crate-rifled', x: 1, y: 6 },
    ],
    // Loot tier: a few metal boxes and toolboxes left by the city crews.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0 } },
  },
  // The sewers' maintenance room (`networks.sewers` / `networks['sewers-main']` `rooms`), behind a metal door off a
  // tunnel: sewer brick, the crew's steel lockers along the north wall (one open, one looted on the west wall), a
  // valve station and a sluice gate wheel, a gauge panel on the east wall, the dead diesel generator in the corner
  // (`utility-props`, static: no interactable in an authored room), a crate of spare parts.
  'sewer-maintenance': {
    material: 'sewer-brick', width: 9, height: 8, northDepth: 0, exitType: 'door',
    lore: [{ decor: 'hard_hat_hooks', x: 3 }, { decor: 'breaker_panel', x: 6 }],
    furniture: [
      { sheet: 'utility-props', object: 'valve-station', x: 1, y: 1 },
      { sheet: 'sewer-props', object: 'maintenance-locker', x: 4, y: 1 },
      { sheet: 'sewer-props', object: 'maintenance-locker-open', x: 5, y: 1 },
      { sheet: 'sewer-props', object: 'sluice-gate-wheel', x: 7, y: 1 },
      { sheet: 'sewer-props', object: 'maintenance-locker-looted', x: 1, y: 3 },
      { sheet: 'utility-props', object: 'gauge-panel', x: 7, y: 3 },
      { sheet: 'utility-props', object: 'generator-broken', x: 6, y: 5 },
      { sheet: 'utility-props', object: 'spare-parts-crate', x: 1, y: 6 },
    ],
    // Loot tier: the crew's tall steel cabinets, metal boxes and toolboxes.
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_TALL_CABINET]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.TOOLBOX]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0,
      },
    },
  },
  // MULTI-LEVEL levels reached from house kinds (`levels` `template`); each leaves by its link's way back.
  // The church bell tower's platform (`churchInteriors.levels`): a tiny plank deck in the stone belfry,
  // louvred openings in its north wall, the bell hung in its frame in the middle, a coil of bell rope;
  // the ladder hole back down lands on a free floor cell.
  'bell-platform': {
    material: 'stone', width: 7, height: 7, minWidth: 7, northDepth: 0, exitType: 'ladder_hole', floorSet: 'belfry',
    lore: [{ decor: 'belfry_louver', x: 2 }, { decor: 'belfry_louver_broken', x: 4 }],
    furniture: [
      { sheet: 'church-props', object: 'church-bell', x: 2, y: 2 },
      { sheet: 'church-props', object: 'bell-rope-coil', x: 5, y: 1 },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0.5, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
  // The auto shop's service pit (`autoShopInteriors.levels`): a one-wide concrete trench (`minHeight` 3),
  // the steel ladder back up in its north wall, the trouble light, tool strip and oil streaks along it,
  // a drain pan and a work lamp at its ends. A toolbox at most.
  'service-pit': {
    material: 'concrete', width: 8, height: 3, minHeight: 3, northDepth: 0, exitType: 'ladder_up', floorSet: 'service-pit',
    lore: [{ decor: 'pit_lamp', x: 4 }, { decor: 'pit_tool_tray', x: 5 }, { decor: 'oil_streaks', x: 6 }],
    furniture: [
      { sheet: 'level-props', object: 'drain-pan', x: 1, y: 1 },
      { sheet: 'level-props', object: 'trouble-light', x: 6, y: 1 },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.TOOLBOX]: 2, [ContainerType.METAL_BOX]: 0.5, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.WOODEN_CRATE]: 0 } },
  },
  // The concrete ruin's rubble basement (`ruinInteriors.levels`): shelled concrete, the heap of the
  // collapsed floor under the hole it fell through, a fallen slab, dusty wreckage; the ladder back up.
  'rubble-basement': {
    material: 'concrete-shelled', width: 9, height: 8, northDepth: 0, exitType: 'ladder_up', floorSet: 'ruin-basement',
    lore: [{ decor: 'pipe_snapped', x: 4 }, { decor: 'wall_breach_rubble', x: 6 }],
    furniture: [
      { sheet: 'level-props', object: 'collapse-debris-cone', x: 4, y: 3 },
      { sheet: 'level-props', object: 'collapse-debris-cone-small', x: 2, y: 5 },
      { sheet: 'ruin-props', object: 'rubble-pile-small', x: 7, y: 1 },
      { sheet: 'ruin-props', object: 'concrete-slab-fallen-horizontal', x: 5, y: 6 },
      { sheet: 'ruin-props', object: 'chair-dusty', x: 1, y: 3 },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0.5,
        [ContainerType.AMMO_CRATE_STACK]: 0.15, [ContainerType.WOODEN_BARREL]: 0,
      },
    },
  },
  // A farm's root cellar (also the cabin cellar): the storm cellar's bones and hatch, lined with food stores.
  'root-cellar': {
    material: 'shored-earth', width: 8, height: 8, northDepth: 0, exitType: 'stairs_up',
    hatchType: 'cellar_hatch', floorSet: 'cellar',
    lore: [{ decor: 'root_tendrils', x: 4 }, { decor: 'root_tendrils_hanging', x: 6 }],
    // The food stash (sheets/cellar-props): preserve-jar shelves along the north and both side walls,
    // a potato crate by the ladder, the cider barrel in the north-east corner, the herb rack standing
    // free in the middle; the south wall is left for the containers.
    furniture: [
      { sheet: 'cellar-props', object: 'potato-crate', x: 1, y: 1 },
      { sheet: 'cellar-props', object: 'preserve-shelf-full', x: 3, y: 1 },
      { sheet: 'cellar-props', object: 'cider-barrel-crock-horizontal', x: 5, y: 1 },
      { sheet: 'cellar-props', object: 'preserve-shelf-vertical', x: 1, y: 3 },
      { sheet: 'cellar-props', object: 'herb-drying-rack-horizontal', x: 3, y: 3 },
      { sheet: 'cellar-props', object: 'preserve-shelf-vertical', x: 6, y: 3 },
    ],
    // Loot tier: farm food stores, cardboard and wooden crates, no metal.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_CRATE]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
  // A survivor's hidden cache (`CONFIG.bunkers` 3 / 6): a dirt ladder hole in the woods or the swamp grass down
  // into a 5 x 5 dug pit, shored earth, the ladder back up. Someone holed up here: scrawled notes and tally
  // marks on the lagging, a sleeping bag and the lantern by it, water and a kit in the corners.
  'survivor-cache': {
    material: 'shored-earth', width: 7, height: 7, minWidth: 7, northDepth: 0, exitType: 'ladder_up',
    hatchType: 'ladder_hole_dirt', floorSet: 'cellar',
    lore: [{ decor: 'scrawled_notes', x: 3 }, { decor: 'tally_marks', x: 5 }],
    furniture: [
      { container: ContainerType.FIRST_AID_KIT, sprites: EMERGENCY_KIT_SPRITES, x: 5, y: 1 },
      { sheet: 'cellar-props', object: 'battery-lantern', x: 4, y: 3 },
      { sheet: 'bunker-props', object: 'sleeping-bag-vertical', x: 5, y: 3 },
      { sheet: 'cellar-props', object: 'water-jugs', x: 1, y: 5 },
    ],
    // Loot tier: a scavenger's stash, supply crates and cardboard, no metal.
    containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.SUPPLY_CRATE_STACK]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_CRATE]: 0, [ContainerType.METAL_BARREL]: 0 } },
  },
};
