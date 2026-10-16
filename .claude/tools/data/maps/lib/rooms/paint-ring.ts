// The `ring` wall painter, for `box` and `division` plans: v1's paintRoomPerimeter, paintRoomInterior and
// paintHouseLayout (.dev/seed-map-generator/lib/interiors.mjs, houses.mjs), driven by the plan's WALL cells
// instead of authored pier / partition lists. Mask first, art last: `classifyRing` names each WALL cell's piece
// of the grayscale template (content/art/world/indoor/interior-walls/indoor-rooms.json), `paintRing` writes the
// template gids, and lib/rooms/skin.ts moves them onto the rolled material sheet.
//
// The ring is the outer border of the plan's non-VOID box. The pieces (the template has no band that turns
// north, so these are the only junctions):
//   - the perimeter: corners first, then runs; the north run closes (`_end_east` / `_end_west`) beside a gap;
//     a tall north wall (`northDepth` 1) stacks `face_fill` rows down to `face_end`, closing the same way;
//   - a vertical wall hanging off a band (`pier_tee_from_band`, `pier_run` …), ending in open floor with its side
//     (`pier_face_start`, `pier_face_end`) or landing on the south perimeter (`wall_run_south_tee`); one rising
//     from the floor starts with `pier_north_cap`; a two-cell one standing free is a column (`column_head`);
//   - a horizontal wall is `wall_run_north`, closed on a cut end, with a `face_end` row under it when 2 rows tall.
// Any other WALL neighbourhood needs a piece that does not exist: a problem (lib/rooms/verify.ts, the junction rule).
import fs from 'fs';
import type { Plan } from './plan.ts';
import { assetFile } from '../paths.ts';
import { hashAt } from '../random.ts';
import { RING } from '../config/rooms.ts';
import { VOID, WALL, cellAt } from './plan.ts';

const TEMPLATE_URL = '/art/world/indoor/interior-walls/indoor-rooms.json';

interface SheetTile {
  name: string;
  gid: number;
}
interface TemplateSheet {
  name: string;
  firstgid: number;
  gid: Map<string, number>; // piece name → template gid
}

let template: TemplateSheet | null = null;
// The template sheet: its name, firstgid and every piece's gid, read once.
function templateSheet(): TemplateSheet {
  if (!template) {
    const json = JSON.parse(fs.readFileSync(assetFile(TEMPLATE_URL), 'utf-8')) as { name: string; firstgid: number; objects: Record<string, { tiles: Record<string, SheetTile> }> };
    const tiles = Object.values(Object.values(json.objects)[0].tiles);
    template = { name: json.name, firstgid: json.firstgid, gid: new Map(tiles.map((t) => [t.name, t.gid])) };
  }
  return template;
}

// What a painted cell is, for the skin: the perimeter and north face (the room's material), an interior wall
// (a partition: `partitions` may replace its material), or a free-standing column.
const ROLE_NONE = 0;
const ROLE_RING = 1;
const ROLE_INTERIOR = 2;
const ROLE_COLUMN = 3;

interface RingPieces {
  piece: (string | null)[]; // template piece name per cell, null where nothing is drawn
  role: Uint8Array;
  problems: string[];
}

// Names every cell's piece; `problems` lists the WALL cells no piece can draw (the junction rule).
function classifyRing(plan: Plan, salt = ''): RingPieces {
  const { w, h } = plan;
  const nd = plan.northDepth;
  const piece: (string | null)[] = new Array(w * h).fill(null);
  const role = new Uint8Array(w * h);
  const problems: string[] = [];
  // The non-VOID box: its border is the ring.
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (cellAt(plan, x, y) === VOID) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  const wall = (x: number, y: number) => cellAt(plan, x, y) === WALL;
  const inBox = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const ring = (x: number, y: number) => inBox(x, y) && (x === x0 || x === x1 || y === y0 || y === y1);
  const northFace = (x: number, y: number) => y > y0 && y <= y0 + nd && x > x0 && x < x1;
  const interior = (x: number, y: number) => inBox(x, y) && !ring(x, y) && !northFace(x, y);
  const horiz = (x: number, y: number) => wall(x - 1, y) || wall(x + 1, y);
  // An interior wall cell that is part of a vertical wall (no wall either side of it).
  const vertical = (x: number, y: number) => wall(x, y) && interior(x, y) && !horiz(x, y);
  // A column whose vertical wall hangs off the north wall (through its face rows).
  const pierCol = (x: number) => x > x0 && x < x1 && vertical(x, y0 + nd + 1);
  const at = (x: number, y: number) => `(${x},${y})`;
  const put = (x: number, y: number, name: string, r: number) => {
    piece[y * w + x] = name;
    role[y * w + x] = r;
  };
  const bad = (x: number, y: number, why: string) => problems.push(`junction ${at(x, y)}: ${why}`);
  // The side runs roll their `_alt` shading per row, both sides alike (v1).
  const alt = (y: number) => hashAt(`${salt}:walls:alt`, 0, y) < RING.sideRunAltChance;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = cellAt(plan, x, y);
      if (c === VOID) {
        put(x, y, 'void_fill', ROLE_NONE);
        continue;
      }
      if (c !== WALL) continue;
      const cutE = !wall(x + 1, y);
      const cutW = !wall(x - 1, y);
      if (ring(x, y)) {
        if (y === y0 && x === x0) put(x, y, 'wall_west_north_end', ROLE_RING);
        else if (y === y0 && x === x1) put(x, y, 'wall_east_north_end', ROLE_RING);
        else if (y === y1 && x === x0) put(x, y, 'wall_west_south_end', ROLE_RING);
        else if (y === y1 && x === x1) put(x, y, 'wall_east_south_end', ROLE_RING);
        else if (x === x0) put(x, y, alt(y) ? 'wall_west_run_alt' : 'wall_west_run', ROLE_RING);
        else if (x === x1) put(x, y, alt(y) ? 'wall_east_run_alt' : 'wall_east_run', ROLE_RING);
        else if (y === y0) {
          if (cutE && cutW) bad(x, y, 'a one-cell north wall between two gaps');
          if (pierCol(x)) {
            if (cutE || cutW) bad(x, y, 'a pier hangs beside a gap in the north wall');
            put(x, y, 'pier_tee_from_band', ROLE_RING);
          } else put(x, y, cutE ? 'wall_run_north_end_east' : cutW ? 'wall_run_north_west_end_faced' : 'wall_run_north', ROLE_RING);
        } else {
          const above = { x, y: y - 1 };
          if (wall(above.x, above.y) && interior(above.x, above.y)) {
            if (horiz(above.x, above.y)) bad(x, y, 'a horizontal wall rests on the south wall');
            put(x, y, 'wall_run_south_tee', ROLE_RING);
          } else put(x, y, cutE && !cutW ? 'wall_run_south_end_east' : cutW && !cutE ? 'wall_run_south_end_west' : 'wall_run_south', ROLE_RING);
        }
        continue;
      }
      if (northFace(x, y)) {
        if (pierCol(x)) {
          put(x, y, 'pier_run', ROLE_RING);
          continue;
        }
        if (cutE && cutW) bad(x, y, 'a one-cell face between two gaps');
        const end = y === y0 + nd;
        const side = cutE ? '_east' : cutW ? '_west' : '';
        put(x, y, end ? `face_end${side}` : side ? `face_fill${side}` : 'face_fill', ROLE_RING);
        continue;
      }
      if (horiz(x, y)) {
        // A horizontal wall: its band row, or the face row under a 2-row one.
        const upWall = wall(x, y - 1);
        const upBand = upWall && interior(x, y - 1) && horiz(x, y - 1);
        if (upBand) {
          if (wall(x, y - 2) && interior(x, y - 2) && horiz(x, y - 2)) bad(x, y, 'an interior wall over 2 rows tall');
          if (vertical(x, y + 1)) put(x, y, 'pier_run', ROLE_INTERIOR);
          else {
            if (wall(x, y + 1)) bad(x, y, 'an interior wall over 2 rows tall');
            put(x, y, cutE ? 'face_end_east' : cutW ? 'face_end_west' : 'face_end', ROLE_INTERIOR);
          }
          continue;
        }
        if (upWall) {
          bad(x, y, 'a wall turns north (no piece for a band that turns north)');
          continue;
        }
        const below = { x, y: y + 1 };
        const hangs = vertical(below.x, below.y) || (wall(below.x, below.y) && interior(below.x, below.y) && horiz(below.x, below.y) && vertical(x, y + 2));
        if (hangs) put(x, y, 'pier_tee_from_band', ROLE_INTERIOR);
        else put(x, y, cutE && cutW ? 'wall_run_north' : cutE ? 'wall_run_north_end_east' : cutW ? 'wall_run_north_west_end_faced' : 'wall_run_north', ROLE_INTERIOR);
        continue;
      }
      // A vertical wall: find its run in this column, then what each end meets.
      let ya = y;
      while (vertical(x, ya - 1)) ya--;
      let yb = y;
      while (vertical(x, yb + 1)) yb++;
      const len = yb - ya + 1;
      const i = y - ya;
      const top = wall(x, ya - 1) ? 'hang' : 'free';
      const below = { x, y: yb + 1 };
      const bottom = !wall(below.x, below.y) ? 'free' : ring(below.x, below.y) ? 'tee' : 'land';
      if (bottom === 'land') {
        bad(x, y, 'a vertical wall lands on a horizontal one');
        continue;
      }
      if (top === 'hang' && bottom === 'tee') put(x, y, 'pier_run', ROLE_INTERIOR);
      else if (top === 'hang') {
        if (len < 2) bad(x, y, 'a pier too short to show its side');
        put(x, y, i === len - 1 ? 'pier_face_end' : i === len - 2 ? 'pier_face_start' : 'pier_run', ROLE_INTERIOR);
      } else if (bottom === 'tee') put(x, y, i === 0 ? 'pier_north_cap' : 'pier_run', ROLE_INTERIOR);
      else if (len === 1) bad(x, y, 'a lone wall cell');
      else if (len === 2) put(x, y, i === 0 ? 'column_head' : 'pier_face_end', ROLE_COLUMN);
      else put(x, y, i === 0 ? 'pier_north_cap' : i === len - 1 ? 'pier_face_end' : i === len - 2 ? 'pier_face_start' : 'pier_run', ROLE_INTERIOR);
    }
  }
  return { piece, role, problems };
}

// The plan's walls as template gids (the `structures` layer before the skin), plus each cell's role.
function paintRing(plan: Plan, salt: string): { gids: number[]; role: Uint8Array; problems: string[] } {
  const sheet = templateSheet();
  const { piece, role, problems } = classifyRing(plan, salt);
  const gids = piece.map((name) => {
    if (!name) return 0;
    const gid = sheet.gid.get(name);
    if (gid === undefined) throw new Error(`paint-ring: no piece '${name}' in ${TEMPLATE_URL}`);
    return gid;
  });
  return { gids, role, problems };
}

export { ROLE_COLUMN, ROLE_INTERIOR, ROLE_NONE, ROLE_RING, TEMPLATE_URL, classifyRing, paintRing, templateSheet };
export type { RingPieces, SheetTile, TemplateSheet };
