/**
 * _exit-shot.mjs — one-off: an enemy walking into a forest opening's trigger vanishes.
 *
 * Stands the player inside 001's west opening, drops a shambler just past its `area_exit`, and shoots
 * while it chases the player in: the frame it touches the trigger it is removed quietly
 * (`EnemySystem.removeQuietly`). Logs the enemy count per shot. Needs `npm run dev` and Xvfb:
 *   DISPLAY=:99 node _exit-shot.mjs [--swiftshader]
 */
import puppeteer from 'puppeteer';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';

const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
mkdirSync(OUTPUT_DIR, { recursive: true });
const SWIFTSHADER = process.argv.includes('--swiftshader');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  headless: false,
  args: ['--window-size=1280,800', ...(SWIFTSHADER ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const logs = [];
page.on('console', (m) => { if (m.text().includes('left the map')) logs.push(m.text()); });
const press = async (key, ms = 120) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); await sleep(90); };

await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
await sleep(2500);
await page.evaluate(() => window.__gameStore.getState().setCurrentMap('001_overworld'));
await press('KeyD');
for (let i = 0; i < 90 && !(await page.evaluate(() => !!window.__enemySystem)); i++) await sleep(1000);
for (let i = 0, clear = 0; i < 30 && clear < 4; i++) {
  if (await page.evaluate(() => window.__gameStore.getState().pendingSceneId ?? null)) { clear = 0; await press('KeyX', 140); } else clear++;
  await sleep(500);
}
await page.evaluate(() => window.__lightingRuntime.setEnabled(false));
await page.evaluate(() => window.__debugRuntime.setOverlay(true));

// The player inside the opening, facing out; the trigger is tiles x 22-23, the shambler just past it.
await page.evaluate(() => window.__gameStore.getState().updatePosition({ x: 25 * 16, y: 47 * 16 }));
await sleep(2500);
// Clear the wave so the one shambler is the only enemy, then drop it past the trigger.
const count = () => page.evaluate(() => window.__enemySystem.getEnemies().length);
await page.evaluate(() => {
  const es = window.__enemySystem;
  for (const e of [...es.getEnemies()]) es['removeQuietly'](es.getEnemies().indexOf(e));
  es['createEnemy']('walker-zombie', 20 * 16 + 4, 47 * 16 + 2);
});
const shots = [];
for (let k = 0; k < 10; k++) {
  const file = `exit-enemy-${k}.png`;
  await page.screenshot({ path: join(OUTPUT_DIR, file) });
  const pos = await page.evaluate(() => window.__enemySystem.getEnemies().map((e) => [Math.round(e.x / 16 * 10) / 10, Math.round(e.y / 16 * 10) / 10, e.state]));
  shots.push({ file, enemies: await count(), at: pos });
  await sleep(3000);
}
console.log(JSON.stringify({ shots, logs }, null, 1));
await browser.close();
