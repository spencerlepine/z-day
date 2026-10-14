// `CONFIG` — every knob that controls generation. Each section lives in its own module under `config/`;
// follow the imports below to the section you need.

import { join } from 'path';
import { GAME_ROOT } from './config/game.mjs';
import { rooms } from './config/rooms.mjs';
import { areaTypes } from './config/area-types.mjs';
import { world, biome, seed } from './config/world.mjs';
import {
  groundBase, perimeter, border, groundVariants, groundOverlay, regionGround, rail, runway, streets, paths, structureGround,
} from './config/ground.mjs';
import { containers } from './config/containers.mjs';
import { props } from './config/props/index.mjs';
import { buildings, wallMaterials, wallCompounds } from './config/buildings.mjs';
import { districts, mountedWeapons, waterEnemies, worldEffects, decor, connections } from './config/districts.mjs';
import { doorArt } from './config/doors.mjs';
import { interiors, interiorMaterials, interiorLedges } from './config/interiors.mjs';
import {
  houseInteriors, house2StoryInteriors, houseUpstairsInteriors, farmhouseInteriors, trailerInteriors, cabinInteriors, rangerInteriors, basementInteriors,
} from './config/interiors/residential.mjs';
import {
  barracksInteriors, messHallInteriors, radioShackInteriors, armoryInteriors, pumpHouseInteriors, quonsetInteriors, commandInteriors,
} from './config/interiors/military.mjs';
import { infirmaryInteriors, clinicInteriors, morgueInteriors } from './config/interiors/medical.mjs';
import {
  garageInteriors, autoShopInteriors, motorPoolInteriors, storefrontInteriors, motelInteriors, motelOfficeInteriors, kioskInteriors, gunShopInteriors, dinerInteriors,
} from './config/interiors/commercial.mjs';
import {
  shantyInteriors, greenhouseInteriors, barnInteriors, barnLoftInteriors, boathouseInteriors, stiltShackInteriors,
} from './config/interiors/rural.mjs';
import { churchInteriors, mausoleumInteriors, cryptInteriors, catacombInteriors } from './config/interiors/sacred.mjs';
import {
  policeInteriors, evidenceRoomInteriors, fireStationInteriors, fireDormInteriors,
} from './config/interiors/civic.mjs';
import {
  labEntranceInteriors, vestibuleInteriors, labL3Interiors, labRecordsInteriors, labServersInteriors, labMeetingInteriors, labOfficeInteriors,
} from './config/interiors/lab.mjs';
import {
  ruinInteriors, warehouseInteriors, factoryInteriors, powerPlantInteriors, controlRoomInteriors,
} from './config/interiors/industrial.mjs';
import { furnitureSets } from './config/furniture/index.mjs';
import { floorSets } from './config/floors/index.mjs';
import {
  bosses, cutscenes, bossPlacementSearchRadius, bunkerHatchType, bunkers, bunkerGroundSearchRadius, bunkerTemplates,
} from './config/bunkers.mjs';
import { networks, plateaus, sunkenWater } from './config/terrain.mjs';
import { hauntedNetworks } from './config/haunted.mjs';
import { hauntedRoomInteriors, hauntedVestryInteriors } from './config/interiors/haunted.mjs';
import { minesNetworks } from './config/mines.mjs';
import { mineSurfaceInteriors } from './config/interiors/mines.mjs';
import {
  airportTerminalInteriors, airportTowerInteriors, airportTowerCabInteriors, airportHangarInteriors, airportGatehouseInteriors,
} from './config/interiors/airport.mjs';
import { botanicalPalmHouseInteriors, botanicalGlasshouseInteriors, botanicalPottingShedInteriors } from './config/interiors/botanical.mjs';
import { citySupermarketInteriors, cityOfficeInteriors } from './config/interiors/city.mjs';
import { broadcastTransmitterHallInteriors, broadcastStudioInteriors, broadcastGeneratorShedInteriors } from './config/interiors/broadcast.mjs';
import { regionAmbience, interiorAmbience, music } from './config/ambience.mjs';
import { infection } from './config/infection.mjs';

export { GAME_ROOT, gamePlayerBox } from './config/game.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG — tweak these to control generation
// ─────────────────────────────────────────────────────────────────────────────
export const CONFIG = {
  outputDir: join(GAME_ROOT, 'src', 'assets', 'maps'),
  rooms,
  areaTypes,
  world,
  biome,
  seed,
  groundBase,
  perimeter,
  border,
  groundVariants,
  groundOverlay,
  regionGround,
  rail,
  runway,
  streets,
  paths,
  structureGround,
  containers,
  props,
  buildings,
  wallMaterials,
  wallCompounds,
  districts,
  mountedWeapons,
  waterEnemies,
  worldEffects,
  decor,
  connections,
  doorArt,
  interiors,
  interiorMaterials,
  interiorLedges,
  houseInteriors,
  house2StoryInteriors,
  houseUpstairsInteriors,
  farmhouseInteriors,
  trailerInteriors,
  cabinInteriors,
  rangerInteriors,
  barracksInteriors,
  messHallInteriors,
  radioShackInteriors,
  armoryInteriors,
  pumpHouseInteriors,
  quonsetInteriors,
  infirmaryInteriors,
  clinicInteriors,
  morgueInteriors,
  garageInteriors,
  autoShopInteriors,
  motorPoolInteriors,
  storefrontInteriors,
  motelInteriors,
  motelOfficeInteriors,
  kioskInteriors,
  gunShopInteriors,
  dinerInteriors,
  shantyInteriors,
  greenhouseInteriors,
  barnInteriors,
  barnLoftInteriors,
  boathouseInteriors,
  stiltShackInteriors,
  churchInteriors,
  hauntedRoomInteriors,
  hauntedVestryInteriors,
  mineSurfaceInteriors,
  airportTerminalInteriors,
  airportTowerInteriors,
  airportTowerCabInteriors,
  airportHangarInteriors,
  airportGatehouseInteriors,
  botanicalPalmHouseInteriors,
  botanicalGlasshouseInteriors,
  botanicalPottingShedInteriors,
  citySupermarketInteriors,
  cityOfficeInteriors,
  broadcastTransmitterHallInteriors,
  broadcastStudioInteriors,
  broadcastGeneratorShedInteriors,
  mausoleumInteriors,
  basementInteriors,
  cryptInteriors,
  catacombInteriors,
  policeInteriors,
  evidenceRoomInteriors,
  commandInteriors,
  labEntranceInteriors,
  vestibuleInteriors,
  labL3Interiors,
  labRecordsInteriors,
  labServersInteriors,
  labMeetingInteriors,
  labOfficeInteriors,
  fireStationInteriors,
  ruinInteriors,
  warehouseInteriors,
  factoryInteriors,
  powerPlantInteriors,
  controlRoomInteriors,
  fireDormInteriors,
  furnitureSets,
  floorSets,
  bosses,
  cutscenes,
  bossPlacementSearchRadius,
  bunkerHatchType,
  bunkers,
  bunkerGroundSearchRadius,
  bunkerTemplates,
  networks: { ...networks, ...hauntedNetworks, ...minesNetworks },
  plateaus,
  sunkenWater,
  regionAmbience,
  interiorAmbience,
  music,
  infection,
};
