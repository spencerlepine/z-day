"""
episode — the one game loop, shared by training, recording and play.

Per decision the agent picks a frame, which is held for `action_repeat` ticks. Training runs those
ticks in one `tick(n, render: false)`; the recorder and play mode split them into chunks of
`ticks_per_frame` and get a callback after each rendered chunk (a screenshot, wall-clock pacing).

An episode ends at death, at `max_ticks` (every tick counts, paused or not), once the world has
been frozen for `max_frozen_ticks` in a row: an agent stuck in a menu or dialog earns nothing more
and would otherwise hold its generation until the cap, or after `max_stale_ticks` of world time
without a new room: an agent hiding or circling in known rooms is taken as stuck.
"""
from __future__ import annotations

from typing import Callable

from ..policy import Agent
from .fitness import EpisodeStats
from .game_env import GameEnv


def run_episode(
    env: GameEnv,
    agent: Agent,
    *,
    action_repeat: int,
    max_ticks: int,
    max_frozen_ticks: int | None = None,
    max_stale_ticks: int | None = None,
    ticks_per_frame: int | None = None,
    on_frame: Callable[[dict, EpisodeStats], None] | None = None,
) -> EpisodeStats:
    obs, events = env.reset()
    agent.reset()
    stats = EpisodeStats(tick_rate=env.meta()["tick_rate"])
    stats.update(obs, events)
    chunk = ticks_per_frame or action_repeat
    render = ticks_per_frame is not None
    frozen = 0
    rooms, stale_from = len(stats.rooms), stats.world_tick
    if on_frame:
        on_frame(obs, stats)
    while True:
        frame = agent.act(obs, events)
        events = []
        left = min(action_repeat, max_ticks - stats.ticks)
        while left > 0:
            n = min(chunk, left)
            before = obs["world"]["world_tick"]
            obs, more, done = env.step(frame, n, render=render)
            frame = None
            left -= n
            events += more
            stats.update(obs, more, n)
            frozen = frozen + n if obs["world"]["world_tick"] == before else 0
            if on_frame:
                on_frame(obs, stats)
            if done:
                stats.end_reason = "died"
                return stats
            if max_frozen_ticks and frozen >= max_frozen_ticks:
                stats.end_reason = "frozen"
                return stats
            if len(stats.rooms) > rooms:
                rooms, stale_from = len(stats.rooms), stats.world_tick
            if max_stale_ticks and stats.world_tick - stale_from >= max_stale_ticks:
                stats.end_reason = "stuck"
                return stats
            if stats.ticks >= max_ticks:
                stats.end_reason = "cap"
                return stats
