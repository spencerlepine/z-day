# Feature: Consumable power-ups (temporary buffs)

## Design intent

### The player-facing loop

1. A power-up is a **consumable item from the item registry** — it sits in the player's
   inventory or slot bar like any other item.
2. The player presses the **consume/use key**, the same as eating food.
3. **One quantity of the item is consumed.**
4. A **temporary buff** is applied to the player, and its countdown begins immediately.
5. When the timer expires, the buff is gone and the player's stats return to normal.

### Buff configuration

Buffs are **configured as metadata in the item registry**, alongside the item's other stats.
Duration is **hard-coded per item** (e.g. 10 seconds, 20 seconds) — no dynamic scaling.

### The buffs

**Iteration 1 implements the SPEED buff only.** Everything else is designed for but not built
— leave it extensible and leave code comments so the remaining buffs are easy to drop in later.
The full set of buff ideas isn't fleshed out yet, so the framework matters more than the list.

| Buff | Effect | Status |
|---|---|---|
| **Speed** | Multiplies the player's speed stat (e.g. ×1.1). | **Build this one.** |
| **Strength** | Temporarily multiplies the attack stat. | Design known, not built. |
| **Defense** | Player takes a percentage less damage from enemy attacks — more resistance. | Design known, not built. |
| Health-related | Not thought through yet. | Placeholder. |
| Others | TBD. | Placeholder. |

**Stacking with existing gear is multiplicative and combines.** A speed buff does *not*
replace or override the speed bonus from equipped boots (e.g. the crocs) — the two multiply
together on top of each other. Same principle for any other stat that already has a gear
multiplier.

**Strength applies only where the player's attack stat is actually used.** That means melee
weapons — knife, bat, and similar. It does **not** apply to bullets or explosives, because
those don't derive their damage from the player's attack stat.

### UI

The active buff must render as **a small power-up icon with a cooldown/countdown timer**, in
**two places**:
- the player stat HUD
- the player tab of the inventory UI

### Timing

**When the game loop pauses, the buff timer must pause too.** A buff must not tick down while
the game is paused.

### Persistence

The buff is **persisted in the game store**, storing only the minimal values:
- the buff (or item) **id**
- the **start timestamp**

Remaining time is **calculated from that start timestamp**, not stored as a countdown. This
makes cleanup trivial: on load, only activate buffs that still have remaining time, and drop
the rest. Leftover/expired buffs can never accumulate.

Effect: if the player exits the game, or leaves a room and reloads it, an in-flight buff stays
alive and keeps counting down correctly.

---

## Implementation pointers

*High-level on purpose — exact call sites may shift if the codebase is refactored first.*

### 1. The stat plumbing already exists — this is the key finding

The store already has exactly the abstraction this feature needs:

- `StatMultiplier` in `entities/ItemRegistry.ts` — an enum of the stats an item can scale
  (`SPEED`, `HEALTH`, `ATTACK`), whose values *are* the metadata field names.
- `NEUTRAL_MULTIPLIER` (= 1) with a documented "absent means 1" rule, so no call site restates
  it.
- `getArmorMultiplier(stat)` — the single place worn-gear multipliers are resolved.
- `getPlayerSpeed()` and the player-damage getter, both of which are already
  `BASE * getArmorMultiplier(...)`.

So the whole "multiplicative stacking with crocs" requirement falls out for free: add a
**parallel buff multiplier resolver** and multiply it in beside the armor one.

```
getPlayerSpeed() = PLAYER_STATS.speed
                 * getArmorMultiplier(StatMultiplier.SPEED)
                 * getBuffMultiplier(StatMultiplier.SPEED)   // <- new
```

Consequences worth being deliberate about:

- **Reuse `StatMultiplier`; do not introduce a second stat enum.** A buff scales the same named
  stats gear does, and the codebase convention is explicitly "always use enums, never a
  parallel set of literals."
- The buff multiplier resolver should mirror `getArmorMultiplier`'s contract exactly, including
  absent-means-`NEUTRAL_MULTIPLIER`, so the two read identically.
- Since `getPlayerSpeed` and the damage getter are already the only readers, **speed and
  strength are both one-line changes** once the resolver exists. That's the extensibility the
  author is asking for — write the resolver generically over `StatMultiplier` even though only
  SPEED ships in iteration 1, and comment that STRENGTH is a one-line addition at the damage
  getter.
- **Strength gets the melee-only rule for free.** The player-damage getter resolves the
  equipped item's `attackStat`; bullets and explosives take their damage from the throwable and
  combat systems' own metadata reads instead, so applying the buff at the player-damage getter
  is *already* the correct, narrow insertion point. Comment this — it looks like an oversight
  otherwise.
- **Defense has a different home:** damage *to* the player flows through the enemy system's
  single `damagePlayer` choke point, and there's already a `damageReduction` metadata field on
  armor. A defense buff composes with that, not with `StatMultiplier`. Note it in a comment
  where the resolver lives so the next implementer doesn't try to force it into the multiplier
  enum.

### 2. Metadata shape

`ItemMetadata` in `entities/ItemRegistry.ts` has **no index signature, deliberately** — a new
item property must be declared on the interface first. That's the intended friction and it's
where the buff's data shape belongs.

Note the existing naming convention in that file: `_`-prefixed keys are hidden from the
inventory stat panel, unprefixed keys are displayed. Pick deliberately — a buff duration is
probably worth *showing* the player, and the inventory panel already has special handling
around raw `speedMultiplier` display (see the comment near the equip-stat rendering) that you
should check so a consumable's buff doesn't render as though it were a permanent worn bonus.

Keep the descriptor shaped so more buff kinds are additive — a buff id/kind plus the
`StatMultiplier` it targets, its multiplier, and its duration in seconds.

### 3. Consolidate the consume path FIRST

This is the one required preparatory refactor. The consume logic is currently **duplicated**:

- `ui/HudSlotBar.ts` (~line 305, `tryConsume`)
- `ui/InventoryMenu.ts` (~line 536)

Both independently read `healAmount` and call `modifyHealth`. Adding buff application to two
places is how they drift, and the author will hit it immediately because power-ups are usable
from both surfaces.

Collapse into one function that owns **all** consumable effects — heal, buff, and whatever
comes later — and call it from both. Both surfaces should keep only "which item, did it get
claimed."

Also note the existing interaction-priority chain resolved in `HudSlotBar`
(loot pickup → tame dog → build mode → consume). A power-up is a plain consume, so it slots in
at the existing consume step and needs **no change to that order**.

### 4. The buff module

Model it on `systems/PlayerCamouflage.ts`. That's already a timed player-status module with
`has…()` / `get…Remaining()` / `update(dt)` / `reset()`, ticked from the game loop in
`index.ts` — the right precedent, and worth reading before writing anything.

Differences for buffs:
- multiple can be active at once, so it holds a collection rather than one timer
- it's persisted, so the store is the source of truth (see §5)

### 5. Persistence and the pause requirement — read this together

These two requirements are in tension and it's the main design trap in this feature.

"Store a start timestamp and derive remaining from wall-clock" and "the timer must stop while
paused" **cannot both be satisfied by a raw wall-clock timestamp** — the wall clock keeps
running while the game is paused, so a player who pauses for five minutes loses five minutes of
buff.

Resolve it by making the persisted "timestamp" an **accumulated in-game elapsed-time clock**,
not `Date.now()`:

- Keep a monotonically increasing total-play-time value that advances by `dt` **only when the
  game loop is actually ticking** (so it naturally freezes on pause, and you get the
  pause-stops-the-timer requirement for free with no special-casing).
- Persist that clock in the store.
- A buff stores its start value on that clock. `remaining = duration - (now - start)`.
- On load, activate only buffs with `remaining > 0` and drop the rest — exactly the cleanup
  property the author wants, unchanged.

This also survives the room-reload case, because the clock and the buff records are both in the
store and neither is reset by a map transition.

**Decide explicitly whether the clock advances while a menu overlay is open** (inventory, map)
versus a hard pause, and comment the decision — the answer isn't obvious and someone will
change it by accident otherwise.

Store contract rules that all apply here:
- Add a self-defaulting field to the default-state block; there is deliberately **no migrate
  function and no persist version**, so an additive `activeBuffs: []` plus the clock is all
  that's needed.
- **Mutate only through actions on the store**, never by setting from outside.
- **Reset both new fields in `clearSave()`**, or an active buff survives a "new game."
- Don't write default values into the save.
- Persist buff records on change (consume, expiry), not every frame — the store is backed by
  IndexedDB.

**Never write a buffed value into the store or mutate `PLAYER_STATS`.** The store holds *base*
state and buffs are a modifier applied on read; the existing getters already establish this
pattern. If a buffed number gets persisted, a save/load bakes it in permanently and there's no
migration path to undo it.

### 6. UI

Two surfaces, both in `ui/`:
- **`StatHud.ts`** — the player stat HUD.
- **`InventoryMenu.ts`** — the player tab.

Build one shared buff-icon-with-timer renderer and use it in both rather than drawing it twice;
that's the same duplication trap as §3. Take colors from `var(--ui-*)` / `UI_THEME` and
structure from the shared component classes — `.ui-meter` + `.ui-meter__fill` (set `--value` to
a percentage) is the existing recessed-track component for a countdown, and `.ui-icon-box`
(+ `--small`) for the icon frame. Don't hand-roll new CSS; if a style is needed twice, promote
it to `ui-styles.ts`.

Both surfaces should **read remaining time from the buff module each frame** rather than hold
their own countdown, per the "systems read the store rather than caching copies" convention.

### 7. Assets

Each power-up item needs the standard 16×16 PNG + sibling JSON pair in the items sprite folder
(auto-discovered, no manifest to update). The HUD icon can reuse the item's own atlas frame
rather than needing separate art.

---

## Extensibility checklist for iteration 1

Ship SPEED, but leave these in place so the rest are drop-in:

- [ ] Buff resolver written **generically over `StatMultiplier`**, not hard-coded to speed.
- [ ] Comment at the player-damage getter: "STRENGTH buff goes here — one line, and it
      correctly excludes bullets/explosives because those don't read the player attack stat."
- [ ] Comment at `damagePlayer`: "DEFENSE buff goes here, composing with armor
      `damageReduction` — it is not a `StatMultiplier`."
- [ ] Comment at the buff metadata interface noting health-related buffs are unspecified.
- [ ] Consume path unified (§3) so future effect kinds are added once.
- [ ] Buff icon renderer shared between the two UI surfaces.
- [ ] The in-game clock (§5) is generic play-time, not speed-buff-specific.
