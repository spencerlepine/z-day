"""
fitness — the one reward: minutes alive (world time) plus weighted rooms past the starting one,
tiles, kills and items, minus weighted idle minutes and a flat penalty for a frozen ending.

`EpisodeStats` is fed every step's observation and events and counts the terms the way the
design fixes them: survival in world ticks only (menus and dialogs pause it), unique rooms per
game, every hostile kill the player caused as 1 (dog and enemy-grenade kills excluded), and items summed over `first_collection` pickups only.

Hiding and running laps in a safe room are what a pure survival score breeds, so two more terms
push against them: unique (room, tile) cells stepped on, which a lap stops earning after one pass,
and idle minutes, the world time spent within `IDLE_RADIUS_TILES` of one spot past
`IDLE_GRACE_TICKS` in a row. Opening a menu and leaving it open freezes the world, so it dodges
both death and idle time; the frozen penalty makes that ending score below playing.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

# `enemy_killed` sources the player didn't cause: a dog's bite and an enemy's own grenade or fireball.
NON_PLAYER_KILL_SOURCES = frozenset({"dog", "enemy_throw"})

# Moving less than this far from where the player stood still counts as standing still.
IDLE_RADIUS_TILES = 1.5
# World ticks in one spot before they start counting as idle (5 s: a fight, a chest, a door).
IDLE_GRACE_TICKS = 300


@dataclass
class FitnessWeights:
    rooms: float = 1.0
    kills: float = 0.25
    items: float = 0.1
    tiles: float = 0.0
    idle: float = 0.0
    frozen: float = 0.0

    @classmethod
    def from_config(cls, cfg: dict) -> "FitnessWeights":
        return cls(
            rooms=cfg["w_rooms"], kills=cfg["w_kills"], items=cfg["w_items"],
            tiles=cfg.get("w_tiles", 0.0), idle=cfg.get("w_idle", 0.0),
            frozen=cfg.get("w_frozen", 0.0),
        )


@dataclass
class EpisodeStats:
    tick_rate: int = 60
    ticks: int = 0
    start_world_tick: int | None = None
    world_tick: int = 0
    rooms: set[str] = field(default_factory=set)
    tiles: set[tuple[str, int, int]] = field(default_factory=set)
    idle_ticks: int = 0
    idle_anchor: tuple[float, float] | None = None
    idle_streak: int = 0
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
        self._track_position(obs, world_tick - self.world_tick if self.idle_anchor else 0)
        self.world_tick = world_tick
        for e in events:
            kind, data = e["type"], e["data"]
            self.event_counts[kind] += 1
            if kind == "room_entered":
                self.rooms.add(data["room_id"])
            elif kind == "enemy_killed":
                if data["source"] not in NON_PLAYER_KILL_SOURCES:
                    self.kills += 1
            elif kind == "item_picked_up" and data["first_collection"]:
                self.items += data["count"]
            elif kind == "player_died":
                self.died = True
                self.cause = data["cause"]
        if obs["done"]:
            self.died = True

    def _track_position(self, obs: dict, world_dt: int) -> None:
        p = obs["player"]
        x, y = p["x"], p["y"]
        self.tiles.add((obs["world"]["room_id"], int(x), int(y)))
        ax, ay = self.idle_anchor or (x, y)
        if self.idle_anchor is None or (x - ax) ** 2 + (y - ay) ** 2 > IDLE_RADIUS_TILES ** 2:
            self.idle_anchor, self.idle_streak = (x, y), 0
            return
        self.idle_ticks += max(0, min(world_dt, self.idle_streak + world_dt - IDLE_GRACE_TICKS))
        self.idle_streak += world_dt

    @property
    def idle_minutes(self) -> float:
        return self.idle_ticks / self.tick_rate / 60

    @property
    def world_ticks(self) -> int:
        return self.world_tick - (self.start_world_tick or 0)

    @property
    def minutes_alive(self) -> float:
        return self.world_ticks / self.tick_rate / 60

    def fitness(self, w: FitnessWeights) -> float:
        return (
            self.minutes_alive + w.rooms * max(0, len(self.rooms) - 1) + w.tiles * len(self.tiles)
            + w.kills * self.kills + w.items * self.items - w.idle * self.idle_minutes
            - w.frozen * (self.end_reason == "frozen")
        )

    def summary(self, w: FitnessWeights) -> dict:
        return {
            "fitness": round(self.fitness(w), 4),
            "minutes_alive": round(self.minutes_alive, 3),
            "rooms": len(self.rooms),
            "tiles": len(self.tiles),
            "idle_minutes": round(self.idle_minutes, 3),
            "kills": self.kills,
            "items": self.items,
            "ticks": self.ticks,
            "world_ticks": self.world_ticks,
            "died": self.died,
            "cause": self.cause,
            "end_reason": self.end_reason,
            "event_counts": dict(self.event_counts),
        }
