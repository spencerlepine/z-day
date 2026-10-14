/**
 * walk-to-building.mjs — walks the player east into the Log Cabin on 001_overworld until it hits
 * the wall and stops.
 *
 *   node walk-to-building.mjs            e2e: debug.input.hold, ONE screenshot -> output/walk-to-building.png
 *   node walk-to-building.mjs --record   we own the clock: setFrame + tick(2) per captured page frame,
 *                                        piped to ffmpeg at 30 fps -> output/walk-to-building.mp4
 */
import { spawn } from 'child_process';
import { join } from 'path';
import { launch, OUTPUT_DIR } from './lib.mjs';

const RECORD = process.argv.includes('--record');
const MAP = '001_overworld';
const START = { x: 57, y: 62 };       // open ground west of the cabin (spans x 61-64, y 59-63)
const DPAD = 'right';
const DY = 0, DX = 1;
const CHUNK = RECORD ? 2 : 10;         // ticks per step; 2 ticks/frame at 60 Hz = real time at 30 fps
const MAX_TICKS = 15 * 60 - 60;        // keep the clip under ~15 game seconds
const STUCK_STEPS = RECORD ? 15 : 3;   // unchanged position for this many steps = stopped
const TAIL_FRAMES = RECORD ? 45 : 0;   // record 1.5 s of standing against the wall
const NEIGHBOUR_ROW = 7 + DY, NEIGHBOUR_COL = 7 + DX; // observation tiles are a 15x15 window centred on the player

const { browser, page, agent } = await launch({ seed: 1 });
const fail = async (msg) => { console.log(`FAIL: ${msg}`); await browser.close(); process.exit(1); };

let ff = null, frames = 0, ffDone = null;
const mp4 = join(OUTPUT_DIR, 'walk-to-building.mp4');
const grab = async () => {
  const png = await page.screenshot({ type: 'png' });
  if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
  frames++;
};
if (RECORD) {
  ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  ffDone = new Promise((r) => ff.on('close', r));
}

await agent.call('debug.world.travel', MAP);
await agent.call('debug.scene.skip');
await agent.call('debug.enemies.clear');
await agent.call('debug.player.teleport', START.x, START.y);
await agent.tick(2, { dpad: 'none', pressed: [] }, true);
const s0 = await agent.call('debug.state.snapshot');
if (s0.map !== MAP || s0.tile.x !== START.x || s0.tile.y !== START.y) await fail(`bad start ${JSON.stringify(s0.tile)} on ${s0.map}`);

const pos = async () => { const o = await agent.call('observe'); return { x: o.player.x, y: o.player.y, o }; };
let p = await pos();
const startPos = { x: p.x, y: p.y };
const path = [`${s0.tile.x},${s0.tile.y}`];
if (RECORD) await grab();

let ticks = 0, still = 0, moved = false;
while (ticks < MAX_TICKS && still < STUCK_STEPS) {
  if (RECORD) { await agent.tick(CHUNK, { dpad: DPAD, pressed: [] }, true); await grab(); }
  else await agent.call('debug.input.hold', DPAD, CHUNK);
  ticks += CHUNK;
  const q = await pos();
  const dist = Math.hypot(q.x - p.x, q.y - p.y);
  if (dist > 1e-6) { moved = true; still = 0; } else still++;
  p = q;
  const t = `${Math.floor(p.x)},${Math.floor(p.y)}`;
  if (path[path.length - 1] !== t) path.push(t);
}
if (RECORD) {
  await agent.tick(1, { dpad: 'none', pressed: [] }, true);
  for (let i = 0; i < TAIL_FRAMES; i++) { await agent.tick(2, { dpad: 'none', pressed: [] }, true); await grab(); }
  ff.stdin.end();
  await ffDone;
}

const s1 = await agent.call('debug.state.snapshot');
const hit = p.o.tiles[NEIGHBOUR_ROW][NEIGHBOUR_COL];
const travelled = Math.hypot(p.x - startPos.x, p.y - startPos.y);
if (!RECORD) await agent.screenshot('walk-to-building');

const problems = [];
if (!moved || travelled < 2) problems.push(`player barely moved (${travelled.toFixed(2)} tiles)`);
if (still < STUCK_STEPS) problems.push(`never stopped within ${MAX_TICKS} ticks`);
if (hit !== 'wall' && hit !== 'water') problems.push(`stopped but adjacent tile is '${hit}', not a collider`);
if (agent.errors.length) problems.push(`page errors: ${agent.errors.join(' | ')}`);

console.log(`${problems.length ? 'FAIL' : 'PASS'} ${RECORD ? '(record)' : '(e2e)'}: start tile ${START.x},${START.y} -> end tile ${s1.tile.x},${s1.tile.y} ` +
  `(${travelled.toFixed(2)} tiles in ${ticks} ticks), hit '${hit}' at ${s1.tile.x + DX},${s1.tile.y + DY}` +
  (RECORD ? `, ${frames} frames -> ${mp4}` : ''));
console.log(`path: ${path.join(' -> ')}`);
for (const pr of problems) console.log(`  - ${pr}`);
await browser.close();
process.exit(problems.length ? 1 : 0);
