/**
 * run.mjs — runs a JSON list of steps against the game's `window.__zdayAgent` API.
 *
 * Usage:
 *   node run.mjs <steps.json> [--mode llm|ai] [--url URL] [--size WxH] [--seed N] [--live] [--headed]
 *   node run.mjs --help [path]        print the game's own help (e.g. --help debug.world)
 *
 * A steps file is an array; each step is one of:
 *   { "call": "debug.world.travel", "args": ["001_overworld", 42, 48] }   a command, by its dotted path
 *   { "screenshot": "name" }                                             output/<name>.png
 *   { "eval": "window.__zdayAgent.debug.internals().gameStore.getState().currentMap" }   escape hatch
 * Each result prints as one JSON line; the first failing step exits non-zero.
 */
import { readFileSync } from 'fs';
import { DEFAULT_URL, launch } from './lib.mjs';

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const [width, height] = flag('--size', '1024x768').split('x').map(Number);
const options = {
  mode: flag('--mode', 'llm'),
  url: flag('--url', DEFAULT_URL),
  width,
  height,
  seed: argv.includes('--seed') ? Number(flag('--seed')) : null,
  live: argv.includes('--live'),
  ...(argv.includes('--headed') ? { headless: false } : {}),
};

const helpAt = argv.indexOf('--help');
const stepsFile = helpAt === -1 ? argv.find((a) => a.endsWith('.json')) : null;
if (helpAt === -1 && !stepsFile) {
  console.error('usage: node run.mjs <steps.json> | node run.mjs --help [path]');
  process.exit(2);
}

const { browser, agent } = await launch(options);
let failed = false;
try {
  if (helpAt !== -1) {
    const path = argv[helpAt + 1]?.startsWith('--') ? undefined : argv[helpAt + 1];
    console.log(await agent.help(path));
  } else {
    const steps = JSON.parse(readFileSync(stepsFile, 'utf-8'));
    for (const [i, step] of steps.entries()) {
      let result;
      if (step.call) result = await agent.call(step.call, ...(step.args ?? []));
      else if (step.screenshot) result = await agent.screenshot(step.screenshot);
      else if (step.eval) result = await agent.eval(step.eval);
      else throw new Error(`step ${i}: needs call, screenshot or eval: ${JSON.stringify(step)}`);
      console.log(JSON.stringify({ step: i, ...step, result: result ?? null }));
    }
  }
} catch (e) {
  failed = true;
  console.error(JSON.stringify({ error: e.message.split('\n')[0] }));
} finally {
  if (agent.errors.length) console.error(JSON.stringify({ pageErrors: agent.errors }));
  await browser.close();
}
process.exit(failed ? 1 : 0);
