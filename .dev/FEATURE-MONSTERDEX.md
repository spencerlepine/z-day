# Task: Add a "Monsterdex" tab to the inventory overlay

## Goal

Add a read-only **Monsterdex** tab to the inventory overlay: a Pokédex-style list with one card
per enemy type the player has **killed at least once**. Cards appear in the order of first kill,
earliest at the top. The game store keeps the record, it only ever grows, and it is persisted.

Read `CLAUDE.md` before you start. Its rules on the store, UI layering, UI units, enums and dead
code all apply here, and the build enforces several of them.

---

## Current state (verified 2026-10-02)

| Concern | Where | What's there today |
|---|---|---|
| Inventory tabs | `src/ui/overlays/InventoryOverlay.ts` | `enum InventoryTab` (~L119): `INVENTORY`, `PLAYER`, `JOURNAL`. The `TABS` array (~L166) sets strip order. `visibleTabs()` filters out tabs whose `unlockedBy` collectible hasn't been found. Q/E (`SLOT_LEFT`/`SLOT_RIGHT`) switch tabs via `stepTab`. |
| Journal tab | same file | Gated on `ItemId.JOURNAL`. Renders `renderStubTab('Journal')` ("Not yet available."). Its comments (~L122, ~L1318) say "the monster pokédex will live here". **That pokédex is now going into its own tab**, so update those comments. Leave the Journal itself as a stub. |
| Scrollable informational tab to copy | same file | The PLAYER tab: `updatePlayerTab()` (~L840) moves `statScroll` by `STAT_SCROLL_STEP_U` on `Action.UP`/`DOWN`. `syncStatScroll()` (~L1517) clamps it after render and shows the `▲ ▼` `.inv-scroll-indicator` only on overflow. `setTab` resets the scroll. `update()` returns early for stub tabs (~L823) so the grid logic doesn't run. |
| Kill path | `src/systems/actors/EnemySystem.ts`, `damageEnemy` (~L1625, `if (killed)`) | The **only** kill path. `killEnemy` is private, and every damage source goes through `damageEnemy`, including the player, explosives, burn ticks and the dog (`DogSystem` ~L836). `recordBossDefeated` is called here, and that is the pattern to follow. |
| Store | `src/state/gameStore.ts` | Similar sparse, additive records: `defeatedBosses`, `completedScenes`, `collectedItems` (+ `collectItem` / `hasCollected`, ~L1407). Defaults are in `freshDefaultState()` (~L269), which `clearSave` resets to. |
| Enemy types | `src/entities/actors/EnemyTypes.ts` | `enum EnemyType`: `SHAMBLER`, `BLOATER`, `REVENANT`, `SPRINTER`, `BRUTE`. `EnemyTypeDef` has **no `name` or `description` field**. `portrait?` exists, but **only the Brute sets one** (`brute-profile-pic.png`). A type is a boss when `typeDef.boss` is present. The Brute's display name is `CHARACTERS[CharacterId.BRUTE].name` (`'The Brute'`, from `StoryScenes.ts`). |
| Skull icon | `src/assets/sprites/hud/map-marker-icons.json` | The atlas frame `map-marker-skull` (9×9) is auto-registered by `SpriteAtlas`. Render it with `spriteIconHtml('map-marker-skull', cssClass)` from `src/systems/render/SpriteAtlas.ts`, the same way `MinimapHUD` and `SlotCell` draw atlas frames. Don't reference the PNG path directly. |

---

## Requirements

### 1. Persisted record: `gameStore`

- Add a persisted field, for example `discoveredEnemies: EnemyType[]`, that **defaults to `[]`** in
  `freshDefaultState()`. It is an **ordered, append-only list**: never sort it, never reorder it,
  never remove from it (except via `clearSave`, which already resets to the defaults).
- **Store only what has been killed.** Never pre-populate future enemies or write a full roster
  with `false` values, so the save file doesn't reveal enemies the player hasn't met. Don't add it
  to the dev start state either: a fresh dev game starts with an empty Monsterdex.
- Add an action such as `recordEnemyKill(type: EnemyType)` that appends only when `type` isn't
  already in the list, so it is idempotent and a no-op after the first kill. That keeps
  IndexedDB writes to one per type, ever.
- Old saves will hydrate without the field. Read it defensively (`?? []`), as `hasCollected`
  does. Per `CLAUDE.md`, no `migrate`/`version`.

### 2. Recording a kill: `EnemySystem.damageEnemy`

- Call the new action inside the existing `if (killed)` block, beside `recordBossDefeated`, keyed
  on `enemy.typeName`. Bosses are recorded too. Do **not** add a second call site anywhere else.

### 3. Display data: `EnemyTypeDef`

- Add **required** `name: string` and `description: string` fields to `EnemyTypeDef` (with
  docblocks matching the file's style), and fill them for all five types. Making them required
  means `tsc` catches the next new enemy type that forgets them.
- Brute: `name: CHARACTERS[CharacterId.BRUTE].name`, the same single source `BossDef.name` uses.
  Don't refactor `BossDef.name` itself.
- Write a one-sentence flavour description per type, informed by its behaviour in the file (the
  bloater lobs grenades and stands off, the sprinter charges and gasses out, and so on). Mark them
  with a `// TODO-HUMAN` comment so the copy can be rewritten later.

### 4. The tab: `InventoryOverlay`

- Add `InventoryTab.MONSTERDEX`, labelled **"Monsterdex"**, placed in `TABS` **immediately after
  `JOURNAL`**. It is **always visible**: no `unlockedBy`. When the journal is still locked, it
  simply sits after PLAYER. Give it a tab icon; a glyph such as `M`, matching the Journal's
  `inv-tab__icon--glyph` treatment, is fine.
- Content is a vertical, **read-only** list of cards, one per entry in `discoveredEnemies`, in
  stored order (earliest kill first). Nothing is selectable, so there is no cursor and no
  highlighted card.
- **Scrolling:** `Action.UP` / `Action.DOWN` scroll the list. Copy the PLAYER tab's pattern:
  a scroll offset in px, a step in UI units, clamping after render, and `▲ ▼` indicators only
  on overflow. Reset the scroll on tab change. Prefer generalising the existing
  `statScroll`/`syncStatScroll` pair over duplicating it, but either is acceptable as long as
  no code is left unused.
- In `update()`, the tab must skip the grid logic, as the JOURNAL early-return does. Q/E and
  BACK keep working as on other tabs. If the tab's key hints come from `syncGlobalKeyHint`, make
  sure they don't advertise grid actions on this tab.
- **Empty state:** when nothing has been killed yet, show a short line in the frame (e.g.
  "No monsters recorded yet.") rather than an empty box.
- Keep the frame the same size as the other tabs (`FRAME_WIDTH_U`, and the PLAYER tab's
  height treatment) so switching tabs doesn't shift the overlay.

### 5. Card layout

```
┌──────────────────────────────────────────────┐
│ ┌──────┐  <name>                              │
│ │portr.│  <description>                  [☠]  │  ← skull only if typeDef.boss
│ └──────┘                                      │
└──────────────────────────────────────────────┘
```

- **Left:** each enemy's square **profile pic**, read from `typeDef.portrait` rather than hardcoded
  in the overlay. The Brute's is the reference:
  `src/assets/sprites/characters/enemy/brute/brute-profile-pic.png` on disk, declared in
  `EnemyTypes.ts` as the root-relative `portrait: '/sprites/characters/enemy/brute/brute-profile-pic.png'`.
  Pass it through `resolveAssetPath` (`src/utils/assetPath.ts`) when you set the `<img src>`, as
  `DialogOverlay` does.
  - **Naming convention:** `/sprites/characters/enemy/<folder>/<folder>-profile-pic.png`, where
    `<folder>` is the last segment of the type's `sprite` path. Document it in the `portrait`
    docblock so future art lands in the right place.
  - **Only the Brute's file exists today.** `shambler/`, `bloater/`, `revenant/` and `sprinter/` have
    no profile pic. **Don't set `portrait` to a path that doesn't exist:** `assetUsage.test.ts`
    fails the build on any rooted path that points at a missing file. Leave `portrait` unset on
    those four, and add a `// TODO-HUMAN-ADD-ART: <folder>-profile-pic.png` comment on each type
    entry. When the art is dropped in, wiring it up is a one-line `portrait:` edit and the card
    picks it up with no UI change.
  - When `portrait` is unset, keep the square as an empty, styled placeholder of the same size so
    every card lines up. Don't substitute other art (walk-sheet frames, the dialog portrait).
  - The profile pics are 128×128. Scale them down to the square with
    `image-rendering: pixelated` so they stay crisp.
- **Middle, two rows:** top = `typeDef.name`, bottom = `typeDef.description`.
- **Right:** if and only if `typeDef.boss` is present, the `map-marker-skull` atlas icon,
  vertically centred and right-aligned, scaled at a whole-pixel multiple so the pixel art stays
  crisp.

### 6. Styling rules (from `CLAUDE.md` → UI Components)

- Sizes in UI units only (`uiPx(n)`, `--ui-size-*` / `--ui-space-*`, the `--ui-font-*` type
  tokens). No bare px, `vw`/`vh` fonts or media queries. Hairlines are `var(--ui-line)` /
  `var(--ui-line-2)`.
- Colours come from `var(--ui-*)` only, with no raw hex. Depth comes from borders, not shadows,
  and corners are chamfered (`pixelCorners`), not rounded.
- Reuse the shared classes (`.ui-panel--inner` / `--nested`, `.ui-icon-box`, etc.) where they
  fit. Put CSS used only by this tab in the overlay's own style block, as the other tabs do.
- The UI dependency rule still holds: don't import from another surface. Promote shared pieces to
  `src/ui/components/` only if a second surface actually uses them.

### 7. Tests

- Add a focused unit test in `src/__tests__/` (e.g. `monsterdex.test.ts`) covering the store
  action. A first kill appends, a repeat kill is a no-op, order is preserved across several types,
  and `clearSave` empties the list.

---

## Out of scope

- Building the Journal tab's content.
- Drawing portrait art for the four enemies that lack one.
- Kill counts, timestamps, stats, lore pages, or a selectable/detail view.
- Any change to who can kill what, or to the kill path beyond the one added call.

---

## Definition of done

1. `npm run build` passes. That covers `tsc` with `noUnusedLocals`/`noUnusedParameters`, the full
   test suite including `assetUsage.test.ts`, and the vite build.
2. The UI surface-import check in `CLAUDE.md` prints nothing.
3. In `npm run dev`, a fresh game shows the Monsterdex tab with the empty-state line. Killing a
   shambler adds its card, killing a second shambler adds nothing, and killing a different type
   adds a second card below the first. Both survive a page reload. The Brute's card shows its
   profile pic (`brute-profile-pic.png`) and the skull. The other four show the empty
   placeholder square. Up/Down scroll once the list overflows. Q/E and BACK behave as on the
   other tabs.
4. Report back with: the files changed, the store field and action names, the description copy you
   wrote, how you handled scrolling (generalised or separate), and anything you couldn't verify
   in the browser.
