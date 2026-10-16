// Stamps an area's content into its foundations (lib/areas/place.ts), one layer at a time on the shared
// Canvas (MAP-V2 area generation design, "Pipeline"). Every layer draws from its own seeded scope
// (`${area.id}:<layer>`) and positional salt, so changing a later layer never moves an earlier one:
//   0  layout profile    urbanity, clusters, density, lots (lib/areas/layout.ts)
//   1  legality grid     buildable + level, as summed-area tables (lib/areas/legal.ts)
//   2  envelope          cores and the warped distance field the town grows in (lib/areas/envelope.ts)
//   2  skeleton          streets from the cores, Poisson anchors, the arrival vista (lib/areas/skeleton.ts)
//   3  buildings         scored placement, landmark + sightline, grow then degrade (lib/areas/place-buildings.ts)
//   3b condition         decay toward the fringe, fire clusters (lib/areas/condition.ts)
//   4  lots              yards round the footprints (lib/areas/lots.ts)
//   5  walls             compound walls and yard fences, gates, navigability (lib/areas/walls.ts)
//   6  roads             the skeleton painted, tiered by urbanity (lib/areas/roads.ts)
//   7  patches           gravel / dirt ground owned by buildings, yards, compounds, fires (lib/areas/patches.ts)
//   8a story             the secret pocket and its breadcrumbs (lib/areas/story.ts)
//   8  props             interactables at sites, props and decals by the signal field (lib/areas/props.ts)
//   8b supply            the tier's region floor met by topping up containers (lib/areas/supply.ts)
//   9  verify            the invariants, into stats (lib/areas/verify.ts)
//   9b zones             the per-tile zone tags (lib/areas/zones-tag.ts)
// Planned ground is painted once (lib/areas/ground.ts), then the buildings are stamped. Never throws on
// content: what does not fit is counted in `stats`.
import { addSheet, createCanvas } from './canvas.ts';
import type { Canvas, PlacedInteractable, Terrain } from './canvas.ts';
import { layoutZones, paintZones } from './zones.ts';
import { layoutOf } from './layout.ts';
import { buildLegal } from './legal.ts';
import { buildEnvelope } from './envelope.ts';
import { buildSkeleton, trimStreets } from './skeleton.ts';
import { placeBuildings } from './place-buildings.ts';
import type { StructureRecord } from './place-buildings.ts';
import { paintPlanned } from './ground.ts';
import { buildLots } from './lots.ts';
import { buildWalls } from './walls.ts';
import { layRoads } from './roads.ts';
import { entrances, walkableOf } from './reach-area.ts';
import { applyConditions } from './condition.ts';
import { layPatches } from './patches.ts';
import { placeInteractables, placeProps, signalField } from './props.ts';
import { placeSecret } from './story.ts';
import { ensureSupply } from './supply.ts';
import { verifyArea } from './verify.ts';
import { tagZones } from './zones-tag.ts';
import { FEATURES } from '../config/features.ts';
import { sheetFiles, sheetObject } from './buildings.ts';
import type { DoorFrames } from './buildings.ts';
import type { AreaContent, AreaEntry } from '../config/area-content.ts';
import type { BuildingSlot } from '../config/buildings.ts';
import { DOOR_FACING } from '../types.ts';
import type { DoorFacing, Layer, Rect } from '../types.ts';

export interface StampedDoor {
  x: number; // map-local door cell
  y: number;
  facing: DoorFacing; // the wall it is set in faces this way (the variant's facing)
  frames: DoorFrames;
  landmark: boolean;
  enters: string[]; // the room map ids its building's door may lead into (world/buildings `enters`)
}

export interface Stamped {
  doors: StampedDoor[]; // every placed building's door cell (lib/area.ts puts the room links on them)
  interactables: PlacedInteractable[];
  records: StructureRecord[];
  zones: { legend: string[]; rle: number[] } | null;
  stats: Record<string, unknown>;
}

export interface AreaPlan {
  content: AreaContent | undefined;
  entry: AreaEntry | undefined;
  slots: BuildingSlot[];
  difficulty: string;
}

// The 80th-percentile sprite size of the slots' shapes: what the street pitch is sized for.
function slotSizes(slots: BuildingSlot[]): { w: number; h: number; demand: number } {
  const objects = slots.map((s) => sheetObject(s.candidates[0].sheet, s.candidates[0].object));
  const p80 = (v: number[]) => (v.length ? v.sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * 0.8))] : 5);
  return { w: p80(objects.map((o) => o.w)), h: p80(objects.map((o) => o.h)), demand: 0 };
}

// The art JSON a stamped area reads: its slots' building sheets, the object sheets its props and decals draw,
// its wall and fence sheets. Hashed into the area's cache key.
function planSheets(entry: AreaEntry | undefined, slots: BuildingSlot[]): string[] {
  const names = new Set(slots.flatMap((s) => s.candidates.map((v) => v.sheet)));
  for (const url of entry?.sheets ?? []) if (!url.endsWith('sprite-placeholder.json')) names.add(url.split('/').pop()!.replace(/\.json$/, ''));
  for (const m of Object.keys(entry?.walls?.materials ?? {})) names.add(`outdoor-walls-${m}`);
  if (Object.keys(entry?.fences ?? {}).length) names.add('fences');
  return sheetFiles([...names]);
}

// Stamps a building's cells on `structures`; the door cell keeps its facade art.
function stampBuilding(c: Canvas, r: StructureRecord): void {
  const o = sheetObject(r.variant.sheet, r.variant.object);
  for (const { dx, dy, gid } of o.cells) c.structures[(r.sprite.y + dy) * c.area.width + r.sprite.x + dx] = gid;
  addSheet(c, o.sheet);
}

// Mutates `layers` (an area's slice, map-local) and `tilesets`; `reserved` is 1 per tile to keep clear.
function stampArea(area: Rect & { id: string }, plan: AreaPlan, foundations: Rect[], layers: Layer[], tilesets: string[], reserved: number[], terrain: Terrain): Stamped {
  const c = createCanvas(area, foundations, layers, tilesets, reserved, terrain);
  const zones = layoutZones(c, FEATURES.zones ? plan.content?.zones ?? [] : []);
  const stats: Record<string, unknown> = {};
  let records: StructureRecord[] = [];
  let tags: Stamped["zones"] = null;
  if (plan.entry && foundations.length && FEATURES.areaContent) {
    const profile = layoutOf(plan.entry, foundations.length);
    const gap = profile.urbanity >= 0.5 ? 2 : 3;
    const L = buildLegal(c);
    const sizes = slotSizes(plan.slots);
    // The envelope's area: the slots' footprints at the target density.
    const footprints = plan.slots.reduce((n, s) => {
      const o = sheetObject(s.candidates[0].sheet, s.candidates[0].object);
      return n + o.footprint.width * o.footprint.height;
    }, 0);
    const demand = (footprints / profile.density) * 0.75;
    const env = buildEnvelope(c, L, profile, demand);
    const sk = buildSkeleton(c, L, env, profile, sizes, gap);
    const placed = placeBuildings(c, L, env, sk, profile, plan.slots, gap);
    records = placed.records;
    trimStreets(c, sk, records.map((r) => r.footprint));
    const condition = applyConditions(c, env, profile, plan.slots, records);
    const seeds = entrances(c, walkableOf(c, true), (i) => L.foundation[i] > 0);
    buildLots(c, records, profile);
    const walls = buildWalls(c, L, env, profile, records, plan.entry, seeds);
    const roads = FEATURES.areaPaths ? layRoads(c, L, env, sk, profile, records, plan.entry) : {};
    const patches = layPatches(c, L, profile, records, walls.enclosures, condition.fires);
    const keepClear = Uint8Array.from(sk.vista, (v, i) => v | placed.sight[i]);
    const ctx = { c, L, env, signal: signalField(c), keepClear };
    const secret = placeSecret(ctx, profile, plan.difficulty);
    const loot = placeInteractables(ctx, plan.entry, records, walls.enclosures, plan.difficulty);
    const supply = ensureSupply(ctx, plan.entry, plan.difficulty, records, walls.enclosures);
    const props = placeProps(ctx, plan.entry);
    const checks = verifyArea({
      c,
      L,
      records,
      enclosures: walls.enclosures,
      sk,
      sight: placed.sight,
      pocket: secret.pocket,
      seeds,
      gap,
      unplaced: placed.stats.unplaced,
      supplyShort: supply.supplyShort,
      clutter: { on: props.clutterOnSignal, off: props.clutterOffSignal },
    });
    tags = tagZones(c, env, ctx.signal, sk.vista, records.flatMap((r) => (r.lot ? [r.lot] : [])), secret.pocket);
    const { pocket: _pocket, ...story } = secret;
    Object.assign(stats, {
      urbanity: +profile.urbanity.toFixed(2),
      cores: env.attractors.map((a) => `${a.x},${a.y},r${a.R.toFixed(1)}`).join(' '),
      streets: sk.streets.length,
      ...placed.stats,
      ...condition.stats,
      ...walls.stats,
      ...roads,
      ...patches,
      ...story,
      ...loot,
      ...supply,
      ...props,
      ...checks,
    });
  }
  paintPlanned(c);
  for (const r of records) stampBuilding(c, r);
  paintZones(c, zones);
  const doors = records.filter((r) => r.door).map((r) => ({ x: r.door!.x, y: r.door!.y, facing: DOOR_FACING[r.door!.facing], frames: r.object.door!.frames, landmark: r.landmark, enters: r.variant.enters }));
  return { doors, interactables: c.interactables, records, zones: tags, stats: { buildings: records.length, ...stats } };
}

export { stampArea, planSheets };
