/**
 * stat-hud-shots.mjs — screenshots of the top-left stat card with four buffs and one debuff
 * applied, at 720p and 1080p, plus a crop of just the card. For checking the card's sizing.
 *
 * Usage: node stat-hud-shots.mjs [--swiftshader] [url]
 * Saved to output/stat-hud-<w>x<h>{,-crop}.png. Runs a fresh `?mode=llm` game (see lib.mjs).
 */
import { DEFAULT_URL, launch } from './lib.mjs';

const argv = process.argv.slice(2);
const SWIFTSHADER = argv.includes('--swiftshader');
const URL = argv.find(a => a.startsWith('http')) || DEFAULT_URL;
const SIZES = [[1280, 720], [1920, 1080]];

async function shoot([w, h]) {
  const { browser, page, agent } = await launch({ url: URL, width: w, height: h, ...(SWIFTSHADER ? { swiftshader: true } : {}) });
  const { call, tick, errors } = agent;
  const open = await call('debug.scene.skip');
  if (open) throw new Error(`story "${open}" still open`);

  for (const [type, s] of [['staminaBoost', 60], ['strength', 120], ['poisonResist', 240], ['regeneration', 400]]) {
    await call('debug.player.buff', type, s);
  }
  await call('debug.player.debuff', 'bleed', 600);
  const { health } = await call('debug.state.snapshot');
  await call('debug.player.setHealth', health - 35);
  await tick(90, { dpad: 'none', pressed: [] });

  await agent.screenshot(`stat-hud-${w}x${h}`);
  const box = await page.evaluate(() => {
    const r = document.querySelector('.stat-hud').getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  const pad = 12;
  await agent.screenshot(`stat-hud-${w}x${h}-crop`, {
    clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + pad * 6, height: box.height + pad * 2 },
  });
  console.log(JSON.stringify({ size: `${w}x${h}`, card: box, errors }));
  await browser.close();
}

for (const s of SIZES) await shoot(s);
