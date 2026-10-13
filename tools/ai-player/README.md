# AI player

A neural network evolved to play Z-Day through the frozen agent contract (`src/contract/`,
`window.__zdayAgent`), like an external controller. Training runs many headless games in parallel;
a background recorder turns each recorded generation into MP4s; play mode loads a committed model
and plays live. Design: `.dev/features/ai-training/RPG Agent Headless Training & Replay Design.md`.

## Setup / Bootstrap

Requirements: [uv](https://docs.astral.sh/uv/) (it fetches Python 3.12), Node, and `ffmpeg` on
`PATH` for `record` and `play --record` (`train`, `play` and `bench` run without it). Distros
without an ffmpeg package (Amazon Linux 2023) can use a static build from
<https://johnvansickle.com/ffmpeg/> copied into `~/.local/bin`.

```bash
# Python 3.12 via uv
cd tools/ai-player
uv sync
uv run playwright install chromium chromium-headless-shell   # see note below on older Linux

# A frozen snapshot of the normal build, from the repo root
cd ~/workplace/z-day && npx vite build --outDir tools/ai-player/game-build --emptyOutDir
```

Commands start `npx vite preview` on `game-build/` themselves when `game.url` doesn't answer
(`game.serve`), and open it on `?mode=ai` (`src/RunMode.ts`): the same build players get, with only
the core contract exposed (`window.__zdayAgent.help()` lists it). After game changes, rebuild with
`npx vite build --outDir tools/ai-player/game-build --emptyOutDir`.

On hosts older than glibc 2.28 (Amazon Linux 2), Playwright's bundled Node won't start; the tool
then uses the system `node` via `PLAYWRIGHT_NODEJS_PATH`. Export that yourself for the
`playwright install` step: `PLAYWRIGHT_NODEJS_PATH=$(which node) uv run playwright install …`.

On Amazon Linux / Fedora, Chromium also needs `sudo dnf install atk at-spi2-atk at-spi2-core
libXcomposite libXdamage mesa-libgbm cups-libs pango` (`ldd` on the browser binary lists anything
still missing). `playwright install` unpacks through `$TMPDIR`; if it fails with a bare "Download
failure", check that `/tmp` has room or point `TMPDIR` elsewhere.

## Usage

```bash
# Continuous
cd  ~/workplace/z-day/tools/ai-player && while true; do uv run python -m ai_player train; [ $? -eq 130 ] && break; echo "restarting in 10s"; sleep 10; done

cd ~/workplace/z-day/tools/ai-player && uv run python -m ai_player record
```

## Commands

```bash
uv run python -m ai_player bench [--workers 16 --games 32 --seconds 120]   # random games: throughput
uv run python -m ai_player train [--generations N]    # runs until Ctrl+C; resumes where it stopped
uv run python -m ai_player record [--once] [--all]    # separate terminal: videos per recorded generation
uv run python -m ai_player play [--model latest] [--record out.mp4] [--restart] [--headless]
uv run python -m ai_player promote                    # parent → models/latest, best-ever → models/best
```

`--config other.yaml` before the command uses another config; `--run name` picks a run other than
`run_name`.

## Training

Each generation: the parent unchanged plus 24 mutated copies (generation 0: 25 random networks)
play fresh games; the best (or the mean of the top 5, `population.selection`) is the next parent.

Fitness = minutes alive (world time) + `w_rooms` × unique rooms past the starting one + `w_tiles` × unique (room, tile)
cells + `w_kills` × enemy kills + `w_items` × first-collected items − `w_idle` × idle minutes (world
time within 1.5 tiles of one spot, past the first 5 s) − `w_frozen` once if the episode ends frozen
(a menu left open freezes the world, dodging death and idle time). Changing the `fitness` weights on
resume resets the run's best-ever fitness and the adaptive-mutation plateau. An episode ends at death, at `max_ticks` (every tick counts,
paused or not), after `max_frozen_ticks` with the world frozen (an agent sitting in a menu or
dialog earns nothing more), or after `max_stale_ticks` of world time without a new room (`stuck`). The new-game intro cutscene is skipped with B before the first decision
(`game.skip_intro`); later dialogs are the agent's to page through.
Inputs pass through a governor (`episode.governor`) so the agent presses keys at a human pace: d-pad
changes and button presses spend tokens that refill at `rate` per second (up to `burst`), and reversing
direction waits `reversal_cooldown_ticks`. Blocked inputs keep the held direction. Changing it on
resume resets the run's best-ever fitness.
The agent never presses MINUS (the map only freezes the world); the inventory (Y) stays, since
equipping weapons goes through it.

Ctrl+C at any point loses at most the generation in progress. Everything is written at the end of
a generation, `state.json` last, each file via temp-and-rename.

## Files

```
config.yaml                 population, workers, mutation, fitness weights, caps, video knobs
ai_player/env/game_env.py   meta / reset / step over a Chromium page (headless Node sim later)
ai_player/env/encoder.py    observation → network inputs, with per-episode short memory; versioned
ai_player/env/episode.py    the one game loop (training, recording, play)
ai_player/env/fitness.py    episode stats and the fitness
ai_player/policy.py         the MLP and the agent (argmax d-pad × argmax button-or-none)
ai_player/train/evolve.py   generation loop, save, resume, cap auto-raise
ai_player/train/workers.py  process pool, one browser per worker
ai_player/record/recorder.py  MP4 + sidecar JSON per video, skips to the newest generation when behind
ai_player/play/play.py      headed, lockstep at 60 ticks/s, pause on death
models/                     committed: promoted models only (<name>.npz + <name>.json)
runs/<run>/                 git-ignored
  state/latest.npz, best.npz, state.json
  members/gen_XXXX/mNN.npz + members.json    only for recorded generations (record_every)
  videos/gen_XXXX/mNN_p01.mp4, mNN_p02.mp4, … + mNN.json   parts of video_chunk_minutes
  logs/fitness.csv
```

A model's JSON stores the `meta()` lists it was trained on and the encoder version. Play and resume
refuse a model whose schema or encoder version differs, or whose lists aren't a prefix of the
running game's (the contract only appends; an appended category reads as zeros).

## Tests

```bash
uv run pytest
```

`tests/fixtures/game.json` is a real `meta()` + observation captured from the game.
