"""
workers — a pool of processes, each owning one headless browser, playing one game at a time.

Processes rather than threads: each decision is a JSON decode plus an encoder pass in Python, and
20 games of that saturate one interpreter long before they saturate the browsers. Workers ignore
Ctrl+C so the parent can stop the pool cleanly, and their stderr (the Playwright driver complains
when its worker is terminated) goes to /dev/null; exceptions still reach the parent through the
pool. A game that fails (a browser crash, a load timeout) reopens the browser and is played again,
up to `ATTEMPTS` times.
"""
from __future__ import annotations

import multiprocessing as mp
import os
import random
import signal
import time
from typing import Iterator

import numpy as np

from ..env.encoder import Encoder
from ..env.episode import run_episode
from ..env.fitness import FitnessWeights
from ..env.game_env import GameEnv
from ..policy import Agent, InputGovernor, Network

ATTEMPTS = 3

_env: GameEnv | None = None
_cfg: dict = {}


def _init(cfg: dict) -> None:
    global _cfg
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    devnull = os.open(os.devnull, os.O_WRONLY)
    os.dup2(devnull, 2)
    _cfg = cfg


def _get_env() -> GameEnv:
    global _env
    if _env is None:
        game = _cfg["game"]
        _env = GameEnv(
            game["url"], flags=game["chromium_flags"], skip_intro=game["skip_intro"],
            viewport=tuple(_cfg["recording"]["video_resolution"]),
        )
        _env.open()
    return _env


class RandomAgent:
    """Random d-pad, plus a random button a third of the time. For benchmarks."""

    def __init__(self, meta: dict):
        self.dpad = meta["dpad"]
        self.buttons = meta["buttons"]

    def reset(self) -> None:
        pass

    def act(self, obs: dict, events: list[dict]) -> dict:
        pressed = [random.choice(self.buttons)] if random.random() < 0.33 else []
        return {"dpad": random.choice(self.dpad), "pressed": pressed}


def _play(task: dict) -> dict:
    """One game. `task` holds an index, the episode cap, and weights or `random: True`."""
    global _env
    for attempt in range(ATTEMPTS):
        env = _get_env()
        try:
            ep = _cfg["episode"]
            if task.get("random"):
                agent = RandomAgent(env.meta())
            else:
                governor = InputGovernor.from_config(ep.get("governor"), task["meta"]["dpad"], ep["action_repeat"])
                agent = Agent(Encoder(task["meta"]), Network(task["sizes"], task["params"]), governor)
            started = time.monotonic()
            stats = run_episode(
                env, agent, action_repeat=ep["action_repeat"], max_ticks=task["max_ticks"],
                max_frozen_ticks=ep["max_frozen_ticks"],
                max_stale_ticks=ep.get("max_stale_ticks"),
            )
            result = stats.summary(FitnessWeights.from_config(_cfg["fitness"]))
            result["index"] = task["index"]
            result["wall_seconds"] = round(time.monotonic() - started, 2)
            return result
        except Exception:
            try:
                env.close()
            finally:
                _env = None
            if attempt == ATTEMPTS - 1:
                raise
    raise AssertionError("unreachable")


class WorkerPool:
    def __init__(self, cfg: dict, workers: int):
        self.pool = mp.get_context("spawn").Pool(workers, initializer=_init, initargs=(cfg,))

    def play(self, tasks: list[dict]) -> Iterator[dict]:
        """Results in completion order."""
        return self.pool.imap_unordered(_play, tasks)

    def close(self) -> None:
        self.pool.terminate()
        self.pool.join()

    def __enter__(self) -> "WorkerPool":
        return self

    def __exit__(self, *exc) -> None:
        self.close()


def member_task(index: int, meta: dict, sizes: list[int], params: np.ndarray, max_ticks: int) -> dict:
    return {"index": index, "meta": meta, "sizes": sizes, "params": params, "max_ticks": max_ticks}
