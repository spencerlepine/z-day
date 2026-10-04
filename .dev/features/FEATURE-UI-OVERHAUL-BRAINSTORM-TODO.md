# Feature: UI Theme Overhaul (menus, screens, overlays)

## Status tracker (this file is the task's memory)

This task runs over multiple sessions, and this file is the only state that carries between
them. Keep it current.

| Phase | Status |
|---|---|
| Phase 1: Theme mockups | [DONE] |
| Phase 1b: Inventory + HUD mockups (Bunker) | [DONE] |
| Phase 1c: Remaining-surface mockups (Bunker) | [DONE] |
| Phase 2a: Technical design doc | [DONE] |
| Phase 2b: Implementation (chunks C1–C6) | [IN-PROGRESS] |
| Phase 3: AGENTS.md guardrails | [TODO] |

Statuses are `[TODO]`, `[IN-PROGRESS]` and `[DONE]`. Mark a phase `[DONE]` only when the human
has signed off at its STOP checkpoint.

**Session protocol:**

1. **Start:** read this whole file, including the session log. Resume the first phase that isn't
   `[DONE]`. Don't redo finished work. Check the artifacts the log points to.
2. **Begin a phase:** set it to `[IN-PROGRESS]` in the tracker *and* in that phase's heading.
3. **While working:** after each meaningful step, append a dated entry to the session log. Say
   what was done, which artifacts were produced (with paths) and what comes next.
4. **Human decisions:** record every decision the human makes at a checkpoint (chosen variant,
   design approval, change requests) under "Decisions", word for word where possible.
5. **End:** a session should end with its phase either `[DONE]` or untouched. If it has to stop
   mid-phase, leave the phase `[IN-PROGRESS]` and write a log entry that a fresh agent can resume
   from without any other context. List completed sub-steps, the exact next step, and any
   open questions.

### Decisions

- 2026-10-03: "Don't worry about cut-scenes, that's out of scope." — CutsceneOverlay chrome dropped from scope.
- 2026-10-03: Phase 1 sign-off. Recommendation was "D (Bunker Grime), borrowing E's pointed title plate for window headers". Human: "I agree. Bunker grime is excellent. Proceed!" — chosen theme = bunker-grime + iron-gothic's pointed title plate.
- 2026-10-03: Final sign-off on the revised 1b/1c shots: "Looks good. Proceed." → Phase 1b/1c [DONE]; Phase 2b starts at chunk C1.
- 2026-10-03: Review feedback on 1b/1c mockups (human): "1. I don't like the look of the new statbarHUD - I want to keep them floating above the game, I don't need a border or background color! Maybe we need thing borders around the existing bars" (reference image saved as `bunker-grime/hud/ref-stat-bars-human.png`: thin light outline, dark separator, two-tone lit fill, near-black track) → **reverses §12.6-3: no plate**. "2. Full-screen map -> I like it overall, but preserve the "red pin" little pixel art. I liked that. Little orange dots are too hard to see. Otherwise, design looks good". "3. World-space UI, use Option 3! "Bunker" . Accept for the boss name popup, boss name needs to still be white text (no border or background)" → §13.9-1 = **C (Bunker)**, boss name exempt (white text, no plate). "Otherwise, if not mentioned, looks good!" → everything else approved; §13.9-2/3 (map title plate, sign page counter) not mentioned → treated as approved as mocked.
- 2026-10-03: Phase 1b decisions (design §12.6): "1. Replace the old slot and rarity-outline sprites with CSS frames? [Yes - agreed]" · "2. ...capacity badge... [Yes]" · "3. Stat card... [Plated, yes]" · "4. Make the minimap follow the UI scale as its own follow-up task? [YES, follow-up task]" · "5. Add an area-name plate under the minimap? [No, not needed for minimap]".
- 2026-10-03: Standing constraint (human): "i did an audit recently for my game to be responsvie and have good scaling of the elements for different screen sizes ... this agent needs to preserve that! Whenever we are implementing and designing, we should keep in mind the existing responsiveness ... There's alway a minimum size like 4:3 ratio ... but we need to keep in mind the larger and dynamic size/scaling overall." → design doc §0 (no new sizing mechanism; viewport verification matrix 844×390 … 3840×2160 + narrower-than-4:3 for every chunk).
- 2026-10-03: Scope expanded (human): "go back to phase one and generate mock ups for the inventory UI. This is actually a critical component of my game" — InventoryUI (Inventory tab incl. armor slots AND the slot bar, "a lot of game business logic for button clicks and equipping items, keep that in mind"; Monsterdex tab; Journal tab), MenuSlotBarHUD (= `SlotBarHUD`), MiniMapHUD, StatBarsHUD (= `StatHUD`), all in the Bunker style and consistent. "write everything to the design doc ... the design doc can be written even before I approve it." → The inventory and these three HUDs are now IN scope (supersedes the "never plan/implement inventory" and "HUDs out of scope" constraints). Loading screen remains untouched.
- 2026-10-03: Human paused implementation: "I have another feature for Phase 1 and design - please come to a stopping point and pause. Mark Implementation TODO".
- 2026-10-03: Design §11 answers (= design approval): "1. The chest uses the inventory's key-hint source - I'll take your recommendation then" · "2. No, update tool-tip and scrollbar, those aren't inventory specific." · "3. Back buttons to steel - that's good. I didn't like red anyways" · "4. Settings toggles - that's good, use sliders!" → chest hints stay legacy; ItemTooltip + ScrollBar ARE re-themed globally (so the inventory's tooltip/scrollbars change — accepted by the human; InventoryOverlay.ts itself is still not edited); BACK = steel; slide toggles + volume slider.

### Session log

Append entries as `- YYYY-MM-DD: <what was done> · artifacts: <paths> · next: <step>`.

- 2026-10-03: Phase 1 started. Read required material + 7 concept images. Captured 16 "before" shots at 1280×720 from the dev server (cutscene excluded — human: "Don't worry about cut-scenes, that's out of scope"). Built shared mockup scaffold: identical markup for all variants, only `<slug>/theme.css` (+ optional `theme.js`/`assets/`) differ. Tooling needs `npm install` in `tools/browser-play-tester` and runs headless-shell Chrome (full Chrome fails on this host: libcups symbol). · artifacts: `.dev/ui-mockups/before/*.png`, `.dev/ui-mockups/_shared/{base.css,scale.js}`, `.dev/ui-mockups/_tools/{shoot-before,build-pages,shoot-mockups,contact}.mjs` · next: build 5 variants (field-terminal, salvage-plate, ordnance-brass, bunker-grime, iron-gothic), shoot them, build gallery `index.html`.
- 2026-10-03: Built and shot all 5 variants (each has `README.md` with technique/risks): A field-terminal (CSS-only, S), B salvage-plate (9-slice PNG border-image, M), C ordnance-brass (JS per-element SVG, L), D bunker-grime (stepped clip-path + tiled texture PNGs, M), E iron-gothic (text pixel grids → SVG data-URI 9-slice, S–M). Proposed new live var `--ui-px` = max(1, floor(scale×2)) px as the art-pixel unit. Gallery verified (61 images, none broken). Reported comparison table + recommendation to human. · artifacts: `.dev/ui-mockups/<slug>/{theme.css,*.html,shots/*.png,README.md}`, `.dev/ui-mockups/index.html` · next: WAIT for human to choose a variant/hybrid or request another round; record the choice under Decisions, then mark Phase 1 [DONE] and start Phase 2a.
- 2026-10-03: Phase 1 [DONE] (choice under Decisions). Phase 2a: surveyed every in-scope surface + what InventoryOverlay renders (ConfirmModal, AnchoredTooltip, ScrollBar, keycaps, hint strip — tooltip/scrollbar are inventory-only; warning popup is Pixi). Wrote the design doc: `.ui-bunker` scope class (no legacy rule edited), unclipped-host stepped bevel, `--ui-art` = max(1, floor(scale×2)) px, 8 PNGs in `src/assets/sprites/ui/` from new `tools/ui-texture-generator/`, `ButtonVariant.BACK`, `windowHtml()`, file-by-file plan, 4 open questions (§11). · artifacts: `.dev/features/FEATURE-UI-OVERHAUL-DESIGN.md` · next: WAIT for human approval of the design + answers to §11; then mark Phase 2a [DONE] and implement step (a).
- 2026-10-03: Phase 2a [DONE] (answers under Decisions; design doc updated: ItemTooltip + ScrollBar re-themed globally, §7 item 15a). Started 2b step (a), then PAUSED by the human (Phase 2b reset to [TODO]). Done so far, all build-green (`tsc` + `assetUsage`/`uiScale` tests pass): `tools/ui-texture-generator/{generate.mjs,README.md}` (output verified byte-identical to the mockup PNGs); in `SharedStyles.ts`: the Bunker `UI_THEME` tokens, `uiArtFor()` + `--ui-art` written in `applyUiScale()`, `ButtonVariant.BACK`. The 8 PNGs were deliberately NOT left in `src/assets/sprites/ui/` (nothing references them yet → `assetUsage.test.ts` would fail); regenerate with `node tools/ui-texture-generator/generate.mjs` in the same change that adds `BunkerStyles.ts`. Implementation notes for resuming: put `artPx`/`steppedCorners`/`pointedPlate`/`bunkerBevelCss`/`windowHtml`/`UI_BUNKER_CLASS`/`injectBunkerStyles()` in a new `src/ui/styles/BunkerStyles.ts` that imports SharedStyles one-way (`injectBunkerStyles` calls `injectSharedUIStyles` first so the bunker sheet lands after the legacy one); export the grid tile path from SharedStyles (`TILE_SRC` is private today); bevel host unclipped (`::before` outline, `::after` frame border-box + recess padding-box + face content-box), with `--bv-glyph`/`--bv-band` layer slots for the BACK chevron and the modal hazard band; tooltip host stays `position: fixed` (bevel `pos:false`), tail becomes a stepped art-px polygon; map LARGE frame pins `--ui-art: 2px` locally so `MAP_FRAME_INSET_PX` (10px) still holds. · next: human is adding another feature to Phase 1/design — wait for it before resuming 2b step (a).
- 2026-10-03: Phase 1b started (inventory + HUDs, Bunker style). Captured before shots: `before/{hud-gameplay,inv-items,inv-items-cursor,inv-action-popup,inv-journal,inv-monsterdex,inv-monsterdex-scrolled,inv-sort-confirm,hud-gameplay-1080p,inv-items-1080p}.png` + HUD-free world backdrops `before/world-clean{,-1080p}.png` via `_tools/shoot-before-inventory.mjs`; added `_tools/shoot-pages.mjs` (shoots any page; `data-viewport`, `data-fullpage`). Two agents building in parallel: (1) Inventory 3 tabs + shared `bunker-grime/slots.css` + SlotBarHUD → `bunker-grime/inventory/`, `bunker-grime/hud/slotbar*`; (2) StatHUD + MinimapHUD + composed gameplay frame → `bunker-grime/hud/`. Each writes a `DESIGN-NOTES.md`. · next: review shots, add to gallery, merge notes into the design doc as a new section, report to human for approval.
- 2026-10-03: Full UI audit (human: "check the source code and see if there's anything we missed ... add that to the master document and placeholders in the design document"). Added the coverage matrix above (31 surfaces, chunks C1–C6) and design-doc §12–§13 placeholders. Newly found: Guide, Credits, full-screen Map (were in design but never mocked), GameKeyHintHUD, TransitionSystem location card + fade, heal popup, and the Pixi world UI (world tooltip, floating bars incl. boss bar, damage numbers). Launched a third agent for Phase 1c mockups (#12–14, 21–23 + options for 24–25) → `bunker-grime/extras/`. · next: collect 1b + 1c results, fill §12–§13, update gallery, report.
- 2026-10-03: Phase 1b + 1c mockups landed (all shots error-free). Filled design §12 (inventory + HUDs: shared slot cell, business-logic contract, HUD specs; §12.6 decisions recorded) and §13 (Guide, Credits, map, game key hints, location card, heal popup, world-UI options, sign dialog; §13.10 reconciles scrollbar/keycaps/tokens/map frames across agents). Added design §0 (responsiveness constraint). Gallery `.dev/ui-mockups/index.html` gained a "Bunker (chosen)" before↔after section (109 images, none broken). · artifacts: `bunker-grime/{inventory,hud,extras}/{*.html,shots/,DESIGN-NOTES.md}`, `bunker-grime/{slots.css,_gen/make-{inventory,hud,extras,extras-pages}.mjs}` · next: human reviews mockups + design §12–§13 and answers §13.9 (world UI A/B/C, map title plate, sign page counter); then mark 1b/1c [DONE] and resume Phase 2b at chunk C1.
- 2026-10-03: Review revisions landed: stat card floats with thin-rim bars (`hud/shots/{stat,gameplay,gameplay-1080p,hud-sheet}.png`; §12.4 updated, note: heal flash subtle at 1.25 — tune in C5); map keeps the production red pin (`extras/shots/map.png`; §13.3); world UI Option C final page `extras/shots/world-ui.png` with boss-name exemption (§13.7, Pixi plan). Gallery updated. · next: human final look at the three revised shots → mark 1b/1c [DONE], resume Phase 2b at C1.
- 2026-10-03: **C1 done** — `src/ui/styles/BunkerStyles.ts` (artPx, steppedCorners/steppedPoints, plateCss, bunkerBevelCss, BUNKER_TEXTURE, windowHtml, UI_BUNKER_CLASS, injectBunkerStyles + scoped rules: backdrop bezel, button + variants/states, corner marks, window + pointed plate, modal hazard band, settings row, toggle, slider, keycap); `SharedStyles.ts` tokens/`uiArtFor`/`--ui-art`/`ButtonVariant.BACK`/exported `UI_BG_TILE_SRC`; 8 PNGs in `src/assets/sprites/ui/` from `tools/ui-texture-generator/`; `uiScale.test.ts` art-pixel table. **C2 done** — Title, Pause, Settings (slide toggles + volume slider), SaveData (Clear Data = DANGER, Back = BACK), Death (token outline heading), Guide (keycap rows, stepped legend keys, no inline round keys), Credits (window + ScrollBar + stencil section rules), `ConfirmModal(rootClass)`. All tests pass (29 files). Dev server for shots: own instance on :5181 (another session uses :5173). After shots: `.dev/ui-mockups/after/`. Known: legacy hint strip overlaps the backdrop bezel bottom-right → fixed in C3 with MenuKeyHintHUD. · next: C3 (Chest, Dialog + sign, MenuKeyHintHUD, ItemTooltip, ScrollBar, MapOverlay, LocationCard).


## UI surface coverage matrix (master list)

Goal (human, 2026-10-03): "address EVERYTHING in chunks, and eventually migrate the entire game UI whole."
Every player-visible UI surface in the source, audited 2026-10-03. **Chunk** = the implementation chunk
it ships in (see the design doc §7 order + §12–§13). Status: `mocked` / `design` / `todo` / `excluded`.

| # | Surface | File(s) | Tech | Mockup | Design § | Chunk | Status |
|---|---|---|---|---|---|---|---|
| 1 | Title screen (buttons only; logo + bg untouched) | `screens/TitleScreenUI.ts` | DOM | phase 1 | §5, §7.5 | C2 | mocked |
| 2 | Pause | `screens/PauseScreenUI.ts` | DOM | phase 1 | §7.6 | C2 | mocked |
| 3 | Settings (slide toggles + volume slider) | `screens/SettingsScreenUI.ts` | DOM | phase 1 | §7.7 | C2 | mocked |
| 4 | Save Data (+ import/export feedback lines) | `screens/SaveDataScreenUI.ts` | DOM | phase 1 | §7.8 | C2 | mocked |
| 5 | Death screen | `screens/DeathScreenUI.ts` | DOM | phase 1 | §7.9 | C2 | mocked |
| 6 | Confirm modal (SaveData + inventory Sort) | `components/ConfirmModal.ts` | DOM | phase 1 + 1b | §7.15 | C2 | mocked |
| 7 | Chest overlay chrome | `overlays/ChestOverlay.ts` | DOM | phase 1 | §7.12 | C3 | mocked |
| 8 | Dialog box + portrait; sign (speakerless) variant | `overlays/DialogOverlay.ts`, `StoryOverlay.ts` | DOM | phase 1 (sign variant: 1c) | §7.13 | C3 | mocked |
| 9 | Menu key-hint strip | `MenuKeyHintHUD.ts` | DOM | phase 1 | §7.16 | C3 | mocked |
| 10 | Item tooltip (re-themed globally, Q2) | `components/ItemTooltip.ts` | DOM | phase 1 + 1b | §7.15a | C3 | mocked |
| 11 | Scrollbar (re-themed globally, Q2) | `components/ScrollBar.ts` | DOM | 1b | §7.15a | C3 | mocked |
| 12 | **Guide / How to Play** (controls diagram, round legend keys) | `screens/GuideScreenUI.ts` | DOM | **1c** | §7.10, §13 | C2 | mocked |
| 13 | **Credits** | `screens/CreditsScreenUI.ts` | DOM | **1c** | §7.11, §13 | C2 | mocked |
| 14 | **Full-screen map** (LARGE frame, area labels, legend, reticle, zoom hints) | `overlays/MapOverlay.ts`, `components/Map*.ts` | DOM + canvas | **1c** | §7.14, §13 | C3 | mocked |
| 15 | Inventory — Inventory tab (grid, armor slots, weapon slot bar, portrait, capacity, action popup, equip-pending, sort) | `overlays/InventoryOverlay.ts`, `components/{ItemGrid,SlotCell}.ts` | DOM | **1b** | §12 | C4 | mocked |
| 16 | Inventory — Monsterdex tab | `overlays/InventoryOverlay.ts` | DOM | **1b** | §12 | C4 | mocked |
| 17 | Inventory — Journal tab (stub → proper empty state) | `overlays/InventoryOverlay.ts` | DOM | **1b** | §12 | C4 | mocked |
| 18 | Slot bar HUD | `huds/SlotBarHUD.ts` | DOM | **1b** | §12 | C5 | mocked |
| 19 | Stat card HUD (HP / hunger / stamina, buffs, debuffs, flashes) | `huds/StatHUD.ts`, `components/{StatMeter,BuffIcons}.ts` | DOM | **1b** | §12 | C5 | mocked |
| 20 | Minimap HUD (COMPACT frame, map + radar modes, markers) | `huds/MinimapHUD.ts`, `components/{RadarSampler,MapMarkerLayer}.ts` | DOM + canvas | **1b** | §12 | C5 | mocked |
| 20b | Minimap follows UI scale (follow-up task, human-approved) | `huds/MinimapHUD.ts`, `SharedStyles.ts` `MAP_FRAME_INSET_PX` | JS geometry | — | §12.6-4 | after C5 | todo |
| 21 | **Game key-hint grid** (4 icon cells, round keys, lit/dim) | `huds/GameKeyHintHUD.ts` | DOM | **1c** | §13 | C5 | mocked |
| 22 | **Location card + transition fade** (area name + danger level on map change; inline styles, raw px/hex) | `systems/world/TransitionSystem.ts` | DOM | **1c** | §13 | C3 | mocked |
| 23 | Heal popup (`+N`, `.game-text` white/black) | `components/Popups.ts`, `src/style.css` | DOM | 1c | §13 | C5 | mocked |
| 24 | World tooltip bubble (loot names, `(D) to smash`, warnings incl. "Inventory full") | `systems/feedback/WorldTooltipSystem.ts` | Pixi | 1c (decision) | §13 | C6 | mocked (options A/B/C) — human to decide |
| 25 | Floating bars: enemy + boss health bar and boss name, player roll-cooldown bar, overheat bar | `systems/feedback/{BarRenderer,HeatBar}.ts`, `EnemySystem.ts`, `PlayerSystem.ts` | Pixi | 1c (decision) | §13 | C6 | mocked (options) — human to decide |
| 26 | Damage numbers (raw `#ffcc00` / `#ff4444` / `#ffffff`) | `systems/feedback/DamageNumberSystem.ts` | Pixi | — | §13 | C6 | todo — palette alignment only |
| 27 | Alert "!", crosshair / kill-shot reticles | `systems/feedback/{AlertIcon,CrosshairIndicator,KillShotIndicator}.ts` | Pixi | — | §13 | — | review only (world art, Pipeline A) |
| 28 | Loading screen | `overlays/BootOverlay.ts`, `index.html`, `style.css #loading-screen` | DOM | — | §8 | — | **excluded** (hard constraint, original brief) |
| 29 | Cutscene chrome | `overlays/CutsceneOverlay.ts` | DOM | — | — | — | **excluded** (human: out of scope) |
| 30 | Debug HUDs | `debug/{DebugHUD,SoundDebugHUD}.ts` | DOM | — | — | — | excluded (dev-only) |
| 31 | On-screen touch controls (removed feature, kept for revival) | `.dev/features/FEATURE_MOBILE_BUTTONS_HUD_OVERLAY.md` | — | — | §13 | — | future — must build on the Bunker primitives when revived |

**Chunks** (each passes `npm run build` on its own, ships with after-shots):
C1 foundation (tokens, `--ui-art`, BunkerStyles, assets) · C2 menu screens (#1–6, 12, 13) · C3 overlays +
shared components (#7–11, 14, 22) · C4 inventory (#15–17, incl. shared slot cell) · C5 gameplay HUDs
(#18–21, 23) · C6 world-space Pixi alignment (#24–26, only what the human approves).

## Role

You are the UI art director and front-end engineer for **Z-Day**, a 2D top-down zombie survival
RPG that runs in the browser (Vite · PixiJS · DOM/CSS UI). Your job is to design one consistent,
pixel-art UI theme for every out-of-game menu and overlay, then build it as a shared foundation
that later UI work reuses.

## Background

The game is built by AI agents, and most of that work already has a reliable pipeline:

- **Pipeline A (solved):** gameplay code, ground tiles, object tiles, indoor rooms, loot,
  weapons, mobs. The `tools/` generators produce real pixel art with consistent perspective, and
  agents wire it into the game.
- **Pipeline B (unsolved, this task):** the UI. That covers buttons, menus, text sizes, window
  frames, overlays and full-screen backgrounds.

The UI's HTML and behaviour work. The visual layer doesn't hold together. It was thrown together
quickly, each surface was styled more or less on its own, and the result looks scrappy:

- It is **too clean and smooth**. Buttons and panels read as modern web UI, not 16-bit pixel art.
- It has **no rustic character**: no corroded metal, rivets, screws, cables or worn edges (the
  details the reference art is full of).
- It is **inconsistent** from screen to screen: different button looks, widget outlines and
  backgrounds.
- **Known hard problem:** pixel-art button PNGs were tried and failed because button widths
  vary. Any solution has to handle variable width/height *and* the global UI scale
  (`UI_SCALE_MULTIPLIER`, quantized in 0.25 steps) without blurring or unevenly stretching pixels.

This is a **one-time foundational effort**. Once the theme ships, future UI components build on
it, and UI elements change rarely after that. No permanent prototyping tool is needed. Throwaway
mockup scaffolding is fine.

## Required reading (before any work)

| What | Where | Why |
|---|---|---|
| Project rules | `AGENTS.md` (especially `### UI`, "What fails the build", "Maintaining this file") | UI rules, build gates, and how to edit this file |
| Game theme & art style | `.dev/GAME-THEME.md` | 1990s gritty military / gothic post-apocalypse, muted palette, thick outlines, no gradients |
| Concept art (7 images) | `.dev/tmp/*.jpeg` | The target look. **View every image** |
| Current theme system | `src/ui/styles/SharedStyles.ts` (`UI_THEME`, `pixelCorners`, `bevelCss`, grain textures, `ButtonVariant`, `menuEntryHtml`, `keycapHtml`, UI-unit sizing) | Already named "Protocol RED". Extend or replace it, don't work around it |
| Text | `src/ui/styles/GameText.ts`, font `src/assets/fonts/DotGothic16-Regular.ttf` | The pixel font everything uses |
| Surfaces | `src/ui/screens/*`, `src/ui/overlays/*`, `src/ui/components/*` | What gets re-themed |
| Existing UI art | `src/assets/sprites/hud/`, `src/assets/sprites/branding/` | e.g. `military-grid-tile.png` background tile |
| Screenshot tooling | `tools/browser-play-tester/` (Puppeteer, README) | Capturing mockups and before/after shots |
| Pixel-art generation | `tools/gemini-image-creation/` (README) | Optional: generating frame/texture art |

### What to take from the concept art

The images are AI-generated concepts. Treat them as **style direction, not specs**. Take:

- A heavy, corroded-metal outer frame with rivets, exposed wiring and circuit-board detail.
- Dark olive/charcoal panels with chamfered corners and a faint grid background.
- Window header strips and label plates.
- Button states that are clearly told apart: normal, hovered/selected, pressed, disabled, plus
  semantic confirm (green), danger/critical (red) and back variants.
- Toggles, confirm dialogs, warning alerts, legend/objective panels, tooltips, item-detail cards.

Ignore the literal text, the gibberish rune strips, the fake game title, and HUD layouts that
don't match this game's actual features.

## Scope

**In scope (re-theme):** every screen in `src/ui/screens/` (Title, SaveData, Guide, Credits,
Settings, Pause, Death) and overlays/components outside the inventory (ChestOverlay,
DialogOverlay, StoryOverlay, CutsceneOverlay chrome, MapOverlay frame, ConfirmModal, Popups,
ItemTooltip, ScrollBar, MenuKeyHintHUD). That means button themes, window/panel frames, headers,
toggles/sliders, full-screen background treatment, and the typography scale.

**Do NOT modify (hard constraints):**

- Title screen **logo** (`logo-medium-outline.png`) and title screen **background**
  (`title-screen-bg.jpg`). The title screen's buttons and other chrome may be re-themed.
- **Loading screen** (`BootOverlay.ts`): no changes at all.
- **Inventory** (`InventoryOverlay.ts`): you may include it in *mockups* as a proof of concept,
  but you must **never plan, implement or refactor** changes to it. It imports many shared
  classes and tokens from `SharedStyles.ts`, so a shared-style change can alter it indirectly.
  The design must say how the inventory stays visually unchanged (for example, new
  classes/tokens instead of mutating the ones it depends on). Verify that with before/after
  screenshots.
- In-game HUDs (`src/ui/huds/`) are out of scope for implementation. Note any follow-up ideas
  for them in the design doc.

## Phases

Work through the phases in order. **Each phase ends with a hard STOP.** Report to the human,
update the status tracker and session log, and wait for their decision before starting the next
phase.

### Phase 1: Theme mockups [DONE]

1. Take "before" screenshots of every in-scope screen/overlay, plus the inventory and loading
   screen, at 1280×720. Save them to `.dev/ui-mockups/before/`.
2. Build **5 distinct theme variations** as standalone HTML/CSS mockups in
   `.dev/ui-mockups/<variant-slug>/`. Never put mockups in `src/assets/`; the asset-usage test
   fails on unreferenced files there. Requirements for each variant:
   - Use the real font and real assets (logo, title background, item icons) via relative paths.
   - Cover at least: Title (logo/background unchanged), Pause, Settings (with toggles/sliders),
     SaveData, Death, a ConfirmModal, a Chest/Dialog overlay, and a component sheet showing every
     button state and variant at **3 different widths** and **2 UI scales** (e.g. 1.0 and 1.25).
   - Use the rendering technique you would actually ship. Don't fake pixel art in a mockup that
     production CSS can't reproduce.
3. The variants must differ meaningfully, not as five recolours. Vary them along axes such as:
   - **Frame technique:** CSS-only bevels/`clip-path`; 9-slice `border-image` from a small
     pixel-art PNG with `image-rendering: pixelated`; generated SVG/canvas frames; or a hybrid.
   - **Weathering level:** clean military terminal ↔ heavily corroded, riveted salvage metal.
   - **Detail density:** minimal vs ornamental (rivets, screws, cables, warning stripes, status
     lights).
   - **Accent treatment** within the palette rules: olive/brass/rust.
4. Screenshot every mockup page to PNG with Puppeteer. Build `.dev/ui-mockups/index.html`, a
   gallery that shows all variants side by side per screen, with the "before" shots for
   comparison.
5. **STOP and report.** Give a table with one row per variant: name, one-line concept, frame
   technique, how it handles variable width and UI scale, implementation complexity (S/M/L),
   risks, and the screenshot paths. Recommend one variant or a hybrid. Wait for the human to
   choose, or to ask for another round.

### Phase 2: Technical design [DONE], then implementation [IN-PROGRESS]

1. Write `.dev/features/FEATURE-UI-OVERHAUL-DESIGN.md` for the chosen theme. Cover:
   - Token changes to `UI_THEME`/CSS variables, and the typography scale.
   - The shared component/class inventory: buttons and variants, panel/window frame, header
     strip, toggle, slider, modal, tooltip, background.
   - The pixel-art scaling strategy: crisp pixels at every UI-scale step and variable sizes.
   - New assets: what they are, how they're produced, where they live, and that they're
     referenced so `assetUsage.test.ts` passes.
   - A refactor plan moving per-surface styles onto the shared foundation, listed file by file.
   - The inventory/loading-screen isolation strategy.
   - Which `AGENTS.md` UI rules change.
2. **STOP** for human approval of the design.
3. Implement it. Follow `AGENTS.md`: UI units (`uiPx`/tokens) and never bare px; no raw hex in
   components; build buttons through `menuEntryHtml()`/`ButtonVariant`; obey the `ui/` import
   rules; no dead code. Keep each change scoped and reviewable.
4. Verify:
   - `npm run build` passes (tsc + tests + vite build).
   - "After" screenshots of every in-scope surface go to `.dev/ui-mockups/after/`.
   - Inventory and loading-screen screenshots match "before".
5. **STOP and report** with before/after paths and any deviations from the design.

### Phase 3: Guardrails in `AGENTS.md` [TODO]

Update the `### UI` section so future agents keep the theme: which shared primitives to use for
a new button/panel/screen, the scaling rule for pixel art, and any palette/rule changes. Follow
the file's "Maintaining this file" rules. Keep entries short, rules not walkthroughs, and replace
outdated rules instead of appending contradictions.

## Definition of done

- The human chose a theme from the Phase 1 mockups.
- All in-scope surfaces use one shared theme foundation in `src/ui/styles/` and look consistent
  and pixel-art-native, with no smooth, modern-web-looking controls.
- Buttons and frames render crisply at any width and at every UI-scale step.
- The title logo/background, loading screen and inventory are unchanged (screenshot-verified).
- `npm run build` passes.
- `AGENTS.md` documents how to extend the theme.
