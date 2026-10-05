"""
fitness — the one reward: minutes alive (world time) plus weighted rooms, kills and items.

`EpisodeStats` is fed every step's observation and events and counts the four terms the way the
design fixes them: survival in world ticks only (menus and dialogs pause it), unique rooms per
game, every hostile kill as 1, and items summed over `first_collection` pickups only.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field


@dataclass
class FitnessWeights:
    rooms: float = 1.0
    kills: float = 0.25
    items: float = 0.1

    @classmethod
    def from_config(cls, cfg: dict) -> "FitnessWeights":
        return cls(rooms=cfg["w_rooms"], kills=cfg["w_kills"], items=cfg["w_items"])


@dataclass
class EpisodeStats:
    tick_rate: int = 60
    ticks: int = 0
    start_world_tick: int | None = None
    world_tick: int = 0
    rooms: set[str] = field(default_factory=set)
    kills: int = 0
    items: int = 0
    died: bool = False
    cause: str | None = None
    end_reason: str | None = None
    event_counts: Counter = field(default_factory=Counter)

    def update(self, obs: dict, events: list[dict], ticks: int = 0) -> None:
        self.ticks += ticks
        world_tick = obs["world"]["world_tick"]
        if self.start_world_tick is None:
            self.start_world_tick = world_tick
        self.world_tick = world_tick
        for e in events:
            kind, data = e["type"], e["data"]
            self.event_counts[kind] += 1
            if kind == "room_entered":
                self.rooms.add(data["room_id"])
            elif kind == "enemy_killed":
                self.kills += 1
            elif kind == "item_picked_up" and data["first_collection"]:
                self.items += data["count"]
            elif kind == "player_died":
                self.died = True
                self.cause = data["cause"]
        if obs["done"]:
            self.died = True

    @property
    def world_ticks(self) -> int:
        return self.world_tick - (self.start_world_tick or 0)

    @property
    def minutes_alive(self) -> float:
        return self.world_ticks / self.tick_rate / 60

    def fitness(self, w: FitnessWeights) -> float:
        return self.minutes_alive + w.rooms * len(self.rooms) + w.kills * self.kills + w.items * self.items

    def summary(self, w: FitnessWeights) -> dict:
        return {
            "fitness": round(self.fitness(w), 4),
            "minutes_alive": round(self.minutes_alive, 3),
            "rooms": len(self.rooms),
            "kills": self.kills,
            "items": self.items,
            "ticks": self.ticks,
            "world_ticks": self.world_ticks,
            "died": self.died,
            "cause": self.cause,
            "end_reason": self.end_reason,
            "event_counts": dict(self.event_counts),
        }
