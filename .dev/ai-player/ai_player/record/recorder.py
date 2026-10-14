"""
recorder — background process: MP4s of each recorded generation, never blocking training.

Reads `runs/<run>/members/gen_XXXX/`, picks the best member plus random others, and plays each
one's weights in a fresh game in headless Chromium. The recorder owns the clock: every
`ticks_per_frame` ticks it renders, screenshots the whole page and pipes the PNG to ffmpeg at a
fixed 30 fps, so the MP4 plays at the right speed however slowly it was captured. It is a new
game, not the scored one, so the video's result can differ from the training fitness; the sidecar
JSON holds both.

Each video is split into parts of `video_chunk_minutes` (`m03_p01.mp4`, `m03_p02.mp4`, …): a part
is a finished, playable file as soon as the next one starts.

When it falls behind it skips to the newest generation (`--all` records every pending one).
"""
from __future__ import annotations

import json
import random
import shutil
import subprocess
import time
from pathlib import Path

from ..browser import ensure_server, git_commit
from ..config import RunPaths
from ..env.encoder import Encoder
from ..env.episode import run_episode
from ..env.fitness import EpisodeStats, FitnessWeights
from ..env.game_env import GameEnv
from ..models import write_json
from ..policy import Agent, InputGovernor, Network, load_params

VIDEO_FPS = 30
POLL_SECONDS = 30


class VideoWriter:
    """PNG frames in, H.264 MP4 out, at a fixed frame rate."""

    def __init__(self, out: Path, crf: int):
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            raise SystemExit("ffmpeg not found on PATH")
        out.parent.mkdir(parents=True, exist_ok=True)
        self.out = out
        self.frames = 0
        self.proc = subprocess.Popen(
            [ffmpeg, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(VIDEO_FPS), "-i", "-",
             "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(crf), str(out)],
            stdin=subprocess.PIPE,
        )

    def write(self, png: bytes) -> None:
        self.proc.stdin.write(png)
        self.frames += 1

    def close(self) -> None:
        self.proc.stdin.close()
        if self.proc.wait() != 0:
            raise RuntimeError(f"ffmpeg exited {self.proc.returncode} writing {self.out}")


class ChunkedVideoWriter:
    """A `VideoWriter` that starts a new part every `chunk_frames` frames (0: one file)."""

    def __init__(self, out: Path, crf: int, chunk_frames: int):
        self.out = out
        self.crf = crf
        self.chunk_frames = chunk_frames
        self.frames = 0
        self.parts: list[Path] = []
        self.current: VideoWriter | None = None

    def write(self, png: bytes) -> None:
        if self.current is None or (self.chunk_frames and self.current.frames >= self.chunk_frames):
            self._next_part()
        self.current.write(png)
        self.frames += 1

    def _next_part(self) -> None:
        if self.current:
            self.current.close()
        path = self.out.with_name(f"{self.out.stem}_p{len(self.parts) + 1:02d}{self.out.suffix}") if self.chunk_frames else self.out
        self.parts.append(path)
        self.current = VideoWriter(path, self.crf)

    def close(self) -> None:
        if self.current:
            self.current.close()


def record_video(env: GameEnv, agent, cfg: dict, out: Path, max_ticks: int) -> tuple[EpisodeStats, dict]:
    """Plays one fresh game into `out` (split into parts). Returns its stats and capture numbers."""
    rec = cfg["recording"]
    chunk_frames = int(rec.get("video_chunk_minutes", 0) * 60 * VIDEO_FPS)
    writer = ChunkedVideoWriter(out, rec["crf"], chunk_frames)
    started = time.monotonic()

    def on_frame(_obs: dict, stats: EpisodeStats) -> None:
        writer.write(env.screenshot())
        if writer.frames % 300 == 0:
            fps = writer.frames / (time.monotonic() - started)
            print(f"    {stats.ticks / 60:.0f} s game time, {fps:.1f} capture fps", flush=True)

    try:
        stats = run_episode(
            env, agent, action_repeat=cfg["episode"]["action_repeat"], max_ticks=max_ticks,
            max_frozen_ticks=cfg["episode"]["max_frozen_ticks"],
            max_stale_ticks=cfg["episode"].get("max_stale_ticks"), ticks_per_frame=rec["ticks_per_frame"],
            on_frame=on_frame,
        )
    finally:
        writer.close()
    wall = time.monotonic() - started
    size = sum(p.stat().st_size for p in writer.parts)
    minutes = stats.ticks / 3600
    return stats, {
        "parts": [p.name for p in writer.parts],
        "frames": writer.frames,
        "video_seconds": round(writer.frames / VIDEO_FPS, 2),
        "capture_wall_seconds": round(wall, 2),
        "capture_fps": round(writer.frames / wall, 2) if wall else None,
        "file_bytes": size,
        "mb_per_game_minute": round(size / 1e6 / minutes, 3) if minutes else None,
    }


def _pending(paths: RunPaths) -> list[int]:
    if not paths.members.exists() or not paths.state.exists():
        return []
    # A generation is only finished once state.json has moved on to it (see evolve.py).
    last = json.loads(paths.state.read_text())["generation"]
    gens = []
    for d in sorted(paths.members.glob("gen_*")):
        gen = int(d.name[4:])
        if gen <= last and (d / "members.json").exists() and not (paths.videos_of(gen) / "done.json").exists():
            gens.append(gen)
    return gens


def record_generation(cfg: dict, env: GameEnv, paths: RunPaths, gen: int) -> None:
    rec = cfg["recording"]
    info = json.loads((paths.members_of(gen) / "members.json").read_text())
    results = info["results"]
    others = [i for i in range(len(results)) if i != info["best_index"]]
    picks = [info["best_index"]] + random.Random(gen).sample(others, min(rec["videos_per_generation"] - 1, len(others)))
    max_ticks = min(rec["video_max_minutes"] * 60 * 60, info["max_ticks"])
    weights = FitnessWeights.from_config(cfg["fitness"])
    out_dir = paths.videos_of(gen)
    commit = git_commit()
    for rank, i in enumerate(picks):
        sidecar = out_dir / f"m{i:02d}.json"
        if sidecar.exists():
            continue
        sizes, params = load_params(paths.members_of(gen) / f"m{i:02d}.npz")
        agent = Agent(Encoder(info["meta"]), Network(sizes, params), _governor(cfg, info["meta"]))
        print(f"  gen {gen} member {i:02d} ({'best' if rank == 0 else 'random'})", flush=True)
        stats, capture = record_video(env, agent, cfg, out_dir / f"m{i:02d}.mp4", max_ticks)
        write_json(sidecar, {
            "generation": gen,
            "member": i,
            "role": "best" if rank == 0 else "random",
            "training": results[i],
            "video_run": stats.summary(weights),
            "episode_cap_ticks": info["max_ticks"],
            "video_cap_ticks": max_ticks,
            "ticks_per_frame": rec["ticks_per_frame"],
            "game_commit": commit,
            "trained_on_commit": info["game_commit"],
            **capture,
        })
        s = stats.summary(weights)
        print(f"    {s['minutes_alive']:.2f} min, {s['rooms']} rooms, {s['kills']} kills, {s['items']} items "
              f"({s['end_reason']}); {capture['capture_fps']} fps, {capture['file_bytes'] / 1e6:.1f} MB", flush=True)
    write_json(out_dir / "done.json", {"generation": gen, "members": picks})


def _governor(cfg: dict, meta: dict) -> InputGovernor | None:
    return InputGovernor.from_config(cfg["episode"].get("governor"), meta["dpad"], cfg["episode"]["action_repeat"])


def record_latest(cfg: dict, env: GameEnv, paths: RunPaths) -> None:
    """Fallback when no generation kept its members: plays `state/latest.npz`, the last generation's parent."""
    rec = cfg["recording"]
    state = json.loads(paths.state.read_text())
    gen = state["generation"]
    out = paths.videos / f"latest_gen_{gen:04d}" / "latest.mp4"
    if out.with_suffix(".json").exists():
        print(f"latest (gen {gen}) already recorded: {out.parent}")
        return
    sizes, params = load_params(paths.parent)
    agent = Agent(Encoder(state["meta"]), Network(sizes, params), _governor(cfg, state["meta"]))
    max_ticks = min(rec["video_max_minutes"] * 60 * 60, state["max_ticks"])
    print(f"recording latest weights (gen {gen})", flush=True)
    stats, capture = record_video(env, agent, cfg, out, max_ticks)
    write_json(out.with_suffix(".json"), {
        "generation": gen, "role": "latest", "video_run": stats.summary(
            FitnessWeights.from_config(cfg["fitness"])), "game_commit": git_commit(), **capture,
    })
    print(f"  wrote {out.parent}", flush=True)


def watch(cfg: dict, run: str, once: bool = False, all_pending: bool = False) -> None:
    ensure_server(cfg["game"]["url"], cfg["game"]["serve"], cfg["game"].get("build_dir", "game-build"))
    paths = RunPaths.for_run(run)
    game = cfg["game"]
    env = GameEnv(
        game["url"], flags=game["chromium_flags"], skip_intro=game["skip_intro"],
        viewport=tuple(cfg["recording"]["video_resolution"]),
    )
    with env:
        while True:
            gens = _pending(paths)
            if not gens:
                if once:
                    record_latest(cfg, env, paths)
                    return
                time.sleep(POLL_SECONDS)
                continue
            if not all_pending and len(gens) > 1:
                for g in gens[:-1]:
                    write_json(paths.videos_of(g) / "done.json", {"generation": g, "skipped": True})
                print(f"behind: skipped generations {gens[0]}..{gens[-2]}")
                gens = gens[-1:]
            for g in gens:
                print(f"recording generation {g}", flush=True)
                record_generation(cfg, env, paths, g)
