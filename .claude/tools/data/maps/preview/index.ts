// Map preview. Served from the repo root (`npm run preview`), so game assets live under /src/assets (art under /content/art).
//   overworld  the world grid (terrain + biome) with every overworld area drawn over it, outlined and titled
//   indoor     the indoor rooms of one storey (0 ground level, +1 a floor up, -1 a floor down; world-graph.json)
// Rendering is paged: only on-screen pages are built, a few rows per frame, at a resolution matching the zoom.

import { loadSheets } from './sheets.ts';
import { mountDepth, type DepthData } from './depth.ts';
import { mountRoads, mountTransitions, type RoadsData } from './roads.ts';
import { saveUrl, readUrl } from './url.ts';
import { storeysOf, storeyOptions, stepStorey } from './storeys.ts';

interface Layer {
  name: string;
  data: number[];
}
interface PreviewMap {
  id: string;
  name: string;
  indoor: boolean;
  storey: number;
  x: number;
  y: number;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  layers: Layer[];
  terrain?: boolean;
}
interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface View {
  key: string;
  maps: PreviewMap[];
  bounds: Bounds;
  ready: boolean;
}
interface Page {
  level: number;
  span: number;
  x0: number;
  y0: number;
  hits: PreviewMap[];
  row: number;
  done: boolean;
  canvas: OffscreenCanvas | null;
  ctx?: OffscreenCanvasRenderingContext2D;
  buf?: Float32Array | null;
  bytes: number;
}
interface WorldMap {
  id: string;
  name: string;
  indoor: boolean;
  globalPosistion?: { x: number; y: number };
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  layers: Layer[];
}
interface WorldGraph {
  nodes: { id: string; storey?: number }[];
  links: { from: string; to: string }[];
}
type Mode = 'overworld' | 'indoor';

const ASSETS = '/src/assets';
const MAPS_DIR = `${ASSETS}/maps`;
// The game streams the overworld as chunks; the generator also writes each area whole here (lib/paths.ts AREAS_DIR), for the tools.
const AREAS_DIR = '../output/areas';
const mapUrl = (id: string) => `${id.endsWith('_overworld') ? AREAS_DIR : MAPS_DIR}/${id}.json`;
const T = 16;
const PAGE_PX = 256; // every page is this many pixels square
const LEVELS = [1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32]; // page resolutions, as a fraction of 16 px a tile
const COLOR_LEVEL = 3; // from this level down a tile is one averaged colour
const CACHE_BYTES = 96 * 1024 * 1024; // page cache cap, in canvas pixels × 4
const FRAME_BUDGET_MS = 12; // page drawing allowed per frame
const OUTLINE_COLOR = 'rgba(255,255,255,.6)'; // area borders and links
const BACKDROP_DIM = 0.7; // how dark the overworld is under an indoor layer
const SPAWN_COLOR = '#3cdc5a'; // spawn point dots
const DOOR_COLOR = 'rgba(235,50,50,.9)'; // links leaving an indoor layer or its area

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const hud = document.getElementById('hud')!;
const warn = document.getElementById('warn')!;
const ui = { mode: document.getElementById('mode') as HTMLSelectElement, layer: document.getElementById('layer') as HTMLSelectElement };

const problems: string[] = [];
function report(msg: unknown) {
  problems.push(String(msg));
  warn.textContent = problems.slice(-20).join('\n');
  warn.style.display = 'block';
}
addEventListener('error', (e) => report(e.message));
addEventListener('unhandledrejection', (e) => report(e.reason?.stack ?? e.reason));

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const world = await getJson<{ terrain: PreviewMap; depth?: DepthData; roads?: RoadsData; objectSheets?: Parameters<typeof loadSheets>[1] }>('./world.json');
const graph = await getJson<WorldGraph>(`${MAPS_DIR}/world-graph.json`);
const maps: PreviewMap[] = (await Promise.all(graph.nodes.map(({ id }) => getJson<WorldMap>(mapUrl(id))))).map((m, i) => ({
  id: m.id,
  name: m.name,
  indoor: m.indoor,
  storey: graph.nodes[i]!.storey ?? 0,
  x: m.globalPosistion?.x ?? 0,
  y: m.globalPosistion?.y ?? 0,
  width: m.width,
  height: m.height,
  spawn: { x: m.spawnX, y: m.spawnY },
  layers: m.layers,
}));
const terrain = { ...world.terrain, id: 'terrain', terrain: true };
const depth = world.depth ? mountDepth(world.depth, () => requestDraw()) : null;
const [roads, transitions] = [world.roads ? mountRoads(world.roads, () => requestDraw()) : null, await mountTransitions(() => requestDraw(), AREAS_DIR, maps, graph.links)];

const { ensureSheets, sourceOf, colorOf } = await loadSheets(report, world.objectSheets);

// ---------------------------------------------------------------------------
// Views: the overworld, and one per indoor storey
// ---------------------------------------------------------------------------

const storeys = storeysOf(maps.filter((m) => m.indoor));
const views = new Map<string, View>();
function makeView(key: string, list: PreviewMap[]): View {
  const bounds = list.length
    ? list.reduce<Bounds>(
        (b, m) => ({
          x0: Math.min(b.x0, m.x),
          y0: Math.min(b.y0, m.y),
          x1: Math.max(b.x1, m.x + m.width),
          y1: Math.max(b.y1, m.y + m.height),
        }),
        { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity },
      )
    : { x0: 0, y0: 0, x1: 1, y1: 1 };
  const view: View = { key, maps: list, bounds, ready: false };
  ensureSheets(list).then(() => {
    view.ready = true;
    requestDraw();
  });
  return view;
}
function viewOf(mode: Mode, layer?: number): View {
  const key = mode === 'indoor' ? `indoor:${layer}` : 'overworld';
  if (!views.has(key)) {
    const list = mode === 'indoor' ? maps.filter((m) => m.indoor && m.storey === layer) : [terrain, ...maps.filter((m) => !m.indoor)];
    views.set(key, makeView(key, list));
  }
  return views.get(key)!;
}

// `layer` is the storey shown in indoor mode.
const state: { mode: Mode; layer: number; markers: boolean } = { mode: 'overworld', layer: 0, markers: true };
const activeView = () => viewOf(state.mode, state.layer);

ui.layer.append(...storeyOptions(storeys, maps.filter((m) => m.indoor)));

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

// World pixel (at 16 px a tile) under the screen's top-left corner, and screen px per world px.
const cam = { x: 0, y: 0, zoom: 1 };
const dpr = () => window.devicePixelRatio || 1;

function resize() {
  canvas.width = innerWidth * dpr();
  canvas.height = innerHeight * dpr();
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  requestDraw();
}

function fitView() {
  const { x0, y0, x1, y1 } = activeView().bounds;
  const w = (x1 - x0) * T;
  const h = (y1 - y0) * T;
  cam.zoom = Math.min(16, Math.min(innerWidth / w, innerHeight / h) * 0.95);
  cam.x = x0 * T - (innerWidth / cam.zoom - w) / 2;
  cam.y = y0 * T - (innerHeight / cam.zoom - h) / 2;
  requestDraw();
}

function zoomAt(factor: number, sx: number, sy: number) {
  const wx = cam.x + sx / cam.zoom;
  const wy = cam.y + sy / cam.zoom;
  cam.zoom = Math.min(16, Math.max(0.01, cam.zoom * factor));
  cam.x = wx - sx / cam.zoom;
  cam.y = wy - sy / cam.zoom;
  requestDraw();
}

// ---------------------------------------------------------------------------
// Pages: a level-L page covers PAGE_PX / (16 * L) tiles a side, built a few rows a frame, LRU-cached.
// ---------------------------------------------------------------------------

const pages = new Map<string, Page>();
let cacheBytes = 0;
function page(view: View, level: number, px: number, py: number): Page {
  const key = `${view.key}:${level}:${px}:${py}`;
  let p: Page | undefined = pages.get(key);
  if (p) {
    pages.delete(key);
    pages.set(key, p); // LRU: most recent last
    return p;
  }
  const span = PAGE_PX / (T * LEVELS[level]);
  const x0 = px * span;
  const y0 = py * span;
  const hits = view.maps.filter((m) => m.x < x0 + span && m.x + m.width > x0 && m.y < y0 + span && m.y + m.height > y0);
  p = { level, span, x0, y0, hits, row: 0, done: hits.length === 0, canvas: null, bytes: 0 };
  pages.set(key, p);
  return p;
}
function trimCache(keep: Set<Page>) {
  for (const [key, p] of pages) {
    if (cacheBytes <= CACHE_BYTES) break;
    if (keep.has(p)) continue;
    cacheBytes -= p.bytes;
    pages.delete(key);
  }
}

// Calls `fn(gid, pageColumn)` for every non-empty cell of the page's current row, maps in order.
function eachCell(p: Page, fn: (gid: number, col: number) => void) {
  const wy = p.y0 + p.row;
  for (const m of p.hits) {
    const ly = wy - m.y;
    if (ly < 0 || ly >= m.height) continue;
    const c0 = Math.max(0, p.x0 - m.x);
    const c1 = Math.min(m.width, p.x0 + p.span - m.x);
    for (const layer of m.layers) {
      const base = ly * m.width;
      for (let c = c0; c < c1; c++) {
        const gid = layer.data[base + c];
        if (gid) fn(gid, m.x + c - p.x0);
      }
    }
  }
}

function drawRow(p: Page) {
  if (p.level >= COLOR_LEVEL) return colorRow(p);
  if (!p.canvas) {
    p.canvas = new OffscreenCanvas(PAGE_PX, PAGE_PX);
    p.ctx = p.canvas.getContext('2d')!;
    p.ctx.imageSmoothingEnabled = LEVELS[p.level] < 1;
    cacheBytes += p.bytes = PAGE_PX * PAGE_PX * 4;
  }
  const size = T * LEVELS[p.level];
  eachCell(p, (gid, col) => {
    const s = sourceOf(gid);
    if (s) p.ctx!.drawImage(s[0], s[1], s[2], s[3], s[4], col * size, p.row * size, size, size);
  });
  if (++p.row >= p.span) p.done = true;
}

// A colour page is one pixel a tile, layers composited src-over (premultiplied), then shown whole.
function colorRow(p: Page) {
  const span = p.span;
  const buf = (p.buf ??= new Float32Array(span * span * 4));
  eachCell(p, (gid, col) => {
    const c = colorOf(gid);
    if (!c) return;
    const i = (p.row * span + col) * 4;
    const k = 1 - c[3];
    for (let j = 0; j < 4; j++) buf[i + j] = c[j] + buf[i + j] * k;
  });
  if (++p.row < span) return;
  const img = new ImageData(span, span);
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3];
    if (!a) continue;
    img.data.set([(buf[i] / a) * 255, (buf[i + 1] / a) * 255, (buf[i + 2] / a) * 255, a * 255], i);
  }
  p.canvas = new OffscreenCanvas(span, span);
  p.canvas.getContext('2d')!.putImageData(img, 0, 0);
  cacheBytes += p.bytes = span * span * 4;
  p.buf = null;
  p.done = true;
}

function levelFor(zoom: number) {
  const want = zoom * dpr();
  let level = 0;
  while (level + 1 < LEVELS.length && LEVELS[level + 1] >= want) level++;
  return level;
}

// Visible page indices of a level: nothing off screen is drawn or built.
function visiblePages(view: View, level: number) {
  const spanPx = PAGE_PX / LEVELS[level];
  const b = view.bounds;
  const vx1 = cam.x + innerWidth / cam.zoom;
  const vy1 = cam.y + innerHeight / cam.zoom;
  const px0 = Math.floor(Math.max(cam.x, b.x0 * T) / spanPx);
  const py0 = Math.floor(Math.max(cam.y, b.y0 * T) / spanPx);
  const px1 = Math.floor((Math.min(vx1, b.x1 * T) - 1) / spanPx);
  const py1 = Math.floor((Math.min(vy1, b.y1 * T) - 1) / spanPx);
  const out: [number, number][] = [];
  for (let py = py0; py <= py1; py++) for (let px = px0; px <= px1; px++) out.push([px, py]);
  return out;
}

function blitPage(p: Page) {
  if (!p.canvas) return;
  const s = cam.zoom * dpr();
  const size = Math.ceil(p.span * T * s);
  ctx.imageSmoothingEnabled = size < p.canvas.width;
  ctx.drawImage(p.canvas, Math.round((p.x0 * T - cam.x) * s), Math.round((p.y0 * T - cam.y) * s), size, size);
}

// ---------------------------------------------------------------------------
// Draw
// ---------------------------------------------------------------------------

let pending = false;
function requestDraw() {
  if (!pending) {
    pending = true;
    requestAnimationFrame(draw);
  }
}

// Fills visible pages nearest the screen centre first, inside the frame budget.
function fill(targets: Page[], t0: number) {
  const cx = cam.x / T + innerWidth / cam.zoom / T / 2;
  const cy = cam.y / T + innerHeight / cam.zoom / T / 2;
  const dist = (p: Page) => Math.hypot(p.x0 + p.span / 2 - cx, p.y0 + p.span / 2 - cy);
  for (const p of targets.filter((p) => !p.done).sort((a, b) => dist(a) - dist(b))) {
    while (!p.done && performance.now() - t0 < FRAME_BUDGET_MS) drawRow(p);
    if (performance.now() - t0 >= FRAME_BUDGET_MS) break;
  }
}

// Links within the view: one line from center to center, same colour as the outlines. Links to
// another view (a door into a room, a hatch down a level) are not drawn.
function drawLinks(view: View) {
  const s = cam.zoom * dpr();
  const byId = new Map(view.maps.map((m) => [m.id, m]));
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const { from, to } of graph.links) {
    const a = byId.get(from);
    const b = byId.get(to);
    if (!a || !b) continue;
    ctx.moveTo(((a.x + a.width / 2) * T - cam.x) * s, ((a.y + a.height / 2) * T - cam.y) * s);
    ctx.lineTo(((b.x + b.width / 2) * T - cam.x) * s, ((b.y + b.height / 2) * T - cam.y) * s);
  }
  ctx.stroke();
}

// In an indoor layer: a red line from each room to every map it opens onto off this layer (the overworld,
// or rooms above/below) or in another area (an exit into a building next door), center to center.
function drawOverworldDoors(view: View) {
  const s = cam.zoom * dpr();
  const byId = new Map(maps.map((m) => [m.id, m]));
  const here = new Set(view.maps.map((m) => m.id));
  const home = (id: string) => id.split(/[-_]/)[0];
  const mid = (m: PreviewMap): [number, number] => [((m.x + m.width / 2) * T - cam.x) * s, ((m.y + m.height / 2) * T - cam.y) * s];
  ctx.strokeStyle = DOOR_COLOR;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const { from, to } of graph.links) {
    if (here.has(from) === here.has(to) && (!here.has(from) || home(from) === home(to))) continue;
    ctx.moveTo(...mid(byId.get(from)!));
    ctx.lineTo(...mid(byId.get(to)!));
  }
  ctx.stroke();
}

function drawOutlines(view: View) {
  const s = cam.zoom * dpr();
  ctx.font = `${12 * dpr()}px monospace`;
  for (const m of view.maps) {
    if (m.terrain) continue;
    const sx = (m.x * T - cam.x) * s;
    const sy = (m.y * T - cam.y) * s;
    const w = m.width * T * s;
    const h = m.height * T * s;
    if (sx > canvas.width || sy > canvas.height || sx + w < 0 || sy + h < 0) continue;
    ctx.strokeStyle = OUTLINE_COLOR;
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, sy, w, h);
    if (w < 60 * dpr()) continue;
    const label = `${m.id} ${m.name}`;
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillRect(sx, sy, ctx.measureText(label).width + 8 * dpr(), 16 * dpr());
    ctx.fillStyle = '#fff';
    ctx.fillText(label, sx + 4 * dpr(), sy + 12 * dpr());
  }
  // Spawn points: a green dot on each map's spawn tile.
  ctx.fillStyle = SPAWN_COLOR;
  for (const m of view.maps) {
    if (m.terrain || typeof m.spawn.x !== 'number') continue;
    ctx.beginPath();
    ctx.arc(((m.x + m.spawn.x + 0.5) * T - cam.x) * s, ((m.y + m.spawn.y + 0.5) * T - cam.y) * s, Math.max(3 * dpr(), T * s * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
}

function draw() {
  pending = false;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#18161e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // The overworld is always drawn; an indoor layer goes over it, with the overworld dimmed beneath.
  const level = levelFor(cam.zoom);
  const overworld = viewOf('overworld');
  const indoor = state.mode === 'indoor' ? activeView() : null;
  const drawn = [overworld, indoor].filter((v): v is View => !!v?.ready);
  const targets = new Map(drawn.map((v) => [v, visiblePages(v, level).map(([px, py]) => page(v, level, px, py))]));
  const t0 = performance.now();
  for (const v of drawn) fill(targets.get(v)!, t0);
  trimCache(new Set([...targets.values()].flat()));

  for (const v of [overworld, indoor].filter((v): v is View => !!v)) {
    if (v.ready) paint(v, level, targets.get(v)!);
    if (v === overworld) for (const overlay of [depth, roads, transitions]) overlay?.draw(ctx, cam, cam.zoom * dpr(), dpr());
    if (state.markers) {
      drawLinks(v);
      if (v === indoor) drawOverworldDoors(v);
      drawOutlines(v);
    }
    if (v === overworld && indoor) {
      ctx.fillStyle = `rgba(10,8,14,${BACKDROP_DIM})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  const filling = [...targets.values()].flat().filter((p) => !p.done).length;
  updateHud();
  saveUrl({ ...state, zoom: cam.zoom, x: (cam.x + innerWidth / 2 / cam.zoom) / T, y: (cam.y + innerHeight / 2 / cam.zoom) / T });
  if (filling) requestDraw();
}

// View state lives in the query string (./url.ts).
function loadUrl() {
  const v = readUrl();
  state.markers = v.markers;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name=markers]')) r.checked = r.value === (state.markers ? 'on' : 'off');
  setView(v.mode as Mode, v.layer);
  if (v.zoom === undefined) return fitView();
  cam.zoom = Math.min(16, Math.max(0.01, v.zoom));
  cam.x = v.x! * T - innerWidth / 2 / cam.zoom;
  cam.y = v.y! * T - innerHeight / 2 / cam.zoom;
  requestDraw();
}

// Blits a view's pages; anything still filling shows the coarser cached levels beneath it.
function paint(view: View, level: number, list: Page[]) {
  if (list.some((p) => !p.done)) {
    for (let l = LEVELS.length - 1; l > level; l--) {
      for (const [px, py] of visiblePages(view, l)) {
        const p = pages.get(`${view.key}:${l}:${px}:${py}`);
        if (p) blitPage(p);
      }
    }
  }
  for (const p of list) blitPage(p);
}

let mouse: { x: number; y: number } | null = null;
function updateHud() {
  const lines = [`world ${terrain.width}x${terrain.height}`];
  if (mouse) {
    const tx = Math.floor((cam.x + mouse.x / cam.zoom) / T);
    const ty = Math.floor((cam.y + mouse.y / cam.zoom) / T);
    lines.push(`world tile ${tx}, ${ty}`);
  }
  hud.textContent = [...lines, ...(roads?.hud() ?? [])].join('\n');
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

function setView(mode: Mode, layer = state.layer) {
  state.mode = mode === 'indoor' && storeys.length ? 'indoor' : 'overworld';
  state.layer = stepStorey(storeys, layer, 0);
  ui.mode.value = state.mode;
  ui.layer.value = String(state.layer);
  ui.layer.style.display = state.mode === 'indoor' ? '' : 'none';
  requestDraw();
}

let drag: { x: number; y: number } | null = null;
canvas.addEventListener('mousedown', (e) => {
  drag = { x: e.clientX, y: e.clientY };
  canvas.classList.add('drag');
});
addEventListener('mouseup', () => {
  drag = null;
  canvas.classList.remove('drag');
});
addEventListener('mousemove', (e) => {
  mouse = { x: e.clientX, y: e.clientY };
  if (drag) {
    cam.x -= (e.clientX - drag.x) / cam.zoom;
    cam.y -= (e.clientY - drag.y) / cam.zoom;
    drag = { x: e.clientX, y: e.clientY };
    requestDraw();
  } else updateHud();
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  },
  { passive: false },
);

// Held keys pan smoothly, a fixed screen speed whatever the zoom.
const held = new Set<string>();
const PAN: Record<string, number[]> = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1] };
addEventListener('keydown', (e) => {
  if (['SELECT', 'INPUT'].includes((e.target as HTMLElement).tagName)) return;
  if (e.key in PAN) {
    e.preventDefault();
    if (!held.size) requestAnimationFrame(panLoop);
    held.add(e.key);
  } else if (e.key === '+' || e.key === '=') zoomAt(1.25, innerWidth / 2, innerHeight / 2);
  else if (e.key === '-') zoomAt(0.8, innerWidth / 2, innerHeight / 2);
  else if (e.key === '0') fitView();
  // `m` toggles indoor at ground level; `]` goes a storey up, `[` a storey down (from the overworld, into the ground storey).
  else if (e.key === 'm') setView(state.mode === 'indoor' ? 'overworld' : 'indoor', 0);
  else if (e.key === ']') setView('indoor', state.mode === 'indoor' ? stepStorey(storeys, state.layer, 1) : 0);
  else if (e.key === '[') setView('indoor', state.mode === 'indoor' ? stepStorey(storeys, state.layer, -1) : 0);
});
addEventListener('keyup', (e) => held.delete(e.key));
addEventListener('blur', () => held.clear());
let last = 0;
function panLoop(t: number) {
  if (!held.size) {
    last = 0;
    return;
  }
  const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
  last = t;
  const step = (900 * dt) / cam.zoom;
  for (const k of held) {
    cam.x += PAN[k][0] * step;
    cam.y += PAN[k][1] * step;
  }
  requestDraw();
  requestAnimationFrame(panLoop);
}

ui.mode.onchange = () => {
  setView(ui.mode.value as Mode);
  ui.mode.blur();
};
for (const r of document.querySelectorAll<HTMLInputElement>('input[name=markers]')) {
  r.onchange = () => {
    state.markers = r.value === 'on';
    r.blur();
    requestDraw();
  };
}
ui.layer.onchange = () => {
  setView('indoor', Number(ui.layer.value));
  ui.layer.blur();
};

addEventListener('resize', resize);
resize();
loadUrl();
