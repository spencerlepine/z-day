# Play Tester

A thin Puppeteer driver over the game's own agent API, `window.__zdayAgent`. The API — every
command, its arguments and what it returns — lives in the game's source (`src/contract/Api.ts`,
`CoreCommands.ts`, `DebugCommands.ts`); this tool only launches the browser and forwards calls.

## Run modes

One build serves all of them; the query string picks one at page load (`src/RunMode.ts`).

| Mode | How | Exposes |
|---|---|---|
| default | plain URL | nothing |
| demo world | "Demo World" button on Choose Slot, dev server only | nothing; the flat `debug_001` test map on a wiped `play-testing` slot |
| ai | `?mode=ai`, any build | the frozen contract only: `ready meta setFrame tick observe drainEvents` (`tools/ai-player`) |
| llm | `?mode=llm`, dev server only | the contract **plus** `debug.*`: teleport, travel, spawn, time, weather, walk, … |

Both `ai` and `llm` start a fresh game with no title screen, keep the save in memory, and are
tick-driven: time only passes when the driver calls `tick(n)` (or a debug command that ticks), so a
run repeats exactly. `&live=1` keeps audio on and the viewport following the window.

## Setup

```bash
npm install
cd ../.. && npm run dev      # the dev server, http://localhost:5173
```

## Start here: `help()`

```bash
node run.mjs --help                    # every command this mode has
node run.mjs --help debug              # one namespace, with signatures
node run.mjs --help debug.world.travel # one command: args and return shape
```

In code, `agent.help(path)`; `agent.call('schema')` is the same as JSON.

## run.mjs — scripted steps

```bash
node run.mjs examples/smoke.json [--mode llm|ai] [--url URL] [--size 1280x800] [--seed N] [--live] [--headed]
```

A steps file is a JSON array; each result prints as one JSON line and the first failure exits
non-zero:

```json
[
  { "call": "debug.world.travel", "args": ["001_overworld", 42, 48] },
  { "call": "debug.scene.skip" },
  { "call": "debug.input.walkTo", "args": [45, 48] },
  { "screenshot": "after-walk" },
  { "eval": "window.__zdayAgent.observe().player.hp" }
]
```

`screenshot` saves `output/<name>.png`. `eval` is the escape hatch for anything no command covers;
`window.__zdayAgent.debug.internals()` hands back live engine objects there (unstable — if a script
leans on it, add a command to `src/contract/DebugCommands.ts` instead).

## lib.mjs — in your own script

```js
import { launch } from './lib.mjs';
const { browser, page, agent } = await launch({ seed: 1 });   // mode 'llm', http://localhost:5173
await agent.call('debug.world.travel', '001_overworld', 42, 48);
await agent.tick(30, { dpad: 'right', pressed: [] });          // hold right for 30 ticks
await agent.screenshot('moved');
await browser.close();
```

`launch` options: `mode`, `url`, `width`, `height`, `seed` (mulberry32 `Math.random`, so the
world and every roll repeat), `firstRoll`, `live`, `headless`, `swiftshader`, `args`,
`consoleLog`. Browser console goes to `output/test-console.log`; page errors are collected in
`agent.errors`. For several games in one browser, `launchBrowser()` then `openGame(browser, opts)`.

## Scripts

All run a fresh `?mode=llm` game against the dev server (last positional arg overrides the URL).

| Script | What | Flags |
|---|---|---|
| `playtest.mjs` | Fresh game → open field → kill a walker → pick up loot → open and walk the whole inventory grid → summary. Screenshots `output/test-screenshot-*.png` | `[url]` |
| `perfmeasure.mjs` | Heap, frame rate (in `debug.time.realtime(true)`) and the game's `[PERF]` lines; appends `output/perf-results.jsonl` | `--debug --enemies N --soak S --lighting on\|off --label NAME --swiftshader` |
| `lighting-shots.mjs` | off · noon · dusk · night · rain · off-again, plus `LightingSystem.update` cost | `--map ID --tile X,Y --suffix NAME --swiftshader` |
| `map-shots.mjs` | Shots at tiles on one map, optional walking steps, `--dense` auto-picks busy windows, `--perf` sprite counts | see the header of the file |
| `stat-hud-shots.mjs` | The stat card with buffs and a debuff at 720p and 1080p, plus crops | `--swiftshader` |
| `guide-slides.mjs` | The six How to Play slides, captured and composed into `content/art/ui/screens/guide/` | `--only a,b --compose-only` |

## No GPU / no display

`lib.mjs` defaults to Chrome's headless shell when `DISPLAY` is unset and to SwiftShader (software
WebGL) when `/dev/dri` is absent. Heap, texture and object counts are then valid; frame rate is not.
For a headed run on such a host, start Xvfb (`Xvfb :99 -screen 0 1280x800x24 &`, then
`DISPLAY=:99 node …`).

## What llm mode does not cover

The keyboard and gamepad path (`KeyboardFrameSource`, `GamepadInput`) and the title, save-slot and
settings screens: llm mode skips them and feeds controller frames straight to the game. Check those
by hand in a normal `npm run dev` tab.
