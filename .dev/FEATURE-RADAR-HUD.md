# Feature: Radar HUD

## Task

Build a military-style circular radar HUD at the **top-right** of the gameplay screen. It shows
no world tiles — only radar chrome (border, crosshair rays, range rings, a rotating sweep) and
**blips** for nearby entities: green for friendlies (dogs, rodents), red for hostiles (enemies,
bosses).

Read `CLAUDE.md` first, especially **UI Components** — the UI is DOM/CSS, not PixiJS, and the
file/folder/naming rules there are binding.

**Create:** `src/ui/huds/RadarHUD.ts` (class name must match the filename).

**Scope note:** get the functionality right with plain, readable CSS. This is not the final
visual polish pass — the styling will be tuned later. Do not build an art pipeline or a sprite;
everything is drawn with CSS (`radial-gradient`, `conic-gradient`, `border`, pseudo-elements).

---

## Reference art

`./Screenshot 2026-08-24 at 11.11.57 AM.png` at the repo root is the color/composition reference.
It shows: a black disc, a solid bright-green outer ring, four concentric green rings, twelve
spokes radiating from the center, one bright green sweep wedge fading counter-clockwise from its
leading edge, and soft-glowing blips with a white-hot core.

Approximate values to start from (tune later):

| Element | Value |
|---|---|
| Disc background | near-black, `#050805` |
| Border ring | solid `#4ec94e`, ~3px |
| Rings + spokes | same green at ~35–45% alpha — **translucent, not full bright** |
| Sweep wedge | green `conic-gradient`, fading to transparent over ~60° |
| Hostile blip | red `#e0402a` |
| Friendly blip | green `#4ec94e` |

**Put these in `UI_THEME` in `src/ui/styles/SharedStyles.ts` as new `radar*` tokens** and consume
them as `var(--ui-radar-*)`. CLAUDE.md forbids raw hex inside a component; `injectSharedUIStyles()`
already emits every `UI_THEME` key as a `--ui-*` custom property.

Two CLAUDE.md notes worth calling out so you don't think you're violating the design language:

- **The chamfered-corners rule does not apply** — a radar is a circle. Say so in a comment.
- **The green/red blip colors are consistent with the "red and green are semantic only" rule**:
  red is the threat, green is safe. That is exactly what the rule means, not an exception.

---

## Chassis and conventions

Model it on **`src/ui/huds/SlotBarHUD.ts`**, which is the simplest HUD in the codebase. Copy its
shape:

- Owns its own `HTMLDivElement`, appended to `#game-container`, `position: fixed`.
- `z-index` from `UILayer.HUD` (`src/ui/Layers.ts`) — **take the number from the enum, never
  invent one**.
- Calls `injectSharedUIStyles()` from the constructor (repeat calls are no-ops).
- Exposes `setVisible(visible: boolean)` toggling `display`.
- **Starts hidden** (`this.setVisible(false)` at the end of the constructor) — see the comment at
  `SlotBarHUD.ts:234`: a HUD built mid-boot with a visible default paints over the loading
  overlay. `index.ts` turns it on when gameplay starts.
- Exposes `update(dt: number)`, driven from the game loop.

Configurables at the top of the file as named `const`s with docblocks (the user will tune these):

| Const | Start value | Meaning |
|---|---|---|
| `RADAR_RANGE_TILES` | `8` | How far outward the radar scans. World distance is `RADAR_RANGE_TILES * TILE_SIZE` (`TILE_SIZE` from `src/constants.ts`). |
| `RADAR_DIAMETER_PX` | `120` | On-screen size. |
| `RADAR_SWEEP_INTERVAL` | `1` | Seconds per sweep revolution **and** per blip re-sample — one value, so the art and the data agree. |
| `RADAR_RING_COUNT` | `4` | Concentric range rings. |
| `RADAR_SPOKE_COUNT` | `12` | Spokes. |
| `EDGE_INSET_PX` | `6` | Gap from the screen edge, matching `StatHUD`'s. |
| `BLIP_SIZE_PX` | `6` | Blip diameter (give a boss a larger one). |

---

## The sweep and the latched blips

This is the one behavioral requirement that carries the feel, so get it exactly right:

- **Blips are re-sampled once per `RADAR_SWEEP_INTERVAL`, not every frame.** Between samples the
  blips **stay frozen at their last-known positions**. That staleness is the feature: the player
  cannot tell whether a hostile is closing until the next sweep.
- The rotating sweep wedge is a CSS animation with the **same period**, so the visual sweep reads
  as the thing causing the update.
- **Drive the interval from accumulated `dt`, not `Date.now()`.** This is the same reasoning
  CLAUDE.md gives for buff timers: `update(dt)` is only called during live gameplay, so pausing,
  the inventory, a room transition and hit-stop all freeze the sweep for free with no pause flag
  reaching this file. A wall-clock deadline could not do that.
  - Consequence to handle: the CSS sweep animation is *not* dt-driven and will keep spinning while
    the world is frozen. Pause it in `setVisible(false)` (or set
    `animation-play-state: paused`) so the wedge doesn't drift out of phase with the samples.

**Sampling algorithm**, once per interval:

1. Read the player's center once — `player.centerX` / `player.centerY` from the `player` module
   singleton (`src/entities/actors/Player.ts`), hoisted into a local (CLAUDE.md: don't recompute
   from `playerPosition` + `PLAYER_STATS`).
2. For each candidate entity, compute `dx`, `dy` from the player and skip anything beyond
   `RADAR_RANGE_TILES * TILE_SIZE` (compare squared distances; no `sqrt` per entity).
3. Map to a position inside the disc: `left = 50% + (dx / rangePx) * 50%`, same for `top`. The
   radar is **north-up and does not rotate with the player's facing** — keep it simple.
4. Reconcile the DOM: reuse blip elements across samples rather than clearing and re-creating
   the list every second. `StatHUD`'s per-frame cell diffing is the pattern to follow.

---

## Where the entities come from

Only `EnemySystem` has a public accessor today (`getEnemies()`, `EnemySystem.ts:524`, plus
`getBoss()`). `DogSystem.dogs` and `RodentSystem.rodents` are **private**.

Add minimal read-only getters (`getDogs()`, `getRodents()`) beside the existing `getEnemies()`,
matching its style. Do not widen the fields to public and do not otherwise refactor those
systems.

**Inject the systems after construction** (`setEnemySystem(...)`, etc.) rather than through the
constructor — CLAUDE.md: that is what keeps `index.ts` free to build systems in dependency order
and avoids import cycles. Use `import type` for the system types, exactly as `SlotBarHUD` does
for `DogSystem` / `PlacingSystem`.

Blip classification:

| Source | Blip |
|---|---|
| `EnemySystem.getEnemies()` | red (hostile) |
| the boss among them | red, larger — a boss is already an `Enemy` in that same list, so check its `boss`/`isBoss` marker rather than calling `getBoss()` separately |
| `DogSystem.getDogs()` | green (friendly) |
| `RodentSystem.getRodents()` | green (friendly) |

Use an **enum** for the blip kind (CLAUDE.md: always enums, never string literals in
comparisons).

---

## Wiring in `src/index.ts`

- Construct it beside the other HUDs (near `hudSlotBar` / `statHud`, ~line 507–552), inject the
  three systems, and call `radarHud.update(rawDt)` in the game loop **in the HUD block next to
  `hudSlotBar.update()` / `statHud.update(rawDt)`** — i.e. after `enemySystem.update` /
  `dogSystem.update` / `rodentSystem.update` so it samples this frame's positions.
- **Visibility goes through the two existing helpers, not a new one.** Read their docblocks first
  (~line 554 and ~line 578) — `setGameplayHudHidden` is documented as *"the one place that knows
  what 'the HUD' is"*, and the comment records that a previous overlay half-hid the HUD by keeping
  its own copy of the list. Add the radar to **both**:
  - `setGameplayHudHidden(hidden)` → covers the inventory **and** the chest overlay.
  - `setGameplayHudActive(active)` → covers booting a run, dying, quitting to title, resuming.

  Do **not** add `radarHud.setVisible(...)` calls at individual overlay sites.

### One thing to confirm with the user before you build it

The user asked for the radar to be hidden **on pause**. It currently isn't, for any HUD: pause
(~line 878) only calls `input.setMode(InputMode.PAUSE)` and `pauseUI.show()`, and the pause menu
simply draws over the HUD at `UILayer.PAUSE`. `setGameplayHudHidden(true)` is called for the
inventory and the chest only.

So there is no existing "clear the HUD on pause" mechanism to reuse. Pick one and say which you
did:

- **(a, recommended)** Hide the radar on pause specifically, by calling
  `setGameplayHudHidden(true)` from the pause branch — note this also hides the slot bar and stat
  card while paused, which is a **behavior change for those two**, and mention it in your report.
- **(b)** Give `RadarHUD` its own suppression flag toggled from the pause branch, leaving the
  slot bar and stat card exactly as they are today. Narrower, but adds a second visibility
  concept.

If unsure, implement (b) and flag it — it is the additive option, and CLAUDE.md's rule is to
preserve existing behavior.

---

## Enabled by default

Ship it **always visible during gameplay**. A later feature (`.dev/FEATURE-PROGRESSION-ITEMS.md`)
will gate it behind a collectible RADAR item. Leave a one-line comment at the point where that
gate belongs — do not implement the gate and do not read `gameStore` for it now.

---

## Constraints

- DOM + CSS only. No PixiJS, no sprite, no canvas.
- No raw hex in the component; tokens via `UI_THEME` / `var(--ui-*)`.
- `z-index` from `UILayer`; enums for fixed sets; `import type` for injected systems.
- Do not refactor `EnemySystem` / `DogSystem` / `RodentSystem` beyond adding the two getters.
- Verify nothing else already occupies the top-right corner (`StatHUD` is top-left, the boss card
  top-center) and that the radar does not overlap the debug overlay.
- `npm run build` must pass — it runs `tsc` with `noUnusedLocals` / `noUnusedParameters` plus the
  full test suite. An unused import or private field is a **build error**.
- Match the surrounding doc-comment density: this codebase documents *why*, not *what*. The
  file-level docblock should explain the latched-blip decision and the dt-driven interval.

## Deliverable

1. Files changed, one line each on why.
2. The configurable consts and their defaults, so the user knows what to tune.
3. Which pause option (a or b) you implemented, and any behavior change it caused.
4. Build result.
5. A screenshot or a description of how you verified the radar renders and the blips move — the
   `run` skill can launch the app.
