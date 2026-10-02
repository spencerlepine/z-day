/**
 * lighting-shots.mjs — screenshots of the lighting pass at fixed hours, for comparing against
 * the approved mockups in .dev/shaders-feature/poc/.
 *
 * Usage:
 *   node lighting-shots.mjs [--map 001_overworld] [--tile 42,48] [--suffix outdoor]
 *                           [--swiftshader] [url]
 *
 * For each shot it sets the hour through the store (LightingSystem adopts an outside write on
 * its next frame) and the weather through the `window.__lighting` test hook, then captures.
 * Shots: off · noon · dusk · night · rain (at noon) · off again. Saved to
 * output/lighting-<n>-<shot>-<suffix>.png. The second `off` is the control for the crispness
 * check: comparing a lit shot against it (not the first one, taken while the camera may still
 * be settling) isolates any pixel shift the lighting itself introduces.
 *
 * Also times `LightingSystem.update` in the page and reports the mean cost per call.
 *
 * Keyboard input only — never page.click().
 */
import puppeteer from 'puppeteer';
import { mkdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
mkdirSync(OUTPUT_DIR, { recursive: true });

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const MAP = flag('--map', '001_overworld');
const TILE = flag('--tile', '42,48').split(',').map(Number);
const SUFFIX = flag('--suffix', 'outdoor');
const SWIFTSHADER = argv.includes('--swiftshader');
const URL = argv.find(a => a.startsWith('http')) || 'http://localhost:5173';

/** `t` is the fraction of a day; `null` turns lighting off for the baseline. */
const SHOTS = [
  { name: 'off', t: null, rain: false },
  { name: 'noon', t: 0.5, rain: false },
  { name: 'dusk', t: 0.7, rain: false },
  { name: 'night', t: 0.0, rain: false },
  { name: 'rain', t: 0.5, rain: true },
  { name: 'off-again', t: null, rain: false },
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function run() {
  const browser = await puppeteer.launch({
    headless: false,
    args: [
      '--window-size=1280,800',
      ...(SWIFTSHADER ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  const press = async (key, ms = 120) => {
    await page.keyboard.down(key); await sleep(ms);
    await page.keyboard.up(key); await sleep(90);
  };

  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(2500);
  // Put the player on the target map before entering, so a room is reached without driving a
  // door transition.
  await page.evaluate((map) => window.__gameStore.getState().setCurrentMap(map), MAP);
  await press('KeyD');

  let live = false;
  for (let i = 0; i < 90 && !live; i++) { await sleep(1000); live = await page.evaluate(() => !!window.__lighting); }
  if (!live) throw new Error('never reached gameplay: ' + errors.join('\n'));

  // The loop's storyDirector branch skips every gameplay system, lighting included.
  const pending = () => page.evaluate(() => window.__gameStore.getState().pendingSceneId ?? null);
  let clear = 0;
  for (let i = 0; i < 30 && clear < 4; i++) {
    if (await pending()) { clear = 0; await press('KeyX', 140); } else clear++;
    await sleep(500);
  }
  if (clear < 4) throw new Error(`story "${await pending()}" still open`);

  await page.evaluate(([tx, ty]) => {
    window.__gameStore.getState().updatePosition({ x: tx * 16, y: ty * 16 });
  }, TILE);
  await sleep(3000); // the smooth camera catches up

  const rows = [];
  let n = 1;
  for (const shot of SHOTS) {
    await page.evaluate((s) => {
      window.__lightingRuntime.setEnabled(s.t !== null);
      if (s.t !== null) window.__gameStore.getState().setTimeOfDay(s.t);
      window.__lighting.setWeather(s.rain ? 'rain' : 'clear');
    }, shot);
    // The rain fades in over RAIN.fadeSeconds; a clear shot only needs one frame.
    await sleep(shot.rain ? 3500 : 1200);
    const file = `lighting-${String(n++).padStart(2, '0')}-${shot.name}-${SUFFIX}.png`;
    await page.screenshot({ path: join(OUTPUT_DIR, file) });
    const info = await page.evaluate(() => ({
      stageChildren: window.__lighting['stage'].children.length,
      timeOfDay: +window.__gameStore.getState().timeOfDay.toFixed(3),
    }));
    rows.push({ file, ...info });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }
  // Per-frame cost of the lighting pass itself, outside the game's [PERF] logic window.
  const updateMicros = await page.evaluate(() => {
    window.__lightingRuntime.setEnabled(true);
    const before = window.__gameStore.getState().timeOfDay;
    const n = 20000;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) window.__lighting.update(1 / 60);
    const us = ((performance.now() - t0) / n) * 1000;
    window.__gameStore.getState().setTimeOfDay(before);
    return +us.toFixed(2);
  });
  console.log(JSON.stringify({ updateMicros }));

  // Leave the persisted state as a player would expect it.
  await page.evaluate(() => {
    window.__lighting.setWeather('clear');
    window.__lightingRuntime.setEnabled(true);
  });
  writeFileSync(join(OUTPUT_DIR, `lighting-${SUFFIX}.json`), JSON.stringify({ rows, updateMicros, errors }, null, 2));
  if (errors.length) console.error('page errors:\n' + errors.join('\n'));
  await browser.close();
}

run().catch(e => { console.error(e); process.exit(1); });
