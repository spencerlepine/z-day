# Feature: On-Screen Touch Controls (Mobile Button Overlay)

**Status:** removed, kept here for revival. This page describes *what* to build and *why*,
not where. Read the current codebase's guide (CLAUDE.md or equivalent) first and map each
concept below onto whatever the input layer, settings store, UI layering and screen
system are called at the time.

## Goal

Make the game fully playable on a phone or tablet with no keyboard and no controller,
using a virtual gamepad drawn over (or beside) the game: a D-pad on the left and an
action cluster on the right, with shoulder buttons and a pause button.

## Core principle: touch is a fake keyboard

**The overlay never calls game code. Every button synthesizes real `keydown` / `keyup`
events** carrying the same key code a physical key would send. The input layer can't tell
a thumb from a key, so:

- the input module stays the single owner of bindings and of input modes (gameplay vs.
  menus vs. dialog). Touch works in every menu for free, because a button just "presses"
  whatever key is bound to its action in that mode;
- no system needs a touch-specific branch.

**Never hardcode key codes or letters in the overlay.** Ask the input layer, per *action*,
for (a) the key code to emit and (b) the label to show. The emitted code is always the
keyboard code (that's what the game understands); the *label* follows the active input
source, so if a controller is plugged in the buttons relabel to the controller's letters.
Rebinding a key must move the touch button with it, with no overlay edit.

If the input layer distinguishes "event came from a controller" vs. "from the keyboard"
(e.g. to swap prompts), it must mark its *own* synthetic events — `isTrusted` is useless
because touch events are synthetic too, and touch should keep reading as keyboard.

## When it shows

- **A persisted three-way setting: `AUTO` (default) / `ON` / `OFF`**, exposed in the
  settings screen as a radio-style row. `ON` forces it on desktop (handy for testing),
  `OFF` hides it on a phone.
- **`AUTO` uses a single "is this a touch-first device?" predicate**, shared by everything
  that asks (overlay, guide screen). Decide by *form factor* (user agent: iPhone, iPad,
  Android, …), not by feature detection — a touchscreen laptop has touch APIs and should
  still get the keyboard UI.
- The overlay reacts live to the setting changing: install/remove without a reload, and
  restore any layout changes it made on removal.

## Layout

Two layouts, chosen by orientation, and **fully rebuilt** (not patched) when orientation
flips, when the setting changes, or when the input source changes (labels differ).

| | Landscape | Portrait |
|---|---|---|
| Placement | floats over the canvas, clusters pinned to bottom-left / bottom-right corners | solid panel occupying the bottom ~40%; the game container shrinks to the top ~60% so thumbs never cover the world |
| Pause | top-right corner | top-centre of the panel |
| Background | transparent | the UI theme's panel background/texture |

Clusters:
- **Left:** D-pad (up/down/left/right), with the "slot left" shoulder button above it.
- **Right:** four round action buttons in a diamond — Use/interact top, Roll/Back bottom,
  Inventory left, Attack right — with the "slot right" shoulder button above.
- **Pause:** shows a home icon instead of a letter.

Sizing is viewport-relative so buttons stay thumb-sized on any screen: scale off the
*height* in landscape and the *width* in portrait (one tunable constant per orientation,
~14% of that axis). Shoulder buttons are wider and shorter than round ones; derive all
padding from the same base unit.

## The D-pad is a joystick, not four buttons

The four arrow buttons are **visual only** (no pointer events). Over them sits one circular
touch zone that:

- captures the pointer on press, so dragging off the zone keeps steering;
- after the drag exceeds a small deadzone, holds each arrow whose axis passes the deadzone
  — so diagonals press two arrows at once — and releases arrows the thumb moves away from;
- treats a press with **no drag** as a *tap*: emits one brief press (≈80 ms) of the arrow
  for the quadrant touched. This is what makes menu/grid navigation feel right;
- highlights whichever arrow(s) are currently held;
- on release or cancel, releases everything it pressed.

Track which keys the zone itself has down, so it never sends a duplicate keydown or a
keyup for a key it didn't press.

## Button behaviour and gotchas

- **Stuck keys are the main bug class.** Release on `pointerup`, `pointerleave` *and*
  `pointercancel`. A thumb sliding off a button must lift the key.
- Every interactive element: `touch-action: none`, no text selection, `preventDefault` on
  pointer events (stops scroll, zoom, long-press menus and ghost clicks).
- The overlay root is `pointer-events: none`; only the buttons/zones opt back in, so empty
  overlay space never eats taps meant for menus beneath.
- Give it its own z-layer **above all game UI, including screen fades** — it's the
  device's input, not part of the fiction, and must stay usable during transitions.
- Pressed state = the theme's brighter/hover look; idle = the normal button look. Define
  both looks once and share them, or the highlight drifts from what was painted.
- Guard the resize handler against re-entrancy, and only rebuild when orientation
  *actually* changed (mobile browsers fire many resizes, e.g. when the URL bar hides).
- Clean up subscriptions on page hide.

## Touch points elsewhere in the UI

- **Guide / how-to-play screen:** draws a diagram of the controls. On a touch device hide
  it (the real controls are on screen); elsewhere it can reuse the same button chrome as
  inert keys. If both use the same button factory, keep that factory in a shared UI
  component, not inside the overlay — screens must not import overlays.
- **Title and other wide panels:** on small/short screens go full-width, and remember the
  right edge of a landscape phone is covered by the action cluster.
- **Viewport/zoom:** a phone in portrait is far taller than any landscape band, so the
  camera zoom can't satisfy both axes. The portrait panel (shrinking the canvas) is the
  intended fix — don't widen the zoom band for every device to accommodate phones.
- **Hint text:** on-screen prompts like "(W) to use" already resolve letters from the
  bindings, so they match the touch labels automatically. Keep it that way.

## Tests / acceptance

- Setting defaults to `AUTO`, persists, and is reset by "new game"/clear-save if that's
  where settings live (check the store's conventions).
- On a phone (or desktop with `ON`): move with drag including diagonals, tap-navigate the
  inventory grid and menus, attack/use/roll/inventory/slot-cycle/pause all work in their
  respective input modes.
- Rotating the device swaps layouts with no stuck keys; switching to `OFF` restores the
  full-height canvas.
- Plugging in a controller relabels the buttons; rebinding a key moves the touch button.

## Ideas not built last time

Multi-touch chording on the action cluster beyond what independent pointers give for
free, safe-area insets (notches), haptic feedback, fullscreen + orientation-lock prompt,
user-adjustable button scale/opacity, hiding the overlay while a controller is active.
