// Transitions overlay (lib/transitions.ts): every `area_exit` zone of the overworld areas filled yellow and outlined
// as one shape, small or large, tagged with its size class and the area it leads to once zoomed in. Shown while the bar's `transitions`
// box is ticked (or toggled with `t`).
const T = 16;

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
  indoor: boolean;
}

// Loads every overworld map's transitions from `dir` (the written map files), then draws them over the overworld.
async function mountTransitions(redraw: () => void, dir: string, maps: Placed[]) {
  const box = document.getElementById('transitions') as HTMLInputElement;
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
  function draw(ctx: CanvasRenderingContext2D, cam: { x: number; y: number; zoom: number }, s: number, dpr: number) {
    if (!box.checked) return;
    ctx.font = `${11 * dpr}px monospace`;
    const px = (m: { x: number }, x: number) => ((m.x + x) * T - cam.x) * s;
    const py = (m: { y: number }, y: number) => ((m.y + y) * T - cam.y) * s;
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
