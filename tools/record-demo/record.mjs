#!/usr/bin/env node
/**
 * record-demo — the reference recorder for Z-Day's record mode.
 *
 * Opens the game on `?record=1` in headless Chromium, where the game never advances on its own.
 * Per video frame it lets a toy policy pick a controller frame (every 4 ticks), calls
 * `__zdayAgent.tick(ticksPerFrame)`, screenshots the whole page (the HUD and menus are DOM) and
 * pipes the PNG to ffmpeg at a fixed 30 fps. Capture speed never shows in the video: 2 ticks per
 * frame plays at normal speed however slowly the frames were taken.
 *
 *   npm run bootstrap:ai-training-build && npx vite preview          # in the repo root
 *   node record.mjs --seconds 60 --policy walk        # here
 *
 * Options:
 *   --url <url>              default http://localhost:4173/?record=1
 *   --seconds <n>            game seconds to record (default 60); stops early on death
 *   --out <file.mp4>         default out/demo.mp4, with a sidecar out/demo.json
 *   --ticks-per-frame <n>    default 2 (normal speed at 30 fps); 4 is a 2× timelapse
 *   --policy random|walk     default walk
 *   --flags <a,b>            extra Chromium flags, e.g. --use-angle=swiftshader
 *   --live                   play mode instead: headed window on `&live=1`, tick(1) every 1/60 s
 *                            of wall time, no video; stays open on death until Ctrl+C
 *
 * Kept small on purpose: the real recorder is Python (`tools/ai-player/`) and this is its template.
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const TICK_RATE = 60;
const VIDEO_FPS = 30;
/** Ticks each policy decision is held for — the training side's action repeat. */
const ACTION_REPEAT = 4;
const VIEWPORT = { width: 1280, height: 720 };

const DPADS = ['none', 'up', 'down', 'left', 'right', 'up_left', 'up_right', 'down_left', 'down_right'];
const BUTTONS = ['A', 'B', 'X', 'Y', 'L', 'R', 'ZL', 'ZR', 'PLUS', 'MINUS'];
const MOVES = ['up', 'down', 'left', 'right'];

function parseArgs(argv) {
  const opts = {
    url: 'http://localhost:4173/?record=1',
    seconds: 60,
    out: 'out/demo.mp4',
    ticksPerFrame: 2,
    policy: 'walk',
    flags: [],
    live: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === '--url') opts.url = value();
    else if (arg === '--seconds') opts.seconds = Number(value());
    else if (arg === '--out') opts.out = value();
    else if (arg === '--ticks-per-frame') opts.ticksPerFrame = Number(value());
    else if (arg === '--policy') opts.policy = value();
    else if (arg === '--flags') opts.flags = value().split(',').filter(Boolean);
    else if (arg === '--live') opts.live = true;
    else throw new Error(`unknown option ${arg}`);
  }
  if (!['random', 'walk'].includes(opts.policy)) throw new Error(`--policy must be random or walk`);
  if (!Number.isInteger(opts.ticksPerFrame) || opts.ticksPerFrame < 1) throw new Error('--ticks-per-frame must be a positive integer');
  if (!(opts.seconds > 0)) throw new Error('--seconds must be positive');
  return opts;
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Random d-pad, plus a random button a third of the time. */
function randomPolicy() {
  return () => ({ dpad: pick(DPADS), pressed: Math.random() < 0.33 ? [pick(BUTTONS)] : [] });
}

/**
 * Walks around: heads for the nearest door in view (opening a shut one with A), else holds one
 * direction until stuck. Pages through dialogs, backs out of any other menu, and opens the
 * inventory now and then.
 */
function walkPolicy() {
  // West first: from the new-game spawn that reaches the area exit into the next map in ~10 s.
  let dir = 'left';
  let decisions = 0;
  let escapeUntil = 0;
  let ignoreDoorsUntil = 0;
  let inventoryCloseAt = -1;
  let last = null;
  let still = 0;
  const tap = (button) => ({ dpad: 'none', pressed: decisions % 2 === 0 ? [button] : [] });

  return (obs, events) => {
    decisions++;
    if (events.some((e) => e.type === 'room_entered')) ignoreDoorsUntil = decisions + 60;
    const surface = obs.menu.surface;
    if (surface === 'dialog') return tap('A');
    if (surface === 'inventory') {
      if (inventoryCloseAt < 0) inventoryCloseAt = decisions + 30;
      return decisions >= inventoryCloseAt ? tap('B') : { dpad: 'none', pressed: [] };
    }
    inventoryCloseAt = -1;
    if (surface !== 'none') return tap('B');
    // About every 20 s of game time.
    if (decisions % 300 === 0) return { dpad: 'none', pressed: ['Y'] };

    const { x, y } = obs.player;
    still = last && Math.hypot(x - last.x, y - last.y) < 0.05 ? still + 1 : 0;
    last = { x, y };
    if (still >= 8) {
      dir = pick(MOVES.filter((m) => m !== dir));
      escapeUntil = decisions + 12;
      still = 0;
    }
    if (decisions >= escapeUntil && decisions >= ignoreDoorsUntil) {
      const door = nearestTile(obs.tiles, 'door_open') ?? nearestTile(obs.tiles, 'door_locked');
      if (door && obs.tiles[door.row][door.col] === 'door_locked' && Math.abs(door.dx) + Math.abs(door.dy) <= 2) {
        return tap('A');
      }
      if (door) {
        if (Math.abs(door.dx) >= 1) dir = door.dx < 0 ? 'left' : 'right';
        else dir = door.dy < 0 ? 'up' : 'down';
      }
    }
    if (decisions >= escapeUntil && Math.random() < 0.01) dir = pick(MOVES);
    return { dpad: dir, pressed: [] };
  };
}

/** The nearest tile of `category` in the observation grid, as an offset from the player's cell. */
function nearestTile(tiles, category) {
  const c = Math.floor(tiles.length / 2);
  let best = null;
  for (let row = 0; row < tiles.length; row++) {
    for (let col = 0; col < tiles[row].length; col++) {
      if (tiles[row][col] !== category) continue;
      const dx = col - c;
      const dy = row - c;
      if (!best || Math.abs(dx) + Math.abs(dy) < Math.abs(best.dx) + Math.abs(best.dy)) best = { dx, dy, row, col };
    }
  }
  return best;
}

function gitCommit(repoRoot) {
  try {
    const sha = execSync('git rev-parse --short HEAD', { cwd: repoRoot }).toString().trim();
    const dirty = execSync('git status --porcelain', { cwd: repoRoot }).toString().trim() !== '';
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return null;
  }
}

/** Loads the page, waits for the bridge, and reports the WebGL renderer it got. */
async function openGame(page, url) {
  await page.goto(url);
  try {
    await page.waitForFunction(() => window.__zdayAgent?.ready, null, { timeout: 30_000 });
  } catch {
    throw new Error('no window.__zdayAgent: serve a build with the bridge (npm run bootstrap:ai-training-build, or npm run dev)');
  }
  await page.evaluate(() => window.__zdayAgent.ready());
  if (!(await page.evaluate(() => typeof window.__zdayAgent.tick === 'function'))) {
    throw new Error('the bridge has no tick(): the page is not in record mode (add ?record=1)');
  }
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'webgl (renderer hidden)';
  });
  if (!renderer) throw new Error('no WebGL in this browser; try --flags --use-angle=swiftshader');
  return renderer;
}

/** One step: maybe a new policy frame, then `ticks` ticks. Returns the bridge's tick result. */
async function step(page, frame, ticks) {
  return page.evaluate(([f, n]) => {
    const agent = window.__zdayAgent;
    if (f) agent.setFrame(f);
    return agent.tick(n);
  }, [frame, ticks]);
}

async function record(opts) {
  const out = resolve(opts.out);
  mkdirSync(dirname(out), { recursive: true });
  const browser = await chromium.launch({ args: opts.flags });
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const renderer = await openGame(page, opts.url);
  // CDP's own screenshot call, which skips Playwright's extra settling and is ~25% faster here.
  const cdp = await page.context().newCDPSession(page);

  const ffmpeg = spawn('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(VIDEO_FPS), '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const encoded = new Promise((ok, fail) => ffmpeg.on('close', (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg exited ${code}`)))));

  const policy = opts.policy === 'walk' ? walkPolicy() : randomPolicy();
  const maxTicks = Math.round(opts.seconds * TICK_RATE);
  const eventCounts = {};
  let obs = await page.evaluate(() => window.__zdayAgent.observe());
  let recent = [];
  let ticks = 0;
  let frames = 0;
  let nextDecision = 0;
  let done = false;
  const started = Date.now();

  while (ticks < maxTicks && !done) {
    let frame = null;
    if (ticks >= nextDecision) {
      frame = policy(obs, recent);
      recent = [];
      nextDecision += ACTION_REPEAT;
    }
    const n = Math.min(opts.ticksPerFrame, maxTicks - ticks);
    const result = await step(page, frame, n);
    ticks += n;
    obs = result.observation;
    done = result.done;
    recent.push(...result.events);
    for (const e of result.events) eventCounts[e.type] = (eventCounts[e.type] ?? 0) + 1;

    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    if (!ffmpeg.stdin.write(Buffer.from(data, 'base64'))) await new Promise((ok) => ffmpeg.stdin.once('drain', ok));
    frames++;
    if (frames % 150 === 0) {
      const fps = frames / ((Date.now() - started) / 1000);
      console.log(`${(ticks / TICK_RATE).toFixed(0)}s / ${opts.seconds}s game time, ${fps.toFixed(1)} capture fps`);
    }
  }
  const captureSeconds = (Date.now() - started) / 1000;
  ffmpeg.stdin.end();
  await encoded;
  await browser.close();

  const bytes = statSync(out).size;
  const gameSeconds = ticks / TICK_RATE;
  const sidecar = {
    url: opts.url,
    policy: opts.policy,
    ticks_per_frame: opts.ticksPerFrame,
    ticks,
    game_seconds: gameSeconds,
    frames,
    video_seconds: frames / VIDEO_FPS,
    done,
    capture_wall_seconds: Number(captureSeconds.toFixed(2)),
    capture_fps: Number((frames / captureSeconds).toFixed(2)),
    file_bytes: bytes,
    mb_per_game_minute: Number((bytes / 1e6 / (gameSeconds / 60)).toFixed(3)),
    chromium_flags: opts.flags,
    webgl_renderer: renderer,
    git_commit: gitCommit(resolve(dirname(fileURLToPath(import.meta.url)), '../..')),
    event_counts: eventCounts,
  };
  const sidecarPath = out.replace(/\.mp4$/, '') + '.json';
  writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2) + '\n');
  console.log(`wrote ${out} (${frames} frames, ${(bytes / 1e6).toFixed(1)} MB) and ${sidecarPath}`);
  console.log(`capture ${sidecar.capture_fps} fps, ${sidecar.mb_per_game_minute} MB per game minute`);
}

/** Play mode: the same loop at wall-clock speed in a visible window, one tick per 1/60 s. */
async function live(opts) {
  const url = new URL(opts.url);
  url.searchParams.set('live', '1');
  const browser = await chromium.launch({
    headless: false,
    args: ['--autoplay-policy=no-user-gesture-required', ...opts.flags],
  });
  // No fixed viewport: live play follows the window.
  const page = await browser.newPage({ viewport: null });
  await openGame(page, url.toString());

  const policy = opts.policy === 'walk' ? walkPolicy() : randomPolicy();
  const stats = { ticks: 0, rooms: new Set(), kills: 0, items: 0 };
  let obs = await page.evaluate(() => window.__zdayAgent.observe());
  let recent = [];
  const started = performance.now();
  while (true) {
    const frame = stats.ticks % ACTION_REPEAT === 0 ? policy(obs, recent) : null;
    if (frame) recent = [];
    const result = await step(page, frame, 1);
    stats.ticks++;
    obs = result.observation;
    recent.push(...result.events);
    for (const e of result.events) {
      if (e.type === 'room_entered') stats.rooms.add(e.data.room_id);
      if (e.type === 'enemy_killed') stats.kills++;
      if (e.type === 'item_picked_up' && e.data.first_collection) stats.items += e.data.count;
    }
    if (result.done) break;
    // Drift-corrected: tick n is due at n/60 s after the start; a slow tick just runs late.
    const wait = started + (stats.ticks * 1000) / TICK_RATE - performance.now();
    if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
  }
  console.log(`died after ${(stats.ticks / TICK_RATE).toFixed(1)} s: ${stats.rooms.size} rooms, ${stats.kills} kills, ${stats.items} items`);
  console.log('window stays open; Ctrl+C to quit');
  await new Promise(() => {});
}

const opts = parseArgs(process.argv.slice(2));
await (opts.live ? live(opts) : record(opts));
