import type { Door, GameMap, Node } from './types.ts';
import type { RoomMap } from './rooms/load.ts';
import type { Plan, Slot, SlotUse } from './rooms/plan.ts';
import { FLOOR, planOf } from './rooms/plan.ts';
import { OVERWORLD_ID } from './chunks.ts';
import { groundMask, paintWalls } from './rooms/paint-mass.ts';
import { skinWalls } from './rooms/skin.ts';
import { approachOf, floodFloor, solidsOf } from './rooms/verify.ts';
import { ROOM_LAYER_NAMES, groundCenterGid, isGroundSheet } from './tiles.ts';
import { FALLBACK_FLOOR } from './config/rooms.ts';
import { AMBIENT_MUSIC } from './config/music.ts';

// Step 8 builds each indoor map from its plan (lib/rooms/plan.ts): the plan's mask, its walls painted by the
// `ring` or `mass` painter (lib/rooms/paint-mass.ts paintWalls) and skinned to the rolled material and shape (with
// its wall spill, and a hallway's opening stamped into its gap), a flat floor, and the links lib/rooms/links.ts
// placed in the plan's slots.
const DOOR = 'doors-indoor-log';

const idOf = (room: Node, n: number) => `${room.id}_${String(n).padStart(3, '0')}`;

// A link in its slot (lib/rooms/links.ts): a wall link stands in its gap in the north (or south) wall, a floor
// link on its floor cell. Its facing and arrival are pinned, so the game's arrivalTile lands the player where the
// plan kept the floor open. A link out to the overworld leads to the streamed overworld map, never an area id
// (the game never loads one): the overworld lands the player by its own link back into this map (lib/area.ts).
function linkDoor(room: Node, slot: Slot & { use: SlotUse }, n: number): Door {
  const { use } = slot;
  return {
    id: idOf(room, n),
    type: use.type,
    x: slot.x,
    y: slot.y,
    destination: use.to ?? OVERWORLD_ID,
    facing: use.facing,
    arrival: use.arrival,
    arrivalFacing: use.arrivalFacing,
    ...(use.type === 'door' ? { sprites: { intact: `${DOOR}-closed`, damaged: `${DOOR}-open`, highlight: `${DOOR}-highlight` } } : {}),
  };
}

// The floor: the centre tile of the first zone's highest-weight `floor.sheets` entry when that is a registered
// ground sheet (content/art/world/tilesets.json), else FALLBACK_FLOOR. Real flooring is indoor v2 phase 9.
function floorSheetOf(map: RoomMap): string {
  const sheets = ((map.zones[0] ?? map.root).floor as { sheets?: Record<string, number> } | undefined)?.sheets ?? {};
  const top = Object.entries(sheets).sort((a, b) => b[1] - a[1])[0]?.[0];
  const name = top ? (/([^/]+)\.png$/.exec(top)?.[1] ?? '') : '';
  return name && isGroundSheet(name) ? name : FALLBACK_FLOOR;
}

// The spawn: the reachable floor cell nearest the middle that holds no link (v1 findRoomSpawn).
function spawnOf(plan: Plan): { x: number; y: number } {
  const solids = solidsOf(plan);
  const start = plan.slots[0] ? approachOf(plan, plan.slots[0]) : null;
  const reached = start ? floodFloor(plan, solids, start).reached : null;
  const cx = Math.floor(plan.w / 2);
  const cy = Math.floor(plan.h / 2);
  let best = { x: cx, y: cy };
  let bestD = Infinity;
  for (let i = 0; i < plan.cell.length; i++) {
    if (plan.cell[i] !== FLOOR || solids.has(i) || (reached && !reached[i])) continue;
    const x = i % plan.w;
    const y = (i - x) / plan.w;
    if (plan.slots.some((s) => s.kind === 'wall' && s.x === x && y <= s.y + plan.northDepth + 1)) continue;
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = { x, y };
    }
  }
  return best;
}

// Step 8 — an indoor map, built from its plan. `globalPosistion` is its spot on its storey's plane (lib/layout.ts
// sizes it to the plan). Its links (the way back first, then the ways deeper in, the joins) are the plan's used
// slots, placed by lib/rooms/links.ts when the plan was built.
function buildRoom(room: Node, map: RoomMap): GameMap {
  const plan = planOf(map);
  if (plan.w !== room.width || plan.h !== room.height) throw new Error(`indoor: ${room.id} is laid out ${room.width}x${room.height}, its plan is ${plan.w}x${plan.h}`);
  const size = plan.w * plan.h;

  const spawn = spawnOf(plan);
  const used = plan.slots.filter((s): s is Slot & { use: SlotUse } => !!s.use);
  const doors: Door[] = used.map((slot, n) => linkDoor(room, slot, n + 1));

  const { gids, role } = paintWalls(plan, map.id);
  const under = groundMask(plan);
  const stamps = used.flatMap((s) => s.use.opening ?? []);
  const skin = skinWalls(plan, map, gids, role, under, stamps);
  const floor = floorSheetOf(map);
  const floorGid = groundCenterGid(floor);
  // The floor goes under every walkable (and liquid) cell, a mass plan's wall-slot cuts, and every wall inside a
  // ring (piers, columns, the north face); the ring pieces are part-transparent, so floor under one would leak
  // past the room's edge. Real flooring (and liquid) is phase 9.
  const ground = Array.from(under, (g) => (g ? floorGid : 0));

  const data: Record<string, number[]> = {
    'ground-base': ground,
    structures: skin.structures,
    'wall-decor': skin.decor,
    'wall-spill': skin.spill.s,
    'wall-spill-w': skin.spill.w,
    'wall-spill-e': skin.spill.e,
  };
  return {
    id: room.id,
    globalPosistion: { x: room.x, y: room.y },
    name: room.name,
    width: plan.w,
    height: plan.h,
    tileSize: 16,
    difficulty: 'moderate',
    ambientMusic: AMBIENT_MUSIC,
    indoor: true,
    ...(room.storey !== undefined ? { storey: room.storey } : {}),
    floorCells: plan.stats.floorCells,
    spawnX: spawn.x,
    spawnY: spawn.y,
    tilesets: [floor, ...skin.tilesets],
    layers: ROOM_LAYER_NAMES.map((name) => ({ name, data: data[name] ?? new Array(size).fill(0) })),
    interactables: doors,
    zones: zoneTags(plan),
  };
}

// The plan's zones as the area zone-tag encoding (lib/areas/zones-tag.ts): legend[0] is no zone, legend[i + 1]
// zone i's id (a YAML room id, or a generated role such as `corridor`); `rle` is [value, run, …] row-major.
function zoneTags(plan: Plan): { legend: string[]; rle: number[] } {
  const rle: number[] = [];
  for (const z of plan.zone) {
    const v = z + 1;
    if (rle.length && rle[rle.length - 2] === v) rle[rle.length - 1]++;
    else rle.push(v, 1);
  }
  return { legend: ['', ...plan.zones.map((z) => z.id)], rle };
}

export { buildRoom };
