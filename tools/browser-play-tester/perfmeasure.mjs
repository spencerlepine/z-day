/**
 * perfmeasure.mjs — heap + frame-time measurement harness for Z-Day.
 *
 * Usage:
 *   node perfmeasure.mjs [--debug] [--enemies N] [--label NAME] [url]
 *
 *   --debug      turn the runtime debug overlay ON via the game store
 *   --enemies N  stress-spawn N extra enemies before measuring
 *   --label      name used in the emitted JSON report
 *   --lighting on|off  force the lighting pass on or off (lightingRuntime.setEnabled)
 *   --swiftshader      force Chrome's software WebGL backend — needed on a host with no
 *                      GPU (/dev/dri absent), where Pixi otherwise fails with "No available
 *                      adapters". Frame times are then software-rasterised and meaningless
 *                      for fill-rate; heap, texture and object counts are still valid.
 *
 * Keyboard input only — never page.click().
 * Emits a JSON line to stdout and appends to output/perf-results.jsonl.
 */

import puppeteer from 'puppeteer';
import { appendFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, resolve } from 'path';

const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
mkdirSync(OUTPUT_DIR, { recursive: true });

const argv = process.argv.slice(2);
const DEBUG_ON = argv.includes('--debug');
const flagVal = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : dflt;
};
const STRESS = parseInt(flagVal('--enemies', '0'), 10);
const SOAK = parseInt(flagVal('--soak', '0'), 10);
const LIGHTING = flagVal('--lighting', null); // 'on' | 'off' | null (leave the default)
const SWIFTSHADER = argv.includes('--swiftshader');
const LABEL = flagVal('--label', DEBUG_ON ? 'debug-on' : 'debug-off');
const URL = argv.find(a => a.startsWith('http')) || 'http://localhost:5173';

const logPath = join(OUTPUT_DIR, `perf-console-${LABEL}.log`);
writeFileSync(logPath, '');

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function run() {
  // Headed: headless shell falls back to software WebGL (SwiftShader), which makes
  // frame times meaningless. playtest.mjs runs headed for the same reason.
  const browser = await puppeteer.launch({
    headless: false,
    args: [
      '--window-size=1280,800',
      '--js-flags=--expose-gc',
      '--enable-precise-memory-info',
      ...(SWIFTSHADER ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  const logs = [];
  page.on('console', m => {
    const t = `[${m.type().toUpperCase()}] ${m.text()}`;
    logs.push(t);
    appendFileSync(logPath, t + '\n');
  });
  page.on('pageerror', e => {
    const t = `[PAGE_ERROR] ${e.message}`;
    logs.push(t);
    appendFileSync(logPath, t + '\n');
  });

  const logsTail = (n = 25) => logs.slice(-n).join('\n');

  const press = async (key, ms = 120) => {
    await page.keyboard.down(key); await sleep(ms);
    await page.keyboard.up(key); await sleep(80);
  };
  const hold = async (key, ms) => {
    await page.keyboard.down(key); await sleep(ms);
    await page.keyboard.up(key); await sleep(100);
  };

  // ── Frame-rate probe ──────────────────────────────────────────────────────
  // Counts its own rAF ticks over a fixed wall-clock window. The old recorder wrapped
  // requestAnimationFrame with a single `last` timestamp, but Pixi's ticker and the game loop
  // each hold their own rAF chain, so its deltas alternated between the two (it once reported
  // p50 = 1.1 ms beside mean = 102 ms). A plain tick count over a window is immune to that.
  // The game's own [PERF] line (debug overlay on) is the authority on logic cost.
  await page.evaluateOnNewDocument(() => {
    window.__fpsProbe = (ms) => new Promise((res) => {
      let n = 0;
      const t0 = performance.now();
      const step = () => {
        n++;
        if (performance.now() - t0 < ms) requestAnimationFrame(step);
        else res({ frames: n, elapsed: performance.now() - t0 });
      };
      requestAnimationFrame(step);
    });
  });

  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(2500);

  // The debug overlay is no longer persisted (there is no `gameStore.setDebugOverlay`);
  // `debugRuntime.setOverlay` is the only toggle, applied in-game below.

  // Enter the game: cursor already sits on Play/New Game.
  await press('KeyD');

  // Poll rather than sleeping a fixed time: boot length varies a lot, especially on the
  // software WebGL backend. Fail loudly rather than reporting numbers from the title screen.
  let inGame = false;
  for (let i = 0; i < 60 && !inGame; i++) {
    await sleep(1000);
    inGame = await page.evaluate(() => !!window.__enemySystem);
  }
  if (!inGame) {
    throw new Error(
      'Never reached gameplay — __enemySystem missing. Last logs:\n' + logsTail()
    );
  }

  // A fresh save plays the `intro` cutscene on entering 001_overworld, and the game loop's
  // `storyDirector.isOpen` branch returns before every gameplay system — so without
  // dismissing it the harness samples a static modal. BACK (KeyX) closes a story from any
  // frame. `__enemySystem` goes live during boot, before the intro opens, so require several
  // consecutive clear reads of `pendingSceneId` rather than trusting the first.
  const readPending = () => page.evaluate(() => window.__gameStore?.getState().pendingSceneId ?? null);
  let clearStreak = 0;
  for (let i = 0; i < 30 && clearStreak < 4; i++) {
    if (await readPending()) {
      clearStreak = 0;
      await press('KeyX', 140);
    } else {
      clearStreak++;
    }
    await sleep(500);
  }
  if (clearStreak < 4) {
    throw new Error(`Story scene "${await readPending()}" still open — not in live gameplay.`);
  }

  if (LIGHTING) {
    await page.evaluate((on) => window.__lightingRuntime.setEnabled(on), LIGHTING === 'on');
  }

  // setOverlay() already ran during boot off the persisted value, so flip the
  // runtime toggle now that we are in-game (this is the same entry point Settings uses).
  await page.evaluate((on) => { window.__debugRuntime?.setOverlay(on); }, DEBUG_ON);
  const overlayLive = await page.evaluate(() => window.__debugRuntime?.overlayEnabled);
  if (overlayLive !== DEBUG_ON) {
    throw new Error(`Overlay state ${overlayLive} != requested ${DEBUG_ON}`);
  }
  await sleep(500);

  // Move a little so systems are warm and the camera has settled.
  await hold('ArrowLeft', 500);
  await hold('ArrowDown', 500);
  await hold('ArrowRight', 500);
  await sleep(500);

  const readHeap = () => page.evaluate(() => ({
    used: performance.memory ? performance.memory.usedJSHeapSize : null,
    total: performance.memory ? performance.memory.totalJSHeapSize : null,
  }));

  // Force GC (if exposed) so we measure retained, not garbage.
  const collect = async () => {
    try {
      const client = await page.createCDPSession();
      await client.send('HeapProfiler.enable');
      await client.send('HeapProfiler.collectGarbage');
      await client.detach();
    } catch { /* best effort */ }
    await sleep(600);
  };

  await collect();
  const heapBefore = await readHeap();

  // ── Optional enemy stress spawn ──────────────────────────────────────────
  let spawned = 0;
  if (STRESS > 0) {
    spawned = await page.evaluate((n) => {
      const es = window.__enemySystem;
      if (!es || typeof es.debugSpawnMany !== 'function') return -1;
      return es.debugSpawnMany(n);
    }, STRESS);
    await sleep(2500);
  }

  // ── Optional soak: play for SOAK seconds, sampling retained heap over time ─
  const soakSamples = [];
  if (SOAK > 0) {
    const dirs = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
    const deadline = Date.now() + SOAK * 1000;
    let i = 0;
    while (Date.now() < deadline) {
      await hold(dirs[i % 4], 700);
      await press('KeyD'); // attack, so enemies die and particles/anims churn
      i++;
      if (i % 8 === 0) {
        await collect();
        const h = await readHeap();
        const st = await page.evaluate(() => ({
          animStates: window.__animationSystem?.debugStateCount?.() ?? null,
          enemies: window.__enemySystem?.getEnemies?.().length ?? null,
        }));
        soakSamples.push({
          tSec: Math.round(SOAK - (deadline - Date.now()) / 1000),
          retainedMB: +(h.used / 1048576).toFixed(1),
          ...st,
        });
      }
    }
  }

  // ── Sample frame rate ────────────────────────────────────────────────────
  // Move during the sample so the sim is actually doing work.
  const fpsPromise = page.evaluate(() => window.__fpsProbe(4800));
  await hold('ArrowUp', 1200);
  await hold('ArrowRight', 1200);
  await page.keyboard.down('KeyD'); // attack while sampling
  await sleep(1200);
  await page.keyboard.up('KeyD');
  await hold('ArrowDown', 1200);
  const probe = await fpsPromise;

  const stage = await page.evaluate(() => ({
    stageChildren: window.__lighting?.['stage']?.children.length ?? null,
    lightingEnabled: window.__lightingRuntime?.enabled ?? null,
  }));
  const heapAfterFrames = await readHeap();
  await collect();
  const heapRetained = await readHeap();

  const metrics = await page.metrics();

  // Which WebGL backend rendered the frames: on SwiftShader, fps is software-rasterised.
  const gl = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const dbg = g && g.getExtension('WEBGL_debug_renderer_info');
    return dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
  });

  const perfLines = logs.filter(l => l.includes('[PERF]')).slice(-6);

  const report = {
    label: LABEL,
    debugOverlay: DEBUG_ON,
    stressRequested: STRESS,
    stressSpawned: spawned,
    soakSeconds: SOAK,
    soakSamples,
    gl,
    ...stage,
    frames: probe.frames,
    fps: +(probe.frames / (probe.elapsed / 1000)).toFixed(1),
    meanFrameMs: +(probe.elapsed / probe.frames).toFixed(1),
    heapMB: {
      beforeStress: heapBefore.used && +(heapBefore.used / 1048576).toFixed(1),
      afterFrames: heapAfterFrames.used && +(heapAfterFrames.used / 1048576).toFixed(1),
      retainedAfterGC: heapRetained.used && +(heapRetained.used / 1048576).toFixed(1),
      churnDuringSample: (heapAfterFrames.used && heapRetained.used)
        ? +((heapAfterFrames.used - heapRetained.used) / 1048576).toFixed(1) : null,
    },
    pixi: {
      jsHeapUsedMB: +(metrics.JSHeapUsedSize / 1048576).toFixed(1),
      documents: metrics.Documents,
      nodes: metrics.Nodes,
      jsEventListeners: metrics.JSEventListeners,
    },
    perfLines,
    pageErrors: logs.filter(l => l.startsWith('[PAGE_ERROR]')).slice(0, 5),
  };

  console.log(JSON.stringify(report, null, 2));
  appendFileSync(join(OUTPUT_DIR, 'perf-results.jsonl'), JSON.stringify(report) + '\n');

  await browser.close();
}

run().catch(e => { console.error(e); process.exit(1); });
