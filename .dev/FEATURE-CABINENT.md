# Feature: Container Inventories (openable chests/cabinets)

## Goal

Today, smashing or prying open a container (`metal_box`, crates, barrels) rolls its loot table
and scatters the items on the floor as ground drops. Replace that for **container** types with a
real stored inventory: the player opens the container, sees its contents in a grid beside their
own inventory, and moves whole stacks in either direction. The contents persist in `gameStore`,
so a half-looted box is still half-looted after a reload, and a container can be used as a
**stash** the player deposits into.

Read `CLAUDE.md` first — it is the authority on layering, naming, and the store's rules. This
document only covers what is specific to this feature.

---

## Scope

- **Apply it to `InteractableType.METAL_BOX`** (`src/entities/world/InteractableRegistry.ts`) — the
  crowbar-gated box, sprites `grayscale-box-closed` / `grayscale-box-open`. That is the "chest" in
  the game today.
- **Container-ness must be data, not a type check.** Add optional fields to `InteractableDef`
  (e.g. `containerSlots?: number`) and branch on their presence. Never write
  `if (def.type === InteractableType.METAL_BOX)`. Turning a barrel into a container afterwards must
  be a one-line data edit — that is the test of whether you built it right.
- **No new art.** Reuse the existing closed/open/highlight frames. Do not add anything to
  `src/assets/` — `src/__tests__/assetUsage.test.ts` fails the build on unreferenced files.
- **Do not change how non-container interactables behave.** Barrels, crates, fences, doors and
  signs keep the current smash-for-ground-loot path exactly as it is.

---

## Required behavior

### Opening

1. A container in reach shows the existing highlight frame and a world tooltip, as now.
2. Pressing the interact key opens a full-screen overlay showing **two grids**: the container's
   contents on top, the player's inventory below.
3. **Loot is generated lazily, on first open.** Roll the def's `lootTable` at that moment, write
   the result into the container's persisted inventory, and never roll again — even if the player
   empties it. An emptied container must persist as *empty*, not as unrolled.
4. A container's loot table must **no longer** spawn ground drops via `ItemSystem.spawnDrop` when
   its state changes (see `applyStateChange` in `src/systems/gameplay/InteractableSystem.ts`).
   Opening the overlay is the only loot path for a container.

### Screen layout

An overlay in the same family as `InventoryOverlay` and `DialogOverlay`: it pauses the game loop
while it is up. Three elements, stacked, centered, and **nothing else**:

```
        ┌───────────────────────────┐
        │ ▢ ▢ ▢ ▢ ▢                 │   container grid
        │ ▢ ▢ ▢ ▢ ▢                 │   5 cols × 3 rows
        │ ▢ ▢ ▢ ▢ ▢                 │   border + solid fill
        └───────────────────────────┘
        ┌───────────────────────────┐
        │ ▢ ▢ ▢ ▢ ▢                 │   player inventory grid
        │ ▢ ▢ ▢ ▢ ▢                 │   5 cols × 3 rows
        │ ▢ ▢ ▢ ▢ ▢                 │   border + solid fill
        └───────────────────────────┘
              (D) Take   (X) Close       hint strip
```

- **Two panels and a hint strip.** No outer frame, no title bar, no tab strip, no section
  chrome around the pair — just the two bordered panels floating on a **translucent black
  backdrop** so live gameplay stays faintly visible behind them.
- Each panel gets a border and a **solid** (not translucent) fill, so the cells read clearly
  against the dimmed world. Use `var(--ui-*)` tokens and the existing panel border treatment
  (2px dark outer + 1px lit `inset` line, chamfered corners) — see `CLAUDE.md`'s visual-language
  rules. Do not invent a new border style.
- **Both grids are 5 columns × 3 rows.** 5 columns matches the existing `GRID_COLS` in
  `InventoryOverlay`; 3 rows is this overlay's own visible height. Do not reuse
  `VISIBLE_ROWS` (it is 4).
- **Reuse the existing cell art and highlight.** Cells draw from
  `/sprites/hud/inventory-slots.png` and the cursor highlight is the `.inv-cell.cursor`
  treatment — both currently live in CSS injected by `InventoryOverlay`. Since a surface may not
  import another surface, **promote the cell rules into `SharedStyles.ts` or a
  `src/ui/components/` piece and have both overlays consume it.** Do not copy-paste the CSS, and
  do not add a new cell sprite.
- If the player's capacity exceeds 15, the inventory panel scrolls by cursor position exactly as
  `InventoryOverlay` does (`scrollOffset`) — no scrollbar. The container never needs to scroll if
  `containerSlots` stays ≤ 15; if you allow more, it scrolls the same way.

### Cursor and grids

- One cursor moves across both grids. Arrow keys move within a grid; moving **down** past the
  container grid's last row enters the inventory grid's first row, and **up** from the
  inventory grid's first row returns to the container grid. Left/right wrap within the current
  grid, as `InventoryOverlay` already does.
- The cursor starts on the container grid's first cell.
- Cells past a grid's capacity are not selectable — mirror the snap-back that
  `InventoryOverlay.update` already does against `capacity`.

### Hint strip

Bottom-center, below both panels, rendered as keycap hints (resolve every letter through
`getKeyForAction` — never a hardcoded `"(D)"`):

| Cursor is on | Hint |
|---|---|
| a container cell holding an item | `(D) Take   (X) Close` |
| an inventory cell holding an item | `(D) Deposit   (X) Close` |
| an empty cell (either grid) | `(X) Close` |

### Transfers

- Cursor on a **container** cell holding an item → hint `(D) Take  (X) Close`. Confirm moves the
  stack into the player's inventory.
- Cursor on an **inventory** cell holding an item → hint `(D) Deposit  (X) Close`. Confirm moves
  the stack into the container.
- Cursor on an **empty** cell → no transfer hint, just `(X) Close`.
- **Transfers are whole-stack, with one exception:** if the destination already holds a partial
  stack of a stackable item, top that stack up first and leave the remainder in the source. So a
  partial transfer happens only through stack merging, never through a free-slot split.
- **If the whole stack cannot be placed, transfer nothing** and tell the player. Use the existing
  warning popup in `src/ui/components/Popups.ts` — do not add a second warning mechanism.
- Respect the player's live capacity (`BASE_INVENTORY_SLOTS` plus a backpack — the store already
  resolves this; do not recompute it) and the container's `containerSlots`.
- The container grid is **positional like the player's**, and for the same reason: consuming or
  removing the last of a stack leaves a `null` hole rather than closing the gap. See the
  `InventoryGrid` docblock in `src/state/gameStore.ts`.

### Closing

`(X)` closes the overlay and returns to gameplay. Nothing about the container's contents is held
in memory afterwards — the next open reads the store again.

### Sound

Opening and closing each play a sound, and **the pair is per container type** — a chest and a
cabinet must be able to sound different.

- **Define it in `InteractableRegistry.ts`, on the def.** `InteractableDef` already carries a
  single `interactSound: string`; extend it for containers rather than replacing it — e.g. an
  optional `containerSounds: { open: string; close: string }` sitting beside `containerSlots`, so
  adding a container is still one data edit and non-containers are untouched.
- **Do not put these in `SCREEN_AUDIO`.** That table is keyed by `ScreenId`, so it can only hold
  one sound for the whole overlay — it structurally cannot vary per container, which is the entire
  requirement. Your new overlay's `SCREEN_AUDIO` entry stays empty (`''`) and the sounds are
  played from the def.
- Paths are root-relative and start with `/sfx/...` — the leading slash is load-bearing
  (`resolveAssetPath`), and a `src/assets/...` literal silently 404s in the desktop build.

**Available audio, and the gap.** `src/assets/sfx/world/` has exactly one container sound today —
`container-open.wav` — and there is **no close sound**. `src/assets/sfx/` holds only what the game
already references, so you cannot pick an unused file out of it. So:

- Wire `METAL_BOX` to `container-open.wav` for open, and use the closest existing stand-in for
  close (`/sfx/ui/inventory-close.wav` is the reasonable one).
- **Mark every stand-in with a `// TODO-HUMAN-ADD-SFX` comment** so the placeholders stay
  greppable, per `CLAUDE.md`.
- **Do not add new `.wav` files** and do not copy one under a new name to fake a second sound —
  `src/assets/` ships exactly what is referenced, and a duplicate is a maintenance trap. If a
  distinct close sound is wanted, that is a human task; note it in your report.

---

## Persistence — decisions already made

These answer the open questions in the original draft. Do not re-litigate them.

- **Key it exactly like `mapObjectStates`:** `Record<mapId, Record<interactableId, ContainerSave>>`.
  `MapInteractable.id` is already unique within its map (that is what `mapObjectStates` and
  `mapObjectDurabilities` key on), so this is already an O(1) lookup. **Do not key on `x`/`y`** —
  a composite coordinate key would be a second, drift-prone identity for the same object.
- **Do not persist `maxSlots`.** It is derivable from the def (with an optional per-instance
  override on the map JSON's interactable entry, if you add one). `CLAUDE.md`: never write default
  or derivable values into the save.
- **The record is sparse.** A container the player has never opened has no entry at all. Absence
  means "unrolled", which is exactly the distinction step 3 above depends on.
- **Write on change only, never per frame** — the store is IndexedDB. A transfer is the write
  point.
- **Add the new field to `DEFAULT_GAME_STATE` and reset it in `clearSave()`**, or it survives a
  New Game. Add no `migrate` function and no persist `version` — the field must self-default.
- Mutate only through new actions on the store. No `set` from outside.

---

## Where the work goes

Follow the existing layering; these are the files to expect, not a licence to restructure.

| Concern | Where |
|---|---|
| `containerSlots` (or equivalent) on `InteractableDef`, and on `METAL_BOX` | `src/entities/world/InteractableRegistry.ts` |
| Opening the overlay; suppressing the ground-drop path for containers | `src/systems/gameplay/InteractableSystem.ts` |
| Persisted contents + the transfer actions | `src/state/gameStore.ts` |
| The two-grid overlay | a new file in `src/ui/overlays/` |
| `ScreenId` + its `SCREEN_AUDIO` entry, and wiring | `src/ui/ScreenManager.ts`, `src/index.ts` |
| Per-instance slot override, if you add one | `tools/map-generation/generate-maps.mjs` |

Constraints that will bite if you miss them:

- **The overlay is a `pushOverlay` surface, not a `switchTo` screen** — it stacks over live
  gameplay. Give it a `ScreenId` and a `SCREEN_AUDIO` entry.
- **`src/ui/` forbids surface-to-surface imports.** You may not import `InventoryOverlay` from
  your new overlay. If you need its grid-cell rendering, promote the shared piece to
  `src/ui/components/`. Verify with the grep in `CLAUDE.md`'s UI section — it must print nothing.
- **Reuse `InputMode.INVENTORY`** while the overlay is up rather than adding a fifth mode, unless
  you find a concrete key-map conflict; say so if you do.
- **Never compare raw key codes.** Ask `input.justPressed(Action.ATTACK)` / `Action.BACK`, and
  resolve every on-screen letter through `getKeyForAction` — a hardcoded `"(D)"` makes the UI lie
  after a rebind.
- **Take colors from `var(--ui-*)` / `UI_THEME` and structure from the shared classes** in
  `src/ui/styles/SharedStyles.ts`. Do not hand-roll a panel or button.
- **Always enums, never string literals** in comparisons or assignments.
- **Dead code fails the build** (`noUnusedLocals` / `noUnusedParameters`).

---

## Two decisions to make and state, not to guess silently

1. **Which key opens a container.** `METAL_BOX` is currently `InteractAction.ATTACK` +
   `requiresInventory: CROWBAR`, and ATTACK also means "damage this object". Decide whether
   opening stays on ATTACK, moves to the `CONSUME` (W) proximity chain, or becomes a new
   `InteractAction` — and if it joins the CONSUME chain, place it in the priority order documented
   in `CLAUDE.md` (loot pickup → tame dog → build mode → consume) and return whether it claimed
   the press.
2. **Whether the crowbar gate survives**, and what a container's `MapObjectState` means once
   opening no longer smashes it.

State your choice and the reason in one line each.

---

## Process

1. **Plan before coding.** Post a short plan: the store shape, the two decisions above, the file
   list, and anything in this document you think is wrong. Wait for approval.
2. Then implement it end to end — interaction, UI, persistence — wired up and playable.
3. **Verify.** `npm run build` (that runs `tsc`, the full test suite, then vite) must pass. Then
   run the game and actually confirm: open a box, take a stack, deposit a stack, close, reload the
   page, and see the same contents. Report what you observed, not what should happen.
4. Additive changes only. Do not refactor surrounding systems, and keep the diff reviewable by a
   human.

## Deliverable

A working feature plus a short report: the files changed and why, the two decisions above with
their rationale, the exact `gameStore` shape you added, the build result, and the manual
verification steps you ran with their outcomes. Call out anything you left unfinished.
