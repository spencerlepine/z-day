// Scratch: mount the dev .50 cal by spawn, sweep 8 directions, fire to overheat, dismount.
import puppeteer from 'puppeteer';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';
const OUT = resolve(import.meta.dirname, 'output', 'mounted');
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: false, args: ['--window-size=1280,800',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { const t = m.text(); if (/mounted|dismounted|error/i.test(t)) console.log('  [page]', t); });
const press = async (key, ms = 120) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); await sleep(120); };
const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await sleep(ms); for (const k of keys) await page.keyboard.up(k); await sleep(150); };
const shot = async (name) => { await page.screenshot({ path: join(OUT, name + '.png') }); };
const state = () => page.evaluate(() => {
  const m = window.__mountedWeaponSystem; const p = window.__gameStore.getState().playerPosition;
  return { mounted: m.isMounted(), heat: m.getMountedHeat(), x: +p.x.toFixed(1), y: +p.y.toFixed(1) };
});

await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
await sleep(2500);
await page.evaluate(() => window.__gameStore.getState().setCurrentMap('001_overworld'));
await press('KeyD');
let live = false;
for (let i = 0; i < 90 && !live; i++) { await sleep(1000); live = await page.evaluate(() => !!window.__mountedWeaponSystem); }
if (!live) throw new Error('never reached gameplay: ' + errors.join('\n'));
const pending = () => page.evaluate(() => window.__gameStore.getState().pendingSceneId ?? null);
let clear = 0;
for (let i = 0; i < 30 && clear < 4; i++) { if (await pending()) { clear = 0; await press('KeyX', 140); } else clear++; await sleep(500); }
// noon, so screenshots aren't night-dark
await page.evaluate(() => window.__globalStore.getState().setTimeOfDay(0.5));
// stand 1 tile west of the gun's axis (49,43 -> 792, 696.5)
await page.evaluate(() => window.__gameStore.getState().updatePosition({ x: 792 - 7 - 16, y: 696.5 - 5 }));
await sleep(2500);
await shot('01-approach');
console.log('before mount', await state());
await press('KeyW');
await sleep(400);
console.log('after W', await state());
await shot('02-mounted');
const dirs = [['right', ['ArrowRight']], ['down_right', ['ArrowDown', 'ArrowRight']], ['down', ['ArrowDown']],
  ['down_left', ['ArrowDown', 'ArrowLeft']], ['left', ['ArrowLeft']], ['up_left', ['ArrowUp', 'ArrowLeft']],
  ['up', ['ArrowUp']], ['up_right', ['ArrowUp', 'ArrowRight']]];
let i = 3;
for (const [name, keys] of dirs) {
  await hold(keys, 1800);
  await shot(String(i++).padStart(2, '0') + '-aim-' + name);
  const s = await state();
  console.log('aim', name, s, await page.evaluate(() => window.__gameStore.getState().playerPosition && window.__player?.direction));
}
await hold(['ArrowRight'], 1800);
await page.keyboard.down('KeyD');
await sleep(1200);
await shot('11-firing');
console.log('firing 1.2s', await state());
await sleep(1500);
await shot('12-overheated');
console.log('firing 2.7s', await state());
await page.keyboard.up('KeyD');
await sleep(1500);
console.log('released 1.5s', await state());
await sleep(2000);
console.log('released 3.5s', await state());
await press('KeyW');
await sleep(300);
console.log('after dismount W', await state());
await hold(['ArrowLeft'], 600);
console.log('after walking left', await state());
await shot('13-dismounted');
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await browser.close();
