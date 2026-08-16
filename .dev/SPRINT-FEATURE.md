# Sprint (hold-to-run) movement mode

## Goal

The player currently has two travel modes. Add a third.

| Mode | Input | Exists? |
|---|---|---|
| Walk | hold arrow keys | yes |
| Roll / dash | tap `X` (`Action.MISC`) while moving | yes |
| **Sprint** | **hold `X` while holding an arrow key** | **build this** |

Sprint is a sustained state: it persists as long as `X` is held *and* the player is
moving, and ends when either stops.

## Current state of the code (verified — do not re-derive)

- `src/systems/PlayerSystem.ts` is the only file that moves or animates the player.
  - `update()` computes velocity at ~line 312 from `state.getPlayerSpeed()`.
  - The anim key is picked at ~line 378; **moving always plays `run_${dir}`** — there is
    no walk state today.
  - Roll starts in `updateRollState()` (~line 418) on `input.justPressed(Action.MISC)`,
    and only when a movement key is already held.
- `gameStore.getPlayerSpeed()` (`src/state/gameStore.ts:652`) is
  `PLAYER_STATS.speed * getArmorMultiplier(StatMultiplier.SPEED)`. Equipment multipliers
  are real and shipped (boots `1.5`/`1.3`, chem-suit `0.8`, body armor `0.9`).
- **A frame-rate-vs-speed seam already exists** at `PlayerSystem.ts:392-396`:
  `FRAME_DURATION * (PLAYER_STATS.speed / state.getPlayerSpeed())`, passed as
  `animationSystem.update('player', dt, runFrameDuration)`. `DogSystem.ts:774` does the
  same thing. Extend this; don't invent a parallel mechanism.
- `Input` exposes `isActive(action)` for held state and `justPressed(action)` for the edge.
- **The walk atlas is not loaded.** `PlayerSystem.init()` (~line 213) and
  `syncArmorSpriteSheet()` (~line 510) load `idle` / `run` / `attack` / `roll` / `interact`
  only. `default/walk.json` exists (4 frames per direction, keys `walk_down_0…`), and
  `run.json` has 6 frames per direction.
- **`body-armor/` and `chem-suit/` ship `16x16 Walk-Sheet.png` but NO `walk.json`.** A
  bare `load('walk', …)` for those armors will reject.

## Requirements

### 1. Speed model

Keep the equipment multiplier authoritative. The recommended shape — implement this
unless you find a concrete reason not to, and say so if you do:

```
walk speed   = PLAYER_STATS.speed * armorSpeedMultiplier      // getPlayerSpeed(), unchanged
sprint speed = walk speed * PLAYER_SPRINT_SPEED_MULTIPLIER    // e.g. 1.6
```

So sprint multiplies the *already-buffed* walk speed rather than the raw base stat —
boots then speed up sprinting too, which is what a player expects.

Put the multiplier in `src/entities/PlayerConfig.ts` beside the roll constants
(per `CLAUDE.md`: tuning lives next to the thing it tunes, not in `constants.ts`), with a
docblock in the style of the existing `PLAYER_ROLL_*` comments. Prefer exposing sprint
speed as a store getter (`getPlayerSprintSpeed()`) next to `getPlayerSpeed()` so the
multiplier composition lives in one place, and read it per frame — systems don't cache
store values.

`PLAYER_ROLL_SPEED` stays an absolute value; the roll is deliberately not buff-scaled.
Don't change it.

### 2. Tap vs. hold disambiguation

`X` currently rolls on press. Sprinting on hold must not break that. Implement the
**roll-then-sprint** reading: the tap-roll fires immediately exactly as today, and if `X`
is *still* held once the roll ends (or after a short `PLAYER_SPRINT_HOLD_THRESHOLD`, also
in `PlayerConfig.ts`) and a direction is held, the player continues into sprint. This
preserves the current dash feel — a press-threshold scheme would add input latency to the
roll, which is worse. If you conclude a threshold gate is necessary, keep roll latency at
zero and explain the tradeoff in the summary.

Sprint must end cleanly on: `X` released, all movement keys released, a fully-blocked
movement frame, roll start, death, and menu/screen changes. Check how `cancelRoll()` and
the existing `interactTimer` reset are wired and follow that pattern; do not let a sprint
flag survive into a paused or dead state.

Sprint should not be gated by `rollCooldownTimer`.

### 3. Animation

- Walking → `walk_${lookupDir}`; sprinting → `run_${lookupDir}`. Keep the existing
  priority order above movement (roll > interact > attack-while-stationary > moving > idle).
- Load the `walk` set in **both** places `run` is loaded, and **add a default-sheet
  fallback for armors with no `walk.json`** — mirror `loadInteractSet()`, which already
  solves exactly this problem. Reuse/generalize it rather than duplicating the `.catch()`.
- Keep the `LEFT`-is-mirrored-`RIGHT` `lookupDir` remap as-is.

### 4. Frame-rate scaling

Generalize the existing `runFrameDuration` calculation to cover both walk and sprint, so
frame cadence tracks actual movement speed in either mode (a boots-buffed walk animates
faster; sprint faster still). The user will hand-tune the numbers later — the requirement
is that the **system is in place and driven by the real speed**, with the tunables named
and easy to find. Clamp the result to something sane so a pathological multiplier can't
produce a zero or absurd frame duration.

## Constraints

- Read `CLAUDE.md` first and follow it. Notably: additive changes only, no refactoring of
  surrounding logic, match existing comment density and docblock voice, always use enums
  over string literals, and `noUnusedLocals`/`noUnusedParameters` make dead code a build error.
- No new persisted state — sprint is transient and must not be added to `gameStore`'s
  persisted fields or `DEFAULT_GAME_STATE`.
- Never compare raw key codes outside `src/components/Input.ts`; go through `Action`.
- Any on-screen hint must resolve its letter via `getKeyForAction`, not a hardcoded `"(X)"`.
- Keep the diff small and reviewable by a human.

## Verify before reporting done

1. `npm run build` (runs `tsc` — must pass clean).
2. `npm test`.
3. Reason through, and state in your summary, that: tap-`X` still rolls with no added
   latency; hold-`X` + direction sprints; releasing either stops it; the walk sheet appears
   for the default body and armors fall back without a console error.

## Output

Implement the change, then report:
- Files changed and why (one line each).
- The final speed formula and every new tunable, with its file, default value, and the
  effect of raising it — this is the list the user will hand-tune from.
- The tap-vs-hold approach you implemented and any tradeoff you accepted.
- Anything you deliberately left out.

Do not commit unless asked.

## Reference files

- `src/systems/PlayerSystem.ts` — movement, anim key selection, roll, sheet loading
- `src/entities/PlayerConfig.ts` — `PLAYER_STATS`, `PLAYER_ROLL_*`; new tunables go here
- `src/state/gameStore.ts` — `getPlayerSpeed`, `getArmorMultiplier`
- `src/systems/AnimationSystem.ts` — `FRAME_DURATION`, `load`, `play`, `update`
- `src/components/Input.ts` — `Action`, `isActive`, `justPressed`, `getMovementVector`
- `src/systems/DogSystem.ts:774` — prior art for speed-driven frame duration
- `src/assets/sprites/entities/player/default/walk.json` (4 frames/dir)
- `src/assets/sprites/entities/player/default/run.json` (6 frames/dir)
