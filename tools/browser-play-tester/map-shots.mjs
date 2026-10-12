/**
 * map-shots.mjs — screenshots of arbitrary spots on one map, with optional walking and a sprite
 * count per spot. Built for checking generated map content (the biome's trees, rocks, logs) in the
 * real renderer.
 *
 * Usage:
 *   node map-shots.mjs [--map 001_overworld] [--shot NAME@X,Y[@KEY:MS+KEY:MS...]]...
 *                      [--dense [N]] [--perf] [--lighting on] [--debug] [--swiftshader] [url]
 *
 *   --map       map id to shoot (`debug.world.travel` onto it, so no door is driven)
 *   --shot      teleport to tile X,Y (nudged to the nearest walkable tile, read from the map JSON)
 *               and save output/map-<map>-<NAME>.png (`X,Y!` teleports exactly, no nudge — e.g. onto
 *               a crown cell, to stand behind a tree). Each `KEY:MS` after a second `@` holds that
 *               key (keyboard names, played as controller frames: Arrow*, KeyD=A, KeyX=B, KeyW=X,
 *               KeyA=Y, KeyQ=L, KeyE=R) for MS ms of game time and saves one more shot, `<NAME>-1.png`, `<NAME>-2.png`, … — e.g.
 *               `behind@40,52@ArrowUp:500+ArrowDown:900` walks up behind a tree, then back down.
 *               `Wait:MS` holds nothing, only waits — for a map transition's fade. `KEY~:MS` holds the
 *               key until the map changes (or MS runs out): `out@30,20@ArrowUp~:20000+Wait:3000+ArrowDown~:20000+Wait:3000`
 *               walks out through an opening, shoots the map it arrives on, walks back and shoots
 *               the first one again.
 *               Each step logs the map and tile the player is on, and closes any story it opened.
 *   --dense [N] add N (default 1) shots named `dense-<k>` at the screen-sized windows of the map
 *               holding the most `objects`-layer cells (computed from the map JSON), centred on a
 *               tile reachable from the spawn — so the player stands where a player could.
 *   --perf      at each shot, turn the debug overlay on long enough to catch one `[PERF]` line and
 *               record `sprites=` plus the depth-sorted layer's child count and the debug HUD's
 *               tileCount; written to output/map-<map>-perf.json. The overlay is off again for the
 *               screenshot itself.
 *   --debug     leave the debug overlay (colliders) ON in the screenshots.
 *   --lighting on  keep the day/night pass; off by default so colours read true.
 *   --size WxH  window/canvas size in CSS px (default 1280x800) — e.g. 3840x2160 to check the
 *               largest view for void past the ground.
 *   --headless  run Chrome headless (the default with no DISPLAY).
 *   --swiftshader  software WebGL (the default with no GPU, /dev/dri absent).
 *
 * Needs the dev server (`npm run dev`, default http://localhost:5173), opened on `?mode=llm`: a
 * fresh tick-driven game, so time only passes as the script ticks it and runs repeat exactly.
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { DEFAULT_URL, launch, OUTPUT_DIR, sleep } from './lib.mjs';

const MAPS_DIR = resolve(import.meta.dirname, '..', '..', 'src', 'assets', 'maps-v2');

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const MAP = flag('--map', '001_overworld');
const SWIFTSHADER = argv.includes('--swiftshader');
const PERF = argv.includes('--perf');
const DEBUG = argv.includes('--debug');
const LIGHTING = flag('--lighting', 'off') === 'on';
const [WIN_W, WIN_H] = flag('--size', '1280x800').split('x').map(Number);
const HEADLESS = argv.includes('--headless');
const URL = argv.find(a => a.startsWith('http')) || DEFAULT_URL;

/** Visible map area at the default zoom, in tiles — the window `--dense` scores. */
const VIEW = { w: 27, h: 17 };

const map = JSON.parse(readFileSync(join(MAPS_DIR, `${MAP}.json`), 'utf-8'));
const layer = (name) => map.layers.find((l) => l.name === name)?.data ?? [];
const objects = layer('objects');
const structures = layer('structures');
const overlay = layer('ground-overlay');
const base = layer('ground-base');
const WATER = [1061, 1081]; // water sheet gid block [first, end)
// Interactables (doors above all — a doorway's structure cell is empty) count as solid.
const interactableAt = new Set((map.interactables ?? []).map((it) => it.y * map.width + it.x));
const walkable = (x, y) => {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  const i = y * map.width + x;
  return base[i] !== 0 && !interactableAt.has(i) && structures[i] === 0 && objects[i] === 0 && !(overlay[i] >= WATER[0] && overlay[i] < WATER[1]);
};
const nearestWalkable = (x, y) => {
  for (let r = 0; r < 20; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && walkable(x + dx, y + dy)) return [x + dx, y + dy];
      }
    }
  }
  return [x, y];
};

const shots = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] !== '--shot') continue;
  const [name, at, steps] = argv[i + 1].split('@');
  const exact = at.endsWith('!');
  const [x, y] = at.replace('!', '').split(',').map(Number);
  shots.push({ name, x, y, exact, steps: steps ? steps.split('+').map((s) => { const [key, ms] = s.split(':'); return { key, ms: Number(ms) }; }) : [] });
}
// Tiles walkable from the spawn (objects count as solid whole — conservative), so `--dense` only
// ever stands the player somewhere a player could actually get to.
const reachable = new Uint8Array(map.width * map.height);
{
  const queue = [[map.spawnX, map.spawnY]];
  reachable[map.spawnY * map.width + map.spawnX] = 1;
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!walkable(nx, ny) || reachable[ny * map.width + nx]) continue;
      reachable[ny * map.width + nx] = 1;
      queue.push([nx, ny]);
    }
  }
}

if (argv.includes('--dense')) {
  const n = Number(flag('--dense', '1')) || 1;
  const scored = [];
  for (let y = 0; y + VIEW.h <= map.height; y += 2) {
    for (let x = 0; x + VIEW.w <= map.width; x += 2) {
      let count = 0;
      for (let dy = 0; dy < VIEW.h; dy++) for (let dx = 0; dx < VIEW.w; dx++) if (objects[(y + dy) * map.width + x + dx]) count++;
      const cx = x + (VIEW.w >> 1), cy = y + (VIEW.h >> 1);
      if (reachable[cy * map.width + cx]) scored.push({ x: cx, y: cy, count });
    }
  }
  scored.sort((a, b) => b.count - a.count);
  const picked = [];
  for (const s of scored) {
    if (picked.length >= n) break;
    if (picked.some((p) => Math.abs(p.x - s.x) < VIEW.w && Math.abs(p.y - s.y) < VIEW.h)) continue;
    picked.push(s);
  }
  picked.forEach((p, k) => {
    console.log(`dense-${k + 1}: ${p.count} object cells in the ${VIEW.w}x${VIEW.h} window around ${p.x},${p.y}`);
    shots.push({ name: `dense-${k + 1}`, x: p.x, y: p.y, steps: [] });
  });
}
if (shots.length === 0) shots.push({ name: 'spawn', x: map.spawnX, y: map.spawnY, steps: [] });

/** Keyboard names (the CLI's step syntax) → controller frames. */
const DPAD = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const BUTTON = { KeyD: 'A', KeyX: 'B', KeyW: 'X', KeyA: 'Y', KeyQ: 'L', KeyE: 'R', Escape: 'B' };
const frameFor = (key) => {
  if (DPAD[key]) return { dpad: DPAD[key], pressed: [] };
  if (BUTTON[key]) return { dpad: 'none', pressed: [BUTTON[key]] };
  throw new Error(`unknown step key ${key}: use Arrow*, KeyD/X/W/A/Q/E or Wait`);
};
const IDLE = { dpad: 'none', pressed: [] };
const ticksFor = (ms) => Math.max(1, Math.round((ms * 60) / 1000));

async function run() {
  const { browser, agent } = await launch({
    url: URL, width: WIN_W, height: WIN_H,
    ...(HEADLESS ? { headless: true } : {}),
    ...(SWIFTSHADER ? { swiftshader: true } : {}),
  });
  const { call, tick, errors, logs } = agent;
  const perfCount = () => logs.filter((l) => l.includes('[PERF]')).length;

  // A story scene (the intro, or a boss's greeting when a teleport lands near one) freezes the
  // gameplay loop until it closes; `debug.scene.skip` taps BACK through it.
  const dismissStories = async () => {
    const open = await call('debug.scene.skip');
    if (open) throw new Error(`story "${open}" still open`);
  };
  await dismissStories();
  await call('debug.world.travel', MAP);
  await dismissStories();

  await call('debug.world.setLighting', LIGHTING);
  await call('debug.view.overlay', DEBUG);

  const measure = async () => {
    const before = perfCount();
    await call('debug.view.overlay', true);
    // [PERF] reports on wall time, from rendered frames: keep rendering until one lands.
    for (let i = 0; i < 40 && perfCount() === before; i++) { await tick(1); await sleep(100); }
    const line = logs.filter((l) => l.includes('[PERF]')).pop() ?? '';
    const info = await agent.eval(() => {
      // The depth-sorted layer that tree cells share with entities: the stage child with the most children.
      const stage = window.__zdayAgent.debug.internals().lighting?.['stage'];
      const sorted = stage ? Math.max(...stage.children.map((c) => c.children?.length ?? 0)) : null;
      const hud = [...document.querySelectorAll('div')].map((d) => d.textContent).find((t) => t?.startsWith('FPS:') && t.includes('tileCount')) ?? '';
      return { sortedLayerChildren: sorted, tileCount: hud.match(/tileCount: [^\n]*/)?.[0] ?? null };
    });
    if (!DEBUG) await call('debug.view.overlay', false);
    return { sprites: Number(line.match(/sprites=(\d+)/)?.[1] ?? NaN), ...info };
  };

  const rows = [];
  for (const shot of shots) {
    const [tx, ty] = shot.exact ? [shot.x, shot.y] : nearestWalkable(shot.x, shot.y);
    await call('debug.player.teleport', tx, ty);
    await tick(30, IDLE); // chunks and culling catch up; the camera is already snapped
    await dismissStories();
    const row = { name: shot.name, tile: [tx, ty] };
    if (PERF) Object.assign(row, await measure());
    const file = `map-${MAP}-${shot.name}`;
    await tick(1);
    await agent.screenshot(file);
    row.files = [`${file}.png`];
    for (let s = 0; s < shot.steps.length; s++) {
      const { key, ms } = shot.steps[s];
      if (key === 'Wait') {
        await tick(ticksFor(ms), IDLE);
      } else if (key.endsWith('~')) {
        // Held until the map changes (a door or an opening), or `ms` runs out.
        const frame = frameFor(key.slice(0, -1));
        const from = (await call('debug.state.snapshot')).map;
        for (let t = 0; t < ticksFor(ms); t += 6) {
          await tick(6, frame, false);
          if ((await call('debug.state.snapshot')).map !== from) break;
        }
        await tick(24, IDLE);
      } else {
        await tick(ticksFor(ms), frameFor(key), false);
        await tick(24, IDLE);
      }
      await dismissStories();
      const where = await call('debug.state.snapshot');
      const stepFile = `map-${MAP}-${shot.name}-${s + 1}`;
      await tick(1);
      await agent.screenshot(stepFile);
      row.files.push(`${stepFile}.png`);
      (row.steps ??= []).push({ step: `${key}:${ms}`, map: where.map, tile: [where.tile.x, where.tile.y] });
    }
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  if (PERF) writeFileSync(join(OUTPUT_DIR, `map-${MAP}-perf.json`), JSON.stringify(rows, null, 2));
  if (errors.length) console.error('page errors:\n' + errors.join('\n'));
  await browser.close();
}

run().catch(e => { console.error(e); process.exit(1); });
