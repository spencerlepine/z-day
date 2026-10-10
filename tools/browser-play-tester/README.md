# Play Tester

Automated Puppeteer play-test driver for Z-Day. Launches the game, hunts and kills an enemy, picks up loot, and scrolls through the inventory.

## Setup

```bash
# Install dependencies
npm install

# Start the game dev server first (from the project root)
cd ../.. && npm run dev
```

## Usage

```bash
# Run against the default dev server (http://localhost:5173)
node playtest.mjs

# Run against a custom URL
node playtest.mjs http://localhost:3000
```

Live browser console output is streamed to `output/test-console.log`.

### Performance and lighting harnesses

```bash
# Heap, frame rate and the game's own [PERF] line, with lighting forced on or off
node perfmeasure.mjs --debug --lighting on  --label lighting-on
node perfmeasure.mjs --debug --lighting off --label lighting-off

# Screenshots of the lighting pass: off · noon · dusk · night · rain · off again
node lighting-shots.mjs                                            # 001_overworld
node lighting-shots.mjs --map 001-001_room --tile 7,6 --suffix indoor
```

Both dismiss the intro cutscene (`KeyX` until `pendingSceneId` stays null) before measuring —
the loop's story branch skips every gameplay system, so without it they sample a static modal.
Trust the game's `[PERF] logic=` line for logic cost and the probe's `fps` for frame rate.

**On a host with no GPU** (`/dev/dri` absent) add `--swiftshader` and run under Xvfb
(`Xvfb :99 -screen 0 1280x800x24 &` then `DISPLAY=:99 node …`). Chrome then rasterises on the CPU,
so heap, texture and object counts are valid but frame rate is not.

Screenshots are saved per phase to `output/`:
- `01-title.png`
- `02-game-loaded.png`
- `03-after-combat.png`
- `04-after-pickup.png`
- `05-inventory-open.png`
- `06-inventory-scrolled.png`

---

## AI Play-Testing

When implementing a new feature that affects player movement, screen transitions, combat, or world interactions, consider running a play-test to verify the feature works end-to-end in the browser.

> ### ⚠️ KEYBOARD INPUT ONLY — NEVER CLICK
>
> **This game is driven entirely by the keyboard. Do NOT use `page.click()`,
> `page.hover()`, `page.tap()`, or any mouse/pointer input, and do NOT query the DOM
> for buttons to click.** Every screen — including the title screen and all menus —
> is navigable by key presses alone. Clicking is the single most common way agents
> get stuck here.
>
> Use only `page.keyboard.down(code)` / `page.keyboard.up(code)`, or the
> `pressKey(key, ms)` helper in `playtest.mjs`. Always use **key
> codes** (`'KeyD'`, `'ArrowLeft'`, `'Escape'`), not characters (`'d'`).
>
> **Getting into the game:** the app opens on the **title screen**. Press the
> **`KeyD`** action key to start — the menu cursor already sits on Play/New Game, so
> a single `KeyD` enters gameplay. Wait ~3s for the world to load, then confirm:
> ```
> [DEBUG] screen: title → game
> ```
> **Menus use `KeyQ`/`KeyE` to move between buttons** (not arrow keys) and `KeyD` to
> confirm. Arrow keys move the *player* in gameplay and the *grid cursor* in the
> inventory.
>
> To hold a direction, keep the key down for a duration rather than tapping it —
> the player moves roughly one tile per ~430ms at default speed:
> ```js
> await page.keyboard.down('ArrowLeft');
> await new Promise(r => setTimeout(r, 430));  // ≈ 1 tile
> await page.keyboard.up('ArrowLeft');
> ```
>
> **Navigating to a known tile:** Parse the player's current tile from the most
> recent `[DEBUG] player pos: ... tile:(X,Y)` log line, and the target from any
> log that reports `tile:(X,Y)` (e.g. `loot dropped:`, `enemy killed:`). Then
> walk one tile at a time in the dominant axis until adjacent — do not use fixed
> short movements or assume a destination is nearby. Repeat until `|dx| ≤ 1` and
> `|dy| ≤ 1`, then interact:
> ```js
> // one step toward target, dominant axis first
> const dx = target.x - player.x, dy = target.y - player.y;
> if (Math.abs(dx) >= Math.abs(dy)) {
>   await holdKey(dx > 0 ? 'ArrowRight' : 'ArrowLeft', 430);
> } else {
>   await holdKey(dy > 0 ? 'ArrowDown' : 'ArrowUp', 430);
> }
> ```
> Re-read the log after each step so tile coordinates stay fresh — never
> hard-code step counts for multi-tile journeys.

**When to play-test:**
- A new interactable type or screen was added
- Player input handling changed
- Combat or item pickup logic changed
- You are unsure if the feature works in the running game

**How to play-test:**
1. Ensure `TOGGLE_DEV_TESTING_WORLD = true` and turn on Debug Mode in Settings in `../../src/constants.ts` (revert to `false` before committing)
2. Start the dev server in the background: `cd ../.. && npm run dev`
3. Run the play-test script: `node playtest.mjs`
4. Tail the live log file: `tail -f output/test-console.log`

The script automatically: starts the game, hunts and kills an enemy, navigates to the
loot drop tile and picks it up, then opens the inventory and scrolls through all items.
It prints a summary and saves screenshots per phase (`01-title.png` … `06-inventory-scrolled.png`).

To extend or customise a test, edit `playtest.mjs` directly — all helpers
(`pressKey`, `holdKey`, `walkToTile`, `parseTile`, `recentLogs`) are defined at the top.

**Key files:**
- `playtest.mjs` — unified play-test driver (inputs, navigation, screenshots, log)
- `output/test-console.log` — live browser console output
- `../../src/constants.ts` — `TOGGLE_DEV_TESTING_WORLD` flag

---

### Driving the inventory (two independent cursors)

The inventory screen has **two cursors that are always both active**:

1. **Grid cursor** — arrow keys move it over the item grid (wraps on all edges).
   Selects *which item* to act on.
2. **Slot-bar cursor** — `KeyQ`/`KeyE` scroll it across 6 positions: weapon slots
   0-4, then the armor slot. Selects *where* an equip lands.

**Grid layout — 5 columns wide.** `ArrowRight` only advances one column at a time
and wraps at column 5 back to column 1 of the **same row**. To reach items in lower
rows you **must press `ArrowDown`**. Never loop `ArrowRight` more than 4 times
expecting to reach a new row — it won't.

Both cursors are logged together on open and after any move, so an agent always knows the
current pair without a screenshot:
```
[DEBUG] inventory cursor: highlighted:wireCutters | slot:4 item:grenade
```
The log reports the **highlighted item's name**, not grid coordinates — grid
dimensions and item ordering can change. To find an item, step the cursor and watch
`highlighted:` until it matches; don't count cells to a hard-coded position.
`KeyD` equips the grid item into the slot. Weapon equips report the resulting slot:
```
[DEBUG] inventory equip: wireCutters → slot:4 (slots:[m4a4,shotgun,pistol,molotov,wireCutters])
```
In gameplay `KeyQ`/`KeyE` change the live weapon and log `[DEBUG] active slot: 4 item:wireCutters`.

**Gotcha:** equipping targets `activeSlotIndex`, which only tracks slot-bar
positions 0-4. If the slot cursor sits on **armor**, a weapon equip goes to
whatever slot was last active — confirm via the `inventory equip:` line.

**Worked example — cut a fence gate with wire cutters:**
1. `KeyA` — open inventory (logs both cursors)
2. Arrow keys — step the grid cursor until the log shows `highlighted:wireCutters`
3. `KeyE` ×N — move the slot cursor to the target weapon slot
4. `KeyD` — equip; confirm the `inventory equip:` line names the right slot
5. `KeyA` — close, then `KeyQ`/`KeyE` to confirm `active slot: … item:wireCutters`
6. Walk adjacent to the gate **facing it** (gates are `narrowInteract` — facing matters)
7. `KeyD` — expect `[DEBUG] interact: fence_gate (id:test_041) → opened`

A missing requirement logs why instead of failing silently:
```
[DEBUG] interact blocked: fence_gate (id:test_041) → requires wireCutters equipped
```

Walking through an opened door/gate relocates the player, which logs as
`[DEBUG] map transition: → test_map_0_0 spawn tile:(25,25)` — expect the next
`player pos` line to jump to the new map's spawn.
