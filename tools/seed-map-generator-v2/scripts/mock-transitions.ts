// Rough mockups of transition shapes between linked areas (fake terrain, no map algorithm), to compare ideas fast.
// Round 3: land links leave by a tide line (an arc round the area's middle, deepest facing the neighbour) and
// road links by a cove where the road actually crosses the border. Five areas, seven links, real-ish roads
// (wandering, with dead-end spurs to buildings), and walkers from each area's spawn: one down every road, one
// wandering off-road toward every land neighbour, one toward a stretch of border with no exit. Every exit is
// in its pair's colour (both ends match); faint purple is the border barrier still to come (out of scope).
// Walker trails are white dots, ending on a dot in the colour of the exit they hit (black: the wrong exit).
// One image per iteration → preview/renders/transition-mocks-3-<n>.png
//   node scripts/mock-transitions.ts
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

import { hashAt } from '../lib/random.ts';

const S = 2; // pixels per tile
const VIEW = { x: -24, y: -64, w: 572, h: 352 }; // world tiles shown
const DEG = Math.PI / 180;
const WALK = 3.75; // tiles a second (PLAYER_STATS.speed 60 px/s over 16 px tiles)

type Point = { x: number; y: number };
interface Area {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Link {
  a: string;
  b: string;
  road: number; // the road's width in tiles, 0 for none (a land link)
}
const AREAS: Area[] = [
  { id: 'A', x: 0, y: 0, w: 120, h: 120 },
  { id: 'B', x: 200, y: -40, w: 140, h: 110 },
  { id: 'C', x: 40, y: 190, w: 100, h: 90 },
  { id: 'D', x: 220, y: 150, w: 160, h: 120 },
  { id: 'E', x: 420, y: 20, w: 100, h: 100 },
];
const LINKS: Link[] = [
  { a: 'A', b: 'B', road: 3 },
  { a: 'A', b: 'C', road: 0 },
  { a: 'A', b: 'D', road: 5 },
  { a: 'B', b: 'D', road: 0 },
  { a: 'B', b: 'E', road: 3 },
  { a: 'D', b: 'E', road: 0 },
  { a: 'C', b: 'D', road: 5 },
];
const byId = new Map(AREAS.map((a) => [a.id, a]));
const mid = (a: Area): Point => ({ x: a.x + a.w / 2, y: a.y + a.h / 2 });
const inArea = (p: Point) => AREAS.find((a) => p.x >= a.x && p.y >= a.y && p.x < a.x + a.w && p.y < a.y + a.h);

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function vnoise(seed: string, x: number, y: number, scale: number): number {
  const [gx, gy] = [Math.floor(x / scale), Math.floor(y / scale)];
  const [sx, sy] = [smooth(0, 1, x / scale - gx), smooth(0, 1, y / scale - gy)];
  const h = (i: number, j: number) => hashAt(seed, gx + i, gy + j);
  return (h(0, 0) * (1 - sx) + h(1, 0) * sx) * (1 - sy) + (h(0, 1) * (1 - sx) + h(1, 1) * sx) * sy;
}
// Noise round a circle (wraps cleanly at 360°), `waves` bumps per turn.
const ring = (seed: string, theta: number, waves: number): number => vnoise(seed, Math.cos(theta) * waves + 9, Math.sin(theta) * waves + 9, 1);
const angDiff = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
const hsl = (h: number, s: number, l: number): [number, number, number] => {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))) as [number, number, number];
};
const PAIR = LINKS.map((_, i) => hsl((i * 360) / LINKS.length + 50, 0.95, 0.58));

// The area's own stretched polar coordinates: angle from the middle, and a radius 0 in the middle, 1 at the
// middle of a side, ~1.15 in a corner — a constant radius is a rounded square, concave from inside.
const polar = (a: Area, wx: number, wy: number) => {
  const [nx, ny] = [(wx + 0.5 - a.x - a.w / 2) / (a.w / 2), (wy + 0.5 - a.y - a.h / 2) / (a.h / 2)];
  const [dx, dy] = [Math.abs(nx), Math.abs(ny)];
  return { theta: Math.atan2(ny, nx), r: Math.max(dx, dy) * 0.65 + Math.hypot(dx, dy) * 0.35 };
};
const edge = (a: Area, wx: number, wy: number) => Math.min(wx - a.x, wy - a.y, a.x + a.w - 1 - wx, a.y + a.h - 1 - wy);

// Fake terrain: grass, forest blobs and ponds; a few buildings round each area's hub.
type Kind = 'grass' | 'forest' | 'water';
const kind = (x: number, y: number): Kind => {
  if (vnoise('mock:water', x, y, 30) > 0.8) return 'water';
  return vnoise('mock:forest', x, y, 14) * 0.7 + vnoise('mock:forest2', x, y, 5) * 0.3 > 0.63 ? 'forest' : 'grass';
};
const COLOUR: Record<Kind, [number, number, number]> = { grass: [86, 112, 70], forest: [44, 70, 44], water: [58, 88, 120] };
const hub = (a: Area): Point => ({ x: Math.round(mid(a).x + (hashAt(`${a.id}:hx`, 0, 0) - 0.5) * 16), y: Math.round(mid(a).y + (hashAt(`${a.id}:hy`, 0, 0) - 0.5) * 16) });

// A wandering road, as dense points (a tile or less apart).
function wander(seed: string, from: Point, to: Point, amp: number): Point[] {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const [ux, uy] = [(to.x - from.x) / len, (to.y - from.y) / len];
  const [f, ph] = [1 + hashAt(seed, 1, 0) * 1.5, hashAt(seed, 2, 0) * 6];
  return Array.from({ length: Math.ceil(len * 2) + 1 }, (_, i) => {
    const s = i / Math.ceil(len * 2);
    const off = Math.sin(Math.PI * s) * amp * Math.sin(2 * Math.PI * f * s + ph);
    return { x: from.x + ux * len * s - uy * off, y: from.y + uy * len * s + ux * off };
  });
}
const ROADS = LINKS.map((l, i) => (l.road ? wander(`road:${i}`, hub(byId.get(l.a)!), hub(byId.get(l.b)!), 22) : []));
// Dead-end spurs from each hub to a building, and the buildings themselves.
const SPURS = AREAS.map((a) => {
  const ang = hashAt(`${a.id}:spur`, 0, 0) * 2 * Math.PI;
  const h = hub(a);
  return wander(`spur:${a.id}`, h, { x: h.x + Math.cos(ang) * a.w * 0.3, y: h.y + Math.sin(ang) * a.h * 0.3 }, 5);
});
const BUILDINGS = AREAS.flatMap((a, k) => {
  const h = hub(a);
  const end = SPURS[k]!.at(-1)!;
  return [
    { x: Math.round(end.x) - 4, y: Math.round(end.y) - 4, w: 8, h: 7 },
    ...[0, 1, 2].map((b) => ({ x: h.x + Math.round((hashAt(`${a.id}:bx`, b, 0) - 0.5) * 30) - 3, y: h.y + Math.round((hashAt(`${a.id}:by`, b, 0) - 0.5) * 30) - 3, w: 6 + b, h: 5 + b })),
  ];
});
const building = (x: number, y: number) => BUILDINGS.some((b) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h);
const roadAt = new Map<string, number>(); // world tile → road width
for (const [i, pts] of [...ROADS, ...SPURS].entries()) {
  const w = i < ROADS.length ? LINKS[i]!.road : 3;
  for (const p of pts) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.hypot(dx, dy) <= w / 2) roadAt.set(`${Math.round(p.x) + dx},${Math.round(p.y) + dy}`, w);
}

// One exit's claim on an area: an arc of angles round `theta`, zone from radius `R(d)` out (d = angle off `theta`).
interface Claim {
  link: number;
  kind: 'tide' | 'cove';
  theta: number;
  half: number;
  R: (d: number, theta: number) => number;
}
interface Ctx {
  area: Area;
  ends: { link: number; other: Area; toward: number; road: Point[] | null; crossing: number | null }[];
}
interface Iteration {
  name: string;
  claims: (c: Ctx) => Claim[];
  gap: number; // angle kept clear (headland) between two exits' arcs
  headland: boolean; // the gap is a solid barrier, not just the faint future rim
  roadDoor: boolean; // a road is cut through its own link's tide, which then only triggers at the border
  shoulders: boolean; // barriers flare along a road's last stretch into its cove
}
const tide = (c: Ctx, e: Ctx['ends'][number]): Claim => ({
  link: e.link,
  kind: 'tide',
  theta: e.toward,
  half: 60 * DEG,
  R: (d, th) => 1 - 0.3 * (1 - smooth(40 * DEG, 60 * DEG, d)) + (ring(`${c.area.id}:tide`, th, 5) - 0.5) * 0.1,
});
// A cove where the road crosses the border, about the road's width + 14 tiles across.
const cove = (c: Ctx, e: Ctx['ends'][number]): Claim => {
  const half = Math.max(8 * DEG, ((LINKS[e.link]!.road + 14) / 2 / (Math.min(c.area.w, c.area.h) / 2)) * 0.9);
  return { link: e.link, kind: 'cove', theta: e.crossing!, half, R: (d) => 0.8 + 0.5 * smooth(half * 0.6, half, d) };
};

const ITERATIONS: Iteration[] = [
  {
    // 1 — two kinds side by side: a land link is a tide facing its neighbour, a road link only a cove where its
    // road crosses the border. A cove outranks a tide: the tide gives way round it, with a narrow gap between.
    name: 'coves at the road, tides by the line',
    claims: (c) => c.ends.map((e) => (e.road ? cove(c, e) : tide(c, e))),
    gap: 6 * DEG,
    headland: false,
    roadDoor: false,
    shoulders: false,
  },
  {
    // 2 — a road link is a land link with a road through it: it gets the full tide facing its neighbour, the road
    // cut through it to a small door at the border (and its own cove too if the road leaves outside the tide).
    // Off the road you hit the tide early; on it you walk all the way out.
    name: 'road through the tide: every link a tide, roads cut a lane to a door',
    claims: (c) => c.ends.flatMap((e) => {
      const t = tide(c, e);
      return e.road && e.crossing !== null && angDiff(e.crossing, t.theta) > t.half ? [t, cove(c, e)] : [t];
    }),
    gap: 6 * DEG,
    headland: false,
    roadDoor: true,
    shoulders: false,
  },
  {
    // 3 — routes: like 1, but every gap between two exits is a solid headland, and a road's last stretch is
    // walled on both sides, flaring into its cove — a route mouth. Land tides stay open; the rest is barrier.
    name: 'route mouths: walled road funnels + headlands between every exit',
    claims: (c) => c.ends.map((e) => (e.road ? cove(c, e) : tide(c, e))),
    gap: 10 * DEG,
    headland: true,
    roadDoor: false,
    shoulders: true,
  },
];

// Glyphs 3×5, rows top to bottom.
const FONT: Record<string, string> = {
  1: '010110010010111', 2: '111001111100111', 3: '111001111001111',
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
};

function render(n: number, it: Iteration): { file: string; log: string[] } {
  const [pw, ph] = [VIEW.w * S, VIEW.h * S];
  const png = new PNG({ width: pw, height: ph });
  const put = (x: number, y: number, r: number, g: number, b: number, a = 1) => {
    if (x < 0 || y < 0 || x >= pw || y >= ph) return;
    const i = (y * pw + x) * 4;
    png.data[i] = png.data[i]! * (1 - a) + r * a;
    png.data[i + 1] = png.data[i + 1]! * (1 - a) + g * a;
    png.data[i + 2] = png.data[i + 2]! * (1 - a) + b * a;
    png.data[i + 3] = 255;
  };
  const tile = (wx: number, wy: number, [r, g, b]: [number, number, number], a = 1) => {
    const [x0, y0] = [(wx - VIEW.x) * S, (wy - VIEW.y) * S];
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) put(x0 + px, y0 + py, r, g, b, a);
  };
  const glyph = (ch: string, x: number, y: number, size: number) => {
    const g = FONT[ch]!;
    for (let i = 0; i < 15; i++) if (g[i] === '1') for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) put(x + (i % 3) * size + px, y + Math.floor(i / 3) * size + py, 255, 255, 255);
  };
  const dim = (wx: number, wy: number) => (inArea({ x: wx, y: wy }) ? 1 : 0.35);

  // Ground, roads, buildings.
  for (let wy = VIEW.y; wy < VIEW.y + VIEW.h; wy++) {
    for (let wx = VIEW.x; wx < VIEW.x + VIEW.w; wx++) {
      const k = dim(wx, wy);
      const [r, g, b] = roadAt.has(`${wx},${wy}`) ? [150, 125, 90] : building(wx, wy) ? [175, 168, 158] : COLOUR[kind(wx, wy)];
      tile(wx, wy, [r * k, g * k, b * k]);
    }
  }

  // Lay each area: per world tile, its exit (link index) and barrier.
  const zone = new Map<string, number>();
  const wall = new Map<string, number>(); // 1 faint future rim, 2 solid
  const mouth = new Map<string, number>();
  for (const area of AREAS) {
    const ends = LINKS.flatMap((l, link) => (l.a === area.id || l.b === area.id ? [link] : [])).map((link) => {
      const l = LINKS[link]!;
      const other = byId.get(l.a === area.id ? l.b : l.a)!;
      const [m, o] = [mid(area), mid(other)];
      const road = l.road ? (l.a === area.id ? ROADS[link]! : [...ROADS[link]!].reverse()) : null;
      // Where the road leaves: its last point inside the area, as an angle.
      let crossing: number | null = null;
      if (road) {
        const k = road.findIndex((p) => !(p.x >= area.x && p.y >= area.y && p.x < area.x + area.w && p.y < area.y + area.h));
        crossing = polar(area, road[Math.max(0, k - 1)]!.x, road[Math.max(0, k - 1)]!.y).theta;
      }
      return { link, other, toward: Math.atan2((o.y - m.y) / (area.h / 2), (o.x - m.x) / (area.w / 2)), road, crossing };
    });
    const claims = it.claims({ area, ends });
    const rank = (c: Claim) => (c.kind === 'cove' ? 1 : 0);
    const roadDist = (link: number, wx: number, wy: number) => Math.min(...(ends.find((e) => e.link === link)?.road ?? []).filter((_, i) => i % 2 === 0).map((p) => Math.hypot(p.x - wx - 0.5, p.y - wy - 0.5)));
    for (let wy = area.y; wy < area.y + area.h; wy++) {
      for (let wx = area.x; wx < area.x + area.w; wx++) {
        const { theta, r } = polar(area, wx, wy);
        const key = `${wx},${wy}`;
        let got: Claim | null = null;
        let inGap = false;
        for (const c of [...claims].sort((p, q) => rank(q) - rank(p))) {
          const d = angDiff(theta, c.theta);
          if (d >= c.half) continue;
          // A rival's arc (another link) that outranks this one, or is laid first among equals, keeps a gap round it.
          const rival = claims.some((o) => o !== c && o.link !== c.link && (rank(o) > rank(c) || (rank(o) === rank(c) && claims.indexOf(o) < claims.indexOf(c))) && angDiff(theta, o.theta) < o.half + it.gap);
          if (rival) {
            inGap = true;
            continue;
          }
          if (r >= c.R(d, theta)) {
            got = c;
            break;
          }
        }
        if (got && it.roadDoor && got.kind === 'tide' && LINKS[got.link]!.road && edge(area, wx, wy) >= 3 && roadDist(got.link, wx, wy) <= LINKS[got.link]!.road / 2 + 3) got = null;
        if (got) {
          zone.set(key, got.link);
          if (edge(area, wx, wy) === 0) mouth.set(`${area.id}:${got.link}`, (mouth.get(`${area.id}:${got.link}`) ?? 0) + 1);
          continue;
        }
        if (it.headland && inGap && r >= 0.78) wall.set(key, 2);
        else if (r >= 0.94) wall.set(key, 1);
      }
    }
    // Shoulders: the last stretch of each road, walled both sides, the walls drawing back as they near the cove.
    if (it.shoulders) {
      for (const e of ends) {
        if (!e.road) continue;
        for (let wy = area.y; wy < area.y + area.h; wy++) {
          for (let wx = area.x; wx < area.x + area.w; wx++) {
            const { theta, r } = polar(area, wx, wy);
            if (r < 0.58 || zone.has(`${wx},${wy}`) || angDiff(theta, e.crossing!) > 40 * DEG) continue;
            const off = LINKS[e.link]!.road / 2 + 4 + 8 * smooth(0.6, 0.85, r);
            const d = roadDist(e.link, wx, wy);
            if (d >= off && d < off + 3) wall.set(`${wx},${wy}`, 2);
          }
        }
      }
    }
  }
  for (const [key, w] of wall) {
    const [x, y] = key.split(',').map(Number) as [number, number];
    tile(x, y, [130, 80, 160], w === 2 ? 0.9 : 0.4);
  }
  for (const [key, link] of zone) {
    const [x, y] = key.split(',').map(Number) as [number, number];
    const rim = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([a, b]) => zone.get(`${a},${b}`) !== link && inArea({ x: a!, y: b! }));
    tile(x, y, PAIR[link]!, rim ? 1 : 0.42);
  }

  // Ghosts across the gaps: a road link's along its road, as wide as its mouths; a land link's between the middles.
  LINKS.forEach((l, link) => {
    const [wa, wb] = [mouth.get(`${l.a}:${link}`) ?? 6, mouth.get(`${l.b}:${link}`) ?? 6].map((w) => Math.min(60, w)) as [number, number];
    const seen = new Set<string>();
    const paint = (x: number, y: number) => {
      const key = `${x},${y}`;
      if (seen.has(key) || inArea({ x, y })) return;
      seen.add(key);
      tile(x, y, PAIR[link]!, 0.2);
    };
    if (l.road) {
      const pts = ROADS[link]!;
      pts.forEach((p, i) => {
        const w = (wa + (wb - wa) * (i / pts.length)) / 2;
        for (let dy = -w; dy <= w; dy++) for (let dx = -w; dx <= w; dx++) if (Math.hypot(dx, dy) <= w) paint(Math.round(p.x + dx), Math.round(p.y + dy));
      });
    } else {
      const [m, o] = [mid(byId.get(l.a)!), mid(byId.get(l.b)!)];
      const len = Math.hypot(o.x - m.x, o.y - m.y);
      const [ux, uy] = [(o.x - m.x) / len, (o.y - m.y) / len];
      for (let wy = VIEW.y; wy < VIEW.y + VIEW.h; wy++) {
        for (let wx = VIEW.x; wx < VIEW.x + VIEW.w; wx++) {
          const [px, py] = [wx + 0.5 - m.x, wy + 0.5 - m.y];
          const s = (px * ux + py * uy) / len;
          if (s >= 0 && s <= 1 && Math.abs(px * uy - py * ux) <= (wa + (wb - wa) * s) / 2) paint(wx, wy);
        }
      }
    }
  });

  // Walkers from each hub: down every road, off-road toward every land neighbour, and toward the widest stretch
  // of border with no exit. Each stops at the first exit or barrier it meets.
  const log: string[] = [];
  const blocked = (x: number, y: number) => kind(x, y) === 'water' || building(x, y) || wall.get(`${x},${y}`) === 2;
  const dot = (p: Point, c: [number, number, number], size = 1) => {
    for (let dy = -size; dy <= size; dy++) for (let dx = -size; dx <= size; dx++) tile(Math.round(p.x) + dx, Math.round(p.y) + dy, c);
  };
  for (const area of AREAS) {
    const h = hub(area);
    const report = (label: string, want: number | null, trail: Point[]) => {
      trail.forEach((p, i) => i % 3 === 0 && tile(Math.round(p.x), Math.round(p.y), [255, 255, 255], 0.9));
      const end = trail.at(-1)!;
      const hit = zone.get(`${Math.round(end.x)},${Math.round(end.y)}`);
      const ok = hit !== undefined && (want === null || hit === want);
      dot(end, hit === undefined ? [200, 200, 200] : ok ? PAIR[hit]! : [0, 0, 0], 3);
      const where = hit === undefined ? 'no exit (barrier / stopped)' : `→ ${LINKS[hit]!.a === area.id ? LINKS[hit]!.b : LINKS[hit]!.a}${want !== null && hit !== want ? '  WRONG EXIT' : ''}`;
      log.push(`  ${area.id} ${label.padEnd(18)} ${String(trail.length).padStart(3)} tiles  ${(trail.length / WALK).toFixed(0).padStart(2)} s  ${where}`);
    };
    const ends = LINKS.flatMap((l, link) => (l.a === area.id || l.b === area.id ? [link] : []));
    for (const link of ends) {
      const l = LINKS[link]!;
      const other = byId.get(l.a === area.id ? l.b : l.a)!;
      if (l.road) {
        const pts = l.a === area.id ? ROADS[link]! : [...ROADS[link]!].reverse();
        const trail: Point[] = [];
        for (const p of pts) {
          if (trail.length && Math.hypot(p.x - trail.at(-1)!.x, p.y - trail.at(-1)!.y) < 1) continue;
          trail.push(p);
          if (zone.has(`${Math.round(p.x)},${Math.round(p.y)}`) || !inArea(p)) break;
        }
        report(`road to ${other.id}`, link, trail);
      } else {
        const o = mid(other);
        report(`wander to ${other.id}`, link, walk(`${area.id}:${link}`, h, Math.atan2(o.y - h.y, o.x - h.x)));
      }
    }
    // The widest stretch of border with no exit's arc, by angle from the hub.
    const toward = ends.map((link) => {
      const o = mid(byId.get(LINKS[link]!.a === area.id ? LINKS[link]!.b : LINKS[link]!.a)!);
      return Math.atan2(o.y - h.y, o.x - h.x);
    }).sort((a, b) => a - b);
    let [gapAt, gapSize] = [0, -1];
    toward.forEach((t, i) => {
      const next = i + 1 < toward.length ? toward[i + 1]! : toward[0]! + 2 * Math.PI;
      if (next - t > gapSize) [gapAt, gapSize] = [t + (next - t) / 2, next - t];
    });
    report('explore (no exit)', null, walk(`${area.id}:x`, h, gapAt));

    function walk(seed: string, from: Point, heading: number): Point[] {
      const trail: Point[] = [{ ...from }];
      let p = { ...from };
      for (let t = 0; t < 400; t++) {
        const want = heading + (vnoise(seed, t, 0, 18) - 0.5) * 70 * DEG;
        let moved = false;
        for (const turn of [0, 25, -25, 50, -50, 80, -80].map((v) => v * DEG)) {
          const q = { x: p.x + Math.cos(want + turn), y: p.y + Math.sin(want + turn) };
          // A walker starting on a blocked tile (a hub under a building) may step off it.
          if ((blocked(Math.round(q.x), Math.round(q.y)) && !blocked(Math.round(p.x), Math.round(p.y))) || !inArea(q)) continue;
          p = q;
          moved = true;
          break;
        }
        if (!moved) break;
        trail.push(p);
        if (zone.has(`${Math.round(p.x)},${Math.round(p.y)}`) || (wall.has(`${Math.round(p.x)},${Math.round(p.y)}`) && wall.get(`${Math.round(p.x)},${Math.round(p.y)}`) === 1)) break;
      }
      return trail;
    }
    dot(h, [255, 255, 255], 2);
  }

  for (const a of AREAS) {
    for (let x = 0; x < a.w; x++) for (const y of [a.y, a.y + a.h - 1]) tile(a.x + x, y, [255, 255, 255], 0.5);
    for (let y = 0; y < a.h; y++) for (const x of [a.x, a.x + a.w - 1]) tile(x, a.y + y, [255, 255, 255], 0.5);
    glyph(a.id, (a.x - VIEW.x) * S + 6, (a.y - VIEW.y) * S + 6, 4);
  }
  glyph(String(n), 10, 10, 7);

  const file = path.join(import.meta.dirname, `../preview/renders/transition-mocks-3-${n}.png`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PNG.sync.write(png));
  return { file, log };
}

ITERATIONS.forEach((it, i) => {
  const { file, log } = render(i + 1, it);
  console.log(`${i + 1} ${it.name}\n${log.join('\n')}\n  ${file}`);
});
