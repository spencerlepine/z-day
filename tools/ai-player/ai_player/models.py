"""
models — the committed model files in `models/`: `<name>.npz` (weights) + `<name>.json` (what it
was trained on). `latest` is the newest promotion, `best` the best training fitness ever.

Loading checks the model against the running game and refuses a mismatch rather than playing
badly: same schema version, same encoder version, and the game's `meta()` lists must start with
the ones the model was trained on (the contract only appends).
"""
from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from .browser import git_commit
from .config import MODELS_DIR, RunPaths
from .env.encoder import ENCODER_VERSION, check_compatible
from .policy import load_params


def write_json(path: Path, data) -> None:
    """Atomic: written next to `path`, then renamed over it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=2) + "\n")
    tmp.replace(path)


def model_paths(name_or_path: str) -> tuple[Path, Path]:
    """A bare name (`latest`) is in `models/`; anything with a slash is a path, suffix optional."""
    p = Path(name_or_path) if "/" in name_or_path else MODELS_DIR / name_or_path
    if p.suffix in (".npz", ".json"):
        p = p.with_suffix("")
    return p.with_suffix(".npz"), p.with_suffix(".json")


def load_model(name_or_path: str, live_meta: dict) -> tuple[list[int], np.ndarray, dict]:
    npz, js = model_paths(name_or_path)
    if not npz.exists() or not js.exists():
        raise SystemExit(f"no model at {npz} / {js}")
    info = json.loads(js.read_text())
    problems = check_compatible(info["meta"], live_meta)
    if info.get("encoder_version") != ENCODER_VERSION:
        problems.append(f"encoder_version {info.get('encoder_version')} != this tool's {ENCODER_VERSION}")
    if problems:
        raise SystemExit(f"model {npz.stem} does not match the running game:\n  " + "\n  ".join(problems))
    sizes, params = load_params(npz)
    return sizes, params, info


def promote(run: str, state: dict) -> list[str]:
    """Copies the run's parent to `models/latest`, and its best-ever member to `models/best` if better."""
    paths = RunPaths.for_run(run)
    last = state["history"][-1]
    base = {
        "schema_version": state["meta"]["schema_version"],
        "meta": state["meta"],
        "network": {"sizes": state["sizes"], "activation": "tanh"},
        "encoder_version": state["encoder_version"],
        "action_repeat": state["action_repeat"],
        "governor": state.get("governor"),
        "run": run,
        "promoted_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "game_commit": git_commit(),
    }
    MODELS_DIR.mkdir(exist_ok=True)
    done = []
    shutil.copyfile(paths.parent, MODELS_DIR / "latest.npz")
    write_json(MODELS_DIR / "latest.json", {
        **base, "generation": last["generation"], "fitness": last["best"], "max_ticks": last["max_ticks"],
    })
    done.append(f"latest (generation {last['generation']}, fitness {last['best']:.3f})")

    best_json = MODELS_DIR / "best.json"
    old = json.loads(best_json.read_text())["fitness"] if best_json.exists() else float("-inf")
    if paths.best.exists() and state["best"]["fitness"] > old:
        shutil.copyfile(paths.best, MODELS_DIR / "best.npz")
        write_json(best_json, {
            **base, "generation": state["best"]["generation"], "fitness": state["best"]["fitness"],
            "max_ticks": state["best"]["max_ticks"],
        })
        done.append(f"best (generation {state['best']['generation']}, fitness {state['best']['fitness']:.3f})")
    return done
