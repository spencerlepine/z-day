"""
game_env — one game behind the frozen agent contract: `meta`, `reset`, `step`.

Today the backend is a headless (or headed, for play mode) Chromium page on `?mode=ai`, driven
through `window.__zdayAgent`. A new game is a page load. A headless Node sim could replace it
later behind the same three calls; nothing outside this file knows which backend runs.

Results come back as one `JSON.stringify`'d string: Playwright's own object serialization is
about 3× slower for an observation's hundreds of small objects.
"""
from __future__ import annotations

import base64
import json
from typing import Any

from playwright.sync_api import Browser, Page, Playwright, sync_playwright

from .. import browser as _browser  # noqa: F401  (sets PLAYWRIGHT_NODEJS_PATH where needed)

Frame = dict[str, Any]
EMPTY_FRAME: Frame = {"dpad": "none", "pressed": []}

STEP_JS = """([frame, n, render]) => {
  const agent = window.__zdayAgent;
  if (frame) agent.setFrame(frame);
  return JSON.stringify(agent.tick(n, { render }));
}"""
OBSERVE_JS = "() => JSON.stringify({ observation: window.__zdayAgent.observe(), events: window.__zdayAgent.drainEvents() })"

# Taps of B (skip the whole cutscene) before giving up on the new-game intro.
INTRO_SKIP_TAPS = 20
# Page load and boot; generous because 20 games loading at once on a busy machine is slow.
LOAD_TIMEOUT_MS = 120_000


class GameEnv:
    def __init__(
        self,
        url: str,
        *,
        headless: bool = True,
        live: bool = False,
        viewport: tuple[int, int] = (1280, 720),
        flags: list[str] | None = None,
        skip_intro: bool = True,
    ):
        self.url = url
        if live:
            self.url += ("&" if "?" in url else "?") + "live=1"
        self.headless = headless
        self.live = live
        self.viewport = viewport
        self.flags = list(flags or [])
        self.skip_intro = skip_intro
        self._pw: Playwright | None = None
        self._browser: Browser | None = None
        self._page: Page | None = None
        self._cdp = None
        self._meta: dict | None = None

    # -- lifecycle ---------------------------------------------------------------------------

    def open(self) -> None:
        if self._browser:
            return
        self._pw = sync_playwright().start()
        args = list(self.flags)
        if self.live:
            args.append("--autoplay-policy=no-user-gesture-required")
        self._browser = self._pw.chromium.launch(headless=self.headless, args=args)

    def close(self) -> None:
        try:
            if self._browser:
                self._browser.close()
            if self._pw:
                self._pw.stop()
        finally:
            self._pw = self._browser = self._page = self._cdp = None

    def __enter__(self) -> "GameEnv":
        self.open()
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    # -- contract ----------------------------------------------------------------------------

    def meta(self) -> dict:
        if self._meta is None:
            self._load()
        return self._meta

    def reset(self) -> tuple[dict, list[dict]]:
        """A fresh game: a new page on the record URL. Returns the first observation and events."""
        self._load()
        result = json.loads(self._page.evaluate(OBSERVE_JS))
        obs, events = result["observation"], result["events"]
        if self.skip_intro:
            obs, more = self._skip_intro(obs)
            events += more
        return obs, events

    def step(self, frame: Frame | None, ticks: int, render: bool = False) -> tuple[dict, list[dict], bool]:
        """Holds `frame` (None keeps the last one) for `ticks` ticks."""
        result = json.loads(self._page.evaluate(STEP_JS, [frame, ticks, render]))
        return result["observation"], result["events"], result["done"]

    def screenshot(self) -> bytes:
        """The whole page as PNG (HUD and menus are DOM, not canvas)."""
        if self._cdp is None:
            self._cdp = self._page.context.new_cdp_session(self._page)
        data = self._cdp.send("Page.captureScreenshot", {"format": "png", "optimizeForSpeed": True})["data"]
        return base64.b64decode(data)

    # -- internals ---------------------------------------------------------------------------

    def _load(self) -> None:
        self.open()
        if self._page:
            self._page.close()
            self._cdp = None
        if self.live:
            self._page = self._browser.new_page(no_viewport=True)
        else:
            w, h = self.viewport
            self._page = self._browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        self._page.goto(self.url, timeout=LOAD_TIMEOUT_MS)
        try:
            self._page.wait_for_function("() => window.__zdayAgent?.ready", timeout=LOAD_TIMEOUT_MS)
        except Exception as e:
            raise RuntimeError("no window.__zdayAgent: the page is not in ai mode (?mode=ai), or game-build/ predates it (rebuild: npx vite build --outDir tools/ai-player/game-build --emptyOutDir)") from e
        self._page.evaluate("() => window.__zdayAgent.ready()")
        self._page.set_default_timeout(LOAD_TIMEOUT_MS)
        if not self._page.evaluate("() => typeof window.__zdayAgent.tick === 'function'"):
            raise RuntimeError("the bridge has no tick(): game-build/ predates ai mode; rebuild it (npx vite build --outDir tools/ai-player/game-build --emptyOutDir)")
        if self._meta is None:
            self._meta = self._page.evaluate("() => window.__zdayAgent.meta()")

    def _skip_intro(self, obs: dict) -> tuple[dict, list[dict]]:
        """Taps B through the new-game cutscene, which freezes the world before the first tick."""
        events: list[dict] = []
        for i in range(INTRO_SKIP_TAPS * 2):
            if obs["menu"]["surface"] != "dialog" or obs["world"]["world_tick"] > 0:
                break
            frame = {"dpad": "none", "pressed": ["B"] if i % 2 == 0 else []}
            obs, more, _ = self.step(frame, 2)
            events += more
        obs, more, _ = self.step(EMPTY_FRAME, 1)
        return obs, events + more
