"""
browser — launching Chromium through Playwright, and making sure a record build is being served.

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


def ensure_server(url: str, serve: bool) -> None:
    """
    Makes sure `url` answers. With `serve`, starts `npx vite preview` on the URL's port from the
    repo's `dist/` (built by `npm run bootstrap:ai-training-build`) and stops it when this process exits.
    """
    if _reachable(url):
        return
    if not serve:
        raise SystemExit(f"{url} is not reachable: run `npm run bootstrap:ai-training-build && npx vite preview` in {REPO_ROOT}")
    if not (REPO_ROOT / "dist" / "index.html").exists():
        raise SystemExit(f"no dist/ build: run `npm run bootstrap:ai-training-build` in {REPO_ROOT}")
    port = urlparse(url).port or 4173
    proc = subprocess.Popen(
        ["npx", "vite", "preview", "--port", str(port), "--strictPort"],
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
