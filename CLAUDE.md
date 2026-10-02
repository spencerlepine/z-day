# Z-Day — Game Developer Guide

## Overview

2D top-down zombie survival RPG running entirely in the browser. Single-player, no backend.

**Stack:** Vite · PixiJS (rendering) · Howler.js (audio) · Zustand vanilla (state)
**Dev server:** `npm run dev` · **Build:** `npm run build` · **Tests:** `npm test`

**Dead code fails the build.** `npm run build` runs `tsc` before vite, and `tsconfig.json`
sets `noUnusedLocals` + `noUnusedParameters` — so an unused import, local, or private field
is a build error, not something that quietly accumulates. If a parameter is deliberately
unused (interface conformance, or a dependency kept for a documented future use), prefix it
with `_`. There is no such escape hatch for fields: an unread private field must be deleted.

---

## Where Things Live

Start here. Almost every "where do I change X?" question is answered by this table.

| I want to change… | File |
|---|---|
| Anything that survives a reload (health, inventory, position, world state, tamed dogs) | `src/state/gameStore.ts` |
| Item definitions, stats, rarity, ammo, weapons | `src/entities/items/ItemRegistry.ts` |
| Enemy types, stats, sounds, loot tables, spawn weights | `src/entities/actors/EnemyTypes.ts` |
| Enemy attacks (melee, ground smash) — what a boss *does* | `src/entities/actors/EnemyAbilities.ts` |
| Boss stats, abilities, auto-heal, battle music, health-bar size (`BossDef`) | `src/entities/actors/EnemyTypes.ts` |
| Which map a boss stands on, and where | `tools/map-generation/generate-maps.mjs` (`CONFIG.bosses`) |
| Player speed / damage / health / hitbox / roll / attack timing | `src/entities/actors/PlayerConfig.ts` |
| Dog stats, breeds, AI timings, tamed-dog cap | `src/entities/actors/DogTypes.ts` |
| Destructible & interactable world objects (crates, doors, signs) | `src/entities/world/InteractableRegistry.ts` |
| Shared entity state (position, hitbox, health, AI fields) | `src/entities/Entity.ts` |
| Stamina: pool size, regen, exhaustion, sprint cost | `src/entities/traits/Stamina.ts` (mechanics) + each type's own config block |
| Death animations: which sheet an entity dies with, the explosion threshold | `src/entities/DeathAnimation.ts` + that type's `deathAnimations` |
| Power-up buffs: what each one does, slot count | `src/entities/traits/Buffs.ts` (`BUFF_DEFS`, `MAX_ACTIVE_BUFFS`) |
| Which item grants which buff, and for how long | that item's `_buff` metadata in `src/entities/items/ItemRegistry.ts` |
| What an enemy spawns carrying and can drink | `EnemyTypeDef.inventory` in `src/entities/actors/EnemyTypes.ts` |
| Collision, line-of-sight, "what is solid here" | `src/components/CollisionWorld.ts` |
| Key bindings and the `Action` enum | `src/components/Input.ts` |
| Globals: tile size, zoom, camera, debug overlay, lighting toggle, health-bar colors | `src/constants.ts` |
| Day/night colours, cycle length, vignette, per-area ambient, rain density | `src/entities/world/LightingConfig.ts` |
| The lighting quads themselves, and the weather switch | `src/systems/render/LightingSystem.ts` |
| UI colors / shared CSS component classes | `src/ui/styles/SharedStyles.ts` |
| Which menu or overlay is showing | `src/ui/ScreenManager.ts` |
| The gap between the screen edge and every HUD element | `src/ui/SafeArea.ts` (`SCREEN_EDGE_INSET_U`) |
| UI text and HUD size / scale — the stepped UI scale, type scale, control sizes | `src/ui/styles/SharedStyles.ts` (`UI_SCALE_MULTIPLIER` — the one global size knob — `UI_TYPE`, `UI_SIZE`, `uiPx`) |
| Slot / inventory cell size (shared by the slot bar, inventory, chest, key hints) | `src/ui/components/SlotCell.ts` (`SLOT_ART_U`, `SLOT_CELL_U`) |
| Minimap HUD: viewport size, radar range, markers, blip size | `src/ui/huds/MinimapHUD.ts` (`MINIMAP_VIEWPORT_TILES`, `MINIMAP_RADAR_RANGE_TILES`) |
| Which entities the minimap's radar shows and when it re-samples | `src/ui/components/RadarSampler.ts` |
| The bezel around the minimap and the full-screen map | `.ui-map-frame` / `MapFrameSize` in `src/ui/styles/SharedStyles.ts` |
| Wiring — every system is constructed and the game loop lives here | `src/index.ts` |

**Layering convention:**
`entities/` = data & tuning (registries, stat blocks, plain runtime classes — no PixiJS
systems). `systems/` = behavior that runs per frame and owns PixiJS display objects.
`components/` = reusable engine primitives (`Camera`, `Input`, `Physics`, `CollisionWorld`,
`Pathfinding`). `ui/` = DOM-based menus and HUD. `state/` = the persisted store.

Tuning numbers belong beside the thing they tune (`entities/`), not in `constants.ts` —
that file is only for values genuinely shared across domains.

### Inside `entities/`

**Grouped by role, with the same folder vocabulary as `systems/`** — so `entities/actors/` is the
data behind `systems/actors/`, and `entities/items/` the data behind `systems/gameplay/`.

```
entities/
  Entity.ts        the base class; composes the traits below
  Direction.ts     facing enum + helpers — a pure leaf, imports nothing
  EntitySounds.ts  the sound-set shape shared by the player and every enemy — also a leaf
  traits/          orthogonal capabilities an entity may or may not have
                   Stamina.ts Buffs.ts Debuffs.ts DamageType.ts StatMultiplier.ts
  actors/          one runtime class + its tuning block, paired
                   Player.ts PlayerConfig.ts · Enemy.ts EnemyTypes.ts EnemyAbilities.ts
                   Dog.ts DogTypes.ts · Rodent.ts RodentTypes.ts
  items/           ItemId.ts Rarity.ts ItemRegistry.ts GroundItem.ts
  world/           InteractableRegistry.ts StoryScenes.ts LightingConfig.ts LightMap.ts
```

- **`traits/` is the `Entity`-composition layer**, and its members are exactly the things that
  hang off `Entity` rather than deriving from it — see Stamina and Power-Up Buffs below for why
  that orthogonality is load-bearing. `Buffs` and `Debuffs` import `Entity` back, but **`import
  type` only**, so there is no runtime cycle.
- **`actors/` ↔ `items/` is the one bidirectional pair, and it is down to a single upward edge:**
  `ItemRegistry` → `ENEMY_TYPES` / `EnemyType`, which `resolveLoot` and `_camouflageFrom`
  genuinely need. Don't add a second.
- **`ItemId.ts`, `Rarity.ts`, `Direction.ts` and `EntitySounds.ts` are deliberate leaves that
  import nothing.** Each exists because a shared *name* was originally declared inside whichever
  registry happened to need it first, which forced unrelated registries to import each other.
  When a new enum is needed by two domains, give it a leaf module rather than picking a host —
  and re-export it from the old site so call sites don't churn.

### Inside `systems/`

**The 36 systems are grouped by *role*, and the folders form a dependency ladder.** The
tempting split — `player/`, `enemy/`, `dog/` — is the wrong axis: the player, the enemies and
the dog all act on each other, so entity folders would import each other in both directions
(`PlayerSystem` → `EnemySystem` while `EnemySystem` → `PlayerCamouflage`). Role folders flow
almost entirely one way instead.

```
systems/
  actors/     the per-frame agents and their AI
              PlayerSystem PlayerBuffs PlayerCamouflage EnemySystem DogSystem
              RodentSystem AiShared DogTargetMarker
  gameplay/   what actors do to the world and each other
              CombatSystem ThrowableSystem PlacingSystem ItemSystem
              ItemConsumption InteractableSystem
  world/      the map and what is solid or visible in it
              MapSystem TilesetSystem TransitionSystem TileCullingSystem ObjectCulling
  feedback/   telling the player something happened — never a game rule
              EffectSystem BloodSystem DustSystem DamageNumberSystem HitStop
              KillShotIndicator CrosshairIndicator AlertIcon BarRenderer WorldTooltipSystem
  render/     engine plumbing every visual thing sits on
              RenderSystem ViewportSystem AnimationSystem SpriteAtlas LightingSystem
  audio/      SoundSystem MusicSystem
```

**`world/`, `render/` and `audio/` import nothing from any sibling — they are leaves, and must
stay that way.** `feedback/` may reach down into `render/` only. `actors/` and `gameplay/` sit
on top and may use anything below them.

**`actors/` ↔ `gameplay/` is the one bidirectional pair, and that is inherent** — combat *is*
actors acting on each other through items, so no ordering of those two folders removes it.
Downward (`gameplay/` → `actors/`) is normal and expected. Upward is not, and there are only
three such imports; keep it that way rather than adding a fourth:

| Upward import | Kind |
|---|---|
| `EnemySystem` → `ThrowableSystem` | genuine — enemies lob grenades |
| `EnemySystem` → `type ItemSystem` | type-only, so no runtime edge |
| `DogSystem` → `INTERACT_RADIUS` from `InteractableSystem` | a bare constant; it wants to live in `constants.ts` |

Verify the ladder before committing a new system:

```bash
cd src/systems && grep -rn "from '\.\./" world render audio   # leaves: must print nothing
cd src/systems && grep -rn "from '\.\./gameplay/" actors      # should stay at the 3 above
```

---

## Entities

Every positioned, drawable thing derives from `Entity` (`src/entities/Entity.ts`):

```
Entity                  position, hitbox, centerX/Y, bounds, facing, sprite, debug overlays, stamina
 ├─ CombatEntity        health, takeDamage, hit flash, health bar
 │   ├─ Enemy           (+ AiActor mixin)
 │   ├─ Dog             (+ AiActor mixin) — hurt only by blasts and burning ground
 │   └─ Player          position & health proxied to gameStore
```

- **`AiActor` is a mixin, not a base class.** Pathing state is orthogonal to being
  damageable — the enemy and the dog need both, the player needs health without pathing.
  Applied as `AiActor(CombatEntity)`.
- **`Entity.x` / `.y` are accessors, not fields.** That's load-bearing: `Player` overrides
  them to read/write `gameStore`, so the store stays the single source of truth for the one
  entity that gets persisted. Don't convert them to plain fields.
- **`player` (`src/entities/actors/Player.ts`) is a module singleton** and a thin façade over the
  store — it caches nothing. Use `player.centerX` / `player.bounds` rather than recomputing
  from `playerPosition` and `PLAYER_STATS`. In a per-frame loop, hoist it into a local so the
  store read happens once.
- **The dog is a `CombatEntity`, but only area hazards can hurt it.** Blasts and burning ground
  reach it through `DogSystem.damageDog`; the player's guns and melee never do, and enemies
  ignore it. See The Companion Dog below.

---

## Stamina

**One exertion economy, shared by the player, enemies, and the dog.** `StaminaPool`
(`src/entities/traits/Stamina.ts`) is a pool that drains under effort, refills after a delay, and
reports `isExhausted` for a beat if it's run to empty. It hangs off **`Entity`**, not
`CombatEntity` — being winded and being damageable are independent, the same orthogonality
that makes `AiActor` a mixin.

- **`entity.stamina` is `null` unless the type declares a config block.** That's what keeps
  every stamina check inert for a shambler: no block, no pool, no behaviour change. Adding
  stamina to a type is a data edit (`EnemyTypeDef.stamina`, `DogTypeDef.stamina`,
  `PLAYER_STAMINA`), never a code edit.
- **The pool is absolute points, not a 0..1 fraction.** `max` is per type, so a cost of `30`
  means the same effort to a boss with 200 and a sprinter with 100. `fraction` is the 0..1
  view the HUD bars read — the player's stat card already renders it.
- **Movement is the baseline drain, and attacking is free.** Walking, chasing, sprinting and
  dashing cost stamina; a melee swing and a thrown grenade cost nothing. Only a heavy one-off
  (the Brute's slam) prices itself, via `staminaCost`. So stamina is a movement economy plus a
  signature-attack budget — never a tax on fighting back.
- **Three ways to spend, and the distinctions are load-bearing.** `upkeep` is ordinary movement:
  it holds off the refill but **can never trigger the breather**, because being staggered by
  walking is absurd and an entity that must keep moving would stagger forever. `drain` is
  deliberate continuous effort (a sprint frame): takes what it can, clamps at empty, and does
  stagger. `trySpend` is all-or-nothing (a dash, a slam): refuses unless the whole cost is
  affordable, so an attack can't commit at 10% and finish at zero.
- **A spend against an empty pool is a no-op, deliberately.** It takes nothing, so it neither
  re-triggers the breather nor holds off the refill. Without that, movement continuing at zero
  would reset the regen delay every frame and nothing could ever recover — a permanent stagger
  loop. That one rule is what makes it safe for movement to drain at all.
- **One breather per genuine recovery.** A pool spent as fast as it refills sits at a sliver
  above zero, and without a latch every sliver emptied would be a fresh stagger — a permanent
  stutter. `exhaustArmed` re-arms only once the pool passes `EXHAUST_REARM_FRACTION` of max, so
  an owner who keeps moving on empty simply can't sprint, rather than convulsing.
- **`update(dt)` runs before the frame's spends**, not after — the regen delay a spend leaves
  behind is what stops the pool refilling mid-effort. Its `holdExhaustion` argument defers the
  breather while an action is still in flight (a dash mid-air, an enemy mid-swing), so
  something already paid for always lands before its owner doubles over.
- **`StaminaPool` decides nothing about behaviour.** What exhaustion *does* belongs to the
  owning system, and each one is different: the player is rooted in place (input discarded
  wholesale), an enemy stands and pants (one conditional wrapping the state-machine switch,
  with its state left untouched so it resumes), the dog stops for a shorter beat. Same division
  `AiShared` keeps.
- **Sustained effort is what actually exhausts; discrete costs merely ration.** A sprint drains
  to zero and triggers the stagger. An ability cost can't overdraw — `canUseAbility` gates on
  affordability — so it drops out of `selectAbility` and the type falls back to a cheaper
  attack. That fallback *is* the buffer between a boss's heavy attacks; leave one attack
  unpriced (the Brute's swing) or a type can end up with nothing it can afford.

Who has a pool today, and what spends it:

| Entity | Spends on | Where it's tuned |
|---|---|---|
| Player | sprinting, dash — **walking is free** | `PLAYER_STAMINA` / `PLAYER_SPRINT` / `PLAYER_DASH_STAMINA_COST` in `PlayerConfig.ts` |
| Sprinter zombie | chase sprint | its `stamina` + `sprint` blocks in `EnemyTypes.ts` |
| Brute (boss) | the ground slam only — its fireball and swing are free | `stamina` block + `staminaCost` on the slam |
| Stray dog | chase sprint | its `stamina` + `sprint` blocks in `DogTypes.ts` |

Only *committed* movement pays: an NPC's chase. Wandering and fleeing are free, or a zombie
would spend its idle life winded. Set `movementDrainPerSecond: 0` (or omit it) for something
that must not be priced out of moving — the Brute does, so a minutes-long fight can't pin its
pool at empty and retire the slam after the first one, and **the player does too, so the bar
can never take walking away**. The player's `upkeep` call in `PlayerSystem` remains, inert, so
re-pricing travel stays a one-line data edit.

**Nothing about stamina is persisted.** It's transient by design — every pool starts full on
load, and it must not be added to `gameStore`'s persisted fields.

---

## Power-Up Buffs

**A buff is a timed multiplier granted by consuming an item, and every part of it is data.**
`BuffType` + a `BuffDef` in `src/entities/traits/Buffs.ts` says what an effect *does*; an item's
`_buff` metadata says which effect it grants and for how many seconds. Nothing switches on
`BuffType` anywhere in the codebase.

- **`entity.buffs` hangs off `Entity`, like `stamina`** — so enemies get buffs for free. It is
  always present (an empty `BuffSet`), because being buffable needs no per-type opt-in. The
  player's is the `playerBuffs` module singleton, which is what lets `gameStore`'s stat getters
  resolve it without importing `Player` (that would close a cycle) — the same shape
  `PlayerCamouflage` uses.
- **Effects are resolved on read and composed multiplicatively with gear.** `getPlayerSpeed` and
  `getEquippedDamage` each multiply in one buff term beside the armor one, so a speed buff stacks
  on the crocs rather than replacing them. **Never persist a buffed value or mutate
  `PLAYER_STATS`** — a save would bake it in with no way back.
- **Stamina is scaled, not rewritten.** `StaminaConfig` is one shared object per entity type, so
  a stimulant can't edit it. `StaminaPool.setModifiers` applies a ceiling multiplier and a cost
  multiplier instead, and `pool.max` is a derived getter. Adding a buff to a type is never a
  `PlayerConfig` edit.
- **Four slots, and contention resolves in one order** (`BuffSet.apply`): refill a buff of the
  same type → fill a free slot → replace the one with the least time left. Display is sorted by
  time remaining ascending, which is the single rule behind "leftmost is about to expire, newest
  appears on the right".
- **Timers are `dt`-driven, not wall-clock.** `updatePlayerBuffs` is called only from
  `PlayerSystem.update`, which runs only in live gameplay — so pausing, opening the inventory, a
  room transition and build mode all freeze the countdown with no pause flag reaching the buff
  code. A `Date.now()` deadline could not do this.
- **The player's buffs persist; an enemy's don't.** `gameStore.activeBuffs` is written on
  structural change only (apply/refresh/expire — `BuffSet.revision`), never per frame, because the
  store is IndexedDB. Each record carries its own `elapsed`, so `hydratePlayerBuffs` resumes a
  buff mid-flight and drops anything already finished.
- **One consume path.** `consumeInventoryItem` (`src/systems/gameplay/ItemConsumption.ts`) owns *every*
  effect of eating something — heal, buff, and whatever comes next — and both surfaces (the HUD
  slot bar and the inventory grid) call it. They decide only which item and whether they claimed
  the press. Adding a fifth effect kind is one block there, not two.
- **One icon renderer.** `src/ui/components/BuffIcons.ts` + the `.ui-buff*` / `.ui-status-row` classes
  in `SharedStyles.ts` are used by both the stat card (`StatHUD`, which diffs cells per frame) and the
  inventory player tab (`statusRowHtml`, a static row — correct, since the loop is frozen while it's
  open). The health / food / stamina meters beside them are shared the same way:
  `src/ui/components/StatMeter.ts` + `.ui-stat-meter*`, so the inventory tab is the HUD card enlarged.
- **The cell is CSS; the PNG is only the art.** A chamfered square whose border and fill come from
  the def's `theme` (`src/entities/traits/StatusIconTheme.ts`), with the timer as that fill
  draining from the top. The icon sheets in `hud/` are the art alone on transparency, so restyling
  every cell is one CSS edit and recoloring an effect is one field — never paint a border or a
  background into an icon PNG. The reference sheets showing each icon on its intended square live
  in `.dev/assets/hud-icon-art/`.

**Enemies drink their own, and restocking is event-driven — not polled.** `EnemyTypeDef.inventory`
is what a type spawns carrying. `BuffSet.onExpired` notifies the owner when a buff lapses;
`createEnemy` wires that to set `enemy.restockPending` and roll a jittered delay
(`ENEMY_AI_CONFIG.itemUseDelay`), and `EnemySystem.updateItemUse` early-outs on that flag. So a
fully-buffed enemy does no work at all — nothing asks "am I still buffed?" per frame. One item per
attempt, so an enemy carrying two stimulants sips them a beat apart; the pass that finds nothing
usable clears the flag. The Brute carries poison tubes and Wingbull drinks, both unfarmable
(`droppable: false` / in no loot table).

Not yet built, and each has a comment at its insertion point: **STRENGTH** ships but only affects
melee (by construction — bullets and explosives don't read the player attack stat). **HEALTH** is
inert because `maxHealth` is stored rather than resolved on read, so it needs an explicit reclamp on
apply and on expiry. Armor's `damageReduction` and an all-types DEFENSE buff both belong at
`damagePlayer` beside the resistance term (below).

---

## Damage-Over-Time Afflictions (Debuffs)

**`Debuffs.ts` is the mirror of `Buffs.ts`, and its counter.** Where a buff is drunk and lasts 30s+,
an affliction is *inflicted* and lasts 1–3s, billing a little damage every `tickInterval`. The HUD
flashes it out instead of showing a draining timer.

**A cure is per-affliction and the exception, not the rule.** Nothing puts out a molotov and there is
deliberately no cleanse API. `BLEED` is the one exception — see Bleeding below.

| | Buffs | Debuffs |
|---|---|---|
| Source | consuming an item (`_buff`) | being hit by one (`_debuff`) |
| Effect | multipliers, resistances | damage every tick |
| HUD | status row, left; own-colored border, fill drains | status row, after the buffs; shared danger-red border, flashes out |

- **No cap, unlike the four buff slots, and none is needed.** `apply` refreshes an affliction of a
  type already running rather than adding a second, so the set is self-bounding at one record per
  `DebuffType` — you cannot be burning twice. A cap could only ever refuse a *different* kind of
  harm, which is the one thing that should always land. Types stack freely (burn + poison + shock),
  and the HUD draws them in a **fixed per-type order** (`sortDebuffsForDisplay`), not
  `active`'s least-remaining-first — a refreshing hazard would otherwise have two icons trading
  places every second. They sit *after* the buffs for the same reason: they come and go too often
  to sit in front of something long-lived.
- **`entity.debuffs` sits on `Entity` beside `buffs`**, so anything that can be hit can be afflicted
  — the molotov and the poison grenade needed no target-specific code. The player's is the
  `playerDebuffs` singleton, persisted; an enemy's is ephemeral and dies with it.
- **Resistance blocks an affliction outright** (`applyDebuff` is the single gate) while still only
  *reducing* direct damage. That asymmetry is deliberate: poison resistance means poison doesn't take
  hold, so a resistance buff is a real answer to an elemental weapon. A tube-drinking Brute takes the
  reduced blast of a poison grenade and none of the cloud.
- **Ticks are ordinary typed damage**, routed back through `damageEnemy` / `damagePlayer` by the
  owning system — so a burn tick gets the floating number, the blood and the kill path with its loot
  drop, and can't bypass anything. `DebuffSet` deliberately cannot damage anything itself.
- **Refresh, not restart, is what makes a lingering hazard work.** Every burn tick inside a molotov
  re-applies BURN, resetting its duration but *not* its tick cadence — so standing in fire keeps
  costing you and walking out is what starts the 2s clock. A proximity hazard needs no
  "am I still inside?" state of its own; that's the seam a future tear-gas cloud drops into.
- **Persisted so it can't be escaped.** `gameStore.activeDebuffs` mirrors `activeBuffs` (written on
  change only, resumed from saved progress), because pausing or refreshing must not be a cure.
- Ticked for the player in `PlayerSystem.update` (via `updatePlayerBuffs`) and per enemy in
  `EnemySystem.tickDebuffs` — the latter deliberately **ahead of the near-camera cull**, so walking
  away from something you set on fire doesn't put it out.

`DebuffType.SHOCK` has art and a def but nothing applies it — the electric side is one `_debuff` on
an item away.

### Bleeding

**A zombie's bite can open a wound, and a bandage is the only thing that closes it.** The affliction
is `DebuffType.BLEED` — 10 damage every 0.5s for 10s, so 200 damage against a base 100 HP. Those
numbers are deliberately lethal: bleeding is a demand to stop and use a bandage, not a tax you can
walk off.

| Concern | Where |
|---|---|
| The tick rate, damage and duration | `DEBUFF_DEFS[DebuffType.BLEED]` in `src/entities/traits/Debuffs.ts` |
| A type's chance of causing it | `EnemyTypeDef.biteCausesBleed` in `src/entities/actors/EnemyTypes.ts` |
| The roll, per landed melee hit | `EnemySystem.rollBleed`, called from the `MELEE` case only |
| Curing it | `_stopsBleeding` on an item → `stopPlayerBleeding()` from the consume path |

- **`biteCausesBleed` is optional and absent means never**, which is what keeps the feature off the
  update path of any type that doesn't want it. Shambler 0.15 → bloater 0.3 → sprinter 0.35 →
  revenant 0.4; **the Brute declares none**, because a 200-damage bleed on top of a ground smash in a
  minutes-long fight is a death sentence rather than a fight. Bleeding is a hazard of the horde.
- **Melee only, by construction** — the roll lives in the `MELEE` case of `executeAbility`, so a
  fireball or a lobbed grenade can't cause it whatever a type declares. A *bite* bleeds.
- **A second bite refreshes to a fresh 10s rather than stacking**, which is `DebuffSet.apply`'s
  existing rule and not bleed-specific. It is also why being surrounded is what makes it unsurvivable.
- **The cure is one named type, never a cleanse.** `DebuffSet.remove(type)` takes exactly the
  affliction being answered, and `_stopsBleeding` is a named flag rather than a `_curesDebuffs` list —
  gauze should not put out a fire. A second curable affliction gets its own field beside it.
- **It composes with the heal rather than replacing it.** The bandage and the med kit each heal *and*
  cure, in that order, because `applyConsumeEffects` applies every effect an item declares. Those two
  are the whole cure list, and `buffs.test.ts` pins it as a set — the risk isn't the list growing but
  something with no business closing a wound picking the flag up unnoticed.
- The HUD icon is the `debuff-bleed` frame of the shared `hud/debuff-icons.{png,json}`. Frames are
  looked up by name across every sheet, so moving one between sheets needs no code change.

---

## Damage Types & Resistance

**`DamageType` (`src/entities/traits/DamageType.ts`) is a leaf enum, and `PHYSICAL` is the default nothing
has to declare.** Every gun, blade, grenade, blast and burn is physical without an edit, which is
what made elemental damage purely additive: a new type is an entry there plus a resistance on some
buff, and no existing item, ability or damage call site changes.

| Concern | Where |
|---|---|
| An item's attacks deal type X | `_damageType` in its `ItemMetadata` |
| An enemy ability deals type X | `damageType` on the ability (`AbilityBase`) |
| Resisting type X | `BuffDef.resistances` — e.g. `{ [DamageType.POISON]: 0.7 }` |

- **Resistance is applied at the two damage choke points**, `EnemySystem.damageEnemy` and
  `damagePlayer`, and *before* the number is logged, flashed or subtracted — so the floating damage
  number reports what actually landed. `opts.damageType` is how a caller says what kind of hit it is.
- **A resistance is not a `StatMultiplier`.** That enum scales a stat the entity *has*; this scales
  damage arriving from elsewhere. Don't try to force one into the other.
- **Stacked resistances compound as fractions remaining**, never as a sum (0.7 and 0.5 leave 15%
  getting through), so immunity has to be a deliberate `1.0` rather than an accident of stacking.
- **A projectile carries its type.** `ThrowableEntity.damageType` is read from the throwing item's
  `_damageType` (or the ability's), so the blast and every burn tick hand it on. This is why the
  Poison Grenade is the frag grenade plus exactly one field.

The intended shape of a themed boss falls out of this with no per-boss code: give it poison attacks
*and* a poison tube in its `inventory`, and it is immune to its own element while the player is not.
The Brute already demonstrates the defensive half — a poison grenade lands at 30% on it and at full
damage on the player.

---

## Damage

**All damage to an enemy goes through `EnemySystem.damageEnemy(index, amount, opts)`.**
It owns the whole sequence: hit flash and health bar, floating damage number, hurt
vocalization, blood splat, optional aggro wake-up, and — on a kill — the despawn and the
loot drop. `killEnemy` is private precisely so this can't be bypassed.

That sequence used to be hand-written at six call sites, and one of them (barbwire) had
silently dropped the loot call. **A new attack only has to decide who it hits and how hard.**

`opts.alert` wakes an unaware enemy — set it for anything that can land from beyond the
enemy's awareness radius (gunfire, explosions, burning ground), not for melee.

Damage to the *player* goes through `EnemySystem.damagePlayer`, the counterpart, so a new
enemy ability can't ship without the feedback that makes a hit legible.

---

## Death Animations

**A dying entity plays a sprite-sheet animation, and the corpse is a detached sprite rather than
a dying entity.** That is the load-bearing decision: the alternative — holding the dead enemy in
`EnemySystem.enemies` in a `DYING` state — would mean every AI, targeting, collision, loot,
wave-count and line-of-sight path had to learn to skip it, and any one of them forgetting would
leave the player fighting a corpse. So `killEnemy` hands the entity's last position, facing and
depth to `DeathAnimationSystem` and then removes the entity outright: the hitbox is gone, the
loot has dropped, and what remains is purely a picture. Which is also why the system lives in
`feedback/` — it tells the player something happened, never a game rule.

| Concern | Where |
|---|---|
| The sheet convention, the two tiers, the shared placeholder | `src/entities/DeathAnimation.ts` |
| Which sheets an entity dies with | `Entity.deathAnimations` — set from `EnemyTypeDef.deathAnimations` / `PLAYER_DEATH_ANIMATIONS` |
| Grading a hit into a tier | `CombatEntity.recordDeathAnimationKind` (and `Player.takeDamage`, which must call it by hand) |
| Loading, spawning, ticking, teardown | `src/systems/feedback/DeathAnimationSystem.ts` |
| Where a corpse is spawned from | `EnemySystem.killEnemy` (enemies & bosses) · `handleDeath` in `src/index.ts` (player) |

- **Sheets follow the same three-row convention as every other character sheet** — one row per
  facing, `down` / `right` / `up`, with LEFT drawn as the `right` row mirrored (Direction.ts).
  Columns are the frames and the count comes from the atlas, so a 6-frame and a 9-frame death
  both work with no code change.
- **Two tiers, decided by the killing blow rather than by the weapon.** `DEFAULT` plays on any
  death; `EXPLOSION` plays when the last hit dealt at least `EXPLOSION_DEATH_DAMAGE_FRACTION`
  (70%) of **max** health. Measured against max, not remaining, so finishing a chipped-down boss
  with a pistol isn't an explosion. This keeps the tier out of the item and ability registries
  entirely — nothing declares itself "explosive".
- **The tier is overwritten per hit, not latched.** A devastating blow survived early must not
  make a later scratch explosive.
- **`deathAnimations` is opt-in on `Entity`**, beside `stamina` — `null` means the entity just
  vanishes, which is what keeps the dog and the rodents behaving as they always have. Every
  `Enemy` gets the placeholder from its constructor, so bosses are covered with no boss code.
- **It plays once, and `AnimationSystem` loops** — so the frame count is read from the atlas at
  load and elapsed *time* ends the sequence, not the frame index wrapping.
- **Corpses are anchored bottom-centre**, so a death sheet whose cells are a different size from
  the entity's walk sheet still lands on the same feet. That's why the left mirror is a bare
  `scale.x = -1` here rather than `applyDirectionalMirror`, which flips the anchor and only
  works for the top-left anchoring live entity sprites use.
- **Ticked in the death branch of the game loop too**, or the player's own death animation would
  freeze the instant the death screen appeared.

TODO-HUMAN: add sprite sheet — there is exactly one pair of death sheets today
(`characters/enemy/revenant/{death,explosion-death}.json`), shared by the player, every enemy and
every boss, and its three rows are the same left-facing strip. Per-type art is a one-line data
edit at that type's `deathAnimations`.

---

## Lighting & Weather

**Four blended quads, no GLSL and no render target** — a global day/night grade, a soft vignette,
per-area ambient (water cooler, paths lifted, rooms warm) and optional rain. Purely cosmetic:
nothing in gameplay reads the clock or the weather. Design notes and the approved mockups are in
`.dev/shaders-feature/`.

| Concern | Where |
|---|---|
| Every colour, the day curve, cycle length, rain tuning | `src/entities/world/LightingConfig.ts` |
| Map data → the two per-tile maps (flood fill, classify, blur) | `src/entities/world/LightMap.ts` |
| The quads, the clock, the rain pool | `src/systems/render/LightingSystem.ts` |
| Which tiles are barriers / water / path | `lightSourceFor` in `src/index.ts` — gid knowledge stays out of `entities/` |
| On / off | `lightingRuntime.setEnabled` in `src/constants.ts` — the only entry point |
| The persisted hour | `gameStore.timeOfDay` (0..1, 0 = midnight) |

- **The world-space pair sits on the stage, not in `worldContainer`**, with the camera mirrored by
  hand in `syncCameraTransform` — the same trick as `entityLayer`, and for the same reason: inside
  `worldContainer` it would darken the ground and leave every entity at full brightness.
- **It sits below `tooltipLayer`** (`LIGHTING_LAYER_Z` 500 vs 600). A proximity prompt is HUD text;
  a night tint over it costs legibility for no mood. The DOM HUD is outside Pixi entirely.
- **Nothing is rebuilt as time passes.** Both map textures are one texel per tile, built once per
  map in `setMap`; the hour is only tints and alphas. Call `clear()` + `setMap()` wherever a chunk
  is populated (boot, resume, door transition all do).
- **An indoor map swaps the screen tint rather than adding light.** A room is interior on every
  tile, so it multiplies by the lamp-lit `indoorTint` and the additive glow stays hidden. The glow
  exists for enclosed interiors on an *outdoor* map (none on today's maps — buildings are solid
  shells, so the flood fill finds nothing). Rain never shows indoors.
- **The clock is `dt`-driven and ticked only in live gameplay and the death branch**, so every
  menu, cutscene and transition freezes it. It is written to the store only on crossing one of
  `TIME_PERSIST_BUCKETS` (≈ every 30 s) — the store is IndexedDB. An outside write (new game, an
  imported save) is adopted on the next frame.
- **Off means nothing constructed** — no container, sprite or texture, and `setMap` skips the fill.
  Turning it on mid-session builds lazily and re-runs the last map. `lighting.test.ts` pins this.
- **Every texture is generated at runtime** (canvas or a typed array), never shipped as a PNG —
  `assetUsage.test.ts` would fail on an unreferenced file, and it keeps the cost in KB.
- `setWeather(Weather.RAIN)` exists but nothing calls it yet; the trigger is a later task.

---

## Collision

`CollisionWorld` (`src/components/CollisionWorld.ts`) is the single authority on what is
solid. `Physics` stays the pure AABB maths; `MapSystem` still owns static tile geometry.

- **Dynamic collider sources register once**, in `index.ts`
  (`collisionWorld.registerColliderProvider(...)`). Nothing hand-assembles collider lists
  any more — adding a new kind of world obstacle is one registration, not an edit at every
  collision call site.
- **`refresh()` is called once per frame** at the top of the game loop, before anything
  queries. `dynamicColliders` is a reused array valid only for the current frame — don't
  retain it.
- **One `hasLineOfSight`.** Pass `halfExtent` when the thing travelling has a body (a
  grenade flies as an 8×8 box, and a hairline ray threads past corners the box catches), and
  `includeDynamic` when it should stop on crates as well as walls.
- **Use `isBoxClear`, not a tile-solidity test, for spawn/placement.** Tilesets declare
  *sub-tile* colliders, so a tile that reads as open can have a neighbour's collider reaching
  a pixel into it — and landing 1px inside one wedges the entity permanently.
- **Water is solid to walking only.** The water tileset is flagged `liquid` in
  `tilesets.json`, and `MapSystem` derives a second grid — `getProjectileSolidGrid` — where
  liquid-only cells read as open. Anything that travels *over* the surface uses it: hitscan
  rays, `hasLineOfSight({ ignoreLiquid: true })`, and throwable flight. So a river blocks
  movement but not shooting, which is what makes a zombie standing in one shootable. A
  throwable that lands on water is deleted without exploding (`ThrowableSystem.land`).
- **Who blocks whom is one table: `ACTOR_BLOCKS[mover][other]` in
  `src/entities/actors/ActorCollision.ts`.** Each actor kind's bodies register once in `index.ts`
  (`registerBodyProvider`, the moving counterpart of the collider providers, refilled by
  `refresh()` into pooled buffers), and every mover reads the table through two calls:
  `bodiesFor(kind, box, buf, flags)` for the bodies it treats as **`HARD`** — passed to `resolve`
  as `extra`, so they wall it like geometry — and `separation(kind, box, out, flags)` for the
  **`SOFT`** ones, a push apart that the mover *adds to its own velocity before `resolve`*, so a
  push can never shove a body into a wall. Only the boss and the player are hard to each other;
  everything else is soft, so **bodies separate softly — a crowd slows you but can't pin you**,
  and a horde spreads out instead of stacking. The push is split by `ACTOR_MASS` (boss 8, player 3,
  dog 2, enemy 1): the player shoves shamblers aside and is shoved by the Brute. Rodents are a row
  and column of `NONE`. Two runtime exceptions, each in exactly one place: the roll passes
  *through* enemies (`MoverFlags.rolling`, applied in `bodyRuleFor`) while the boss still walls it,
  and the dead player has no body at all (the PLAYER provider writes nothing). Don't add a rule
  anywhere else — `resolve` still skips an `extra` box the mover already overlaps, so two bodies
  that spawn inside each other walk apart instead of wedging.
- The active chunk is set once per transition via `setActiveChunk`.

---

## Adding an Enemy Attack

Attacks are data. `EnemyTypeDef.abilities` is a list of `EnemyAbility`, each with its own
range, cooldown, windup, animation, and priority. Runtime cooldowns are keyed by ability
`id` in `Enemy.abilityCooldowns`, so **a type with four attacks needs no more entity state
than one with a single swing**.

A type that declares no `abilities` gets a melee ability synthesized from `stats.attack` /
`attackRadius` / `attackCooldown` — identical to the pre-ability behaviour, so existing
types need no change.

To add an attack:
1. Add a value to `AbilityKind` in `src/entities/actors/EnemyAbilities.ts`.
2. Add its options interface to the `EnemyAbility` union.
3. Add a `case` to `EnemySystem.executeAbility` — **the extension point**.

Then it's data on whichever types should have it:
```ts
abilities: [
  { kind: AbilityKind.MELEE, id: 'swing', damage: 20, rangeTiles: 1.5, cooldown: 1.0, windup: 0.25 },
  { kind: AbilityKind.GROUND_SMASH, id: 'smash', damage: 60, rangeTiles: 3, radiusTiles: 4,
    cooldown: 6, windup: 0.6, priority: 10 },
],
```
`selectAbility` picks the highest-priority ability in range and off cooldown, so a boss's
signature attack fires the moment it's ready and the filler melee covers the gaps. An enemy
closes to `maxAbilityRangeTiles`, not to melee range, so a longer-reaching attack is used
from where it actually reaches.

**Movement archetypes are separate from abilities.** `passive` shapes how a type
*approaches*; abilities are what it does once committed.

**But "holds at range" is ability data, not an archetype.** `holdAtRange: true` on an ability
stops the enemy closing once inside *that ability's* `rangeTiles` — it's how the bloater
stands off and lobs grenades, and it collapses automatically when the ability isn't usable
(no line of sight, out of charges) so a blocked thrower resumes closing. It replaced a
`rangedOnly` type flag that could disagree with the attack it existed to serve.

Four other options on `AbilityBase` exist because grenade throwing needed them, and each is
generic rather than a grenade special case:

| Option | Does |
|---|---|
| `cooldownJitter` | ± seconds re-rolled per use, so a group of one type doesn't attack in chorus |
| `maxUses` | Finite charges; the ability drops out of selection when spent, falling back to the type's other attacks |
| `holdAtRange` | The stand-off distance, above |
| `repositionAfterUse` | A short post-attack shuffle. **Applied by the chase logic, not `executeAbility`** — it's movement, not part of the strike |
| `staminaCost` | Points spent on use, from the type's pool. **Attacks are free by default** — price only a signature heavy one-off (the Brute's slam); melee and throws pay nothing. Unaffordable → drops out of selection, so keep at least one attack unpriced. See Stamina |

Two conditions can't be expressed as data, and live in `EnemySystem.canUseAbility`: remaining
charges (state on the enemy) and a throw's clearance (needs `CollisionWorld`). It's passed to
`selectAbility` as the `isUsable` gate, so a blocked ability is never committed to — the enemy
keeps chasing rather than entering ATTACK to whiff.

---

## Game State (`src/state/gameStore.ts`)

A **vanilla Zustand** store (not the React binding) wrapped in `persist`, saved to
**IndexedDB** under the key `rpg-game-state` via `src/state/indexedDBStorage.ts`.

```ts
import { gameStore } from '../state/gameStore';

const hp = gameStore.getState().health;        // read
gameStore.getState().modifyHealth(-10);        // mutate through an action
```

**Rules of the road:**

- **Systems read the store every frame rather than caching copies.** It's the single
  source of truth; a local mirror will drift.
- **Mutate only through the actions on the store**, never by `set`-ing from outside.
- **Rehydration is async.** `index.ts` awaits it before showing the title screen, so
  save detection is accurate. Don't read persisted state before that point.
- **There is no `migrate` function and no persist `version`.** This is deliberate —
  adding a field means giving it a default in `DEFAULT_GAME_STATE`, nothing more. Prefer
  additive, self-defaulting fields over reintroducing migrations.
- `clearSave()` is `set(freshDefaultState())`, so **declaring a new persisted field in
  `freshDefaultState` is also what resets it on "new game"** — no second edit. What it can't
  reach is *runtime* state mirroring a field (the `playerBuffs` set, the lighting clock), which
  must be cleared there by hand or re-read from the store.
- The `DEV_INITIAL_INVENTORY` / `DEV_INITIAL_EQUIPPED` block at the top of the file is
  what a fresh game starts with. Keep it within `BASE_INVENTORY_SLOTS`.
- **The inventory is a positional grid, not a list** (`InventoryGrid = (InventorySlot | null)[]`).
  Consuming or dropping the last of a stack leaves a `null` hole rather than closing the gap, so
  nothing slides under the cursor and two stacks of one item are independent. `addToInventory`
  fills the first hole before appending — a pickup and `sortInventory` are the only two things
  that compact. Anything iterating `inventory` must tolerate `null`.
- **`sortInventory` is the one deliberate exception to that rule**, and it closes *every* hole:
  the player asked for the rearrangement, so nothing is sliding unbidden. It orders by
  `ItemCategory` (`CATEGORY_SORT_ORDER`), then rarity descending (`RARITY_SORT_ORDER`), then
  quantity descending — one press from the inventory overlay's `W`, behind a `ConfirmModal`,
  and it touches nothing but the grid array (the slot bar and armor slots reference items by
  id, so a move can't invalidate them). There is deliberately no ordering customization.
- **Ground drops persist, and only two events write them.** `groundItems` mirrors the loot
  lying on each map (see `ItemSystem`): a spawn is batched into one `recordGroundItems` call
  per frame, and *that* write is also where every map's expired records are swept — a despawn
  writes nothing, because a record whose `spawnedAt` is older than `GROUND_ITEM_LIFETIME` is
  already inert and `spawnForChunk` skips it. A **pickup** writes back immediately
  (`removeGroundItem`), or a refresh would duplicate looted gear.
- **World mutations are stored sparsely per map id** (`mapObjectStates`,
  `mapObjectDurabilities`) keyed by the interactable's map-unique `id`. Anything absent
  is `INTACT` — so don't write default values into the save.

---

## Art Guidelines

- **Style:** Top-down 2D pixel art, 16×16 px base tile size
- **Format:** `.png` with transparent background
- **Character/enemy sheets:** multiple animation frames in a horizontal strip; paired with a `.json` atlas describing frame positions
- **Item sprites:** one PNG + one JSON per item (see below)

### Filename convention

**Every asset filename is lowercase with dashes — no spaces, no capitals, no underscores.**
The only exceptions are third-party attribution files (`002_CREDIT.txt`,
`002_LICENSE_CC-BY-3.0.txt` under `characters/rodent/`), left exactly as the pack shipped them.

**When a file is a grid of cells, its cell size leads: `WxH-<something>.png`.** So
`16x16-attack-sheet.png`, `32x32-smash-sheet.png`, `10x10-idle-sheet.png`, `16x16-grass.png`,
`64x64-rocks.png`. The number is the size of ONE cell, not of the image — which is what makes
it useful, since it's the value the atlas JSON has to agree with. One-off art that isn't a grid
(portraits, the logo, HUD frames, cutscene plates) carries no dimension prefix, because there
is no cell size to state.

A character animation sheet is therefore `WxH-<animation>-sheet.png`, optionally with a variant
suffix last (`16x16-attack-sheet-camo.png`). The sibling atlas is named for the animation alone
(`attack.json`), because that name is the key systems load it by.

### Sprite Architecture

Each item has its own dedicated `.png` and a sibling `.json` of the same basename (e.g. `bone.png` → `bone.json`).
At runtime, `SpriteAtlas` (`src/systems/render/SpriteAtlas.ts`) **auto-discovers** every JSON under `items/` via
Vite's `import.meta.glob`. Drop a new `<name>.png` + `<name>.json` pair into `items/` and it registers automatically — no manifest to maintain.

**`src/assets/sprites/` layout:**
```
characters/               — animated characters (per-animation JSON + strip PNGs)
  dog/{malinois,malinois-vest}/   rodent/{mouse,rat}/
  enemy/{bloater,revenant,shambler,sprinter,zombie-big}/
                            plus that enemy's dialog/stat-card portraits as loose PNGs
                            (`brute-profile-pic.png`, `brute-dialog-portrait.png`)
  player/                 — FLAT, and deliberately so: the player has ONE sprite set, whatever
                            armor is equipped. The animation sheets, `portrait.png` (dialog)
                            and `standing-portrait.png` (inventory figure) all sit here.
                            Armor used to swap both the sheets and the portrait via a per-suit
                            folder + an `_armorSpriteSheet` field; that meant redrawing every
                            animation for every suit, so it was removed. Armor still changes
                            stats, never pixels. If it should show again, layer an overlay over
                            this body rather than reintroducing replacement sheet sets.
effects/                  — blood, dust, explosion, fire animation sheets
tiles/
  ground/                 — terrain tileset PNGs + tilesets.json (the hand-authored registry)
  objects/                — everything that sits ON the ground, in TWO formats, and the
                            subfolders name which:
    static/                 • tile object sheets (walls, buildings): a grid of gids,
                              auto-discovered by TilesetSystem — they declare `objects`
    interactable/           • sprite atlases (containers, fences, signs): named frames,
                              auto-discovered by SpriteAtlas — they declare `frames`
                          Both globs still filter by SHAPE, not by folder, so the split is
                          navigational rather than load-bearing — and a sheet may be BOTH.
                          `static/building-and-door.json` declares `objects` AND `frames`,
                          because its door pixels are placed as a tile by the map generator
                          and drawn as an interactable sprite by InteractableRegistry. Such
                          a sheet needs pixel `w`/`h` on `size` alongside the tile-grid
                          `x`/`y`. It lives in `static/` because the tile grid is its
                          primary role; the shape filter finds its frames regardless.
items/                    — one .png + one .json per item, in a subfolder per ItemCategory:
                            projectile-weapons/ handheld-weapons/ throwables/ placeables/
                            consumables/ armor/ tools/ misc/
                          Folder names are kebab-case and loosely worded rather than literal
                          enum values — `projectile-weapons/` holds `ItemCategory.GUNS`, which
                          covers launchers and the rounds they fire as well as firearms.
                          Nesting is navigational only — SpriteAtlas keys sheets by basename,
                          so the folder never appears in a frame name and an item's `sprite`
                          field is unaffected by a move. Shared chrome that belongs to no one
                          item (the placeholder, rarity-outlines) stays at the top level.
                          The glob is spelled as two one-deep entries rather than `**` — see
                          the comment on SHEET_MODULES in SpriteAtlas.ts.
hud/                      — in-game overlay chrome: crosshair, buff/debuff icon sheets
                            (art only — the cell is CSS), and three small-icon sheets drawn
                            through the atlas — the stat card's meter icons (`stat-icons`),
                            the key-hint icons (`key-hint-icons`), the minimap markers
                            (`map-marker-icons`) — plus inventory slots, backpack icon,
                            loading spinner, UI background tile
branding/                 — title-screen background and logo (pre-gameplay identity, so
                            deliberately NOT in `hud/`)
cutscene/                 — story-scene background/foreground plates (`StoryScenes.ts`)
```

**Per-item JSON format** (e.g. `items/bone.json`):
```json
{
  "image": "/sprites/items/bone.png",
  "size": { "w": 16, "h": 16 },
  "frames": {
    "bone": { "x": 0, "y": 0, "w": 16, "h": 16 }
  }
}
```
The single frame name in `frames` is the atlas key referenced by the item's `sprite` field.

---

### Unused assets fail the build

`npm run build` is `tsc && npm run test && vite build`, so the whole test suite gates the
build. `src/__tests__/assetUsage.test.ts` walks `src/assets/` and fails on any file nothing
references, and on any rooted `/sprites/...`-style path pointing at a file that doesn't exist.

The test holds **no list** of assets or references — both are derived by scanning, and
references are followed transitively (source → asset JSON → the paths that JSON names), so
it needs no upkeep as art is added. Three shapes count as a reference: a literal path, a
template literal (`` `${folder}idle.json` `` → a wildcard, which is what covers the
per-animation sheets and `/maps/${id}.json`), and a **directory** literal — an
`EnemyTypeDef.sprite` of `'/sprites/characters/enemy/bloater/'` marks that whole folder used.
A frame declared in a sheet's JSON counts as used even if no code draws it yet.

So reference art, mockups, and screenshots belong in `.dev/assets/`, not `src/assets/` —
the latter holds exactly what ships. Comments are stripped before scanning, so a path in a
docblock is not a reference.

## Adding an Item

**1. Add the sprite**

Create `src/assets/sprites/items/<category>/my-item.png` (16×16, transparent background) and a
sibling `src/assets/sprites/items/<category>/my-item.json`, in the folder matching the
`ItemCategory` you'll give it in step 3:
```json
{
  "image": "/sprites/items/misc/my-item.png",
  "size": { "w": 16, "h": 16 },
  "frames": {
    "my-item": { "x": 0, "y": 0, "w": 16, "h": 16 }
  }
}
```
The frame name (e.g. `'my-item'`) is what the item definition references via its `sprite` field.

**2. Register the item ID**

Add an entry to the `ItemId` enum in `src/entities/items/ItemRegistry.ts`:
```ts
MY_ITEM = 'myItem',
```

**3. Add the item definition**

Add an `ItemDef` entry to the `ITEM_REGISTRY` map in the same file:
```ts
[ItemId.MY_ITEM]: {
  id: ItemId.MY_ITEM,
  name: 'My Item',
  description: 'What it does.',
  category: ItemCategory.MISC,
  sprite: 'my-item',
  droppable: true,
  consumable: false,
  stackable: true,
  maxStack: 10,
  metadata: { rarity: Rarity.COMMON },
},
```

The `sprite` field is the **atlas frame name** (not a file path).

`category` is **required** (`src/entities/items/ItemCategory.ts`) — it's the first key the
inventory sort orders by, and the enum's declaration order IS that order. Exactly one per item
even when several fit: a bone is `CONSUMABLE` despite its `attackStat`, and a round sorts into
the category of the weapon it feeds (9mm is `GUNS`) rather than an ammo bucket of its own. Put
the sprite in the matching `items/<category>/` folder.

Key `metadata` fields: `rarity`, `attackStat`, `attackCooldown`, `healAmount`, `ammoType`, `weaponType`, `fireSound`.

**One weapon, one rarity.** A weapon is a single `ItemId` with its strength hardcoded in the
registry, and its `_rarity` is a *label on that strength* — the harder it hits, the higher the tier,
and `RARITY_WEIGHTS` then makes it that much rarer a drop. Use the `makeWeapon` / `makeMelee`
helpers, which take the weapon's identity (art, ammo, sound) separately from its tuning.

There used to be four ids per weapon (`shotgun` / `shotgunRare` / `shotgunEpic` /
`shotgunLegendary`), and the eight families made 32 near-identical weapons nobody could hold in
their head — the slot bar, the loot pool and the dev inventory were all four times longer than the
game needed. **Don't reintroduce a per-tier variant**; the rarity test fails on any id ending in
`Rare` / `Epic` / `Legendary`.

**The tier ladder is `Common < Rare < Epic < Legendary`, and Legendary is the top tier** — the
rarest drop *and* the strongest gear. Three things must agree, and `src/__tests__/rarity.test.ts`
fails the build if they don't:

1. the `Rarity` enum's declaration order (`src/entities/items/Rarity.ts`),
2. `RARITY_WEIGHTS`, strictly **descending** in that order,
3. the `attackStat` **bands** of held weapons (guns and melee): every weapon of a tier must hit
   harder than every weapon of the tier below, so the bands never overlap. Throwables are exempt —
   a grenade's damage is priced against a finite supply, not against a gun.

This is worth the ceremony because the tiers had silently inverted: Epic outranked Legendary in the
enum, the weights and all eight weapon families, while the tier colors, the backpacks and every
other piece of gear ranked Legendary higher. A gold "Legendary" shotgun hit for 45 against a purple
"Epic" one's 65, and dropped 2.4× as often. Every number looked plausible on its own; only the
relationships were wrong.

Where the seven weapons sit today: pistol · baseball bat · knife (Common) → frying pan · axe (Rare)
→ M4A4 · shotgun (Epic) → Desert Eagle (Legendary).

---

## Adding an Enemy

**1. Add sprite sheets**

Create a folder `src/assets/sprites/characters/enemy/<name>/` with these files (matching the naming exactly):

```
16x16-all-animations-sheet.png
16x16-attack-sheet.png
16x16-idle-sheet.png
16x16-run-sheet.png
16x16-spawn-sheet.png
16x16-walk-sheet.png
attack.json
idle.json
run.json
spawn.json
```

**2. Register the enemy type**

In `src/entities/actors/EnemyTypes.ts`:

```ts
// 1. Add to the enum
export enum EnemyType {
  MY_ENEMY = 'my_enemy',
  // ...
}

// 2. Add a stat block to ENEMY_TYPES
[EnemyType.MY_ENEMY]: {
  sprite: '/sprites/characters/enemy/my-enemy/',
  attackSprite: '/sprites/characters/enemy/my-enemy/16x16-attack-sheet.png',
  sounds: {
    attackSound: '/sfx/NPC/beetle/bite-small.wav',
    hurtSound: '/sfx/NPC/slime/slime1.wav',
    deathSound: '/sfx/NPC/slime/slime4.wav',
    spawnSound: '/sfx/NPC/slime/slime5.wav',
    walkSound: null,
    idleSound: '/sfx/NPC/slime/slime2.wav',
    idleSoundInterval: [4, 8],
  },
  stats: {
    health: 80,
    attack: 10,
    speed: 1.0,
    attackRadius: 1.2,
    attackCooldown: 1.0,
    awarenessRadius: 5,
    hitboxW: 12,
    hitboxH: 14,
    hitboxOffsetX: 6,
    hitboxOffsetY: 9,
  },
  lootTable: [Rarity.COMMON, Rarity.RARE],
  maxDrops: 2,
},

// 3. Add to SPAWN_WEIGHTS (must sum to ~1.0 across all types)
{ type: EnemyType.MY_ENEMY, weight: 0.2 },
```

**Loot table** entries are either a `Rarity` tier (picks a random item of that rarity) or a literal `ItemId` string for a guaranteed drop.

---

## Bosses

A boss is **an enemy type with a `boss` block, not a subclass**. Everything that differs from an
ordinary enemy is a field, and every behavioural difference is a conditional in an update path
`EnemySystem` already runs — so the fight itself (abilities, pathing, damage, loot) is the
unmodified enemy code. `EnemyType.BRUTE` is the first one.

**Where the pieces live:**

| Concern | Where |
|---|---|
| Stats, abilities, loot, auto-heal rate, battle music, health-bar scale | `BossDef` + the type's entry in `src/entities/actors/EnemyTypes.ts` |
| Which map, which tile | `CONFIG.bosses` in `tools/map-generation/generate-maps.mjs` |
| Spawning, activation gate, auto-heal, music, defeat record | `src/systems/actors/EnemySystem.ts` |
| Defeated-forever flag, persisted health | `defeatedBosses` / `bossHealth` in `src/state/gameStore.ts` |
| Its health bar | the ordinary floating bar, widened by `BossDef.healthBarScale`, sat on the head (measured by `AnimationSystem.headroom`), with `BossDef.name` over it; up for the whole fight rather than on hit (`isHealthBarShown` in `EnemySystem`) |

**Key design points:**

- **At most one boss per map.** The music override and `EnemySystem.getBoss()` all
  assume a single occupant.
- **Placement must be authored in the generator, never in a map JSON.** The generator deletes and
  rewrites every generated map file, so a hand-typed `boss` field is lost on the next
  run. `CONFIG.bosses` gives an offset from the map's spawn point; the generator searches outward
  for a valid tile and `verify-maps.mjs` asserts the boss's box is clear of colliders.
- **Health authority is split, deliberately.** The store wins on spawn, the entity wins for the
  rest of the fight. That's what stops the player resetting the bar by walking out: `spawnBoss`
  seeds health from `gameStore.bossHealth`, not from `stats.health`. Writes go back on damage, on
  a coarse auto-heal interval (IndexedDB), and on leaving the map.
- **Regeneration is tied to the player being on the map, not to the boss being visible** — it is
  ticked ahead of the near-camera cull and continues while the boss is `DORMANT`. Backing off out
  of render range is not a safe place to heal from, for either side. Leaving the map destroys the
  entity, which is what makes health pause.
- **`EnemyState.DORMANT` is the activation gate.** A boss spawns on map entry but holds
  completely still — no movement, no attacks, not even its emergence — until it is inside the
  shared `AiShared.isNearCamera` window, so it never walks against unrendered geometry. Reuse
  that predicate rather than inventing a third notion of "nearby". `alertEnemy()` ignores DORMANT for
  the same reason.
- **The defeat record lives inside `damageEnemy`'s kill path**, next to the loot drop, so an
  attack added later cannot kill a boss without recording it. Don't add a second call site.
- **Battle music has one trigger and one idempotent starter.** The boss entering CHASE from any
  unaware state — `transition`'s `spotted` branch — whether it saw the player or was woken by a hit
  (`EnemySystem.alertEnemy` routes `damageEnemy`'s `opts.alert` through the same transition, so
  there is no second trigger on damage). It ends on death, on the player's death, and on leaving
  the map.
- **A boss's "unique AI" is mostly ability priorities.** The Brute closes while lobbing fireballs,
  slams the moment the smash is off cooldown, and swings in the gaps — that is three ability
  entries with three priorities, no new state machine. See Adding an Enemy Attack above.
- **Per-attack animations need `extraAnimations`.** An ability's `animation` names a set that
  must be loaded; declare it there or the attack silently falls back to the generic swing.

---

## The Companion Dog

A non-hostile NPC that hunts zombies on its own and, once tamed with a bone, follows the player
between rooms and across save/load. It's the only friendly entity, so it's worth knowing where its
pieces live before changing it.

**Files:**

| File | Role |
|---|---|
| `src/entities/actors/DogTypes.ts` | **All tuning.** Per-breed stats (`DOG_TYPES`), state-machine timings (`DOG_AI_CONFIG`), `MAX_TAMED_DOGS`, spawn knobs. No tuning numbers live anywhere else. |
| `src/entities/actors/Dog.ts` | Runtime instance + the `DogState` enum. |
| `src/systems/actors/DogSystem.ts` | Spawning, AI state machine, combat, and taming. |
| `src/systems/actors/DogTargetMarker.ts` | Cyan reticle over the enemy the dog is chewing on. |
| `src/systems/actors/AiShared.ts` | Route following, movement, flee search, jitter, stall detection, alert icon, directional animation, walk sounds, camera cull, weighted rolls, debug overlays — **all shared with `EnemySystem`**. |
| `src/systems/actors/AlertIcon.ts` | The `(!)` pop, **shared with `EnemySystem`**. |

**Key design points:**

- **The dog can die, but only to area hazards.** `DogSystem.damageDog` is the one entry point —
  hit flash, a pop-up health bar with no damage number, and on a kill the despawn plus, for a
  tamed dog, `gameStore.removeDog` so it is gone for good. Its only callers are
  `ThrowableSystem`'s blast and burn-tick sweeps (which also covers cook-offs and C4). The
  player's guns and melee deliberately can't hit it, and enemies ignore it entirely — wiring
  either up is a design decision, not a bug fix.
- **It regenerates quickly** (`health` / `healthRegenPerSecond` / `healthRegenDelay` in
  `DogTypes.ts`), ticked ahead of the near-camera cull. Dog health is not persisted: a tamed dog
  respawns at full health on every transition, which the regen makes moot.
- **`AiShared.ts` and `AlertIcon.ts` are shared with `EnemySystem`.** Changing them changes enemy
  behavior too. Add a parameter rather than special-casing one caller. Nothing in `AiShared`
  makes a behavioural decision — state machines stay in the owning system, which is what lets
  the two systems share mechanics while remaining opposites (the enemy hunts the player, the
  dog hunts the enemies).
- **Wild dogs are ephemeral; tamed dogs are persisted.** Wild ones are re-rolled on every chunk
  change and never saved. A tamed dog lives in `gameStore.dogs` as a `DogSave` (`id`, `attackStat`,
  `tameDate` only — never a position) and is respawned beside the player by
  `DogSystem.spawnForChunk`, the single choke point for populating a chunk. New room-transition
  paths get dog restoration for free by calling it.
- **The tamed-dog cap goes through one predicate.** `DogSystem.canTameAnotherDog()` is the only
  place `MAX_TAMED_DOGS` is compared outside the store's own `tameDog` guard. Don't add `=== 1` or
  `.length > 0` checks elsewhere. Raising the cap for a pack needs one other change: the single
  shared `DogTargetMarker` (see the `dogs[0]` line in `DogSystem.update`) would become one marker
  per dog. Everything else — persistence, spawning, following — already iterates.
- **Taming outranks eating.** A bone is `consumable`, so `SlotBarHUD.update` offers the use press to
  `tryTameNearbyDog()` before `tryConsume()`, or a press next to a dog would eat the bone. Loot
  pickup still outranks both.
- **Wild and tamed dogs are drawn from separate sprite sets, chosen by `dog.tamed`.** The two
  folders are `DogTypeDef.sprite` (plain Malinois) and `tamedSprite` (the vest) in `DogTypes.ts`;
  `DogSystem.animPrefix` picks the set every frame, so a restored tamed dog is in the vest from its
  first frame. Taming calls `animationSystem.reset(dog.id)`, because `play()` ignores a set change
  while the animation name stays the same.
- **A wandering dog walks; everything committed runs.** `DogSystem.step` takes the gait: the wander
  leg plays `walk`, while chase, flee and catching up to the owner play `run`. Each gait's cadence is
  scaled from its own authored speed (`walkSpeed`/`walkFrameDuration`, `runSpeed`/`runFrameDuration`
  in `DogStats`). The sheets come from `tools/sprite-generator` (`models/malinois*.model`).
- **The sprite sheets have no `left` row** — left is the `right` row mirrored via a `lookupDir` remap
  plus negative `sprite.scale.x`. Same trick the enemy sheets use.
- **Spawn positions must be AABB-tested, not just tile-tested.** See `CollisionWorld.isBoxClear`
  under Collision above — `getOpenTiles` only tests whole-tile solidity, which isn't enough.

---

## Adding an Interactable

**1. Add sprites to a sheet**

Paint the closed/open sprite pair onto the appropriate category sheet PNG in
`src/assets/sprites/tiles/objects/interactable/` (e.g. `grayscale-containers.png`), then add matching entries to that
sheet's sibling `.json` under `frames`, each with its pixel `x`/`y`/`w`/`h`:
```json
"my-crate-closed": { "x": 0,  "y": 0, "w": 16, "h": 16 },
"my-crate-open":   { "x": 16, "y": 0, "w": 16, "h": 16 }
```
Frame names follow the pattern `my-crate-closed` / `my-crate-open`.

**2. Register the type**

In `src/entities/world/InteractableRegistry.ts`:

```ts
// 1. Add to enum
export enum InteractableType {
  MY_CRATE = 'my_crate',
  // ...
}

// 2. Add definition to INTERACTABLE_DEFS
[InteractableType.MY_CRATE]: {
  type: InteractableType.MY_CRATE,
  durability: 50,
  minState: MapObjectState.DAMAGED,
  destroyedBehavior: DestroyedBehavior.PERSIST,
  interactAction: 'attack',
  lootTable: [
    { itemId: ItemId.BANDAGE, chance: 0.5, minQuantity: 1, maxQuantity: 2 },
  ],
  sprites: {
    [MapObjectState.INTACT]: 'my-crate-closed',
    [MapObjectState.DAMAGED]: 'my-crate-open',
  },
  fallbackColor: { intact: 0xffffff, damaged: 0xcccccc },
  tileHeight: 1,
  interactSound: '/sfx/interact/wood-break.wav',
},
```

Optional fields: `requiresInventory` (item ID the player must hold), `requiresKey` (key string matched on map instance).

**3. Place it on a map** — see Adding a Map below.

---

## Adding a Map

Maps live in `src/assets/maps/` as `.json` files. Both the overworld chunks and the indoor rooms
are **generated, not hand-authored** — edit `tools/map-generation/generate-maps.mjs` and
regenerate rather than editing `*_overworld.json` or `*_room.json` by hand, or your change is lost
on the next run (the generator deletes both patterns before writing).

**Naming convention: the id states the map's place in the world tree, so a plain listing of
`src/assets/maps/` sorts into that tree** instead of scattering every interior away from its chunk.
Each segment is a 1-based, zero-padded 3-digit index, and a child's id is its parent's number path
plus one more segment:

```
001_overworld          chunk 1
001-001_room           first interior off chunk 1
001-002_room           second interior off chunk 1
001-002-001_room       the back room behind that one
002_overworld          chunk 2
```

The three helpers that build these (`overworldMapId`, `childMapId`, `GENERATED_MAP_PATTERN`) sit
together at the top of `generate-maps.mjs` — because the depth is carried entirely by the id,
`childMapId` treats a chunk and a nested room identically.

**Minimal map template:**

```json
{
  "id": "002_overworld",
  "name": "East Fields",
  "globalPosistion": { "x": 40, "y": 30 },
  "width": 40,
  "height": 30,
  "tileSize": 16,
  "difficulty": "moderate",
  "indoor": false,
  "spawnX": 5,
  "spawnY": 5,
  "tilesets": ["grass", "dirt", "gravel", "water", "rocks", "wall", "wall-overhead"],
  "layers": [
    { "name": "ground-base",    "data": [ /* grass center tile in EVERY cell */ ] },
    { "name": "ground-overlay", "data": [ /* dirt/gravel/water, 0 = show grass */ ] },
    { "name": "ground-decor",   "data": [ /* cosmetics, no collision */ ] },
    { "name": "objects",        "data": [ /* non-destructible tile colliders */ ] },
    { "name": "structures",     "data": [ /* walls, fences; 0 = passable */ ] }
  ],
  "interactables": [
    { "id": "crate_01", "type": "wooden_crate", "x": 10, "y": 8 }
  ]
}
```

**The five layers are a fixed contract** — see `MapLayerName` in `src/systems/world/MapSystem.ts`, whose
docblock documents what each holds, and the routing table in `src/systems/world/TileCullingSystem.ts`
that maps each name to a render container. Layers are drawn bottom-to-top. `ground-base` must be
filled under every cell the player can reach, plus a margin beyond the map's perimeter wall
(`CONFIG.groundBase.outerMargin` in the generator); that is what makes a transparent gap in the
ground impossible, so nothing above it needs an opaque fallback. Cells outside that margin are
deliberately empty, which is what keeps rooms from drawing as overlapping green squares on the
world map. Collision is a property of the tile ID, not the layer name.

**Difficulty values:** `safe` · `moderate` · `dangerous` · `hostile` · `nightmare` · `hell`

Tile IDs reference the tilesets listed. `spawnX`/`spawnY` are tile coordinates (not pixels).
`globalPosistion` (typo is the real field name) places the map in world space for the minimap.
`indoor` is `true` for the `*_room` interiors and `false` for overworld chunks; it keeps a room off
the world image (it is encoded into the manifest's separate `interiors` list instead), and the
full-screen map marks the overworld door its building is entered by — see World Map below. Each interactable `id` must be unique within
the map — it's used to track open/looted state across sessions.

**Destructibles belong in `interactables`, never on a tile layer.** Their colliders are dynamic, so
smashing one clears it at runtime; tile colliders are cached as static geometry.

### Doors and indoor rooms

**There is one door sprite pair and it faces south** — `door-south-closed` / `door-south-open`, both
frames of `tiles/objects/static/building-and-door.json`. All three door types (`metal_door`,
`industrial_door`, `wooden_door`) share it; they differ only in how you get through one (crowbar,
key, brute force).

**So every door needs walkable floor directly BELOW it.** The sprite is drawn face-on from the
south, so that's where the player stands to use it. This one rule decides every placement — it's why
perimeter doors are on the ring's *north* arc but building doors are in the building's *south* wall:
both put the player's standing room on the wall's south side. `doorwayRingCells` enforces it,
`squareDoorwayFlanks` makes the wall run carry straight through the opening, and `verify-maps.mjs`
asserts it on every map. Don't place a door on another face without adding the art for it.

**A door is an interactable, never a tile.** Its cell is left empty on the `structures` layer so its
collider can clear when it opens. A door only becomes a map transition once opened — see
`getOpenedDoorsWithDestination`, which requires `removesColliderOnDamage`.

**All four kinds of map link are the same mechanism** — a `destination` map id on a door:

| From | To | Where the door sits |
|---|---|---|
| `001_overworld` | `002_overworld` | perimeter ring, north arc |
| `001_overworld` | `001-001_room` | a building's south wall run |
| `001-001_room` | `001-001-001_room` | the room's north edge row |
| `*_room` | its parent | the room's north edge row |

Nothing in the engine distinguishes them: `TransitionSystem` takes a map id and `MapSystem` fetches
`/maps/<id>.json`. **A new kind of room needs no runtime support, only a map file.**

Indoor rooms are currently a **flat floor and nothing else** — one tile (`INDOOR_FLOOR_GID`, from
the `walls-palette` sheet) filling `ground-base`, with no wall ring, because the interior wall art
does not exist yet; the room is bounded by the map edge. Their doors still go on **row 0 as if the
north wall were there**, so nothing moves when that art lands. Tuning lives in `CONFIG.interiors`.

**Known limitation:** a map has ONE `spawnX`/`spawnY`, so every door into it lands the player at
that single tile. Walking back out of a room arrives at the parent chunk's spawn point rather than
on the building's doorstep. Fixing it needs a per-door arrival point (an `entryX`/`entryY` on the
door instance, read where `index.ts` applies `newChunk.spawnX`).

**Doors between maps:** add `"destination": "002_overworld"` to a door interactable entry.

---

## Adding Sound Effects

Every shipped sound lives under `src/assets/sfx/manually-added/`, grouped into subfolders by what
the sound is. **That folder holds exactly the files the game references — there are no spare or
unused assets in it**, so an audit is just a diff of referenced paths against the tree. Anything
harvested from a sound pack but not yet wired up belongs in `.dev/assets/unused-sfx/`, not here.

Reference sounds by a **root-relative** path string starting with `/sfx/...` — the same format used
in `EnemyTypes.ts` and `ItemRegistry.ts`. The leading slash is load-bearing: `resolveAssetPath`
(`src/utils/assetPath.ts`) only rebases paths that start with `/`, so a `src/assets/...`-style
literal silently 404s under the desktop build instead of failing loudly.

Mark any sound that is a stand-in awaiting a real recording with a `// TODO-HUMAN-ADD-SFX`
comment, so the placeholders stay greppable.

---

## World Map (Minimap)

The in-game world map is **generated offline** from the map JSON files — no hand-authored pin
positions. The generator reads every `src/assets/maps/*.json`, resolves each tile GID to its
tileset region, averages the pixel block to a single color, composites every layer bottom-to-top
with alpha, and lays the rooms out by their `globalPosistion` fields (note the typo — it's the
committed field name).

**Generated artifacts** (committed; NOT regenerated by `npm run build` — you must run the tool):
- `src/assets/maps/world-minimap.json` — the manifest the game loads: per-room pin coordinates,
  rects, and pixels as a compact hex string
- `src/assets/maps/world-minimap.debug.png` — scaled composite for eyeballing only, not read at runtime

**Two lists in the manifest, and the split is load-bearing.** `rooms` holds the outdoor chunks,
placed on the world image by `rect`. `interiors` holds every `*_room`, same entry shape but with
`rect` at 0,0 — an indoor room has no meaningful world position, and compositing one stacked it at
the origin over whatever chunk sat there. Only the minimap HUD reads `interiors` (it draws whichever
map the player is standing in, via `findMinimapRoom`); the world image, the full-screen map and the
debug PNG read `rooms` alone. **Don't merge the two lists.**

**Indoors, the full-screen map shows the overworld and marks the building's door.** The inside of a
building is never mapped. Each `interiors` entry carries an `entrance` — the world-image point of
the overworld door its building is entered by — and `MapOverlay` puts the player's mark there, however
many rooms deep they are. It's derived offline from the map-id tree (`overworldEntrance` in
`gen-minimap.mjs`), not tracked at runtime: doors only join a room to its parent or children, so the
one way in from outside is the chunk's door whose destination is the top-level room, and that is
necessarily the last door the player came through from the overworld. So there is no persisted
"last entry door" field, and a save made indoors needs nothing extra. **This depends on every
building having exactly one overworld door** — the generator fails if a second appears, because at
that point the door actually used would have to be recorded as the player walks through it.

**`blocked` marks building footprints, beside `pixels` rather than in it.** Each entry carries
horizontal runs `[x, y, w]` of cells whose `structures` tile is the `building-and-door` shell
(`BLOCKED_TILE_OBJECT` in the generator). The minimap HUD paints them the flat "no data" gray
(`--ui-minimap-no-data`) at decode time, so a building reads as "can't go there". It's a separate
field so `pixels` — and with it the full-screen map and the debug PNG — stays a plain picture, and
so the gray stays a `UI_THEME` token rather than a hex frozen into generated JSON.

**`background` marks bare grass, and the world image is composited in two passes.** Each entry
also carries runs of cells that are `ground-base` and nothing else. A chunk's grass margin reaches
well past its wall ring and onto its neighbours, so `drawWorldImage` (`MapData.ts`) — and the debug
PNG — paint every chunk's background first and every chunk's content after. Painting chunk by chunk
let a later chunk's margin cover an earlier one's terrain and walls. Content itself never overlaps:
the generator's scatter keeps every pair of wall rings `CONFIG.scatter.ringGap` tiles apart, using
`ringOuterRadius` (a hard bound — everything a chunk holds is inside its ring), and
`verify-maps.mjs` fails if two chunks' non-grass cells share a world tile. The same layout pass caps
each chunk's links at `doorCapacity`, the doors its north arc can always hold, so a connection can
never be placed on one side only.

**Regenerating** — there is no root npm script; the tools live in `tools/map-generation/`:
```bash
cd tools/map-generation
node generate-maps.mjs   # regenerate the chunks AND the *_room interiors
node verify-maps.mjs     # ground-layer invariants, containment, and door-link integrity
node gen-minimap.mjs     # then rebuild the minimap from them (chunks AND interiors)
```

**Scale knob:** `TILES_PER_PIXEL` at the top of `tools/map-generation/gen-minimap.mjs` — default
`1` means each tile becomes 1 output pixel.

**Key files:**
- `tools/map-generation/generate-maps.mjs` — the map generator (see its README for the layer model)
- `tools/map-generation/gen-minimap.mjs` — the minimap generator
- `src/ui/overlays/MapOverlay.ts` — the full-screen world map (renders the world image)
- `src/ui/huds/MinimapHUD.ts` — the in-gameplay minimap (renders the current map only)
- `src/ui/components/MapData.ts` — manifest loader, type definitions, and `decodeRoomPixels`,
  the one pixel decoder both of those draw through

After editing a map JSON (changing layout, adding a room), re-run `gen-minimap.mjs` to update the
minimap. Both generators are deterministic — same inputs produce byte-identical outputs.

### The minimap HUD

A landscape crop of **the current map only** (chunk or room), pinned top-right, with the
player held at the centre. North is always up. It is the game's only radar.

| Concern | Where |
|---|---|
| Viewport (tiles tall), tile px, panel width | `MINIMAP_VIEWPORT_TILES`, `MINIMAP_TILE_PX`, `MINIMAP_WIDTH_PX` in `MinimapHUD.ts` |
| Radar range on the minimap | `MINIMAP_RADAR_RANGE_TILES` in `MinimapHUD.ts` |
| A new kind of location marker | `MarkerKind` + `MARKER_ICONS` in `MinimapHUD.ts` |
| Edge-pinning rule (markers and blips alike) | `clampToViewportEdge` in `MinimapHUD.ts` |

- **The whole map is decoded once per map change, then slid.** `setMap` is called from the three
  places `index.ts` populates a chunk (boot, resume, door transition); per frame only the canvas's
  CSS `transform` moves. Maps are under ~9k pixels, so a timed re-crop would cost more, not less.
- **Off-screen markers sit *on* the edge.** A target outside the viewport is pulled back along the
  ray from the player until its centre lies on the screen's edge, so its icon straddles the bezel —
  hanging off the map is what reads as "far". Markers and blips live in a layer above the frame
  rather than in its clipped screen, or the overhang would be cut away.
- **Doors re-scan by array identity.** `InteractableSystem.getOpenedDoorsWithDestination` returns
  the same array until its cache rebuilds (a spawn, a door opening), so the HUD rebuilds door
  markers on a reference change and never reads the store for them. Keep that contract if the
  cache changes.
- **Radar mode is a permanent unlock** (`hasCollected(ItemId.RADAR)`): finding the collectible
  switches on hostile blips and the corner badge, and changes nothing else about the panel. Blips
  are sampled through `RadarSampler`, which owns the rules: latched per sweep, a `dt` clock,
  squared range tests, a boss is an ordinary contact. It samples only the enemy system, which is
  the whole of why the radar shows hostiles only. Contacts carry their **world** position,
  re-projected each frame, because the terrain scrolls under the player between sweeps.

---

## Code Conventions

- **Item metadata is fully typed** — `ItemMetadata` in `ItemRegistry.ts` has **no index
  signature**, deliberately. Adding a new item property means declaring it there first, which
  is the intended friction; it replaces ~15 undeclared keys read through `as number` casts.
- **Take `Direction` and its helpers from `src/entities/Direction.ts`** (`facingFromVelocity`,
  `animationRow`, `applyDirectionalMirror`, `angleFromDirection`, `vectorFromDirection`) —
  never compare a facing against a string literal.
- **Always use enums** for fixed sets of values — never hardcode string literals in comparisons or assignments. If no enum exists yet, create one. Convert `type Foo = 'a' | 'b'` union aliases to `enum Foo { A = 'a', B = 'b' }`.

---

## Input & Interaction

### Controls

| Button | Key | `Action` | Does |
|---|---|---|---|
| D | `KeyD` | `ATTACK` | Attack / confirm-equip |
| W | `KeyW` | `CONSUME` | Use / interact / pickup / consume / tame |
| A | `KeyA` | `INVENTORY_OPEN` | Inventory (gameplay) / Map (pause) |
| X | `KeyX` | `BACK` / `MISC` | Back+close in menus; **roll** in gameplay |
| P | `KeyP` | `PAUSE` | Pause |
| LZ | `KeyQ` | `SLOT_LEFT` | Scroll slot left |
| RZ | `KeyE` | `SLOT_RIGHT` | Scroll slot right |
| D-Pad | Arrow keys | `UP`/`DOWN`/`LEFT`/`RIGHT` | Move (gameplay) / navigate grid (inventory) |

`Escape` is an additional binding for `BACK` in menus only.

### How input works (`src/components/Input.ts`)

- **Never compare against raw key codes outside this file.** Systems ask for logical
  actions: `input.justPressed(Action.CONSUME)`. The physical key is an implementation
  detail, and rebinding must stay a one-line edit here.
- **Input is modal.** `InputMode` (`GAMEPLAY` · `INVENTORY` · `MAP` · `PAUSE` · `DIALOG`)
  selects which key map is live, so arrow keys move the player during gameplay but drive
  the grid cursor in the inventory, and gameplay keys go inert while a menu is open.
- `KeyX` is intentionally **two different actions** depending on mode (`MISC` in
  gameplay, `BACK` in menus). That's why the maps are kept separate rather than merged.
- **On-screen key hints must resolve the letter via `getKeyForAction(action)`** — never
  hardcode `"(X)"` in a hint string, or rebinding silently makes the UI lie.

### Wiring an interaction to a key press

Proximity interactions converge on the `CONSUME` (W) press, and the **priority order is
resolved in `src/ui/huds/SlotBarHUD.ts`**, not by each system independently:

```
loot pickup  →  tame dog  →  enter build mode  →  consume item
```

That order matters because one item can be valid for several actions (a bone is both
consumable and the taming item, so taming must be offered the press before eating).
When adding a new W-press behavior, insert it into that chain and have your system
**return whether it claimed the press** so the fallbacks are skipped.

The matching prompt (`(W) to tame`) is produced by `src/ui/KeyHints.ts`, which asks
each system for a hint each frame and renders the first match. A hint should only be
returned when the action would actually succeed — the tame getter returns `null` once
the dog cap is reached, so the HUD never advertises an action that will fail.

Reach for `INTERACT_RADIUS`, exported from `src/systems/gameplay/InteractableSystem.ts`, rather
than declaring a second proximity radius that can drift from it.

---

## UI Components

The UI is **DOM/CSS, not PixiJS** — only the game world is rendered by Pixi. Menus and
HUD are plain HTML elements layered over the canvas.

### Layout and file naming

**A file's folder states its kind, and its suffix repeats it.** Every UI file is one of five
kinds, so "where does this go?" and "what do I call it?" have one answer each — and the root
holds only the cross-cutting services every kind may talk to:

```
src/ui/
  Layers.ts             the UILayer z-index enum
  ScreenManager.ts      ScreenId, the Screen interface, the screenManager singleton
  KeyHints.ts           the `globalKeyHint` strip every surface writes its hints to
  SafeArea.ts           the inset box every edge-anchored HUD mounts in, flush to its edges
  StoryDirector.ts      orchestrators that own no DOM of their own

  screens/    <Name>ScreenUI.ts   a base screen registered with ScreenManager
  huds/       <Name>HUD.ts        persistent readout drawn over live gameplay
  overlays/   <Name>Overlay.ts    a surface pushed OVER a base screen or gameplay
  debug/      <Name>HUD.ts        developer-only overlays, not shipped fiction
  styles/     SharedStyles.ts     UI_THEME + injectSharedUIStyles() + menu/keycap HTML
              GameText.ts         fonts and world-text styles
  components/ <Name>.ts           shared pieces used by more than one surface, never a
                                  surface itself
```

**The dependency rule is one sentence: surfaces may import leaves and the root, never each
other.** `styles/` and `components/` are the leaves; `screens/`, `huds/`, `overlays/` and
`debug/` are the surfaces. **There are zero surface-to-surface imports today, and that is the
invariant to preserve** — check it with:

```bash
cd src/ui && grep -rn "from '\.\./\(screens\|huds\|overlays\|debug\)/" \
  screens huds overlays debug      # must print nothing
```

A sideways import is always the same smell: a genuinely shared thing is sitting inside a
surface. Promote it to `components/` rather than reaching across. That is exactly how the four
edges that used to exist were removed, and one of them was hiding real damage — `SlotBarHUD`
owned `showWarningPopup`, so all five systems that warn the player imported the slot bar, which
imports those same systems back. Three files carried comments apologising for the resulting
import cycles. Moving the popups to `components/Popups.ts` deleted the cycles outright, and
`SlotBarHUD` is now imported by `index.ts` alone.

- **`*ScreenUI` vs `*Overlay` is the `switchTo` / `pushOverlay` split**, not a size judgement —
  see "Base screen vs. overlay" below. A `*ScreenUI` implements `Screen` and is `register()`ed;
  an overlay is stacked on top of whatever is already up.
- **The acronym is uppercase in a type name (`StatHUD`) and camel in a value (`statHud`).**
  That's ordinary TS casing, not a special case for HUDs.
- **A class matches its filename exactly.** `MapOverlay` lives in `overlays/MapOverlay.ts`. If a
  rename makes the two disagree, the file is what's wrong.
- **`components/` is for the shared, not the small.** `BuffIcons` is there because the stat card
  *and* the inventory both draw buff cells; a helper only one screen uses stays in that screen.
- **A cross-cutting *service* goes at the root, not in `components/`.** `KeyHints` is at the root
  because `ScreenManager` itself writes to it — it sits below every surface rather than beside
  them. `components/` holds pieces a surface *uses*; the root holds services a surface *reports
  to*.

There's no component framework. Sharing happens through three files:

| File | Provides |
|---|---|
| `src/ui/styles/SharedStyles.ts` | `UI_THEME` color tokens + `injectSharedUIStyles()`, which registers the shared CSS classes. Screens call it from their constructor; repeat calls are no-ops. See below. |
| `src/ui/ScreenManager.ts` | The `ScreenId` enum, the `Screen` interface, per-screen audio, and the singleton `screenManager`. |
| `src/ui/components/MenuNavigation.ts` | Reusable keyboard/D-pad cursor for any vertical button list. |

### The visual language

The interface is a **retro tactical terminal**: dark olive-green and charcoal surfaces,
warm off-white type, thin layered borders, pixel-chamfered corners, dense information.
`UI-COMPONENTS-PLAN.md` is the design document; `SharedStyles.ts` is its implementation.

Five rules carry most of it, and breaking one is what makes an addition look foreign:

1. **Nothing is pure black or pure white.** Every dark surface carries an olive tint and
   text tops out at a warm ivory (`--ui-text`). Pure white reads as modern web, not
   hardware. This is also why the near-black `tactical-background-tile.png` texture is
   composited with `background-blend-mode: screen` — laid on top it flattens a whole
   screen to black.
2. **Red and green are semantic only.** Red = cancel/back/danger/damage, green =
   confirm/safe/health. Neither is a decorative accent, and both stay dark and
   desaturated — no saturated modern UI reds.
3. **Depth comes from borders, not shadows.** A 2-hairline dark outer border
   (`--ui-line-2`) + a 1-hairline lit inner line (`--ui-line`) via `inset` box-shadow. No blur, no glow, no glassmorphism, no floating cards.
4. **Corners are chamfered, not rounded.** Use `pixelCorners(n)` / the `.pixel-corners`
   utilities — 3u for small controls, 5u for normal, 7u for large panels (UI units, so the
   ratio holds at every scale). Note that
   `clip-path` clips an `outline` away, which is why hover and focus states are drawn
   with inset shadows instead.
5. **Hover means brighter, never glowing.** No neon, no large outline.

**Hover and cursor are different states**, and the corner marks are the difference:

| State | Means | Shows |
|---|---|---|
| `:hover` | the pointer is over this | brighter fill |
| `.ui-btn--active` | the *cursor* is on this (`MenuNavigation` applies it) | brighter fill **+** `.ui-corner-marks` **+** `.ui-keycap` |

`.ui-corner-marks` draws four light pixel brackets as eight hard-edged gradient arms on a
`::before`. Add the class to a **positioned host** and reveal it from that host's own
selected-state rule — `menuEntryHtml()` puts it on the `.ui-menu-row` wrapper, and the
inventory puts it on `.inv-tab` (revealed by `.active`). It goes on the host rather than on
`.ui-btn` for the same reason the keycap does: `.ui-btn` is clipped to its chamfer and would
cut off anything drawn outside it. Place it with `--corner-inset` (negative hangs the frame
outside a standalone control; positive tucks it inside one that sits flush against its
neighbours, like a tab) and `--corner-arm` (arm length).

**Tokens live in one place.** `UI_THEME` holds every hex; `injectSharedUIStyles()` emits
each key as a `--ui-*` custom property (`bgDeep` → `--ui-bg-deep`). So **use
`var(--ui-*)` in CSS and `UI_THEME.x` only where a color must reach JS** (inline styles,
canvas draws). Don't write a raw hex into a component.

**Sizes are UI units, never bare px.** Every DOM size — type, controls, cells, padding, the edge
gap — is authored in UI units (CSS px at a 720px-tall screen) and written through `uiPx(n)`, a
`--ui-size-*` / `--ui-space-*` token, or one of the five type tokens (`--ui-font-caption` /
`body` / `heading` / `title` / `display`). One stepped scale, set from the viewport in
`SharedStyles.ts`, multiplies them all — screen height ÷ 720 × **`UI_SCALE_MULTIPLIER`**, snapped
down to a quarter step: 0.75 on phones, 1.25 at 720p, **1.75 at 1080p**, 2.5 at 1440p, 3.75 at 4K.
**To make the whole UI bigger or smaller relative to the game, change `UI_SCALE_MULTIPLIER` and
nothing else** (then update the table in `uiScale.test.ts`). It is stepped rather than fluid for the same reason
`ViewportSystem` snaps the world zoom — DotGothic16 is crisp only on its 16px grid, and a
`clamp(…vw…)` font lands between grid sizes at nearly every viewport. So:

- **No per-component media queries and no `vw`/`vh` font sizes.** A `max-height: …vh` cap that
  keeps a panel on screen is fine; a size that scales itself is a second, competing scale.
- **Hairlines are `var(--ui-line)` / `var(--ui-line-2)`**, whole pixels that only thicken at
  whole scale steps. A `1px` literal stays 1px on a 4K screen.
- **JS that positions by number uses `uiPxValue(n)`** (and `onUiScaleChange` if it caches), so
  JS and CSS read the same scale. Numeric size exports are in UI units and named `*_U`; do the
  arithmetic first, then wrap in `uiPx()`.
- **Pixel art stays on whole pixels.** Slot art is `--ui-slot-art` (4u) per art pixel, an
  integer at every step. The world interaction prompt is sized the same way, by
  `uiSizedWorldText()` in `GameText.ts` (whole-pixel chrome, heading-size text), rather than by the world zoom.
- **Out of scale, deliberately:** the minimap's map area (`MINIMAP_TILE_PX`) and the map frames'
  bezels (`MAP_FRAME_INSET_PX`) are fixed px — `pixelCorners(n, true)` is the fixed chamfer for
  them.

`src/__tests__/uiScale.test.ts` pins the step for every target screen.

**Components provided:** `.ui-section` + `.section-title` (a top-level region of the
console — connected panels of one machine, deliberately not floating cards) ·
`.ui-panel` (screen backdrop) / `--solid` / `--inner` / `--nested` + `.ui-panel-title` /
`.ui-panel-content` (the darker, more strongly bordered box used *inside* a section) ·
`.ui-icon-box` (+ `--small`) · `.ui-help-box` · `.ui-btn` + `--confirm` / `--danger` /
`--small` / `--mini` / `--disabled` (there is no `--secondary`: every back/cancel is a
retreat, so it takes `--danger`) · `.ui-menu-row` + `.ui-keycap` + `.ui-corner-marks` ·
`.ui-heading` ·
`.ui-hint-bar` · `.ui-menu` · `.ui-settings-row` · `.ui-meter` + `.ui-meter__fill`
(recessed track, set `--value` to a percentage) · `.ui-map-frame` + `.ui-map-frame__screen`
(the chamfered bezel around a map screen, `MapFrameSize.COMPACT` for the minimap and `LARGE` for
the full-screen map; each line is its own clipped layer, since `clip-path` strips a plain border
off the chamfer — hosts lay out by `MAP_FRAME_INSET_PX`).

**Build menu buttons with `menuEntryHtml()`, never by hand.** It emits the `.ui-btn` *and*
the `.ui-keycap` — the badge showing the confirm key, which appears on whichever entry the
cursor is on and replaces a standing "navigation help" line. Take the flavour from the
`ButtonVariant` enum. Two things fall out of the helper worth knowing: the keycap is a
*sibling* of the button (`.ui-btn` is clipped to its chamfer and would cut off a child),
and a `disabled: true` entry never shows one, because `MenuNavigation` skips disabled
buttons so they never become the cursor. The only hand-written `.ui-btn`s left are the
`--mini` toggles in `.ui-settings-row`, where a keycap would outweigh its control.

**Conventions:**

- **Take colors from `var(--ui-*)` / `UI_THEME`, and structural styling from the shared
  classes** — don't hand-roll a new button or panel. If a style is needed twice, promote
  it to `SharedStyles.ts` rather than copying the CSS.
- **A screen owns its own DOM** and implements only `show()` / `hide()`. It does not
  decide when it is visible.
- **Base screen vs. overlay:** there is one base screen (title, game) plus a *stack* of
  overlays over it (pause, map, inventory, dialog). Use `switchTo` for a base change and
  `pushOverlay` / `popOverlay` for overlays — `switchTo` tears the whole overlay stack
  down. This is what lets the pause menu open over live gameplay without rebooting it.
- **Screens that need a system get it injected after construction** (`setDogSystem`,
  `setPlacingSystem`) rather than via the constructor. That keeps `index.ts` free to
  build systems in dependency order, and breaks import cycles — where a cycle would
  still close, use `import type`.
- Adding a screen: add a `ScreenId`, give it a `SCREEN_AUDIO` entry, implement `Screen`,
  and `register()` it in `index.ts`.

---
