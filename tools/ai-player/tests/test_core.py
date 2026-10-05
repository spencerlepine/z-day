"""Encoder, fitness, policy and model checks on a real observation captured from the game."""
import copy
import json
from pathlib import Path

import numpy as np
import pytest

from ai_player.env.encoder import Encoder, check_compatible, meta_lists
from ai_player.env.fitness import EpisodeStats, FitnessWeights
from ai_player.policy import Agent, Network, init_params, layer_sizes, load_params, param_count, save_params

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "game.json").read_text())
META, OBS, EVENTS = FIXTURE["meta"], FIXTURE["observation"], FIXTURE["events"]


def event(kind, tick=0, **data):
    return {"type": kind, "tick": tick, "frame": tick, "data": data}


def test_encoder_size_is_fixed_and_finite():
    enc = Encoder(META)
    x = enc.encode(OBS, EVENTS)
    assert x.shape == (enc.input_size,)
    assert x.dtype == np.float32
    assert np.all(np.isfinite(x))
    assert np.all(np.abs(x) <= 1.0)


def test_encoder_ignores_content_ids():
    enc = Encoder(META)
    renamed = copy.deepcopy(OBS)
    renamed["world"]["room_id"] = "some_new_room"
    for e in renamed["entities"]:
        e["type_id"] = "brand_new_zombie"
    for s in renamed["inventory"]:
        s["item_id"] = "brand_new_item"
    a = enc.encode(OBS, [])
    enc.reset()
    assert np.array_equal(a, enc.encode(renamed, []))


def test_encoder_appended_category_reads_as_zero():
    trained = meta_lists(META)
    enc = Encoder(trained)
    obs = copy.deepcopy(OBS)
    obs["tiles"][0][0] = "lava"
    assert np.all(np.isfinite(enc.encode(obs, [])))


def test_short_memory_resets_and_tracks_rooms():
    enc = Encoder(META)
    enc.encode(OBS, [event("room_entered", room_id="r1", first_visit=False)])
    assert enc.room_seen_before == 1.0
    enc.reset()
    assert enc.room_seen_before == 0.0
    assert enc.prev_action == (0, 0)


def test_compatibility_allows_appends_only():
    trained = meta_lists(META)
    live = copy.deepcopy(META)
    assert check_compatible(trained, live) == []
    live["tile_categories"].append("lava")
    assert check_compatible(trained, live) == []
    live["tile_categories"] = list(reversed(live["tile_categories"]))
    assert check_compatible(trained, live)
    live = copy.deepcopy(META)
    live["schema_version"] = 2
    assert check_compatible(trained, live)


def test_agent_frames_are_valid_controller_frames():
    enc = Encoder(META)
    sizes = layer_sizes(enc, [16])
    agent = Agent(enc, Network(sizes, init_params(sizes, np.random.default_rng(0))))
    frame = agent.act(OBS, EVENTS)
    assert set(frame) == {"dpad", "pressed"}
    assert frame["dpad"] in META["dpad"]
    assert len(frame["pressed"]) <= 1 and all(b in META["buttons"] for b in frame["pressed"])


def test_network_size_in_budget():
    sizes = layer_sizes(Encoder(META), [32, 32])
    assert 10_000 <= param_count(sizes) <= 50_000


def test_params_round_trip(tmp_path):
    sizes = [5, 4, 3]
    params = init_params(sizes, np.random.default_rng(1))
    save_params(tmp_path / "m.npz", sizes, params)
    s2, p2 = load_params(tmp_path / "m.npz")
    assert s2 == sizes and np.array_equal(p2, params)


def test_network_rejects_wrong_size():
    with pytest.raises(ValueError):
        Network([5, 4, 3], np.zeros(3, dtype=np.float32))


def obs_at(world_tick, done=False):
    return {"world": {"world_tick": world_tick}, "done": done}


def test_fitness_counts_world_time_unique_rooms_kills_and_first_items():
    s = EpisodeStats(tick_rate=60)
    s.update(obs_at(0), [event("room_entered", room_id="a", first_visit=True)])
    s.update(obs_at(3600), [
        event("room_entered", room_id="b", first_visit=True),
        event("room_entered", room_id="a", first_visit=False),
        event("enemy_killed", enemy_type="zombie", is_boss=False, source="fist"),
        event("enemy_killed", enemy_type="king", is_boss=True, source="fist"),
        event("item_picked_up", item_id="apple", count=3, item_category="food", source="ground", first_collection=True),
        event("item_picked_up", item_id="apple", count=3, item_category="food", source="ground", first_collection=False),
    ], ticks=4000)
    assert s.minutes_alive == 1.0
    assert len(s.rooms) == 2 and s.kills == 2 and s.items == 3
    w = FitnessWeights(rooms=1.0, kills=0.25, items=0.1)
    assert s.fitness(w) == pytest.approx(1.0 + 2 + 0.5 + 0.3)
    assert s.ticks == 4000


def test_fitness_paused_ticks_earn_nothing():
    s = EpisodeStats(tick_rate=60)
    s.update(obs_at(100), [])
    s.update(obs_at(100), [], ticks=10_000)
    assert s.minutes_alive == 0


def test_death_ends():
    s = EpisodeStats()
    s.update(obs_at(0), [])
    s.update(obs_at(10, done=True), [event("player_died", cause="zombie")], ticks=10)
    assert s.died and s.cause == "zombie"
