/*
## Mermaid Diagram

```
graph TD
    %% --- Top-Level Branch: Title Screen Loop ---
    subgraph TitleScreenGroup [Title Screen System]
        TitleScreenUI["TitleScreenUI<br>• Play<br>• Save Data<br>• How to Play<br>• Credits<br>• Settings"]
        SaveDataScreenUI["SaveDataScreenUI<br>• Export<br>• Delete<br>• Import<br>• Back"]
        LANOptionsScreenUI["LANOptionsScreenUI<br>• Host<br>• Join<br>• Back"]
        ChooseSlotScreenUI["ChooseSlotScreenUI<br>• Save 1-3 / New Mission<br>• Back"]
        GuideScreenUI["GuideScreenUI<br>• Back"]
        SettingsScreenUI["SettingsScreenUI<br>• Master Vol Up<br>• Master Vol Down<br>• Screen Shake<br>• Debug Mode<br>• Back"]
        CreditsScreenUI["CreditsScreenUI<br>• Back"]
    end

    %% Title Screen Navigation Links
    TitleScreenUI -->|"Click 'LAN'"| LANOptionsScreenUI
    LANOptionsScreenUI -->|"Click 'Host'"| ChooseSlotScreenUI
    LANOptionsScreenUI -->|"Click 'Back'"| TitleScreenUI
    TitleScreenUI -->|"Click 'Play'"| ChooseSlotScreenUI
    ChooseSlotScreenUI -->|"Pick a slot"| GameUI
    ChooseSlotScreenUI -->|"Click 'Back'"| TitleScreenUI
    TitleScreenUI -->|"Click 'Save Data'"| SaveDataScreenUI
    TitleScreenUI -->|"Click 'How to Play'"| GuideScreenUI
    TitleScreenUI -->|"Click 'Credits'"| CreditsScreenUI
    TitleScreenUI -->|"Click 'Settings'"| SettingsScreenUI

    %% Sub-menu Back Links
    SaveDataScreenUI -->|"Click 'Back'"| TitleScreenUI
    GuideScreenUI -->|"Click 'Back'"| TitleScreenUI
    SettingsScreenUI -->|"Click 'Back'"| TitleScreenUI
    CreditsScreenUI -->|"Click 'Back'"| TitleScreenUI

    %% --- Top-Level Branch: Active Game State & Overlays ---
    subgraph GameRuntimeGroup [Active Game Visual Hierarchy]
        GameUI["GameUI<br>(Active Game World Runtime)"]

        %% Nested Overlay Subgraph to represent hovering nature
        subgraph Overlays [Visual Screen Overlays]
            PauseScreenUI["PauseScreenUI<br>• Resume<br>• Map<br>• Settings<br>• Quit"]
            MapUI["MapUI<br>(No Buttons)"]
            InventoryUI["InventoryUI<br>(No Buttons)"]
            DialogOverlay["DialogOverlay<br>(No Buttons)"]
            DeathScreenUI["DeathScreenUI<br>• Main Menu"]
        end
    end

    %% Game World Interaction Triggers
    GameUI -->|"Press 'A'"| InventoryUI
    GameUI -->|"Press 'P'"| PauseScreenUI
    GameUI -->|"Press 'X' on sign"| DialogOverlay
    GameUI -->|"Player Dies"| DeathScreenUI

    %% Pause Menu Logic
    PauseScreenUI -->|"Click 'Resume'"| GameUI
    PauseScreenUI -->|"Click 'Map'"| MapUI
    PauseScreenUI -->|"Click 'Quit'"| TitleScreenUI

    %% Map Close Logic
    MapUI -->|"Press Close Button"| PauseScreenUI

    %% Death Menu Loop Back
    DeathScreenUI -->|"Click 'Main Menu'"| TitleScreenUI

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
|                    |   New Mission   |                    |
|                    +-----------------+                    |
|                    |    Save Data    |                    |
|                    +-----------------+                    |
|                    |   How to Play   |                    |
|                    +-----------------+                    |
|                    |    Settings     |                    |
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
|                    |      LAN        |                    |
|                    +-----------------+                    |
|                    |    Save Data    |                    |
|                    +-----------------+                    |
|                    |   How to Play   |                    |
|                    +-----------------+                    |
|                    |     Settings    |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## LANOptionsScreenUI

Hidden-feature scaffold. Host goes on to ChooseSlotScreenUI; Join is a no-op until LAN discovery exists.

```
+-----------------------------------------------------------+

|                                                           |
|                        [ LAN ]                            |
|                                                           |
|                    +-----------------+                    |
|                    |      Host       |                    |
|                    +-----------------+                    |
|                    |      Join       |                    |
|                    +-----------------+                    |
|                    |      Back       |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## ChooseSlotScreenUI

Reached from Title's "Play". A filled slot continues that save; an empty slot starts a new mission in it.

```
+-----------------------------------------------------------+

|                                                           |
|                    [ Choose Slot ]                        |
|                                                           |
|                    +-----------------+                    |
|                    |     Save 1      |                    |
|                    +-----------------+                    |
|                    |   New Mission   |                    |
|                    +-----------------+                    |
|                    |   New Mission   |                    |
|                    +-----------------+                    |
|                    |      Back       |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## SaveDataScreenUI

Slot labels are read-only; only export, delete, import and back are navigable.

```
+-----------------------------------------------------------+

|                                                           |
|                     [ Save Data UI ]                      |
|                                                           |
|              +-----------------+ +---+ +---+              |
|              |     Save 1      | | ↓ | | ✕ |              |
|              +-----------------+ +---+ +---+              |
|              |     Save 2      | | ↓ | | ✕ |              |
|              +-----------------+ +---+ +---+              |
|              |     Save 3      | | ↓ | | ✕ |              |
|              +-----------------+ +---+ +---+              |
|                    +-----------------+                    |
|                    |     Import      |                    |
|                    +-----------------+                    |
|                    |      Back       |                    |
|                    +-----------------+                    |
|                                                           |
+-----------------------------------------------------------+
```

## GuideScreenUI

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

## SettingsScreenUI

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

## PauseScreenUI (Hovering Layer over GameUI)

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

## MapUI (Hovering Layer inside PauseScreenUI)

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

## DialogOverlay (Hovering Layer over GameUI)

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

## DeathScreenUI (Hovering Layer over GameUI)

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
import { Action } from '../components/Input';
import { debugRuntime, MUSIC_FADE_MS } from '../constants';
import { gameStore } from '../state/gameStore';
import { resolveAssetPath } from '../utils/assetPath';
import { getMusicPlaybackVolume } from '../systems/audio/MusicSystem';
import { SOUND_CONFIG } from '../systems/audio/SoundSystem';
import { menuKeyHint, HintSource, type KeyHint } from './MenuKeyHintHUD';
import { cosmeticRandom } from '../Rng';

export enum ScreenId {
  TITLE = 'title',
  LOAD_GAME = 'loadGame',
  CHOOSE_SLOT = 'chooseSlot',
  LAN_OPTIONS = 'lanOptions',
  GUIDE = 'guide',
  CREDITS = 'credits',
  SETTINGS = 'settings',
  GAME = 'game',
  PAUSE = 'pause',
  INVENTORY = 'inventory',
  /**
   * The chest looting surface — see `ChestOverlay`. Its `SCREEN_AUDIO` entry is deliberately
   * empty: a chest's open/close pair is per *chest type* (`chestSounds` on its
   * `InteractableDef`), and this table is keyed by screen, so it structurally could not vary.
   */
  CHEST = 'chest',
  DIALOG = 'dialog',
  /** Full-screen story slideshow — see `CutsceneOverlay`, the one story surface that is not a dim. */
  CUTSCENE = 'cutscene',
  DEATH = 'death',
}

/**
 * Per-screen audio. Empty strings mean "none" — a screen with no `backgroundTrack`
 * lets whatever is already playing continue, rather than cutting to silence.
 * A `null` track silences the menu music instead: GAME uses it, because in-game music
 * belongs to `MusicSystem` and the title track must not play underneath it.
 */
export interface ScreenAudio {
  openSound: string;
  closeSound: string;
  backgroundTrack: string | null;
}

const SCREEN_AUDIO: Record<ScreenId, ScreenAudio> = {
  [ScreenId.TITLE]:     { openSound: '', closeSound: '', backgroundTrack: '/sfx/music/title.ogg' },
  [ScreenId.LOAD_GAME]: { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.CHOOSE_SLOT]: { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.LAN_OPTIONS]: { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.GUIDE]:     { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.CREDITS]:   { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.SETTINGS]:  { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.GAME]:      { openSound: '', closeSound: '', backgroundTrack: null },
  [ScreenId.PAUSE]:     { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.INVENTORY]: { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.CHEST]:     { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.DIALOG]:    { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.CUTSCENE]:  { openSound: '', closeSound: '', backgroundTrack: '' },
  [ScreenId.DEATH]:     { openSound: '', closeSound: '', backgroundTrack: '' },
};

/**
 * The bottom-right hint strip's content, per screen — the counterpart to SCREEN_AUDIO, and
 * for the same reason: it is one screen-level property of a screen, so it belongs in one
 * table here rather than duplicated across every screen class.
 *
 * A screen may be absent, which hides the strip while it is on top. That is right for the
 * ones navigated by something other than a button list (the map and the dialog box, which
 * carry their own inline prompts).
 *
 * Keys are named by `Action`, never by letter, so a rebind relabels the strip. GAME is
 * absent because gameplay hints come from the in-world systems instead — see
 * `HintSource.GAMEPLAY`.
 *
 * The inventory is absent for a different reason: it is not a ScreenManager screen at all,
 * and drives `HintSource.INVENTORY` itself.
 */
const SELECT_HINT: KeyHint = { action: Action.ATTACK, label: 'Select' };
const CLOSE_HINT: KeyHint = { action: Action.BACK, label: 'Close' };

const SCREEN_KEY_HINTS: Partial<Record<ScreenId, KeyHint[]>> = {
  [ScreenId.TITLE]: [SELECT_HINT],
  [ScreenId.PAUSE]: [SELECT_HINT],
  [ScreenId.LOAD_GAME]: [CLOSE_HINT, SELECT_HINT],
  [ScreenId.CHOOSE_SLOT]: [CLOSE_HINT, SELECT_HINT],
  [ScreenId.LAN_OPTIONS]: [CLOSE_HINT, SELECT_HINT],
  [ScreenId.SETTINGS]: [CLOSE_HINT, SELECT_HINT],
  [ScreenId.GUIDE]: [CLOSE_HINT, SELECT_HINT],
  [ScreenId.CREDITS]: [CLOSE_HINT, SELECT_HINT],
  [ScreenId.DEATH]: [SELECT_HINT],
};

/**
 * A screen the manager can show. Screens own their own DOM and are responsible only
 * for making themselves visible or hidden.
 *
 * **Put `.ui-screen` on the root element to opt into the shared fade-in.** That is the whole
 * of it: a CSS animation restarts when an element goes from `display: none` back to rendered,
 * so `show()` triggers it with no code here.
 *
 * **Opt in only for an overlay** (`pushOverlay`-style: pause, dialog, death) — something is
 * meant to show through it. A base screen (`switchTo`: title, settings, guide, Save Data,
 * credits) must stay opaque from frame one: the outgoing screen is gone on the same frame, so
 * a fade exposes the bare page, or the lit game world the pause dim had been covering. See
 * `.ui-screen` in `ui-styles.ts` for that rule and for why the hide stays instant.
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

  constructor() {
    gameStore.subscribe((state, prev) => {
      if (state.musicEnabled === prev.musicEnabled) return;
      this.applyMusicSetting(state.musicEnabled);
    });
  }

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
    this.refreshKeyHints();
    this.logTransition(prev, id);
    this.onChange?.(prev, id);
  }

  /** Layers a screen over the current one without hiding what's beneath it. */
  pushOverlay(id: ScreenId) {
    const prev = this.getActive();
    this.overlayStack.push(id);
    this.playOpenSound(id);
    this.screens.get(id)?.show();
    this.refreshKeyHints();
    this.logTransition(prev, id);
    this.onChange?.(this.activeScreen, id);
  }

  /** Closes the top overlay and reports the screen now in focus. */
  popOverlay(): ScreenId | null {
    const id = this.overlayStack.pop();
    if (id) {
      this.playCloseSound(id);
      this.screens.get(id)?.hide();
      this.refreshKeyHints();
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
    this.refreshKeyHints();
  }

  /**
   * Publishes `id`'s entry from SCREEN_KEY_HINTS to the global strip, or clears it for null.
   *
   * Public because two screens — pause and death — are shown by calling `show()` on them
   * directly rather than through `switchTo`/`pushOverlay`, so no transition runs and
   * `getActive()` still reports GAME. They call this from their own `show()`/`hide()`
   * instead. Going through here rather than touching `menuKeyHint` themselves keeps
   * SCREEN_KEY_HINTS the single place any screen's hint is written down.
   */
  setKeyHintsFor(id: ScreenId | null) {
    menuKeyHint.set(HintSource.SCREEN, id ? SCREEN_KEY_HINTS[id] ?? null : null);
  }

  /**
   * Points the global hint strip at whichever screen is now in focus. Every transition
   * ends here, so the strip can't be left advertising a screen that has closed.
   */
  private refreshKeyHints() {
    this.setKeyHintsFor(this.getActive());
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

  /**
   * Plays a UI one-shot at the SFX mix level. Public for the menus (`MenuNavigation`), which run
   * on the title screen before the game's SoundSystem exists — this cache lives for the page.
   */
  playSfx(path: string) {
    let howl = this.soundCache.get(path);
    if (!howl) {
      howl = new Howl({ src: [resolveAssetPath(path)], volume: SOUND_CONFIG.masterVolume });
      this.soundCache.set(path, howl);
    }
    howl.play();
  }

  /**
   * Crossfades to a screen's background track. Screens that declare no track leave
   * the current one playing, `null` fades it out, and re-entering a screen with the
   * same track is a no-op so the music doesn't restart.
   */
  private getHowlVolume(howl: Howl): number {
    return (howl as any)._volume ?? 0;
  }

  private transitionBackgroundTrack(id: ScreenId) {
    const path = SCREEN_AUDIO[id].backgroundTrack;
    if (path === '' || path === this.bgTrackPath) return;

    if (this.bgTrack) {
      const outgoing = this.bgTrack;
      outgoing.fade(this.getHowlVolume(outgoing), 0, MUSIC_FADE_MS);
      // Guarded: if this track is re-selected mid-fade, the listener fires on its fade-in instead.
      outgoing.once('fade', () => {
        if (this.bgTrack !== outgoing) outgoing.stop();
      });
    }

    this.bgTrackPath = path;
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
        if (dur > 0) howl!.seek(cosmeticRandom() * dur);
      };
      if (howl.state() === 'loaded') seekRandom();
      else howl.once('load', seekRandom);
    }
    const targetVolume = gameStore.getState().musicEnabled ? getMusicPlaybackVolume() : 0;
    howl.fade(0, targetVolume, MUSIC_FADE_MS);
    this.bgTrack = howl;
  }

  private applyMusicSetting(enabled: boolean) {
    if (!this.bgTrack) return;
    const targetVolume = enabled ? getMusicPlaybackVolume() : 0;
    this.bgTrack.fade(this.getHowlVolume(this.bgTrack), targetVolume, MUSIC_FADE_MS);
  }
}

export const screenManager = new ScreenManager();
