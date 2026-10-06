"""
encoder — observation → network inputs. The only one: training, recording and play all use it,
and its version is stored in every model so a changed encoder refuses old models.

Category one-hots are sized from the `meta()` lists the model was trained on (stored in its
JSON), not the running game's, so a category the game appends later just reads as zeros.
Categories are matched by name; ids (`type_id`, `item_id`, `room_id`) never reach the network.

The raw observation is ~5k one-hot values (128 inventory slots alone ~1.7k), so it is summarized:

- tiles: a 9×9 window around the player in 6 channels, plus the nearest cell of every tile
  category anywhere in the 15×15 grid;
- entities: the 8 nearest slots in full;
- inventory: presence and count per item category, and how full it is;
- short memory, reset each episode: the way into the current room, whether the room was seen
  before, ticks since a new room, and the previous action.
"""
from __future__ import annotations

import math

import numpy as np

ENCODER_VERSION = 2

# Buttons the agent never presses. MINUS only opens the map, which freezes the world and helps
# nothing the fitness rewards. The inventory (Y) stays: equipping weapons goes through it.
EXCLUDED_BUTTONS = ("MINUS",)

LOCAL_GRID = 9
ENTITY_SLOTS_USED = 8
# Tile categories grouped into the local window's channels; anything else (floor) is all zeros.
TILE_CHANNELS = (
    ("wall", "water", "unknown"),
    ("door_open",),
    ("door_locked", "fence_locked"),
    ("chest", "bed"),
    ("hazard",),
    ("placed_object",),
)
# One room entry far from the door reads as 1.
ENTRY_SCALE_TILES = 20
# Ticks without a new room that read as 1 (one minute of world time).
NEW_ROOM_PRESSURE_TICKS = 3600
ITEM_COUNT_SCALE = 10
CURSOR_SCALE = 12

# Every meta list the encoder reads, i.e. what a model must be trained and played against.
META_LISTS = (
    "buttons", "dpad", "tile_categories", "entity_categories", "item_categories", "debuff_categories",
    "menu_surfaces", "menu_cursor_regions", "input_modes", "inventory_sub_modes", "facings",
)


def meta_lists(meta: dict) -> dict:
    """The parts of `meta()` a model depends on, for its JSON."""
    return {
        "schema_version": meta["schema_version"],
        "observation_sizes": meta["observation_sizes"],
        **{k: list(meta[k]) for k in META_LISTS},
    }


def check_compatible(trained: dict, live: dict) -> list[str]:
    """
    Problems running a model trained on `trained` (its stored meta lists) against `live` meta.
    Appends are allowed (the contract is append-only); anything else is a mismatch.
    """
    problems = []
    if trained["schema_version"] != live["schema_version"]:
        problems.append(f"schema_version {trained['schema_version']} != game {live['schema_version']}")
    if trained["observation_sizes"] != live["observation_sizes"]:
        problems.append(f"observation_sizes {trained['observation_sizes']} != game {live['observation_sizes']}")
    for key in META_LISTS:
        old, new = trained[key], list(live[key])
        if new[: len(old)] != old:
            problems.append(f"meta.{key} changed: model {old}, game {new}")
    return problems


def _one_hot(index: int, n: int) -> list[float]:
    v = [0.0] * n
    if 0 <= index < n:
        v[index] = 1.0
    return v


def _clip(v: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return lo if v < lo else hi if v > hi else v


class Encoder:
    """Stateful per episode (the short memory): call `reset()` at every episode start."""

    def __init__(self, meta: dict):
        self.lists = meta_lists(meta)
        L = self.lists
        self.dpad = L["dpad"]
        self.buttons = [b for b in L["buttons"] if b not in EXCLUDED_BUTTONS]
        self.n_actions = (len(self.dpad), len(self.buttons) + 1)
        self.grid = meta["observation_sizes"]["tile_grid"]
        self.debuff_flags = meta["observation_sizes"]["debuff_flags"]
        self.weapon_slots = meta["observation_sizes"]["weapon_slots"]
        self._index = {k: {name: i for i, name in enumerate(L[k])} for k in META_LISTS}
        self._tile_channel = {name: c for c, names in enumerate(TILE_CHANNELS) for name in names}
        self.size = len(self._encode_static(_blank_observation(meta)))
        self.reset()

    def reset(self) -> None:
        self.entry = (0.0, 0.0)
        self.room_seen_before = 0.0
        self.last_new_room_tick = 0
        self.rooms_discovered = None
        self.prev_action = (0, 0)

    def encode(self, obs: dict, events: list[dict]) -> np.ndarray:
        """Inputs for this decision. `events` are the ones since the last decision."""
        p = obs["player"]
        world_tick = obs["world"]["world_tick"]
        for e in events:
            if e["type"] == "room_entered":
                self.entry = (p["x"], p["y"])
                self.room_seen_before = 0.0 if e["data"]["first_visit"] else 1.0
        rooms = obs["world"]["rooms_discovered"]
        if self.rooms_discovered is None or rooms > self.rooms_discovered:
            self.last_new_room_tick = world_tick
        self.rooms_discovered = rooms

        memory = [
            _clip((self.entry[0] - p["x"]) / ENTRY_SCALE_TILES),
            _clip((self.entry[1] - p["y"]) / ENTRY_SCALE_TILES),
            self.room_seen_before,
            min((world_tick - self.last_new_room_tick) / NEW_ROOM_PRESSURE_TICKS, 1.0),
            *_one_hot(self.prev_action[0], self.n_actions[0]),
            *_one_hot(self.prev_action[1], self.n_actions[1]),
        ]
        return np.asarray(self._encode_static(obs) + memory, dtype=np.float32)

    def observe_action(self, action: tuple[int, int]) -> None:
        self.prev_action = action

    def frame(self, action: tuple[int, int]) -> dict:
        """Controller frame for (d-pad index, button index); button 0 is none."""
        dpad, button = action
        return {"dpad": self.dpad[dpad], "pressed": [] if button == 0 else [self.buttons[button - 1]]}

    @property
    def input_size(self) -> int:
        return self.size + 4 + sum(self.n_actions)

    # -- the observation itself ----------------------------------------------------------------

    def _encode_static(self, obs: dict) -> list[float]:
        idx = self._index
        p, w, m, eq = obs["player"], obs["world"], obs["menu"], obs["equipped"]
        n_items = len(self.lists["item_categories"])
        out: list[float] = []

        # Player.
        out += [p["hp_frac"], p["hunger_frac"], p["stamina_frac"]]
        out += [1.0 if f else 0.0 for f in p["debuffs"][: self.debuff_flags]]
        out += [float(p["is_rolling"]), float(p["is_mounted"]), float(p["is_sleeping"])]
        out += _one_hot(idx["facings"].get(p["facing"], -1), len(self.lists["facings"]))

        # World. Time of day as a point on the clock, so midnight has no seam.
        angle = 2 * math.pi * w["time_of_day"]
        out += [math.sin(angle), math.cos(angle), float(w["is_night"]), float(w["can_sleep_here"])]

        # Tiles.
        out += self._tiles(obs["tiles"])

        # Entities.
        ecats = len(self.lists["entity_categories"])
        for e in obs["entities"][:ENTITY_SLOTS_USED]:
            out += _one_hot(idx["entity_categories"].get(e["category"], -1), ecats)
            out += [
                _clip(e["dx"] / 7), _clip(e["dy"] / 7), min(e["dist"] / 10, 1.0),
                _clip(e["vx"] / 8), _clip(e["vy"] / 8), e["hp_frac"],
                float(e["hostile"]), float(e["alerted"]),
                e["threat"], e["toughness"], e["reach"], e["speed_ratio"],
            ]

        # Inventory, summarized per item category.
        counts = [0] * n_items
        used = 0
        for slot in obs["inventory"]:
            c = idx["item_categories"].get(slot["category"], 0)
            if c > 0:
                counts[c] += slot["count"]
                used += 1
        out += [1.0 if c > 0 else 0.0 for c in counts[1:]]
        out += [min(c / ITEM_COUNT_SCALE, 1.0) for c in counts[1:]]
        cap = obs["inventory_capacity"]
        out += [used / cap if cap > 0 else 0.0]

        # Equipment.
        active = eq["active_slot"]
        weapons = eq["weapons"]
        held = weapons[active]["category"] if 0 <= active < len(weapons) else "none"
        out += _one_hot(idx["item_categories"].get(held, 0), n_items)
        out += _one_hot(active, self.weapon_slots)
        out += [1.0 if s["category"] != "none" else 0.0 for s in weapons[: self.weapon_slots]]
        out += [1.0 if eq[k]["category"] != "none" else 0.0 for k in ("headgear", "armor", "shoes", "backpack")]

        # Menus.
        out += _one_hot(idx["menu_surfaces"].get(m["surface"], -1), len(self.lists["menu_surfaces"]))
        out += _one_hot(idx["input_modes"].get(m["input_mode"], -1), len(self.lists["input_modes"]))
        out += _one_hot(idx["inventory_sub_modes"].get(m["sub_mode"], -1), len(self.lists["inventory_sub_modes"]))
        out += _one_hot(idx["menu_cursor_regions"].get(m["cursor_region"], -1), len(self.lists["menu_cursor_regions"]))
        out += [_clip((m["cursor"]["row"] + 1) / CURSOR_SCALE, 0, 1), _clip((m["cursor"]["col"] + 1) / CURSOR_SCALE, 0, 1)]
        slot = m["cursor_slot"]
        under = obs["inventory"][slot]["category"] if 0 <= slot < len(obs["inventory"]) else "none"
        out += _one_hot(idx["item_categories"].get(under, 0), n_items)
        out += [float(m["building"]), float(m["build_valid"])]

        # Dogs.
        dogs = obs["dogs"]
        out += [dogs["tamed"] / dogs["cap"] if dogs["cap"] > 0 else 0.0, 1.0 if dogs["cap"] > 0 else 0.0]
        return out

    def _tiles(self, tiles: list[list[str]]) -> list[float]:
        n = self.grid
        c = n // 2
        r = LOCAL_GRID // 2
        channels = np.zeros((len(TILE_CHANNELS), LOCAL_GRID, LOCAL_GRID), dtype=np.float32)
        tile_names = self.lists["tile_categories"]
        tile_index = self._index["tile_categories"]
        nearest: list[tuple[int, int, int] | None] = [None] * len(tile_names)
        for row in range(n):
            line = tiles[row]
            dy = row - c
            for col in range(n):
                name = line[col]
                dx = col - c
                if abs(dx) <= r and abs(dy) <= r:
                    ch = self._tile_channel.get(name)
                    if ch is not None:
                        channels[ch, dy + r, dx + r] = 1.0
                t = tile_index.get(name)
                if t is not None:
                    d = abs(dx) + abs(dy)
                    best = nearest[t]
                    if best is None or d < best[0]:
                        nearest[t] = (d, dx, dy)
        near: list[float] = []
        for best in nearest:
            near += [0.0, 0.0, 0.0] if best is None else [1.0, best[1] / c, best[2] / c]
        return channels.ravel().tolist() + near


def _blank_observation(meta: dict) -> dict:
    """A padded observation of the right shape, for sizing the encoder."""
    sizes = meta["observation_sizes"]
    none_slot = {"category": "none", "item_id": ""}
    return {
        "player": {
            "x": 0, "y": 0, "facing": meta["facings"][0], "hp_frac": 0, "hunger_frac": 0, "stamina_frac": 0,
            "debuffs": [False] * sizes["debuff_flags"], "is_rolling": False, "is_mounted": False, "is_sleeping": False,
        },
        "world": {"time_of_day": 0, "is_night": False, "can_sleep_here": False, "rooms_discovered": 0, "world_tick": 0},
        "tiles": [["unknown"] * sizes["tile_grid"] for _ in range(sizes["tile_grid"])],
        "entities": [{
            "category": "none", "dx": 0, "dy": 0, "dist": 0, "vx": 0, "vy": 0, "hp_frac": 0, "hostile": False,
            "alerted": False, "threat": 0, "toughness": 0, "reach": 0, "speed_ratio": 0,
        }] * sizes["entity_slots"],
        "inventory": [{"category": "none", "count": 0, "item_id": ""}] * sizes["inventory_slots"],
        "inventory_capacity": 0,
        "equipped": {
            "active_slot": 0, "weapons": [none_slot] * sizes["weapon_slots"],
            "headgear": none_slot, "armor": none_slot, "shoes": none_slot, "backpack": none_slot,
        },
        "menu": {
            "surface": "none", "input_mode": "gameplay", "cursor_region": "none", "cursor": {"row": -1, "col": -1},
            "cursor_slot": -1, "sub_mode": "none", "building": False, "build_valid": False,
        },
        "dogs": {"tamed": 0, "cap": 0},
        "done": False,
    }
