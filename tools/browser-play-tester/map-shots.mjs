/**
 * map-shots.mjs — screenshots of arbitrary spots on one map, with optional walking and a sprite
 * count per spot. Built for checking generated map content (the biome's trees, rocks, logs) in the
 * real renderer.
 *
 * Usage:
 *   node map-shots.mjs [--map 001_overworld] [--shot NAME@X,Y[@KEY:MS+KEY:MS...]]...
 *                      [--dense [N]] [--perf] [--lighting on] [--debug] [--swiftshader] [url]
 *
 *   --map       map id to start on (set in the store before entering, so no door is driven)
 *   --shot      teleport to tile X,Y (nudged to the nearest walkable tile, read from the map JSON)
 *               and save output/map-<map>-<NAME>.png (`X,Y!` teleports exactly, no nudge — e.g. onto
 *               a crown cell, to stand behind a tree). Each `KEY:MS` after a second `@` holds that
 *               key for MS ms and saves one more shot, `<NAME>-1.png`, `<NAME>-2.png`, … — e.g.
 *               `behind@40,52@ArrowUp:500+ArrowDown:900` walks up behind a tree, then back down.
 *               `Wait:MS` holds nothing, only waits — for a map transition's fade. `KEY~:MS` holds the
 *               key until the map changes (or MS runs out), since walking speed under SwiftShader
 *               varies too much to time: `out@30,20@ArrowUp~:20000+Wait:3000+ArrowDown~:20000+Wait:3000`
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
 *   --headless  run Chrome headless (a host with no display and no Xvfb; pair with --swiftshader).
 *   --swiftshader  software WebGL — required on a host with no GPU (run under Xvfb:
 *                  `Xvfb :99 -screen 0 1280x800x24 &` then `DISPLAY=:99 node map-shots.mjs …`).
 *
 * Needs the dev server (`npm run dev`, default http://localhost:5173). A fresh browser profile
 * means a fresh save, so the intro cutscene is dismissed (KeyX until `pendingSceneId` stays null)
 * before anything is shot. Keyboard input only — never page.click().
 */
import puppeteer from 'puppeteer';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
const MAPS_DIR = resolve(import.meta.dirname, '..', '..', 'src', 'assets', 'maps');
mkdirSync(OUTPUT_DIR, { recursive: true });

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const MAP = flag('--map', '001_overworld');
const SWIFTSHADER = argv.includes('--swiftshader');
const PERF = argv.includes('--perf');
const DEBUG = argv.includes('--debug');
const LIGHTING = flag('--lighting', 'off') === 'on';
const [WIN_W, WIN_H] = flag('--size', '1280x800').split('x').map(Number);
const HEADLESS = argv.includes('--headless');
const URL = argv.find(a => a.startsWith('http')) || 'http://localhost:5173';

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

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function run() {
  const browser = await puppeteer.launch({
    headless: HEADLESS ? 'shell' : false,
    args: [
      `--window-size=${WIN_W},${WIN_H}`,
      ...(SWIFTSHADER ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: WIN_W, height: WIN_H });
  const errors = [];
  const perfLines = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[PERF]')) perfLines.push(m.text()); });

  const press = async (key, ms = 120) => {
    await page.keyboard.down(key); await sleep(ms);
    await page.keyboard.up(key); await sleep(90);
  };

  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(2500);
  await page.waitForFunction(() => window.__gameStore, { timeout: 120000 });
  await page.evaluate((id) => window.__gameStore.getState().setCurrentMap(id), MAP);
  await press('KeyD');

  let live = false;
  for (let i = 0; i < 90 && !live; i++) { await sleep(1000); live = await page.evaluate(() => !!window.__enemySystem); }
  if (!live) throw new Error('never reached gameplay: ' + errors.join('\n'));

  // A story scene (the intro, or a boss's greeting when a teleport lands near one) freezes the
  // gameplay loop until it closes; BACK (KeyX) skips it from any frame.
  const pending = () => page.evaluate(() => window.__gameStore.getState().pendingSceneId ?? null);
  const dismissStories = async () => {
    let clear = 0;
    for (let i = 0; i < 30 && clear < 4; i++) {
      if (await pending()) { clear = 0; await press('KeyX', 140); } else clear++;
      await sleep(500);
    }
    if (clear < 4) throw new Error(`story "${await pending()}" still open`);
  };
  await dismissStories();

  await page.evaluate((on) => window.__lightingRuntime.setEnabled(on), LIGHTING);
  await page.evaluate((on) => window.__debugRuntime.setOverlay(on), DEBUG);

  const measure = async () => {
    const before = perfLines.length;
    await page.evaluate(() => window.__debugRuntime.setOverlay(true));
    for (let i = 0; i < 20 && perfLines.length === before; i++) await sleep(250);
    await sleep(300);
    const line = perfLines[perfLines.length - 1] ?? '';
    const info = await page.evaluate(() => {
      // The depth-sorted layer that tree cells share with entities: the stage child with the most children.
      const stage = window.__lighting?.['stage'];
      const sorted = stage ? Math.max(...stage.children.map((c) => c.children?.length ?? 0)) : null;
      const hud = [...document.querySelectorAll('div')].map((d) => d.textContent).find((t) => t?.startsWith('FPS:') && t.includes('tileCount')) ?? '';
      return { sortedLayerChildren: sorted, tileCount: hud.match(/tileCount: [^\n]*/)?.[0] ?? null };
    });
    if (!DEBUG) await page.evaluate(() => window.__debugRuntime.setOverlay(false));
    return { sprites: Number(line.match(/sprites=(\d+)/)?.[1] ?? NaN), ...info };
  };

  const rows = [];
  for (const shot of shots) {
    const [tx, ty] = shot.exact ? [shot.x, shot.y] : nearestWalkable(shot.x, shot.y);
    await page.evaluate(([x, y]) => window.__gameStore.getState().updatePosition({ x: x * 16, y: y * 16 }), [tx, ty]);
    await sleep(2500); // the smooth camera catches up
    await dismissStories();
    const row = { name: shot.name, tile: [tx, ty] };
    if (PERF) Object.assign(row, await measure());
    const file = `map-${MAP}-${shot.name}.png`;
    await page.screenshot({ path: join(OUTPUT_DIR, file) });
    row.files = [file];
    for (let s = 0; s < shot.steps.length; s++) {
      const mapNow = () => page.evaluate(() => window.__gameStore.getState().currentMap);
      if (shot.steps[s].key === 'Wait') {
        await sleep(shot.steps[s].ms);
      } else if (shot.steps[s].key.endsWith('~')) {
        const key = shot.steps[s].key.slice(0, -1);
        const from = await mapNow();
        await page.keyboard.down(key);
        for (let t = 0; t < shot.steps[s].ms && (await mapNow()) === from; t += 100) await sleep(100);
        await page.keyboard.up(key); await sleep(400);
      } else {
        await page.keyboard.down(shot.steps[s].key); await sleep(shot.steps[s].ms);
        await page.keyboard.up(shot.steps[s].key); await sleep(400);
      }
      await dismissStories();
      const where = await page.evaluate(() => {
        const st = window.__gameStore.getState();
        return { map: st.currentMap, tile: [Math.floor(st.playerPosition.x / 16), Math.floor(st.playerPosition.y / 16)] };
      });
      const stepFile = `map-${MAP}-${shot.name}-${s + 1}.png`;
      await page.screenshot({ path: join(OUTPUT_DIR, stepFile) });
      row.files.push(stepFile);
      (row.steps ??= []).push({ step: `${shot.steps[s].key}:${shot.steps[s].ms}`, ...where });
    }
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  if (PERF) writeFileSync(join(OUTPUT_DIR, `map-${MAP}-perf.json`), JSON.stringify(rows, null, 2));
  if (errors.length) console.error('page errors:\n' + errors.join('\n'));
  await browser.close();
}

run().catch(e => { console.error(e); process.exit(1); });
