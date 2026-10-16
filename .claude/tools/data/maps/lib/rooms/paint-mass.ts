// The `mass` wall painter, for `bsp`, `cave`, `mine` and `network` plans: v1's classify → paintWalls
// (.dev/seed-map-generator/lib/networks.mjs), read off the plan's floor alone. Mask first, art last: `classifyMass`
// gives each non-floor cell its role in the wall, `massPieces` names its piece of the grayscale template
// (content/art/world/indoor/interior-walls/indoor-rooms.json), and lib/rooms/skin.ts moves the gids onto the
// rolled material sheet (and its shaped re-draw) last.
//
//   - rock right above floor is the face's END row, the rock above that its START row (a two-cell face);
//   - rock within `rockDepth` (Chebyshev) of floor or a face is a CAP;
//   - everything further out is VOID (`void_fill`).
// An edge is closed toward floor or a wall slot (`face_end_west`, `mass_cap_north_east`, …); where rock is one
// cell wide it draws as a pier (`pier_face_end`, `pier_run`, …). A wall slot's two cells (START over END) are cut
// through the face and drawn empty, with floor under them.
//
// Also here: `fillThinWalls`, the rock thickness rule every mass builder's clean-up runs (rock separating two
// floors vertically is at least 3 rows: a cap row plus 2 face rows), and `paintWalls`, which picks the painter by
// `plan.walls` (an attic's long sides are drawn by this painter on a ring plan, one cell thick).
import type { Plan } from './plan.ts';
import { FLOOR, LIQUID, WALL } from './plan.ts';
import { ROLE_NONE, ROLE_RING, TEMPLATE_URL, classifyRing, templateSheet } from './paint-ring.ts';

// A cell's role in a mass wall (v1 CLS).
const CLS_FLOOR = 0;
const CLS_CAP = 1;
const CLS_START = 2;
const CLS_END = 3;
const CLS_VOID = 4;

// v1 fillThinWalls: every run of rock between two floors too thin to draw (under 3 rows: a cap, then the two
// face rows) turns to floor, its zone the floor's above it. Repeats until nothing changes. `floor` is 1 where
// carved (liquid included), `zone` any per-cell zone array kept in step.
function fillThinWalls<T>(floor: Uint8Array, zone: { [i: number]: T }, width: number, height: number): void {
  for (let changed = true; changed; ) {
    changed = false;
    for (let x = 0; x < width; x++) {
      for (let y = 1; y < height - 1; y++) {
        if (floor[y * width + x] || !floor[(y - 1) * width + x]) continue;
        let len = 0;
        while (y + len < height && !floor[(y + len) * width + x]) len++;
        if (y + len < height && len < 3) {
          for (let k = 0; k < len; k++) {
            floor[(y + k) * width + x] = 1;
            zone[(y + k) * width + x] = zone[(y - 1) * width + x];
          }
          changed = true;
        }
        y += len;
      }
    }
  }
}

// v1 classify: each cell's role (CLS_*) read off `floor` (1 = floor) alone.
function classifyMass(floor: Uint8Array, width: number, height: number, rockDepth: number): Uint8Array {
  const cls = new Uint8Array(width * height).fill(CLS_CAP);
  const f = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && floor[y * width + x] === 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (floor[i]) cls[i] = CLS_FLOOR;
      else if (f(x, y + 1)) cls[i] = CLS_END;
      else if (f(x, y + 2)) cls[i] = CLS_START;
    }
  }
  const seen = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && cls[y * width + x] !== CLS_CAP && cls[y * width + x] !== CLS_VOID;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cls[y * width + x] !== CLS_CAP) continue;
      let near = false;
      for (let dy = -rockDepth; dy <= rockDepth && !near; dy++) for (let dx = -rockDepth; dx <= rockDepth && !near; dx++) near = seen(x + dx, y + dy);
      if (!near) cls[y * width + x] = CLS_VOID;
    }
  }
  return cls;
}

// The plan's floor as the mass painter reads it: FLOOR and LIQUID are floor (v1's channel was floor).
const massFloor = (plan: Plan): Uint8Array => Uint8Array.from(plan.cell, (c) => (c === FLOOR || c === LIQUID ? 1 : 0));

// A mass plan's wall-slot cells: the slot's own cell and the face rows under it, cut through the wall (left
// ROCK in the mask; drawn empty, with floor under them). A ring plan cuts its slots as FLOOR, so has none.
function slotCells(plan: Plan): Set<number> {
  const out = new Set<number>();
  if (plan.walls !== 'mass') return out;
  for (const s of plan.slots) if (s.kind === 'wall') for (let y = s.y; y <= s.y + plan.northDepth; y++) out.add(y * plan.w + s.x);
  return out;
}

// The cells that take floor under them: every floor and liquid cell, a mass plan's wall-slot cuts, and a ring
// plan's walls inside its ring (piers, columns, the north face; the ring pieces are part-transparent, so floor
// under one would leak past the room's edge).
function groundMask(plan: Plan): Uint8Array {
  const { w, h } = plan;
  const cuts = slotCells(plan);
  const edge = (i: number) => {
    const x = i % w;
    const y = (i - x) / w;
    return x === 0 || y === 0 || x === w - 1 || y === h - 1;
  };
  return Uint8Array.from(plan.cell, (c, i) => (c === FLOOR || c === LIQUID || cuts.has(i) || (plan.walls === 'ring' && c === WALL && !edge(i)) ? 1 : 0));
}

// v1 paintWalls: the template piece of every non-floor cell of `cls` (null on floor and on `open` cuts).
function piecesOf(cls: Uint8Array, cuts: Set<number>, width: number, height: number): (string | null)[] {
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < width && y < height ? cls[y * width + x] : CLS_VOID);
  const open = (x: number, y: number) => at(x, y) === CLS_FLOOR || cuts.has(y * width + x);
  const face = (x: number, y: number) => at(x, y) === CLS_START || at(x, y) === CLS_END;
  const piece: (string | null)[] = new Array(width * height).fill(null);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (cls[i] === CLS_FLOOR || cuts.has(i)) continue;
      const w = open(x - 1, y);
      const e = open(x + 1, y);
      if (cls[i] === CLS_VOID) piece[i] = 'void_fill';
      else if (cls[i] === CLS_END) piece[i] = w && e ? 'pier_face_end' : w ? 'face_end_west' : e ? 'face_end_east' : 'face_end';
      else if (cls[i] === CLS_START) piece[i] = w && e ? 'pier_face_start' : w ? 'mass_face_start_west' : e ? 'mass_face_start_east' : 'mass_face_start';
      else {
        const n = at(x, y - 1) === CLS_FLOOR;
        const cw = w || face(x - 1, y);
        const ce = e || face(x + 1, y);
        piece[i] = cw && ce ? (n ? 'pier_north_cap' : 'pier_run') : n ? (cw ? 'mass_cap_north_west' : ce ? 'mass_cap_north_east' : 'mass_cap_north') : cw ? 'mass_west' : ce ? 'mass_east' : 'mass_interior';
      }
    }
  }
  return piece;
}

// A mass plan's classification (CLS_* per cell), with its wall slots read as rock (v1 classified before cutting).
const classifyPlan = (plan: Plan): Uint8Array => classifyMass(massFloor(plan), plan.w, plan.h, plan.rockDepth ?? 1);

// Every cell's template piece name on a mass plan.
const massPieces = (plan: Plan): (string | null)[] => piecesOf(classifyPlan(plan), slotCells(plan), plan.w, plan.h);

// A ring plan's pieces, an attic's long sides (its north and south runs, between the corners) redrawn by the mass
// painter one cell thick: the north run a face end, the south run a mass cap, so the roof slope reads as a low wall.
function ringPieces(plan: Plan, salt: string): { piece: (string | null)[]; role: Uint8Array; problems: string[] } {
  const ring = classifyRing(plan, salt);
  if (!plan.footprint?.attic) return ring;
  const { w, h } = plan;
  const floor = Uint8Array.from(plan.cell, (c) => (c === FLOOR || c === LIQUID ? 1 : 0));
  const mass = piecesOf(classifyMass(floor, w, h, plan.rockDepth ?? 1), new Set(), w, h);
  for (const y of [0, h - 1]) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (plan.cell[i] !== WALL || !mass[i] || mass[i] === 'void_fill') continue;
      ring.piece[i] = mass[i];
      ring.role[i] = ROLE_RING;
    }
  }
  return ring;
}

// The plan's walls as template gids (the `structures` layer before the skin), each cell's role (lib/rooms/
// paint-ring.ts ROLE_*), and the cells no piece can draw (ring plans: the junction rule).
function paintWalls(plan: Plan, salt: string): { gids: number[]; role: Uint8Array; problems: string[] } {
  const sheet = templateSheet();
  const { piece, role, problems } =
    plan.walls === 'mass'
      ? (() => {
          const p = massPieces(plan);
          return { piece: p, role: Uint8Array.from(p, (name) => (name && name !== 'void_fill' ? ROLE_RING : ROLE_NONE)), problems: [] as string[] };
        })()
      : ringPieces(plan, salt);
  const gids = piece.map((name) => {
    if (!name) return 0;
    const gid = sheet.gid.get(name);
    if (gid === undefined) throw new Error(`paint-mass: no piece '${name}' in ${TEMPLATE_URL}`);
    return gid;
  });
  return { gids, role, problems };
}

// The classification as text (`.` floor, `c` cap, `s` face start, `e` face end, ` ` void, `D` a wall-slot cut),
// for scripts/check-rooms.ts.
function classifyAscii(plan: Plan): string {
  const cls = classifyPlan(plan);
  const cuts = slotCells(plan);
  const chars = ['.', 'c', 's', 'e', ' '];
  const rows: string[] = [];
  for (let y = 0; y < plan.h; y++) {
    let row = '';
    for (let x = 0; x < plan.w; x++) row += cuts.has(y * plan.w + x) ? 'D' : chars[cls[y * plan.w + x]];
    rows.push(row.trimEnd());
  }
  return rows.join('\n');
}

export { CLS_CAP, CLS_END, CLS_FLOOR, CLS_START, CLS_VOID, classifyAscii, classifyMass, classifyPlan, fillThinWalls, groundMask, massFloor, massPieces, paintWalls, slotCells };
