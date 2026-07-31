/**
 * verify.mjs — post-change verification play-test.
 *
 * Confirms the checklist required for any perf change on this branch:
 *   entering the game, movement, combat/kill, loot pickup, inventory,
 *   and at least one map/room transition.
 *
 * Keyboard input only — never page.click().
 * Usage: node verify.mjs [url]
 */

import puppeteer from 'puppeteer';
import { appendFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, resolve } from 'path';

const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
mkdirSync(OUTPUT_DIR, { recursive: true });
const URL = process.argv.find(a => a.startsWith('http')) || 'http://localhost:5173';
const logPath = join(OUTPUT_DIR, 'verify-console.log');
writeFileSync(logPath, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  headless: false,
  args: ['--window-size=1280,800', '--enable-precise-memory-info'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });

const logs = [];
page.on('console', m => { const t = m.text(); logs.push(t); appendFileSync(logPath, t + '\n'); });
page.on('pageerror', e => { const t = '[PAGE_ERROR] ' + e.message; logs.push(t); appendFileSync(logPath, t + '\n'); });

const press = async (k, ms = 120) => { await page.keyboard.down(k); await sleep(ms); await page.keyboard.up(k); await sleep(80); };
const hold = async (k, ms) => { await page.keyboard.down(k); await sleep(ms); await page.keyboard.up(k); await sleep(100); };
const has = re => logs.some(l => re.test(l));

await page.goto(URL, { waitUntil: 'networkidle2' });
await sleep(2500);

// Enter game
await press('KeyD');
await sleep(5000);
const entered = await page.evaluate(() => !!window.__enemySystem);

// Overlay on so debugRuntime.log lines are emitted for assertions
await page.evaluate(() => window.__debugRuntime?.setOverlay(true));
await sleep(500);

const posOf = () => page.evaluate(() => {
  const p = window.__gameStore.getState().playerPosition;
  return { x: Math.round(p.x), y: Math.round(p.y) };
});

// ── Movement ─────────────────────────────────────────────────────────────
const p0 = await posOf();
await hold('ArrowLeft', 700);
await hold('ArrowUp', 700);
const p1 = await posOf();
const moved = p0.x !== p1.x || p0.y !== p1.y;

// ── Combat: attack until an enemy dies ───────────────────────────────────
const dirs = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
let killed = false;
for (let i = 0; i < 40 && !killed; i++) {
  await hold(dirs[i % 4], 500);
  await press('KeyD', 200);
  killed = has(/enemy killed|loot dropped/i);
}

// ── Loot pickup (W) ──────────────────────────────────────────────────────
const invBefore = await page.evaluate(() => window.__gameStore.getState().inventory.length);
for (let i = 0; i < 12; i++) { await press('KeyW'); await hold(dirs[i % 4], 300); }
const invAfter = await page.evaluate(() => window.__gameStore.getState().inventory.length);

// ── Inventory open / scroll / close ──────────────────────────────────────
await press('KeyA'); await sleep(600);
const invOpen = has(/gameplay → inventory/);
await press('ArrowRight'); await press('ArrowDown');
await press('KeyX'); await sleep(500);
const invClosed = has(/inventory → gameplay/);

// ── Map/room transition: force one through the store + a real reload path ─
const beforeMap = await page.evaluate(() => window.__gameStore.getState().currentMap);
const doors = await page.evaluate(() =>
  (window.__interactableSystem?.getOpenedDoorsWithDestination?.() || []).length);

// Walk a long sweep hunting for a door transition to happen naturally.
for (let i = 0; i < 24; i++) {
  await hold(dirs[i % 4], 800);
  await press('KeyW');
  if (has(/map transition:/)) break;
}
const transitioned = has(/map transition:/);
const afterMap = await page.evaluate(() => window.__gameStore.getState().currentMap);

// Enemy/anim-state sanity after all that churn
const finalState = await page.evaluate(() => ({
  enemies: window.__enemySystem.getEnemies().length,
  animStates: window.__animationSystem.debugStateCount(),
}));

const perfLines = logs.filter(l => l.includes('[PERF]')).slice(-3);
const errors = logs.filter(l => l.includes('PAGE_ERROR') || /Uncaught|TypeError/.test(l));

console.log(JSON.stringify({
  entered, moved, from: p0, to: p1,
  killed,
  inventory: { before: invBefore, after: invAfter, pickedUp: invAfter > invBefore },
  invOpen, invClosed,
  transition: { happened: transitioned, beforeMap, afterMap, openDoorsSeen: doors },
  finalState,
  perfLines,
  errors: errors.slice(0, 8),
}, null, 2));

await browser.close();
