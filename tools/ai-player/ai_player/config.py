"""config — `config.yaml` and the paths of one training run."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import yaml

from .browser import TOOL_ROOT

DEFAULT_CONFIG = TOOL_ROOT / "config.yaml"
MODELS_DIR = TOOL_ROOT / "models"


def load_config(path: Path | None = None) -> dict:
    with open(path or DEFAULT_CONFIG) as f:
        return yaml.safe_load(f)


@dataclass(frozen=True)
class RunPaths:
    root: Path

    @classmethod
    def for_run(cls, name: str) -> "RunPaths":
        return cls(TOOL_ROOT / "runs" / name)

    @property
    def state_dir(self) -> Path:
        return self.root / "state"

    @property
    def parent(self) -> Path:
        return self.state_dir / "latest.npz"

    @property
    def best(self) -> Path:
        return self.state_dir / "best.npz"

    @property
    def state(self) -> Path:
        return self.state_dir / "state.json"

    @property
    def members(self) -> Path:
        return self.root / "members"

    @property
    def videos(self) -> Path:
        return self.root / "videos"

    @property
    def fitness_csv(self) -> Path:
        return self.root / "logs" / "fitness.csv"

    def members_of(self, generation: int) -> Path:
        return self.members / f"gen_{generation:04d}"

    def videos_of(self, generation: int) -> Path:
        return self.videos / f"gen_{generation:04d}"
