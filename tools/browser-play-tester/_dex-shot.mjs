import puppeteer from 'puppeteer';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: false, args: ['--window-size=1280,800','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const press = async (k, ms = 120) => { await page.keyboard.down(k); await sleep(ms); await page.keyboard.up(k); await sleep(150); };
await page.goto('http://localhost:5173', { waitUntil: 'networkidle2' });
await sleep(2500);
await press('KeyD');
let live = false;
for (let i = 0; i < 90 && !live; i++) { await sleep(1000); live = await page.evaluate(() => !!window.__enemySystem); }
const pending = () => page.evaluate(() => window.__gameStore.getState().pendingSceneId ?? null);
for (let i = 0; i < 8; i++) { await press('KeyX', 140); await sleep(700); }
let clear = 0;
for (let i = 0; i < 30 && clear < 4; i++) { if (await pending()) { clear = 0; await press('KeyX', 140); } else clear++; await sleep(500); }
await page.evaluate(() => { const s = window.__gameStore.getState(); for (const t of ['walker-zombie','soldier-zombie','sprinter-zombie','sand-golem-boss']) s.recordEnemyKill(t); });
await press('KeyA'); await sleep(500);
for (let i = 0; i < 4; i++) { await press('KeyE'); }
await sleep(500);
await page.screenshot({ path: 'tools/browser-play-tester/output/dex-top.png' });
for (let i = 0; i < 20; i++) await press('ArrowDown', 60);
await sleep(300);
await page.screenshot({ path: 'tools/browser-play-tester/output/dex-bottom.png' });
for (let i = 0; i < 6; i++) await press('KeyQ');
await sleep(300);
await page.screenshot({ path: 'tools/browser-play-tester/output/inv.png' });
console.log(errors.join('\n') || 'no errors');
await browser.close();
