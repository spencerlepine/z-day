"""
python -m ai_player <command>

  bench     random-input games in parallel: ticks/s per game and games per hour
  train     run generations (resumes at the last saved one)
  record    background recorder: MP4s of each recorded generation
  play      a committed model plays live in a visible browser
  promote   copy a run's parent (and best-ever member) into models/
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from .config import RunPaths, load_config


def _bench(cfg: dict, args) -> None:
    from .browser import ensure_server
    from .train.workers import WorkerPool

    ensure_server(cfg["game"]["url"], cfg["game"]["serve"], cfg["game"].get("build_dir", "game-build"))
    workers = args.workers or cfg["workers"]
    games = args.games or workers
    max_ticks = int(args.seconds * 60)
    tasks = [{"index": i, "random": True, "max_ticks": max_ticks} for i in range(games)]
    print(f"{games} random games, {workers} at a time, up to {args.seconds:.0f} s game time each")
    with WorkerPool(cfg, workers) as pool:
        # Workers launch their browsers lazily; warm them so start-up isn't counted.
        list(pool.play([{"index": -1, "random": True, "max_ticks": 4} for _ in range(workers)]))
        started = time.monotonic()
        results = list(pool.play(tasks))
    wall = time.monotonic() - started
    ticks = sum(r["ticks"] for r in results)
    per_game = [r["ticks"] / r["wall_seconds"] for r in results if r["wall_seconds"] > 0]
    print(f"{ticks:,} ticks in {wall:.1f} s: {ticks / wall:,.0f} ticks/s total, "
          f"{sum(per_game) / len(per_game):,.0f} ticks/s per game (incl. page load)")
    print(f"{games / wall * 3600:,.0f} games/hour at these lengths "
          f"(mean {ticks / games / 60:.1f} s game time); "
          f"a 1-hour game would take {216000 / (ticks / wall / workers) / 60:.1f} min per worker")
    ends = {}
    for r in results:
        ends[r["end_reason"]] = ends.get(r["end_reason"], 0) + 1
    print(f"endings: {ends}")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m ai_player")
    parser.add_argument("--config", type=Path, help="default: config.yaml next to ai_player/")
    sub = parser.add_subparsers(dest="command", required=True)

    b = sub.add_parser("bench", help="random-input games in parallel; measures throughput")
    b.add_argument("--workers", type=int)
    b.add_argument("--games", type=int, help="default: one per worker")
    b.add_argument("--seconds", type=float, default=120, help="game-time cap per game")

    t = sub.add_parser("train", help="run generations, resuming at the last saved one")
    t.add_argument("--run", help="default: run_name from the config")
    t.add_argument("--generations", type=int, help="stop after this many (default: until Ctrl+C)")
    t.add_argument("--workers", type=int)

    r = sub.add_parser("record", help="record videos of recorded generations, in the background")
    r.add_argument("--run")
    r.add_argument("--once", action="store_true", help="record what is pending, then exit")
    r.add_argument("--all", action="store_true", help="record every pending generation instead of skipping to the newest")

    p = sub.add_parser("play", help="a committed model plays the game")
    p.add_argument("--model", default="latest", help="a name in models/ or a path (default: latest)")
    p.add_argument("--record", metavar="OUT.mp4")
    p.add_argument("--restart", action="store_true", help="start a fresh game on death")
    p.add_argument("--headless", action="store_true", help="no window (use with --record)")

    m = sub.add_parser("promote", help="copy a run's parent and best member into models/")
    m.add_argument("--run")

    args = parser.parse_args(argv)
    cfg = load_config(args.config)
    run = getattr(args, "run", None) or cfg["run_name"]
    try:
        if args.command == "bench":
            _bench(cfg, args)
        elif args.command == "train":
            from .train.evolve import train

            if args.workers:
                cfg["workers"] = args.workers
            train(cfg, run, args.generations)
        elif args.command == "record":
            from .record.recorder import watch

            watch(cfg, run, once=args.once, all_pending=args.all)
        elif args.command == "play":
            from .play.play import play

            play(cfg, args.model, record=args.record, restart=args.restart, headless=args.headless)
        elif args.command == "promote":
            from .models import promote

            state_path = RunPaths.for_run(run).state
            if not state_path.exists():
                raise SystemExit(f"run {run} has no saved generation yet")
            for line in promote(run, json.loads(state_path.read_text())):
                print(f"promoted {line}")
    except KeyboardInterrupt:
        if args.command == "train":
            print("\nstopped; the next `train` resumes at the first unsaved generation", file=sys.stderr)
        sys.exit(130)


if __name__ == "__main__":
    main()
