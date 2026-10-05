"""
policy — the evolved network and the agent that plays with it.

A small tanh MLP: encoder inputs → hidden layers → one score per d-pad position and one per
button choice (none + each button). The agent takes the argmax of each, so a policy is
deterministic given the game; all variety comes from the unseeded game itself.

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


class Agent:
    """Encoder + network: observation and events in, controller frame out."""

    def __init__(self, encoder: Encoder, network: Network):
        self.encoder = encoder
        self.network = network

    def reset(self) -> None:
        self.encoder.reset()

    def act(self, obs: dict, events: list[dict]) -> dict:
        scores = self.network(self.encoder.encode(obs, events))
        n_dpad = self.encoder.n_actions[0]
        action = (int(np.argmax(scores[:n_dpad])), int(np.argmax(scores[n_dpad:])))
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
