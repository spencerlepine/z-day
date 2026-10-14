/**
 * lib.mjs — launches the game in Chromium and hands back a driver for `window.__zdayAgent`.
 *
 * Everything the game can do is declared in the game's own source (`src/contract/Api.ts`,
 * `CoreCommands.ts`, `DebugCommands.ts`); this file only opens the page and forwards calls.
 * Call `agent.help()` first — it lists every command the page's mode carries.
 *
 *   import { launch } from './lib.mjs';
 *   const { browser, agent } = await launch();
 *   console.log(await agent.help('debug'));
 *   await agent.call('debug.world.travel', '001_overworld', 42, 48);
 *   await agent.screenshot('overworld');
 *   await browser.close();
 */
import puppeteer from 'puppeteer';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

export const OUTPUT_DIR = resolve(import.meta.dirname, 'output');
mkdirSync(OUTPUT_DIR, { recursive: true });

export const DEFAULT_URL = 'http://localhost:5173';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Software WebGL flags: a host with no GPU (`/dev/dri` absent) fails Pixi without them. */
const SWIFTSHADER_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/**
 * Starts Chromium. `headless` defaults to true when there is no `DISPLAY`; `swiftshader` defaults
 * to true when there is no GPU. SwiftShader stalls the main thread for seconds while it compiles
 * shaders, hence the long protocol timeout.
 */
export async function launchBrowser({
  headless = !process.env.DISPLAY,
  swiftshader = !existsSync('/dev/dri'),
  width = 1024,
  height = 768,
  args = [],
} = {}) {
  return puppeteer.launch({
    headless: headless ? 'shell' : false,
    protocolTimeout: 600000,
    args: [`--window-size=${width},${height + 140}`, ...(swiftshader ? SWIFTSHADER_ARGS : []), ...args],
  });
}

/**
 * Opens one game page on `browser` and waits for `ready()`. `mode` is the run mode (`llm` carries
 * `debug.*`, `ai` only the frozen contract). `seed` replaces `Math.random` with mulberry32 before
 * the page loads, so the world and every roll repeat run to run; `firstRoll` (0..1), if given, is
 * what the very first draw returns — that draw picks a new game's start map.
 */
export async function openGame(browser, {
  mode = 'llm',
  url = DEFAULT_URL,
  width = 1024,
  height = 768,
  live = false,
  seed = null,
  firstRoll = null,
  consoleLog = join(OUTPUT_DIR, 'test-console.log'),
  echoErrors = true,
} = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  if (consoleLog) writeFileSync(consoleLog, '');
  const logs = [];
  const errors = [];
  page.on('console', (m) => {
    const line = `[${m.type().toUpperCase()}] ${m.text()}`;
    logs.push(line);
    if (consoleLog) appendFileSync(consoleLog, line + '\n');
  });
  page.on('pageerror', (e) => {
    errors.push(e.message);
    const line = `[PAGE_ERROR] ${e.message}`;
    logs.push(line);
    if (consoleLog) appendFileSync(consoleLog, line + '\n');
    if (echoErrors) console.error(line);
  });
  if (seed !== null || firstRoll !== null) {
    await page.evaluateOnNewDocument((seed, firstRoll) => {
      let a = seed ?? 0x9e3779b9;
      let first = firstRoll !== null;
      Math.random = () => {
        if (first) { first = false; return firstRoll; }
        a = (a + 0x6d2b79f5) | 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }, seed, firstRoll);
  }
  const target = new URL(url);
  target.searchParams.set('mode', mode);
  if (live) target.searchParams.set('live', '1');
  await page.goto(target.href, { waitUntil: 'load', timeout: 300000 });
  try {
    await page.waitForFunction(() => window.__zdayAgent?.ready, { timeout: 300000 });
  } catch {
    throw new Error(`no window.__zdayAgent at ${target.href}: ?mode=${mode} needs ${mode === 'llm' ? 'the dev server (npm run dev)' : 'any build'}`);
  }
  await page.evaluate(() => window.__zdayAgent.ready());
  return { page, agent: driver(page, logs, errors), logs, errors };
}

/** `launchBrowser` + `openGame` in one: `{ browser, page, agent, logs, errors }`. */
export async function launch(options = {}) {
  const browser = await launchBrowser(options);
  try {
    return { browser, ...(await openGame(browser, options)) };
  } catch (e) {
    await browser.close();
    throw e;
  }
}

/**
 * The driver over one page. `call(path, ...args)` runs `window.__zdayAgent.<path>(...args)` in the
 * page, awaiting a promise, and returns its JSON result; errors keep the game's own message.
 */
function driver(page, logs, errors) {
  const call = (path, ...args) =>
    page.evaluate(async (path, args) => {
      let fn = window.__zdayAgent;
      for (const part of path.split('.')) fn = fn?.[part];
      if (typeof fn !== 'function') throw new Error(`${path}: no such command; call help()`);
      return fn(...args);
    }, path, args);
  return {
    call,
    help: (path) => call('help', ...(path ? [path] : [])),
    /** `setFrame(frame)` then `tick(n)`: holds the frame for n ticks. Returns the TickResult. */
    tick: async (n = 1, frame = null, render = true) =>
      page.evaluate((n, f, render) => {
        const a = window.__zdayAgent;
        if (f) a.setFrame(f);
        return a.tick(n, { render });
      }, n, frame, render),
    /** Saves output/<name>.png (or an absolute path) and returns the path. */
    screenshot: async (name, options = {}) => {
      const path = name.startsWith('/') ? name : join(OUTPUT_DIR, `${name}.png`);
      await page.screenshot({ path, ...options });
      return path;
    },
    /** Evaluates an arbitrary in-page expression — the escape hatch when no command fits. */
    eval: (expr) => page.evaluate(expr),
    logs,
    errors,
  };
}
