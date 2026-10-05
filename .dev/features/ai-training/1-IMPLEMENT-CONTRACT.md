# Task 1: Implement the AI Game Contract (v1)

You are working in the Z-Day game repo (`~/workplace/z-day`). Build the **frozen v1 contract** an AI agent will use to play the game: one way in (a controller frame), and two ways out (an observation and a per-tick event list). Then lock it down with contract unit tests.

This contract can never be broken or reverted once an agent trains against it. Long-term robustness matters more than speed or cleverness. When unsure, choose the option that is easiest to keep stable for years.

## Read first

- `.dev/features/ai-training/RPG Agent Headless Training & Replay Design.md`: the full design. The most relevant sections are **Game overview**, **Game API contract (frozen v1)**, **Contract stability rules**, **Contract tests**, **Feedback loop (event bus)** and the **Fitness** table.
- `AGENTS.md`: repo rules, dependency ladder, choke points, and what fails the build. Follow it strictly.
- `src/components/Input.ts` and `src/components/GamepadInput.ts`: the current input layer.
- `src/index.ts` `gameLoop()` (around line 1100): the frame loop and the mode branches (dead, pause, story, transition, chest, map, inventory, build mode, sleep, live play).
- `src/state/gameStore.ts`: player state (health, hunger, timeOfDay, inventory, equipped, visitedLocations).

## Scope

**In scope:**

1. **Input:** the controller frame becomes the only input path into gameplay and in-game menus.
2. **Output:** an event bus with the v1 event types emitted at the existing choke points, plus a pure observation builder.
3. **Contract module:** types, constants, category mappings, `meta()`, validation.
4. **Contract tests** that pin all of the above.
5. **Debug bridge:** a `window.__zdayAgent` handle in the browser build (dev only), so a later Playwright proof of concept can drive the game.

**Out of scope (later tasks, do not start them):** the headless Node server, fixed timestep, seeded RNG / removing `Math.random`, `getState()`/`hash()` (dropped), record mode (`2-IMPLEMENT-FIXED-TIMESTEP-AND-RECORD-MODE.md`), and any Python or training code. Don't refactor rendering. Pre-game DOM screens (title, load, guide, credits, settings) stay as they are, because an episode starts after them.

**Must not change:** how the game plays and feels for a human on keyboard or controller. Every existing binding keeps working, with the single exception noted under Input below.

## Current state (audited)

- `Input` maps raw `KeyboardEvent.code` → `Action` per `InputMode` (GAMEPLAY, INVENTORY, PAUSE, DIALOG, MAP, MOUNTED). `justPressed` comes from keydown edges and is cleared at the end of each loop iteration.
- `GamepadInput` polls the Gamepad API and **synthesizes fake `KeyboardEvent`s** on `window`. There is no controller abstraction; keyboard codes are the de facto contract.
- The `Input` constructor attaches `window` listeners, so it can't be constructed in vitest (Node environment, no DOM).
- `MenuNavigation` (pre-game DOM menus) listens to `window` keydown directly. `InventoryOverlay` already reads `Input.justPressed`. Audit every other in-game surface (chest overlay, map overlay, pause UI, story/dialog, sleep, build/placing mode, mounted guns, death) for direct `window` key listeners.
- The current controller mapping (Nintendo labels) already matches the contract buttons: A = attack/confirm, B = roll (misc) / back, X = use/interact/pickup/tame, Y = inventory, L/ZL = slot left, R/ZR = slot right, MINUS = map (zoom out inside it), PLUS = pause (zoom in inside the map).
- The loop uses variable `rawDt` from `requestAnimationFrame`, and `Math.random` appears in about 87 places. That's fine for this task, and it's why determinism is deferred.

## Design (follow unless you find a concrete blocker; if you do, stop and report)

### 1. Contract module: `src/contract/`

A leaf area: it imports only other leaves (enums like `ItemId`, `ItemCategory`, `Direction`) and `import type`. Systems import from it, never the reverse. Suggested files:

- `ControllerFrame.ts`: `Dpad` enum (`none, up, down, left, right, up_left, up_right, down_left, down_right`), `Button` enum (`A, B, X, Y, L, R, ZL, ZR, PLUS, MINUS`), the `ControllerFrame` type `{ dpad: Dpad; pressed: Button[] }`, and `parseControllerFrame(unknown)`. That function returns a normalized frame or throws on invalid input: unknown dpad, unknown button, duplicate buttons, non-array, or extra keys. Never silently ignore bad input.
- `Events.ts`: the `ContractEventType` enum, a payload type per event, and the event bus (below).
- `Observation.ts`: the observation type, fixed sizes as exported constants, and the category enums.
- `Categories.ts`: mappings from game content to contract categories (below).
- `meta.ts`: `meta()` returns `{ schema_version: 1, game_version, tick_rate, buttons, dpad, event_types, observation_sizes, tile_categories, entity_categories, item_categories, menu_surfaces }`. Everything the Python side needs to size its network comes from here.

All enum string values are snake_case and are part of the contract. **Never rename, reorder or remove an enum value; only append.**

### 2. Input: the frame is the only path

- `Input` becomes driven by `setFrame(frame: ControllerFrame)`, called once per loop iteration before any system reads input. Held state = the frame; `justPressed` = buttons (and dpad directions) present this frame but not the previous one. `isActive`, `justPressed`, `getMovementVector`, `getAimVector`, `setMode` and every other public method keep their exact signatures and semantics, so systems don't change.
- Per-mode maps go from `Button | dpad direction → Action` instead of key code → Action. The `InputMode` semantics, the GAMEPLAY ↔ MOUNTED behavior of `setMode`, and the activity counter stay the same.
- **Keyboard** becomes a frame producer: a separate `KeyboardFrameSource` holds pressed key codes and a single `KEYBOARD_TO_BUTTON` table (ArrowUp → dpad up, KeyD → A, KeyX/Escape → B, KeyW → X, KeyA → Y, KeyQ → L, KeyE → R, KeyP/Equal/NumpadAdd → PLUS, KeyM/Minus/NumpadSubtract → MINUS). `Input.ts` stays the only place raw key codes appear.
- **Gamepad** becomes a frame producer: `GamepadInput` builds a frame from `navigator.getGamepads()` (buttons plus the left stick through the existing deadzone) instead of dispatching synthetic `KeyboardEvent`s for gameplay. If pre-game DOM menus still need controller support through synthetic key events, keep that path only while a pre-game screen is active, and document it.
- Merging: the loop ORs the keyboard and gamepad frames (union of buttons; dpad from whichever source is non-none, gamepad wins on conflict). The AI/debug bridge, when attached, **replaces** both, so human input can't leak into an AI run.
- Hint labels (`getKeyForAction`, `InputSource`) keep working. Derive them from the button tables rather than duplicating them.
- Known conflict: keyboard M currently closes the map, while controller MINUS zooms out inside it. Once M → MINUS, keyboard M zooms out in the map, and B/X/Escape close it. That change is acceptable. Don't add a frame-level exception for it.
- Every in-game surface must be reachable and fully operable through frames alone: inventory grid and its action modes, chest, map, pause, story/dialog advance, sleep prompt, build mode placement/cancel, mounted guns, and dismount. Move any direct `window` key listener in these surfaces onto `Input`.
- **Diagonals:** `up_left` etc. set both axes, matching today's two-arrow behavior.

### 3. Event bus: what happened this tick

- `emit(type, payload)` is a module-level function in `src/contract/Events.ts`. It pushes onto a per-tick queue; `drainEvents()` returns the queue and clears it. Events carry `{ type, tick, data }`, where `tick` is a monotonic counter the loop increments once per loop iteration that reaches world simulation (so paused/menu frames don't advance it). Also expose `frameIndex`, which counts every loop iteration.
- Emit **only at existing choke points** (see AGENTS.md). Never add a second damage or consume path. Emitting must have no gameplay side effects.

| Event | Emitted at | Data |
| --- | --- | --- |
| `room_entered` | after a map transition completes (`travelTo` / chunk load) and on new-game spawn | `room_id` (map id), `first_visit` (from `visitedLocations` before marking) |
| `enemy_killed` | `EnemySystem.damageEnemy` kill path, every enemy type including bosses | `enemy_type`, `is_boss`, `source` (weapon/item id or hazard) |
| `animal_killed` | deer, rodent, crow and wild dog death paths | `animal_type` |
| `item_picked_up` | every successful move of a world item into the inventory: ground pickup and chest take | `item_id`, `count`, `item_category` (contract category), `source` (`ground` / `chest`), `first_collection` |
| `item_dropped` | inventory → ground | `item_id`, `count` |
| `item_used` | `consumeInventoryItem` | `item_id`, `item_category` |
| `item_equipped` | equip/unequip into weapon slots and gear | `item_id`, `slot` |
| `damage_taken` | `EnemySystem.damagePlayer` and any other player-damage choke point (hunger, hazards, bleeding ticks) | `amount`, `source`, `damage_type` |
| `healed` | health increases | `amount`, `source` |
| `debuff_added` / `debuff_removed` | player debuff add/expire/cure (bleeding etc.) | `debuff` |
| `chest_opened` | chest overlay opens | `chest_id` |
| `door_unlocked` | a locked door/fence opens by tool or key | `door_id`, `item_id` |
| `sleep_started` / `sleep_ended` | `SleepSystem` | `bed_id` / `hp_restored` |
| `sleep_refused` | sleep attempted in daytime | none |
| `dog_tamed` / `dog_died` | `DogSystem` | `dog_id` |
| `object_placed` | `PlacingSystem` places a buildable | `item_id`, `x`, `y` |
| `menu_opened` / `menu_closed` | any contract menu surface changes | `surface` |
| `player_died` | `handleDeath` (once) | `cause` (last damage source) |

`first_collection` makes "items collected" cumulative and exploit-proof. Every item that enters the world through spawn, loot drop or chest generation counts the first time it reaches the inventory. An item the **player dropped** carries a `playerDropped` marker on its `GroundItem` (transient, never persisted), and picking it back up emits `first_collection: false`. Python sums `count` where `first_collection` is true.

Kills: `enemy_killed` comes only from `EnemySystem` (zombies, bosses, every hostile type), so the "every enemy counts 1" rule holds automatically for new enemy types. Wildlife and dogs get `animal_killed`, so the fitness can include or ignore them later without a contract change.

### 4. Observation: pure, fixed-size, content-agnostic

`buildObservation(ctx): Observation` is a pure function over the store and read-only views of the systems (pass them in; no globals inside, so tests can feed fixtures). Fixed shape; pad with zeros/`none`.

- `player`: `x, y` (tiles, float), `facing` (Direction), `hp`, `hp_max`, `hp_frac`, `hunger`, `hunger_max`, `hunger_frac`, `stamina_frac`, `debuffs` (fixed-length flags by contract debuff category, with `bleeding` first), `is_rolling`, `is_mounted`, `is_sleeping`.
- `world`: `time_of_day` (0..1), `is_night`, `can_sleep_here`, `room_id`, `rooms_discovered`, `world_tick`.
- `tiles`: `TILE_GRID = 15` → 15×15 array centered on the player, of `TileCategory`: `floor, wall, water, door_open, door_locked, fence_locked, bed, chest, hazard, placed_object, unknown`. Derive it from `CollisionWorld`, interactables and map data, never raw gids.
- `entities`: `ENTITY_SLOTS = 16` nearest within the grid radius, sorted by distance then a stable tiebreak. Each slot is `{ category: EntityCategory, dx, dy, dist, hp_frac, hostile, alerted, type_id }`, with `EntityCategory`: `none, enemy, boss, animal, dog_wild, dog_tamed, ground_item, interactable, placed_object`. `type_id` is for stats/labels only.
- `inventory`: `INVENTORY_SLOTS` = the maximum possible capacity (export it, and test that it covers every backpack), each `{ category: ItemCategoryContract, count, item_id }` in grid order, with `null` holes → `none`.
- `equipped`: active slot index and per weapon slot `{ category, item_id }`, plus gear categories.
- `menu`: `surface` (`none, inventory, chest, map, pause, dialog, build, mounted, dead`), `input_mode`, `cursor` (`{ row, col }` or index, `-1` when none), `sub_mode` for inventory action modes.
- `dogs`: tamed count, cap.
- `done` (true once dead).

`ItemCategoryContract`: `none, food, medicine, bandage, melee, firearm, ammo, throwable, tool, key, buildable, armor, other`. This is **not** the inventory-sort `ItemCategory` (that enum's job is sorting; don't touch it). Derive it from item metadata in `Categories.ts` with one precedence chain in one place.

### 5. Debug bridge

In dev builds only, expose `window.__zdayAgent = { meta, attach(), detach(), setFrame(frame), observe(), drainEvents() }`. `attach()` makes the bridge frame replace human input (section 2). No production bundle exposure.

## Contract tests: `src/__tests__/contract/`

Vitest, Node environment (no DOM). Mock `idb-keyval` like `doorDiscovery.test.ts` does. Use small synthetic fixtures (a hand-built 10×10 room, a dummy enemy type, dummy items) instead of the real generated maps or loot tables, so content changes never break these tests. Put a header comment in each file: **"Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump."**

Minimum coverage:

- **`meta.test.ts`: frozen snapshot.** The exact ordered lists of buttons, dpad values, event types, every category enum, observation sizes and `schema_version`, written out literally in the test (not imported). Any rename, reorder or removal fails. A second test allows appends only: today's list must be a prefix of the live list.
- **`controllerFrame.test.ts`.** Valid frames normalize. Every invalid shape throws: unknown button, unknown dpad, duplicates, wrong types, extra keys, null.
- **`input.test.ts`.**
  - Per mode, each button/dpad maps to the expected `Action`.
  - `justPressed` fires exactly once on the first frame held, and again after a release.
  - Held state persists across frames.
  - Diagonals produce both axes.
  - `setMode` clears held and pending input.
  - GAMEPLAY ↔ MOUNTED return behavior.
  - The keyboard table produces the same frames as the gamepad for every action.
  - An attached bridge frame overrides human frames.
- **`events.test.ts`.**
  - The queue drains and clears.
  - Paused/menu frames don't advance `tick`.
  - Each choke point emits exactly once per occurrence:
    - a kill on the dummy enemy and on a dummy boss;
    - a ground pickup and a chest take;
    - drop then re-pick gives `first_collection: false`;
    - a consume;
    - damage from an enemy and from hunger;
    - death emits `player_died` once even if death is checked on several frames.
  - `room_entered.first_visit` is true then false.
- **`observation.test.ts`.**
  - Every array has its exact fixed length.
  - All `_frac` values are in 0..1.
  - Every category is a member of its enum.
  - Entity slot order is deterministic for equal distances.
  - The tile grid is centered on the player.
  - Each menu surface reports correctly.
  - `done` is set after death.
- **`categories.test.ts`: content safety net.**
  - **Every** registered `ItemId` maps to a contract item category.
  - Every enemy type maps to `enemy` or `boss`.
  - Every interactable/tile kind maps to a `TileCategory`.
  - A short explicit allowlist covers items that may legitimately be `other`, so adding an item without a category fails the build with a clear message.
  - One test registers a brand-new dummy enemy type and item and asserts they show up as `enemy` and their category with no other code change.
- **`coreMechanics.test.ts`.** Only where the mechanic is already reachable without Pixi; for the rest, list each gap in your final report instead of faking it.
  - Hunger drains over world time and eating restores it.
  - Bleeding drains HP and a bandage cures it.
  - Medicine heals.
  - Sleep is allowed at night and refused by day.
  - A locked door opens with the right tool/key and not without.
  - Taming changes the dog's category.

If a system can't be tested because it constructs Pixi objects, extract the logic into a pure function the system calls (one choke point, no duplicate path). Don't mock Pixi wholesale.

## Constraints

- Follow AGENTS.md: the dependency ladder (run its grep checks), `noUnusedLocals`, enums over string unions, docblocks over comments, no persisted transient values (`playerDropped`, event queue, tick counters are runtime only).
- Small, reviewable steps. Suggested order: contract types + meta test → Input refactor + input tests (play the game by hand on keyboard and controller) → event bus + choke points + event tests → observation + categories + tests → debug bridge.
- No new runtime dependencies.
- Add one short AGENTS.md entry: `src/contract/` is frozen; enums are append-only; the contract tests must not be edited to pass; new content must map to a contract category.

## Done when

- `npm run build` passes (tsc + all tests + vite build).
- Keyboard and controller play are unchanged (except the M-in-map note above). Verify with `npm run dev`: walk, roll, attack, pick up, open/close inventory and use items, open a chest, map, pause, build mode, mount/dismount a gun, sleep.
- In the dev console, `__zdayAgent.attach()` plus a sequence of `setFrame` calls can walk the player into a new room, open the inventory, eat food and close it. `drainEvents()` shows `room_entered`, `menu_opened`, `item_used` and `menu_closed`.
- The final report lists:
  - every file touched;
  - every in-game surface and how it reads input;
  - any mechanic that couldn't be covered by a test and why;
  - any decision that differs from this doc.
