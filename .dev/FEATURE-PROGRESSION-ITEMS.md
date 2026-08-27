At the end, also hard-code the default player inventory in gameStore to have one of each of the collectables!

Note, journal and map are future features, don't actually render anything - just mark them TODO tabs in InventoryOrverlay.

# Feature: Collectible Progression Items

## Task

Implement a **collectible item** class in Z-Day: special, one-time, non-droppable items that
never enter the player inventory, are persisted in `gameStore`, play a one-time cutscene on
pickup, and gate game features (radar HUD, inventory tabs, locked doors).

Read `CLAUDE.md` first — it is the authoritative guide to this codebase and every convention
below (enums over string literals, data-over-code, `import type` to avoid cycles, additive
self-defaulting store fields, unused assets fail the build).

Work in **three phases, in order**. Stop after each phase, report what changed, and run
`npm run build` (which runs `tsc` + the full test suite + vite) before moving on.

---

## Design intent

A collectible is *not* a consumable, weapon, or tool. It has no in-world use. Its only purpose
is to record that the player found it, and to unlock a feature. Quantity is meaningless — the
question is only "collected: yes/no". Picking up a second one silently succeeds and is a no-op.

Because losing one would be unrecoverable, a collectible lying on the ground **must never
despawn**.

## The collectibles

`ItemId` already declares `COMPASS`, `RADAR`, `JOURNAL`, and `DOOR_KEY`
(`src/entities/items/ItemId.ts`), and all four have registry entries. Reclassify those, and add
three new key ids that **reuse the existing key sprite** (no new art):

| Item | Unlocks |
|---|---|
| `JOURNAL` | Journal tab in the inventory overlay (monster pokédex) |
| `COMPASS` | Map tab in the inventory overlay |
| `RADAR` | The in-game radar HUD |
| `DOOR_KEY` | Generic locked doors (existing `requiresKey` behavior) |
| `VAULT_DOOR_KEY` (new) | Vault doors |
| `WAREHOUSE_DOOR_KEY` (new) | Warehouse doors |
| `LAB_DOOR_KEY` (new) | Lab doors |

---

## Phase 1 — mark items collectible and persist them

**Registry flag.** Add one field to `ItemMetadata` in
`src/entities/items/ItemRegistry.ts` (`_collectible?: boolean`, declared alongside
`_stopsBleeding` etc. — the interface has no index signature, so it must be declared to exist).
Set it on the seven items above, and set `droppable: false` on each.

**Store.** In `src/state/gameStore.ts`:
- Add a persisted collection of collected item ids (a `Record<string, boolean>` keyed by
  `ItemId`, mirroring the shape of the existing `completedScenes` field — same sparse,
  write-on-change pattern).
- Give it a default in `DEFAULT_GAME_STATE` **and** reset it in `clearSave()`.
- Add actions: `collectItem(itemId)` (idempotent) and `hasCollected(itemId)`.
- **Backward compatibility is required.** There is deliberately no persist `version` and no
  `migrate` function — do not add one. Old saves will hydrate with the field absent, so every
  read must tolerate `undefined` (`get().collectedItems?.[id] === true`).

**Pickup routing.** A collectible must never reach `addToInventory`. Route it at the pickup
sites rather than inside `addToInventory` if that reads more clearly, but make sure **every**
path the player can acquire an item through is covered:
- `src/systems/gameplay/ItemSystem.ts` — ground-item pickup (the main path)
- `src/ui/overlays/ChestOverlay.ts` — taking from a chest
- any other caller of `addToInventory`

Enemy and chest inventories may still *hold* a collectible; only the transfer into the
**player** inventory is redirected to `collectItem`.

**Never despawn.** `GROUND_ITEM_LIFETIME` (`src/entities/items/GroundItem.ts`) is 30s and is
enforced in two places: the per-frame expiry in `ItemSystem` (~line 455) and the
`recordGroundItems` sweep in `gameStore` (~line 1112, which drops records older than the
cutoff). A collectible must be exempt from **both**, or a refresh will delete it. `GroundItem`
already takes a `lifetime` constructor argument — prefer `Infinity` there over a special case
in the update loop, but the store sweep needs an explicit skip regardless.

Confirm the ground-item glow/visual treatment still works with an infinite lifetime (any
fade-out tied to remaining time must not divide by `Infinity` into a broken alpha).

---

## Phase 2 — one-time pickup cutscene

**Most of this already exists — reuse it, do not rebuild it.**

- `StorySceneId` + `CUTSCENES` (`src/entities/world/StoryScenes.ts`) — a `CutsceneDef` is
  `{ id, slides: { bgImage, fgImage?, text }[] }`. Ids are a **permanent contract**; never
  rename a shipped one.
- `gameStore.completedScenes` / `markSceneComplete` / `isSceneComplete`.
- `StoryDirector.playCutscene(id)` / `playCutsceneAndWait(id)` (`src/ui/StoryDirector.ts`) —
  already returns `false` once the scene is complete, so replay protection is free.
- `src/ui/overlays/CutsceneOverlay.ts` — the renderer.

Note: the draft of this document claimed the pattern lives in map metadata
(`src/assets/maps/001_overworld.json`). It does not — maps carry no scene fields. `StoryScenes.ts`
is the pattern to follow.

**What to add:**
1. A `StorySceneId` member per collectible, and a `CUTSCENES` entry with **one slide** whose
   `text` is the item's `name` from the registry and whose `bgImage` is a placeholder plate.
   Reuse an existing `/sprites/cutscene/*` image rather than adding art — unreferenced assets
   fail `src/__tests__/assetUsage.test.ts`, and a new placeholder needs a real reference.
2. An `_cutscene?: StorySceneId` field on `ItemMetadata`, set on each collectible. If importing
   `StorySceneId` into `ItemRegistry` would close a cycle, use `import type` or keep the leaf
   import one-directional — check before committing.
3. On `collectItem`, trigger that scene through `StoryDirector`.

**Refresh safety.** Persist a `pendingSceneId: string | null` in `gameStore`, set when a scene
opens and cleared when it completes or is skipped. On boot (`src/index.ts`, after rehydration
completes and where the existing intro/boot cutscene check lives), if `pendingSceneId` is set
**and `isSceneComplete(pendingSceneId)` is false**, reopen it. That completeness check first is
the guard against a stale pending id replaying a scene forever. Skipping counts as complete —
that is the existing `StoryDirector` rule; don't change it.

---

## Phase 3 — gate features on collectibles

Every gate reads `gameStore`, **never the inventory**.

**Radar HUD.** There is no radar HUD today (`RADAR` is only an `ItemId` + registry entry).
Either build a minimal one under `src/ui/huds/RadarHUD.ts` following the existing HUD
conventions, or — if that is out of scope for this pass — wire the gate at the single point
where it would render and say so explicitly in your report. Do not silently skip it.

**Inventory tabs** (`src/ui/overlays/InventoryOverlay.ts`):
- The `MAP` tab is currently commented out of `InventoryTab` and `TABS` (see the
  `TODO-HUMAN: map tab is disabled` comments, and the two parked sounds noted near line 194).
  Re-enable it behind the `COMPASS` gate.
- Add a new `JOURNAL` tab behind the `JOURNAL` gate.
- A gated-off tab must be **fully absent**: no chip in the tab strip, and unreachable by the
  Q/E walk. The strip's widths and the walk are derived from `TABS.length`, so filtering that
  list is the correct seam — do not add `if` checks at each navigation site.
- Tab content can be a stub placeholder panel; the gating is the deliverable.

**Doors** (`src/systems/gameplay/InteractableSystem.ts`, `src/entities/world/InteractableRegistry.ts`):
- `requiresKey` is resolved at two places today (~line 368 auto-unlock, ~line 422 interact) and
  both call `state.hasItem(requiresKey)`. When the required item is a collectible, that check
  must become `hasCollected(...)`. Keep `hasItem` for non-collectible requirements.
- `requiresInventory` (crowbar, wire cutters) is unchanged — a tool still lives in the
  inventory. Both branches must keep working: key-locked doors and smashable/pried doors.
- Add the three new door types (vault / warehouse / lab) to `InteractableType` +
  `INTERACTABLE_DEFS`, each with its `requiresKey` set to the matching new key id, reusing the
  existing door sprite frames (`door-south-closed` / `door-south-open`).
- Blocked-door prompt text must name the required item (the `ITEM_REGISTRY[...]?.name` lookup
  around line 637 is the existing pattern).
- Do **not** hand-place doors in a map JSON — generated maps are rewritten by
  `tools/map-generation/generate-maps.mjs`. If placement is needed, author it in the generator
  and re-run `generate-maps.mjs` → `verify-maps.mjs` → `gen-minimap.mjs`.

---

## Constraints

- **Never assume the collected-items field exists.** Every read is optional-chained and
  defaults to "not collected". Old saves must load and play.
- Use enums for every fixed set; no string literals in comparisons.
- Data over code: adding an eighth collectible later should be a registry edit plus a
  `CUTSCENES` entry, not new branching.
- Preserve existing behavior. This is an additive change — do not refactor unrelated code.
- `npm run build` must pass, including `assetUsage.test.ts` and `rarity.test.ts`.
- Match the surrounding doc-comment density; this codebase documents *why*, not *what*.

## Deliverable

For each phase, report:
1. Files changed and the one-line reason for each.
2. The exact store shape added and where it is defaulted/reset.
3. Anything you deliberately stubbed or deferred (e.g. the radar HUD, tab content), stated
   plainly.
4. Build/test result.

Ask before proceeding if a decision would change the architecture (for example: whether the
radar HUD is in scope for this pass).
