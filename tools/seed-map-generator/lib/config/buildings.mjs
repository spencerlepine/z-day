// `CONFIG.buildings`, `CONFIG.wallMaterials`, `CONFIG.wallCompounds` — the overworld buildings and walls.

// Buildings — square shells stamped from the `building-and-door` nine-slice.
//
// Square and at least 3×3 because that is the smallest footprint the nine-slice can
// draw: every cell of a 3×3 is a corner or an edge, and anything larger just repeats
// the middle row and column. There are no interiors yet, so the roof fill is solid
// and a door is decoration — the tile that marks where an entrance will go.
// How many a chunk gets, and how many storeys, is its area type's (`areaTypes[area].structures`).
export const buildings = {
  size: { min: 3, max: 7 },
  // Free tiles kept around a building, so two never share a wall and the player can
  // always walk round one.
  spacing: 2,
  doorChance: 0.65,
  // Street lots (`rooms[].lots`, `streetSpots`): how many rows past its `spacing` ring a building's road may run.
  streetReach: 2,
  // Yard walls paired with a building (`pairCompoundWalls`): a compound whose courtyard holds a sheet building
  // of one of these sheets rolls its wall from that entry (`structures.walls`' shape; absent `damage` /
  // `overgrown` are the chunk's) instead of the chunk's. `rooms[].yardWalls` (one entry) overrides it per chunk.
  // From the Walls table in .dev/features/FEATURE-OUTDOOR-BUILDINGS.md.
  yardWalls: {
    'buildings-cabins': { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.5 },
    'buildings-ranger': { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.5 },
    'buildings-outhouses': { materials: { stone: 2, hedge: 1 }, damage: 'partial', overgrown: 0.5 },
    'buildings-shanties': { materials: { concrete: 1, brick: 1 }, damage: 'heavy' },
    'buildings-homes': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
    'buildings-homes-2': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
    'buildings-garages': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
    'buildings-sheds': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.3 },
    'buildings-trailers': { materials: { hedge: 1, concrete: 1 }, damage: 'partial' },
    'buildings-churches': { materials: { stone: 3, brick: 1 }, damage: 'partial', overgrown: 0.5 },
    'buildings-mausoleums': { materials: { stone: 3, brick: 1 }, damage: 'partial', overgrown: 0.5 },
    'buildings-haunted-church': { materials: { stone: 1 }, damage: 'partial', overgrown: 0.7 },
    'buildings-mines': { materials: { stone: 2, concrete: 1 }, damage: 'heavy', overgrown: 0.2 },
    'buildings-shops': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
    'buildings-diners': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
    'buildings-motels': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
    'buildings-motel-offices': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
    'buildings-gunshops': { materials: { brick: 2, concrete: 1 }, damage: 'partial' },
    'buildings-police': { materials: { brick: 1, concrete: 2 }, damage: 'partial' },
    'buildings-firestations': { materials: { brick: 1, concrete: 2 }, damage: 'partial' },
    'buildings-clinics': { materials: { brick: 1, concrete: 2 }, damage: 'partial' },
    'buildings-gas': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-gas-canopies': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-kiosks': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-concrete': { materials: { concrete: 3, brick: 1 }, damage: 'heavy' },
    'buildings-warehouses': { materials: { concrete: 3, brick: 1 }, damage: 'heavy', overgrown: 0.05 },
    'buildings-autoshops': { materials: { concrete: 3, brick: 1 }, damage: 'heavy', overgrown: 0.05 },
    'buildings-pumphouses': { materials: { concrete: 3, brick: 1 }, damage: 'heavy', overgrown: 0.05 },
    'buildings-barns': { materials: { stone: 2, hedge: 2 }, damage: 'partial', overgrown: 0.4 },
    'buildings-greenhouses': { materials: { stone: 2, hedge: 2 }, damage: 'partial', overgrown: 0.4 },
    'buildings-silos': { materials: { stone: 2, hedge: 2 }, damage: 'partial', overgrown: 0.4 },
    'buildings-boathouses': { materials: { stone: 1, hedge: 1 }, damage: 'heavy', overgrown: 0.6 },
    // Military: concrete only.
    'buildings-bunkers': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-blast-bunkers': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-quonsets': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-barracks': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-radio': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-motorpools': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-guardshacks': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-lab': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-vents': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-airport': { materials: { concrete: 2, brick: 1 }, damage: 'partial' },
    'buildings-airfield': { materials: { concrete: 1 }, damage: 'heavy' },
    'buildings-botanical': { materials: { hedge: 2, brick: 1 }, damage: 'partial', overgrown: 0.5 },
    'buildings-city-grocery': { materials: { concrete: 2, brick: 1 }, damage: 'heavy' },
    'buildings-city-blocks': { materials: { brick: 2, concrete: 1 }, damage: 'heavy' },
  },
  // Sheet buildings: whole building sprites from tools/outdoor-building-generator, placed where an
  // area type's `structures.art` rolls the sheet (`placeSheetBuilding`). Per sheet, weights of the
  // variant's model, facing, height and condition (`<model>-<facing>-h<height>-<condition>` in the sheet
  // JSON). Only a south facing has a door; the turned ones are facades.
  // Opt-in layer conditions (`fortified-1/-2` survivors / overrun, `mossy-1/-2` north-side
  // roof moss) are rolled like any other; a sheet too full for them names its overflow sheet in `layers`.
  sheets: {
    'buildings-cabins': {
      models: { 'cabins-cabin': 3, 'cabins-cabin-shed': 2 },
      // Per model `interiorKind`: the two-box cabin's door leads into the cabin with its side shed.
      interiorKinds: { 'cabins-cabin-shed': 'cabin-shed' },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 3, 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3, 'mossy-1': 1, 'mossy-2': 0.5 },
      // An outhouse beside the cabin (`companions`: sheet -> chance, placed `spacing` off its side or back).
      companions: { 'buildings-outhouses': 0.6, 'buildings-sheds': 0.3 },
      // A turned cabin (E / W; its wall is drawn edge-on, so it has no south door) gets this chance of a door in the
      // side wall instead: `side-door-<material>-<shape>-<east|west>` frames (models/side-doors/, the `side-doors` atlas).
      sideDoor: { chance: 0.75, material: 'log-cabin', shapes: { bevel: 1, canopy: 1 } },
    },
    // Survivor scrap shanties (3x2 h1, plywood / corrugated / tarp): forest clearings, now and then Residential South.
    // TODO(swamp): add to Southern Fields' `rooms[].art`.
    'buildings-shanties': {
      models: { 'shanties-shanty-ply': 1, 'shanties-shanty-tarp': 1 },
      // Both models' doors lead into the one cramped shanty room (`CONFIG.shantyInteriors`).
      interiorKind: 'shanty',
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
    },
    // '90s single-wide trailers (6x2 h1, enterable from the south): off-white brown band, off-white blue band,
    // faded tan with a rusted roof; and one tipped over onto its front (6x1 h2 facade, door: null). Residential
    // South and forest edges (`art`). Standing ones are h1 only, the tipped one h2 only: a missing combination
    // re-rolls, so it turns up ~1 in 7. And Residential South's `trailer-park` district (`CONFIG.districts`).
    'buildings-trailers': {
      models: { 'trailers-trailer-cream': 2, 'trailers-trailer-white': 2, 'trailers-trailer-rusted': 2, 'trailers-trailer-tipped': 2 },
      interiorKind: 'trailer',
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 2, 2: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
    },
    // Ranger station (tan boards, tin gable) and hunting cabin (brown boards, shake gable), 4x3 h2: Pinewood
    // Trail's lot beside the clearing (FOREST_PATH `trail.lot`), so south facing only (the lot fits a 4x6 sprite).
    'buildings-ranger': {
      models: { 'ranger-station': 1, 'ranger-hunting-cabin': 1 },
      // Both models' doors lead into the ranger station suite (`CONFIG.rangerInteriors`).
      interiorKind: 'ranger-station',
      facings: { S: 1 },
      heights: { 2: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
    },
    // Outhouses (1x1 facades): only ever a companion of a cabin or a barn.
    'buildings-outhouses': {
      models: { 'outhouses-outhouse-tin': 2, 'outhouses-outhouse-rust': 2, 'outhouses-outhouse-tar': 1 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
    },
    // Red farm barns: small gambrel, medium gambrel, medium arched (Southern Fields).
    'buildings-barns': {
      models: { 'barns-barn-small': 3, 'barns-barn-medium': 2, 'barns-barn-arched': 2 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 2: 1, 3: 1 },   // small is h2 only, medium / arched h3 only: placeSheetBuilding re-rolls a missing variant
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
      companions: { 'buildings-outhouses': 0.4, 'buildings-sheds': 0.5, 'buildings-silos': 0.5 },
      // Every model's door leads into the stall-row barn (`CONFIG.barnInteriors`).
      interiorKind: 'barn',
      // A turned barn's side wall has a door (see the cabins'): the barn-red set, a canopy over it more often than not.
      sideDoor: { chance: 1, material: 'barn-red', shapes: { bevel: 1, canopy: 2 } },
    },
    // Farm silos (2x2 h3 facades, round: S only): galvanized grain bin, concrete-stave silo, wooden water tank
    // on a pump house. A companion of a barn, and the `farmstead` district (`CONFIG.districts`).
    'buildings-silos': {
      models: { 'silos-silo-bin': 2, 'silos-silo-stave': 1, 'silos-water-tank': 1 },
      facings: { S: 1 },
      heights: { 3: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2 },
    },
    // Abandoned boathouses (4x3 h1, enterable from the land end): rusted tin gable, silvered-plank shake gable,
    // rusted tin lean-to; the boat bay is on the north (water) end. `anchor: 'water-north'`: stood on the shore
    // with the water directly north of the footprint, under its roof rows (`shoreSpots`), so S facing only; with
    // no shore in the chunk it is not placed at all. Southern Fields' ponds, The Dead Zone's river (`rooms[].art`).
    'buildings-boathouses': {
      models: { 'boathouses-boathouse-tin': 2, 'boathouses-boathouse-shake': 2, 'boathouses-boathouse-leanto': 1 },
      // Every model's door leads into the boathouse with its wet slip (`CONFIG.boathouseInteriors`).
      interiorKind: 'boathouse',
      anchor: 'water-north',
      facings: { S: 1 },
      heights: { 1: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
    },
    // Farm greenhouses (4x3 h1, enterable from the south): white-framed glass gable, polycarbonate hoop house
    // (Southern Fields). No burnt variant: `damaged` is the shattered-glass one.
    'buildings-greenhouses': {
      models: { 'greenhouses-greenhouse-glass': 1, 'greenhouses-greenhouse-poly': 1 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 2, collapsed: 1 },
      // Both models' doors lead into the planter-row greenhouse (`CONFIG.greenhouseInteriors`).
      interiorKind: 'greenhouse',
    },
    // Suburban homes, split over two sheets by shape: box + L, then T + house-with-garage.
    'buildings-homes': {
      models: { 'homes-box-cream': 2, 'homes-box-grey': 2, 'homes-box-green': 2, 'homes-l-cream': 1, 'homes-l-grey': 1, 'homes-l-green': 1 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1, 2: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, burnt: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
      // The layer variants (fortified) are packed into an overflow sheet, `layers` (placeSheetBuilding).
      layers: 'buildings-homes-layers',
      companions: { 'buildings-sheds': 0.3 },   // a backyard shed beside or behind the house
      // The h2 (two-storey) variants' doors lead into the two-story house (`CONFIG.house2StoryInteriors`).
      heightKinds: { 2: 'house-2story' },
    },
    'buildings-homes-2': {
      models: { 'homes-t-cream': 1, 'homes-t-grey': 1, 'homes-t-green': 1, 'homes-garage-cream': 1, 'homes-garage-grey': 1, 'homes-garage-green': 1 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1, 2: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, burnt: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
      // The layer variants (fortified) are packed into an overflow sheet, `layers` (placeSheetBuilding).
      layers: 'buildings-homes-2-layers',
      companions: { 'buildings-sheds': 0.3 },   // a backyard shed beside or behind the house
      // The h2 (two-storey) variants' doors lead into the two-story house (`CONFIG.house2StoryInteriors`).
      heightKinds: { 2: 'house-2story' },
    },
    // Detached garages, 1-car 3x3 and 2-car 5x3 (Residential South, rarer than homes). Roll-up door down =
    // facade (no door); `*-open-*` = the door run up, enterable. TODO: stand them beside a home (a
    // `companions` roll drops the companion's door, so an open garage would lose its interactable).
    'buildings-garages': {
      models: {
        'garages-1car-cream': 2, 'garages-1car-grey': 2, 'garages-1car-green': 2, 'garages-1car-tin': 1, 'garages-1car-open-grey': 2,
        'garages-2car-cream': 1, 'garages-2car-grey': 1, 'garages-2car-green': 1, 'garages-2car-open-cream': 1,
      },
      interiorKind: 'garage',
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, burnt: 1 },
    },
    // Sheds (2x2 h1 facades, door art only): wooden (plank, cream, grey gambrel, green), urban (cinder block
    // flat tar, galvanized steel) and an abandoned rusted lean-to. Residential South `rooms[].art`, and a
    // companion of homes, cabins (woods) and barns (farm).
    'buildings-sheds': {
      models: {
        'sheds-wood-plank': 2, 'sheds-wood-cream': 2, 'sheds-wood-grey': 2, 'sheds-wood-green': 2,
        'sheds-urban-cinder': 1, 'sheds-urban-metal': 2, 'sheds-abandoned-rust': 2,
      },
      facings: { S: 2, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'mossy-1': 1, 'mossy-2': 0.5 },
    },
    // War-torn concrete (The Dead Zone, Outskirts East, Factory Grounds): standing blocks (h2-h3, all six
    // conditions, enterable from the south), shelled ruins (h2-h3, intact / burnt, facades) and leftover
    // foundations (h1, S, intact / abandoned, a walk-in slab). Missing combinations re-roll, so the
    // foundations' weight makes up for their single facing and height.
    // Steel warehouses (6x4 h2: galvanized, two-bay blue, barrel-roof tan, green hall + block office) and a
    // small rusted steel garage (4x3 h2), enterable from the south by the person / office door (roll-ups are art).
    // Industrial Zone, Warehouse District, Factory Grounds `rooms[].art`.
    'buildings-warehouses': {
      models: {
        'warehouses-galv': 2, 'warehouses-blue': 2, 'warehouses-barrel-tan': 2, 'warehouses-green-office': 2, 'warehouses-garage-rust': 2,
      },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      companions: { 'buildings-pumphouses': 0.3 },   // a pump house / substation beside the warehouse
      // The doors lead into a warehouse (`CONFIG.warehouseInteriors`); the small rusted garage into a garage, the
      // blue two-bay hall into a factory floor (`CONFIG.factoryInteriors`).
      interiorKind: 'warehouse',
      interiorKinds: { 'warehouses-garage-rust': 'garage', 'warehouses-blue': 'factory' },
    },
    'buildings-concrete': {
      models: {
        'concrete-small-block': 3, 'concrete-medium-block': 3,
        'concrete-small-shelled': 2, 'concrete-small-gutted': 2, 'concrete-medium-shelled': 2, 'concrete-medium-blown': 2, 'concrete-medium-stub': 2,
        'concrete-foundation': 8, 'concrete-foundation-small': 8,
      },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1, 2: 2, 3: 2 },
      conditions: { intact: 3, 'abandoned-1': 2, 'abandoned-2': 1, damaged: 1, burnt: 2, collapsed: 1 },
      // The two standing blocks' doors lead into a shelled-out ruin (`CONFIG.ruinInteriors`); the shells are facades.
      interiorKind: 'ruin',
    },
    // Small-town Gothic Revival chapels (5x6 h2 nave, h3 corner bell tower with a spire, enterable by the nave's front
    // door): white clapboard, fieldstone, red brick, and a shelled fieldstone one with its spire snapped off (no
    // intact variant: re-rolls). Residential South `rooms[].art`; `perChunk: 1` caps it at one per chunk
    // (placeBuildings re-rolls the art). TODO: stand it on the chunk's edge.
    'buildings-churches': {
      models: { 'churches-chapel-white': 2, 'churches-chapel-stone': 1, 'churches-chapel-brick': 2, 'churches-chapel-ruined': 1 },
      perChunk: 1,
      interiorKind: 'church',
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 2: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      companions: { 'buildings-mausoleums': 0.8 },   // a family mausoleum in the churchyard, beside or behind it
    },
    // Gothic family mausoleums (3x3 h1-h2): granite front gable, fieldstone hip, flat limestone (sealed facades) and the
    // granite one with its bronze door standing open (enterable from the south). Only ever a companion of a church.
    // And the `cemetery` district (`CONFIG.districts`). The open door leads into the one-room crypt (`CONFIG.mausoleumInteriors`).
    'buildings-mausoleums': {
      models: { 'mausoleums-granite': 3, 'mausoleums-fieldstone': 2, 'mausoleums-flat': 2, 'mausoleums-open': 2 },
      interiorKind: 'mausoleum',
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 2, 2: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, collapsed: 1 },
    },
    // The one haunted gothic church (9x7 h2: charcoal stone, black slate, a tall spire tower, an octagonal turret, two
    // gables, a hedge and a spiked iron gate in its front yard; the three yard cells before the door are walkable):
    // a single authored look (two lit windows, boarded and broken ones, roof moss, a hole through the hall roof), so
    // one model, one condition, S facing only. One per world: the Haunted Graveyard's `rooms[].landmarks`.
    // Its door leads into the haunted church's ground floor, a COMPLEX network (`CONFIG.networks['haunted-church']`).
    'buildings-haunted-church': {
      models: { 'churches-haunted-gothic': 1 },
      interiorNetwork: 'haunted-church',
      perChunk: 1,
      facings: { S: 1 },
      heights: { 2: 1 },
      conditions: { intact: 1 },
    },
    // Vesper Mine's surface plant (`.dev/features/MINES-DESIGN.md`): the office row rolled by `art` — the plank office,
    // the fieldstone assay shed, the corrugated hoist house, the long change house (each into its own `mine-*` house kind,
    // config/interiors/mines.mjs) and the ore bin / tipple (a facade). The headframe and the powder magazine are the
    // room's `landmarks` (`{ sheet, models }`), their doors straight into a mine level (`interiorNetworks`, `shared` with
    // the portals and hatches of `CONFIG.bunkers` 12): the headframe's cage down to the flooded deep (L3), the magazine
    // into the upper galleries (L1).
    'buildings-mines': {
      models: { 'mines-office': 2, 'mines-assay-shed': 1.5, 'mines-hoist-house': 1.5, 'mines-change-house': 1.5, 'mines-ore-bin': 1.5 },
      interiorKinds: { 'mines-office': 'mine-office', 'mines-assay-shed': 'mine-assay', 'mines-hoist-house': 'mine-hoist', 'mines-change-house': 'mine-change' },
      interiorNetworks: {
        'mines-headframe-timber': { network: 'mines-flooded', shared: 'mines-flooded', exitType: 'mine_cage_gate', name: 'Flooded Deep' },
        'mines-headframe-steel': { network: 'mines-flooded', shared: 'mines-flooded', exitType: 'mine_cage_gate', name: 'Flooded Deep' },
        'mines-powder-magazine': { network: 'mines-galleries', shared: 'mines-galleries', exitType: 'door', name: 'Upper Galleries' },
      },
      facings: { S: 6, E: 1, W: 1 },
      heights: { 1: 3, 2: 1, 3: 1 },
      conditions: { intact: 0.5, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1.5, burnt: 0.4, collapsed: 0.6, 'mossy-1': 0.5, 'mossy-2': 0.3, 'fortified-2': 0.3 },
    },
    // Hollis County Airport's civil side (`.dev/features/AIRPORT-AIRFIELD-DESIGN.md`): the terminal (13x6 h2: glass
    // barrel-vault hall, vestibule door, baggage wing, glazed rotunda) and the control tower (5x5: concrete shaft, glass
    // cab) are the room's `landmarks`; `art` rolls only the curbside canopy (8x2 facade). S only, so the landmarks'
    // doors are real. The terminal leads into the check-in / security / lounge / baggage hall, the tower into its ops
    // room and up the stairs to the cab (config/interiors/airport.mjs).
    'buildings-airport': {
      models: { 'airport-curb-canopy': 1 },
      interiorKinds: { 'airport-terminal': 'airport-terminal', 'airport-control-tower': 'airport-tower' },
      facings: { S: 1 },
      heights: { 1: 1, 2: 1 },
      conditions: { intact: 0.5, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1.5, burnt: 0.6, collapsed: 0.5 },
    },
    // The military airfield: the barrel-vault maintenance hangar (10x7 h2, a `landmark`), the camouflaged arch hangar
    // (8x8 h3) and the hardened aircraft shelter (9x8 h2) rolled by `art`, and the MP gatehouse (7x3, a `landmark`)
    // stood by the way in (`anchors`: by the north trail to Fort Ridgeway). Each into its own house kind.
    'buildings-airfield': {
      models: { 'airport-hangar-arch': 2, 'airport-hardened-shelter': 1.5, 'airport-hangar-barrel': 0.5 },
      interiorKinds: {
        'airport-hangar-barrel': 'airport-hangar', 'airport-hangar-arch': 'airport-hangar', 'airport-hardened-shelter': 'airport-shelter',
        'airport-gatehouse': 'airport-gatehouse',
      },
      anchors: { 'airport-gatehouse': 'opening' },
      facings: { S: 1 },
      heights: { 1: 1, 2: 1, 3: 1 },
      conditions: { intact: 0.5, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1.5, burnt: 0.6, collapsed: 0.5 },
    },
    // Hollis Conservatory Gardens (`.dev/features/BOTANICAL-GARDEN-DESIGN.md`): the palm house (13x5, domed rotunda
    // between two glass wings), the curvilinear range (7x4) and the bandstand (4x4 h2 facade) are the `botanical-garden`
    // district's (per-entry `models`), the ticket kiosk (2x2 facade) a landmark stood by the way in (`anchors`); `art`
    // rolls the long greenhouse, the potting shed and now and then a second range outside its fence. S only, so every
    // door is real. Each glasshouse into its own house kind (config/interiors/botanical.mjs), named (`interiorNames`).
    'buildings-botanical': {
      models: { 'botanical-long-greenhouse': 2, 'botanical-potting-shed': 0.5, 'botanical-curved-range': 0.4 },
      interiorKinds: {
        'botanical-palm-house': 'botanical-palm-house', 'botanical-curved-range': 'botanical-glasshouse',
        'botanical-long-greenhouse': 'botanical-glasshouse', 'botanical-potting-shed': 'botanical-potting-shed',
      },
      interiorNames: {
        'botanical-palm-house': 'Palm House', 'botanical-curved-range': 'Curvilinear Range',
        'botanical-long-greenhouse': 'Long Greenhouse', 'botanical-potting-shed': 'Potting Shed',
      },
      anchors: { 'botanical-ticket-kiosk': 'opening' },
      facings: { S: 1 },
      heights: { 1: 1, 2: 1 },
      conditions: { intact: 0.4, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1.5, burnt: 0.3, collapsed: 0.5 },
    },
    // Hollis Old City (`.dev/features/ABANDONED-CITY-DESIGN.md`): Hollis Food King (13x7 h2: glass sales wings behind the
    // sign tower, the loading-dock wing east), the anchor of the `city-market` district's fenced parking lot. S only, so
    // its door is real; into the supermarket (config/interiors/city.mjs), named (`interiorNames`).
    'buildings-city-grocery': {
      models: { 'city-supermarket': 1 },
      interiorKinds: { 'city-supermarket': 'city-supermarket' },
      interiorNames: { 'city-supermarket': 'Hollis Food King' },
      perChunk: 1,
      facings: { S: 1 },
      heights: { 2: 1 },
      conditions: { intact: 0.3, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1.5, burnt: 0.5, collapsed: 0.3 },
    },
    // The city's blocks: walk-up apartments (6x4 h4, + a shelled twin), the corner shop (5x5 h2 turret), the bank (6x4
    // h2 portico), the office tower stub (6x6 h5) and the parking garage (7x5 h3, a facade): the `city-avenue` district's
    // (per-entry `models`) and `art` round it (turned facings are facades). Walk-ups into a flat (`house`), the shelled
    // one into a ruin, the corner shop into a storefront, the office stub into the storefront's office (`city-office`).
    // The bank's door is art only (`facades`): its portico steps under the door are solid in every variant.
    'buildings-city-blocks': {
      models: { 'city-apartments': 2, 'city-apartments-shelled': 1.5, 'city-corner-shop': 1, 'city-bank': 0.5, 'city-office-stub': 0.6, 'city-parking-garage': 0.8 },
      interiorKinds: { 'city-apartments': 'house', 'city-apartments-shelled': 'ruin', 'city-corner-shop': 'storefront', 'city-office-stub': 'city-office' },
      interiorNames: { 'city-apartments': 'Walk-up Apartments', 'city-apartments-shelled': 'Shelled Walk-up', 'city-corner-shop': 'Corner Shop', 'city-office-stub': 'Office Tower' },
      facades: ['city-bank'],
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 2: 1, 3: 1, 4: 1, 5: 1 },
      conditions: { intact: 0.3, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1.5, burnt: 1, collapsed: 0.6 },
    },
    // WKZD 1340 AM (`.dev/features/RADIO-BROADCAST-DESIGN.md`): the art-deco transmitter hall (9x5, its fin tower and
    // spire mast making a 9x13 sprite, so it stands across the back of the `broadcast-station` yard where its crown rows
    // overhang only the fence), the streamline studio wing (7x4), the generator shed (3x2) and the helix house (2x2) at a
    // tower's foot — all the district's (per-entry `models`). S only, so every door is real; the hall, the studio and the
    // shed into their own house kinds (config/interiors/broadcast.mjs), named (`interiorNames`). The helix house is too
    // small for a room: its door is art only (`facades`).
    'buildings-broadcast': {
      models: { 'broadcast-generator-shed': 1 },
      interiorKinds: {
        'broadcast-transmitter-hall': 'broadcast-transmitter-hall', 'broadcast-studio': 'broadcast-studio',
        'broadcast-generator-shed': 'broadcast-generator-shed',
      },
      interiorNames: {
        'broadcast-transmitter-hall': 'Transmitter Hall', 'broadcast-studio': 'Studio A', 'broadcast-generator-shed': 'Generator Shed',
      },
      facades: ['broadcast-helix-house'],
      facings: { S: 1 },
      heights: { 1: 1, 2: 1 },
      conditions: { intact: 0.4, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1.2, burnt: 0.5 },
    },
    // Cold War concrete pillboxes (3x3) and bunkers (5x3), h1 facades with firing slits, no doors: standing
    // (intact / abandoned / damaged / burnt) and blasted by `ruin_edge` (intact / abandoned-1 / burnt; missing
    // combinations re-roll). The checkpoint chunks (Outskirts East, Factory Grounds, The Dead Zone) via
    // `rooms[].art`, and the `military-base` district (`CONFIG.districts`).
    'buildings-bunkers': {
      models: { 'bunkers-pillbox-small': 3, 'bunkers-bunker-medium': 3, 'bunkers-pillbox-small-blasted': 2, 'bunkers-bunker-medium-blasted': 2 },
      facings: { S: 3, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 1, damaged: 1, burnt: 1 },
    },
    // The one enterable bunker: a Cold War 4x3 h1 concrete entrance bunker, its olive-drab steel blast door (shut in
    // every condition) the only way in. Standing (intact / abandoned / damaged / burnt) and SE end blasted
    // (intact / abandoned-1 / burnt; missing combinations re-roll). S-heavy facings so the door is usually real.
    // The checkpoint chunks (Outskirts East, Factory Grounds, The Dead Zone) via `rooms[].art`; the blast door
    // leads into the armory (`CONFIG.armoryInteriors`).
    'buildings-blast-bunkers': {
      models: { 'blast-bunkers-blast-bunker': 3, 'blast-bunkers-blast-bunker-blasted': 1 },
      facings: { S: 6, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 1, damaged: 1, burnt: 1 },
      interiorKind: 'armory',
    },
    // '90s independent auto repair shops (6x3 h1, enterable from the south by the office door; roll-up bays are art,
    // one run up on a dark, oil-stained bay): white-painted block (2 bays), red brick under a tin lean-to + flat office,
    // blue-grey painted block (1 wide bay). Industrial Zone (warehouses 3 : autoshops 1.5 : template 0.5) and Warehouse
    // District (0.5) `rooms[].art`. The office door leads into an auto repair shop (`CONFIG.autoShopInteriors`).
    'buildings-autoshops': {
      models: { 'autoshops-block-white': 2, 'autoshops-brick-shed': 2, 'autoshops-block-blue': 2 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      interiorKind: 'auto-shop',
    },
    // WWII / Cold War corrugated steel Quonset huts (4x6 h2, the door in the south end wall): galvanized with a
    // plywood end wall, olive-drab with an entry vestibule, rusted with a patched galvanized end (no collapsed:
    // its fallen beams are timber). The checkpoint chunks (Outskirts East, Factory Grounds, The Dead Zone) via
    // `rooms[].art`; doors lead into `quonsetInteriors`; and the `military-base` district.
    'buildings-quonsets': {
      models: { 'quonsets-quonset-galv': 2, 'quonsets-quonset-olive': 2, 'quonsets-quonset-rust': 1 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1 },
      interiorKind: 'quonset',
    },
    // Cold War single-storey Army barracks (8x3 h1, one south entry door over a concrete stoop): white clapboard and
    // olive-drab clapboard under shallow tin gables with a turbine vent row, grey cinder block under a flat tar roof.
    // Outskirts East and The Dead Zone `rooms[].art` 0.5; doors lead into `barracksInteriors`; and the `military-base` district.
    'buildings-barracks': {
      models: { 'barracks-barracks-white': 2, 'barracks-barracks-olive': 2, 'barracks-barracks-block': 1 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-2': 0.3 },
      interiorKind: 'barracks',
      // The flat-roofed cinder-block model stands in for the mess hall (no mess hall building yet).
      interiorKinds: { 'barracks-barracks-block': 'mess-hall' },
    },
    // Cold War comms huts (3x3 h1, the steel door in the south wall): olive-painted cinder block, olive corrugated
    // steel, bare grey block; cables down the front into a junction box, flat tar roof with an antenna mast, a
    // satellite dish, solar panels and a steel water tank (no collapsed: re-rolls). The checkpoint chunks
    // (Outskirts East, The Dead Zone) via `rooms[].art` 0.4, `perChunk: 1`; doors lead into `radioShackInteriors`.
    // And the `military-base` district (`CONFIG.districts`).
    'buildings-radio': {
      models: { 'radio-radio-block': 2, 'radio-radio-steel': 2, 'radio-radio-grey': 1 },
      perChunk: 1,
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, 'fortified-2': 0.3 },
      interiorKind: 'radio-shack',
    },
    // Checkpoint guard shacks (2x2 h1 facades: olive steel booth, cinder-block booth, white plywood booth, each
    // under a slab roof overhanging all round, windows on every side). `anchor: 'opening'`: beside a link's road
    // just inside the playable edge (`openingSpots`), else anywhere. The gate arm is a world object, not placed here.
    'buildings-guardshacks': {
      models: { 'guardshacks-guardshack-steel': 2, 'guardshacks-guardshack-block': 2, 'guardshacks-guardshack-ply': 1 },
      anchor: 'opening',
      perChunk: 2,
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1 },
    },
    // US Army motor pool maintenance sheds (6x4 h2, ribbed steel on a block knee wall, vehicle bays as art, the
    // steel person door south): olive-drab under a galvanized gable (3 bays), galvanized under a low barrel (2 wide
    // bays), olive-drab under a rusted gable (2 open bays) (no collapsed: re-rolls). Outskirts East and The Dead
    // Zone `rooms[].art` 0.5, Factory Grounds 0.3; doors lead into the motor pool garage (`motorPoolInteriors`).
    // And the `military-base` district (`CONFIG.districts`).
    'buildings-motorpools': {
      models: { 'motorpools-olive-gable': 2, 'motorpools-galv-barrel': 2, 'motorpools-olive-rust': 1 },
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1 },
      interiorKind: 'motor-pool',
    },
    // The underground lab's surface head-house (4x4 h2, an unmarked '90s government building: poured concrete, tan
    // precast panels, concrete with an entry vestibule; a steel double door south under a concrete hood). One per
    // world: The Dead Zone's `rooms[].landmarks`, S facing only so the door is real. No collapsed (slab roofs).
    // Its door leads into the lab surface-entrance building (`labEntranceInteriors`), whose vault stair well leads
    // down to the blast-door vestibule (`vestibuleInteriors`); TODO(lab): the vestibule's sealed door to Level 1.
    'buildings-lab': {
      models: { 'labs-lab-concrete': 1, 'labs-lab-panel': 1, 'labs-lab-vestibule': 1 },
      perChunk: 1,
      facings: { S: 1 },
      heights: { 2: 1 },
      conditions: { intact: 1, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 0.5 },
      companions: { 'buildings-vents': 0.9 },   // a ventilation-shaft housing beside or behind the head-house
      interiorKind: 'lab-entrance',
    },
    // Ventilation-shaft housings over the underground lab (2x2 h1 facades, no door): poured concrete with louvred
    // grilles, louvred galvanized steel on a concrete curb, tan precast panels with a steel maintenance door; a flat
    // concrete roof with one big exhaust fan and whirlybirds (no collapsed: re-rolls). A companion of the lab
    // head-house (0.9), and The Dead Zone / Outskirts East `rooms[].art` 0.3.
    'buildings-vents': {
      models: { 'vents-vent-concrete': 2, 'vents-vent-louvred': 2, 'vents-vent-panel': 1 },
      facings: { S: 3, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1 },
    },
    // Sludge-line pump houses and a substation house (3x3 h1, a steel door cell south; E/W/N facades): red brick under a
    // shallow tin gable, cinder block under a flat tar slab (both with the main out of the wall into the ground), poured
    // concrete with a gravel roof and a wide door (no collapsed for the slab roofs: re-rolls). Industrial Zone and
    // Factory Grounds `rooms[].art` 0.5, Southern Fields (swamp edge) 0.3, and a companion of warehouses (0.3); doors
    // lead into `pumpHouseInteriors`.
    'buildings-pumphouses': {
      models: { 'pumphouses-pumphouse-brick': 2, 'pumphouses-pumphouse-block': 2, 'pumphouses-substation-concrete': 1 },
      facings: { S: 3, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 1, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      interiorKind: 'pump-house',
    },
    // '90s main-street storefronts (one base, 8 skins; 4x3 video rental / pawn / liquor / office, 6x3 arcade /
    // laundromat / pharmacy / restaurant), each a 1-storey (`-1`, h1) and a 2-storey (`-2`, h2) model: a missing
    // model + height re-rolls. Enterable by the front door, facing the street (S-heavy). Town Center `rooms[].art`.
    'buildings-shops': {
      models: {
        'shops-video-1': 1, 'shops-video-2': 1, 'shops-pawn-1': 1, 'shops-pawn-2': 1,
        'shops-liquor-1': 1, 'shops-liquor-2': 1, 'shops-office-1': 1, 'shops-office-2': 1,
        'shops-arcade-1': 1, 'shops-arcade-2': 1, 'shops-laundromat-1': 1, 'shops-laundromat-2': 1,
        'shops-pharmacy-1': 1, 'shops-pharmacy-2': 1, 'shops-restaurant-1': 1, 'shops-restaurant-2': 1,
      },
      interiorKind: 'storefront',
      facings: { S: 8, E: 1, W: 1, N: 1 },
      heights: { 1: 1, 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
      // The layer variants (fortified) are packed into an overflow sheet, `layers` (placeSheetBuilding).
      layers: 'buildings-shops-layers',
      // A newsstand / food stand / booth beside the storefront (`buildings-kiosks`).
      companions: { 'buildings-kiosks': 0.3 },
    },
    // '90s sidewalk kiosks (facades, steel booths under a tin lid): a green newsstand with an open front and magazine
    // racks and a white hot-dog / coffee stand under a striped awning (2x1, S / N only: 2x2 sprites), a red ticket
    // booth and a yellow key-cutting booth (1x1, all facings) (no collapsed: re-rolls). A companion of storefronts
    // (0.3, beside the shop), and Town Center `rooms[].art` 0.3 with `anchor: 'opening'`: beside a link's road just
    // inside the playable edge, else anywhere. TODO: no sidewalk / path-edge lots inside a chunk yet.
    'buildings-kiosks': {
      models: { 'kiosks-newsstand-green': 3, 'kiosks-hotdog-white': 2, 'kiosks-ticket-red': 1, 'kiosks-keys-yellow': 1 },
      anchor: 'opening',
      perChunk: 2,
      facings: { S: 6, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1 },
    },
    // '50s stainless diners as they stand in the '90s (6x3 h1, the real door in the south front): a flat-roof roadside
    // diner (red stripe, glass-block door surround), the same with a projecting 2x1 glass-block vestibule (teal), and a
    // barrel-roof railcar diner with a dead-neon sign board on its crown (no collapsed: re-rolls). Town Center
    // `rooms[].art` 0.6, `perChunk: 1`; the door leads into a diner (`CONFIG.dinerInteriors`).
    // TODO: roadside placement along chunk-link roads (no road-edge lots yet).
    'buildings-diners': {
      models: { 'diners-diner-flat': 2, 'diners-diner-vestibule': 2, 'diners-diner-railcar': 2 },
      perChunk: 1,
      facings: { S: 6, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      interiorKind: 'diner',
    },
    // '90s small-town gun shops (4x3 h1, enterable by the barred front door): brown brick with a black steel grille
    // door, white-painted block sporting goods with a green awning, and a red brick one survivors fortified (windows
    // plated with scrap, sandbags on the roof). A high-value loot landmark: Town Center `rooms[].art` 0.5,
    // `perChunk: 1`; the door leads into the gun shop interior (`CONFIG.gunShopInteriors`, the locked back cage).
    'buildings-gunshops': {
      models: { 'gunshops-brick': 2, 'gunshops-sporting': 2, 'gunshops-fortified': 1 },
      perChunk: 1,
      interiorKind: 'gun-shop',
      facings: { S: 8, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-1': 0.5, 'fortified-2': 0.3 },
    },
    // '90s small-town police stations (6x4 h2, enterable by the front door): red brick with a recessed glass entry
    // under a concrete hood and a rooftop flagpole, tan-painted block with an east entry under a canopy on posts, and
    // an older buff-brick one under a shingle mansard. Town Center `rooms[].art` 1 (the 6x4 lot often won't fit),
    // `perChunk: 1`; the door leads into the police station interior (`CONFIG.policeInteriors`).
    // '60s roadside motor court rooms as they stand in the '90s (8x3 h1 room row: five rooms under a covered walkway, the
    // middle room's door the real one, the rest art): cream stucco / turquoise doors, white-painted block / red doors,
    // mint stucco / brown doors. Town Center `rooms[].art` 0.5, `perChunk: 1`; the door leads into a motel room
    // (`CONFIG.motelInteriors`), and the office unit stands beside the row (`companions`). TODO: roadside placement
    // along chunk-link roads (no road-edge lots yet).
    'buildings-motels': {
      models: { 'motels-motel-stucco': 2, 'motels-motel-block': 2, 'motels-motel-mint': 1 },
      perChunk: 1,
      interiorKind: 'motel',
      facings: { S: 6, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      companions: { 'buildings-motel-offices': 0.9 },
    },
    // The motel office unit (3x3 h1, enterable by the glass door): flat tar roof with a satellite dish and a faded red
    // sign board, or a shingle mansard with a blue sign over the door. Only a `companions` entry of `buildings-motels`;
    // its door leads into the motel office (`CONFIG.motelOfficeInteriors`) after the row's door has first call.
    'buildings-motel-offices': {
      models: { 'motels-office-flat': 1, 'motels-office-mansard': 1 },
      interiorKind: 'motel-office',
      facings: { S: 6, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
    },
    'buildings-police': {
      models: { 'police-brick': 2, 'police-block': 2, 'police-mansard': 1 },
      perChunk: 1,
      interiorKind: 'police',
      facings: { S: 8, E: 1, W: 1, N: 1 },
      heights: { 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1, 'fortified-2': 0.3 },
    },
    // '90s small-town fire stations (6x4 h2, enterable by the steel person door; the two roll-up apparatus bays are
    // art): flat-roofed red brick (west bay run up), a gabled two-bay hall with a flat office wing, and brown brick
    // under a black sign board; a civil-defence siren mast on each roof. Town Center `rooms[].art` 0.5, `perChunk: 1`;
    // the door leads into the fire station interior (`CONFIG.fireStationInteriors`).
    'buildings-firestations': {
      models: { 'firestations-brick': 2, 'firestations-gable': 2, 'firestations-brown': 2 },
      perChunk: 1,
      interiorKind: 'fire-station',
      facings: { S: 8, E: 1, W: 1, N: 1 },
      heights: { 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
    },
    // '90s independent roadside gas stations, in two pieces map gen assembles: the pump canopy (6x4 h2 facade, a flat
    // white slab on four white columns, faded red or blue brand stripe, no readable brand; no collapsed: re-rolls) is
    // the anchor, stood beside a link's road (`anchor: 'opening'`), and its kiosk / convenience store (4x3 h1, cream
    // stucco, white block, tan stucco with barred windows) always stands beside or behind it (`companions`), its glass
    // front door enterable into the kiosk interior (`CONFIG.kioskInteriors`). Town Center `rooms[].art` 0.5, `perChunk: 1`.
    // The canopy is solid throughout for now. TODO: walk-under canopy (posts-only collider + slab drawn over entities)
    // needs a sort-only tile collider in the game (any collider marks the cell solid for paths, bullets and sight).
    // Its pumps and price sign are `CONFIG.props` families (`buildings: ['buildings-gas-canopies']`), not placed here.
    'buildings-gas-canopies': {
      models: { 'gas-canopy-red': 1, 'gas-canopy-blue': 1 },
      anchor: 'opening',
      perChunk: 1,
      facings: { S: 4, E: 1, W: 1, N: 1 },
      heights: { 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1 },
      companions: { 'buildings-gas': 1 },
    },
    // The gas station's kiosk: only ever a companion of a pump canopy (above).
    'buildings-gas': {
      models: { 'gas-kiosk-stucco': 2, 'gas-kiosk-block': 2, 'gas-kiosk-tan': 1 },
      interiorKind: 'kiosk',
      facings: { S: 8, E: 1, W: 1, N: 1 },
      heights: { 1: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
    },
    // '90s small-town medical clinics, standing in for the hospital (6x4, h1 / h2 as separate models): tan brick with a
    // red-cross sign board and white panels with a blue "H" board, ribbon windows, the real glass door in a recessed
    // entry bay under a flat canopy. Town Center `rooms[].art` 0.5, `perChunk: 1`; the door leads into the medical
    // clinic (`clinicInteriors`: waiting room, corridor, exam rooms, operating room, pharmacy closet).
    'buildings-clinics': {
      models: { 'clinics-brick-1': 1, 'clinics-brick-2': 1, 'clinics-panel-1': 1, 'clinics-panel-2': 1 },
      perChunk: 1,
      facings: { S: 8, E: 1, W: 1, N: 1 },
      heights: { 1: 1, 2: 1 },
      conditions: { intact: 2, 'abandoned-1': 2, 'abandoned-2': 2, damaged: 1, burnt: 1, collapsed: 1 },
      interiorKind: 'clinic',
    },
  },
};

// Wall materials — the `outdoor-walls-<material>` sheets (tools/outdoor-wall-generator) the
// grayscale `walls` pieces are redrawn in, once a chunk's walls are final (`skinWalls`). The
// autotiler still picks the `walls` piece; this only moves it to the same piece of a material's
// block: firstgid + blockSize * block + (gid - 4181). One material per wall (a compound, or the
// chunk's perimeter ring), from its chunk's `structures.walls`; damage per cell.
//
// Blocks: 0 intact, 1 weathered, 2-4 partly damaged, 5-7 heavily damaged, 8 overgrown, 9 damaged
// and overgrown. A cell is overgrown with its `overgrown` chance (9 if it also rolls damage, else 8);
// otherwise damaged with its level's `damaged` chance (one of `blocks`); otherwise weathered with
// `weathered`, else intact.
export const wallMaterials = {
  seedSalt: 0x3A11,
  blockSize: 16,
  weathered: 0.25,
  overgrownBlocks: { intact: 8, damaged: 9 },
  levels: {
    none: { damaged: 0, blocks: [] },
    partial: { damaged: 0.3, blocks: [2, 3, 4] },
    heavy: { damaged: 0.7, blocks: [2, 3, 4, 5, 6, 7] },
  },
};

// Walled compounds — large rectangular enclosures of the `walls` autotile: a parking
// lot, a yard fenced off in concrete, the alley between two of them.
//
// These replaced the free-floating horizontal wall runs that used to be scattered here.
// A lone straight strand in the middle of a field reads as a generator artefact, because
// nothing in a real town builds a wall that encloses nothing; a wall is only ever there
// to keep something in or out. So the unit of generation is an ENCLOSURE, and every wall
// tile belongs to one.
//
// Rectangles only, and never a circle or a blob — a poured-concrete boundary follows a
// property line. The deviation is a CORNER CUT (`cornerCutChance`), the one irregularity
// that stays rectilinear, and the autotile already has the step pieces to draw it since
// the map perimeter descends in the same staircase.
// How many a chunk gets is its area type's (`areaTypes[area].structures.compounds`).
export const wallCompounds = {
  // Large, so the inside is usable space rather than a box. Squarish: `aspectSkew` is the
  // most either side may deviate from the other, in tiles.
  size: { min: 10, max: 20 },
  aspectSkew: 4,
  // Entrances. Long walls, small openings — so a few short gaps per compound, never one
  // wide enough to read as a missing wall. Kept `cornerClearance` tiles clear of the
  // corners, or the enclosure loses its shape.
  //
  // Weighted rather than a uniform range: one or two ways in is what a yard has, and a
  // third opening starts to read as a wall with pieces missing, so it stays rare.
  gapCounts: [1, 2, 3],
  gapCountWeights: [0.45, 0.45, 0.1],
  gapLength: { min: 2, max: 4 },
  cornerClearance: 3,
  // How much of one corner is squared off, in tiles, when a compound takes the cut.
  cornerCutChance: 0.35,
  cornerCut: { min: 3, max: 6 },
  // Per-corner chance of a shallow staircase instead of a square turn, and how deep it
  // goes. Shallow on purpose — this is a rounded-off corner, not a chamfer.
  cornerRounding: { chance: 0.4, depth: { min: 1, max: 2 } },
  // Free tiles kept around a compound, so two never share a wall — the gap between a
  // pair of them is what makes an alley.
  spacing: 2,
};
