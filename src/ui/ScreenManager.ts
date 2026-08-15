/*
## Mermaid Diagram

```
graph TD
    %% --- Top-Level Branch: Title Screen Loop ---
    subgraph TitleScreenGroup [Title Screen System]
        TitleScreenUI["TitleScreenUI<br>• Play<br>• Load Game<br>• Guide<br>• Settings"]
        LoadGameUI["LoadGameUI<br>• New Game<br>• Export<br>• Import<br>• Back"]
        GuideUI["GuideUI<br>• Back"]
        SettingsUI["SettingsUI<br>• Master Vol Up<br>• Master Vol Down<br>• Back"]
    end

    %% Title Screen Navigation Links
    TitleScreenUI -->|"Click 'Play'"| GameUI
    TitleScreenUI -->|"Click 'Load Game'"| LoadGameUI
    TitleScreenUI -->|"Click 'Guide'"| GuideUI
    TitleScreenUI -->|"Click 'Settings'"| SettingsUI

    %% Sub-menu Back Links
    LoadGameUI -->|"Click 'Back'"| TitleScreenUI
    GuideUI -->|"Click 'Back'"| TitleScreenUI
    SettingsUI -->|"Click 'Back'"| TitleScreenUI

    %% --- Top-Level Branch: Active Game State & Overlays ---
    subgraph GameRuntimeGroup [Active Game Visual Hierarchy]
        GameUI["GameUI<br>(Active Game World Runtime)"]

        %% Nested Overlay Subgraph to represent hovering nature
        subgraph Overlays [Visual Screen Overlays]
            PauseUI["PauseUI<br>• Resume<br>• Map<br>• Settings<br>• Quit"]
            MapUI["MapUI<br>(No Buttons)"]
            InventoryUI["InventoryUI<br>(No Buttons)"]
            DialogUI["DialogUI<br>(No Buttons)"]
            DeathUI["DeathUI<br>• Main Menu"]
        end
    end

    %% Game World Interaction Triggers
    GameUI -->|"Press 'A'"| InventoryUI
    GameUI -->|"Press 'P'"| PauseUI
    GameUI -->|"Press 'X' on sign"| DialogUI
    GameUI -->|"Player Dies"| DeathUI

    %% Pause Menu Logic
    PauseUI -->|"Click 'Resume'"| GameUI
    PauseUI -->|"Click 'Map'"| MapUI
    PauseUI -->|"Click 'Quit'"| TitleScreenUI

    %% Map Close Logic
    MapUI -->|"Press Close Button"| PauseUI

    %% Death Menu Loop Back
    DeathUI -->|"Click 'Main Menu'"| TitleScreenUI

    %% Formatting Styles
    style TitleScreenGroup fill:#f9f9f9,stroke:#333,stroke-width:1px
    style GameRuntimeGroup fill:#eef7ff,stroke:#0055aa,stroke-width:1px
    style Overlays fill:#fff4e6,stroke:#ff8800,stroke-width:1px,stroke-dasharray: 5 5
```

## TitleScreenUI (State A: Empty Game Store)

If the gameStore is empty, render "New Game" text for the first button. If the game store is populated, render "Play" text

```
+-----------------------------------------------------------+

|                                                           |
|                     [ MY RPG TITLE ]                      |
|                                                           |
|                    +-----------------+                    |
|                    |    New Game     |                    |
|                    +-----------------+                    |
|                    |    Load Game    |                    |
|                    +-----------------+                    |
|                    |    Settings     |                    |
|                    +-----------------+                    |
|                    |     Guide       |                    |
|                    +-----------------+                    |
|                                                           |
|                                            v1.0.0 (2026)  |
+-----------------------------------------------------------+
```

### TitleScreenUI (State B: Populated Game Store)

```
+-----------------------------------------------------------+

|                                                           |
|                     [ MY RPG TITLE ]                      |
|                                                           |
|                    +-----------------+                    |
|                    |      Play       |                    |
|                    +-----------------+                    |
|                    |    Load Game    |                    |
|                    +-----------------+                    |
|                    |     Settings    |                    |
|                    +-----------------+                    |
|                    |      Guide      |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## LoadGameUI

```
+-----------------------------------------------------------+

|                                                           |
|                     [ LOAD GAME UI ]                      |
|                                                           |
|                    +-----------------+                    |
|                    |    New Game     |                    |
|                    +-----------------+                    |
|                    |     Export      |                    |
|                    +-----------------+                    |
|                    |     Import      |                    |
|                    +-----------------+                    |
|                    |      Back       |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## GuideUI

```
+-----------------------------------------------------------+

|                                                           |
|                        [ GUIDE UI ]                       |
|                                                           |
|            - Text wiki content goes here -                |
|            - Scrollable instructional guide -             |
|                                                           |
|                    +-----------------+                    |
|                    |      Back       |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## SettingsUI

```
+-----------------------------------------------------------+

|                                                           |
|                      [ SETTINGS UI ]                      |
|                                                           |
|                    +-----------------+                    |
|                    | Master Volume Up|                    |
|                    +-----------------+                    |
|                    |Master Volume Dn |                    |
|                    +-----------------+                    |
|                    |      Back       |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## GameUI

No dedicated file needed, it's stored in index UI? Currently already has HUDs like slotbars...

```
+-----------------------------------------------------------+

|                                                           |
|                                                           |
|                                                           |
|                       (GAME WORLD)                        |
|                                                           |
|                 [No UI Interactive Buttons]               |
|                                                           |
|                                                           |
|                                                           |
+-----------------------------------------------------------+
```

## PauseUI (Hovering Layer over GameUI)

```
+-----------------------------------------------------------+

| (GAME WORLD UNDERNEATH)                                   |
|                     +-----------------+                   |
|                     |     Resume      |                   |
|                     +-----------------+                   |
|                     |      Map        |                   |
|                     +-----------------+                   |
|                     |    Settings     |                   |
|                     +-----------------+                   |
|                     |      Quit       |                   |
|                     +-----------------+                   |
|                                                           |
+-----------------------------------------------------------+
```

## MapUI (Hovering Layer inside PauseUI)

```
+-----------------------------------------------------------+

| (PAUSE UI & GAME WORLD UNDERNEATH)                        |
|                                                           |
|                        [ MAP UI ]                         |
|                                                           |
|                  - Visual Map Area -                      |
|                 [No Interactive Buttons]                  |
|                                                           |
|                                                           |
|                                                           |
+-----------------------------------------------------------+
```

## InventoryUI (Hovering Layer over GameUI)

```
+-----------------------------------------------------------+

| (GAME WORLD UNDERNEATH)                                   |
|                                                           |
|                     [ INVENTORY UI ]                      |
|                                                           |
|                 - Grid layout list items -                |
|                 [No Interactive Buttons]                  |
|                                                           |
|                                                           |
|                                                           |
+-----------------------------------------------------------+
```

## DialogUI (Hovering Layer over GameUI)

```
+-----------------------------------------------------------+

| (GAME WORLD UNDERNEATH)                                   |
|                                                           |
|                      [ DIALOG UI ]                        |
|                                                           |
|                "Text bubble/NPC narration"                |
|                 [No Interactive Buttons]                  |
|                                                           |
|                                                           |
|                                                           |
+-----------------------------------------------------------+
```

## DeathUI (Hovering Layer over GameUI)

```
+-----------------------------------------------------------+

| (GAME WORLD UNDERNEATH)                                   |
|                                                           |
|                       [ DEATH UI ]                        |
|                                                           |
|                     Screen turns grey                     |
|                                                           |
|                    +-----------------+                    |
|                    |    Main Menu    |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```
*/
import { Howl } from 'howler';
import { debugRuntime, MUSIC_FADE_MS, MUSIC_VOLUME } from '../constants';
import { resolveAssetPath } from '../utils/assetPath';

export enum ScreenId {
  TITLE = 'title',
  LOAD_GAME = 'loadGame',
  GUIDE = 'guide',
  CREDITS = 'credits',
  SETTINGS = 'settings',
  GAME = 'game',
  PAUSE = 'pause',
  MAP = 'map',
  INVENTORY = 'inventory',
  DIALOG = 'dialog',
  DEATH = 'death',
}

/**
 * Per-screen audio. Empty strings mean "none" — a screen with no `backgroundTrack`
 * lets whatever is already playing continue, rather than cutting to silence.
 */
export interface ScreenAudio {
  openSound: string;
  closeSound: string;
  backgroundTrack: string;
}

const SCREEN_AUDIO: Record<ScreenId, ScreenAudio> = {
  [ScreenId.TITLE]:     { openSound: '', closeSound: '', backgroundTrack: '/sfx/manually-added/ambient/music/indoor-warehouse.mp3' },
  [ScreenId.LOAD_GAME]: { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.GUIDE]:     { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.CREDITS]:   { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.SETTINGS]:  { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.GAME]:      { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.PAUSE]:     { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.MAP]:       { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.INVENTORY]: { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.DIALOG]:    { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.DEATH]:     { openSound: '', closeSound: '', backgroundTrack: '' },
};

/**
 * A screen the manager can show. Screens own their own DOM and are responsible only
 * for making themselves visible or hidden.
 */
export interface Screen {
  readonly id: ScreenId;
  show(): void;
  hide(): void;
}

type ScreenChangeCallback = (from: ScreenId | null, to: ScreenId) => void;

/**
 * ScreenManager — owns which screen is showing, plus the screen-level audio.
 *
 * There is one base screen at a time (title, game, …) and a stack of overlays layered
 * over it (pause, map, dialog). Switching base screens tears down the whole overlay
 * stack; the base screen underneath is left intact so gameplay can be resumed rather
 * than rebooted.
 */
export class ScreenManager {
  private screens = new Map<ScreenId, Screen>();
  private activeScreen: ScreenId | null = null;
  private overlayStack: ScreenId[] = [];
  private onChange: ScreenChangeCallback | null = null;

  private bgTrack: Howl | null = null;
  private bgTrackPath: string | null = null;
  private soundCache = new Map<string, Howl>();

  register(screen: Screen) {
    this.screens.set(screen.id, screen);
  }

  setChangeCallback(cb: ScreenChangeCallback) {
    this.onChange = cb;
  }

  /**
   * Makes `id` the base screen, closing every overlay first. Fires the change
   * callback, which is how index.ts knows to boot or resume the game.
   */
  switchTo(id: ScreenId) {
    const prev = this.activeScreen;

    for (const overlayId of this.overlayStack) {
      this.playCloseSound(overlayId);
      this.screens.get(overlayId)?.hide();
    }
    this.overlayStack = [];

    if (this.activeScreen) {
      this.playCloseSound(this.activeScreen);
      this.screens.get(this.activeScreen)?.hide();
    }

    this.activeScreen = id;
    this.playOpenSound(id);
    this.transitionBackgroundTrack(id);
    const screen = this.screens.get(id);
    if (screen) screen.show();
    this.logTransition(prev, id);
    this.onChange?.(prev, id);
  }

  /** Layers a screen over the current one without hiding what's beneath it. */
  pushOverlay(id: ScreenId) {
    const prev = this.getActive();
    this.overlayStack.push(id);
    this.playOpenSound(id);
    this.screens.get(id)?.show();
    this.logTransition(prev, id);
    this.onChange?.(this.activeScreen, id);
  }

  /** Closes the top overlay and reports the screen now in focus. */
  popOverlay(): ScreenId | null {
    const id = this.overlayStack.pop();
    if (id) {
      this.playCloseSound(id);
      this.screens.get(id)?.hide();
      const top = this.overlayStack[this.overlayStack.length - 1] ?? this.activeScreen;
      if (top) {
        this.logTransition(id, top);
        this.onChange?.(id, top);
      }
    }
    return id ?? null;
  }

  popAllOverlays() {
    while (this.overlayStack.length > 0) {
      const id = this.overlayStack.pop()!;
      this.playCloseSound(id);
      this.screens.get(id)?.hide();
      const top = this.overlayStack[this.overlayStack.length - 1] ?? this.activeScreen;
      if (top) this.logTransition(id, top);
    }
  }

  private logTransition(from: ScreenId | null, to: ScreenId) {
    debugRuntime.log(`[DEBUG] screen: ${from ?? 'none'} → ${to}`);
  }

  /** The screen currently in focus — the top overlay if any, else the base screen. */
  getActive(): ScreenId | null {
    return this.overlayStack[this.overlayStack.length - 1] ?? this.activeScreen;
  }

  /** The base screen, ignoring any overlays stacked on top of it. */
  getBaseScreen(): ScreenId | null {
    return this.activeScreen;
  }

  hasOverlay(id: ScreenId): boolean {
    return this.overlayStack.includes(id);
  }

  getAudioConfig(id: ScreenId): ScreenAudio {
    return SCREEN_AUDIO[id];
  }

  private playOpenSound(id: ScreenId) {
    const path = SCREEN_AUDIO[id].openSound;
    if (path) this.playSfx(path);
  }

  private playCloseSound(id: ScreenId) {
    const path = SCREEN_AUDIO[id].closeSound;
    if (path) this.playSfx(path);
  }

  private playSfx(path: string) {
    let howl = this.soundCache.get(path);
    if (!howl) {
      howl = new Howl({ src: [resolveAssetPath(path)] });
      this.soundCache.set(path, howl);
    }
    howl.play();
  }

  /**
   * Crossfades to a screen's background track. Screens that declare no track leave
   * the current one playing, and re-entering a screen with the same track is a no-op
   * so the music doesn't restart.
   */
  private transitionBackgroundTrack(id: ScreenId) {
    const path = SCREEN_AUDIO[id].backgroundTrack;
    if (path === this.bgTrackPath) return;

    if (this.bgTrack) {
      const outgoing = this.bgTrack;
      outgoing.fade(MUSIC_VOLUME, 0, MUSIC_FADE_MS);
      outgoing.once('fade', () => outgoing.stop());
    }

    this.bgTrackPath = path || null;
    if (!path) {
      this.bgTrack = null;
      return;
    }

    let howl = this.soundCache.get(path);
    if (!howl) {
      howl = new Howl({ src: [resolveAssetPath(path)], loop: true, volume: 0 });
      this.soundCache.set(path, howl);
    }

    howl.volume(0);
    howl.loop(true);
    if (!howl.playing()) {
      howl.play();
      const seekRandom = () => {
        const dur = howl!.duration();
        if (dur > 0) howl!.seek(Math.random() * dur);
      };
      if (howl.state() === 'loaded') seekRandom();
      else howl.once('load', seekRandom);
    }
    howl.fade(0, MUSIC_VOLUME, MUSIC_FADE_MS);
    this.bgTrack = howl;
  }
}

export const screenManager = new ScreenManager();
