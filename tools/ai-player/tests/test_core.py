"""Encoder, fitness, policy and model checks on a real observation captured from the game."""
import copy
import json
from pathlib import Path

import numpy as np
import pytest

from ai_player.env.encoder import Encoder, check_compatible, meta_lists
from ai_player.env.fitness import EpisodeStats, FitnessWeights
from ai_player.policy import Agent, InputGovernor, Network, init_params, layer_sizes, load_params, param_count, save_params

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


def test_agent_never_presses_minus():
    enc = Encoder(META)
    assert "MINUS" not in enc.buttons
    assert all("MINUS" not in enc.frame((0, b))["pressed"] for b in range(enc.n_actions[1]))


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


def obs_at(world_tick, done=False, x=0.0, y=0.0, room_id="a"):
    return {"player": {"x": x, "y": y}, "world": {"world_tick": world_tick, "room_id": room_id}, "done": done}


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
    assert s.fitness(w) == pytest.approx(1.0 + 1 + 0.5 + 0.3)
    assert s.ticks == 4000


def test_fitness_paused_ticks_earn_nothing():
    s = EpisodeStats(tick_rate=60)
    s.update(obs_at(100), [])
    s.update(obs_at(100), [], ticks=10_000)
    assert s.minutes_alive == 0


def test_fitness_idle_counts_world_time_in_one_spot_past_the_grace():
    s = EpisodeStats(tick_rate=60)
    s.update(obs_at(0), [])
    s.update(obs_at(300, x=0.5), [])
    s.update(obs_at(300, x=0.5), [], ticks=10_000)
    s.update(obs_at(3900, x=1.0), [])
    assert s.idle_minutes == 1.0
    s.update(obs_at(4000, x=5.0), [])
    s.update(obs_at(4300, x=5.0), [])
    assert s.idle_minutes == 1.0
    w = FitnessWeights(rooms=0, idle=2.0)
    assert s.fitness(w) == pytest.approx(s.minutes_alive - 2.0)


def test_fitness_frozen_ending_pays_the_flat_penalty():
    s = EpisodeStats(tick_rate=60)
    s.update(obs_at(0), [event("room_entered", room_id="a", first_visit=True)])
    w = FitnessWeights(rooms=5.0, frozen=5.0)
    assert s.fitness(w) == 0
    s.end_reason = "frozen"
    assert s.fitness(w) == -5.0


def test_fitness_tiles_count_once_per_room():
    s = EpisodeStats()
    for x in (0.2, 0.8, 1.5, 2.5, 1.5, 0.2):
        s.update(obs_at(0, x=x), [])
    s.update(obs_at(0, x=0.2, room_id="b"), [])
    assert len(s.tiles) == 4


def test_death_ends():
    s = EpisodeStats()
    s.update(obs_at(0), [])
    s.update(obs_at(10, done=True), [event("player_died", cause="zombie")], ticks=10)
    assert s.died and s.cause == "zombie"


class _WalkingEnv:
    """Each step advances the world `n` ticks and moves one tile; a new room every `room_every` steps."""

    def __init__(self, room_every):
        self.room_every, self.steps = room_every, 0

    def meta(self):
        return {"tick_rate": 60}

    def reset(self):
        return obs_at(0), [event("room_entered", room_id="r0", first_visit=True)]

    def step(self, frame, n, render=False):
        self.steps += 1
        room = f"r{self.steps // self.room_every}"
        events = [event("room_entered", room_id=room, first_visit=True)] if self.steps % self.room_every == 0 else []
        return obs_at(self.steps * n, x=float(self.steps), room_id=room), events, False


class _NoopAgent:
    def reset(self):
        pass

    def act(self, obs, events):
        return None


def test_episode_ends_stuck_without_a_new_room():
    from ai_player.env.episode import run_episode
    stats = run_episode(_WalkingEnv(room_every=10**9), _NoopAgent(), action_repeat=4, max_ticks=10_000, max_stale_ticks=400)
    assert stats.end_reason == "stuck" and stats.world_ticks == 400
    stats = run_episode(_WalkingEnv(room_every=50), _NoopAgent(), action_repeat=4, max_ticks=10_000, max_stale_ticks=400)
    assert stats.end_reason == "cap"


def _governor(**kw):
    opts = {"rate": 5.0, "burst": 3, "reversal_cooldown_ticks": 10, **kw}
    return InputGovernor(META["dpad"], 4, **opts)


def test_governor_budget_runs_out_and_refills():
    gov = _governor()
    left, right, up = (META["dpad"].index(d) for d in ("left", "right", "up"))
    assert gov.filter((left, 1)) == (left, 1)  # turn + press: 2 of 3 tokens
    assert gov.filter((left, 1)) == (left, 1)  # held direction is free; the press spends the last token
    assert gov.filter((up, 1)) == (left, 0)  # out of tokens: keeps holding, no press
    for _ in range(6):
        gov.filter((left, 0))
    assert gov.filter((up, 0)) == (up, 0)


def test_governor_blocks_fast_reversal():
    gov = _governor(burst=10, rate=60.0)
    left, right = META["dpad"].index("left"), META["dpad"].index("right")
    assert gov.filter((left, 0)) == (left, 0)
    assert gov.filter((right, 0)) == (left, 0)
    assert gov.filter((0, 0)) == (0, 0)  # release is free, and doesn't reset the cooldown
    assert gov.filter((right, 0)) == (right, 0)


def test_agent_previous_action_is_the_governed_one():
    enc = Encoder(META)
    sizes = layer_sizes(enc, [16])
    agent = Agent(enc, Network(sizes, init_params(sizes, np.random.default_rng(0))), _governor(burst=0, rate=0.0))
    agent.reset()
    frame = agent.act(OBS, EVENTS)
    assert frame == {"dpad": "none", "pressed": []}
    assert enc.prev_action == (0, 0)


def test_adaptive_mutation_steps_and_catastrophe():
    from ai_player.train.evolve import _adapt
    pop = {"size": 25, "mutation_sigma": 0.02,
           "adaptive": {"enabled": True, "patience": 20, "sigma_factor": 1.5, "sigma_max": 0.04, "catastrophe_fraction": 0.9}}
    assert _adapt(pop, 19) == (0.02, 0)
    assert _adapt(pop, 20) == pytest.approx((0.03, 22))
    assert _adapt(pop, 21) == pytest.approx((0.03, 0))
    assert _adapt(pop, 60) == pytest.approx((0.04, 22))
    assert _adapt({**pop, "adaptive": {**pop["adaptive"], "enabled": False}}, 60) == (0.02, 0)
    assert _adapt({k: v for k, v in pop.items() if k != "adaptive"}, 60) == (0.02, 0)
