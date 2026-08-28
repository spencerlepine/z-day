# Task: Finish the Remaining Placeholder Item Sprites

Generate real art for the **19 items still on the shared placeholder sprite**, install them, and
clear their TODO markers. Read this whole file before doing anything.

**The tooling already exists and works.** A previous pass built it and completed 28 of 47 items.
This is a resume, not a rebuild — do not write a new batch script.

---

## 1. Why this is unfinished

Gemini's image generation is quota-limited. The first run generated 27 items and then hit the cap;
every remaining attempt got a text reply (*"I can create more images as soon as your limit
resets"*) instead of an image. Nothing is broken — the work just needs re-running after a reset.

---

## 2. The three commands

From `tools/image-generation/`:

```bash
node build-item-queue.mjs        # 1. rescan -> item-queue.json  (safe to re-run; recomputes truth)
node batch-items.mjs             # 2. generate art for every PENDING entry
node install-item-sprites.mjs    # 3. copy into src/assets/, rewrite the JSON, mark the registry
```

Then verify and stage:

```bash
cd ../.. && npm run build        # tsc + all tests + vite. Must pass.
git add src/assets/sprites/items src/entities/items/ItemRegistry.ts
```

`tools/image-generation/README.md` documents the flags. `item-queue.json` is the ledger:
`PENDING -> GENERATED -> INSTALLED`, rewritten after every item, so an interrupted run loses
nothing and a failure stays `PENDING` for the next run to retry.

**Chrome must be running with the puppet profile** (the script launches it if the debug port is
free). Each generation takes ~35s, so 19 items is roughly 12 minutes.

---

## 3. The 19 remaining items

| Category | Sprites |
|---|---|
| Guns | `aks` |
| Handheld weapons | `fire-extinguisher` `hatchet` `pipe-wrench` `shovel` `spiked-bat` |
| Throwables | `flare` `flash-bang` `smoke-grenade` `tear-gas` |
| Tools | `batteries` `compass` `duct-tape` `flashlight` `lighter` `matches` `radar` `walkie-talkie` |
| Misc | `journal` |

Do not hand-maintain this list — `build-item-queue.mjs` derives it. An item is pending exactly
while its per-item JSON under `src/assets/sprites/items/` still points at
`16x16-placeholder-image-sprite.png`.

---

## 4. What "done" means for one item

`install-item-sprites.mjs` does the first three; **the fourth is yours.**

1. `src/assets/sprites/items/<category>/<sprite>.png` exists (the generated art).
2. Its sibling `.json` points at that PNG at its real dimensions, **keeping the existing frame
   name** — that name is the registry's `sprite` field, so it must not change.
3. The registry entry carries `_migrationStatus: 'imageCreated'`.
4. **The item's `TODO-HUMAN-ADD-ART` marker is removed.** The installer does *not* do this.

### 4a. Clearing the markers — read this carefully

This is where the last pass left a mess worth not repeating. Markers come in four shapes:

| Shape | Action |
|---|---|
| A bare `// TODO-HUMAN-ADD-ART` line | delete the line |
| `// TODO-HUMAN-ADD-ART · TODO-HUMAN: implement this item — …` | strip **only** the art marker; keep the `TODO-HUMAN: implement` half — the behaviour is a separate, still-open job |
| `// TODO-HUMAN-ADD-ART. Finding it unlocks …` | strip the marker, keep the explanatory prose |
| A **group** comment above several items (`for four of the five`, `for the AKS`) | rewrite or delete to match what is actually left — see below |

Three group comments need attention as items land, because a stale one is worse than no comment:

- **Melee** — currently `TODO-HUMAN-ADD-ART for four of the five — Brass Knuckles has art.`
  Update the count as each melee lands; **delete the line once all five have art.**
- **Firearms** — currently `TODO-HUMAN-ADD-ART for the AKS, the only one still on the placeholder.`
  **Delete this line when `aks` lands** (it is the last firearm).
- **Headgear** — already deleted; all seven have art. Don't reintroduce it.

Also update the **block header** above the "Scavenger loadout" section if this pass finishes
everything — it currently describes a *mixed* state ("the ones still on the shared placeholder are
marked…"), which stops being true once nothing is.

### 4b. Verify both directions when done

Do not eyeball it. Confirm that **no marker survives on an installed item** *and* that **every
still-pending item is still flagged**. Cross-reference `item-queue.json` against the registry by
scanning backward from each marker to its enclosing `[ItemId.X]:` — a marker can sit *after* the
`sprite:` line, so a forward search attributes it to the wrong item.

---

## 5. Leave these alone

They are pre-existing TODOs outside this task, and none is a regression:

- **Gas Mask, School Bag, Hiking Backpack** — on placeholder *recolors*, not the shared 16×16
  sheet, so they never enter the queue. Real art for them is its own task.
- **Poison Grenade** — deliberately reuses the frag grenade frame.
- **Fuel Can** — has an item icon; what's missing is a *world-object* sprite for a placed can.
- **Player-worn armor art** — no longer a task at all. `_armorSpriteSheet` and the per-armor
  player sheets were removed: the player has one sprite set whatever is equipped. If armor should
  show again it will be an overlay layered on the body, not a per-suit sheet set.

---

## 6. Conventions and gotchas

- **Prompts** come from `PROMPT-TEMPLATE-ITEM.md` with `[OBJECT]` replaced by the item's registry
  name and description. The `[IF MILITARY: …]` clause spans lines — substitution is done in Node
  over the whole text; a line-wise or `sed` approach leaves half the block in the prompt.
  Military styling applies to `GUNS` / `THROWABLE` plus the `MILITARY_SPRITES` allowlist at the top
  of `batch-items.mjs`. Of the 19 remaining, `aks` and the four throwables get it by category and
  `radar` / `compass` / `walkie-talkie` are on the allowlist; the rest are civilian scavenge. Add a
  sprite to that set if it should read as military issue.
- **Generated art is 1024×1024**, matching the shipped `ammo-9mm.png` precedent rather than the
  16×16 in the art guidelines. **Open question for the human** — downscaling is a deliberate call,
  not something to change unasked.
- **The green background is already removed.** The neon RGB stays under `alpha = 0`, so the art
  looks green in an image viewer while being correctly transparent in game. Check the alpha
  channel, not the preview, before concluding removal failed.
- **`output/` is gitignored** — raw Gemini output staged before install. `batch-items.mjs` skips
  items whose output PNG already exists, so delete one to force a regeneration.
- **`npm run build` runs the whole test suite**, including `assetUsage.test.ts`, which fails on any
  file in `src/assets/` that nothing references. Reference art and scratch PNGs belong in
  `.dev/assets/`, never `src/assets/`.
- Quality varies. **Look at each generated sprite.** Regenerate a bad one with
  `node batch-items.mjs <sprite>`, which ignores its status.

---

## 7. If generation fails again

`gemini-image.mjs` distinguishes the two cases:

- **exit 2 — quota exhausted.** It prints Gemini's actual reply and `batch-items.mjs` stops the
  whole run rather than spending a minute per remaining item to be told the same thing. Wait for
  the reset and re-run step 2.
- **exit 1 — anything else.** It prints the available menu labels, the reply text, and saves a
  screenshot to `output/<sprite>.fail.png`. Start there.

Either way the item stays `PENDING`. **Install and commit whatever did succeed** rather than
holding the whole batch hostage to the stragglers — then say plainly which items are still
outstanding and why.
