"""
browser — launching Chromium through Playwright, and making sure a frozen build (game-build/) is being served.

Playwright's bundled Node needs glibc 2.28; on older hosts (Amazon Linux 2) it falls back to the
system `node`, which the game repo needs anyway.
"""
from __future__ import annotations

import atexit
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

TOOL_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = TOOL_ROOT.parent.parent


def _ensure_node() -> None:
    if os.environ.get("PLAYWRIGHT_NODEJS_PATH"):
        return
    import playwright

    bundled = Path(playwright.__file__).parent / "driver" / "node"
    try:
        ok = subprocess.run([str(bundled), "--version"], capture_output=True).returncode == 0
    except OSError:
        ok = False
    system = shutil.which("node")
    if not ok and system:
        os.environ["PLAYWRIGHT_NODEJS_PATH"] = system


_ensure_node()


def _reachable(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=2) as res:
            return res.status == 200
    except (urllib.error.URLError, OSError):
        return False


def _free_port(port: int) -> None:
    """Force-kills whatever listens on `port`, so a stray server can't shadow the frozen build."""
    pids = subprocess.run(["lsof", "-t", f"-iTCP:{port}", "-sTCP:LISTEN"], capture_output=True, text=True).stdout.split()
    for pid in pids:
        print(f"port {port} is held by pid {pid}: killing it")
        subprocess.run(["kill", "-9", pid])
    for _ in range(20):
        if not _reachable(f"http://127.0.0.1:{port}/"):
            return
        time.sleep(0.25)


def ensure_server(url: str, serve: bool, build_dir: str = "game-build", *, restart: bool = False) -> None:
    """
    Makes sure `url` answers. With `serve`, starts `npx vite preview` on the URL's port (with `restart`,
    first force-kills whatever already holds it, so a stray server can't shadow the build), serving `build_dir` (a relative path is under the tool folder) — a
    frozen build of the repo (`npx vite build --outDir tools/ai-player/game-build --emptyOutDir`) — and stops it when
    this process exits. Call once per process start, not per browser launch.
    """
    if _reachable(url) and not (serve and restart):
        return
    out_dir = (TOOL_ROOT / build_dir).resolve()
    if not serve:
        raise SystemExit(f"{url} is not reachable: serve {out_dir} (e.g. `npx vite preview --outDir {out_dir}` in {REPO_ROOT})")
    if not (out_dir / "index.html").exists():
        raise SystemExit(f"no build in {out_dir}: run `npx vite build --outDir tools/ai-player/game-build --emptyOutDir` in {REPO_ROOT}")
    port = urlparse(url).port or 4173
    if restart:
        _free_port(port)
    proc = subprocess.Popen(
        ["npx", "vite", "preview", "--outDir", str(out_dir), "--port", str(port), "--strictPort"],
        cwd=REPO_ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    atexit.register(proc.terminate)
    for _ in range(60):
        if _reachable(url):
            return
        if proc.poll() is not None:
            break
        time.sleep(0.5)
    raise SystemExit(f"could not start `vite preview` on port {port}")


def git_commit() -> str | None:
    try:
        sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=REPO_ROOT, capture_output=True, text=True, check=True).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain"], cwd=REPO_ROOT, capture_output=True, text=True, check=True).stdout.strip()
        return f"{sha}-dirty" if dirty else sha
    except (OSError, subprocess.CalledProcessError):
        return None
