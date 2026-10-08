// House interiors: the FLAT-suite floorplans behind a residential building's door (`CONFIG.houseInteriors`).

import { INDOOR_FACES, INDOOR_PIERS, INDOOR_WALLS } from './tiles.mjs';
import { CONFIG } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';
import { paintZoneFloors } from './floors.mjs';
import { placeZoneFurniture } from './furniture.mjs';
import { rollInfection, infectCorners, infectedMaterial } from './infection.mjs';

/** The zones every house floorplan names. A plan may add `hall`; downstream passes treat it as optional. */
export const HOUSE_ZONES = ['living', 'kitchen', 'bedroom', 'bathroom'];

/** The config block each house kind is rolled from: a trailer is a house with its own floorplans and sets. */
const HOUSE_KINDS = { house: 'houseInteriors', trailer: 'trailerInteriors', cabin: 'cabinInteriors', garage: 'garageInteriors', storefront: 'storefrontInteriors',
  motel: 'motelInteriors', 'motel-office': 'motelOfficeInteriors', 'cabin-shed': 'cabinInteriors', kiosk: 'kioskInteriors',
  farmhouse: 'farmhouseInteriors', 'ranger-station': 'rangerInteriors', shanty: 'shantyInteriors', diner: 'dinerInteriors',
  greenhouse: 'greenhouseInteriors', boathouse: 'boathouseInteriors', 'stilt-shack': 'stiltShackInteriors', church: 'churchInteriors', 'haunted-gallery': 'hauntedRoomInteriors', 'haunted-library': 'hauntedRoomInteriors', 'haunted-parlour': 'hauntedRoomInteriors', 'haunted-dining': 'hauntedRoomInteriors', 'haunted-vestry': 'hauntedVestryInteriors', mausoleum: 'mausoleumInteriors', crypt: 'cryptInteriors', catacomb: 'catacombInteriors', barracks: 'barracksInteriors', 'mess-hall': 'messHallInteriors', 'radio-shack': 'radioShackInteriors', 'pump-house': 'pumpHouseInteriors', quonset: 'quonsetInteriors',
  'gun-shop': 'gunShopInteriors', 'auto-shop': 'autoShopInteriors', 'motor-pool': 'motorPoolInteriors', police: 'policeInteriors', 'evidence-room': 'evidenceRoomInteriors', command: 'commandInteriors',
  barn: 'barnInteriors', 'fire-station': 'fireStationInteriors', warehouse: 'warehouseInteriors', factory: 'factoryInteriors', infirmary: 'infirmaryInteriors', clinic: 'clinicInteriors', morgue: 'morgueInteriors', armory: 'armoryInteriors',
  'lab-entrance': 'labEntranceInteriors', 'house-2story': 'house2StoryInteriors', 'house-upstairs': 'houseUpstairsInteriors',
  'blast-vestibule': 'vestibuleInteriors', 'power-plant': 'powerPlantInteriors',
  'lab-records': 'labRecordsInteriors', 'lab-servers': 'labServersInteriors', 'lab-meeting': 'labMeetingInteriors', 'lab-office': 'labOfficeInteriors',
  'specimen-hall': 'labL3Interiors', vivisection: 'labL3Interiors', 'lab-cold-storage': 'labL3Interiors', 'animal-pens': 'labL3Interiors', 'growing-nursery': 'labL3Interiors',
  'barn-loft': 'barnLoftInteriors', 'control-room': 'controlRoomInteriors', 'fire-dorm': 'fireDormInteriors',
  ruin: 'ruinInteriors', basement: 'basementInteriors',
  'mine-office': 'mineSurfaceInteriors', 'mine-assay': 'mineSurfaceInteriors', 'mine-hoist': 'mineSurfaceInteriors', 'mine-change': 'mineSurfaceInteriors',
  'airport-terminal': 'airportTerminalInteriors', 'airport-tower': 'airportTowerInteriors', 'airport-tower-cab': 'airportTowerCabInteriors',
  'airport-hangar': 'airportHangarInteriors', 'airport-shelter': 'airportHangarInteriors', 'airport-gatehouse': 'airportGatehouseInteriors',
  'botanical-palm-house': 'botanicalPalmHouseInteriors', 'botanical-glasshouse': 'botanicalGlasshouseInteriors', 'botanical-potting-shed': 'botanicalPottingShedInteriors',
  'city-supermarket': 'citySupermarketInteriors', 'city-office': 'cityOfficeInteriors',
  'broadcast-transmitter-hall': 'broadcastTransmitterHallInteriors', 'broadcast-studio': 'broadcastStudioInteriors', 'broadcast-generator-shed': 'broadcastGeneratorShedInteriors' };

/** A rolled house's config block (`CONFIG.houseInteriors`, `CONFIG.trailerInteriors`, `CONFIG.cabinInteriors`). */
export function houseConfig(house) {
  return CONFIG[HOUSE_KINDS[house?.kind ?? 'house']];
}

/** Whether a chunk's building interiors are houses (or trailers, or log cabins). */
export function isHouseChunk(chunkName) {
  return CONFIG.houseInteriors.rooms.includes(chunkName) || CONFIG.trailerInteriors.rooms.includes(chunkName)
    || CONFIG.cabinInteriors.rooms.includes(chunkName) || CONFIG.storefrontInteriors.rooms.includes(chunkName)
    || CONFIG.motelInteriors.rooms.includes(chunkName);
}

/**
 * Which kind of house the room `mapId` in `chunkName` is: a cabin chunk's are all log cabins, else a
 * trailer `CONFIG.trailerInteriors.chance` of the time. `taken` holds the kinds the chunk's other
 * interiors already are: a kind in `CONFIG.interiors.uniquePerMap` is not rolled twice (the roll falls
 * through to the next kind, a second motel office to a motel unit).
 */
export function rollHouseKind(mapId, chunkName, taken = new Set()) {
  if (CONFIG.cabinInteriors.rooms.includes(chunkName)) return 'cabin';
  const free = (kind) => !taken.has(kind) || !CONFIG.interiors.uniquePerMap.includes(kind);
  const motel = CONFIG.motelInteriors;
  if (motel.rooms.includes(chunkName)) {
    const roll = createRng(rngSeed ^ hashString(mapId) ^ motel.seedSalt ^ 0x3E1);
    if (roll() < motel.chance) return roll() < motel.officeChance && free('motel-office') ? 'motel-office' : 'motel';
  }
  const kiosk = CONFIG.kioskInteriors;
  if (kiosk.rooms.includes(chunkName) && free('kiosk') && createRng(rngSeed ^ hashString(mapId) ^ kiosk.seedSalt ^ 0x6A5)() < kiosk.chance) return 'kiosk';
  const diner = CONFIG.dinerInteriors;
  if (diner.rooms.includes(chunkName) && free('diner') && createRng(rngSeed ^ hashString(mapId) ^ diner.seedSalt ^ 0xD1E)() < diner.chance) return 'diner';
  const gunShop = CONFIG.gunShopInteriors;
  if (gunShop.rooms.includes(chunkName) && free('gun-shop') && createRng(rngSeed ^ hashString(mapId) ^ gunShop.seedSalt ^ 0x6A7)() < gunShop.chance) return 'gun-shop';
  if (CONFIG.storefrontInteriors.rooms.includes(chunkName)) return 'storefront';
  const cfg = CONFIG.trailerInteriors;
  if (!cfg.rooms.includes(chunkName)) return 'house';
  if (!CONFIG.houseInteriors.rooms.includes(chunkName)) return 'trailer';
  return createRng(rngSeed ^ hashString(mapId) ^ cfg.seedSalt ^ 0x7A1E)() < cfg.chance ? 'trailer' : 'house';
}

/**
 * Rolls one house for the room `mapId`: a floorplan from `CONFIG.houseInteriors.floorplans`, maybe
 * mirrored east-west, a `skin` (`abandoned | ransacked | boarded`; a trailer's `CONFIG.trailerInteriors.skins`) and a wall material per zone from
 * `walls`. Its own stream, so nothing the shared `rng` draws moves.
 *
 * The result rides on the room spec as `spec.house`, and is the contract the per-zone passes read:
 *
 *   { kind, floorplan, mirrored, skin, width, height, exitX,
 *     zones:    { living: { x, y, w, h }, kitchen, bedroom, bathroom, hall? }   floor rects, ring included
 *     zoneGrid: [zone name | null] per cell (y * width + x) — every floor cell, gaps and pier gaps too
 *     wallMaterials: { <zone>: material }   the `indoor-rooms-<material>` each zone's walls are drawn in
 *     piers, partitions                      the geometry `paintHouseLayout` draws
 *     lore: [{ decor, x }]                   north-run pins from `cfg.lore` (the cabin's fireplace)
 *     containerTypes? }                      the plan's own room-container weights (the cabin shed's toolbox)
 */
export function rollHouse(mapId, kind = 'house', inheritSkin = null) {
  const cfg = CONFIG[HOUSE_KINDS[kind]];
  const roll = createRng(rngSeed ^ hashString(mapId) ^ cfg.seedSalt);
  // A kind sharing a config block may roll its own plans (`kindFloorplans`: the cabin with its side shed).
  const plans = cfg.kindFloorplans?.[kind] ?? cfg.floorplans;
  const plan = plans[Math.floor(roll() * plans.length)];
  const mirrored = roll() < (plan.mirrorChance ?? cfg.mirrorChance);
  const rolledSkin = weightedKey(cfg.skins, Object.keys(cfg.skins), roll());
  // A level up or down may keep its parent's skin (`levels[].inheritSkin`: a ransacked house is ransacked upstairs too).
  const skin = inheritSkin && cfg.skins[inheritSkin] !== undefined ? inheritSkin : rolledSkin;
  const { width, height } = plan;
  const fx = (x) => (mirrored ? width - 1 - x : x);

  const zones = Object.fromEntries(Object.entries(plan.zones)
    .map(([name, r]) => [name, { x: mirrored ? width - r.x - r.w : r.x, y: r.y, w: r.w, h: r.h }]));
  const piers = plan.piers.map((p) => ({ x: fx(p.x), gap: p.gap, ...(p.material ? { material: p.material } : {}) }));
  const partitions = plan.partitions.map((p) => ({
    row: p.row,
    from: mirrored ? (p.from === 'west' ? 'east' : 'west') : p.from,
    to: fx(p.to),
    ...(p.material ? { material: p.material } : {}),
  }));
  // `wallsBySkin[skin][zone]` overrides a zone's `walls` weights for that skin (the burnt ruin's scorched concrete).
  const wallsOf = (z) => cfg.wallsBySkin?.[skin]?.[z] ?? cfg.walls[z];
  const wallMaterials = Object.fromEntries(Object.keys(zones)
    .map((z) => [z, weightedKey(wallsOf(z), Object.keys(wallsOf(z)), roll())]));
  // The tentacle-infection level (0-3, the kind's `infection`, lib/infection.mjs); its walls may swap each zone's
  // material to the infested one (`CONFIG.infection.walls[level].material`, own stream).
  const infection = rollInfection(mapId, cfg.infection, skin);
  for (const z of Object.keys(wallMaterials)) wallMaterials[z] = infectedMaterial(wallMaterials[z], infection, `${mapId}:${z}`);
  const exitX = fx(plan.exitX);
  // `cfg.lore` zone pins -> north-run pins (`resolveLorePins`): a column of the zone clear of the front door.
  // A plan's own `lore` may pin `{ decor, x }` at a column (a closed roll-up door's three pieces), its
  // `_west` / `_east` piece swapped when the plan is mirrored.
  const flip = (decor) => (mirrored ? decor.replace(/_(west|east)$/, (_, s) => (s === 'west' ? '_east' : '_west')) : decor);
  // A pin with a `skin` is that skin's only (the pharmacy's cross).
  // A zone pin with `wall: 'partition'` goes on the partition run along the zone's top row instead
  // (the farmhouse kitchen's cellar door); `keepClear` keeps furniture off the floor cell below it.
  // Zone pins on the north run skip columns an earlier pin took (the kiosk's lotto sign and cigarette ad).
  const pinned = new Set();
  const lore = [...(cfg.lore ?? []), ...(plan.lore ?? [])].filter((p) => !p.skin || p.skin === skin).flatMap(({ decor, zone, x, wall, keepClear }) => {
    if (x !== undefined) {
      pinned.add(fx(x));
      return [{ decor: flip(decor), x: fx(x) }];
    }
    const r = zones[zone];
    if (wall === 'partition') {
      const xs = !r ? [] : partitions.filter((p) => p.row === r.y)
        .flatMap((p) => (p.from === 'west' ? Array.from({ length: p.to - 1 }, (_, k) => 1 + k) : Array.from({ length: width - 2 - p.to }, (_, k) => p.to + 1 + k)))
        .filter((x) => x >= r.x && x < r.x + r.w);
      return xs.length ? [{ decor, x: xs[Math.floor(roll() * xs.length)], y: r.y, ...(keepClear ? { keepClear } : {}) }] : [];
    }
    // `wall: 'pier'`: the zone's north-run column right beside one of its piers (the mess hall's serving window).
    if (wall === 'pier') {
      const xs = !r || r.y !== 1 ? [] : piers.flatMap((p) => [p.x - 1, p.x + 1])
        .filter((x) => x >= r.x && x < r.x + r.w && Math.abs(x - exitX) > 1 && !pinned.has(x));
      if (!xs.length) return [];
      const px = xs[Math.floor(roll() * xs.length)];
      pinned.add(px);
      return [{ decor, x: px }];
    }
    const xs = r ? Array.from({ length: r.w }, (_, k) => r.x + k).filter((x) => Math.abs(x - exitX) > 1 && !pinned.has(x)) : [];
    if (!xs.length) return [];
    const px = xs[Math.floor(roll() * xs.length)];
    pinned.add(px);
    return [{ decor, x: px }];
  });

  return {
    kind, floorplan: plan.name, mirrored, skin, width, height, exitX, northDepth: cfg.northDepth ?? 0,
    infection,
    zones, zoneGrid: zoneGridOf(zones, width, height), wallMaterials, piers, partitions,
    // An infected room's biomass climbs its north-run corners (`infectCorners`, optional pins after the room's own).
    lore: [...lore, ...infectCorners(mapId, infection, [{ decor: 'biomass_corner_west', x: 1 }, { decor: 'biomass_corner_east', x: width - 2 }])],
    // A plan's named columns (`exitX`, the vestibule's `level1X`), unmirrored: a `levels[].x` may name one.
    columns: Object.fromEntries(Object.entries(plan).filter(([k, v]) => k.endsWith('X') && typeof v === 'number')),
    ...(plan.containerTypes ? { containerTypes: plan.containerTypes } : {}),
  };
}

/** Every interior cell's zone: the rect holding it, else (a pier's gap) the first zoned neighbour. */
function zoneGridOf(zones, width, height) {
  const grid = new Array(width * height).fill(null);
  for (const [name, r] of Object.entries(zones)) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) grid[y * width + x] = name;
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (grid[y * width + x]) continue;
      grid[y * width + x] = grid[y * width + x + 1] ?? grid[y * width + x - 1] ?? null;
    }
  }
  return grid;
}

/** The zone holding floor cell (x, y), or null. */
export function zoneAt(house, x, y) {
  return house.zoneGrid[y * house.width + x] ?? null;
}

/**
 * Draws a house's partitions over a painted ring: vertical piers (`INDOOR_PIERS`, hanging from the
 * north band and rising from the south wall, the gap between them a doorway) and horizontal walls
 * run off the west or east wall that stop short (`INDOOR_WALLS.RUN_N`, closed by `RUN_N_END_E` /
 * `RUN_N_END_W`), the shortfall the doorway — the same pieces, and the same rules, as
 * `paintRoomInterior` / `paintSideRoom`. Under a tall north wall (`northDepth` 1: a church) a partition
 * is tall too, an `INDOOR_FACES` END row under its run, and its doorway two rows deep.
 * Returns the passage cells (every doorway between zones).
 */
export function paintHouseLayout(structureLayer, width, height, house) {
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };
  const passages = [];

  for (const { x, gap: [g0, g1] } of house.piers) {
    if (g0 < 3 || g1 > height - 3) throw new Error(`house ${house.floorplan}: pier at ${x} gap ${g0}-${g1} leaves no room for its segments`);
    wall(x, 0, INDOOR_PIERS.TEE_FROM_BAND);
    for (let y = 1; y < g0 - 2; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, g0 - 2, INDOOR_PIERS.FACE_START);
    wall(x, g0 - 1, INDOOR_PIERS.FACE_END);
    wall(x, g1 + 1, INDOOR_PIERS.NORTH_CAP);
    for (let y = g1 + 2; y < height - 1; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, height - 1, INDOOR_PIERS.SOUTH_TEE);
    for (let y = g0; y <= g1; y++) passages.push(y * width + x);
  }

  const tall = house.northDepth > 0 ? 1 : 0;
  for (const { row, from, to } of house.partitions) {
    const west = from === 'west';
    const [x0, x1] = west ? [1, to] : [to, width - 2];
    for (let x = x0; x <= x1; x++) {
      const end = west ? x === x1 : x === x0;
      wall(x, row, end ? (west ? INDOOR_WALLS.RUN_N_END_E : INDOOR_WALLS.RUN_N_END_W) : INDOOR_WALLS.RUN_N);
      if (tall) wall(x, row + 1, end ? (west ? INDOOR_FACES.END_E : INDOOR_FACES.END_W) : INDOOR_FACES.END);
    }
    // The doorway: open floor from the wall's cut end to the next wall along the row.
    const step = west ? 1 : -1;
    for (let y = row; y <= row + tall; y++) {
      for (let x = (west ? x1 : x0) + step; x > 0 && x < width - 1 && structureLayer[y * width + x] === 0; x += step) {
        passages.push(y * width + x);
      }
    }
  }
  return passages;
}

/**
 * Which zone's material each wall cell is drawn in: the zone of the floor it faces — the cell below,
 * else east, west, above. A material seam therefore falls on a cell edge, where every material's
 * pieces join exactly (they share the template's silhouettes). Returns `Map<structure index, material>`.
 */
export function houseWallMaterials(structureLayer, width, height, house) {
  const out = new Map();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (structureLayer[i] === 0) continue;
      // A tall wall's run (`northDepth`) faces the floor under its face row, not what is behind it.
      const faced = house.northDepth > 0 && [INDOOR_FACES.END, INDOOR_FACES.END_E, INDOOR_FACES.END_W].includes(structureLayer[i + width]);
      for (const [dx, dy] of [...(faced ? [[0, 2]] : []), [0, 1], [1, 0], [-1, 0], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 1 || ny < 1 || nx > width - 2 || ny > height - 2 || structureLayer[ny * width + nx] !== 0) continue;
        const zone = house.zoneGrid[ny * width + nx];
        if (zone) { out.set(i, house.wallMaterials[zone]); break; }
      }
    }
  }
  // `partitionMaterial`: the partitions' and piers' bodies in their own material (the gun shop's cage);
  // where they meet the ring stays the zone's. A plan's pier / partition may name its own `material`
  // (the police station's cell bars on one pier only).
  const partitionMaterial = houseConfig(house).partitionMaterial;
  const rows = house.northDepth > 0 ? 1 : 0;
  for (const { row, from, to, material = partitionMaterial } of house.partitions) {
    if (!material) continue;
    const [x0, x1] = from === 'west' ? [1, to] : [to, width - 2];
    for (let y = row; y <= row + rows; y++) for (let x = x0; x <= x1; x++) if (structureLayer[y * width + x]) out.set(y * width + x, material);
  }
  for (const { x, material = partitionMaterial } of house.piers) {
    if (!material) continue;
    for (let y = 1; y < height - 1; y++) if (structureLayer[y * width + x]) out.set(y * width + x, material);
  }
  return out;
}

/**
 * Decor weights for a house's walls: `CONFIG.houseInteriors.decor.kinds`, times its skin's
 * `skinDecor` multipliers (boarded houses board their windows, ransacked ones stain and crack).
 */
export function houseDecorWeights(house, zone = null) {
  const { decor, skinDecor } = houseConfig(house);
  const boost = skinDecor[house.skin] ?? {};
  const zoned = decor.zones?.[zone]?.kinds ?? {};
  return Object.fromEntries(Object.entries(decor.kinds).map(([k, w]) => [k, w * (boost[k] ?? 1) * (zoned[k] ?? 1)]));
}

/**
 * Per-zone FLOOR hook (Ground tiles): called once the walls and partitions are painted, before the
 * walls are skinned. Lays the house's floor set (`CONFIG.houseInteriors.floorSet`, `paintZoneFloors`)
 * — plank / carpet / linoleum / bath tile by zone, rugs, the skin's stains and debris — in ground-sheet
 * gids, so `skinInteriorWalls` leaves them alone. Returns the sheet names drawn from.
 */
export function paintHouseFloors({ spec, house, width, height, baseLayer, overlayLayer, decorLayer, structureLayer, passages, interactables = [] }) {
  return paintZoneFloors({
    setName: houseConfig(house).floorSet, skin: house.skin, mapId: spec.id, width, height,
    baseLayer, overlayLayer, decorLayer, structureLayer, passages,
    zoneOf: (i) => house.zoneGrid[i] ?? null, zones: house.zones, start: hasFrontDoor(spec) ? { x: house.exitX, y: 1 } : null,
    doorways: partitionDoorways(structureLayer, width, house), lore: house.lore,
    links: interactables.filter((it) => it.y === 0 && it.destination !== spec.parentId).map((it) => it.x),
  });
}

/** Whether the room leaves through a north-wall door (an upstairs leaves down its stair well: no doormat, no runner). */
function hasFrontDoor(spec) {
  return CONFIG.interiors.levels.floorTypes[spec.authored?.exitType] === undefined;
}

/** Each partition's doorway cells along its row, west to east: the open floor past its cut end. */
function partitionDoorways(structureLayer, width, house) {
  return house.partitions.map(({ row, from, to }) => {
    const step = from === 'west' ? 1 : -1;
    const cells = [];
    for (let x = to + step; x > 0 && x < width - 1 && structureLayer[row * width + x] === 0; x += step) cells.push(row * width + x);
    return step > 0 ? cells : cells.reverse();
  });
}

/**
 * Per-zone FURNITURE hook (World Object tiles): called after the floor hook, with the same context.
 * Furnishes the house from its furniture set (`CONFIG.houseInteriors.furnitureSet`,
 * `placeZoneFurniture`) — couch and TV, bed and dresser, the kitchen's counter run, the bath — on
 * `objectLayer`, its skin swapping in the ransacked pieces, keeping off `passages` and adding the cells
 * used to it, so containers keep off them too. Returns the sheet names drawn from.
 */
export function placeHouseFurniture({ spec, house, width, height, baseLayer, objectLayer, structureLayer, passages, linkCells = null, interactables = null, start = null }) {
  for (const pin of house.lore) if (pin.keepClear) passages.push((pin.y + 1) * width + pin.x);
  return placeZoneFurniture({
    setName: houseConfig(house).furnitureSet, skin: house.skin, mapId: spec.id, width, height,
    baseLayer, structureLayer, objectLayer, passages,
    zoneOf: (i) => house.zoneGrid[i] ?? null, zones: house.zones, start: start ?? { x: house.exitX, y: 1 }, lore: house.lore, closed: linkCells, interactables,
  });
}
