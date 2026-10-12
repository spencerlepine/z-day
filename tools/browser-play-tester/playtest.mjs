/**
 * playtest.mjs — end-to-end play-test of a fresh game, driven through `window.__zdayAgent`.
 *
 * Usage:
 *   node playtest.mjs [url]          (default http://localhost:5173, opened on ?mode=llm)
 *
 * What it does, on the controller only (setFrame + tick) once the scene is staged:
 *   1. Boots a fresh game (seeded), skips the intro, travels to an open field (`ARENA`) at noon
 *   2. Spawns a walker two tiles right of the player and punches (A) until it dies
 *   3. Walks to a dropped item, if any, and picks it up (X)
 *   4. Opens the inventory (Y), steps the grid cursor across every slot, then closes it (B)
 *   5. Prints a summary
 *
 * Live log: output/test-console.log. Screenshots: output/test-screenshot-<phase>.png.
 */
import { DEFAULT_URL, launch } from './lib.mjs';

const URL = process.argv[2] || DEFAULT_URL;

/** An open stretch of grass with room to fight and walk, so the run doesn't hang on a random start map's walls. */
const ARENA = { map: '001_overworld', x: 42, y: 48 };

const { browser, agent } = await launch({ url: URL, seed: 1 });
const { call, tick } = agent;
const shot = async (name) => console.log(`Screenshot: ${await agent.screenshot(`test-screenshot-${name}`)}`);
const tap = async (button, hold = 2) => (await call('debug.input.press', button, hold)).observation;
const groundItems = () =>
  agent.eval(() => window.__zdayAgent.debug.internals().itemSystem.getGroundItems()
    .map((g) => ({ itemId: g.itemId, x: Math.floor(g.x / 16), y: Math.floor(g.y / 16) })));

try {
  // ── 1. Load ───────────────────────────────────────────────────────────────
  console.log(`Fresh game at ${URL}...`);
  console.log('still open after skip:', await call('debug.scene.skip'));
  await call('debug.world.travel', ARENA.map, ARENA.x, ARENA.y);
  console.log('still open after travel:', await call('debug.scene.skip'));
  await call('debug.world.setTime', 0.5);
  const start = await call('debug.state.snapshot');
  console.log('start:', JSON.stringify(start));
  await shot('01-game-loaded');

  // ── 2. Kill an enemy ──────────────────────────────────────────────────────
  await call('debug.enemies.clear');
  const { x, y } = start.tile;
  const enemyId = await call('debug.enemies.spawn', 'walker-zombie', x + 2, y);
  console.log(`\nSpawned ${enemyId} at (${x + 2},${y}); facing it and punching...`);
  await call('debug.input.hold', 'right', 4);
  let enemyKilled = false;
  for (let i = 0; i < 120 && !enemyKilled; i++) {
    const { events } = await tick(12, { dpad: 'none', pressed: i % 2 ? [] : ['A'] }, false);
    enemyKilled = events.some((e) => e.type === 'enemy_killed');
    // Stay in reach: the walker comes to us, but re-face it if it slipped past.
    if (i % 10 === 9 && !enemyKilled) {
      const [e] = await call('debug.enemies.list');
      if (e) await call('debug.input.hold', e.tile.x >= (await call('debug.state.snapshot')).tile.x ? 'right' : 'left', 2);
    }
  }
  await tick(30, { dpad: 'none', pressed: [] });
  console.log(`Enemy killed: ${enemyKilled}`);
  await shot('02-after-combat');

  // ── 3. Pick up loot ───────────────────────────────────────────────────────
  let lootPickedUp = false;
  let [loot] = await groundItems();
  if (!loot) {
    // A walker's drop is a roll; a missed one would leave nothing to test, so drop one ourselves.
    const me = (await call('debug.state.snapshot')).tile;
    await agent.eval(`window.__zdayAgent.debug.internals().itemSystem.spawnGroundItem('bread', 1, ${(me.x + 2) * 16}, ${me.y * 16})`);
    [loot] = await groundItems();
    console.log('\nNo drop rolled; placed bread instead');
  }
  if (loot) {
    console.log(`\nLoot ${loot.itemId} at (${loot.x},${loot.y}) — walking there...`);
    console.log('walk:', JSON.stringify(await call('debug.input.walkTo', loot.x, loot.y)));
    for (let i = 0; i < 4 && !lootPickedUp; i++) {
      // The use key held over an item picks it up. `press` only returns the release tick's
      // events, so the inventory is the check.
      const { observation } = await call('debug.input.press', 'X', 6);
      lootPickedUp = observation.inventory.some((slot) => slot.item_id === loot.itemId);
    }
    console.log(`Picked up: ${lootPickedUp}`);
  } else {
    console.log('\nNothing dropped — skipping pickup');
  }
  await shot('03-after-pickup');

  // ── 4. Inventory ──────────────────────────────────────────────────────────
  console.log('\nOpening inventory (Y)...');
  let obs = await tap('Y');
  await tick(20);
  console.log(`menu: ${obs.menu.surface} cursor slot ${obs.menu.cursor_slot}`);
  await shot('04-inventory-open');
  const itemsFound = new Set(obs.inventory.filter((s) => s.item_id).map((s) => s.item_id));
  // Snake the grid cursor: across a row until the next step would leave the grid (or wrap), then
  // down a row and back the other way, until down leaves the grid too.
  const visited = new Set([`${obs.menu.cursor.row},${obs.menu.cursor.col}`]);
  const step = async (dpad) => (await call('debug.input.hold', dpad, 2)).observation;
  const inGrid = (o) => o.menu.cursor_region === 'grid' && o.menu.cursor_slot >= 0;
  for (let i = 0; i < 20 && obs.menu.cursor.col > 0; i++) {
    obs = await step('left');
    visited.add(`${obs.menu.cursor.row},${obs.menu.cursor.col}`);
  }
  let dir = 'right';
  for (let rows = 0; rows < 40; rows++) {
    for (let cols = 0; cols < 40; cols++) {
      const next = await step(dir);
      const wrapped = dir === 'right' ? next.menu.cursor.col <= obs.menu.cursor.col : next.menu.cursor.col >= obs.menu.cursor.col;
      if (!inGrid(next) || wrapped || next.menu.cursor.row !== obs.menu.cursor.row) {
        obs = await step(dir === 'right' ? 'left' : 'right'); // back onto the row's last cell
        break;
      }
      obs = next;
      visited.add(`${obs.menu.cursor.row},${obs.menu.cursor.col}`);
    }
    const below = await step('down');
    if (!inGrid(below) || below.menu.cursor.row <= obs.menu.cursor.row) break;
    obs = below;
    visited.add(`${obs.menu.cursor.row},${obs.menu.cursor.col}`);
    dir = dir === 'right' ? 'left' : 'right';
  }
  await shot('05-inventory-scrolled');
  obs = await tap('B');
  console.log(`closed: ${obs.menu.surface}`);

  // ── 5. Summary ────────────────────────────────────────────────────────────
  console.log('\n══════════ PLAYTEST SUMMARY ══════════');
  console.log(`Enemy killed:       ${enemyKilled}`);
  console.log(`Loot picked up:     ${lootPickedUp}${loot ? ` (${loot.itemId})` : ''}`);
  console.log(`Inventory slots:    ${visited.size} grid cells visited, capacity ${obs.inventory_capacity}`);
  console.log(`Items in inventory: [${[...itemsFound].join(', ')}]`);
  console.log(`Page errors:        ${agent.errors.length}`);
  console.log('══════════════════════════════════════');
  if (!enemyKilled) process.exitCode = 1;
} catch (err) {
  console.error('Playtest failed:', err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
