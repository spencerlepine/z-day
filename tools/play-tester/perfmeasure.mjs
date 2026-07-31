/**
 * perfmeasure.mjs — heap + frame-time measurement harness for Z-Day.
 *
 * Usage:
 *   node perfmeasure.mjs [--debug] [--enemies N] [--label NAME] [url]
 *
 *   --debug      turn the runtime debug overlay ON via the game store
 *   --enemies N  stress-spawn N extra enemies before measuring
 *   --label      name used in the emitted JSON report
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

  // ── Install a frame-time recorder before any app code runs ────────────────
  await page.evaluateOnNewDocument(() => {
    window.__frames = [];
    const raf = window.requestAnimationFrame.bind(window);
    let last = performance.now();
    window.requestAnimationFrame = function (cb) {
      return raf(function (t) {
        const now = performance.now();
        if (window.__recording) window.__frames.push(now - last);
        last = now;
        return cb(t);
      });
    };
  });

  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(2500);

  // Set the debug overlay through the persisted store (index.ts:126 overrides
  // DEBUG_MODE with the store value at title, so the constant alone is not enough).
  await page.evaluate((on) => {
    const s = window.__gameStore || window.gameStore;
    if (s) s.getState().setDebugOverlay(on);
  }, DEBUG_ON);
  await sleep(300);

  // Enter the game: cursor already sits on Play/New Game.
  await press('KeyD');
  await sleep(5000);

  // Fail loudly rather than reporting numbers from the title screen.
  const inGame = await page.evaluate(() => !!window.__enemySystem);
  if (!inGame) {
    throw new Error(
      'Never reached gameplay — __enemySystem missing. Last logs:\n' + logsTail()
    );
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

  // ── Record frames ────────────────────────────────────────────────────────
  await page.evaluate(() => { window.__frames = []; window.__recording = true; });
  // Move during the sample so the sim is actually doing work.
  await hold('ArrowUp', 1200);
  await hold('ArrowRight', 1200);
  await page.keyboard.down('KeyD'); // attack while sampling
  await sleep(1200);
  await page.keyboard.up('KeyD');
  await hold('ArrowDown', 1200);
  await page.evaluate(() => { window.__recording = false; });

  const frames = await page.evaluate(() => window.__frames);
  const heapAfterFrames = await readHeap();
  await collect();
  const heapRetained = await readHeap();

  const metrics = await page.metrics();

  const sorted = frames.slice().sort((a, b) => a - b);
  const pct = p => sorted.length ? sorted[Math.floor(sorted.length * p)] : null;
  const mean = frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : null;

  const perfLines = logs.filter(l => l.includes('[PERF]')).slice(-6);

  const report = {
    label: LABEL,
    debugOverlay: DEBUG_ON,
    stressRequested: STRESS,
    stressSpawned: spawned,
    soakSeconds: SOAK,
    soakSamples,
    frames: frames.length,
    frameTimeMs: {
      mean: mean && +mean.toFixed(2),
      p50: pct(0.5) && +pct(0.5).toFixed(2),
      p95: pct(0.95) && +pct(0.95).toFixed(2),
      p99: pct(0.99) && +pct(0.99).toFixed(2),
      max: sorted.length ? +sorted[sorted.length - 1].toFixed(2) : null,
    },
    fps: mean ? +(1000 / mean).toFixed(1) : null,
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
