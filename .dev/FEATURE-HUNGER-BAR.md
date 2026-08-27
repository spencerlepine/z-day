# Feature: Hunger Bar + Consumable Rebalance + Heal-Over-Time

## Goal

Split the player's survival stats into **three** meters and reassign every consumable so it
feeds the right one. Today there is a single health integer that every consumable — bandages,
bread, soda, morphine alike — tops up with a flat `healAmount`. That makes food and medicine
interchangeable, which is the thing to fix.

The end state:

| Meter | Depletes from | Replenished by | Persisted? |
|---|---|---|---|
| **Health** | taking damage, afflictions | manually, with medical items only (bandage, med kit, morphine, syringe) | already is |
| **Stamina** | sprinting, dashing | automatically over time; ceiling raised only by buffs (Wingbull) | no — deliberately transient, leave it that way |
| **Hunger** *(NEW)* | very slowly, always, with no way to stop it | eating food (bread, chocolate, rice); drinks give a small amount | **yes** |

Two new mechanics fall out of that:

1. **Starvation.** Hunger hitting zero applies a damage-over-time affliction to the player, ticking
   small damage until cured. Eating *any* food clears it immediately.
2. **Heal-over-time.** Morphine and similar don't grant a flat heal — they grant a timed buff that
   adds health in increments over its duration.

Read `CLAUDE.md` first. The sections that matter here are **Power-Up Buffs**,
**Damage-Over-Time Afflictions (Debuffs)**, **Adding an Item**, **Game State**, and **UI Components**.
This feature is deliberately shaped to be *data plus one extension point per system*, the same way
buffs, debuffs and bleeding were.

---

## What already exists (don't rebuild it)

- **`DebuffSet` is the affliction system**, not a fire-specific one. `src/entities/traits/Debuffs.ts`
  already has `BURN` / `POISON` / `SHOCK` / `BLEED`, per-type `tickInterval` and `damagePerTick`,
  `apply` (which refreshes rather than stacks), and `remove(type)` for a targeted cure. Ticks are
  routed back through `damagePlayer` by the caller. Starvation is one more `DebuffType` + one
  `DEBUFF_DEFS` entry, and the cure reuses the `remove(type)` path that `_stopsBleeding` uses.
- **`BuffSet`** (`src/entities/traits/Buffs.ts`) already owns four slots, contention, `dt`-driven
  timers, and persistence via `gameStore.activeBuffs`.
- **One consume path.** `applyConsumeEffects` in `src/systems/gameplay/ItemConsumption.ts` applies
  every effect an item declares (heal → buff → cure). Both surfaces (slot bar, inventory grid) call
  it. New effect kinds are one more block there — never a second call site.
- **The player tab already renders stat bars.** `renderPlayerTab` / `statBarHtml` in
  `src/ui/overlays/InventoryOverlay.ts` (~line 1216) draws HP and Stamina as adjacent rows.
- **`playerBuffs` / `playerDebuffs` module singletons** in `src/systems/actors/PlayerBuffs.ts`, with
  `updatePlayerBuffs(dt)` called only from `PlayerSystem.update` — which is why pausing, the
  inventory, and room transitions all freeze the timers for free. Hunger depletion must be ticked
  from the same place for the same reason.

---

## What's genuinely new, and the decisions each one forces

### 1. Hunger lives in the store

`stamina` is deliberately **not** persisted (a pool starts full on load). Hunger is the opposite: it
depletes over real play and must survive a reload, so it goes in `gameStore` as an ordinary
persisted field.

- Add `hunger` and `maxHunger` to `src/state/gameStore.ts`, with a default in
  `DEFAULT_GAME_STATE` **and a reset in `clearSave()`** — per CLAUDE.md, a new persisted field that
  isn't reset there survives a "new game".
- Mutate only through an action (`modifyHunger`), clamped `0..maxHunger`, mirroring `modifyHealth`.
- No `migrate` function, no persist `version` — the field self-defaults.
- Put the depletion rate beside the thing it tunes (`PlayerConfig.ts`, next to `PLAYER_STAMINA`),
  not in `constants.ts`.
- Tick it from `PlayerSystem.update` with `dt`, alongside `updatePlayerBuffs`.

Pick a rate that makes hunger a background pressure across a long session, not a per-minute chore,
and state the number you chose and why.

### 2. Starvation is a `DebuffType`

- Add `DebuffType.STARVING` (name it as you see fit) + a `DEBUFF_DEFS` entry. Keep the damage small
  and the tick slow — this is attrition that nags you into eating, **not** `BLEED`, which is
  deliberately lethal at 200 damage over 10s.
- **Duration question, answer it explicitly:** an affliction has a finite `duration`, but starvation
  should persist as long as hunger is zero. The intended shape is the one the molotov already uses —
  **re-apply every tick while the condition holds**, so the duration keeps refreshing and walking out
  of the condition (eating) is what starts the clock. Reuse that; do not add an "infinite duration"
  concept to `DebuffSet`.
- Curing: any item that restores hunger calls the targeted `remove(type)`. Model it as a *consequence
  of hunger going above zero*, not as a per-item `_curesStarving` flag — a named cure flag was right
  for the bandage because gauze shouldn't put out a fire, but here the cure is mechanical.
- **Art dependency:** the HUD row needs an icon frame. Follow the `debuff-bleed` precedent — a
  placeholder on a sheet of its own under `src/assets/sprites/hud/`, marked
  `TODO-HUMAN-ADD-ART`, since frames are looked up by name across every sheet and moving it onto
  `hud/debuff-icons.png` later needs no code change.

### 3. Heal-over-time is a new *kind* of buff effect

This is the part with no existing seam. `BuffDef` today carries only `multipliers`, `resistances`,
`staminaMaxMultiplier` and `staminaDrainMultiplier` — all resolved on *read*. A regen buff is the
first buff with a per-frame *effect*.

- Add a per-second heal field to `BuffDef` (e.g. `healPerSecond`) and apply it where buff timers are
  already ticked (`updatePlayerBuffs`). Accumulate fractional healing rather than calling
  `modifyHealth` with a sub-integer every frame, so the floating heal number and the bar's heal flash
  read as increments.
- `BuffType.HEALTH` exists and is **intentionally inert** because `maxHealth` is stored rather than
  resolved on read. Do **not** repurpose it — regen is a different effect. Leave the existing
  comment and its explanation alone.
- Keep the rule that nothing switches on `BuffType`: the effect must be declared in the def and read
  generically, exactly like the multipliers are.

### 4. Metadata: declare before use

`ItemMetadata` has **no index signature on purpose**. Add the new keys to the interface in
`src/entities/items/ItemRegistry.ts` first, with docblocks matching the density of the ones around
them, and follow the `_` convention — unprefixed keys are shown in the inventory stat panel, `_`
keys are hidden. A hunger restore is player-facing, so it should be unprefixed.

### 5. Reassigning every consumable

Go through every `ItemCategory.CONSUMABLE` entry in `ITEM_REGISTRY` and apply this rule:

| Group | Gets | Loses |
|---|---|---|
| Medical (bandage, med kit, morphine, syringe, pills) | `healAmount`, or the new regen buff for slow-acting ones | nothing |
| Food (bread, chocolate, rice, canned goods, bone…) | hunger restore | `healAmount` |
| Drinks (soda, water, energy drinks) | a *small* hunger restore; keep their existing `_buff` | `healAmount` |

- The bandage and med kit keep `_stopsBleeding` — CLAUDE.md notes `buffs.test.ts` pins that cure list
  as a set, so **don't let anything new pick the flag up**, and don't remove it from those two.
- **Composition, not exclusion:** an item may declare heal *and* hunger *and* a buff. That is the
  whole point of `applyConsumeEffects`; add one block, don't branch on item type.
- Effects that do nothing should be skipped quietly the way the heal already is at full health — the
  quantity is still spent.

### 6. The HUD bar — read this before touching `StatHUD.ts`

The draft says "just add it at the bottom of the image, I don't care where yet." Be aware of what
that runs into:

`HP_PX` and `STAM_PX` in `src/ui/huds/StatHUD.ts` are **transparent holes measured off
`stat-hud-frame.png` itself** — they are the documented contract between the PNG and the file. There
is no third hole. The card's third row is solid panel and is already occupied by `BOOST_PX`
(y 546), the active-buff icon row.

So do the cheap, reversible thing: draw the hunger bar **on top of the solid panel**, the way
`BOOST_PX` and `DEBUFF_PX` already do (`pct(rect, 0)` — no bleed, since bleed only makes sense for a
punched hole). Give it its own `*_PX` rect with a docblock in the same style, place it so it does not
overlap the boost row, and leave a `TODO-HUMAN-ADD-ART` noting that a proper third hole in the frame
art would let it match the other two bars. **Do not re-export or edit the frame PNG.**

Reuse the existing `.stat-hud__bar` / `__bar-fill` structure and add a `--hunger` palette variant
following the HP/STAM gradient-stop pattern exactly (same shade/lit boundaries, palette only).
Colors come from `var(--ui-*)` / `UI_THEME` — add tokens to `SharedStyles.ts` rather than writing a
raw hex. Extend `StatHUDStats` with a `hungerFraction` so the boss card, which shares this component,
is unaffected when it doesn't supply one.

### 7. The inventory player tab

One more `statBarHtml` row under HP and Stamina in `renderPlayerTab`. That tab is purely
informational and its loop is frozen while open, so a static row is correct.

---

## Constraints

- **Additive only.** Preserve existing logic; don't refactor the buff, debuff, stamina or store
  internals beyond the extension points named above.
- **`npm run build` is `tsc && npm run test && vite build`**, and `tsconfig` sets `noUnusedLocals` /
  `noUnusedParameters` — an unused import or an unread private field is a build error. There is no
  escape hatch for fields.
- `src/__tests__/assetUsage.test.ts` fails on any asset nothing references and on any rooted
  `/sprites/...` path pointing at a missing file, so a placeholder icon needs both the PNG and a
  sibling JSON declaring its frame, and something must reference it.
- Update `buffs.test.ts` where the cure set or the new buff field changes its expectations. Add
  coverage for hunger depletion, the starvation apply/cure cycle, and the regen buff's accumulation.
- Follow the codebase conventions: enums over string-literal unions, `Direction` helpers from their
  leaf module, tuning numbers beside the thing they tune, and the UI dependency rule (surfaces may
  import leaves and the root, never each other).
- Match the surrounding comment density. This codebase documents *why* a decision is load-bearing,
  and the new code should read the same way.

---

## Order of work

1. `gameStore`: `hunger` / `maxHunger` / `modifyHunger`, default, and `clearSave` reset.
2. `PlayerConfig`: the depletion rate.
3. `Debuffs.ts`: the starvation type + def, and its placeholder icon.
4. `Buffs.ts`: the per-second heal field, and its tick in `PlayerBuffs.updatePlayerBuffs`.
5. `ItemRegistry`: the new `ItemMetadata` keys, then the full consumable pass.
6. `ItemConsumption.applyConsumeEffects`: the hunger-restore block + the starvation cure.
7. `PlayerSystem.update`: tick depletion and apply/refresh starvation at zero.
8. `StatHUD`: the third bar, drawn over the panel.
9. `InventoryOverlay.renderPlayerTab`: the third row.
10. Tests, then `npm run build`.

## Deliverable

Working code, `npm run build` green, plus a short summary covering:

- the numbers you chose (depletion rate, starvation tick and damage, regen rate) and the reasoning;
- the full before/after table of every consumable you reassigned;
- anything you left as a `TODO-HUMAN-ADD-ART` / `TODO-HUMAN` and why;
- any place you had to deviate from this plan, with the constraint that forced it.

If a decision here would materially change the design — in particular the starvation duration model
or the HUD placement — state your assumption and keep going rather than stopping.
