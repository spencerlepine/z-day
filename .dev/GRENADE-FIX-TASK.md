# Task: migrate grenade throwing onto the ability system

**Status:** implemented, awaiting play-test · **Needs play-testing:** yes, that's the whole
reason it was deferred — the structural criteria below pass; the observational ones are open.
**Est. size:** one focused session · **Risk:** medium (behaviour is easy to change by accident)

**Decisions taken** (the four open questions at the bottom, answered by the human):

1. Cooldown range preserved as `cooldownJitter` on `AbilityBase` — bloater throws at
   1.85 ± 0.65s, the old 1.2–2.5s interval.
2. The bloater **now also melees** — a priority-0 `swing` (15 dmg, 1.5 tiles) beside the
   priority-10 grenade. Cornering it is no longer free. This is a deliberate balance change
   on top of the refactor.
3. Windup **0.3s**, up from the legacy zero. Telegraphs the throw. Retune by feel.
4. `maxUses: 99` carried across unchanged — effectively infinite.

Two things to watch for specifically, since they're where behaviour could have shifted:

- **Cadence.** Ability cooldowns are frozen while an enemy is mid-shuffle, mirroring the
  legacy early-return. Without that freeze the 0.6–3.6s shuffle would have counted against
  the cooldown and throws would come noticeably faster.
- **Aim rolling moved later.** The scatter point is now rolled at release (after the windup)
  rather than at cooldown-expiry, and up to `THROW_SCATTER_ATTEMPTS` candidates are tried
  before falling back to the straight line at the player. A throw with nowhere clear is
  abandoned and costs no charge and no shuffle.

---

## Why this task exists

The v1.0.0 refactor introduced an **ability data model** for enemy attacks
(`src/entities/EnemyAbilities.ts`) so that adding a new attack — a boss ground smash, a
shockwave, a summon — is additive data plus one `switch` case, and costs **no new fields on
`Enemy`**.

Grenade throwing predates that model and was deliberately **left on its own parallel path**.
It was not migrated because it is the one enemy attack whose feel depends on movement
(the post-throw shuffle) and on timing that can only really be judged by playing it. Doing it
blind risked silently changing how the bloater fights.

So there are currently **two ways an enemy attacks**, which is exactly the duplication the
refactor was meant to remove. This task closes that.

**Do not start this without being able to run the game.** The acceptance criteria below are
all observational.

---

## Current state — read these first

| File | What's there |
|---|---|
| `src/entities/EnemyAbilities.ts` | The ability model: `AbilityKind`, `EnemyAbility` union, `selectAbility`, `maxAbilityRangeTiles`, `defaultMeleeAbility`. **This is the target shape.** |
| `src/entities/EnemyTypes.ts` | `EnemyGrenadeConfig` (the legacy block), `EnemyTypeDef.abilities`, and the `rangedOnly` / `passive` archetype flags. |
| `src/entities/Enemy.ts` | Six legacy `grenade*` fields **plus** the new `abilityCooldowns` / `activeAbility`. |
| `src/systems/EnemySystem.ts` | `updateChase` (archetype branching), `updateAttack` + `executeAbility` (the new path), and `tryGrenadeThrow` / `rollGrenadeReposition` / `updateGrenadeReposition` (the legacy path). |

Also read the **"Adding an Enemy Attack"** section of `CLAUDE.md` — it documents the contract
you're migrating onto.

### The legacy grenade path, precisely

**State on `Enemy`** (`src/entities/Enemy.ts`), six fields that exist only for this one attack:

```ts
grenadeCount              // remaining grenades; seeded from grenadeConfig.initialCount
grenadeThrowTimer         // accumulates dt toward the next throw
grenadeNextThrowDelay     // re-rolled from [throwIntervalMin, throwIntervalMax] per throw
grenadeRepositionRemaining  // px left of the post-throw shuffle; > 0 means "moving"
grenadeRepositionDirX/Y     // unit heading of that shuffle
```

**Config** — `EnemyGrenadeConfig` in `EnemyTypes.ts`, 13 fields mixing three concerns:

- *the attack*: `initialCount`, `throwIntervalMin/Max`, `accuracyRadius`, `throwRange`,
  `throwSpeed`, `fuseTimer`, `blastRadius`, `damage`
- *the movement after it*: `repositionDistanceMin/Max`, `repositionTowardPlayerChance`,
  `repositionSpeedFactor`
- Only `EnemyType.BLOATER` declares it (with `rangedOnly: true`).

**Control flow** — inside `updateChase`, not `updateAttack`. That's the core structural
mismatch: a grenade throw never enters `EnemyState.ATTACK` at all.

```
updateChase
 ├─ isRangedOnly = typeDef.rangedOnly && typeDef.grenadeConfig
 ├─ stopRange = grenadeConfig.throwRange   (bypasses maxAbilityRangeTiles)
 ├─ the melee/ability branch is skipped entirely for a rangedOnly type
 ├─ tryGrenadeThrow(...)                   ← the actual attack, every frame
 ├─ if (isRangedOnly && grenadeRepositionRemaining > 0) → updateGrenadeReposition, return
 └─ otherwise: normal A* pathing toward the player
```

`tryGrenadeThrow` does, in order — **preserve this order**:

1. Bail if no config, no grenades left, or no `ThrowableSystem`.
2. Bail if `grenadeRepositionRemaining > 0` (never throw mid-shuffle; the cooldown does not
   tick while shuffling, because the timer accumulates but the early return happens first).
3. Accumulate `grenadeThrowTimer`; bail if below `grenadeNextThrowDelay`.
4. **Roll the scattered aim point first**, then line-of-sight check *to that point* — not to
   the player. The grenade flies to the scattered point, so that's the line that must be
   clear. If it fails, return without resetting the timer, so it re-rolls next frame.
5. LOS uses `collisionWorld.hasLineOfSight(..., { halfExtent: THROWABLE_HITBOX / 2, includeDynamic: true })`.
   **Both options are load-bearing** — a hairline tiles-only ray threads past a chest corner
   the 8×8 grenade box then catches, which is how throws once detonated at the thrower's feet.
6. Reset timer, decrement count, re-roll the next delay, spawn via
   `throwableSystem.spawnGrenade`, then `rollGrenadeReposition`.

`updateGrenadeReposition` walks the shuffle out one frame at a time and ends it early if the
step was more than `REPOSITION_BLOCKED_FRACTION` (0.5) eaten by geometry — so a thrower
against a wall plants and throws again instead of grinding.

---

## What to build

### 1. Add a `THROW_GRENADE` ability kind

In `src/entities/EnemyAbilities.ts`, following the existing `GroundSmashAbility` shape:

```ts
export interface ThrowGrenadeAbility extends AbilityBase {
  kind: AbilityKind.THROW_GRENADE;
  /** Grenades the enemy spawns with. Not currently replenished. */
  initialCount: number;
  /** Scatter (tiles) around the player. 0 is perfect aim. */
  accuracyRadius: number;
  throwSpeed: number;
  fuseTimer: number;
  blastRadius: number;
  damage: number;
}
```

Map the legacy fields onto `AbilityBase`:

| Legacy | Ability |
|---|---|
| `throwRange` | `rangeTiles` |
| `throwIntervalMin`/`Max` | `cooldown` — **see the open question below** |
| — | `windup` (new; the legacy path had none) |

### 2. Decide where the reposition lives

The shuffle is **movement**, not an attack effect, so it does not belong in
`executeAbility`. Recommended split:

- The **ability** carries the throw.
- The **reposition** becomes a small piece of chase behaviour triggered by "an ability just
  fired and it wants a reposition" — e.g. a `repositionAfterUse?: { distanceMin, distanceMax,
  towardPlayerChance, speedFactor }` block on `AbilityBase`, with the runtime `remaining` /
  `dirX` / `dirY` moved off `Enemy` into a single small `reposition` object (mirroring how
  `HeadingJitter` was consolidated in `Entity.ts`).

That keeps the three `grenade*Reposition*` fields from being replaced by three
`ability*Reposition*` fields, which would miss the point.

### 3. Route the throw through `EnemyState.ATTACK`

This is the behaviourally riskiest part, and where play-testing matters most.

Today a `rangedOnly` enemy **never enters ATTACK** — it throws from within `updateChase`.
Migrating means `selectAbility` returns the grenade ability, the enemy transitions to
ATTACK, plays a windup, and `executeAbility` spawns the grenade.

Consequences to work through deliberately:

- **The attack animation will now play on a throw.** It currently doesn't. The bloater's
  `attack.json` is a melee swing; a throw pose may be needed, or set
  `animation: 'idle'` on the ability as a stopgap.
- **A windup is now possible.** Legacy had none — the grenade left the hand the instant the
  cooldown elapsed. A short windup is probably an improvement (it telegraphs), but it
  **changes the fight**, so pick the value by feel, not by guess.
- **The LOS check moves.** It currently gates the throw inside `tryGrenadeThrow`. If it moves
  to ability *selection*, an enemy with no line of sight will keep chasing instead of
  standing still — probably better, but verify.
- **Remove the `isRangedOnly` special-casing in `updateChase`** once `stopRange` comes from
  `maxAbilityRangeTiles`, which will then include the grenade's `rangeTiles` automatically.

### 4. Delete the legacy path

Only once the new one is verified:

- The six `grenade*` fields on `Enemy` (keep whatever the reposition redesign needs).
- `EnemyGrenadeConfig` from `EnemyTypes.ts`, and `grenadeConfig` from the bloater — replaced
  by an `abilities: [...]` entry.
- `tryGrenadeThrow`, `rollGrenadeReposition`, `updateGrenadeReposition` from `EnemySystem`.
- `rangedOnly` — should become unnecessary, since "stops at throwing range" now falls out of
  `maxAbilityRangeTiles`. **Confirm before deleting**; it may still be needed to express
  "never melees even when the player is adjacent".
- `REPOSITION_BLOCKED_FRACTION` moves with the reposition logic.

The build will help: `tsconfig.json` sets `noUnusedLocals` + `noUnusedParameters`, so
anything you orphan fails `npm run build` rather than lingering.

---

## Acceptance criteria

Behaviour, verified in-game. The bloater is **50% of all spawns** (`SPAWN_WEIGHTS`), so any
`moderate`-or-worse map produces them quickly — six `dangerous` and four `nightmare` maps
exist if you want more at once.

- [ ] A bloater still throws grenades, on roughly the same cadence as before.
- [ ] It still holds at throwing range instead of closing to melee.
- [ ] It still shuffles a short distance after each throw, sometimes toward the player.
- [ ] A bloater backed against a wall still throws — the shuffle ends early rather than
      wedging it.
- [ ] **A grenade never detonates at the thrower's own feet.** This is the specific
      regression the swept `halfExtent` LOS check exists to prevent. Test by having the
      bloater throw past crates and chests at an angle.
- [ ] A bloater with no line of sight to the player doesn't stand still lobbing into a wall.
- [ ] Grenades still damage the player, other enemies, and interactables (blast damage runs
      through `ThrowableSystem.explode` → `EnemySystem.damageEnemy`; that shouldn't change).
- [ ] Running out of grenades leaves the bloater harmless rather than crashing or idling
      oddly — check what `initialCount: 99` was hiding.

Structural:

- [ ] `grep -ri grenade src/entities/Enemy.ts` returns nothing.
- [ ] `EnemyGrenadeConfig` is gone.
- [ ] Grenade throwing goes through `executeAbility`, like every other attack.
- [ ] `npm run build` clean, `npm test` green.
- [ ] A unit test in `src/__tests__/enemyAbilities.test.ts` covering grenade ability
      selection (in range + off cooldown, and the out-of-grenades case).

---

## Open questions to settle with the human

1. **Cooldown is currently a random range** (`throwIntervalMin`..`Max`, re-rolled per throw),
   but `AbilityBase.cooldown` is a single number. Either add an optional
   `cooldownJitter`/range to `AbilityBase` — which benefits every ability, since a fixed
   cooldown makes a group of the same enemy type throw in chorus — or accept a fixed
   cooldown. **Recommend the range**, because losing the de-sync is a visible regression.
2. **Should a thrower also melee** when the player closes to contact range? Today it can't
   (`rangedOnly` skips the melee branch). Giving the bloater a low-priority melee alongside
   its grenade is now a two-line data change and might be better — but it's a design call.
3. **How long a windup?** Zero preserves current behaviour exactly. Non-zero telegraphs the
   throw and is probably better, but needs feel-testing.
4. `initialCount: 99` is effectively infinite. Intentional, or a placeholder? If grenades
   should be finite, the out-of-ammo behaviour needs defining (fall back to melee? flee?).

---

## Related follow-up, same area

Not part of this task, but it lives next door and is worth knowing:

**Player bullets pass through crates.** `CombatSystem.castRay` marches against tile
solidity only and ignores dynamic colliders, so a hitscan shot hits an enemy behind a chest.
Pre-existing behaviour, left unchanged deliberately. `CollisionWorld.dynamicColliders` makes
it a small fix, but it's a **balance change** — cover would start working against the player
too — so it wants the same play-testing session. Consider doing both together.
