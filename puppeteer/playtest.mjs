/**
 * playtest.mjs — unified Puppeteer play-test driver for Z-Day.
 *
 * Usage:
 *   node puppeteer/playtest.mjs [url]
 *
 * What it does:
 *   1. Opens the game and starts a new session (KeyD on title screen)
 *   2. Hunts for an enemy by patrolling in cardinal directions, attacking as it walks
 *   3. Once an enemy dies, reads the loot-drop tile from logs and walks there to pick up
 *   4. Opens the inventory (KeyA) and scrolls through all items, logging each one
 *   5. Prints a summary and closes
 *
 * Live log:  puppeteer/test-console.log  (browser console, streamed to disk)
 * Screenshots saved per phase:
 *   01-title.png, 02-game-loaded.png, 03-after-combat.png,
 *   04-after-pickup.png, 05-inventory-open.png, 06-inventory-scrolled.png
 */

import puppeteer from 'puppeteer';
import { appendFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const URL = process.argv[2] || 'http://localhost:5173';
const logPath = join(__dirname, 'test-console.log');

writeFileSync(logPath, '');

async function run() {
  const browser = await puppeteer.launch({ headless: false, args: ['--window-size=1280,800'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  // ── Logging ────────────────────────────────────────────────────────────────
  const consoleLogs = [];
  page.on('console', (msg) => {
    const text = `[${msg.type().toUpperCase()}] ${msg.text()}`;
    consoleLogs.push(text);
    appendFileSync(logPath, text + '\n');
  });
  page.on('pageerror', (err) => {
    const text = `[PAGE_ERROR] ${err.message}`;
    consoleLogs.push(text);
    appendFileSync(logPath, text + '\n');
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  /** Tap a key for `ms` then release; small gap after so game loop can react. */
  async function pressKey(key, ms = 120) {
    await page.keyboard.down(key);
    await new Promise(r => setTimeout(r, ms));
    await page.keyboard.up(key);
    await new Promise(r => setTimeout(r, 80));
  }

  /** Hold a direction key for `ms` (≈ ms/430 tiles of movement). */
  async function holdKey(key, ms) {
    await page.keyboard.down(key);
    await new Promise(r => setTimeout(r, ms));
    await page.keyboard.up(key);
    await new Promise(r => setTimeout(r, 100));
  }

  async function waitMs(ms) {
    await new Promise(r => setTimeout(r, ms));
  }

  async function screenshot(name) {
    const p = join(__dirname, `test-screenshot-${name}.png`);
    await page.screenshot({ path: p });
    console.log(`Screenshot: ${p}`);
  }

  /** Return the last `n` captured log lines joined as a string. */
  function recentLogs(n = 20) {
    return consoleLogs.slice(-n).join('\n');
  }

  /**
   * Parse the player's current tile from the most recent
   * "[DEBUG] player pos: ... tile:(X,Y)" log line.
   */
  function parsePlayerTile() {
    for (let i = consoleLogs.length - 1; i >= 0; i--) {
      const match = consoleLogs[i].match(/player pos:.*tile:\((\d+),(\d+)\)/);
      if (match) return { x: parseInt(match[1]), y: parseInt(match[2]) };
    }
    return null;
  }

  /**
   * Parse a target tile from any log line matching the given pattern,
   * e.g. /loot dropped:.*at tile:\((\d+),(\d+)\)/
   */
  function parseTile(pattern) {
    for (let i = consoleLogs.length - 1; i >= 0; i--) {
      const match = consoleLogs[i].match(pattern);
      if (match) return { x: parseInt(match[1]), y: parseInt(match[2]) };
    }
    return null;
  }

  /**
   * Walk from the player's current tile to `target` one tile at a time,
   * dominant-axis first. Re-reads position from logs after each step.
   * Returns when the player is on the target tile (dx=0, dy=0) or maxSteps exceeded.
   */
  async function walkToTile(target, maxSteps = 40) {
    for (let step = 0; step < maxSteps; step++) {
      const pos = parsePlayerTile();
      if (!pos) break;
      const dx = target.x - pos.x;
      const dy = target.y - pos.y;
      console.log(`  walk step ${step}: (${pos.x},${pos.y}) → (${target.x},${target.y}) dx=${dx} dy=${dy}`);
      if (dx === 0 && dy === 0) return true;
      if (Math.abs(dx) >= Math.abs(dy)) {
        await holdKey(dx > 0 ? 'ArrowRight' : 'ArrowLeft', 430);
      } else {
        await holdKey(dy > 0 ? 'ArrowDown' : 'ArrowUp', 430);
      }
    }
    return false;
  }

  // ── 1. Load game ───────────────────────────────────────────────────────────
  console.log(`Navigating to ${URL}...`);
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 15000 });
  await waitMs(2000);
  await screenshot('01-title');

  console.log('Starting game (KeyD on title)...');
  await pressKey('KeyD');
  await waitMs(4000);
  await screenshot('02-game-loaded');
  console.log('=== Logs after load ===\n' + recentLogs(15));

  // ── 2. Hunt & kill an enemy ────────────────────────────────────────────────
  console.log('\nHunting enemies...');

  function enemyKilledInLog() {
    return consoleLogs.some(l => l.includes('enemy killed:'));
  }

  async function patrolDirection(dir, tiles) {
    for (let i = 0; i < tiles && !enemyKilledInLog(); i++) {
      await holdKey(dir, 430);
      await pressKey('KeyD', 80);
      await pressKey('KeyD', 80);
    }
  }

  // Spiral outward: right → down → left → up, widening each pass
  for (const [dir, tiles] of [
    ['ArrowRight', 8], ['ArrowDown', 8], ['ArrowLeft', 10], ['ArrowUp', 10],
    ['ArrowRight', 12], ['ArrowDown', 12],
  ]) {
    if (enemyKilledInLog()) break;
    console.log(`  patrolling ${dir} for ${tiles} tiles...`);
    await patrolDirection(dir, tiles);
  }

  const enemyKilled = enemyKilledInLog();
  console.log(`Enemy killed: ${enemyKilled}`);
  await screenshot('03-after-combat');
  console.log('=== Combat logs ===\n' + recentLogs(30));

  // ── 3. Navigate to loot & pick up ─────────────────────────────────────────
  let lootPickedUp = false;
  const lootTile = parseTile(/loot dropped:.*at tile:\((\d+),(\d+)\)/);

  if (lootTile) {
    console.log(`\nLoot at tile:(${lootTile.x},${lootTile.y}) — walking there...`);
    const reached = await walkToTile(lootTile);
    if (reached) {
      // Attempt pickup; retry a few times in case of pickup cooldown
      for (let i = 0; i < 4; i++) {
        await pressKey('KeyW', 120);
        if (recentLogs(5).includes('item pickup:')) {
          lootPickedUp = true;
          console.log('Loot picked up!');
          break;
        }
      }
    }
  } else {
    console.log('\nNo loot drop found in logs — skipping pickup');
  }

  await screenshot('04-after-pickup');
  console.log('=== Pickup logs ===\n' + recentLogs(15));

  // ── 4. Open inventory & scroll through all items ───────────────────────────
  console.log('\nOpening inventory (KeyA)...');
  await pressKey('KeyA');
  await waitMs(400);
  await screenshot('05-inventory-open');
  console.log('=== Inventory open ===\n' + recentLogs(5));

  console.log('\nScrolling through all inventory items...');
  const itemsFound = new Set();

  // Read total from the first cursor log: "grid:0/N"
  function totalSlots() {
    for (let i = consoleLogs.length - 1; i >= 0; i--) {
      const match = consoleLogs[i].match(/grid:\d+\/(\d+)/);
      if (match) return parseInt(match[1]);
    }
    return 49; // fallback
  }

  function recordCurrent() {
    const last = recentLogs(3);
    const match = last.match(/highlighted:(\w+)/);
    if (match && match[1] !== 'empty') itemsFound.add(match[1]);
  }

  recordCurrent(); // capture the initially highlighted item

  // Scroll through all grid slots. The grid is 5 columns wide — ArrowRight wraps
  // back to column 1 of the SAME row at column 5, so we detect the wrap (index goes
  // backward or stays the same) and press ArrowDown to advance to the next row.
  let lastGridIdx = -1;
  for (let steps = 0; steps < 200; steps++) {
    await pressKey('ArrowRight', 100);
    recordCurrent();
    const last = recentLogs(3);
    const idxMatch = last.match(/grid:(\d+)\/(\d+)/);
    if (idxMatch) {
      const idx = parseInt(idxMatch[1]);
      const total = parseInt(idxMatch[2]);
      if (idx <= lastGridIdx) {
        // ArrowRight wrapped back to start of row — move down to next row
        await pressKey('ArrowDown', 100);
        recordCurrent();
        // Re-read index after moving down
        const downLog = recentLogs(3);
        const downMatch = downLog.match(/grid:(\d+)\/(\d+)/);
        if (downMatch) {
          lastGridIdx = parseInt(downMatch[1]);
          if (lastGridIdx >= total) break;
        }
      } else {
        lastGridIdx = idx;
        if (idx >= total) break; // reached the last slot
      }
    }
  }

  await screenshot('06-inventory-scrolled');
  console.log('=== Final inventory logs ===\n' + recentLogs(20));

  // ── 5. Summary ────────────────────────────────────────────────────────────
  console.log('\n══════════ PLAYTEST SUMMARY ══════════');
  console.log(`Enemy killed:       ${enemyKilled}`);
  console.log(`Loot picked up:     ${lootPickedUp}`);
  console.log(`Items in inventory: [${[...itemsFound].join(', ')}]`);
  console.log(`Live log:           ${logPath}`);
  console.log('══════════════════════════════════════');

  await waitMs(2000);
  await browser.close();
}

run().catch(err => {
  console.error('Playtest failed:', err.message);
  process.exit(1);
});
