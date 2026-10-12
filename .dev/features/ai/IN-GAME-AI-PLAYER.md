# In-Game AI Player

Status: proposal / research. Nothing here is built.

Question: once `tools/ai-player` has a trained model, how does it become an AI player in the
browser (PixiJS) game?

Answer: possible. Two ways to do it. **Option B (external) is the chosen path**; Option A (in-source)
is documented for later.

## What the trained model is

From `tools/ai-player/ai_player/policy.py`:

- A small tanh MLP: `encoder inputs → hidden layers → (d-pad scores + button scores)`.
- Pure matrix multiply + add + `tanh` (no tanh on the last layer). No PyTorch, no ONNX; numpy is the only dependency.
- The agent takes argmax of the d-pad scores and argmax of the button scores (none + each button). Deterministic given the game.
- Weights are saved as `.npz` (arrays `w0,b0,w1,b1,…` plus `sizes`). Promoted models live in `tools/ai-player/models/<name>.npz` + `<name>.json`.
- The JSON sidecar stores the `meta()` lists the model was trained on and the encoder version. Play/resume refuse a model whose schema or encoder version differs, or whose lists aren't a prefix of the running game's (the contract only appends; new categories read as zeros).

The AI already plays through the frozen agent contract (`src/contract/`, `window.__zdayAgent`), like an
external controller. It has no access to game internals.

Key pieces:

| Piece | File | Role |
|---|---|---|
| Network + Agent | `ai_player/policy.py` | forward pass, argmax decode |
| Encoder | `ai_player/env/encoder.py` | observation → input vector, with per-episode short memory; versioned |
| Game loop | `ai_player/env/episode.py` | the one loop used by training, recording, play |
| Play mode | `ai_player/play/play.py` | headed, lockstep at 60 ticks/s, pause on death |

## Option A — in-source (TypeScript inference inside the game)

Run the network inside the game's own code. Use case: a boss enemy, an NPC, or an in-game bot that
needs no Python and no second browser.

What to port:

1. **Weights.** Convert `models/<name>.npz` to JSON or a binary blob; `fetch` it at runtime. Keep the `.json` sidecar (schema + encoder version).
2. **Forward pass** (~100 lines). `x = tanh(x·W + b)` per layer, no tanh on the last. Plain loops over `Float32Array` are fast enough at this size.
3. **Encoder** (the real work). Port `encoder.py` (~12 KB) to TypeScript: observation → input numbers, plus the per-episode memory (`observe_action`, `reset`). It must match the Python output exactly.
4. **Action decode.** argmax d-pad + argmax button-or-none, built into a `ControllerFrame` once per tick (`encoder.frame(action)`).

Gotchas:

- **Encoder drift** is the main risk. Any difference from Python (input order, normalization, version) makes the AI play badly. Mitigation: a test that feeds `tests/fixtures/game.json` through both encoders and compares the vectors; keep the encoder-version check.
- **Schema coupling.** If `meta()` categories change, retrain or rely on the append-only prefix rule.
- **Train against what you ship.** The model learned the mechanics of the build it trained on.
- **Controls vs. direct drive.** For an NPC/boss the output should feed the same controller path as a player (`ControllerFrame`), not bypass it, so behavior matches what was trained.

Pros: no external process, works offline and for single-player, can drive non-player entities.
Cons: encoder port + parity tests to maintain; ships model weights in the bundle.

## Option B — external (chosen)

Keep the AI outside the game. With multiplayer, launch one separate browser session that joins as a
normal player and is driven by the existing Python `play` tooling through `window.__zdayAgent`.

How it works:

- The AI process (Python) loads the model, runs the existing `ai_player play` loop in a Playwright/Chromium page, and sends controller frames via `window.__zdayAgent`.
- The game sees it as just another player/client. No game-code changes beyond what multiplayer already needs.
- Encoder and network stay in Python, so there is no port and no drift.

Requirements / open points:

- Multiplayer must exist (see `MULTIPLAYER-IDEA.md`) and let a client join the same session as the AI.
- **Production bridge (TODO): wire the bridge to a build flag so one production bundle serves both human players and the external AI player.** See the section below.
- **The AI runs on the game tick, not real time.** It observes, decides and acts once per game tick (`tick(n)` on the bridge, as in training and `play`), never on wall-clock timers. In multiplayer this means the AI client's ticks must stay aligned with the shared game's tick; how a script-driven client advances in step with the server tick is an open design point for `MULTIPLAYER-IDEA.md`.
- The model was trained single-player, so behavior around other players is untested.

### Production bridge build flag

Current state (verified in code):

- `src/RunMode.ts`: `AGENT_BRIDGE_AVAILABLE = import.meta.env.DEV || import.meta.env.VITE_AGENT_BRIDGE === '1'`.
- `vite.config.ts`: `--mode record` (`npm run bootstrap:ai-training-build`) defines `VITE_AGENT_BRIDGE=1`. A normal build has no bridge.
- `src/index.ts` exposes `window.__zdayAgent` only when `AGENT_BRIDGE_AVAILABLE`.
- Without `?record=1` the page is `RunMode.NORMAL` (human play), even in a bridge build. `?record=1` switches to script-driven mode (fresh game, no internal loop, time only advances via `tick(n)`, in-memory save); `&live=1` adds audio and a window-sized viewport.
- `parseRunMode` ignores the query unless the bridge is in the bundle, so a normal production build can't be put in script-driven mode.

Proposal: add a dedicated production build (e.g. `npm run build:ai-compatible`, or reuse `VITE_AGENT_BRIDGE=1` on the normal `vite build` instead of `--mode record`) that ships the bridge. Because the run mode is chosen by query string, the same bundle then serves:

- humans: normal URL, `RunMode.NORMAL`, IndexedDB save, internal loop.
- the AI client: same URL plus `?record=1&live=1`, driven through `window.__zdayAgent`.

Things to decide when doing this:

- Whether the public production deploy carries the bridge at all, or a separate AI-enabled deploy does. The bridge lets any visitor script the game, so for a public multiplayer server the server must not trust client-reported state (cheating surface), or the AI client must authenticate as a bot.
- `?record=1` currently means a fresh local game and an in-memory save; the multiplayer AI client needs a mode that is script-driven (tick-based) but joins the shared session instead.
- Keep `parseRunMode` gating on the flag so the default production build stays bridge-free.
- Cost: one headless/headed browser per AI player, on a machine that stays running.

Pros: simplest, zero encoder port, reuses all existing tooling, model updates are just a new `.npz`.
Cons: needs a host running a browser per bot; not usable offline or for single-player.

## Comparison

| | A: in-source | B: external |
|---|---|---|
| Effort | port encoder + net, parity tests | near zero once multiplayer exists |
| Runs where | inside the game bundle | separate browser session |
| Needs multiplayer | no | yes |
| Single-player / offline | yes | no |
| Boss / NPC use | yes | no (acts as a player) |
| Drift risk | yes (TS vs Python) | none |

## Decision

Go with **Option B** when multiplayer lands. Revisit Option A if an in-game AI entity (boss, NPC,
offline bot) is wanted; start with the encoder port and its fixture parity test.
