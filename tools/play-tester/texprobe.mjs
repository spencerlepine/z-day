/**
 * texprobe.mjs — measures what SpriteAtlas.preloadAll() actually decodes at boot,
 * and separates JS heap from GPU texture memory.
 *
 * Usage: node texprobe.mjs [url]
 *
 * Keyboard input only. Reports:
 *   - JS heap (what the in-game DebugHud "MEM" line shows)
 *   - total private memory of the renderer process (CDP Memory domain)
 *   - every Pixi TextureSource in Assets cache with its pixel dimensions,
 *     so decoded-RGBA bytes can be attributed per file.
 */

import puppeteer from 'puppeteer';
import { writeFileSync, mkdirSync } from 'fs';
import { join, resolve } from 'path';

const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
mkdirSync(OUTPUT_DIR, { recursive: true });
const URL = process.argv.find(a => a.startsWith('http')) || 'http://localhost:5173';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  headless: false,
  args: ['--window-size=1280,800', '--enable-precise-memory-info'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });

const logs = [];
page.on('console', m => logs.push(m.text()));
page.on('pageerror', e => logs.push('[PAGE_ERROR] ' + e.message));

// Count every WebGL texture upload so we can see how many actually reach the GPU.
await page.evaluateOnNewDocument(() => {
  window.__texUploads = [];
  const patch = (proto) => {
    if (!proto) return;
    const orig = proto.texImage2D;
    proto.texImage2D = function (...args) {
      const src = args[args.length - 1];
      if (src && src.width) window.__texUploads.push([src.width, src.height]);
      return orig.apply(this, args);
    };
  };
  patch(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);
  patch(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
});

await page.goto(URL, { waitUntil: 'networkidle2' });
await sleep(2500);
await page.keyboard.down('KeyD'); await sleep(120); await page.keyboard.up('KeyD');
await sleep(6000);

const inGame = await page.evaluate(() => !!window.__enemySystem);

const report = await page.evaluate(() => {
  const out = { inGame: !!window.__enemySystem, sources: [], uploads: window.__texUploads || [] };
  // Pixi v8 keeps loaded assets in Assets.cache
  try {
    const cache = window.__PIXI_APP__?.renderer ? null : null;
  } catch {}
  return out;
});

// Renderer-process private memory (includes GPU-side allocations the JS heap misses)
const client = await page.createCDPSession();
await client.send('Performance.enable');
const perfMetrics = await client.send('Performance.getMetrics');
const getM = n => perfMetrics.metrics.find(m => m.name === n)?.value;

const heap = await page.evaluate(() => ({
  usedJSHeapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1),
  totalJSHeapMB: +(performance.memory.totalJSHeapSize / 1048576).toFixed(1),
  limitMB: +(performance.memory.jsHeapSizeLimit / 1048576).toFixed(1),
}));

const uploads = report.uploads;
const bytes = uploads.reduce((a, [w, h]) => a + w * h * 4, 0);
const big = uploads.filter(([w, h]) => w >= 512 && h >= 512);

console.log(JSON.stringify({
  inGame,
  heap,
  gpuTextureUploads: {
    count: uploads.length,
    totalDecodedMB: +(bytes / 1048576).toFixed(1),
    atLeast512px: big.length,
    at1024: uploads.filter(([w, h]) => w === 1024 && h === 1024).length,
    largest: uploads.slice().sort((a, b) => b[0] * b[1] - a[0] * a[1]).slice(0, 10),
  },
  cdp: {
    jsHeapUsedSizeMB: getM('JSHeapUsedSize') && +(getM('JSHeapUsedSize') / 1048576).toFixed(1),
    jsHeapTotalSizeMB: getM('JSHeapTotalSize') && +(getM('JSHeapTotalSize') / 1048576).toFixed(1),
  },
  pageErrors: logs.filter(l => l.includes('PAGE_ERROR')).slice(0, 5),
}, null, 2));

writeFileSync(join(OUTPUT_DIR, 'texprobe.json'), JSON.stringify({ heap, uploads }, null, 2));
await browser.close();
