// Transitions overlay (lib/transitions.ts): every `area_exit` zone of the overworld areas filled yellow and outlined
// as one shape, small or large, tagged with its size class and the area it leads to once zoomed in. Shown while the bar's `links`
// box is ticked (or toggled with `t`). Between two linked areas (the graph's links) a ghost of the corridor is
// drawn faintly: a band along the line between their middles across the gap no map covers, tapering from one
// end's mouth (its exit tiles on the border, `GHOST` tiles with none) to the other's (a prototype only, nobody
// walks there).

const T = 16;
const GHOST = 24; // tiles across a corridor's mouth on a map with no exits toward its partner

// An invisible `area_exit` transition: a rectangle of tiles, map-local.
export interface Exit {
  x: number;
  y: number;
  width: number;
  height: number;
  destination: string;
  size?: string;
  arrival?: { x: number; y: number };
}

interface Placed {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  indoor: boolean;
}

// Loads every overworld map's transitions from `dir` (the written map files), then draws them, and a ghost
// per link in `links`, over the overworld.
async function mountTransitions(redraw: () => void, dir: string, maps: Placed[], links: { from: string; to: string }[]) {
  const box = document.getElementById('node-links') as HTMLInputElement;
  box.onchange = () => {
    redraw();
    box.blur();
  };
  addEventListener('keydown', (e) => {
    if (e.key !== 't' || (e.target as HTMLElement).tagName === 'SELECT') return;
    box.checked = !box.checked;
    redraw();
  });
  // Per map, every zone tile with its destination (a zone is many row rects, so outlining each rect would stripe
  // it): tiles are filled, and only the edges facing a tile of another destination or none are stroked — the
  // chunk's own outline — each chunk in the colour of the room it leads to.
  // The colour keys on the unordered pair of maps, so the two ends of a link (A→B and B→A) match.
  const hue = (from: string, to: string) => [...[from, to].sort().join('|')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const areas = await Promise.all(
    maps.filter((m) => !m.indoor).map(async (m) => {
      const { interactables } = (await (await fetch(`${dir}/${m.id}.json`)).json()) as { interactables?: (Exit & { type: string })[] };
      const exits = (interactables ?? []).filter((i) => i.type === 'area_exit');
      const tiles = new Map<string, string>();
      for (const e of exits) for (let y = e.y; y < e.y + e.height; y++) for (let x = e.x; x < e.x + e.width; x++) tiles.set(`${x},${y}`, e.destination);
      const edges: [number, number, number, number, string][] = []; // x0, y0, x1, y1 in tiles, map-local, colour
      for (const [k, dest] of tiles) {
        const [x, y] = k.split(',').map(Number) as [number, number];
        const colour = `hsl(${hue(m.id, dest)},95%,58%)`;
        if (tiles.get(`${x},${y - 1}`) !== dest) edges.push([x, y, x + 1, y, colour]);
        if (tiles.get(`${x},${y + 1}`) !== dest) edges.push([x, y + 1, x + 1, y + 1, colour]);
        if (tiles.get(`${x - 1},${y}`) !== dest) edges.push([x, y, x, y + 1, colour]);
        if (tiles.get(`${x + 1},${y}`) !== dest) edges.push([x + 1, y, x + 1, y + 1, colour]);
      }
      return { id: m.id, x: m.x, y: m.y, exits, edges, hue };
    }),
  );
  // The ghosts, once per linked pair: world tiles within half the mouths' width of the line between the two
  // middles, outside both areas.
  const inBox = (m: Placed, x: number, y: number) => x >= m.x && y >= m.y && x < m.x + m.width && y < m.y + m.height;
  const byId = new Map(maps.map((m) => [m.id, m]));
  const exitsOf = new Map(areas.map((m) => [m.id, m.exits]));
  // Exit tiles toward `to` on map `id`'s border (at least 6, at most 60; `GHOST` with none).
  const mouth = (id: string, to: string) => {
    const m = byId.get(id)!;
    let n = 0;
    for (const e of exitsOf.get(id) ?? []) {
      if (e.destination !== to) continue;
      for (let y = e.y; y < e.y + e.height; y++) for (let x = e.x; x < e.x + e.width; x++) if (x === 0 || y === 0 || x === m.width - 1 || y === m.height - 1) n++;
    }
    return n ? Math.min(60, Math.max(6, n)) : GHOST;
  };
  const overworld = new Set(areas.map((m) => m.id));
  const pairs = new Map(links.filter((l) => overworld.has(l.from) && overworld.has(l.to) && l.from !== l.to).map((l) => [l.from, l.to].sort() as [string, string]).map((p) => [p.join('|'), p]));
  const ghosts = [...pairs.values()].map(([id, d]) => {
    const [a, b] = [byId.get(id)!, byId.get(d)!];
    const [ax, ay, bx, by] = [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
    const [wa, wb] = [mouth(a.id, b.id), mouth(b.id, a.id)];
    const pad = Math.max(wa, wb);
    const tiles = new Set<string>();
    for (let y = Math.floor(Math.min(ay, by)) - pad; y <= Math.max(ay, by) + pad; y++) {
      for (let x = Math.floor(Math.min(ax, bx)) - pad; x <= Math.max(ax, bx) + pad; x++) {
        const [px, py] = [x + 0.5 - ax, y + 0.5 - ay];
        const t = px * ux + py * uy;
        if (t >= 0 && t <= len && Math.abs(px * uy - py * ux) <= (wa + ((wb - wa) * t) / len) / 2 && !inBox(a, x, y) && !inBox(b, x, y)) tiles.add(`${x},${y}`);
      }
    }
    const edges: [number, number, number, number][] = [];
    for (const k of tiles) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      if (!tiles.has(`${x},${y - 1}`)) edges.push([x, y, x + 1, y]);
      if (!tiles.has(`${x},${y + 1}`)) edges.push([x, y + 1, x + 1, y + 1]);
      if (!tiles.has(`${x - 1},${y}`)) edges.push([x, y, x, y + 1]);
      if (!tiles.has(`${x + 1},${y}`)) edges.push([x + 1, y, x + 1, y + 1]);
    }
    return { hue: hue(id, d), tiles: [...tiles].map((k) => k.split(',').map(Number) as [number, number]), edges };
  });
  function draw(ctx: CanvasRenderingContext2D, cam: { x: number; y: number; zoom: number }, s: number, dpr: number) {
    if (!box.checked) return;
    ctx.font = `${11 * dpr}px monospace`;
    const px = (m: { x: number }, x: number) => ((m.x + x) * T - cam.x) * s;
    const py = (m: { y: number }, y: number) => ((m.y + y) * T - cam.y) * s;
    const origin = { x: 0, y: 0 };
    for (const g of ghosts) {
      ctx.fillStyle = `hsla(${g.hue},95%,58%,.12)`;
      for (const [x, y] of g.tiles) ctx.fillRect(px(origin, x), py(origin, y), T * s + 0.5, T * s + 0.5);
      ctx.strokeStyle = `hsla(${g.hue},95%,58%,.35)`;
      ctx.lineWidth = dpr;
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of g.edges) {
        ctx.moveTo(px(origin, x0), py(origin, y0));
        ctx.lineTo(px(origin, x1), py(origin, y1));
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const m of areas) {
      for (const e of m.exits) {
        const [sx, sy, w, h] = [px(m, e.x), py(m, e.y), e.width * T * s, e.height * T * s];
        if (sx > ctx.canvas.width || sy > ctx.canvas.height || sx + w < 0 || sy + h < 0) continue;
        ctx.fillStyle = `hsla(${m.hue(m.id, e.destination)},95%,58%,.3)`;
        ctx.fillRect(sx, sy, w, h);
      }
      ctx.lineWidth = 2 * dpr;
      for (const [x0, y0, x1, y1, colour] of m.edges) {
        ctx.strokeStyle = colour;
        ctx.beginPath();
        ctx.moveTo(px(m, x0), py(m, y0));
        ctx.lineTo(px(m, x1), py(m, y1));
        ctx.stroke();
      }
      if (cam.zoom < 0.5) continue;
      for (const e of m.exits) {
        if (!e.arrival) continue;
        ctx.fillStyle = `hsl(${m.hue(m.id, e.destination)},95%,58%)`;
        ctx.fillText(`${e.size ?? ''} → ${e.destination.slice(0, 3)}`, px(m, e.x) + 2 * dpr, py(m, e.y) - 3 * dpr);
      }
    }
  }
  return { draw };
}

export { mountTransitions };
