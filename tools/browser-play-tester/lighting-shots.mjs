/**
 * lighting-shots.mjs — screenshots of the lighting pass at fixed hours, for comparing against
 * the approved mockups in .dev/shaders-feature/poc/.
 *
 * Usage:
 *   node lighting-shots.mjs [--map 001_overworld] [--tile 42,48] [--suffix outdoor]
 *                           [--swiftshader] [url]
 *
 * Runs a fresh `?mode=llm` game (see lib.mjs): travels to the map and tile, then for each shot sets
 * the hour, lighting and weather through `debug.world.*`, ticks until it has settled and captures.
 * Shots: off · noon · dusk · night · rain (at noon) · off again. Saved to
 * output/lighting-<n>-<shot>-<suffix>.png. The second `off` is the control for the crispness
 * check: comparing a lit shot against it (not the first one, taken while the camera may still
 * be settling) isolates any pixel shift the lighting itself introduces.
 *
 * Also times `LightingSystem.update` in the page and reports the mean cost per call.
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { DEFAULT_URL, launch, OUTPUT_DIR } from './lib.mjs';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const MAP = flag('--map', '001_overworld');
const TILE = flag('--tile', '42,48').split(',').map(Number);
const SUFFIX = flag('--suffix', 'outdoor');
const SWIFTSHADER = argv.includes('--swiftshader');
const URL = argv.find(a => a.startsWith('http')) || DEFAULT_URL;

/** `t` is the fraction of a day; `null` turns lighting off for the baseline. */
const SHOTS = [
  { name: 'off', t: null, rain: false },
  { name: 'noon', t: 0.5, rain: false },
  { name: 'dusk', t: 0.7, rain: false },
  { name: 'night', t: 0.0, rain: false },
  { name: 'rain', t: 0.5, rain: true },
  { name: 'off-again', t: null, rain: false },
];

/** Ticks a shot waits before capture: rain fades in over RAIN.fadeSeconds, a clear shot needs one frame. */
const settleTicks = (shot) => (shot.rain ? 210 : 72);

async function run() {
  const { browser, agent } = await launch({ url: URL, width: 1280, height: 800, ...(SWIFTSHADER ? { swiftshader: true } : {}) });
  const { call, tick, errors } = agent;

  // A fresh llm-mode game, the intro skipped, then straight onto the target map and tile.
  await call('debug.scene.skip');
  await call('debug.world.travel', MAP, TILE[0], TILE[1]);
  const open = await call('debug.scene.skip');
  if (open) throw new Error(`story "${open}" still open`);
  await call('debug.enemies.clear');

  const rows = [];
  let n = 1;
  for (const shot of SHOTS) {
    await call('debug.world.setLighting', shot.t !== null);
    if (shot.t !== null) await call('debug.world.setTime', shot.t);
    await call('debug.world.setWeather', shot.rain ? 'rain' : 'clear');
    await tick(settleTicks(shot), { dpad: 'none', pressed: [] }, false);
    await tick(1);
    const file = `lighting-${String(n++).padStart(2, '0')}-${shot.name}-${SUFFIX}`;
    await agent.screenshot(file);
    const info = await agent.eval(() => {
      const i = window.__zdayAgent.debug.internals();
      return { stageChildren: i.lighting.stage.children.length, timeOfDay: +i.globalStore.getState().timeOfDay.toFixed(3) };
    });
    rows.push({ file: `${file}.png`, ...info });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }
  // Per-frame cost of the lighting pass itself, outside the game's [PERF] logic window.
  const updateMicros = await agent.eval(() => {
    const { lightingRuntime, globalStore, lighting } = window.__zdayAgent.debug.internals();
    lightingRuntime.setEnabled(true);
    const before = globalStore.getState().timeOfDay;
    const n = 20000;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) lighting.update(1 / 60);
    const us = ((performance.now() - t0) / n) * 1000;
    globalStore.getState().setTimeOfDay(before);
    return +us.toFixed(2);
  });
  console.log(JSON.stringify({ updateMicros }));

  writeFileSync(join(OUTPUT_DIR, `lighting-${SUFFIX}.json`), JSON.stringify({ rows, updateMicros, errors }, null, 2));
  if (errors.length) console.error('page errors:\n' + errors.join('\n'));
  await browser.close();
}

run().catch(e => { console.error(e); process.exit(1); });
