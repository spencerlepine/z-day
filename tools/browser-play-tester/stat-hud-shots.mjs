/**
 * stat-hud-shots.mjs — screenshots of the top-left stat card with four buffs and one debuff
 * applied, at 720p and 1080p, plus a crop of just the card. For checking the card's sizing.
 *
 * Usage: node stat-hud-shots.mjs [--swiftshader] [url]
 * Saved to output/stat-hud-<w>x<h>{,-crop}.png. Keyboard input only — never page.click().
 */
import puppeteer from 'puppeteer';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';

const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
mkdirSync(OUTPUT_DIR, { recursive: true });
const argv = process.argv.slice(2);
const SWIFTSHADER = argv.includes('--swiftshader');
const URL = argv.find(a => a.startsWith('http')) || 'http://localhost:5173';
const SIZES = [[1280, 720], [1920, 1080]];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function shoot([w, h]) {
  const browser = await puppeteer.launch({
    headless: false,
    args: [`--window-size=${w},${h + 140}`,
      ...(SWIFTSHADER ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const press = async (key, ms = 120) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); await sleep(90); };

  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(2500);
  await press('KeyD');
  let live = false;
  for (let i = 0; i < 90 && !live; i++) { await sleep(1000); live = await page.evaluate(() => !!document.querySelector('.stat-hud') && document.querySelector('.stat-hud').style.display !== 'none'); }
  if (!live) throw new Error('never reached gameplay: ' + errors.join('\n'));

  // Same intro-cutscene dismissal as lighting-shots.mjs.
  const pending = () => page.evaluate(() => window.__gameStore.getState().pendingSceneId ?? null);
  let clear = 0;
  for (let i = 0; i < 30 && clear < 4; i++) {
    if (await pending()) { clear = 0; await press('KeyX', 140); } else clear++;
    await sleep(500);
  }

  // Same module URLs the app loaded, so these are the live singletons.
  await page.evaluate(async () => {
    const { applyPlayerBuff } = await import('/src/systems/actors/PlayerBuffs.ts');
    const { playerDebuffs } = await import('/src/entities/traits/Debuffs.ts');
    for (const [type, s] of [['staminaBoost', 60], ['strength', 120], ['poisonResist', 240], ['regeneration', 400]]) {
      applyPlayerBuff({ type, durationSeconds: s });
    }
    playerDebuffs.apply({ type: 'bleed', durationSeconds: 600 });
    window.__gameStore.getState().modifyHealth(-35);
  });
  await sleep(1500);

  await page.screenshot({ path: join(OUTPUT_DIR, `stat-hud-${w}x${h}.png`) });
  const box = await page.evaluate(() => {
    const r = document.querySelector('.stat-hud').getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  const pad = 12;
  await page.screenshot({
    path: join(OUTPUT_DIR, `stat-hud-${w}x${h}-crop.png`),
    clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + pad * 6, height: box.height + pad * 2 },
  });
  console.log(JSON.stringify({ size: `${w}x${h}`, card: box, errors }));
  await browser.close();
}

for (const s of SIZES) await shoot(s);
