"""
play — a committed model plays the game live: no reward, no training.

Headed Chromium on `?record=1&live=1` (sound on, viewport follows the window), in lockstep with
the wall clock: one `tick(1)` per 1/60 s, a new decision every `action_repeat` ticks, exactly as in
training. A slow tick runs late and never skips. On death it prints the run's stats and waits for
Ctrl+C (or starts a fresh game with `--restart`).

`--record out.mp4` captures the same session through the video pipeline; capture is slower than
real time, so recording drops the wall-clock pacing. `--headless` runs with no window (for a
machine without a display) on plain `?record=1`.
"""
from __future__ import annotations

import time
from pathlib import Path

from ..browser import ensure_server
from ..env.encoder import Encoder
from ..env.episode import run_episode
from ..env.fitness import EpisodeStats, FitnessWeights
from ..env.game_env import GameEnv
from ..models import load_model
from ..policy import Agent, InputGovernor, Network
from ..record.recorder import record_video


def play(cfg: dict, model: str, record: str | None = None, restart: bool = False, headless: bool = False) -> None:
    ensure_server(cfg["game"]["url"], cfg["game"]["serve"], cfg["game"].get("build_dir", "game-build"))
    game = cfg["game"]
    env = GameEnv(
        game["url"], headless=headless, live=not headless, flags=game["chromium_flags"],
        skip_intro=game["skip_intro"], viewport=tuple(cfg["recording"]["video_resolution"]),
    )
    weights = FitnessWeights.from_config(cfg["fitness"])
    with env:
        sizes, params, info = load_model(model, env.meta())
        print(f"model {model}: generation {info['generation']}, training fitness {info['fitness']:.3f}")
        repeat = info.get("action_repeat", cfg["episode"]["action_repeat"])
        governor = InputGovernor.from_config(info.get("governor"), info["meta"]["dpad"], repeat)
        agent = Agent(Encoder(info["meta"]), Network(sizes, params), governor)
        while True:
            if record:
                episode_cfg = {**cfg, "episode": {**cfg["episode"], "action_repeat": repeat, "max_frozen_ticks": None}}
                stats, capture = record_video(env, agent, episode_cfg, Path(record), cfg["episode"]["max_ticks"])
                print(f"wrote {', '.join(capture['parts'])} ({capture['frames']} frames, {capture['file_bytes'] / 1e6:.1f} MB)")
            else:
                stats = _live(env, agent, repeat, cfg["episode"]["max_ticks"])
            s = stats.summary(weights)
            print(f"{s['end_reason']} after {s['minutes_alive']:.2f} min: {s['rooms']} rooms, {s['kills']} kills, "
                  f"{s['items']} items (fitness {s['fitness']:.3f})", flush=True)
            if not restart:
                break
        if not headless:
            print("window stays open; Ctrl+C to quit")
            while True:
                time.sleep(3600)


def _live(env: GameEnv, agent: Agent, action_repeat: int, max_ticks: int) -> EpisodeStats:
    started = None
    rate = env.meta()["tick_rate"]

    def pace(_obs: dict, stats: EpisodeStats) -> None:
        nonlocal started
        if started is None:
            started = time.monotonic()
        # Drift-corrected: tick n is due n/60 s after the start; a slow tick just runs late.
        wait = started + stats.ticks / rate - time.monotonic()
        if wait > 0:
            time.sleep(wait)

    return run_episode(env, agent, action_repeat=action_repeat, max_ticks=max_ticks, ticks_per_frame=1, on_frame=pace)
