# UI Theme Overhaul: Technical Design ("Bunker" theme)

Status: **APPROVED 2026-10-03** with the §11 answers below (Phase 2a of `FEATURE-UI-OVERHAUL-BRAINSTORM-TODO.md`).

Chosen theme: **D · Bunker Grime**, using **E · Iron Gothic's pointed title plate** for window headers
(human sign-off on 2026-10-03). Reference mockups: `.dev/ui-mockups/bunker-grime/` (look, generator
`_gen/make-assets.mjs`) and `.dev/ui-mockups/iron-gothic/` (plate shape, `_gen/make-frames.mjs`).

## 0. Standing constraint: preserve the existing responsiveness (human, 2026-10-03)

> "i did an audit recently for my game to be responsvie and have good scaling of the elements for
> different screen sizes ... this agent needs to preserve that! Whenever we are implementing and
> designing, we should keep in mind the existing responsiveness ... There's alway a minimum size like
> 4:3 ratio ... but we need to keep in mind the larger and dynamic size/scaling overall."

The existing system is `uiScaleFor()` in `SharedStyles.ts`:
- it steps in 0.25 quanta, from 0.75 to 4;
- it uses `effectiveHeight = min(innerHeight, innerWidth × 3/4)`, so narrower than 4:3 is sized as 4:3;
- `UI_SCALE_MULTIPLIER` is the one global knob;
- the steps are pinned by `uiScale.test.ts`.

Every part of this design must keep working with it:
- **No new sizing mechanism.** Layout stays in UI units (`uiPx`, the `--ui-size-*`/`--ui-space-*`/
  `--ui-font-*` tokens). Only pixel-art chrome uses `artPx()`. `--ui-art` is derived from the same
  scale and written in the same `applyUiScale()` pass, so it can't disagree with layout.
- **No new media queries, `vw`/`vh` sizing, or fixed-px layout.** Existing fixed-px exceptions are kept
  exactly as they are:
  - the map frames' `MAP_FRAME_INSET_PX`;
  - the minimap's px geometry;
  - the `min(90vw, …)` backstops.

  Making the minimap scale is decision §12.6-4, its own task.
- **Every surface must fit and stay legible from 4:3 up to 4K.**
  - Windows and the inventory frame keep their u-based widths, so they scale with the step.
  - Long content (Credits, Monsterdex, settings lists) scrolls inside its window instead of growing past
    the viewport.
  - Decorative chrome (bezel ring, rivets, plates) must never push content.
- **Verification matrix (every chunk):** take after shots at these viewports and check that frames are
  crisp, nothing clips, and nothing overflows:

  | Viewport | Scale |
  |---|---|
  | 844×390 (phone landscape) | 0.75 |
  | 1024×768 (4:3) | 1.25 |
  | 1280×720 | 1.25 |
  | 1440×900 | 1.5 |
  | 1920×1080 | 1.75 |
  | 2560×1440 | 2.5 |
  | 3840×2160 | 3.75 |
  | 900×1000 (narrower than 4:3; must size as 4:3) | — |

  The mockups were only reviewed at scales 1 / 1.25 / 1.75 / 2. The full matrix applies to the real
  implementation.

## 1. Summary

- The look is dark olive/charcoal plate metal with stair-stepped chamfers, a faint grid, sparse corrosion
  and rust bleed, and corner rivets. Window titles sit on pointed brass plates that straddle the top
  frame run.
- Technique: production's existing nested-layer bevel (`bevelCss`), with three changes:
  1. Corners are **stepped in art pixels** instead of a smooth 45° clip.
  2. Faces and frames carry **8 small tiling pixel PNGs** (grime, rust, rivets).
  3. The host is **left unclipped**, so the plate and cursor marks can overhang it.
- Everything is drawn on one new whole-pixel unit, **`--ui-art`**. That is what keeps the art crisp at
  every width and at every UI-scale step.
- **Isolation by scope class.** All new rules sit under `.ui-bunker`, which in-scope surfaces put on
  their root. The inventory, the loading screen and the HUDs never carry it, so they keep the current
  CSS byte for byte. No legacy rule is edited.

## 2. Tokens (`UI_THEME` in `SharedStyles.ts`)

The existing tokens are unchanged, because the inventory and HUDs read them. New tokens are listed
below. Every hex the mockup hard-coded becomes one of these, so no component carries raw hex.

| Group | Tokens (camelCase → `--ui-kebab`) | Notes |
|---|---|---|
| Metal plate | `metal` `#4a4c40`, `metalLight` `#6a6d5a`, `metalShade` `#33352b` | Window/tooltip frame band. |
| Corrosion accent | `rust` `#7a5236`, `rustDark` `#58442a` | Decorative only, never semantic. Used for the texture PNG palettes and the slider ticks. |
| Brass | `brass` `#92764d`, `brassLight` `#b59a64` | Title-plate rim, status lamp, slider fill. Must not read as "warning". |
| Steel (Back) | `steel` `#3a3f3c`, `steelLight` `#5c6560`, `steelFrame` `#474e4a`, `steelShade` `#2a2f2c`, `steelHover` `#485049`, `steelFrameHover` `#7c8780` | The new `BACK` button variant. |
| Face shades | `buttonFaceShade` `#1f201a`, `buttonHoverShade` `#2f3428`, `buttonPressed` `#1d1e19`, `buttonFrameHot` `#666955`, `confirmFaceShade` `#1b241d`, `confirmFrameShade` `#2a3328`, `dangerFaceShade` `#2c241f`, `dangerFrameShade` `#33241f`, `steelFaceShade` `#262a28`, `panelShade` `#1d1e18`, `panelDarkShade` `#141914`, `rowActive` `#22281f`, `insetShade` `#2c2d25`, `thumbHover` `#6a6d58` | The 1-art-px dark line under each face's top edge, and frame variants. |
| Disabled | `disabledFace` `#1e1f1a`, `disabledText` `#50523f` | The disabled plate goes dead; no `opacity` or `filter` tricks. |
| Dims | `dimOverlay` `#0a0f0980`, `dimModal` `#0a0f099e`, `dimPause` `#0a0f09bd`, `dimDeath` `#300e0ca8` | 8-digit hex, so `UI_THEME` stays all-hex. Replaces the five different rgba literals. |
| Death | `deathTitleShadow` `#2c1210` | Drop line under YOU DIED; replaces the `#000` stroke. |

**Typography scale:** `UI_TYPE` is unchanged (caption 12, body 16, heading 20, title 24, display 48).
Window titles use `heading` on the plate, the dialog speaker uses `body` on a small plate, and YOU DIED
uses `display`. Text gets a 1-`--ui-line` hard drop line in `bgBlack` where it sits on texture. No new
sizes.

## 3. Pixel-art scaling strategy

- **New live var `--ui-art`** = `max(1, floor(scale × 2))` px. It is computed by a new pure `uiArtFor(scale)`
  and written by `applyUiScale()` beside `--ui-line`. JS reads it through `uiArtValue()`.

  | Scale | 0.75 | 1 / 1.25 | 1.5 / 1.75 | 2 / 2.25 | 2.5 | 3.75 |
  |---|---|---|---|---|---|---|
  | `--ui-art` | 1 px | 2 px | 3 px | 4 px | 5 px | 7 px |

  `uiScale.test.ts` gains a table for it.
- **Every frame metric is `artPx(n)`** = `calc(var(--ui-art) * n)`. That covers outline, frame band, recess,
  chamfer steps, rivet size and position, and texture `background-size`. Layout (padding, widths, type)
  stays in UI units (`uiPx`). As a result:
  - pixels are always whole screen pixels at every 0.25 step;
  - frame weight steps up at half-scale steps instead of tracking `u` exactly (the accepted trade-off).
- **Nothing stretches.**
  - Edges are hard-stop gradients.
  - Textures `repeat` at `N × --ui-art` with `image-rendering: pixelated`.
  - Rivets and the plate's points are anchored to corners or ends.

  Any width or height therefore renders the same corner art. This was verified at 120u/200u/300u and at
  scales 1, 1.25 and 2 in the mockup's component sheet.
- **Stepped chamfer** `steppedCorners(n, insetArt = 0)` sits beside `pixelCorners()`. Each corner drops the
  art pixels where `x + y < n`, so the diagonal is a staircase rather than an anti-aliased line. The
  plate's `pointedPlate()` polygon uses the same staircase.
- `--ui-slot-art` (4u, the slot sheet's pixel) is a different grid and stays as is. Slots are not
  re-themed.

## 4. Bevel technique (`bunkerBevelCss`)

This is the mockup's `bevel()`, restructured so that **the host is not clipped**. That lets the title
plate, cursor brackets and keycaps hang outside the frame without wrappers.

- **The element itself:** `position: relative; isolation: isolate; clip-path: none; background: none`.
  Content paints above both pseudos, which sit at z-index −1.
- **`::before`, the outline:** `inset: 0`, `clip-path: steppedCorners(n)`, flat `--bv-outline`.
- **`::after`, frame + recess + face:**
  - `inset: artPx(1)`, `clip-path: steppedCorners(n − 1)`.
  - `border: artPx(frame) solid transparent` carries the frame layers (lit top/left, shaded bottom/right,
    grime, rust, rivets), all `background-clip: border-box`.
  - `padding: artPx(recess)` carries `--bv-recess`.
  - The content box carries the face: face texture, the 1-art-px `--bv-face-shade` top line, then
    `--bv-face`.

  In every mockup bevel, chamfer − 1 − frame ≤ 0, so the face corner was already square and nothing is
  lost by drawing the face in the same pseudo.
- **States only swap the `--bv-*` vars:** `outline`, `frame-top`, `frame`, `frame-shade`, `recess`, `face`,
  `face-shade`. This is the same contract as today's `--bevel-*`.
- Config per component:

  | Component | chamfer `n` | frame | recess | frame texture | face texture |
  |---|---|---|---|---|---|
  | button | 3 | 2 | 1 | grime | grime-face |
  | small button | 2 | 1 | 1 | grime | grime-face |
  | mini (stepper) | 1 | 1 | 1 | grime | none |
  | window | 4 | 5 | 1 | rivets ×4, grime, rust | rust-bleed, grime-face, grid |
  | dialog box | 3 | 3 | 1 | small rivets ×4, grime, rust | grime-face, grid |
  | settings row / inset | 2 | 1 | 1 | none | grime-face |
  | toggle, slider track | 2 / 1 | 1 | 1 | none | none |
  | keycap | 2 | 1 | 1 | none | none |

## 5. Component inventory (all under `.ui-bunker`)

Class names stay the production names, so `menuEntryHtml`, `MenuNavigation` (which queries `.ui-btn`) and
the existing markup keep working. New pieces are marked **new**.

| Component | Classes | Notes |
|---|---|---|
| Button | `.ui-btn` + `--confirm`, `--danger`, **`--back`**, `--small`, `--mini`, `--disabled`, `--active`, `--pressed`, `:hover` | **New `ButtonVariant.BACK`**: a cooler steel plate with a pixel chevron, so a retreat reads without borrowing red. In-scope Back buttons switch from DANGER to BACK; Quit, Clear Data and Cancel stay DANGER. The cursor (`--active`) lights the outline and shows `.ui-corner-marks`, drawn as stepped art-px L-arms. Pressed moves down one `--ui-line` and inverts the frame light. |
| Window | `.ui-window` / `__header` / `__title` / `__body`, **`__meta`** | Riveted plate frame. `__header` becomes a slim strip at the top of the face. `__title` is the **pointed brass plate** that straddles the top frame run, left-aligned at `space-lg`. Built from `pointedPlate()` stepped polygons: outline, brass rim lit above the waist and shaded below it, `panelDark` fill. Its height is a fixed 18 art px, so the points never stretch. `__meta` is muted caption text after the title (e.g. `58/128`). |
| Modal | `.ui-confirm-modal`, `.ui-confirm-box.ui-window` | The window, with a stair-stepped hazard band (`hazard.png`) along the top frame run behind the plate. The backdrop is `--ui-dim-modal`. |
| Settings row | `.ui-settings-row` (+ `:has(.ui-btn--active)`) | Quiet inset strip. The row holding the cursor lights its frame and label (amber). |
| Toggle | **`.ui-toggle`** (+ `.on`) / `__knob` / `__label` | Replaces the ON/OFF `ui-btn--mini` toggles: a recessed slot with a sliding metal knob. Off: knob left, `OFF`. On: knob right in confirm green, `ON`. It keeps `ui-btn` so `MenuNavigation` still finds it. |
| Slider | **`.ui-slider`** (`--value`) / `__track` / `__fill` / `__thumb` | Display-only bar between the volume `–`/`+` minis. Brass fill in hard bands with rust ticks, and a riveted thumb. Input stays on the minis, so it is keyboard-only like today. |
| Keycap / hint strip | `.ui-keycap` (+ `__glyph`) | Stepped cap. Restyled only inside `.ui-bunker`; see §8 for the strip. |
| Dialog box | `.ui-dialog` / `__name` / `__text` / `__next` (replaces `.dialog-box`, `.dialog-name`) | Riveted frame. The speaker name sits on a small pointed plate. |
| Backdrop | `.ui-panel` (existing) | Grid tile over `--ui-bg`, plus a heavy corroded **screen bezel**: an `evenodd` stepped ring with corner rivets, drawn by `.ui-bunker.ui-panel::before/::after`. Only full-screen menu screens (SaveData, Settings, Guide, Credits) get it. The Title keeps its own background image, which is a hard constraint. |
| Display heading | **`.ui-display--death`** | `--ui-damage` text with a 1-art-px `bgBlack` outline plus a `deathTitleShadow` drop line. Replaces `-webkit-text-stroke #000`. |
| Map frame (large) | `.ui-map-frame--large` | Re-skinned to the bunker plate under `.ui-bunker` only. `COMPACT` (the minimap HUD) is untouched. |

**Shared helpers in `src/ui/styles/`**
- `artPx(n)`, `uiArtFor()`, `uiArtValue()`.
- `steppedCorners()`, `pointedPlate()`.
- `bunkerBevelCss(sel, cfg)`.
- `UI_BUNKER_CLASS = 'ui-bunker'`.
- **`windowHtml({ title, body, meta?, extraClass? })`**. Seven surfaces build windows, so the markup lives in
  one place, the same way `menuEntryHtml` does for buttons.

## 6. New assets

| File (`src/assets/sprites/ui/`) | Size (art px) | What |
|---|---|---|
| `32x32-grime-frame.png` | 32×32 | Pitting gathered in corrosion patches, plus a few light scratches. Frame bands. |
| `32x32-grime-face.png` | 32×32 | Sparser pitting for faces, kept light under text. |
| `32x32-rust-streak.png` | 32×32 | Short rust drips. Frame bands. |
| `48x20-rust-bleed.png` | 48×20 | Drips from a face's top edge, `repeat-x`. Windows only. |
| `5x5-rivet.png` | 5×5 | Window / bezel corner rivet. |
| `4x4-rivet-small.png` | 4×4 | Dialog corners, slider thumb. |
| `4x7-chevron.png` | 4×7 | BACK button glyph. |
| `8x8-hazard.png` | 8×8 | Stair-stepped 45° hazard stripe for the modal band. |

- **Production:** a new generator, `tools/ui-texture-generator/generate.mjs` (with a README), ported from the
  PNG half of the mockup's `make-assets.mjs`. It uses seeded noise plus ASCII sprite grids and a tiny
  zlib PNG encoder, so it has no dependencies. The texture palettes are sampled from `UI_THEME`, so
  retinting means editing the generator and rerunning it. The CSS half of the mockup generator
  becomes TS (`bunkerBevelCss` and friends).
- **References:** literal root-relative paths in one constants block in the new `BunkerStyles.ts`
  (`'/sprites/ui/5x5-rivet.png'`, …). `assetUsage.test.ts` scans string literals, so all 8 count as used.
  Total is about 2 KB.
- **Not shipped:** the mockup's own PNGs stay in `.dev/`.

## 7. Refactor plan (file by file)

**Foundation (no visible change by itself)**

1. **`src/ui/styles/SharedStyles.ts`**
   - Add the §2 tokens.
   - Add `uiArtFor`/`uiArtValue`, and write `--ui-art` in `applyUiScale()`.
   - Add `artPx`, `steppedCorners`, `pointedPlate`, `ButtonVariant.BACK = 'ui-btn--back'` and `windowHtml`.
   - `injectSharedUIStyles()` appends `bunkerStylesCss()` *after* the legacy block, so equal-specificity
     ties go to the bunker rules.
   - Existing rules are not edited.
2. **`src/ui/styles/BunkerStyles.ts`** (new leaf in `styles/`, no surface imports)
   - `bunkerBevelCss`, the asset path constants, and every `.ui-bunker …` rule from §5.
   - It explicitly resets the legacy properties that would otherwise leak through:
     - host `clip-path`/`background`;
     - disabled `opacity`/`filter`;
     - mini `outline`;
     - `.ui-btn` `max-width` (re-stated) and `transition`.

     Legacy selectors go up to (0,3,0), e.g. `.ui-btn--mini.on.ui-btn--active`. The bunker rules match
     that where needed with `.ui-bunker .ui-btn.ui-btn--mini…`.
3. **`src/__tests__/uiScale.test.ts`**: a table pinning `uiArtFor` per screen size.
4. **`tools/ui-texture-generator/`** (new) and **`src/assets/sprites/ui/*.png`** (8 files).

**Surfaces.** Each one adds `UI_BUNKER_CLASS` to its root and deletes the local CSS it no longer needs.

5. **`screens/TitleScreenUI.ts`**: root class only. Background and logo are untouched (hard constraint).
6. **`screens/PauseScreenUI.ts`**: root class; build the window with `windowHtml`; dim `rgba(7,8,4,.9)` →
   `--ui-dim-pause`.
7. **`screens/SettingsScreenUI.ts`**:
   - ON/OFF minis → `.ui-toggle`, and drop the local `.ui-settings-toggle`.
   - Volume row → `–` mini, `.ui-slider`, `+` mini, value.
   - Window via `windowHtml`; Back → `ButtonVariant.BACK`.
8. **`screens/SaveDataScreenUI.ts`**: window via `windowHtml`; Back → BACK; `new ConfirmModal(UI_BUNKER_CLASS)`.
9. **`screens/DeathScreenUI.ts`**: `.death-heading` → `.ui-display--death` (removes `#000`); dim →
   `--ui-dim-death`.
10. **`screens/GuideScreenUI.ts`**:
    - The hand-rolled `.guide-body` and `.controls-legend` bevels → `windowHtml` and a `.ui-settings-row`-style
      inset.
    - `makeLegendKey`'s round inline-styled keys (`border-radius: 50%`) → stepped `.ui-keycap` caps.
    - Back → BACK.
11. **`screens/CreditsScreenUI.ts`**: content in a `windowHtml` window with the heading on the plate;
    Back → BACK.
12. **`overlays/ChestOverlay.ts`**:
    - The two bare `.chest-section__label` sections become two `windowHtml` windows: the chest's name, and
      `Inventory` with the `n/m` count in `__meta`.
    - The ItemGrid panels and cells inside them are unchanged.
    - Dim `rgba(0,0,0,.55)` → `--ui-dim-overlay`.
    - The hold-to-take ring (a `border-radius`/`conic-gradient` ring) is gameplay feedback, not chrome. It is
      left alone and noted as a follow-up.
13. **`overlays/DialogOverlay.ts`**: `.dialog-box` / `.dialog-name` → `.ui-dialog` / `__name` plate; dim →
    `--ui-dim-overlay`. Portrait animation is unchanged.
14. **`overlays/MapOverlay.ts`**: root class (re-skins the LARGE frame and the label/legend chips); dim
    `color-mix` → `--ui-dim-pause`. Canvas drawing is untouched.
15a. **`components/ItemTooltip.ts`, `components/ScrollBar.ts`** (human decision Q2): re-themed **globally**, not scoped. `.ui-atip` → bunker tooltip bevel (stepped frame, grime face; the tail becomes a stepped art-px notch); `.ui-scrollbar` → recessed stepped rail + riveted metal thumb. The inventory's tooltips and scrollbars change with them — accepted. `InventoryOverlay.ts` is still not edited; its `inv-action-popup` overrides must keep working (checked in the after shots).
15. **`components/ConfirmModal.ts`**: `constructor(rootClass = '')`, following `AnchoredTooltip(extraClass)`;
    backdrop rgba → `--ui-dim-modal` under the scope only.
16. **`MenuKeyHintHUD.ts`**: toggles `UI_BUNKER_CLASS` on `#global-key-hint` when the winning
    `HintSource` is `SCREEN`, `STORY` or `MAP` (see §8 and Q1).

**Deliberately unchanged:**

| File | Why |
|---|---|
| `components/Popups.ts` | `showWarningPopup` is Pixi world text (WorldTooltipSystem, Pipeline A), and `showHealPopup` is HUD text. |
| `CutsceneOverlay.ts` | Out of scope (human decision). |
| `BootOverlay.ts`, `InventoryOverlay.ts` | Hard constraints. |
| `ItemGrid.ts`, `SlotCell.ts` | Shared with the inventory. |
| All of `huds/` | Out of scope. |

**Implementation order:** each step is reviewable and passes `npm run build` on its own.

| Step | Contents | Approx. size |
|---|---|---|
| (a) | Foundation 1–4 | ~500 lines, mostly CSS |
| (b) | Menu screens 5–11 + ConfirmModal 15 | — |
| (c) | Overlays 12–14 + hint strip 16 | — |
| (d) | After shots and verification | — |

## 8. Inventory / loading-screen isolation

- **Mechanism:** every new rule is `.ui-bunker`-scoped, and no legacy selector, token value or function
  (`bevelCss`, `pixelCorners`, `FRAME_GRAIN_*`, `UI_GRAIN`, `.ui-keycap`, `.ui-inset`, `.ui-panel*`) is
  modified. The inventory root and its own `new ConfirmModal()` (no `rootClass`) never carry the class, so they
  resolve exactly the CSS they do today. **Exception (human decision Q2):** the tooltip and scrollbar are
  re-themed globally, so those two pieces inside the inventory do change.
- **Detached DOM:** ConfirmModal, the tooltip and popups mount on `#game-container`, not inside the screen
  that opens them, so scoping by parent element can't isolate them. That is why ConfirmModal takes an
  explicit `rootClass`.
- **Shared singletons:** the key-hint strip is one element shown for every surface. It opts in only for the
  `SCREEN`, `STORY` and `MAP` sources. `INVENTORY` (which the chest also uses) and `GAMEPLAY` keep today's
  caps.
- **Loading screen:** `BootOverlay` imports nothing that changes.
- **Verification:**
  1. Rerun `.dev/ui-mockups/_tools/shoot-before.mjs` into `.dev/ui-mockups/after/`.
  2. Pixel-diff `inventory.png` and `loading.png` against `before/`. Use a small Puppeteer canvas diff,
     masking the dimmed world behind the inventory, because world state isn't deterministic.
  3. Also capture an inventory shot with the Sort confirm open, and a gameplay frame with the hint strip.
     All of them must match, apart from the tooltip/scrollbar regions (Q2).

## 9. `AGENTS.md` changes (Phase 3 preview)

The `### UI` rules are replaced, not appended to:
- Themed surfaces put `UI_BUNKER_CLASS` on their root, and detached components take it as `rootClass`. New
  screens use `windowHtml()` and `menuEntryHtml()` and never hand-roll a bevel.
- Pixel-art chrome is sized in `artPx()` (`--ui-art`), never `uiPx`, and textures repeat at N×`--ui-art`
  with `pixelated` rendering. Nothing stretches.
- The "there is no secondary, every back is danger" rule becomes: Back = `ButtonVariant.BACK`, and DANGER is
  for destructive actions and exits.
- UI textures are generated by `tools/ui-texture-generator/`. Edit the generator, never the PNGs.
- The inventory (and anything it renders: tooltip, scrollbar, its ConfirmModal) is on the legacy chrome.
  Don't add `.ui-bunker` to it without a dedicated task.

## 10. HUD follow-up ideas (not implemented)

- Minimap `ui-map-frame--compact` → bunker plate with a small rivet set, to match the full map.
- Stat card and slot bar → stepped chamfers and `--ui-art` outlines. The bars' hard-stop fills already fit.
- `GameKeyHintHUD`'s round keys and the inventory's Q/E caps → stepped `.ui-keycap`, once the inventory
  migrates.
- The chest's hold ring → stepped square progress frame.
- World tooltip (Pixi) → a 9-slice Pixi `NineSliceSprite` from the same PNG palette.

## 11. Open questions — answered 2026-10-03

- Q1 → accepted: the chest's key hints stay legacy until the inventory migrates.
- Q2 → **re-theme ItemTooltip and ScrollBar** ("those aren't inventory specific"). The inventory's tooltip and scrollbars change accordingly; isolation in §8 now covers the inventory's own chrome, ConfirmModal and hint strip only.
- Q3 → Back = steel `ButtonVariant.BACK`.
- Q4 → slide toggles + volume slider.

Original questions:

1. **Hint strip in the chest.** The chest writes `HintSource.INVENTORY`, so under the plan above its key
   hints keep the legacy caps. *Recommendation:* accept for now and theme both when the inventory
   migrates. The alternative is a new `HintSource.CHEST`, which needs no inventory edit.
2. **ItemTooltip and ScrollBar** are inventory-only today, so re-theming them would change the inventory.
   *Recommendation:* leave them; they get themed with the inventory.
3. **Back buttons move from red (DANGER) to steel (BACK).** That changes a documented rule. OK?
4. **Settings toggles become slide toggles, and volume gets a slider bar** (the slider is display only;
   `–`/`+` still drive it). OK?

## 12. Inventory & gameplay HUDs (Phase 1b) — DRAFT, awaiting review

Scope was added by the human on 2026-10-03. It supersedes the original "inventory must stay unchanged"
and "HUDs out of scope" constraints.

- **Mockups and shots:** `.dev/ui-mockups/bunker-grime/{inventory,hud}/` and `shots/`, generated by
  `bunker-grime/_gen/make-inventory.mjs` and `make-hud.mjs`.
- **Full notes:** `inventory/DESIGN-NOTES.md` and `hud/DESIGN-NOTES.md`. They are the detailed spec; this
  section is the summary.
- **Technique proof:** the mockups already use the §4 production bevel (unclipped host, `::before`
  outline, `::after` frame/recess/face), so the technique is proven in place.

### 12.1 Shared slot cell (one skin for grid, armor row, weapon bar, chest, SlotBarHUD)
- **Implementation:** `SlotCell.ts` gets `bunkerBevelCss('.slot-cell', chamfer 2, frame 1, recess 1)`.
  The ring is CSS in `--ui-art`.
- **Retire the slot and rarity sprites:** `16x16-inventory-slots.png` and `rarity-outlines.png` go, along
  with their atlas JSON and `spriteAtlas` load-list entries. Their pixel is 4u, twice as coarse as the
  rest of the bunker chrome.
- **Rarity:** one token per tier, shared with the tooltip's rarity text.
- **States:**

  | State | Classes | Look |
  |---|---|---|
  | Empty / occupied | `slot-cell`, `:has(.slot-cell__icon)` | Plain cell; brighter bevel when occupied |
  | Lit (grid cursor, slot-bar cursor, HUD active slot) | `.slot-cell--lit` | Bone outline and bone bevel, so it can't be confused with legendary gold |
  | Pending-equip destination | `.destination` | Lit plus an inner brass ring |
  | Rarity | `__rarity--{tier}` | Coloured 1-art-px band; legendary adds corner pips |
  | Dimmed | `.dimmed` | Filter only, no opacity |
  | Inactive / void | `inv-cell--inactive`, `inv-cell-void` | Flat box / faint stepped hollow |
  | Qty, slot number | `__qty`, `__key` | Hard drop line; `qty-bump` |
  | Empty gear slots | 4 new 16×16 silhouettes | Boots gets its own silhouette |

### 12.2 Inventory overlay
- **Frames:** riveted plates, square at the top-left so the tabs sit flush.
- **Tabs:** stepped chips. The active tab is the frame's plate pulled up with a brass top line. The Q/E
  caps are unchanged.
- **Grid well:** sunken, lit bottom-right.
- **Capacity badge:** a corner plate. Optional `--near` (≥90%, brass) and `--full` (danger) states.
- **Portrait:** sits in a recessed bay.
- **Tooltip:** the bunker frame with a stepped tail, a rarity chip, and multiplier lines in green.
- **Action popup:** keycap rows.
- **Sort confirm:** the themed `ConfirmModal`, with plate and hazard band.
- **Monsterdex:** inset cards. A boss card gets a rusted danger plate, a `BOSS` chip and the skull.
- **Journal:** a "field notebook" empty state with ruled page, margin rule, stamped `NO ENTRIES` and a
  hint line.

### 12.3 Business-logic contract (restyle only; no handler changes)
- **Kept exactly:**
  - Every class, element and nesting the JS reads or toggles: `.cursor`, `.slot-cell--lit`,
    `.destination`, `.dimmed`, `inv-cell*`, `gear-slot`, `inv-slot-entry`, `.inv-tab(.active)`.
  - The `.ui-keycap` siblings of the active tab (measured by `syncTabScroll`).
  - `.inv-scroll-pane` and `.ui-scrollbar*`, `#hud-slot-bar > .hud-slot-row > .slot-cell`, and `.ui-atip`
    with its placement classes.
- **Geometry constants unchanged:**
  - `SLOT_CELL_U` 64, `SLOT_GAP_U` 8, `SLOT_ICON_INSET_U` 8, `SLOT_ART_U` 4.
  - `GRID_COLS` 6, `VISIBLE_ROWS` 3, `GRID_PANEL_CHROME_U` 5.
  - `SECTION_GAP_U`, `FRAME_SPLIT_GAP_U`, `SCROLLBAR_WIDTH_U`.
  - Portrait sizes, `FRAME_WIDTH_U` 450, `SHORT_FRAME_HEIGHT_U` 298, tooltip tail sizes.

  The chrome sits inside the existing padding at every scale.
- **The one CSS sum that changes:** `.inv-frame--short { margin-bottom }` uses `artPx(6) × 2`.
- **Presentation-only markup changes:**
  - a `.inv-portrait-bay` wrapper;
  - a `gear-silhouette` class plus a boots entry;
  - the Journal markup replaces `renderStubTab('Journal')`;
  - rarity via a class instead of inline colour;
  - `inv-dex-card--boss`;
  - `new ConfirmModal(UI_BUNKER_CLASS)`;
  - optional capacity `--near`/`--full`.

### 12.4 Gameplay HUDs
- **SlotBarHUD:** no change beyond `SlotCell` (no backing panel).
- **StatHUD (revised in review: no plate, the card floats over the world):**
  - Each bar: a dark outer ring (legibility on bright grass), a thin light rim (`hudBarOutline`
    `#8a8d7c`, never white), and a dark inner ring that doubles as the near-black empty track.
    1-art-px cut corners.
  - Fill: the existing two-tone hard-stop `statBarFill` ramps; subtle ticks.
  - Damage keeps the pale HP ramp. Heal and exhaust turn the rim ivory. **Check in C5:** at scale 1.25
    the heal flash is subtle next to the grey rim; brighten it if needed.
  - Unchanged: `--meter-u`, `--stat-hud-width`, meter heights, and the flash classes.
  - `STATUS_CELL_BORDER_LINES` and `STATUS_ICON_INSET_PX` become unused; delete them.
- **BuffIcons:** the same thin-outline language, with no plate. Afflictions get a red rim. The
  `--buff-border`/`--buff-fill`/`--remaining` names are kept.
- **MinimapHUD (fixed px, not UI-scaled):**
  - COMPACT bezel = bunker bevel at a pinned 2 px art pixel, so `MAP_FRAME_INSET_PX[COMPACT]` 6 still
    holds.
  - Brass compass notches.
  - Blips become stepped plus-squares (the `border-radius` is removed).
  - The radar badge becomes a riveted tab with a new 10×10 `hud-radar-badge.png`.
- **New tokens:** `hudBarOutline`, plus those listed in `hud/DESIGN-NOTES.md`. The plate tokens are dropped.
- **New assets** (all from `tools/ui-texture-generator/` → `src/assets/sprites/ui/`):
  `16x16-silhouette-{headgear,vest,boots,backpack}.png`, `hud-radar-badge.png` (to be renamed
  `10x10-radar-badge.png`).

### 12.5 Isolation, revised
§8's inventory isolation is retired. The inventory and HUDs migrate in chunks C4/C5. The loading screen
stays untouched. Legacy chrome (`bevelCss`, `pixelCorners` uses, `FRAME_GRAIN_*`, `UI_GRAIN`, the slot
sprites) is deleted in the chunk that removes its last consumer. Once everything has migrated, the
`.ui-bunker` scope becomes the default, and the class itself can be retired in a final cleanup.

### 12.6 Decisions (human, 2026-10-03)
1. Retire the slot/rarity sprites for CSS rings → **"Yes - agreed"**.
2. Capacity badge `--near` (brass, ≥90%) / `--full` (danger) → **"Yes"**.
3. Stat card → ~~"Plated, yes"~~ **reversed in review**: "I want to keep them floating above the game, I don't need a border or background color! Maybe we need thing borders around the existing bars" (ref `bunker-grime/hud/ref-stat-bars-human.png`). → No plate; each bar gets a thin light outline + dark outer ring, cut corners, near-black track, the existing two-tone ramps. §12.4 updated when the revised mockup lands.
4. Minimap follows the UI scale → **"YES, follow-up task"** (separate task after C5; JS geometry
   `MINIMAP_TILE_PX`/`BEZEL_PX`/`MAP_FRAME_INSET_PX[COMPACT]` by `uiArtFor(scale)/2`; respects §0).
5. Area-name plate under the minimap → **"No, not needed for minimap"** (not built; drop `.minimap-name`).

## 13. Remaining surfaces (audit 2026-10-03) — DRAFT, awaiting review

- **Mockups and shots:** `.dev/ui-mockups/bunker-grime/extras/` and `shots/`, generated by
  `_gen/make-extras*.mjs`.
- **Full spec per surface:** `extras/DESIGN-NOTES.md`. This section is the summary.
- **No new PNGs.** These surfaces reuse the 8 bunker textures and the existing HUD sprites.
- **Naming:** the mockup's `--ui-px` is production's `--ui-art`.

### 13.1 Guide / How to Play (`screens/GuideScreenUI.ts`) — chunk C2
- **Layout:** `windowHtml({ title: 'How to Play' })` with a two-column body (Controls / Survival tips).
- **Control rows:** `.guide-control`, a fixed 64u key column plus the label. Keys are
  `keycapHtml(action, {STATIC, small})`, so they follow rebinds. A new `.ui-keycap--wide` covers "Arrows".
- **Legend:** `.controls-legend` becomes a bunker inset. `makeLegendKey` drops its round inline
  `cssText` for `.guide-key` (40u, chamfer 3, frame 2); action keys get the confirm face.
- **Keep:** `SIZE`/`GAP`/`SUBLABEL_U`, the absolute positions, and the `.guide-content` arrow scroll
  (`SCROLL_STEP_U`). Arrow glyphs become stepped/`crispEdges`.
- **Back:** BACK. At 720p the content just fits; it still scrolls at smaller steps (§0).

### 13.2 Credits (`screens/CreditsScreenUI.ts`) — chunk C2
- **Layout:** `windowHtml({ title: 'Credits' })` fills down to just above Back.
- **Scrolling:** the body is `.credits-content` plus `scrollBarHtml()`, synced on each scroll step. This
  replaces the native scrollbar.
- **Section headings:** `.section-title` becomes a stencil label between rule lines.
- **Version line:** `.credits-version` loses its `!important` trio.
- **Keep:** `SCROLL_STEP_U`.

### 13.3 Full-screen map (`overlays/MapOverlay.ts`) — chunk C3
- **Area pins (human):** the production red pixel-art pin (`MapOverlay` pin grid, 5×6, 2px) stays
  unchanged. The label sits right on top of it, and the current-area pin moves off the player mark so the
  mark doesn't cover it. Mockup revised.
- **Frame:** `.ui-map-frame--large` becomes a bunker plate at a **pinned 2px art pixel**
  (1 outline + 4 band = 10px). `MAP_FRAME_INSET_PX[LARGE]` 10 still holds, with small rivets.
  - `mapFrameCss` takes the art pixel as a parameter, so LARGE and the minimap's COMPACT (§12.4) stay one
    family.
- **Labels and legend:** `.map-overlay__label`/`__legend` become 1-step stepped metal plates; the current
  area gets a brass rim (`--here`).
- **Reticle:** centre hairlines move to `--ui-line`. `RETICLE_CELL_PX` 48 stays fixed (canvas px).
- **Veil:** `--ui-dim-pause`.
- **Keep:** `FRAME_MARGIN_U`, `HINT_STRIP_RESERVE_U`, the screen/canvas/label DOM, the DEBUG click handler.
- **Optional:** a "Field map" title plate (`.map-overlay__plate`) — decision §13.9-2.

### 13.4 Game key-hint grid (`huds/GameKeyHintHUD.ts`) — chunk C5
- **Badge:** the round green badge becomes a **stepped 20u cap in confirm green**, hanging 4u off the
  icon's bottom-left. Green still means "this press works".
- **Off cells:** the icon art keeps `opacity 0.3 + grayscale` (it is art, not a plate).
- **Remove:** `border-radius: 50%` and the raw `UI_THEME` interpolation.
- **Keep:** `ICON_U`, `ICON_GAP_U`, `KEY_BADGE_U`, the 2×2 grid, the `currentHtml` diffing.
  `KEY_GLYPH_LIFT_PADDING_EM` is likely replaced by `text-box: trim-both cap alphabetic`.

### 13.5 Location card + transition fade (`systems/world/TransitionSystem.ts`) — chunk C3
- **Move the presentation out of the system:** the inline styles go to a new `ui/components/LocationCard.ts`.
  `systems/` doesn't own CSS; `index.ts` wires both.
- **Card:** a pointed name plate at title size, then a `__danger` strip reading "DANGER LEVEL" + the tier
  in `DIFFICULTY_COLORS` + 6 pips lit up to the tier. Hostile and above use the danger-tinted rim.
- **Fade:** `--ui-bg-deep` instead of `#000`.
- **Remove:** `'#888'` → `--ui-text-dim`; the raw 20px/13px sizes and the fake bold.
- **Keep:** `FADE_MS`, `LABEL_FADE_MS`, the `UILayer.SCENE_FADE`/`SCENE_FADE_LABEL` z-indexes, and the
  top offset.

### 13.6 Heal popup (`components/Popups.ts`) — chunk C5
- `-webkit-text-stroke #000` + fake bold → a hard 1-art-px `bgBlack` outline plus a drop line. The fill
  stays `confirmText`.
- `.game-text` in `src/style.css` keeps its documented pure white/black (world-legibility text).

### 13.7 World-space Pixi UI — chunk C6, **Option C (Bunker) chosen**
- **Mockup:** `extras/shots/world-ui.png` (final). The options page `world-ui-options.png` is kept for
  history. The full spec, including sizes, the per-file Pixi plan and risks, is in
  `extras/DESIGN-NOTES.md` §13.7.
- **Look:** every bubble and bar gets a `bgBlack` outer ring (the grass-contrast fix), a lit metal rim, a
  recess and a grime face. Text is ivory with a hard drop line. Checked on bright grass and a dark
  interior.
  - Prompts carry a stepped key cap instead of `(D)`.
  - Warnings use the danger frame.
  - The tail is a stepped notch.
- **Boss name is EXEMPT** (human): it stays as today, white text with a 1-world-px black stroke and no
  plate, border or background. A comment pins this decision. It only moves to clear the taller boss bar.
- **Bars:** enemy, dog and deer bars are 6 bubble px tall; the boss bar is 7, with ticks. Overheat is
  amber going to red-bright, with an ivory rim on lockout. The roll-cooldown bar is spec'd but has no host
  in the code today. All are drawn in bubble px, counter-scaled like the bubble.
- **Damage numbers:** token colours (enemy = `text`, crit = amber with no fake bold, taken =
  `statBarHpFlashLit`) with a `bgBlack` stroke. No plate.
- **Implementation:**
  - New world-zoom textures from `tools/ui-texture-generator/`: `9x9-world-bubble(-warn).png`,
    `5x5-world-keycap.png`, `8x4-world-tail(-warn).png`.
  - `NineSliceSprite` (nearest) in `WorldTooltipSystem`.
  - `BarRenderer.drawBar(BarStyle)` and `BAR_STYLES` from `UI_THEME` through `hexToPixi()`
    (`constants.ts`).
  - `HeatBar`, the `EnemySystem` boss bar, and `DamageNumberSystem` styles.
  - The `WorldTooltipSystem` "pure #000/#fff" rationale is superseded and gets deleted.
- **Risks:**
  - Bars are about 1.5× taller on screen.
  - NineSlice must snap to whole px.
  - At 1080p the bubble pixel (4) is heavier than `--ui-art` (3), because the bubble rounds `uiScale·2`
    while `--ui-art` floors it. Align the two in C6, per §0.

### 13.8 Dialog sign variant (`overlays/DialogOverlay.ts`, `showSign`) — chunk C3
- A `ui-dialog--sign` modifier: the phase-1 `.ui-dialog` with **no name plate**, and a hazard band across
  the top frame run ("posted notice").
- Optional `__pages` "1/2" caption from StoryOverlay's frame index — decision §13.9-3.

### 13.9 Decisions (human review, 2026-10-03)
1. World-space Pixi UI → **C (Bunker)**: "use Option 3! "Bunker" . Accept for the boss name popup, boss name needs to still be white text (no border or background)". The boss name keeps today's white text, with no plate. Everything else gets the Bunker treatment, with legibility over grass as an explicit check. §13.7 is updated when the final mockup lands.
2. "Field map" title plate → approved as mocked ("if not mentioned, looks good").
3. Sign "1/2" page counter → approved as mocked.
4. Full-screen map → "preserve the "red pin" little pixel art ... Little orange dots are too hard to see". The production pixel-art area pin stays (`MapOverlay` pin grid); the mockup is being revised.

### 13.10 Cross-agent reconciliation (decided here)
- **ScrollBar:** one global component, so the inventory agent's version wins: a recessed stepped rail
  with a metal grip thumb, sized to `SCROLLBAR_WIDTH_U`. The extras version (riveted grip) is visually the
  same family. Credits and Monsterdex use the same `scrollBarHtml()`.
- **Keycaps:** theme.css `.ui-keycap` everywhere. The only extra colourways are the green
  game-key badge (13.4) and `.ui-keycap--wide` (13.1).
- **Tokens:** the tokens the extras and HUD mockups introduced fold into §2 in chunk C1:
  - `insetShade` (already listed);
  - `hudBarOutline` and the other HUD tokens in `hud/DESIGN-NOTES.md`;
  - per-tier rarity tokens;
  - option B's world tokens, only if B is chosen.
- **Map frames:** LARGE (13.3) and COMPACT (12.4) both come from `mapFrameCss(size, chamfer, artPx)`
  with a pinned px art pixel, so the fixed `MAP_FRAME_INSET_PX` keeps holding.

## 14. Chunked migration plan (supersedes the §7 "Implementation order")

C1 foundation · C2 menu screens · C3 overlays + shared components · C4 inventory · C5 gameplay HUDs ·
C6 world-space alignment (approved items only). Each chunk passes `npm run build`, ships before/after
shots, and leaves no dead legacy CSS behind once its last consumer has migrated.
