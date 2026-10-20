"""
evolve — the generation loop: mutate, evaluate, select, save, resume.

One generation: the parent unchanged plus `size - 1` mutated copies (generation 0: all random)
play fresh games in parallel; the best member (or the mean of the top k) becomes the next parent.
Re-scoring the unchanged parent in a fresh game every generation keeps a lucky win from sticking,
and each member's fitness is the mean over `games_per_member` games, so one lucky game can't win.

Everything is saved at the end of a generation, `state.json` last, each file written then renamed.
A generation interrupted mid-way left nothing behind and is simply replayed on the next start.
"""
from __future__ import annotations

import csv
import json
import time
from datetime import datetime, timezone

import numpy as np

from ..browser import ensure_server, git_commit
from ..config import RunPaths
from ..env.encoder import ENCODER_VERSION, Encoder, check_compatible, meta_lists
from ..env.game_env import GameEnv
from ..models import promote, write_json
from ..policy import init_params, layer_sizes, load_params, param_count, save_params
from .workers import WorkerPool, member_task

CSV_FIELDS = ["generation", "best", "mean", "median", "max_ticks", "cap_hits", "best_rooms", "best_kills", "best_items", "best_minutes", "wall_seconds", "sigma"]


def fetch_meta(cfg: dict) -> dict:
    game = cfg["game"]
    with GameEnv(game["url"], flags=game["chromium_flags"], skip_intro=False) as env:
        return env.meta()


def _new_state(cfg: dict, meta: dict, sizes: list[int]) -> dict:
    rng = np.random.default_rng()
    return {
        "generation": -1,
        "max_ticks": cfg["episode"]["max_ticks"],
        "rng": rng.bit_generator.state,
        "meta": meta_lists(meta),
        "sizes": sizes,
        "encoder_version": ENCODER_VERSION,
        "action_repeat": cfg["episode"]["action_repeat"],
        "governor": cfg["episode"].get("governor"),
        "fitness": cfg["fitness"],
        "best": {"fitness": float("-inf"), "generation": -1, "max_ticks": cfg["episode"]["max_ticks"]},
        "history": [],
        "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


def _load_state(paths: RunPaths, cfg: dict, live: dict) -> dict:
    state = json.loads(paths.state.read_text())
    problems = check_compatible(state["meta"], live)
    if state["encoder_version"] != ENCODER_VERSION:
        problems.append(f"encoder_version {state['encoder_version']} != {ENCODER_VERSION}")
    sizes = layer_sizes(Encoder(state["meta"]), cfg["network"]["hidden"])
    if sizes != state["sizes"]:
        problems.append(f"network {state['sizes']} != config {sizes}")
    if problems:
        raise SystemExit(f"run {paths.root.name} can't resume on this game/config (start a new run_name):\n  " + "\n  ".join(problems))
    return state


def _select(cfg: dict, members: list[np.ndarray], fitness: np.ndarray) -> np.ndarray:
    order = np.argsort(-fitness, kind="stable")
    pop = cfg["population"]
    if pop["selection"] == "top_k":
        return np.mean([members[i] for i in order[: pop["top_k"]]], axis=0).astype(np.float32)
    if pop["selection"] != "copy_best":
        raise SystemExit(f"population.selection must be copy_best or top_k, got {pop['selection']}")
    return members[order[0]].copy()


def _adapt(pop: dict, stale: int) -> tuple[float, int]:
    """Mutation sigma and fresh random members for a generation `stale` generations past the last new top score."""
    ad = pop.get("adaptive") or {}
    if not ad.get("enabled") or stale < ad["patience"]:
        return pop["mutation_sigma"], 0
    steps = stale // ad["patience"]
    sigma = min(pop["mutation_sigma"] * ad["sigma_factor"] ** steps, ad["sigma_max"])
    fresh = int(ad["catastrophe_fraction"] * pop["size"]) if stale % ad["patience"] == 0 else 0
    return sigma, min(fresh, pop["size"] - 1)


def train(cfg: dict, run: str, generations: int | None = None) -> None:
    ensure_server(cfg["game"]["url"], cfg["game"]["serve"], cfg["game"].get("build_dir", "game-build"), restart=True)
    paths = RunPaths.for_run(run)
    live = fetch_meta(cfg)
    if paths.state.exists():
        state = _load_state(paths, cfg, live)
        _, parent = load_params(paths.parent)
        print(f"resuming run {run} at generation {state['generation'] + 1}")
        governor = cfg["episode"].get("governor")
        if state.get("governor") != governor:
            # Scores under different input limits don't compare: the next generation sets a new best-ever.
            print(f"input governor changed ({state.get('governor')} -> {governor}); best-ever fitness reset")
            state["governor"] = governor
            state["best"] = {**state["best"], "fitness": float("-inf")}
        if state.get("fitness") != cfg["fitness"]:
            # A new scoring scale: best-ever and the plateau both restart from the next generation.
            print(f"fitness weights changed ({state.get('fitness')} -> {cfg['fitness']}); best-ever fitness and plateau reset")
            state["fitness"] = cfg["fitness"]
            state["best"] = {**state["best"], "fitness": float("-inf")}
            state["plateau"] = {"fitness": float("-inf"), "generation": state["generation"]}
    else:
        sizes = layer_sizes(Encoder(live), cfg["network"]["hidden"])
        state = _new_state(cfg, live, sizes)
        parent = None
        print(f"new run {run}: network {sizes}, {param_count(sizes):,} weights")

    pop = cfg["population"]
    rec = cfg["recording"]
    auto = cfg["episode"]["auto_raise_cap"]
    sizes = state["sizes"]
    rng = np.random.default_rng()
    rng.bit_generator.state = state["rng"]
    commit = git_commit()

    with WorkerPool(cfg, cfg["workers"]) as pool:
        done_here = 0
        while generations is None or done_here < generations:
            gen = state["generation"] + 1
            max_ticks = state["max_ticks"]
            # The top generation score since adaptive mutation started; best-ever may predate a fitness change.
            plateau = state.setdefault("plateau", {"fitness": float("-inf"), "generation": gen - 1})
            sigma, fresh = _adapt(pop, gen - 1 - plateau["generation"])
            if parent is None:
                members = [init_params(sizes, rng) for _ in range(pop["size"])]
            else:
                members = [parent] + [
                    (parent + sigma * rng.standard_normal(parent.size)).astype(np.float32)
                    for _ in range(pop["size"] - 1 - fresh)
                ] + [init_params(sizes, rng) for _ in range(fresh)]
            if sigma != pop["mutation_sigma"] or fresh:
                print(f"  no new top score (target {plateau['fitness']:.3f}) since generation {plateau['generation']}: sigma {sigma:.4f}, {fresh} fresh random members")
            started = time.monotonic()
            games = pop["games_per_member"]
            played: list[list[dict]] = [[] for _ in members]
            tasks = [
                member_task(i * games + g, state["meta"], sizes, m, max_ticks)
                for i, m in enumerate(members) for g in range(games)
            ]
            for n, r in enumerate(pool.play(tasks), 1):
                i = r["index"] // games
                played[i].append(r)
                print(f"  gen {gen} member {i:02d} game {len(played[i])}/{games}: fitness {r['fitness']:.3f} "
                      f"({r['minutes_alive']:.2f} min, {r['rooms']} rooms, {r['tiles']} tiles, {r['idle_minutes']:.2f} idle min, "
                      f"{r['kills']} kills, {r['items']} items, "
                      f"{r['end_reason']}) [{n}/{len(tasks)}]", flush=True)
            wall = time.monotonic() - started
            results = [_combine(i, g) for i, g in enumerate(played)]
            fitness = np.array([r["fitness"] for r in results])
            best_i = int(np.argmax(fitness))
            best = results[best_i]
            parent = _select(cfg, members, fitness)
            cap_hits = sum(g["end_reason"] == "cap" for r in results for g in r["games"])

            # Members first, state last: until state.json moves on, this generation never happened.
            if gen % rec["record_every"] == 0:
                gen_dir = paths.members_of(gen)
                for i, m in enumerate(members):
                    save_params(gen_dir / f"m{i:02d}.npz", sizes, m)
                write_json(gen_dir / "members.json", {
                    "generation": gen, "max_ticks": max_ticks, "best_index": best_i, "game_commit": commit,
                    "sizes": sizes, "meta": state["meta"], "results": results,
                })
            if best["fitness"] > plateau["fitness"]:
                state["plateau"] = {"fitness": best["fitness"], "generation": gen}
            if best["fitness"] > state["best"]["fitness"]:
                save_params(paths.best, sizes, members[best_i])
                state["best"] = {"fitness": best["fitness"], "generation": gen, "max_ticks": max_ticks}
            save_params(paths.parent, sizes, parent)

            row = {
                "generation": gen, "best": round(float(fitness.max()), 4), "mean": round(float(fitness.mean()), 4),
                "median": round(float(np.median(fitness)), 4), "max_ticks": max_ticks, "cap_hits": cap_hits,
                "best_rooms": best["rooms"], "best_kills": best["kills"], "best_items": best["items"],
                "best_minutes": best["minutes_alive"], "wall_seconds": round(wall, 1), "sigma": round(sigma, 5),
            }
            state["history"].append(row)
            if auto["enabled"] and cap_hits >= auto["fraction"] * len(tasks) and max_ticks < auto["max_ticks"]:
                state["max_ticks"] = min(int(max_ticks * auto["factor"]), auto["max_ticks"])
                print(f"  {cap_hits}/{len(tasks)} reached the cap: raised to {state['max_ticks']} ticks")
            state["generation"] = gen
            state["rng"] = rng.bit_generator.state
            write_json(paths.state, state)
            _write_csv(paths, state["history"])
            print(f"generation {gen}: best {row['best']:.3f}, mean {row['mean']:.3f}, {wall:.0f} s", flush=True)

            if cfg["promote_every"] and gen % cfg["promote_every"] == 0:
                for line in promote(run, state):
                    print(f"  promoted {line}")
            done_here += 1


def _combine(index: int, games: list[dict]) -> dict:
    """One member's result: the mean of its games' numbers, plus each game."""
    mean = lambda k: round(float(np.mean([g[k] for g in games])), 4)
    return {
        "index": index,
        **{k: mean(k) for k in ("fitness", "minutes_alive", "rooms", "kills", "items", "wall_seconds")},
        "games": sorted(games, key=lambda g: g["index"]),
    }


def _write_csv(paths: RunPaths, history: list[dict]) -> None:
    """Rewritten from `state.json` each generation, so a replayed generation never shows twice."""
    paths.fitness_csv.parent.mkdir(parents=True, exist_ok=True)
    tmp = paths.fitness_csv.with_name(paths.fitness_csv.name + ".tmp")
    with open(tmp, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        w.writeheader()
        w.writerows(history)
    tmp.replace(paths.fitness_csv)
