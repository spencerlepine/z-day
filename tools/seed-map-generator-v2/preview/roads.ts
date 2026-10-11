// Roads overlay (lib/roads/): every route over the overworld, as a line along its tiles.
//   tier 0 natural  white dashes (nothing drawn on the ground)
//   1 path orange · 2 track yellow · 3 road light grey · 4 highway red · branches pink
//   a partial route's undrawn stretch as natural; an area-to-area route green (dashed while undrawn)
//   reserved        a faint magenta wash over the keep-clear band (no buildings or props)
//   cells           a cyan cross at each biome cell's centroid, cyan lines for the links between them

export interface RoadRoute {
  tier: number;
  kind: 'natural' | 'area' | 'branch' | 'paved';
  from: string;
  to: string;
  path: number[];
  span: [number, number];
}
export interface RoadsData {
  x: number;
  y: number;
  width: number;
  height: number;
  cells: { key: string; biome: string; x: number; y: number }[];
  links: string[][];
  routes: RoadRoute[];
  reserved: number[];
  stats: Record<string, unknown>;
}

const TIER_COLOR = ['rgba(255,255,255,.85)', '#ff8c28', '#ffe13c', '#e6e6eb', '#ff3232'];
const BRANCH_COLOR = '#ff78c8';
const AREA_COLOR = '#7dff9a';
const RESERVED_TINT = [255, 60, 200, 0.22];
const CELL_COLOR = 'rgba(0,255,255,.8)';
const T = 16;

function createRoadsOverlay(roads: RoadsData) {
  const { width: w, height: h } = roads;
  const wash = new OffscreenCanvas(w, h);
  const img = new ImageData(w, h);
  roads.reserved.forEach((v, i) => v && img.data.set([RESERVED_TINT[0]!, RESERVED_TINT[1]!, RESERVED_TINT[2]!, RESERVED_TINT[3]! * 255], i * 4));
  wash.getContext('2d')!.putImageData(img, 0, 0);
  const at = (i: number): [number, number] => [(i % w) + 0.5, Math.floor(i / w) + 0.5];

  // Each route as up to three runs: undrawn before its span, drawn, undrawn after.
  const runs = roads.routes.flatMap((r) => {
    const drawn = r.tier > 0;
    const color = r.kind === 'area' ? AREA_COLOR : r.kind === 'branch' ? BRANCH_COLOR : TIER_COLOR[r.tier]!;
    const undrawn = r.kind === 'area' ? AREA_COLOR : TIER_COLOR[0]!;
    const [a, b] = r.span;
    return [
      { tiles: r.path.slice(0, a + 1), color: undrawn, dashed: true },
      { tiles: r.path.slice(a, b + 1), color: drawn ? color : undrawn, dashed: !drawn, tier: r.tier },
      { tiles: r.path.slice(b), color: undrawn, dashed: true },
    ].filter((run) => run.tiles.length > 1);
  });
  runs.sort((p, q) => (p.tier ?? 0) - (q.tier ?? 0));
  const byKey = new Map(roads.cells.map((c) => [c.key, c]));

  function draw(ctx: CanvasRenderingContext2D, cam: { x: number; y: number }, s: number, dpr: number) {
    const k = T * s;
    const ox = (roads.x * T - cam.x) * s;
    const oy = (roads.y * T - cam.y) * s;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(wash, ox, oy, w * k, h * k);
    ctx.setTransform(k, 0, 0, k, ox, oy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.strokeStyle = CELL_COLOR;
    ctx.lineWidth = Math.max(1 * dpr, k * 0.1) / k;
    ctx.setLineDash([6 * dpr / k, 6 * dpr / k]);
    ctx.beginPath();
    for (const [a, b] of roads.links) {
      const p = byKey.get(a!);
      const q = byKey.get(b!);
      if (!p || !q) continue;
      ctx.moveTo(p.x + 0.5, p.y + 0.5);
      ctx.lineTo(q.x + 0.5, q.y + 0.5);
    }
    ctx.stroke();

    for (const run of runs) {
      ctx.strokeStyle = run.color;
      ctx.lineWidth = Math.max((run.dashed ? 1.5 : 2.5) * dpr, k * (run.dashed ? 0.25 : 0.45)) / k;
      ctx.setLineDash(run.dashed ? [4 * dpr / k, 4 * dpr / k] : []);
      ctx.beginPath();
      run.tiles.forEach((t, n) => (n ? ctx.lineTo(...at(t)) : ctx.moveTo(...at(t))));
      ctx.stroke();
    }

    ctx.setLineDash([]);
    ctx.strokeStyle = CELL_COLOR;
    ctx.lineWidth = Math.max(2 * dpr, k * 0.2) / k;
    const r = Math.max(6 * dpr / k, 2);
    ctx.beginPath();
    for (const c of roads.cells) {
      ctx.moveTo(c.x + 0.5 - r, c.y + 0.5);
      ctx.lineTo(c.x + 0.5 + r, c.y + 0.5);
      ctx.moveTo(c.x + 0.5, c.y + 0.5 - r);
      ctx.lineTo(c.x + 0.5, c.y + 0.5 + r);
    }
    ctx.stroke();
    ctx.restore();
  }

  return { draw, hud: () => [`roads ${JSON.stringify(roads.stats)}`] };
}

// The overlay, shown while the bar's `roads` box is ticked (or toggled with `r`).
function mountRoads(roads: RoadsData, redraw: () => void) {
  const box = document.getElementById('roads') as HTMLInputElement;
  const overlay = createRoadsOverlay(roads);
  box.onchange = () => {
    redraw();
    box.blur();
  };
  addEventListener('keydown', (e) => {
    if (e.key !== 'r' || (e.target as HTMLElement).tagName === 'SELECT') return;
    box.checked = !box.checked;
    redraw();
  });
  return {
    draw: (...args: Parameters<typeof overlay.draw>) => box.checked && overlay.draw(...args),
    hud: () => (box.checked ? overlay.hud() : []),
  };
}

export { mountRoads };

// The transitions overlay (./transitions.ts) is mounted beside this one.
export { mountTransitions } from './transitions.ts';
