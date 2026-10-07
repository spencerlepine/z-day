"""
policy — the evolved network and the agent that plays with it.

A small tanh MLP: encoder inputs → hidden layers → one score per d-pad position and one per
button choice (none + each button). The agent takes the argmax of each, so a policy is
deterministic given the game; all variety comes from the unseeded game itself.

An optional input governor sits between the network and the controller, so the agent presses keys
at a human pace: d-pad changes and button presses spend tokens from a bucket that refills over
time (buttons first when both are wanted), and reversing direction waits out a cooldown. Blocked
inputs keep the held direction. The network's previous-action input sees what was executed, so
evolution favours networks whose choices survive the governor.

Weights travel as one flat float32 vector (what evolution mutates) and are saved as `.npz`
with one array per layer.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np

from .env.encoder import Encoder


def layer_sizes(encoder: Encoder, hidden: list[int]) -> list[int]:
    return [encoder.input_size, *hidden, sum(encoder.n_actions)]


def param_count(sizes: list[int]) -> int:
    return sum(a * b + b for a, b in zip(sizes[:-1], sizes[1:]))


def init_params(sizes: list[int], rng: np.random.Generator) -> np.ndarray:
    """Random weights scaled by 1/sqrt(fan-in), zero biases."""
    parts = []
    for a, b in zip(sizes[:-1], sizes[1:]):
        parts.append((rng.standard_normal(a * b) / np.sqrt(a)).astype(np.float32))
        parts.append(np.zeros(b, dtype=np.float32))
    return np.concatenate(parts)


class Network:
    def __init__(self, sizes: list[int], params: np.ndarray):
        if params.size != param_count(sizes):
            raise ValueError(f"expected {param_count(sizes)} weights for {sizes}, got {params.size}")
        self.sizes = sizes
        self.layers: list[tuple[np.ndarray, np.ndarray]] = []
        i = 0
        for a, b in zip(sizes[:-1], sizes[1:]):
            w = params[i : i + a * b].reshape(a, b)
            i += a * b
            self.layers.append((w, params[i : i + b]))
            i += b

    def __call__(self, x: np.ndarray) -> np.ndarray:
        for n, (w, b) in enumerate(self.layers):
            x = x @ w + b
            if n < len(self.layers) - 1:
                x = np.tanh(x)
        return x


# D-pad name → (x, y); two directions reverse when either axis flips sign.
DPAD_AXES = {
    "none": (0, 0), "up": (0, -1), "down": (0, 1), "left": (-1, 0), "right": (1, 0),
    "up_left": (-1, -1), "up_right": (1, -1), "down_left": (-1, 1), "down_right": (1, 1),
}


class InputGovernor:
    """Per-episode token bucket and reversal cooldown over (d-pad index, button index) actions."""

    def __init__(self, dpad: list[str], ticks_per_decision: int, *, rate: float, burst: float, reversal_cooldown_ticks: int):
        self.axes = [DPAD_AXES.get(d, (0, 0)) for d in dpad]
        self.ticks_per_decision = ticks_per_decision
        self.refill = rate * ticks_per_decision / 60
        self.burst = burst
        self.cooldown = reversal_cooldown_ticks
        self.reset()

    @classmethod
    def from_config(cls, gov: dict | None, dpad: list[str], ticks_per_decision: int) -> "InputGovernor | None":
        if not gov or not gov.get("enabled", True):
            return None
        return cls(dpad, ticks_per_decision, rate=gov["rate"], burst=gov["burst"], reversal_cooldown_ticks=gov["reversal_cooldown_ticks"])

    def reset(self) -> None:
        self.tokens = self.burst
        self.held = 0
        self.last_dir = 0
        self.since_turn = self.cooldown

    def _reverses(self, a: int, b: int) -> bool:
        (ax, ay), (bx, by) = self.axes[a], self.axes[b]
        return ax * bx < 0 or ay * by < 0

    def filter(self, action: tuple[int, int]) -> tuple[int, int]:
        dpad, button = action
        self.tokens = min(self.tokens + self.refill, self.burst)
        self.since_turn += self.ticks_per_decision
        if button and self.tokens >= 1:
            self.tokens -= 1
        else:
            button = 0
        if dpad and dpad != self.held:
            blocked = self.tokens < 1 or (self._reverses(dpad, self.last_dir) and self.since_turn < self.cooldown)
            if blocked:
                dpad = self.held
            else:
                self.tokens -= 1
                if dpad != self.last_dir:
                    self.since_turn = 0
                self.last_dir = dpad
        self.held = dpad
        return dpad, button


class Agent:
    """Encoder + network (+ optional input governor): observation and events in, controller frame out."""

    def __init__(self, encoder: Encoder, network: Network, governor: InputGovernor | None = None):
        self.encoder = encoder
        self.network = network
        self.governor = governor

    def reset(self) -> None:
        self.encoder.reset()
        if self.governor:
            self.governor.reset()

    def act(self, obs: dict, events: list[dict]) -> dict:
        scores = self.network(self.encoder.encode(obs, events))
        n_dpad = self.encoder.n_actions[0]
        action = (int(np.argmax(scores[:n_dpad])), int(np.argmax(scores[n_dpad:])))
        if self.governor:
            action = self.governor.filter(action)
        self.encoder.observe_action(action)
        return self.encoder.frame(action)


def save_params(path: Path, sizes: list[int], params: np.ndarray) -> None:
    """Atomic: written next to `path`, then renamed over it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    net = Network(sizes, params)
    arrays = {}
    for n, (w, b) in enumerate(net.layers):
        arrays[f"w{n}"] = w
        arrays[f"b{n}"] = b
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "wb") as f:
        np.savez(f, sizes=np.asarray(sizes), **arrays)
    tmp.replace(path)


def load_params(path: Path) -> tuple[list[int], np.ndarray]:
    with np.load(path) as data:
        sizes = [int(s) for s in data["sizes"]]
        parts = []
        for n in range(len(sizes) - 1):
            parts += [data[f"w{n}"].ravel(), data[f"b{n}"]]
    return sizes, np.concatenate(parts).astype(np.float32)
