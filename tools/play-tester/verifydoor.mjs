/**
 * verifydoor.mjs — drives the player to a known door and confirms a real map
 * transition repopulates the new chunk (enemies, interactables, dogs, tiles).
 * Keyboard input only.
 */
import puppeteer from 'puppeteer';
import { writeFileSync, mkdirSync } from 'fs';
import { join, resolve } from 'path';
const OUT = resolve(import.meta.dirname, 'output');
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TARGET = { x: 21, y: 23 }; // overworld_0_002 -> overworld_1

const browser = await puppeteer.launch({ headless:false, args:['--window-size=1280,800','--enable-precise-memory-info'] });
const page = await browser.newPage();
await page.setViewport({width:1280,height:800});
const logs=[]; page.on('console',m=>logs.push(m.text()));
page.on('pageerror',e=>logs.push('[PAGE_ERROR] '+e.message));
const press=async(k,ms=120)=>{await page.keyboard.down(k);await sleep(ms);await page.keyboard.up(k);await sleep(70)};
const hold=async(k,ms)=>{await page.keyboard.down(k);await sleep(ms);await page.keyboard.up(k);await sleep(90)};

await page.goto('http://localhost:5173',{waitUntil:'networkidle2'});
await sleep(2500);
await press('KeyD'); await sleep(5000);
await page.evaluate(()=>window.__debugRuntime?.setOverlay(true)); await sleep(400);

const tile = () => page.evaluate(()=>{const p=window.__gameStore.getState().playerPosition;return {x:Math.floor(p.x/16),y:Math.floor(p.y/16),map:window.__gameStore.getState().currentMap}});
const snap = () => page.evaluate(()=>({
  map: window.__gameStore.getState().currentMap,
  enemies: window.__enemySystem.getEnemies().length,
  animStates: window.__animationSystem.debugStateCount(),
}));

const before = await snap();
// Walk toward the door, dominant axis first, re-reading position each step.
let cur = await tile(); const path=[cur];
for (let i=0;i<70;i++){
  const dx=TARGET.x-cur.x, dy=TARGET.y-cur.y;
  if (Math.abs(dx)<=0 && Math.abs(dy)<=0) break;
  if (Math.abs(dx)>=Math.abs(dy)) await hold(dx>0?'ArrowRight':'ArrowLeft',430);
  else await hold(dy>0?'ArrowDown':'ArrowUp',430);
  await press('KeyW'); // open the door when adjacent
  const nxt = await tile();
  if (nxt.map!==cur.map) { cur=nxt; path.push(nxt); break; }
  // if stuck (blocked), jog perpendicular to get around the obstacle
  if (nxt.x===cur.x && nxt.y===cur.y) await hold(Math.abs(dx)>=Math.abs(dy)?(dy>0?'ArrowDown':'ArrowUp'):(dx>0?'ArrowRight':'ArrowLeft'),430);
  cur=nxt; path.push(cur);
  if (logs.some(l=>/map transition:/.test(l))) break;
}
await sleep(1500);
const after = await snap();
// Move in the new map to confirm collision/tiles are live, not a blank room.
const q0=await tile(); await hold('ArrowDown',600); await hold('ArrowRight',600); const q1=await tile();

console.log(JSON.stringify({
  transitioned: logs.some(l=>/map transition:/.test(l)),
  transitionLog: logs.filter(l=>/map transition:/.test(l)),
  interactLogs: logs.filter(l=>/interact:/.test(l)).slice(-4),
  before, after,
  movesAfterTransition: {from:q0,to:q1, moved: q0.x!==q1.x||q0.y!==q1.y},
  finalTile: cur,
  perf: logs.filter(l=>l.includes('[PERF]')).slice(-2),
  errors: logs.filter(l=>/PAGE_ERROR|Uncaught|TypeError/.test(l)).slice(0,6),
},null,2));
writeFileSync(join(OUT,'verifydoor.log'), logs.join('\n'));
await browser.close();
