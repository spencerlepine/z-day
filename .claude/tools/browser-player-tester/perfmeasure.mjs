/**
 * perfmeasure.mjs — heap + frame-time measurement harness for Z-Day.
 *
 * Usage:
 *   node perfmeasure.mjs [--debug] [--enemies N] [--label NAME] [url]
 *
 *   --debug      turn the runtime debug overlay ON (debug.view.overlay)
 *   --enemies N  stress-spawn N extra walkers around the player before measuring
 *   --soak S     play for S seconds first, sampling retained heap
 *   --label      name used in the emitted JSON report
 *   --lighting on|off  force the lighting pass on or off (debug.world.setLighting)
 *   --swiftshader      force Chrome's software WebGL backend — needed on a host with no
 *                      GPU (/dev/dri absent), where Pixi otherwise fails with "No available
 *                      adapters". Frame times are then software-rasterised and meaningless
 *                      for fill-rate; heap, texture and object counts are still valid.
 *
 * Runs a fresh `?mode=llm` game (see lib.mjs) and samples with `debug.time.realtime(true)`, so
 * the frame rate is the browser loop's own. Emits a JSON line to stdout and appends to output/perf-results.jsonl.
 */

import { appendFileSync } from 'fs';
import { join } from 'path';
import { DEFAULT_URL, launch, OUTPUT_DIR } from './lib.mjs';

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
const URL = argv.find(a => a.startsWith('http')) || DEFAULT_URL;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function run() {
  const { browser, page, agent } = await launch({
    url: URL,
    width: 1280,
    height: 800,
    // Headed when there is a display: headless shell falls back to software WebGL, which makes
    // frame times meaningless. `--swiftshader` forces it (the default with no GPU).
    ...(SWIFTSHADER ? { swiftshader: true } : {}),
    args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'],
    consoleLog: join(OUTPUT_DIR, `perf-console-${LABEL}.log`),
  });
  const { call, logs } = agent;
  const IDLE = { dpad: 'none', pressed: [] };
  const setFrame = (frame) => call('setFrame', frame);

  // ── Frame-rate probe ──────────────────────────────────────────────────────
  // Counts its own rAF ticks over a fixed wall-clock window. Pixi's ticker and the game loop each
  // hold their own rAF chain, so wrapping requestAnimationFrame mixes their deltas; a plain tick
  // count over a window is immune to that. The game's own [PERF] line (debug overlay on) is the
  // authority on logic cost.
  await page.evaluate(() => {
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

  // The fresh game plays the intro cutscene, and the loop's story branch skips every gameplay
  // system — so without dismissing it the harness samples a static modal.
  const open = await call('debug.scene.skip');
  if (open) throw new Error(`Story scene "${open}" still open — not in live gameplay.`);

  if (LIGHTING) await call('debug.world.setLighting', LIGHTING === 'on');
  await call('debug.view.overlay', DEBUG_ON);
  const { overlay } = await call('debug.state.snapshot');
  if (overlay !== DEBUG_ON) throw new Error(`Overlay state ${overlay} != requested ${DEBUG_ON}`);

  // Move a little so systems are warm and the camera has settled.
  await call('debug.input.hold', 'left', 30);
  await call('debug.input.hold', 'down', 30);
  await call('debug.input.hold', 'right', 30);
  await call('tick', 30);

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
  // Past the difficulty cap, on a ring around the player.
  let spawned = 0;
  if (STRESS > 0) {
    const { tile } = await call('debug.state.snapshot');
    for (let i = 0; i < STRESS; i++) {
      const a = (i / STRESS) * Math.PI * 2, r = 4 + (i % 4);
      await call('debug.enemies.spawn', 'walker-zombie', tile.x + Math.round(Math.cos(a) * r), tile.y + Math.round(Math.sin(a) * r));
      spawned++;
    }
    await call('tick', 150);
  }

  // From here the browser's own loop runs, so frame rate and [PERF] are real; frames held by
  // setFrame drive the player, as a held key would.
  await call('debug.time.realtime', true);

  // ── Optional soak: play for SOAK seconds, sampling retained heap over time ─
  const soakSamples = [];
  if (SOAK > 0) {
    const dirs = ['up', 'right', 'down', 'left'];
    const deadline = Date.now() + SOAK * 1000;
    let i = 0;
    while (Date.now() < deadline) {
      await setFrame({ dpad: dirs[i % 4], pressed: [] }); await sleep(700);
      await setFrame({ dpad: 'none', pressed: ['A'] }); await sleep(120); // attack, so enemies die and particles/anims churn
      await setFrame(IDLE); await sleep(80);
      i++;
      if (i % 8 === 0) {
        await collect();
        const h = await readHeap();
        const st = await agent.eval(() => {
          const { animationSystem, enemySystem } = window.__zdayAgent.debug.internals();
          return { animStates: animationSystem.debugStateCount?.() ?? null, enemies: enemySystem.getEnemies().length };
        });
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
  await setFrame({ dpad: 'up', pressed: [] }); await sleep(1200);
  await setFrame({ dpad: 'right', pressed: [] }); await sleep(1200);
  await setFrame({ dpad: 'none', pressed: ['A'] }); await sleep(1200); // attack while sampling
  await setFrame({ dpad: 'down', pressed: [] }); await sleep(1200);
  await setFrame(IDLE);
  const probe = await fpsPromise;
  await call('debug.time.realtime', false);

  const stage = await agent.eval(() => {
    const { lighting, lightingRuntime } = window.__zdayAgent.debug.internals();
    return { stageChildren: lighting?.['stage']?.children.length ?? null, lightingEnabled: lightingRuntime.enabled };
  });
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
